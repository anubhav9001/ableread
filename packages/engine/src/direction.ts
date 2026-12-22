// Text direction: right to left (Arabic, Urdu, Persian, Hebrew...) or left to right.

import { canonicalLanguage } from './language-tag.js';

export type TextDirection = 'ltr' | 'rtl';

/** Letters of the scripts written right to left. */
const RTL_LETTER =
  /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}\p{Script=Samaritan}\p{Script=Mandaic}\p{Script=Adlam}\p{Script=Hanifi_Rohingya}]/u;
/** Any letter (with RTL_LETTER, the ones written left to right). */
const LETTER = /\p{L}/u;
const LETTERS = /\p{L}/gu;

/** Languages written right to left, by their primary subtag. */
const RTL_LANGUAGES = new Set([
  'ar', 'arc', 'ckb', 'dv', 'fa', 'he', 'iw', 'ks', 'ps', 'sd', 'syr', 'ug', 'ur', 'yi', 'ji', 'prs', 'azb', 'bal', 'bqi', 'glk', 'lrc', 'mzn', 'nqo', 'rhg', 'sdh',
]);

/**
 * The direction a language is written in, from its tag ("ur", "ar-EG", "ks-Arab"), or undefined
 * when the tag doesn't say (empty, or a language written either way).
 */
export function languageDirection(lang: string | undefined): TextDirection | undefined {
  const tag = canonicalLanguage(lang ?? '').toLowerCase();
  if (!tag) return undefined;
  const [primary = '', ...rest] = tag.split('-');
  // A script subtag decides: Punjabi in Shahmukhi (pa-Arab) is right to left, Kashmiri in Devanagari isn't.
  const script = rest.find((s) => s.length === 4);
  if (script) return ['arab', 'hebr', 'syrc', 'thaa', 'nkoo', 'adlm', 'rohg', 'mand', 'samr'].includes(script) ? 'rtl' : 'ltr';
  return RTL_LANGUAGES.has(primary) ? 'rtl' : 'ltr';
}

/** Whether a text has any letter of a script written right to left. */
export function hasRtlLetter(text: string): boolean {
  return RTL_LETTER.test(text);
}

/** The direction of a piece of text from its first letter (as HTML's dir="auto"), or undefined when it has none. */
export function firstStrongDirection(text: string): TextDirection | undefined {
  for (const ch of text) {
    if (RTL_LETTER.test(ch)) return 'rtl';
    if (LETTER.test(ch)) return 'ltr';
  }
  return undefined;
}

/**
 * The direction most of a text is written in, judged from up to `sample` letters, or undefined
 * when it has too few letters to tell. A mostly Urdu book with English names in it is right to left.
 */
export function mainDirection(text: string, sample = 4000, fewest = 20): TextDirection | undefined {
  let rtl = 0;
  let all = 0;
  for (const [ch] of text.matchAll(LETTERS)) {
    all++;
    if (RTL_LETTER.test(ch)) rtl++;
    if (all >= sample) break;
  }
  if (all < fewest || all === 0) return undefined;
  return rtl * 2 > all ? 'rtl' : 'ltr';
}

/** A direction given in markup (dir="rtl"), or undefined for none, "auto" or anything else. */
export function explicitDirection(value: string | null | undefined): TextDirection | undefined {
  const v = (value ?? '').trim().toLowerCase();
  return v === 'rtl' || v === 'ltr' ? v : undefined;
}

/**
 * The direction to show a document in: as its markup says, else as most of its text is written,
 * else by its language, else the book's.
 */
export function documentDirection(options: {
  dir?: string | null;
  text?: string;
  lang?: string;
  fallback?: TextDirection;
}): TextDirection {
  return (
    explicitDirection(options.dir) ??
    mainDirection(options.text ?? '') ??
    languageDirection(options.lang) ??
    options.fallback ??
    'ltr'
  );
}

/**
 * The paragraphs (lines) of a text that read right to left, as [start, end) ranges, neighbours
 * joined. Each is judged by most of its letters, so an Urdu line that starts with an English
 * word is still right to left; a paragraph with no letters goes with the one before it.
 */
export function rtlParagraphs(text: string, base: TextDirection = 'ltr'): [number, number][] {
  const ranges: [number, number][] = [];
  let start = 0;
  let previous = base;
  while (start <= text.length) {
    const nl = text.indexOf('\n', start);
    const end = nl < 0 ? text.length : nl;
    const dir = mainDirection(text.slice(start, end), 400, 1) ?? previous;
    if (dir === 'rtl') {
      const last = ranges[ranges.length - 1];
      // Up to and including the line break, so the paragraph mark carries the direction too.
      const stop = Math.min(text.length, end + 1);
      if (last && last[1] === start) last[1] = stop;
      else ranges.push([start, stop]);
    }
    previous = dir;
    if (nl < 0) break;
    start = nl + 1;
  }
  return ranges;
}

/** Letters used in Urdu but not Arabic or Persian: ٹ ڈ ڑ ں ہ ھ ے and their kin. */
const URDU_ONLY = /[ٹڈڑںڻہۂۃھےۓ]/u;
/** Persian letters that Arabic doesn't use: پ چ ژ گ, and Persian kaf and yeh. */
const PERSIAN = /[پچژگکی]/u;
/** Arabic's own letters: teh marbuta, alef maksura, Arabic yeh, and kaf. */
const ARABIC_ONLY = /[ةىيك]/u;

/**
 * The likely language of right-to-left text, from the letters it uses: Hebrew, Urdu, Persian or
 * Arabic, or undefined when it isn't right-to-left text. For books that label their Urdu or
 * Arabic as English (many do), so the voice and the screen reader read it in the right language.
 */
export function guessRtlLanguage(text: string): string | undefined {
  if (mainDirection(text, 4000, 1) !== 'rtl') return undefined;
  if (/\p{Script=Hebrew}/u.test(text) && !/\p{Script=Arabic}/u.test(text)) return 'he';
  if (/\p{Script=Syriac}/u.test(text)) return 'syr';
  if (/\p{Script=Thaana}/u.test(text)) return 'dv';
  if (URDU_ONLY.test(text)) return 'ur';
  if (PERSIAN.test(text) && !ARABIC_ONLY.test(text)) return 'fa';
  return /\p{Script=Arabic}/u.test(text) ? 'ar' : undefined;
}

/**
 * The language to use for a piece of text: its stated language, unless the text is right to left
 * and the language isn't one written that way (a book labelled en-IN that is in Urdu); then a
 * guess from its letters.
 */
export function effectiveLanguage(lang: string, text: string): string {
  if (languageDirection(lang) === 'rtl') return lang;
  return guessRtlLanguage(text) ?? lang;
}
