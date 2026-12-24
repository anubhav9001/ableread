import { BaseContainer, BOOK_LIMITS, BookLimitError, ZipContainer, type Container } from '@ableread/engine';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

/** An unzipped book in a folder on disk (e.g. a DAISY book opened through its ncc.html). */
export class DirectoryContainer extends BaseContainer {
  private constructor(
    private readonly root: string,
    paths: string[],
  ) {
    super(paths);
  }

  static async open(root: string): Promise<DirectoryContainer> {
    const entries = await readdir(root, { recursive: true, withFileTypes: true });
    const paths = entries
      .filter((e) => e.isFile())
      .map((e) => path.relative(root, path.join(e.parentPath, e.name)).split(path.sep).join('/'));
    return new DirectoryContainer(root, paths);
  }

  protected async readStored(stored: string): Promise<Uint8Array> {
    return readFile(path.join(this.root, ...stored.split('/')));
  }

  protected async storedSize(stored: string): Promise<number | undefined> {
    return (await stat(path.join(this.root, ...stored.split('/'))).catch(() => undefined))?.size;
  }
}

/** Opens a book from a .epub/.zip file, or from a DAISY ncc.html / .opf inside a book folder. */
export async function openContainer(file: string): Promise<Container> {
  const ext = path.extname(file).toLowerCase();
  if (ext === '.epub' || ext === '.ebrl' || ext === '.zip') {
    const { size } = await stat(file);
    if (size > BOOK_LIMITS.archiveBytes) throw new BookLimitError(`The book file is too large: ${size} bytes`);
    return ZipContainer.fromBytes(await readFile(file));
  }
  return DirectoryContainer.open(path.dirname(file));
}

/**
 * Keeps the last few files in memory. Audio elements fetch the same file many times
 * (one range request per seek), and inflating it from a zip each time would be slow.
 * Large files leave sooner: only the latest one may go past `bytes`.
 */
export class FileCache {
  private readonly entries = new Map<string, Uint8Array>();

  constructor(
    private readonly size = 4,
    private readonly bytes = 512 * 1024 * 1024,
  ) {}

  async get(container: Container, file: string): Promise<Uint8Array> {
    const hit = this.entries.get(file);
    if (hit) {
      this.entries.delete(file);
      this.entries.set(file, hit);
      return hit;
    }
    const bytes = await container.readBytes(file);
    this.entries.set(file, bytes);
    let held = 0;
    for (const e of this.entries.values()) held += e.length;
    for (const [oldest, e] of this.entries) {
      if (this.entries.size <= this.size && held <= this.bytes) break;
      if (oldest === file) break;
      this.entries.delete(oldest);
      held -= e.length;
    }
    return bytes;
  }

  clear(): void {
    this.entries.clear();
  }
}

const MIME: Record<string, string> = {
  '.html': 'text/html',
  '.htm': 'text/html',
  '.xhtml': 'application/xhtml+xml',
  '.xml': 'application/xml',
  '.smil': 'application/smil+xml',
  '.ncx': 'application/xml',
  '.opf': 'application/xml',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.mp4': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
};

export function mimeType(file: string): string {
  return MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
}
