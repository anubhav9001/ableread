/**
 * Books come from anywhere, so nothing a book says about its own size is trusted. These limits
 * are far above real books (a long DAISY audio book is 1 to 2 GB, and its sound hardly
 * compresses) and stop a crafted one from filling the memory or hanging the app.
 * The phone app has the same limits for unpacking: apps/mobile/lib/unpack_book.dart.
 */
const MB = 1024 * 1024;

export const BOOK_LIMITS = {
  /** The book file itself. It is held in memory, and Node reads no file over 2 GB. */
  archiveBytes: 2048 * MB - 1,
  entries: 50_000,
  /** One file in the book. A zip inside the zip (as Sugamya Pustakalaya sends) is also one. */
  fileBytes: 2048 * MB - 1,
  /** One text file (a chapter, a package file): it is parsed whole. */
  textBytes: 100 * MB,
  /** Everything in the book, unpacked. */
  totalBytes: 4096 * MB,
  /** Unpacked size over file size, for books that unpack to more than ratioFromBytes. */
  ratio: 100,
  ratioFromBytes: 200 * MB,
  /** Time to open a book, and to unpack one file of an open book. */
  openMs: 180_000,
  fileMs: 60_000,
};

export type BookLimits = typeof BOOK_LIMITS;

/** The book goes past a limit above. The message is technical, for the log. */
export class BookLimitError extends Error {
  override name = 'BookLimitError';
}

const TEXT = /\.(x?html?|xml|opf|ncx|smil|css|svg|txt)$/i;

/** Refuses a file in a book that is too large, by its size and kind. */
export function checkFileSize(path: string, size: number, limits: BookLimits = BOOK_LIMITS): void {
  const most = TEXT.test(path) ? limits.textBytes : limits.fileBytes;
  if (size > most) throw new BookLimitError(`A file in the book is too large: ${size} bytes, at most ${most}`);
}
