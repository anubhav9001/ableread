// Highlights: passages the reader marks in a colour, with a note if they like. A highlight is
// kept as its words and where they start (the document, its paragraph, and how far into it),
// so it is found again in the normal view and in screen reader mode's plain text alike, and
// still found if the words have moved a little.

import { findText } from '@ableread/engine';
import { BLOCKS, innermostBlocks } from './document-view.js';

export type HighlightColour = 'yellow' | 'green' | 'blue' | 'pink' | 'orange';

/** The colours, in the order they are offered, with their names as read out. */
export const HIGHLIGHT_COLOURS: readonly { id: HighlightColour; name: string }[] = [
  { id: 'yellow', name: 'Yellow' },
  { id: 'green', name: 'Green' },
  { id: 'blue', name: 'Blue' },
  { id: 'pink', name: 'Pink' },
  { id: 'orange', name: 'Orange' },
];

export const colourName = (id: string) => HIGHLIGHT_COLOURS.find((c) => c.id === id)?.name ?? 'Yellow';

/**
 * Where a highlight's words are. `offset` is how far into the paragraph they start, in
 * characters with runs of white space counted as one: a hint for picking the right place when
 * the same words come more than once.
 */
export interface TextAnchor {
  docPath: string;
  block: number;
  offset: number;
  /** The words, with white space collapsed. */
  text: string;
}

export interface Highlight {
  id: string;
  colour: HighlightColour;
  /** The reader's own note on it; empty for none. */
  note: string;
  /** Where it is, as said in the list: "Chapter 3, page 41". */
  where: string;
  /** Its position in the book, for listing highlights in book order. */
  order: number[];
  created: number;
  /** The narration clip it starts at: the place in a book that has narration only. */
  clipIndex: number;
  /** The highlighted words; absent for a passage of narration without text. */
  anchor?: TextAnchor;
  /** For narration without text: the time the passage starts and ends, as said ("12:05 to 12:40"). */
  times?: string;
}

const WS = /\s/;
const collapse = (s: string) => s.replace(/\s+/g, ' ').trim();

/** The page's text as one string with white space collapsed, and where each text node falls in it. */
class TextMap {
  readonly nodes: Text[] = [];
  /** For each node, where its first character falls in `text`. */
  readonly starts: number[] = [];
  /** For each node, whether the text before it ends in white space (so its own leading space is dropped). */
  private readonly afterSpace: boolean[] = [];
  text = '';

  constructor(readonly root: Node) {
    const walker = (root.ownerDocument ?? (root as Document)).createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const parts: string[] = [];
    let length = 0;
    let space = true;
    let block: Element | null | undefined;
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const node = n as Text;
      // A new paragraph (or heading, list item, cell) is a new word, even with no space between them in the markup.
      // The app's own words between a table's cells are not the book's (table-text.ts).
      if (node.parentElement?.closest('[data-app]')) continue;
      const own = node.parentElement?.closest(`${BLOCKS}, div, section, [data-block]`) ?? null;
      if (block !== undefined && own !== block && !space) {
        parts.push(' ');
        length++;
        space = true;
      }
      block = own;
      this.nodes.push(node);
      this.starts.push(length);
      this.afterSpace.push(space);
      let out = '';
      for (const ch of node.data) {
        if (WS.test(ch)) {
          if (!space) out += ' ';
          space = true;
        } else {
          out += ch;
          space = false;
        }
      }
      parts.push(out);
      length += out.length;
    }
    this.text = parts.join('');
  }

  /** Where a point in the page (a node and an offset in it) falls in `text`. */
  indexOf(container: Node, offset: number): number {
    let node: Node | null = container;
    let within = offset;
    if (container.nodeType !== Node.TEXT_NODE) {
      // A point between children: the start of the next text node from there.
      const child: Node | null = container.childNodes[offset] ?? null;
      const doc = container.ownerDocument!;
      const walker = doc.createTreeWalker(this.root, NodeFilter.SHOW_TEXT);
      if (child) {
        walker.currentNode = child;
        node = child.nodeType === Node.TEXT_NODE ? child : walker.nextNode();
      } else {
        walker.currentNode = container;
        // Past the last child: after everything inside the container.
        let last: Node = container;
        while (last.lastChild) last = last.lastChild;
        walker.currentNode = last;
        node = walker.nextNode();
      }
      within = 0;
      if (!node) return this.text.length;
    }
    const i = this.nodes.indexOf(node as Text);
    if (i < 0) return this.text.length;
    let pos = this.starts[i]!;
    let space = this.afterSpace[i]!;
    const data = (node as Text).data;
    for (let k = 0; k < within && k < data.length; k++) {
      if (WS.test(data[k]!)) {
        if (!space) pos++;
        space = true;
      } else {
        pos++;
        space = false;
      }
    }
    return pos;
  }

  /**
   * The page point for a position in `text`: the text node and offset of the character at
   * `index` (a start), or just after the character before it (an end).
   */
  pointAt(index: number, end = false): { node: Text; offset: number } | undefined {
    const want = end ? index - 1 : index;
    if (want < 0) return undefined;
    // The last node starting at or before the character, then onward past nodes of collapsed space.
    let lo = 0;
    let hi = this.nodes.length - 1;
    let i = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (this.starts[mid]! <= want) {
        i = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    while (i > 0 && this.starts[i - 1] === this.starts[i]) i--;
    for (; i < this.nodes.length; i++) {
      const node = this.nodes[i]!;
      let pos = this.starts[i]!;
      let space = this.afterSpace[i]!;
      const data = node.data;
      for (let k = 0; k < data.length; k++) {
        const ws = WS.test(data[k]!);
        const emits = !ws || !space;
        space = ws;
        if (!emits) continue;
        if (pos === want) return { node, offset: end ? k + 1 : k };
        pos++;
      }
    }
    return undefined;
  }
}

/** The blocks as numbered in every view: screen reader mode writes the numbers on them. */
function blocksOf(root: Element): HTMLElement[] {
  const numbered = Array.from(root.querySelectorAll<HTMLElement>('[data-block]'));
  return numbered.length ? numbered : innermostBlocks(root);
}

/** Where each of the blocks starts in a map's text. */
function blockStarts(map: TextMap, blocks: readonly Element[]): number[] {
  return blocks.map((b) => {
    const walker = b.ownerDocument!.createTreeWalker(b, NodeFilter.SHOW_TEXT);
    const first = walker.nextNode();
    return first ? map.indexOf(first, 0) : map.indexOf(b, 0);
  });
}

/** The words selected in the shown document, as an anchor; undefined when nothing is selected. */
export function anchorFromRange(range: Range, root: Element, docPath: string): TextAnchor | undefined {
  if (range.collapsed || !root.contains(range.commonAncestorContainer)) return undefined;
  const map = new TextMap(root);
  let start = map.indexOf(range.startContainer, range.startOffset);
  let end = map.indexOf(range.endContainer, range.endOffset);
  while (start < end && map.text[start] === ' ') start++;
  while (end > start && map.text[end - 1] === ' ') end--;
  if (end <= start) return undefined;
  const blocks = blocksOf(root);
  const starts = blockStarts(map, blocks);
  let block = 0;
  for (let i = 0; i < starts.length; i++) if (starts[i]! <= start) block = i;
  return { docPath, block, offset: start - (starts[block] ?? 0), text: map.text.slice(start, end) };
}

/** The page range of an anchor in the shown document, or undefined if its words are not there. */
export function rangeOfAnchor(anchor: TextAnchor, root: Element): Range | undefined {
  const map = new TextMap(root);
  const blocks = blocksOf(root);
  const starts = blockStarts(map, blocks);
  const near = (starts[Math.min(anchor.block, starts.length - 1)] ?? 0) + anchor.offset;
  const found = findText(map.text, anchor.text, near);
  if (!found) return undefined;
  const a = map.pointAt(found.start);
  const b = map.pointAt(found.end, true);
  if (!a || !b) return undefined;
  const range = root.ownerDocument!.createRange();
  range.setStart(a.node, a.offset);
  range.setEnd(b.node, b.offset);
  return range;
}

/**
 * Colours a range: each piece of text in it is wrapped in a mark element (which screen readers
 * report as highlighted), all with data-highlight set to the highlight's id. Returns the marks.
 */
export function markRange(range: Range, highlight: Pick<Highlight, 'id' | 'colour' | 'note'>): HTMLElement[] {
  const doc = range.startContainer.ownerDocument!;
  const root = range.commonAncestorContainer;
  const texts: Text[] = [];
  if (root.nodeType === Node.TEXT_NODE) texts.push(root as Text);
  else {
    const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) if (range.intersectsNode(n)) texts.push(n as Text);
  }
  const marks: HTMLElement[] = [];
  const name = `${colourName(highlight.colour)} highlight${highlight.note ? `, note: ${highlight.note}` : ''}`;
  for (let text of texts) {
    let from = text === range.startContainer ? range.startOffset : 0;
    let to = text === range.endContainer ? range.endOffset : text.data.length;
    if (to <= from || !text.data.slice(from, to).trim()) continue;
    // Text in places a mark can't go (a table's rows, a list's items) is left as it is.
    const parent = text.parentElement;
    if (!parent || parent.closest('[data-app]') || /^(table|thead|tbody|tfoot|tr|ul|ol|dl|select|math)$/i.test(parent.localName)) continue;
    if (from > 0) {
      text = text.splitText(from);
      to -= from;
      from = 0;
    }
    if (to < text.data.length) text.splitText(to);
    const mark = doc.createElement('mark');
    mark.className = `user-highlight highlight-${highlight.colour}`;
    mark.dataset.highlight = highlight.id;
    mark.title = name;
    text.replaceWith(mark);
    mark.append(text);
    marks.push(mark);
  }
  return marks;
}

/** Takes the highlight marks out again (all, or one highlight's), leaving the text as it was. */
export function clearMarks(root: Element, id?: string): void {
  const selector = id ? `mark[data-highlight="${CSS.escape(id)}"]` : 'mark[data-highlight]';
  const parents = new Set<Node>();
  for (const mark of Array.from(root.querySelectorAll(selector))) {
    const parent = mark.parentNode;
    if (!parent) continue;
    mark.replaceWith(...Array.from(mark.childNodes));
    parents.add(parent);
  }
  for (const p of parents) p.normalize();
}

/**
 * Colours the shown document's highlights. Those whose words aren't found any more are
 * returned, so the app can say so.
 */
export function showHighlights(root: Element, docPath: string | undefined, list: readonly Highlight[]): Highlight[] {
  clearMarks(root);
  const lost: Highlight[] = [];
  if (!docPath) return lost;
  for (const h of list) {
    if (!h.anchor || h.anchor.docPath.toLowerCase() !== docPath.toLowerCase()) continue;
    const range = rangeOfAnchor(h.anchor, root);
    if (range) markRange(range, h);
    else lost.push(h);
  }
  return lost;
}

/** The highlight marks in the shown document, in page order. */
export function highlightMarks(root: Element): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>('mark[data-highlight]'));
}

/** A whole-book plain text (screen reader mode): where an anchor's words are in it. */
export function plainRangeOf(
  book: { text: string; blocks: readonly { path: string; index: number; start: number }[]; docs: readonly { path: string; start: number }[] },
  anchor: TextAnchor,
): { start: number; end: number } | undefined {
  const path = anchor.docPath.toLowerCase();
  const d = book.docs.findIndex((x) => x.path.toLowerCase() === path);
  if (d < 0) return undefined;
  const from = book.docs[d]!.start;
  const to = book.docs[d + 1]?.start ?? book.text.length;
  const block = book.blocks.find((b) => b.path.toLowerCase() === path && b.index === anchor.block);
  const near = (block?.start ?? from) + anchor.offset - from;
  const found = findText(book.text.slice(from, to), anchor.text, near);
  return found && { start: from + found.start, end: from + found.end };
}

/** An anchor for words selected in screen reader mode's plain text (`start` to `end`). */
export function plainAnchor(
  book: { text: string; blocks: readonly { path: string; index: number; start: number; end: number }[]; docs: readonly { path: string; start: number }[] },
  start: number,
  end: number,
): TextAnchor | undefined {
  while (start < end && WS.test(book.text[start]!)) start++;
  while (end > start && WS.test(book.text[end - 1]!)) end--;
  if (end <= start) return undefined;
  let doc: { path: string; start: number } | undefined;
  for (const x of book.docs) if (x.start <= start) doc = x;
  if (!doc) return undefined;
  let block: { index: number; start: number } | undefined;
  for (const b of book.blocks) {
    if (b.start > start) break;
    if (b.path === doc.path) block = b;
  }
  return { docPath: doc.path, block: block?.index ?? 0, offset: start - (block?.start ?? doc.start), text: collapse(book.text.slice(start, end)) };
}

/** Sorts highlights into book order, oldest first where two start at the same place. */
export function sortHighlights<T extends { order: number[]; created: number }>(list: T[]): T[] {
  return list.sort((a, b) => {
    for (let i = 0; i < Math.max(a.order.length, b.order.length); i++) {
      const d = (a.order[i] ?? 0) - (b.order[i] ?? 0);
      if (d) return d;
    }
    return a.created - b.created;
  });
}

/** The words of a highlight as shown in a list: cut to about `max` characters. */
export function highlightSnippet(h: Pick<Highlight, 'anchor' | 'times'>, max = 80): string {
  const words = h.anchor?.text ?? '';
  if (!words) return h.times ? `Narration, ${h.times}` : 'Narration';
  if (words.length <= max) return words;
  const cut = words.lastIndexOf(' ', max);
  return `${words.slice(0, cut > max / 2 ? cut : max)}…`;
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * A book's highlights and notes as a document to keep or print (revision notes, an essay plan):
 * plain text, or a web page with headings that a screen reader can move through.
 */
export function exportHighlights(
  book: { title: string; authors: readonly string[]; lang?: string },
  list: readonly Highlight[],
  format: 'text' | 'html',
  exported = new Date(),
): string {
  const by = book.authors.length ? `by ${book.authors.join(', ')}` : '';
  const date = exported.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
  const count = `${list.length} highlight${list.length === 1 ? '' : 's'}`;
  if (format === 'text') {
    const lines = [`Highlights and notes: ${book.title}`, by, `${count}, exported ${date} from AbleRead.`, ''];
    for (const h of list) {
      lines.push(`${h.where || 'Highlight'} (${colourName(h.colour)})`);
      lines.push(h.anchor?.text ? `"${h.anchor.text}"` : highlightSnippet(h));
      if (h.note) lines.push(`Note: ${h.note}`);
      lines.push('');
    }
    return lines.filter((l, i) => l || i > 2).join('\r\n');
  }
  // The quoted words are in the book's language, so a screen reader reads them in its voice.
  const lang = book.lang ? ` lang="${escapeHtml(book.lang)}"` : '';
  const items = list
    .map(
      (h) =>
        `<section>\n<h2>${escapeHtml(h.where || 'Highlight')}</h2>\n<p class="colour">${colourName(h.colour)} highlight</p>\n` +
        (h.anchor?.text ? `<blockquote${lang}><p>${escapeHtml(h.anchor.text)}</p></blockquote>\n` : `<p>${escapeHtml(highlightSnippet(h))}</p>\n`) +
        (h.note ? `<p><strong>Note:</strong> ${escapeHtml(h.note).replace(/\n/g, '<br>')}</p>\n` : '') +
        '</section>',
    )
    .join('\n');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Highlights and notes: ${escapeHtml(book.title)}</title>
<style>body{font-family:system-ui,sans-serif;max-width:40em;margin:2em auto;padding:0 1em;line-height:1.5}blockquote{margin:0.5em 0;padding-left:1em;border-left:4px solid #888}.colour{color:#555;margin:0}</style>
</head>
<body>
<h1>Highlights and notes: ${escapeHtml(book.title)}</h1>
${by ? `<p>${escapeHtml(by)}</p>\n` : ''}<p>${count}, exported ${escapeHtml(date)} from AbleRead.</p>
${items}
</body>
</html>
`;
}
