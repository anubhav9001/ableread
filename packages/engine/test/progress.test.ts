import { describe, expect, it } from 'vitest';
import { downloadProgressText, downloadStep, fractionThrough, placeAtFraction, sectionStarts, sizeText } from '../src/index.js';

describe('download progress', () => {
  it('says sizes for people', () => {
    expect(sizeText(273_140)).toBe('273 KB');
    expect(sizeText(12_340_000)).toBe('12.3 MB');
    expect(sizeText(156_000_000)).toBe('156 MB');
    expect(sizeText(1_250_000_000)).toBe('1.3 GB');
  });

  it('says how far a download is', () => {
    expect(downloadProgressText(12_000_000, 30_000_000)).toBe('40 percent, 12 MB of 30 MB');
    expect(downloadProgressText(30_000_000, 30_000_000)).toBe('100 percent, 30 MB of 30 MB');
    expect(downloadProgressText(12_000_000, 0)).toBe('12 MB so far');
  });

  it('steps every 10 percent, or every 10 MB without a size', () => {
    expect([0, 9, 10, 55, 100].map((p) => downloadStep(p * 1000, 100_000))).toEqual([0, 0, 1, 5, 10]);
    expect([0, 9_999_999, 10_000_000, 25_000_000].map((b) => downloadStep(b, 0))).toEqual([0, 0, 1, 2]);
  });
});

describe('progress through the text', () => {
  const doc = (size?: number, mediaType = 'application/xhtml+xml') => ({ path: 'x', mediaType, ...(size === undefined ? {} : { size }) });

  it('counts documents by their size, not equally', () => {
    // A Kannada textbook from Sugamya Pustakalaya: the first page after the title page said 9%.
    const sizes = [1089, 5099, 7020, 3775, 21043, 20154, 26349, 27231, 25292, 15955, 52515];
    const starts = sectionStarts(sizes.map((s) => doc(s)));
    expect(starts).toHaveLength(12);
    expect([1, 5, 8, 10, 11].map((i) => Math.round(starts[i]! * 100))).toEqual([1, 19, 54, 74, 100]);
    expect(fractionThrough(starts, 0, 0)).toBe(0);
  });

  it('counts them equally when a size is not known, and leaves out what is not text', () => {
    expect(sectionStarts([doc(10), doc()])).toEqual([0, 0.5, 1]);
    expect(sectionStarts([doc(10), doc(99, 'image/png'), doc(30)])).toEqual([0, 0.25, 0.25, 1]);
    expect(sectionStarts([])).toEqual([]);
  });

  it('goes to the place it says', () => {
    const starts = sectionStarts([doc(10), doc(99, 'image/png'), doc(30), doc(60)]);
    for (const f of [0, 0.05, 0.1, 0.39, 0.4, 0.75, 0.99]) {
      const { index, within } = placeAtFraction(starts, f);
      expect(fractionThrough(starts, index, within)).toBeCloseTo(f, 6);
      expect(index).not.toBe(1);
    }
    expect(placeAtFraction(starts, 1).index).toBe(3);
  });
});
