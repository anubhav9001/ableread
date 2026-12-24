import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { BOOK_LIMITS, BookLimitError, MemoryContainer, ZipContainer, openPublication } from '../src/index.js';
import { xmldomPlatform } from '../src/platform/xmldom.js';
import { epub3, zip } from './fixtures.js';

/** Changes a field of every central directory record (what a crafted archive lies in). */
function patch(data: Uint8Array, field: number, value: number): Uint8Array {
  const out = new Uint8Array(data);
  const view = new DataView(out.buffer);
  for (let i = 0; i + 46 < out.length; i++) if (view.getUint32(i, true) === 0x02014b50) view.setUint32(i + field, value, true);
  return out;
}
const UNPACKED_SIZE = 24;
const small = { ...BOOK_LIMITS, entries: 5, fileBytes: 1000, textBytes: 100, totalBytes: 3000 };

describe('zip archives', () => {
  it('reads stored and deflated files, names in UTF-8, and a Buffer that is part of a larger one', async () => {
    const big = new Uint8Array(3_000_000).map((_, i) => (i * 2654435761) >>> 24);
    const data = zipSync({ 'a.txt': [strToU8('stored'), { level: 0 }], 'ध्वनि/b.mp3': big, 'empty.css': new Uint8Array() });
    const shifted = new Uint8Array(data.length + 7);
    shifted.set(data, 7);
    const book = ZipContainer.fromBytes(shifted.subarray(7));
    expect(await book.readText('a.txt')).toBe('stored');
    expect(Buffer.from(await book.readBytes('ध्वनि/b.mp3')).equals(Buffer.from(big))).toBe(true);
    expect(await book.size('ध्वनि/b.mp3')).toBe(3_000_000);
    expect((await book.readBytes('empty.css')).length).toBe(0);
  });

  it('refuses too many files, too large files and too much in all, before unpacking', () => {
    const open = (files: Record<string, Uint8Array>) => () => ZipContainer.fromBytes(zipSync(files), small);
    const bytes = (n: number) => new Uint8Array(n);
    expect(open(Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`${n}.mp3`, bytes(500)])))).not.toThrow();
    expect(open(Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [`${n}.mp3`, bytes(1)])))).toThrow(BookLimitError);
    expect(open({ 'a.mp3': bytes(1001) })).toThrow(BookLimitError);
    expect(open({ 'a.xhtml': bytes(101) })).toThrow(BookLimitError);
    expect(open(Object.fromEntries([1, 2, 3, 4].map((n) => [`${n}.mp3`, bytes(900)])))).toThrow(BookLimitError);
    expect(() => ZipContainer.fromBytes(new Uint8Array(200), { ...small, archiveBytes: 100 })).toThrow(BookLimitError);
  });

  it('refuses a book that unpacks to hundreds of times its size', () => {
    const data = zipSync({ 'a.mp3': new Uint8Array(20_000), 'b.mp3': new Uint8Array(20_000) });
    expect(() => ZipContainer.fromBytes(data, { ...BOOK_LIMITS, ratioFromBytes: 10_000 })).toThrow(/from only/);
    expect(() => ZipContainer.fromBytes(data)).not.toThrow();
  });

  it('stops at the size the archive gave, when it lied', async () => {
    const data = zipSync({ 'a.mp3': new Uint8Array(50_000_000) });
    await expect(ZipContainer.fromBytes(patch(data, UNPACKED_SIZE, 1000)).readBytes('a.mp3')).rejects.toThrow(BookLimitError);
    // More than deflate can ever give: refused without setting the memory aside.
    expect(() => ZipContainer.fromBytes(patch(zipSync({ 'a.mp3': new Uint8Array(10) }), UNPACKED_SIZE, 1e9))).toThrow(BookLimitError);
  });

  it('gives up when unpacking takes too long', async () => {
    const book = ZipContainer.fromBytes(zipSync({ 'a.mp3': new Uint8Array(1000) }), { ...BOOK_LIMITS, fileMs: -1 });
    await expect(book.readBytes('a.mp3')).rejects.toThrow(/too long/);
    await expect(openPublication(ZipContainer.fromBytes(zip(epub3())), xmldomPlatform, 0, Date.now() - 1)).rejects.toThrow(/too long/);
  });

  it('refuses a huge text file in an unzipped book too', async () => {
    const book = new MemoryContainer({ 'a.xhtml': new Uint8Array(BOOK_LIMITS.textBytes + 1), 'a.mp3': new Uint8Array(1) });
    await expect(book.readText('a.xhtml')).rejects.toThrow(BookLimitError);
  });

  it('survives damaged archives: cut short, or with any byte changed', async () => {
    const data = zip(epub3());
    const attempts: Uint8Array[] = [];
    for (let n = 0; n < data.length; n += 41) attempts.push(data.slice(0, n));
    for (let n = 0; n < data.length; n += 3) {
      const bad = new Uint8Array(data);
      bad[n] = bad[n]! ^ 0xff;
      attempts.push(bad);
    }
    for (const bytes of attempts) {
      try {
        const book = ZipContainer.fromBytes(bytes);
        for (const path of book.paths) await book.readBytes(path);
      } catch (err) {
        expect(err).toBeInstanceOf(Error);
      }
    }
  });
});
