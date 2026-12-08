import { describe, expect, it } from 'vitest';
import { findText } from '../src/find-text.js';

describe('findText (finding a highlight again)', () => {
  it('finds words whatever the white space between them', () => {
    const hay = 'Chapter 1\nThe quick   brown\nfox jumps.';
    const found = findText(hay, 'quick brown fox', 0)!;
    expect(hay.slice(found.start, found.end)).toBe('quick   brown\nfox');
  });

  it('picks the copy nearest where the highlight was', () => {
    const hay = 'the end. the end. the end.';
    expect(findText(hay, 'the end', 9)).toEqual({ start: 9, end: 16 });
    expect(findText(hay, 'the end', 30)).toEqual({ start: 18, end: 25 });
  });

  it('finds a long passage when something was added in its middle', () => {
    const needle = 'First item of the list goes here. Second item of the list goes here too.';
    const hay = `Before. First item of the list goes here.\n• Second item of the list goes here too. After.`;
    const found = findText(hay, needle, 0)!;
    expect(hay.slice(found.start, found.end)).toBe('First item of the list goes here.\n• Second item of the list goes here too.');
  });

  it('gives nothing for words that are not there', () => {
    expect(findText('some text', 'other words', 0)).toBeUndefined();
    expect(findText('some text', '   ', 0)).toBeUndefined();
  });
});
