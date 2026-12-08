import { describe, expect, it } from 'vitest';
import {
  documentDirection,
  dtbookToHtml,
  explicitDirection,
  effectiveLanguage,
  firstStrongDirection,
  guessRtlLanguage,
  languageDirection,
  mainDirection,
  MemoryContainer,
  openPublication,
  rtlParagraphs,
} from '../src/index.js';
import { xmldomPlatform } from '../src/platform/xmldom.js';
import { epub3 } from './fixtures.js';

const urdu = 'سگمیہ پستکالیہ نابینا افراد کے لیے ایک آن لائن کتب خانہ ہے۔';
const english = 'Sugamya Pustakalaya is an online library for people with print disabilities.';

describe('text direction', () => {
  it('knows which languages are written right to left', () => {
    for (const lang of ['ar', 'ar-EG', 'ur', 'ur-IN', 'fa', 'he', 'iw', 'ps', 'sd', 'ks', 'yi', 'dv', 'ckb', 'pa-Arab', 'UR_pk']) {
      expect(languageDirection(lang), lang).toBe('rtl');
    }
    for (const lang of ['en', 'en-IN', 'hi', 'bn', 'ta', 'ks-Deva', 'sd-Deva', 'pa']) {
      expect(languageDirection(lang), lang).toBe('ltr');
    }
    expect(languageDirection('')).toBeUndefined();
    expect(languageDirection(undefined)).toBeUndefined();
  });

  it('takes a piece of text’s direction from its first letter, as dir="auto" does', () => {
    expect(firstStrongDirection(`12. ${urdu}`)).toBe('rtl');
    expect(firstStrongDirection(`“${english}”`)).toBe('ltr');
    expect(firstStrongDirection('AbleRead میں کتاب کھولیں')).toBe('ltr');
    expect(firstStrongDirection('12, 34.')).toBeUndefined();
    expect(firstStrongDirection('שלום')).toBe('rtl');
    expect(firstStrongDirection('مرحبا')).toBe('rtl');
  });

  it('judges a text by most of its letters, so English names in Urdu stay Urdu', () => {
    expect(mainDirection(`AbleRead ${urdu} ${urdu}`)).toBe('rtl');
    expect(mainDirection(`${english} (${'اردو'})`)).toBe('ltr');
    expect(mainDirection('Too short')).toBeUndefined();
    expect(mainDirection('Too short', 4000, 3)).toBe('ltr');
  });

  it('prefers the book’s own dir, then its text, then its language', () => {
    expect(explicitDirection(' RTL ')).toBe('rtl');
    expect(explicitDirection('auto')).toBeUndefined();
    expect(documentDirection({ dir: 'ltr', text: urdu, lang: 'ur' })).toBe('ltr');
    // Many Sugamya books say en-IN whatever they are written in.
    expect(documentDirection({ text: urdu, lang: 'en-IN' })).toBe('rtl');
    expect(documentDirection({ text: '', lang: 'ar' })).toBe('rtl');
    expect(documentDirection({ text: '' })).toBe('ltr');
    expect(documentDirection({ text: '', fallback: 'rtl' })).toBe('rtl');
  });

  it('guesses the language of right-to-left text from its letters', () => {
    expect(guessRtlLanguage(urdu)).toBe('ur');
    expect(guessRtlLanguage('مرحباً بكم في القارئ. هذا كتاب تجريبي باللغة العربية.')).toBe('ar');
    expect(guessRtlLanguage('این یک کتاب نمونه به زبان فارسی است که برای آزمایش نوشته شده.')).toBe('fa');
    expect(guessRtlLanguage('ברוכים הבאים לקורא. זהו ספר לדוגמה בעברית.')).toBe('he');
    expect(guessRtlLanguage(english)).toBeUndefined();
    // A book labelled en-IN that is in Urdu is read as Urdu; a stated right-to-left language stays.
    expect(effectiveLanguage('en-IN', urdu)).toBe('ur');
    expect(effectiveLanguage('sd', urdu)).toBe('sd');
    expect(effectiveLanguage('en-IN', english)).toBe('en-IN');
  });

  it('finds the right-to-left lines of a plain text, joining neighbours', () => {
    const text = [english, urdu, `AbleRead ${urdu}`, '45', english, urdu].join('\n');
    const lines = text.split('\n');
    const at = (i: number) => lines.slice(0, i).reduce((n, l) => n + l.length + 1, 0);
    // Lines 1 to 3 (an Urdu line starting with "AbleRead" is still Urdu; the page number "45"
    // goes with the Urdu before it), then line 5, to the end.
    expect(rtlParagraphs(text)).toEqual([
      [at(1), at(4)],
      [at(5), text.length],
    ]);
    expect(rtlParagraphs(english)).toEqual([]);
    expect(rtlParagraphs('')).toEqual([]);
  });

  it('reads an EPUB’s page-progression-direction', async () => {
    const files = epub3();
    files['OEBPS/package.opf'] = (files['OEBPS/package.opf'] as string).replace('<spine>', '<spine page-progression-direction="rtl">');
    const pub = await openPublication(new MemoryContainer(files), xmldomPlatform);
    expect(pub.metadata.direction).toBe('rtl');
    const plain = await openPublication(new MemoryContainer(epub3()), xmldomPlatform);
    expect(plain.metadata.direction).toBeUndefined();
  });

  it('keeps a DTBook element’s dir', () => {
    const dtbook = xmldomPlatform.parseXml(`<?xml version="1.0"?>
<dtbook xmlns="http://www.daisy.org/z3986/2005/dtbook/" xml:lang="ur"><book><bodymatter>
  <level1><p id="a" dir="rtl">${urdu}</p><p id="b" dir="ltr" xml:lang="en">${english}</p></level1>
</bodymatter></book></dtbook>`);
    const html = dtbookToHtml(dtbook);
    expect(html).toContain('id="a" dir="rtl"');
    expect(html).toContain('id="b" dir="ltr" lang="en"');
  });
});
