import { describe, expect, it } from 'vitest';
import { canonicalLanguage, dominantScript, languageDirection, passageLanguage, primaryLanguage } from '../src/index.js';

describe('the language a passage is read in', () => {
  it('finds the main script of a passage', () => {
    expect(dominantScript('Libraries lend books.')).toBe('Latin');
    expect(dominantScript('पुस्तकालय किताबें देते हैं।')).toBe('Devanagari');
    expect(dominantScript('গ্রন্থাগার বই দেয়')).toBe('Bengali');
    expect(dominantScript('நூலகம் புத்தகங்கள்')).toBe('Tamil');
    expect(dominantScript('12, 13.')).toBeUndefined();
    expect(dominantScript('ab')).toBeUndefined();
    // Half English, half Hindi: no clear script.
    expect(dominantScript('Library पुस्तकालय')).toBeUndefined();
  });

  it('keeps what the book says when the letters agree', () => {
    expect(passageLanguage('en-IN', 'An English sentence.', 'en-IN')).toBe('en-IN');
    expect(passageLanguage('hi', 'हिंदी का वाक्य।', 'hi')).toBe('hi');
    // A sentence quoting one Hindi word stays English.
    expect(passageLanguage('en', 'The word पुस्तक means book.', 'en')).toBe('en');
  });

  it('follows the letters when they are another script', () => {
    // A Hindi passage in a book marked English.
    expect(passageLanguage('en-IN', 'यह हिंदी का अनुच्छेद है।', 'en-IN')).toBe('hi');
    // An English passage in a Hindi book.
    expect(passageLanguage('hi', 'This paragraph is in English.', 'hi')).toBe('en');
    // A Devanagari passage in a Marathi book is Marathi, not Hindi.
    expect(passageLanguage('en', 'हे मराठी वाक्य आहे.', 'mr-IN')).toBe('mr-IN');
    // Urdu letters in an English book.
    expect(passageLanguage('en', 'یہ اردو کا جملہ ہے', 'en')).toBe('ur');
    expect(passageLanguage('en', 'இது தமிழ் வாக்கியம்', 'en')).toBe('ta');
  });

  it('gives a passage in the book language the book tag', () => {
    expect(passageLanguage('en', 'An English quotation.', 'en-IN')).toBe('en-IN');
    expect(passageLanguage('fr', 'Une phrase en français.', 'en-IN')).toBe('fr');
    expect(passageLanguage('', 'Text with no stated language.', 'en-GB')).toBe('en-GB');
  });

  it('reads the first part of a tag', () => {
    expect(primaryLanguage('en-IN')).toBe('en');
    expect(primaryLanguage('HI_in')).toBe('hi');
  });

  it('knows three-letter codes as their two-letter ones (issue 47)', () => {
    expect(primaryLanguage('eng')).toBe('en');
    expect(primaryLanguage('hin')).toBe('hi');
    expect(primaryLanguage('eng-IN')).toBe('en');
    // Languages with only a three-letter code keep it.
    expect(primaryLanguage('sat')).toBe('sat');
    expect(passageLanguage('eng', 'An English sentence.', 'eng')).toBe('en');
    expect(passageLanguage('eng', 'An English sentence.', 'en-IN')).toBe('en-IN');
    expect(passageLanguage('eng', 'यह हिंदी का अनुच्छेद है।', 'eng')).toBe('hi');
    expect(passageLanguage('hin', 'This paragraph is in English.', 'hin')).toBe('en');
    expect(languageDirection('urd')).toBe('rtl');
    expect(languageDirection('eng')).toBe('ltr');
  });

  it('keeps a tag that is not valid, and an empty one', () => {
    expect(canonicalLanguage('')).toBe('');
    expect(canonicalLanguage('hin_in')).toBe('hi-IN');
    expect(canonicalLanguage('not a language')).toBe('not a language');
  });
});
