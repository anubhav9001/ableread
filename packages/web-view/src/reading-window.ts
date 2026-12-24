/**
 * Shows a phone's screen reader only the part of a long text around the reader, and moves that
 * part along as they read. TalkBack walks through every item of the page each time it moves: in a
 * book kept in one file (most DAISY 2.02 books), or in screen reader mode, that is thousands of
 * items, and it was silent for up to a minute at each swipe.
 *
 * The rest stays on the page and on screen as it was; it is only marked aria-hidden. The nearest
 * headings, links, fields and tables outside the part stay too, so the screen reader's own "next
 * heading" and "next link" still find them; going to one brings the part around it.
 */

/** Blocks kept before and after the reader. */
const BEFORE = 40;
const AFTER = 60;
/** The part moves once the reader is this near its start or end. */
const MARGIN = 20;
/** Shorter texts are left alone. */
const SHORT = 200;
/** What a screen reader can jump to, and how many of each to keep on each side. */
const JUMPS: readonly (readonly [string, number])[] = [
  ['h1,h2,h3,h4,h5,h6,[role="heading"]', 5],
  ['a[href]', 3],
  ['input,select,textarea,button', 3],
  ['table', 1],
];
/** A table is kept whole up to this many cells, so its size and columns are said right. */
const TABLE_CELLS = 200;
const ROW = 'tr, .table-row';

const follows = (a: Node, b: Node) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

export class ReadingWindow {
  private blocks: HTMLElement[] = [];
  private index = new Map<Element, number>();
  private jumps: { list: HTMLElement[]; keep: number }[] = [];
  private hidden = new Set<Element>();
  private from = 0;
  private to = -1;

  constructor(private readonly root: HTMLElement) {}

  /** A new text is shown: `blocks` are all its readable blocks, in order. */
  reset(blocks: HTMLElement[]): void {
    for (const el of this.hidden) el.removeAttribute('aria-hidden');
    this.hidden.clear();
    this.blocks = blocks.length > SHORT ? blocks : [];
    this.index = new Map(this.blocks.map((b, i) => [b as Element, i] as const));
    this.jumps = this.blocks.length
      ? JUMPS.map(([selector, keep]) => ({ list: Array.from(this.root.querySelectorAll<HTMLElement>(selector)), keep }))
      : [];
    this.from = 0;
    this.to = -1;
  }

  /** The reader is at `el`: the part around it is shown, if it isn't already. */
  around(el: Element | null | undefined): void {
    if (!this.blocks.length || !el) return;
    const at = this.indexOf(el);
    const last = this.blocks.length - 1;
    const nearStart = at < this.from + MARGIN && this.from > 0;
    const nearEnd = at > this.to - MARGIN && this.to < last;
    if (!nearStart && !nearEnd) return;
    this.from = Math.max(0, at - BEFORE);
    this.to = Math.min(last, at + AFTER);
    // Tables whole, or at least their rows.
    const start = this.wholeAt(this.from);
    if (start) while (this.from > 0 && start.contains(this.blocks[this.from - 1]!)) this.from--;
    const end = this.wholeAt(this.to);
    if (end) while (this.to < last && end.contains(this.blocks[this.to + 1]!)) this.to++;
    this.apply();
  }

  /** The first block on screen is the place, after the page moved. */
  follow(): void {
    if (!this.blocks.length) return;
    let low = 0;
    let high = this.blocks.length - 1;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (this.blocks[mid]!.getBoundingClientRect().bottom > 0) high = mid;
      else low = mid + 1;
    }
    this.around(this.blocks[low]);
  }

  /** What must not be cut in two at block `i`: its table, or in a very big one its row. */
  private wholeAt(i: number): Element | undefined {
    const table = this.blocks[i]!.closest('table, .table-text');
    if (!table || !this.root.contains(table)) return undefined;
    return table.querySelectorAll('td, th, [data-block]').length <= TABLE_CELLS ? table : (this.blocks[i]!.closest(ROW) ?? undefined);
  }

  /** The block holding `el`, or the last one before it. */
  private indexOf(el: Element): number {
    for (let e: Element | null = el; e && e !== this.root; e = e.parentElement) {
      const i = this.index.get(e);
      if (i !== undefined) return i;
    }
    return Math.max(0, this.countBefore(this.blocks, el) - 1);
  }

  /** How many of `list` (in document order) start before `node`. */
  private countBefore(list: readonly Node[], node: Node): number {
    let low = 0;
    let high = list.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (follows(list[mid]!, node)) low = mid + 1;
      else high = mid;
    }
    return low;
  }

  private apply(): void {
    const first = this.blocks[this.from]!.closest(ROW) ?? this.blocks[this.from]!;
    const last = this.blocks[this.to]!.closest(ROW) ?? this.blocks[this.to]!;
    const kept = new Set<Element>();
    for (const { list, keep } of this.jumps) {
      const before = this.countBefore(list, first);
      const after = this.countBefore(list, last);
      for (const el of [...list.slice(Math.max(0, before - keep), before), ...list.slice(after, after + keep)]) kept.add(el);
    }
    // Everything on the way down to what is kept: looked inside, never hidden itself.
    const open = new Set<Element>();
    for (const el of [first, last, ...kept]) {
      for (let e = el.parentElement; e && !open.has(e); e = e.parentElement) {
        open.add(e);
        if (e === this.root) break;
      }
    }
    const hide = new Set<Element>();
    // In document order, so whether a child is before, in or after the part needs no comparing.
    let inside = false;
    const look = (parent: Element) => {
      for (let child = parent.firstElementChild; child; child = child.nextElementSibling) {
        if (child === first) inside = true;
        else if (open.has(child)) look(child);
        // The text's own hidden parts are not this class's to show again.
        else if (!inside && !kept.has(child) && (this.hidden.has(child) || !child.hasAttribute('aria-hidden'))) hide.add(child);
        if (child === last) inside = false;
      }
    };
    look(this.root);
    for (const el of this.hidden) if (!hide.has(el)) el.removeAttribute('aria-hidden');
    for (const el of hide) if (!this.hidden.has(el)) el.setAttribute('aria-hidden', 'true');
    this.hidden = hide;
  }
}
