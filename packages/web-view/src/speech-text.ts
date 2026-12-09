import { isSkipped, passageLanguage, READ_EVERYTHING, type SkippableKind, type SkipOptions } from '@ableread/engine';
import { mathDescription, mathSymbols } from './math.js';
import { answerWords } from './answers.js';

/**
 * What the device voice reads (Settings, Reading aloud): page numbers, notes, sidebars and
 * producer's notes can be left out, and pictures read by their descriptions or not. The book's
 * recorded narration follows the same choices (the engine's SkipOptions).
 */
export interface ReadAloudOptions extends SkipOptions {
  /** Read a picture's description (its alt text) where the picture is. */
  pictures: boolean;
}

export const DEFAULT_READ_ALOUD: ReadAloudOptions = { ...READ_EVERYTHING, pictures: true };

let options: ReadAloudOptions = DEFAULT_READ_ALOUD;

export function setReadAloudOptions(next: Partial<ReadAloudOptions>): void {
  options = { ...DEFAULT_READ_ALOUD, ...next };
}

export function readAloudOptions(): ReadAloudOptions {
  return options;
}

// How books mark the parts a reader may skip: EPUB's epub:type and ARIA roles, and the classes
// the DTBook conversion gives (dtb-pagenum...). The simplified page (book-page-view.ts) keeps the
// kind as data-skip.
const types = (...names: string[]) => names.flatMap((n) => [`[epub\\:type~="${n}"]`, `[*|type~="${n}"]`]);
const SKIPPABLE: [SkippableKind, string][] = [
  ['page', ['[role="doc-pagebreak"]', '.page-normal', '.page-front', '.page-special', '.pagenum', '.dtb-pagenum', ...types('pagebreak')].join(',')],
  ['noteref', ['[role="doc-noteref"]', '.dtb-noteref', '.dtb-annoref', ...types('noteref')].join(',')],
  ['note', ['[role="doc-footnote"]', '[role="doc-endnote"]', '[role="doc-endnotes"]', '.dtb-note', '.dtb-annotation', ...types('footnote', 'endnote', 'rearnote', 'note', 'endnotes', 'footnotes', 'rearnotes')].join(',')],
  ['prodnote', ['.dtb-prodnote', ...types('prodnote')].join(',')],
  ['sidebar', ['.dtb-sidebar', ...types('sidebar')].join(',')],
  ['linenum', ['.dtb-linenum', ...types('linenum')].join(',')],
];

/** The kind of skippable part an element is (a page number, a note...), if any. */
export function skippableKind(el: Element): SkippableKind | undefined {
  const marked = el.getAttribute('data-skip');
  if (marked) return marked as SkippableKind;
  for (const [kind, selector] of SKIPPABLE) {
    try {
      if (el.matches(selector)) return kind;
    } catch {
      // A browser without namespace selectors: the other selectors in the list still work.
    }
  }
  return undefined;
}

/**
 * Whether the device voice leaves this block out: it is a part the reader chose to skip, or is
 * inside a note, sidebar or producer's note they chose to skip. Page numbers, line numbers and note
 * references only ever leave out themselves: in a badly formed book an empty page-number element
 * can end up holding the text after it.
 */
export function isSkippedBlock(block: Element): boolean {
  if (isSkipped(skippableKind(block), options)) return true;
  for (let el = block.parentElement; el; el = el.parentElement) {
    const kind = skippableKind(el);
    if (kind !== 'page' && kind !== 'linenum' && kind !== 'noteref' && isSkipped(kind, options)) return true;
  }
  return false;
}

/** "Picture: a map of India." for a picture with a description; empty without one. */
function pictureWords(img: Element): string {
  const alt = (img.getAttribute('alt') ?? img.getAttribute('aria-label') ?? '').replace(/\s+/g, ' ').trim();
  return alt ? `Picture: ${alt.replace(/[.!?]$/, '')}.` : '';
}

/**
 * The text a block is read aloud as, with where each character came from on the page, so the word
 * or sentence being read can be highlighted (Settings, Display, Highlight while reading aloud).
 * Spaces are collapsed as on screen; an equation is its words (as speakableText); things hidden
 * on screen (display: none, such as page numbers hidden by Display) are left out.
 */
export interface SpokenText {
  text: string;
  /** For each character of `text`: the text node and offset it came from, or the element it stands for (an equation). */
  from: ({ node: Text; offset: number } | { element: Element } | null)[];
}

export function spokenText(block: Element): SpokenText {
  let text = '';
  const from: SpokenText['from'] = [];
  const space = () => {
    if (text && !text.endsWith(' ')) {
      text += ' ';
      from.push(null);
    }
  };
  const say = (words: string, el: Element) => {
    space();
    for (const ch of words) {
      text += ch;
      from.push({ element: el });
    }
    space();
  };
  // A caption reads its figure's pictures first, when they are in no paragraph of their own.
  if (options.pictures && block.localName.toLowerCase() === 'figcaption') {
    for (const img of Array.from(block.closest('figure')?.querySelectorAll('img, image') ?? [])) {
      if (!block.contains(img) && !img.closest('p, li, td, th, dd, dt, blockquote')) say(pictureWords(img), img);
    }
  }
  const walk = (node: Node): void => {
    if (node.nodeType === 3 || node.nodeType === 4) {
      const data = (node as CharacterData).data;
      for (let i = 0; i < data.length; i++) {
        if (/\s/.test(data[i]!)) space();
        else {
          text += data[i];
          from.push({ node: node as Text, offset: i });
        }
      }
      return;
    }
    if (node.nodeType !== 1) return;
    const el = node as Element;
    if (el.isConnected && el instanceof HTMLElement && getComputedStyle(el).display === 'none') return;
    // Page numbers and note references inside the text, when the reader chose not to hear them.
    if (el !== block && isSkipped(skippableKind(el), options)) return;
    const tag = el.localName.toLowerCase();
    if (tag === 'img' || tag === 'image') {
      if (options.pictures) say(pictureWords(el), el);
      return;
    }
    // An answer field: its name and what is written in it.
    if (el.hasAttribute('data-answer')) {
      say(answerWords(el, block.textContent ?? ''), el);
      return;
    }
    // The simplified page's "[description]" in place of a picture (book-page-view.ts).
    if (el.classList.contains('img-alt') && !options.pictures) return;
    if (el.localName.toLowerCase() === 'math') {
      const words = el.getAttribute('data-speech') || mathDescription(el) || mathSymbols(el);
      space();
      for (const ch of words) {
        text += ch;
        from.push({ element: el });
      }
      space();
      return;
    }
    for (const child of Array.from(el.childNodes)) walk(child);
  };
  walk(block);
  // Trailing space.
  while (text.endsWith(' ')) {
    text = text.slice(0, -1);
    from.pop();
  }
  return { text, from };
}

/** The page range for characters start to end (exclusive) of a spoken text, or undefined. */
export function spokenRange(spoken: SpokenText, start: number, end: number): Range | undefined {
  let a = start;
  let b = Math.min(end, spoken.text.length) - 1;
  while (a <= b && !spoken.from[a]) a++;
  while (b >= a && !spoken.from[b]) b--;
  const first = spoken.from[a];
  const last = spoken.from[b];
  if (!first || !last) return undefined;
  const range = ('node' in first ? first.node.ownerDocument : first.element.ownerDocument).createRange();
  if ('node' in first) range.setStart(first.node, first.offset);
  else range.setStartBefore(first.element);
  if ('node' in last) range.setEnd(last.node, last.offset + 1);
  else range.setEndAfter(last.element);
  return range;
}

/** The span (start, end) of the word or sentence of a spoken text that contains character `at`. */
export function spokenSpan(text: string, at: number, unit: 'word' | 'sentence', lang = ''): [number, number] | undefined {
  const Segmenter = (Intl as unknown as { Segmenter?: new (l: string | undefined, o: { granularity: string }) => { segment(t: string): Iterable<{ segment: string; index: number; isWordLike?: boolean }> } }).Segmenter;
  if (!Segmenter) return undefined;
  for (const s of new Segmenter(lang || undefined, { granularity: unit }).segment(text)) {
    if (at >= s.index && at < s.index + s.segment.length) {
      // A sentence without its trailing spaces.
      return [s.index, s.index + s.segment.trimEnd().length];
    }
  }
  return undefined;
}

/** Highlights a range as the part being read now (the CSS Custom Highlight API: no change to the page's text). */
export function showReading(range: Range | undefined): void {
  const highlights = (globalThis as unknown as { CSS?: { highlights?: Map<string, unknown> } }).CSS?.highlights;
  const HighlightClass = (globalThis as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
  if (!highlights || !HighlightClass) return;
  if (range) highlights.set('reader-reading', new HighlightClass(range));
  else highlights.delete('reader-reading');
}

const XML_NS = 'http://www.w3.org/XML/1998/namespace';

/** The language an element states for itself: lang, or xml:lang (XHTML and DTBook). */
function statedLanguage(el: Element): string | null {
  return el.getAttribute('lang') || el.getAttributeNS(XML_NS, 'lang') || el.getAttribute('xml:lang') || null;
}

/**
 * The language a block is read aloud in (Settings, Voice, Automatic): the one the book states
 * for it, or for a part holding most of its text (a quotation marked as Hindi), else the
 * document's (`docLang`); corrected by the letters it is written in (engine, language.ts).
 */
export function blockLanguage(block: Element, docLang: string): string {
  const text = spokenText(block).text;
  let stated: string | null = null;
  for (let el: Element | null = block; el && !stated; el = el.parentElement) stated = statedLanguage(el);
  // A part of the block, such as a quotation, that the book marks with its own language.
  if (text.length > 0) {
    for (const part of Array.from(block.querySelectorAll('[lang], [*|lang]'))) {
      const lang = statedLanguage(part);
      const length = (part.textContent ?? '').replace(/\s+/g, ' ').trim().length;
      if (lang && length >= text.length * 0.8) {
        stated = lang;
        break;
      }
    }
  }
  return passageLanguage(stated ?? docLang, text, docLang);
}
