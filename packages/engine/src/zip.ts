import { Inflate } from 'fflate';
import { BOOK_LIMITS, BookLimitError, checkFileSize, type BookLimits } from './limits.js';

export interface ZipEntry {
  name: string;
  /** Unpacked size in bytes, as the archive says. unpackEntry never gives more. */
  size: number;
  compressedSize: number;
  method: number;
  /** Where the entry's local header is. */
  offset: number;
}

const STORED = 0;
const DEFLATED = 8;
/** No deflate stream unpacks to more than this many times its size. */
const MOST_DEFLATE = 1032;

/** Lists a zip's files, refusing an archive that goes past the limits before anything is unpacked. */
export function listZip(data: Uint8Array, limits: BookLimits = BOOK_LIMITS): Map<string, ZipEntry> {
  if (data.length > limits.archiveBytes) throw new BookLimitError(`The book file is too large: ${data.length} bytes`);
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const u16 = (at: number) => view.getUint16(at, true);
  const u32 = (at: number) => view.getUint32(at, true);
  const u64 = (at: number) => Number(view.getBigUint64(at, true));

  // The end record: at the end, before a comment of up to 65,535 bytes.
  let end = data.length - 22;
  const first = Math.max(0, end - 0xffff);
  while (end >= first && u32(end) !== 0x06054b50) end--;
  if (end < first) throw new Error('Not a zip archive');
  let count = u16(end + 8);
  let at = u32(end + 16);
  if (end >= 20 && u32(end - 20) === 0x07064b50) {
    const end64 = u64(end - 12);
    if (end64 + 56 <= data.length && u32(end64) === 0x06064b50) {
      count = u64(end64 + 32);
      at = u64(end64 + 48);
    }
  }
  if (count > limits.entries) throw new BookLimitError(`Too many files in the book: ${count}`);

  const entries = new Map<string, ZipEntry>();
  let total = 0;
  for (let i = 0; i < count; i++) {
    if (at + 46 > data.length || u32(at) !== 0x02014b50) break;
    const nameEnd = at + 46 + u16(at + 28);
    const extraEnd = nameEnd + u16(at + 30);
    if (extraEnd > data.length) break;
    const utf8 = (u16(at + 8) & 0x800) !== 0;
    const name = decodeName(data.subarray(at + 46, nameEnd), utf8);
    let compressedSize = u32(at + 20);
    let size = u32(at + 24);
    let offset = u32(at + 42);
    // Zip64: only the sizes that did not fit are there, in this order.
    for (let extra = nameEnd; extra + 4 <= extraEnd; extra += 4 + u16(extra + 2)) {
      if (u16(extra) !== 1) continue;
      let field = extra + 4;
      const next = (old: number) => {
        if (old !== 0xffffffff || field + 8 > extraEnd) return old;
        field += 8;
        return u64(field - 8);
      };
      size = next(size);
      compressedSize = next(compressedSize);
      offset = next(offset);
      break;
    }
    const method = u16(at + 10);
    if (method === STORED) size = compressedSize;
    if (!name.endsWith('/')) {
      checkFileSize(name, size, limits);
      if (method === DEFLATED && size > (compressedSize + 1) * MOST_DEFLATE) {
        throw new BookLimitError(`A file in the book claims an impossible size: ${size} bytes from ${compressedSize}`);
      }
      total += size;
      if (total > limits.totalBytes) throw new BookLimitError(`The book unpacks to more than ${limits.totalBytes} bytes`);
      entries.set(name, { name, size, compressedSize, method, offset });
    }
    at = extraEnd + u16(at + 32);
  }
  if (total > limits.ratioFromBytes && total > data.length * limits.ratio) {
    throw new BookLimitError(`The book unpacks to ${total} bytes from only ${data.length}`);
  }
  return entries;
}

function decodeName(bytes: Uint8Array, utf8: boolean): string {
  if (utf8) return new TextDecoder().decode(bytes);
  let name = '';
  for (const b of bytes) name += String.fromCharCode(b);
  return name;
}

/**
 * Unpacks one file, a piece at a time: it stops as soon as there is more than the archive said,
 * or at `deadline` (Date.now()), and lets the app do other things in between.
 */
export async function unpackEntry(data: Uint8Array, entry: ZipEntry, deadline: number): Promise<Uint8Array> {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (entry.offset + 30 > data.length) throw new Error('The zip archive is damaged');
  const start = entry.offset + 30 + view.getUint16(entry.offset + 26, true) + view.getUint16(entry.offset + 28, true);
  if (start + entry.compressedSize > data.length) throw new Error('The zip archive is cut short');
  const packed = data.subarray(start, start + entry.compressedSize);
  if (entry.method === STORED) return new Uint8Array(packed);
  if (entry.method !== DEFLATED) throw new Error(`Unknown compression type ${entry.method}`);

  const out = new Uint8Array(entry.size);
  let length = 0;
  const inflate = new Inflate((piece) => {
    if (length + piece.length > out.length) throw new BookLimitError('A file in the book is larger than the archive says');
    out.set(piece, length);
    length += piece.length;
  });
  const PIECE = 64 * 1024;
  let rested = Date.now();
  for (let at = 0; at < packed.length || at === 0; at += PIECE) {
    const now = Date.now();
    if (now > deadline) throw new BookLimitError('Unpacking the book took too long');
    if (now - rested > 50) {
      await new Promise((r) => setTimeout(r, 0));
      rested = Date.now();
    }
    inflate.push(packed.subarray(at, at + PIECE), at + PIECE >= packed.length);
  }
  return length === out.length ? out : out.slice(0, length);
}
