import { mathDescription, mathSymbols } from './math.js';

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
