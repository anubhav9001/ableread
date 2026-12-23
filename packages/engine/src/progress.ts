import type { Resource } from './model.js';

/** A size for people: "850 KB", "12.3 MB", "1.2 GB". */
export function sizeText(bytes: number): string {
  if (bytes < 1_000_000) return `${Math.max(1, Math.round(bytes / 1000))} KB`;
  // "12 MB", not "12.0 MB": it is spoken.
  const short = (n: number, digits: number) => n.toFixed(digits).replace(/\.0$/, '');
  if (bytes < 1_000_000_000) return `${short(bytes / 1_000_000, bytes < 100_000_000 ? 1 : 0)} MB`;
  return `${short(bytes / 1_000_000_000, 1)} GB`;
}

/** How far a download is: "40 percent, 12 MB of 30 MB", or "12 MB so far" when the size isn't known. */
export function downloadProgressText(received: number, total: number): string {
  if (total > 0) return `${Math.min(100, Math.floor((received * 100) / total))} percent, ${sizeText(received)} of ${sizeText(total)}`;
  return `${sizeText(received)} so far`;
}

/**
 * Changes when the reader should hear how a download is going: every 10 percent, or every
 * 10 MB when the size isn't known. Starts at 0.
 */
export function downloadStep(received: number, total: number): number {
  return total > 0 ? Math.min(10, Math.floor((received * 10) / total)) : Math.floor(received / 10_000_000);
}

/**
 * Where each document of the reading order starts, as a fraction (0 to 1) of the whole text, and
 * then 1 for the end: one more entry than there are documents. Documents count by their size, so
 * a title page is not a tenth of a book of ten files. When a size isn't known they count equally.
 */
export function sectionStarts(readingOrder: readonly Resource[]): number[] {
  if (!readingOrder.length) return [];
  const isText = (r: Resource) => /html|xml|dtbook/i.test(r.mediaType);
  const sized = readingOrder.filter(isText).every((r) => r.size !== undefined);
  let weights = readingOrder.map((r) => (isText(r) ? (sized ? Math.max(1, r.size!) : 1) : 0));
  if (!weights.some(Boolean)) weights = weights.map(() => 1);
  const total = weights.reduce((a, b) => a + b, 0);
  let sum = 0;
  return [0, ...weights.map((w, i) => (i === weights.length - 1 ? 1 : (sum += w) / total))];
}

/** How far through the book (0 to 1) a place is: `within` (0 to 1) of the document at `index`. */
export function fractionThrough(starts: readonly number[], index: number, within: number): number {
  const from = starts[index] ?? 0;
  return from + within * ((starts[index + 1] ?? 1) - from);
}

/** The place a fraction (0 to 1) of the way through: fractionThrough the other way round. */
export function placeAtFraction(starts: readonly number[], fraction: number): { index: number; within: number } {
  const at = Math.min(Math.max(fraction, 0), 0.9999);
  let index = 0;
  while (index < starts.length - 2 && starts[index + 1]! <= at) index++;
  const from = starts[index] ?? 0;
  const length = (starts[index + 1] ?? 1) - from;
  return { index, within: length > 0 ? Math.min(Math.max((at - from) / length, 0), 0.9999) : 0 };
}
