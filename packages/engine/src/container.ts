import { BOOK_LIMITS, checkFileSize, type BookLimits } from './limits.js';
import { listZip, unpackEntry, type ZipEntry } from './zip.js';

/**
 * Read-only access to the files of a book. Hosts provide their own implementation
 * (a folder on disk in Electron, app storage on mobile); zip and in-memory versions live here.
 * Lookups fall back to case-insensitive matching because DAISY books made on Windows
 * often reference "ncc.html" while the file is stored as "NCC.HTML".
 */
export interface Container {
  readonly paths: readonly string[];
  /** Returns the stored path for `path`, or undefined when the book has no such file. */
  resolve(path: string): string | undefined;
  has(path: string): boolean;
  /** A file's size in bytes, found without reading it; undefined when that isn't known. */
  size(path: string): Promise<number | undefined>;
  readBytes(path: string): Promise<Uint8Array>;
  readText(path: string): Promise<string>;
}

export abstract class BaseContainer implements Container {
  private readonly exact: Set<string>;
  private readonly lower = new Map<string, string>();

  constructor(readonly paths: readonly string[]) {
    this.exact = new Set(paths);
    for (const p of paths) {
      if (!this.lower.has(p.toLowerCase())) this.lower.set(p.toLowerCase(), p);
    }
  }

  resolve(path: string): string | undefined {
    return this.exact.has(path) ? path : this.lower.get(path.toLowerCase());
  }

  has(path: string): boolean {
    return this.resolve(path) !== undefined;
  }

  async size(path: string): Promise<number | undefined> {
    const real = this.resolve(path);
    return real === undefined ? undefined : this.storedSize(real);
  }

  async readBytes(path: string): Promise<Uint8Array> {
    const real = this.resolve(path);
    if (real === undefined) throw new Error(`File not found in book: ${path}`);
    // Before reading it where the size is known, so a huge file never reaches memory.
    const size = await this.storedSize(real);
    if (size !== undefined) checkFileSize(real, size);
    return this.readStored(real);
  }

  async readText(path: string): Promise<string> {
    return decodeText(await this.readBytes(path));
  }

  protected abstract readStored(path: string): Promise<Uint8Array>;
  protected abstract storedSize(path: string): Promise<number | undefined>;
}

export class MemoryContainer extends BaseContainer {
  private readonly files: Map<string, Uint8Array>;

  constructor(files: Record<string, Uint8Array | string>) {
    const encoder = new TextEncoder();
    const entries = Object.entries(files).map(
      ([path, data]) => [path, typeof data === 'string' ? encoder.encode(data) : data] as const,
    );
    super(entries.map(([path]) => path));
    this.files = new Map(entries);
  }

  protected async readStored(path: string): Promise<Uint8Array> {
    return this.files.get(path)!;
  }

  protected async storedSize(path: string): Promise<number | undefined> {
    return this.files.get(path)?.length;
  }
}

/**
 * A zipped book held in memory. Entries are inflated one at a time, on demand, within the
 * limits in limits.ts: a book is not trusted to say how large it is.
 */
export class ZipContainer extends BaseContainer {
  /** While the book is being opened: when to give up (Date.now()). See openPublication. */
  openBy: number | undefined;

  private constructor(
    private readonly data: Uint8Array,
    private readonly entries: ReadonlyMap<string, ZipEntry>,
    private readonly limits: BookLimits,
  ) {
    super([...entries.keys()]);
  }

  static fromBytes(data: Uint8Array, limits: BookLimits = BOOK_LIMITS): ZipContainer {
    return new ZipContainer(data, listZip(data, limits), limits);
  }

  protected async readStored(path: string): Promise<Uint8Array> {
    return unpackEntry(this.data, this.entries.get(path)!, Math.min(this.openBy ?? Infinity, Date.now() + this.limits.fileMs));
  }

  protected async storedSize(path: string): Promise<number | undefined> {
    return this.entries.get(path)?.size;
  }
}

/**
 * A book served over HTTP, e.g. by the mobile app's local server. The host supplies
 * the file list, since a web server cannot be asked for a directory listing, and may
 * supply sizes with it.
 */
export class HttpContainer extends BaseContainer {
  constructor(
    private readonly baseUrl: string,
    paths: readonly string[],
    private readonly sizes: Readonly<Record<string, number>> = {},
  ) {
    super(paths);
  }

  /** The URL of a stored file, with each path segment encoded. */
  url(path: string): string {
    return this.baseUrl.replace(/\/?$/, '/') + path.split('/').map(encodeURIComponent).join('/');
  }

  protected async readStored(path: string): Promise<Uint8Array> {
    const response = await fetch(this.url(path));
    if (!response.ok) throw new Error(`Could not load ${path} (HTTP ${response.status})`);
    return new Uint8Array(await response.arrayBuffer());
  }

  protected async storedSize(path: string): Promise<number | undefined> {
    return this.sizes[path];
  }
}

/**
 * Decodes a text file, honouring a BOM or a declared encoding. Older DAISY 2.02 books
 * are often windows-1252 or ISO-8859-1, sometimes without saying so.
 */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder('utf-8').decode(bytes.subarray(3));
  }
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes.subarray(2));

  const head = String.fromCharCode(...bytes.subarray(0, 1024));
  const declared = (/encoding\s*=\s*["']([\w.:-]+)["']/i.exec(head) ?? /charset\s*=\s*["']?([\w.:-]+)/i.exec(head))?.[1];
  const label = declared?.toLowerCase();
  if (label && label !== 'utf-8' && label !== 'utf8') {
    try {
      return new TextDecoder(label).decode(bytes);
    } catch {
      // Unknown label: fall through to UTF-8 detection.
    }
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}
