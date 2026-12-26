import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { bookKind, type BookKind } from '@ableread/engine';
import type { AskedBook, BookInfo, BookSource, LibraryEntry, LibraryPatch } from '../shared/api';

interface StoredEntry {
  id: string;
  file: string;
  title: string;
  authors: string[];
  format: BookInfo['format'];
  /** True for books the app downloaded into its own books folder, which it may delete. */
  downloaded: boolean;
  addedAt: number;
  lastOpened: number;
  /** Where the book came from; missing for books listed before this was kept. */
  source?: BookSource;
  /** What it was called in the library it was downloaded from. */
  asked?: AskedBook;
  /** The book's own identifier; missing for books not opened since AbleRead kept this. */
  identifier?: string;
  /** Has recorded narration, so an audio copy is told from a text copy. */
  narrated?: boolean;
  /** Its text and audio; missing for books not opened since AbleRead kept this (see findKinds). */
  kind?: BookKind;
  tags?: string[];
  finished?: boolean;
  /** How far through the book the reader is, 0 to 100; missing until the book is next read. */
  percent?: number;
  language?: string;
  publisher?: string;
  narrators?: string[];
  /** What the book says about its accessibility (schema:accessMode, accessibilitySummary…). */
  accessibility?: { name: string; value: string }[];
  /** Has a cover thumbnail in the covers folder (named after the id). */
  cover?: boolean;
}

/** Metadata names that describe a book's accessibility. */
const ACCESSIBILITY = /^(schema:access|a11y:|dcterms:conformsTo$|conformsTo$)/i;

const norm = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase();
/** True unless both are known and differ. */
const mayEqual = <T>(a: T | undefined, b: T | undefined) => a === undefined || b === undefined || a === b;
/** The words of the names, in any order: "Austen, Jane" is "Jane Austen". */
const names = (authors: string[]) => new Set(authors.flatMap((a) => a.toLowerCase().match(/[\p{L}\p{M}]{3,}/gu) ?? []));

/** A cover thumbnail, made by the caller (Electron's nativeImage lives in main.ts). */
export type CoverMaker = (bytes: Uint8Array) => Uint8Array | undefined;

/**
 * "My books": every book opened or downloaded, kept in library.json in the app's data
 * folder. Books opened from elsewhere stay where they are; the list only points at them.
 */
export class Library {
  private entries: StoredEntry[] = [];
  private loaded = false;

  constructor(
    private readonly file: string,
    private readonly booksDir: string,
    private readonly coversDir: string,
  ) {}

  private coverFile(id: string): string {
    return path.join(this.coversDir, `${id}.jpg`);
  }

  private async load(): Promise<void> {
    if (this.loaded) return;
    this.loaded = true;
    try {
      this.entries = JSON.parse(await readFile(this.file, 'utf8')) as StoredEntry[];
    } catch {
      // First run with My books: list the books downloaded before it existed.
      this.entries = await this.scanDownloads();
      if (this.entries.length) await this.save();
    }
  }

  private async scanDownloads(): Promise<StoredEntry[]> {
    let names: string[];
    try {
      names = await readdir(this.booksDir);
    } catch {
      return [];
    }
    const entries: StoredEntry[] = [];
    for (const name of names.filter((n) => /\.(epub|ebrl|zip)$/i.test(n))) {
      const file = path.join(this.booksDir, name);
      const { mtimeMs } = await stat(file);
      entries.push({
        id: `${Math.round(mtimeMs).toString(36)}${entries.length}`,
        file,
        // Downloads are saved as "<title> <timestamp>.<ext>"; the real title replaces this when opened.
        title: name.replace(/ \d+\.\w+$/, '').replace(/\.\w+$/, ''),
        authors: [],
        format: /\.epub$/i.test(name) ? 'epub' : 'daisy3',
        downloaded: true,
        addedAt: mtimeMs,
        lastOpened: mtimeMs,
      });
    }
    return entries;
  }

  private save(): Promise<void> {
    return writeFile(this.file, JSON.stringify(this.entries, null, 2));
  }

  /**
   * Adds a just-opened book, or moves it to the top if it is already listed. `source` is given
   * for downloads; `cover` reads the book's cover picture, if it has one.
   */
  async record(
    file: string,
    info: BookInfo,
    source?: BookSource,
    cover?: () => Promise<Uint8Array | undefined>,
    makeCover?: CoverMaker,
    asked?: AskedBook,
  ): Promise<string> {
    await this.load();
    const now = Date.now();
    const existing = this.entries.find((e) => e.file === file);
    const entry: StoredEntry = existing ?? {
      id: `${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      file,
      title: '',
      authors: [],
      format: info.format,
      downloaded: path.dirname(file) === this.booksDir,
      addedAt: now,
      lastOpened: now,
    };
    entry.title = info.metadata.title || path.basename(file);
    entry.authors = info.metadata.authors;
    entry.format = info.format;
    entry.identifier = info.metadata.identifier;
    entry.narrated = info.narration.length > 0;
    entry.kind = bookKind(info);
    entry.asked = asked ?? entry.asked;
    entry.lastOpened = now;
    // Books listed before sources were kept: one the app didn't download came from this computer.
    entry.source = source ?? entry.source ?? (entry.downloaded ? undefined : 'device');
    entry.language = info.metadata.language;
    entry.publisher = info.metadata.publisher;
    entry.narrators = info.metadata.narrators;
    const accessibility = (info.metadata.entries ?? []).filter((e) => ACCESSIBILITY.test(e.name));
    entry.accessibility = accessibility.length ? accessibility : undefined;
    if (!existing) this.entries.push(entry);
    if (!entry.cover && cover && makeCover) {
      try {
        const bytes = await cover();
        const thumb = bytes && makeCover(bytes);
        if (thumb) {
          await mkdir(this.coversDir, { recursive: true });
          await writeFile(this.coverFile(entry.id), thumb);
          entry.cover = true;
        }
      } catch {
        // A book without a usable cover is listed without one.
      }
    }
    await this.save();
    return entry.id;
  }

  /**
   * The book in the list that `file` is another copy of: the same title, authors, format and identifier.
   * When that one's file is gone (the book was moved or renamed), its entry gets this file instead,
   * keeping its tags and how far it was read.
   */
  async copyOf(file: string, info: Pick<BookInfo, 'metadata' | 'format' | 'narration'>): Promise<{ title: string; file: string } | undefined> {
    await this.load();
    const title = norm(info.metadata.title ?? '');
    if (!title || this.entries.some((e) => e.file === file)) return undefined;
    const same = this.entries.filter(
      (e) =>
        norm(e.title) === title &&
        e.format === info.format &&
        norm(e.authors.join()) === norm(info.metadata.authors.join()) &&
        mayEqual(e.identifier, info.metadata.identifier) &&
        mayEqual(e.narrated, info.narration.length > 0),
    );
    const mine = same.find((e) => existsSync(e.file));
    if (mine) return { title: mine.title, file: mine.file };
    if (same[0]) {
      same[0].file = file;
      same[0].downloaded = path.dirname(file) === this.booksDir;
      await this.save();
    }
    return undefined;
  }

  /** The book downloaded from this library before, if it is still here. */
  async downloaded(source: BookSource, asked: AskedBook): Promise<{ title: string; file: string } | undefined> {
    await this.load();
    const title = norm(asked.title);
    const mine = this.entries.find((e) => {
      if (e.source !== source || !existsSync(e.file)) return false;
      if (e.asked) return norm(e.asked.title) === title && norm(e.asked.key) === norm(asked.key);
      // Downloaded before AbleRead kept what was asked for: the book's own title, and what else is known.
      if (norm(e.title) !== title) return false;
      if (source === 'sugamya') return e.format.slice(0, 4) === norm(asked.key).slice(0, 4);
      const [theirs, ours] = [names(asked.authors ?? []), names(e.authors)];
      return !theirs.size || !ours.size || [...theirs].some((n) => ours.has(n));
    });
    return mine && { title: mine.title, file: mine.file };
  }

  /**
   * Looks into the books listed before AbleRead kept what they have, the last read first and one at a
   * time. A book that can't be opened is left as it is, and tried again when AbleRead next starts.
   */
  async findKinds(read: (file: string) => Promise<BookInfo>, found: (id: string, format: BookInfo['format'], kind: BookKind) => void): Promise<void> {
    await this.load();
    for (const entry of [...this.entries].sort((a, b) => b.lastOpened - a.lastOpened)) {
      if (entry.kind || !existsSync(entry.file)) continue;
      try {
        const info = await read(entry.file);
        // Opened or removed meanwhile.
        if (entry.kind || !this.entries.includes(entry)) continue;
        entry.format = info.format;
        entry.kind = bookKind(info);
        await this.save();
        found(entry.id, entry.format, entry.kind);
        // A pause between books: the reader may be reading meanwhile.
        await new Promise((resolve) => setTimeout(resolve, 300));
      } catch {
        // Said when the reader opens it.
      }
    }
  }

  /** Most recently read first. */
  async list(): Promise<LibraryEntry[]> {
    await this.load();
    return [...this.entries]
      .sort((a, b) => b.lastOpened - a.lastOpened)
      .map((e) => ({
        id: e.id,
        title: e.title,
        authors: e.authors,
        format: e.format,
        kind: e.kind,
        downloaded: e.downloaded,
        addedAt: e.addedAt,
        lastOpened: e.lastOpened,
        missing: !existsSync(e.file),
        source: e.source ?? (e.downloaded ? undefined : 'device'),
        tags: e.tags ?? [],
        finished: e.finished ?? false,
        percent: e.percent,
        language: e.language,
        publisher: e.publisher,
        narrators: e.narrators ?? [],
        accessibility: e.accessibility ?? [],
        cover: e.cover ? `reader://covers/${e.id}.jpg` : undefined,
      }));
  }

  /** The cover thumbnail's bytes, for the reader://covers/ address. */
  async coverBytes(id: string): Promise<Uint8Array | undefined> {
    if (!/^[\w-]+$/.test(id)) return undefined;
    try {
      return await readFile(this.coverFile(id));
    } catch {
      return undefined;
    }
  }

  /** Changes a book's tags, finished mark or how far it has been read. */
  async update(id: string, patch: LibraryPatch): Promise<void> {
    await this.load();
    const entry = this.entries.find((e) => e.id === id);
    if (!entry) return;
    if (patch.tags) entry.tags = [...new Set(patch.tags.map((t) => t.trim()).filter(Boolean))];
    if (patch.finished !== undefined) entry.finished = patch.finished;
    if (patch.percent !== undefined && Number.isFinite(patch.percent)) entry.percent = Math.min(100, Math.max(0, Math.round(patch.percent)));
    await this.save();
  }

  /** Marks the book in this file finished (the reader came to its end). */
  async finished(file: string): Promise<void> {
    await this.load();
    const entry = this.entries.find((e) => e.file === file);
    if (!entry || entry.finished) return;
    entry.finished = true;
    await this.save();
  }

  async fileFor(id: string): Promise<string | undefined> {
    await this.load();
    return this.entries.find((e) => e.id === id)?.file;
  }

  /** Takes a book off the list, deleting its file only if the app downloaded it. */
  async remove(id: string): Promise<void> {
    await this.load();
    const entry = this.entries.find((e) => e.id === id);
    if (!entry) return;
    this.entries = this.entries.filter((e) => e !== entry);
    await this.save();
    if (entry.downloaded) await rm(entry.file, { force: true });
    await rm(this.coverFile(entry.id), { force: true });
  }
}
