// The language each passage is read aloud in: what the book says, corrected by the letters
// the passage is written in (a Hindi quotation in a book marked English, an English sentence
// in a Hindi book), so the voice for that language reads it.

import { guessRtlLanguage } from './direction.js';
import { canonicalLanguage } from './language-tag.js';

/** Writing systems, and the language a passage in one is read in when the book doesn't say. */
const SCRIPTS: [script: string, test: RegExp, language: string][] = [
  ['Latin', /\p{Script=Latin}/u, 'en'],
  ['Devanagari', /\p{Script=Devanagari}/u, 'hi'],
  ['Bengali', /\p{Script=Bengali}/u, 'bn'],
  ['Gurmukhi', /\p{Script=Gurmukhi}/u, 'pa'],
  ['Gujarati', /\p{Script=Gujarati}/u, 'gu'],
  ['Oriya', /\p{Script=Oriya}/u, 'or'],
  ['Tamil', /\p{Script=Tamil}/u, 'ta'],
  ['Telugu', /\p{Script=Telugu}/u, 'te'],
  ['Kannada', /\p{Script=Kannada}/u, 'kn'],
  ['Malayalam', /\p{Script=Malayalam}/u, 'ml'],
  ['Sinhala', /\p{Script=Sinhala}/u, 'si'],
  ['Ol_Chiki', /\p{Script=Ol_Chiki}/u, 'sat'],
  ['Meetei_Mayek', /\p{Script=Meetei_Mayek}/u, 'mni'],
  ['Arabic', /\p{Script=Arabic}/u, 'ar'],
  ['Hebrew', /\p{Script=Hebrew}/u, 'he'],
  ['Cyrillic', /\p{Script=Cyrillic}/u, 'ru'],
  ['Greek', /\p{Script=Greek}/u, 'el'],
  ['Thai', /\p{Script=Thai}/u, 'th'],
  ['Tibetan', /\p{Script=Tibetan}/u, 'bo'],
  ['Hangul', /\p{Script=Hangul}/u, 'ko'],
  ['Kana', /[\p{Script=Hiragana}\p{Script=Katakana}]/u, 'ja'],
  ['Han', /\p{Script=Han}/u, 'zh'],
];

/** Which script each language is written in, for the languages whose script is clear. */
const LANGUAGE_SCRIPT: Record<string, string> = {};
const written = (script: string, languages: string) => {
  for (const l of languages.split(' ')) LANGUAGE_SCRIPT[l] = script;
};
written(
  'Latin',
  'en fr de es it pt nl sv no nb nn da fi is pl cs sk hu ro tr id ms vi sw la ga cy eu ca gl et lv lt sl hr bs sq mt af zu xh yo ig ha so tl fil kha lus',
);
written('Devanagari', 'hi mr ne sa kok mai bho doi brx mwr hne raj');
written('Bengali', 'bn as');
written('Gurmukhi', 'pa');
written('Gujarati', 'gu');
written('Oriya', 'or');
written('Tamil', 'ta');
written('Telugu', 'te');
written('Kannada', 'kn tcy');
written('Malayalam', 'ml');
written('Sinhala', 'si');
written('Ol_Chiki', 'sat');
written('Arabic', 'ar ur fa ps sd ks ug ckb');
written('Hebrew', 'he yi');
written('Cyrillic', 'ru uk be bg mk kk ky tg mn');
written('Greek', 'el');
written('Thai', 'th');
written('Tibetan', 'bo dz');
written('Hangul', 'ko');
written('Kana', 'ja');
written('Han', 'zh');

/** The first part of a language tag, lower case: "en" for "en-IN" and for "eng". */
export function primaryLanguage(lang: string): string {
  return canonicalLanguage(lang).toLowerCase().split('-')[0] ?? '';
}

/**
 * The script most of a text's letters are in, when it is clearly one (at least `share` of the
 * letters, and at least `fewest` of them); undefined for mixed or very short text.
 */
export function dominantScript(text: string, share = 0.6, fewest = 3): string | undefined {
  const counts = new Map<string, number>();
  let letters = 0;
  for (const ch of text) {
    if (!/\p{L}|\p{M}/u.test(ch)) continue;
    // Combining marks belong to the letters around them and aren't counted.
    if (/\p{M}/u.test(ch)) continue;
    letters++;
    for (const [script, test] of SCRIPTS) {
      if (test.test(ch)) {
        counts.set(script, (counts.get(script) ?? 0) + 1);
        break;
      }
    }
  }
  if (letters < fewest) return undefined;
  let best: string | undefined;
  let most = 0;
  for (const [script, n] of counts) {
    if (n > most) {
      best = script;
      most = n;
    }
  }
  return best && most / letters >= share && most >= fewest ? best : undefined;
}

/**
 * The language to read a passage in. `stated` is what the book says for the passage (its own
 * lang, or the document's); `bookLang` the book's own language. The stated language holds unless
 * the passage is clearly in a script that language isn't written in: then the book's language if
 * it is written in that script, else the script's usual language (Urdu, Persian or Hebrew guessed
 * from the letters for right-to-left text). A result in the book's language comes back as the
 * book's full tag, so "en" in an en-IN book is read by the Indian English voice. Tags come back
 * in their standard form ("en" for "eng"), the one voices are listed by.
 */
export function passageLanguage(stated: string, text: string, bookLang = stated): string {
  bookLang = canonicalLanguage(bookLang);
  const own = canonicalLanguage(stated) || bookLang;
  const script = dominantScript(text);
  let lang = own;
  const ownScript = LANGUAGE_SCRIPT[primaryLanguage(own)];
  if (script && ownScript && script !== ownScript) {
    const bookScript = LANGUAGE_SCRIPT[primaryLanguage(bookLang)];
    if (bookLang && bookScript === script) lang = bookLang;
    else if (script === 'Arabic' || script === 'Hebrew') lang = guessRtlLanguage(text) ?? SCRIPTS.find(([s]) => s === script)![2];
    else lang = SCRIPTS.find(([s]) => s === script)![2];
  }
  if (bookLang && lang && primaryLanguage(lang) === primaryLanguage(bookLang)) return bookLang;
  return lang;
}
