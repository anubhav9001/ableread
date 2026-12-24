import {
  HttpContainer,
  NarrationTimeline,
  canonicalLanguage,
  currentHeading,
  currentPage,
  defaultReadingMode,
  findPage,
  flattenToc,
  nextHeading,
  nextPage,
  openPublication,
  previousHeading,
  previousPage,
  passageLanguage,
  placeAtFraction,
  readingModes,
  sectionStarts,
  type PublicationData,
  type TextRef,
} from '@ableread/engine';
import { browserPlatform } from '@ableread/engine/browser';
import {
  BookPageView,
  clearBrailleToPrint,
  displayCss,
  DocumentView,
  blockLanguage,
  headingLevelOf,
  isSkippedBlock,
  normalizeDisplay,
  prepareBrailleToPrint,
  ReadingWindow,
  setBookContents,
  setReadAloudOptions,
  showReading,
  speakableText,
  spokenRange,
  spokenSpan,
  spokenText,
  translateNavLabels,
  anchorFromRange,
  exportHighlights,
  showHighlights,
  fillAnswers,
  watchAnswers,
  watchGestures,
  type Answers,
  type Highlight,
} from '@ableread/web-view';

/**
 * The reader page inside the mobile app's WebView. The Flutter side owns playback and
 * the screens; it calls the methods below through `readerBridge.call(id, method, args)`
 * and gets each result back as a {type: 'result', id, value} message on ReaderChannel.
 */

declare global {
  interface Window {
    ReaderChannel?: { postMessage(message: string): void };
    readerBridge: { call(id: number, method: string, args: unknown[]): Promise<void> };
  }
}

/** A text document as the Flutter side sees it: one entry per readable block. */
interface TextDoc {
  path: string;
  index: number;
  lang: string;
  /** skip: a part the reader chose not to hear read aloud (a page number, a note...). */
  /** lang: the language the block is read in (a Hindi quotation in an English book). */
  blocks: { text: string; heading: number | null; skip: boolean; lang: string }[];
}

/** Tables, lists, notes and other structures Step out leaves, innermost first (as on Windows). */
const STRUCTURES =
  'table, .table-text, ul, ol, dl, figure, aside, blockquote, [role="doc-footnote"], [role="doc-endnote"], .dtb-note, .dtb-sidebar, .dtb-prodnote';

const post = (message: object) => window.ReaderChannel?.postMessage(JSON.stringify(message));
// Errors in the reading page go to the app's tester log.
window.addEventListener('error', (e) =>
  post({ type: 'log', level: 'error', message: `${e.message} (${e.filename?.split('/').pop()}:${e.lineno}) ${e.error?.stack ?? ''}` }),
);
window.addEventListener('unhandledrejection', (e) =>
  post({ type: 'log', level: 'error', message: `Unhandled rejection: ${e.reason instanceof Error ? (e.reason.stack ?? e.reason.message) : String(e.reason)}` }),
);
const textEl = document.getElementById('text')!;

/**
 * Hears taps in the text. They are listened for on the page, never on the text's own box: Chrome
 * calls a box with a tap listener clickable, so TalkBack stopped on the whole book as one item,
 * and was silent for up to a minute while it gathered a long book's text.
 */
function onTextClick(listener: (event: MouseEvent) => void, capture = false): void {
  document.addEventListener('click', (event) => {
    if (event.target instanceof Element && textEl.contains(event.target)) listener(event);
  }, capture);
}

// Swipes and two-finger taps on the text (issue #33), passed to the app, which decides what
// they do. Off until the app turns them on (not with TalkBack, or when Settings turns them off).
let gesturesOn = false;
watchGestures(textEl, (gesture) => post({ type: 'gesture', gesture }), () => gesturesOn);

// Display settings: the app's normal text is 19px times the phone's font scale (reader.css).
let fontScale = 1;
let displaySettings = normalizeDisplay(undefined);
const displayStyle = document.createElement('style');
document.head.append(displayStyle);
function showDisplay(): void {
  displayStyle.textContent = [['#text', '18px'] as const, ['#table-body', '0px'] as const]
    .map(([box, pad]) => displayCss(box, displaySettings, 19 * fontScale, pad, '46em'))
    .join('\n');
}
showDisplay();

// Tapping a picture opens it on a screen of its own, to enlarge (DAISY Must-have "enlarge images").
onTextClick((event) => {
  const picture = (event.target as Element).closest('img');
  if (!picture || picture.closest('a[href]') || !picture.currentSrc) return;
  event.preventDefault();
  post({ type: 'picture', src: picture.currentSrc, alt: picture.getAttribute('alt')?.trim() ?? '' });
});

let book: PublicationData | undefined;
/** One document at a time, or (screen reader mode) the whole book as one text-only page. */
let view: DocumentView | BookPageView | undefined;
let bookUrl: (path: string) => string = (p) => p;
let blocks: HTMLElement[] = [];
/** The part of a long text TalkBack is shown (reading-window.ts); it follows the reader. */
const near = new ReadingWindow(textEl);
const blockIndex = new Map<Element, number>();
/** The block the reader is at: set by the app's own moves, or by the screen reader (see trackPlace). */
let place = -1;
/** Off while the app reads aloud, when it already knows the place. */
let tracking = true;
/** Each block's narration clip, or the last clip before it; worked out once per document. */
let clipsByBlock: (number | null)[] | undefined;

function requireBook(): { book: PublicationData; view: DocumentView | BookPageView } {
  if (!book || !view) throw new Error('No book open');
  return { book, view };
}

function resource(path: string) {
  return book?.readingOrder.find((r) => r.path.toLowerCase() === path.toLowerCase());
}

function textForClip(index: number | null | undefined): TextRef | undefined {
  const text = index === null || index === undefined ? undefined : book?.narration[index]?.text;
  return text && resource(text.path) ? text : undefined;
}

/** An h1–h6, or a heading made from the table of contents (web-view, contents-headings.ts). */
function headingLevel(el: Element): number | null {
  return headingLevelOf(el) ?? null;
}

function blockIndexFor(el: Element | undefined): number {
  if (!el) return 0;
  // Usually the element is a block or inside one: walk up rather than search every block.
  for (let up: Element | null = el; up && up !== textEl; up = up.parentElement) {
    const at = blockIndex.get(up);
    if (at !== undefined) return at;
  }
  const i = blocks.findIndex((b) => el.contains(b));
  if (i >= 0) return i;
  // The next block after it, halving the list each time: comparing with every block is slow in a long file.
  let low = 0;
  let high = blocks.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (el.compareDocumentPosition(blocks[mid]!) & Node.DOCUMENT_POSITION_FOLLOWING) high = mid;
    else low = mid + 1;
  }
  return Math.min(low, Math.max(0, blocks.length - 1));
}

function describeDoc(index: number): TextDoc {
  const { view } = requireBook();
  place = index;
  return {
    path: view.currentPath!,
    index,
    lang: canonicalLanguage(view.lang),
    // The text as on screen, equations as their words (data-speech; see math.ts), from the same
    // map the word highlight uses (speech-text.ts), so the voice's word positions match the page.
    blocks: blocks.map((b) => {
      const spoken = spokenText(b).text;
      return {
        text: spoken || (b.innerText || b.textContent || '').trim(),
        heading: headingLevel(b),
        skip: !spoken || isSkippedBlock(b),
        lang: blockLanguage(b, view.lang),
      };
    }),
  };
}

async function show(ref: TextRef, focus: boolean): Promise<HTMLElement | undefined> {
  const { view } = requireBook();
  const r = resource(ref.path);
  if (!r) return undefined;
  const changed = view.currentPath !== r.path;
  await view.show(r.path, r.mediaType);
  // The device voice is given the blocks' text next (describeDoc), equations included.
  if (changed && view instanceof DocumentView) await view.mathReady;
  if (changed) blocks = focusable(view.blocks());
  if (changed && view instanceof DocumentView) {
    paintHighlights();
    fillAnswers(textEl, answers);
    near.reset(blocks);
    near.around(blocks[0]);
  }
  const el = ref.fragment ? view.highlight(ref.fragment) : undefined;
  if (!ref.fragment) view.highlightElement(undefined);
  if (changed || el) place = blockIndexFor(el);
  near.around(el);
  // Never the text's own box, which is the whole book to TalkBack.
  if (focus) focusOn(el ?? view.current ?? blocks[0]);
  return el;
}

/** Shows the nearest document after (1) or before (-1) the current one that has readable text. */
async function showDocumentWithText(direction: 1 | -1): Promise<boolean> {
  const { book, view } = requireBook();
  const order = book.readingOrder;
  for (let i = order.findIndex((r) => r.path === view.currentPath) + direction; i >= 0 && i < order.length; i += direction) {
    await show({ path: order[i]!.path }, false);
    if (blocks.length) return true;
  }
  return false;
}

/**
 * Blocks can take focus (but are not Tab stops), so moving the screen reader's cursor onto
 * one can move focus there too, which trackPlace below hears.
 */
function focusable(list: HTMLElement[]): HTMLElement[] {
  blockIndex.clear();
  clipsByBlock = undefined;
  list.forEach((b, i) => {
    const stop = stopOf(b);
    // A paragraph with a link or picture in it can't be one item for TalkBack, only its pieces
    // can: focusable as well, it was read whole and then again piece by piece.
    if (!stop.hasAttribute('tabindex') && !stop.querySelector(PIECES)) stop.tabIndex = -1;
    blockIndex.set(b, i);
  });
  return list;
}

const PIECES = 'a[href], img, svg, math, audio, video, input, select, textarea, button';

/** Where TalkBack stops for a place in the text: its block, or in screen reader mode its table's row. */
function stopOf(el: HTMLElement): HTMLElement {
  const row = el.closest<HTMLElement>('.table-row');
  if (row) return row;
  // A sentence: the whole paragraph, or the sentence would be an item of its own again.
  for (let up: HTMLElement | null = el; up && up !== textEl; up = up.parentElement) if (blockIndex.has(up)) return up;
  return el;
}

/** Puts the screen reader's cursor at a place in the text. */
function focusOn(el: HTMLElement | undefined): void {
  if (!el) return;
  const stop = stopOf(el);
  // Only for now, where the pieces are the items (see focusable).
  if (!stop.hasAttribute('tabindex')) stop.addEventListener('blur', () => stop.removeAttribute('tabindex'), { once: true });
  view?.focus(stop);
}

function isOnScreen(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect();
  return r.bottom > 0 && r.top < window.innerHeight;
}

/**
 * The block each id of the current document is in (or the next block, for an id between blocks),
 * in one pass. Looking each clip's id up by itself took half a minute or more in a book with
 * thousands of clips in one file, and TalkBack was silent all that time.
 */
function blocksById(): Map<string, number> {
  const { view } = requireBook();
  const found = new Map<string, number>();
  const whole = view instanceof BookPageView;
  const root = whole ? textEl.querySelector(`.book-doc[data-doc="${CSS.escape(view.currentPath ?? '')}"]`) : textEl;
  if (!root || !blocks.length) return found;
  let passed = -1;
  let inside: HTMLElement | undefined;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
  for (let el = walker.nextNode() as HTMLElement | null; el; el = walker.nextNode() as HTMLElement | null) {
    const own = blockIndex.get(el);
    if (own !== undefined) {
      passed = own;
      inside = el;
    }
    const ids = whole ? [el.dataset.id, ...(el.dataset.ids?.split(' ') ?? [])] : [el.id || el.dataset.id];
    const at = inside?.contains(el) ? passed : Math.min(passed + 1, blocks.length - 1);
    for (const id of ids) if (id && !found.has(id)) found.set(id, at);
  }
  return found;
}

/** The clip narrating a block, or the last clip before it in the same document. */
function clipNear(index: number): number | null {
  if (!clipsByBlock) {
    const { book, view } = requireBook();
    const path = view.currentPath?.toLowerCase();
    const first: (number | null)[] = blocks.map(() => null);
    const blockOf = blocksById();
    for (const clip of book.narration) {
      const text = clip.text;
      if (!text?.fragment || text.path.toLowerCase() !== path) continue;
      const at = blockOf.get(text.fragment);
      if (at !== undefined && first[at] === null) first[at] = clip.index;
    }
    let last: number | null = null;
    clipsByBlock = first.map((c) => (last = c ?? last));
  }
  return clipsByBlock[index] ?? null;
}

/** Where a followed link leaves from, for Go back; and no place reports while it is followed. */
let linkFrom: { path: string; index: number } | null = null;
let followingLink = false;
onTextClick(
  (event) => {
    const link = (event.target as Element).closest('a');
    if (!link || !view?.currentPath) return;
    if (view instanceof BookPageView) {
      const block = link.closest<HTMLElement>('[data-block]');
      const path = view.documentOf(link);
      linkFrom = block && path ? { path, index: Number(block.dataset.block) } : null;
    } else {
      linkFrom = { path: view.currentPath, index: blockIndexFor(link) };
    }
    followingLink = true;
    // Cleared once the view has followed the link (or found nothing to follow).
    setTimeout(() => (followingLink = false), 0);
  },
  true,
);

function reportPlace(index: number) {
  if (followingLink) return;
  if (!tracking || !view?.currentPath || index < 0 || index === place) return;
  place = index;
  markPlace(blocks[index]);
  post({ type: 'place', path: view.currentPath, index, clip: clipNear(index) });
}

/**
 * In the whole-book page the screen reader can read on into the next chapter; report the
 * block there with its own document, and the app makes that document the current one.
 */
function reportPlaceIn(el: Element | undefined) {
  if (!(view instanceof BookPageView) || !el || followingLink) return;
  const block = el.closest<HTMLElement>('[data-block]') ?? el.querySelector<HTMLElement>('[data-block]');
  const path = view.documentOf(el);
  if (!block || !path) return;
  // Already in this row of a table: the place stays at its cell.
  const at = blocks[place];
  if (path === view.currentPath && el.matches('.table-row') && at && el.contains(at)) return;
  if (path === view.currentPath) return reportPlace(blockIndexFor(block));
  if (!tracking) return;
  markPlace(block);
  post({ type: 'place', path, index: Number(block.dataset.block), clip: null });
}

let marked: HTMLElement | undefined;
/** A visible "you are here" outline on the place, in screen reader mode. */
function markPlace(el: HTMLElement | undefined) {
  el = el?.closest<HTMLElement>('.table-row') ?? el;
  if (!(view instanceof BookPageView) || el === marked) return;
  marked?.classList.remove('reader-place');
  marked = el;
  el?.classList.add('reader-place');
}

/**
 * Follows the reader while TalkBack or VoiceOver reads the text by itself, which the app's
 * buttons never hear about, so the app can save the place and come back to it. Focus gives
 * the exact block where the screen reader moves focus with its cursor. Otherwise the page
 * scrolling to keep the screen reader's cursor in view is the sign: once the remembered
 * block has left the screen, the first block still on screen becomes the place, so the
 * reader may hear a few lines again but never misses any.
 */
// The text selected on the page. Tapping one of the app's own buttons (the menu, to choose Add
// highlight or Read selected text) takes the selection away before the app can ask for it, so
// the last one is kept: until the reader selects something else, taps in the text, or 5 minutes pass.
let keptSelection: { range: Range; at: number } | undefined;
document.addEventListener('selectionchange', () => {
  const selection = window.getSelection();
  if (selection && selection.rangeCount && !selection.isCollapsed && textEl.contains(selection.getRangeAt(0).commonAncestorContainer)) {
    keptSelection = { range: selection.getRangeAt(0).cloneRange(), at: Date.now() };
  }
});
// A tap in the text itself (not one that starts a selection) lets go of the kept one.
onTextClick(() => {
  if (window.getSelection()?.isCollapsed) keptSelection = undefined;
});

/** The selection, or the one kept from just before the app's menu was opened. */
function selectedRange(): Range | undefined {
  const selection = window.getSelection();
  if (selection && selection.rangeCount && !selection.isCollapsed) return selection.getRangeAt(0);
  const kept = keptSelection;
  if (!kept || Date.now() - kept.at > 5 * 60_000 || kept.range.collapsed || !textEl.contains(kept.range.commonAncestorContainer)) return undefined;
  return kept.range;
}

function trackPlace() {
  textEl.addEventListener('focusin', (event) => {
    const target = event.target as HTMLElement;
    if (target === textEl) return;
    near.around(target);
    if (view instanceof BookPageView) reportPlaceIn(target);
    else reportPlace(blockIndexFor(target));
  });
  let timer: number | undefined;
  let following = false;
  window.addEventListener('scroll', () => {
    // Soon, and while still scrolling: TalkBack must not reach the end of what it is shown.
    if (!following) {
      following = true;
      window.setTimeout(() => {
        following = false;
        near.follow();
      }, 80);
    }
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      if (place >= 0 && blocks[place] && isOnScreen(blocks[place]!)) return;
      if (view instanceof BookPageView) {
        // Any chapter can be on screen: look through the whole page.
        reportPlaceIn(Array.from(textEl.querySelectorAll<HTMLElement>('[data-block]')).find(isOnScreen));
      } else {
        reportPlace(blocks.findIndex(isOnScreen));
      }
    }, 250);
  }, { passive: true });
}

const methods = {
  /**
   * Opens the book served at `baseUrl`, whose files are `paths`; `textOnly` is screen reader mode;
   * `brailleAsPrint` shows an eBraille book as print text (translated back from braille);
   * `sizes` are the text files' sizes in bytes, for how far through the book the reader is.
   */
  async open(baseUrl: string, paths: string[], textOnly = false, brailleAsPrint = true, sizes: Record<string, number> = {}) {
    const container = new HttpContainer(baseUrl, paths, sizes);
    const { container: _files, ...data } = await openPublication(container, browserPlatform);
    book = data;
    answers = {};
    // Headings from the contents, for books that style theirs as plain paragraphs (issue 8).
    setBookContents(data.toc);
    // eBraille as print text, translated by liblouis (web-view, braille.ts), or as braille cells.
    const asPrint = data.format === 'ebraille' && brailleAsPrint && (await prepareBrailleToPrint(data.metadata));
    if (!asPrint) clearBrailleToPrint();
    document.body.classList.toggle('ebraille', data.format === 'ebraille' && !asPrint);
    bookUrl = (p) => container.url(p);
    await useView(textOnly);
    const timeline = new NarrationTimeline(book.narration);
    return {
      publication: asPrint ? { ...book, toc: translateNavLabels(book.toc) } : book,
      brailleAsPrint: asPrint,
      modes: readingModes(book, { brailleAsPrint: asPrint }),
      defaultMode: defaultReadingMode(book, { brailleAsPrint: asPrint }),
      clipStarts: book.narration.map((c) => timeline.startOf(c.index)),
      duration: timeline.duration,
      sectionStarts: sectionStarts(book.readingOrder),
    };
  },

  /** Shows and highlights a narration clip's text. Returns false when the clip has no displayable text. */
  async showClip(index: number, focus: boolean) {
    const ref = textForClip(index);
    if (!ref) return false;
    await show(ref, focus);
    return true;
  },

  /** Next/previous heading or page from a clip, for books read by clip (recorded audio). */
  clipNav(kind: 'heading' | 'page', direction: 1 | -1, clipIndex: number, level: number) {
    const { book } = requireBook();
    if (kind === 'heading') {
      const h =
        direction > 0 ? nextHeading(book, clipIndex, level || undefined) : previousHeading(book, clipIndex, level || undefined);
      return h?.clipIndex === undefined ? null : { clipIndex: h.clipIndex, label: h.label };
    }
    const p = direction > 0 ? nextPage(book, clipIndex) : previousPage(book, clipIndex);
    return p?.clipIndex === undefined ? null : { clipIndex: p.clipIndex, label: `Page ${p.label}` };
  },

  location(clipIndex: number) {
    const { book } = requireBook();
    const page = currentPage(book, clipIndex);
    return { heading: currentHeading(book, clipIndex)?.label ?? null, page: page ? `Page ${page.label}` : null };
  },

  /**
   * The next (1) or previous (-1) entry of the table of contents from where the reader is,
   * down to `depth` levels (0 = all). `byClip` is true for books read by clip.
   */
  section(direction: 1 | -1, depth: number, byClip: boolean, clipIndex: number) {
    const { book, view } = requireBook();
    const items = flattenToc(book.toc).filter((t) => !depth || t.level <= depth);
    if (!items.length) return { none: true };
    let current: (typeof items)[number] | undefined;
    if (byClip) {
      const h = currentHeading(book, clipIndex);
      current = h && items.includes(h) ? h : items.filter((t) => t.clipIndex !== undefined && t.clipIndex <= clipIndex).at(-1);
    } else if (view.currentPath) {
      const order = book.readingOrder.map((r) => r.path.toLowerCase());
      const here = order.indexOf(view.currentPath.toLowerCase());
      const anchor = blocks[place] ?? view.current;
      for (const item of items) {
        const d = order.indexOf(item.target.path.toLowerCase());
        if (d < 0 || d > here) continue;
        if (d < here || !item.target.fragment) {
          current = item;
          continue;
        }
        const el = view.element(item.target.fragment);
        if (el && anchor && (el === anchor || el.contains(anchor) || el.compareDocumentPosition(anchor) & Node.DOCUMENT_POSITION_FOLLOWING)) current = item;
      }
    }
    const at = current ? items.indexOf(current) : -1;
    // Sub-sections are skipped: the next section is the next entry at the same level or higher.
    const level = at < 0 ? Infinity : items[at]!.level;
    const next =
      at < 0
        ? items.at(direction > 0 ? 0 : -1)
        : direction > 0
          ? items.slice(at + 1).find((t) => t.level <= level)
          : items.slice(0, at).reverse().find((t) => t.level <= level);
    if (!next) return null;
    return { label: next.label || 'Untitled', clipIndex: next.clipIndex ?? null, target: next.target };
  },

  findPage(label: string) {
    const { book } = requireBook();
    const p = findPage(book, label);
    if (!p) return null;
    const target = resource(p.target.path) ? p.target : textForClip(p.clipIndex);
    return { label: `Page ${p.label}`, clipIndex: p.clipIndex ?? null, target: target ?? null };
  },

  /**
   * Loads the text for reading by block (device voice or stepping by hand), at a TOC/page
   * target, at a clip's text, or at the current place.
   */
  async textAt(ref: TextRef | null, clipIndex: number | null): Promise<TextDoc> {
    const { book, view } = requireBook();
    const explicit = (ref && resource(ref.path) ? ref : undefined) ?? textForClip(clipIndex);
    const target: TextRef =
      explicit ??
      (view.currentPath ? { path: view.currentPath, fragment: view.current?.id || view.current?.dataset.id || undefined } : { path: book.readingOrder[0]!.path });
    const el = await show(target, false);
    if (!blocks.length) blocks = focusable(view.blocks());
    // With no particular place asked for, start at the first page with text, not a cover picture.
    if (!explicit && !blocks.length && (await showDocumentWithText(1))) return describeDoc(0);
    return describeDoc(blockIndexFor(el ?? view.current));
  },

  /**
   * Moves to the next (1) or previous (-1) text document that has text, skipping pages with
   * only pictures. Returns null at either end of the book.
   */
  async textDocument(direction: 1 | -1): Promise<TextDoc | null> {
    if (!(await showDocumentWithText(direction))) return null;
    return describeDoc(direction > 0 ? 0 : blocks.length - 1);
  },

  highlightBlock(index: number, focus: boolean) {
    const { view } = requireBook();
    const el = blocks[index];
    if (!el) return;
    place = index;
    markPlace(el);
    near.around(el);
    view.highlightElement(el);
    if (focus) focusOn(el);
  },

  /** Next/previous printed page marker in the current document, as a block index. */
  pageInText(direction: 1 | -1, blockIndex: number) {
    const { view } = requireBook();
    const here = blocks[blockIndex];
    if (!here) return null;
    const after = (m: Element) => !!(here.compareDocumentPosition(m) & Node.DOCUMENT_POSITION_FOLLOWING) && !here.contains(m);
    const markers = view.pageMarkers();
    const marker = direction > 0 ? markers.find(after) : [...markers].reverse().find((m) => !after(m) && !here.contains(m));
    if (!marker) return null;
    return { index: blockIndexFor(marker), label: marker.getAttribute('aria-label') ?? `Page ${marker.textContent?.trim()}` };
  },

  /** The narration clip for a text block, used to carry the position into a recorded-audio mode. */
  clipForBlock(blockIndex: number) {
    const { book, view } = requireBook();
    const el = blocks[blockIndex];
    const inside = el?.querySelector<HTMLElement>('[id], [data-id]');
    const id = (view instanceof BookPageView ? el?.dataset.id : undefined) || el?.id || el?.dataset.id || inside?.id || inside?.dataset.id;
    if (!id || !view.currentPath) return null;
    const path = view.currentPath.toLowerCase();
    return book.narration.find((c) => c.text?.fragment === id && c.text.path.toLowerCase() === path)?.index ?? null;
  },

  /**
   * Puts the screen reader's cursor on block `index` (or the current place) by moving focus
   * there afresh; the app first gives the web view itself focus, or the move goes unheard.
   */
  startAt(index: number | null) {
    const el = blocks[index ?? place];
    if (!el) return;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    markPlace(el);
    near.around(el);
    view?.highlightElement(el);
    focusOn(el);
  },

  /**
   * Screen reader mode on or off: the whole book as one text-only page, or the formatted
   * chapter. Returns the current document and block so the app can carry on there.
   */
  /** Swipe gestures on the text on or off (issue #33). */
  setGestures(on: boolean) {
    gesturesOn = on;
  },

  async setTextOnly(on: boolean) {
    const path = view?.currentPath ?? null;
    const index = place;
    await useView(on);
    if (path) await show({ path }, false);
    return { path, index };
  },

  /** Records where the screen reader is without moving anything (screen reader mode). */
  notePlace(index: number) {
    place = index;
    markPlace(blocks[index]);
  },

  /** The narration clip for block `index` of document `path` (screen reader mode, recorded audio). */
  async clipIn(path: string, index: number) {
    await show({ path }, false);
    place = index;
    return clipNear(index);
  },

  setTracking(on: boolean) {
    tracking = on;
  },

  setFontScale(scale: number) {
    document.documentElement.style.setProperty('--font-scale', String(scale));
    fontScale = scale;
    showDisplay();
  },

  /**
   * The phone's voice reached a word of block `index` (start and end in its spoken text):
   * highlight the word or its sentence, as Settings, Display asks; -1 clears it.
   */
  spokenWord(index: number, start: number, end: number) {
    const el = index >= 0 ? blocks[index] : undefined;
    const unit = displaySettings.highlight;
    if (!el || (unit !== 'word' && unit !== 'sentence')) return showReading(undefined);
    const spoken = spokenText(el);
    const span = unit === 'word' ? ([start, end] as [number, number]) : spokenSpan(spoken.text, start, 'sentence', book?.metadata.language ?? '');
    showReading(span ? spokenRange(spoken, span[0], span[1]) : undefined);
  },

  /**
   * What the device voice reads (Settings, Reading aloud): page numbers, notes, sidebars,
   * picture descriptions. The app loads the text afresh (textAt) after a change.
   */
  readAloud(options: { pageNumbers: boolean; notes: boolean; sidebars: boolean; pictures: boolean }) {
    setReadAloudOptions(options);
  },

  /**
   * Step out: what follows the table, list or note being read, from block `index` of the text
   * (or the clip shown, for books read by clip). Null when not in one; `index` -1 when it runs to
   * the end of the document.
   */
  stepOut(byClip: boolean, index: number) {
    const { view } = requireBook();
    const here = byClip ? (view.current ?? blocks[place]) : blocks[index];
    const structure = here?.closest(STRUCTURES);
    if (!here || !structure) return null;
    const name = structure.matches('table, .table-text') ? 'table' : /^(ul|ol|dl)$/.test(structure.localName) ? 'list' : 'note';
    const after = blocks.findIndex((b) => !structure.contains(b) && !!(structure.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING));
    return { name, index: after, clip: after >= 0 ? clipNear(after) : null };
  },

  /** The text selected on the page (Read selected text), empty when none, and its language. */
  selectedText() {
    const text = (selectedRange()?.toString() ?? '').replace(/\s+/g, ' ').trim();
    const lang = view?.lang ?? '';
    return { text, lang: passageLanguage(lang, text, lang) };
  },

  /** Loads the text a fraction (0 to 1) of the way through the book (Go to percentage). */
  async textAtFraction(fraction: number): Promise<TextDoc | null> {
    const { book } = requireBook();
    if (!book.readingOrder.some((r) => /html|xml|dtbook/i.test(r.mediaType))) return null;
    const at = placeAtFraction(sectionStarts(book.readingOrder), fraction);
    await show({ path: book.readingOrder[at.index]!.path }, false);
    if (!blocks.length && !(await showDocumentWithText(1))) return null;
    return describeDoc(Math.min(Math.floor(at.within * blocks.length), blocks.length - 1));
  },

  /** How the book's text looks (Settings, Display; shared rules in web-view, display.ts). */
  display(value: unknown) {
    displaySettings = normalizeDisplay(value);
    showDisplay();
  },

  /** The app's theme, for the book's "Follow the app" colours. */
  theme(dark: boolean) {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  },
};

async function useView(textOnly: boolean) {
  near.reset([]);
  view?.clear();
  blocks = [];
  blockIndex.clear();
  place = -1;
  marked = undefined;
  document.body.classList.toggle('text-only', textOnly);
  const onLink = (target: TextRef) => {
    post({ type: 'link', target, from: linkFrom });
    linkFrom = null;
  };
  if (textOnly && book) {
    const page = new BookPageView(textEl, bookUrl, onLink, document);
    view = page;
    await page.load(book.readingOrder.filter((r) => /html|xml|dtbook/i.test(r.mediaType)));
    paintHighlights();
    fillAnswers(textEl, answers);
    const all = Array.from(textEl.querySelectorAll<HTMLElement>('[data-block]'));
    near.reset(all);
    near.around(all[0]);
  } else {
    view = new DocumentView(textEl, bookUrl, onLink, document, true);
  }
}

// ---- tables in screen reader mode ------------------------------------------------------
// They are lines of text there (table-text.ts); the first line opens the real table in a window
// over the text, to move about by row and column. The phone's Back closes it, through the app.

const tableWindow = document.getElementById('table-window') as HTMLDialogElement;
const tableBody = document.getElementById('table-body')!;
onTextClick((event) => {
  const button = (event.target as Element).closest('.table-open');
  const table = button && view instanceof BookPageView ? view.tables.get(button) : undefined;
  if (!button || !table) return;
  tableBody.lang = button.closest<HTMLElement>('[lang]')?.lang ?? '';
  tableBody.dir = button.closest<HTMLElement>('[dir]')?.dir ?? '';
  tableBody.replaceChildren(table.cloneNode(true));
  // Closing it comes back to this line.
  (button as HTMLElement).focus();
  tableWindow.showModal();
  post({ type: 'table', open: true });
});
document.getElementById('table-close')!.addEventListener('click', () => tableWindow.close());
tableWindow.addEventListener('close', () => {
  tableBody.replaceChildren();
  post({ type: 'table', open: false });
});
Object.assign(methods, { closeTable: () => tableWindow.close() });

// ---- answers ---------------------------------------------------------------------------
// Books with exercises have fields to answer in (answers.ts in web-view). The app keeps what
// the reader writes (lib/answers.dart), as the page's own storage goes when its port changes:
// each change is sent to it, and it sends the book's answers here when the book is opened.

let answers: Answers = {};
watchAnswers(textEl, (changes) => {
  Object.assign(answers, changes);
  post({ type: 'answers', changes });
});

Object.assign(methods, {
  setAnswers(saved: Answers) {
    answers = saved && typeof saved === 'object' ? { ...saved } : {};
    fillAnswers(textEl, answers);
  },
});

// ---- highlights ------------------------------------------------------------------------
// The app keeps the book's highlights (lib/highlights.dart) and sends them here to be coloured.

let highlightList: Highlight[] = [];
let highlightsShown = true;

/** Colours the highlights: in the chapter shown, or in screen reader mode every chapter of the book. */
function paintHighlights(): void {
  if (!view) return;
  const list = highlightsShown ? highlightList : [];
  if (view instanceof BookPageView) {
    for (const section of Array.from(textEl.querySelectorAll<HTMLElement>('.book-doc'))) showHighlights(section, section.dataset.doc, list);
  } else {
    showHighlights(textEl, view.currentPath, list);
  }
}

/** The root a point of the page belongs to, and its document: the chapter, or in screen reader mode its section. */
function rootOf(node: Node): { root: HTMLElement; path: string } | undefined {
  if (view instanceof BookPageView) {
    const section = (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>('.book-doc');
    return section?.dataset.doc ? { root: section, path: section.dataset.doc } : undefined;
  }
  return view?.currentPath && textEl.contains(node) ? { root: textEl, path: view.currentPath } : undefined;
}

Object.assign(methods, {
  setHighlights(list: Highlight[], shown: boolean) {
    highlightList = Array.isArray(list) ? list : [];
    highlightsShown = shown;
    paintHighlights();
  },

  /**
   * What Add highlight highlights: the selected words, or with nothing selected the block the
   * reader is at (or the phrase being read, `byClip`). Null when there is no text.
   */
  highlightTarget(byClip: boolean) {
    const range = selectedRange();
    const from = range && rootOf(range.commonAncestorContainer);
    let anchor = range && from ? anchorFromRange(range, from.root, from.path) : undefined;
    const wholePlace = !anchor;
    let el: Element | undefined = anchor && range ? (range.startContainer.parentElement ?? undefined) : undefined;
    if (!anchor) {
      el = (byClip ? view?.current : undefined) ?? blocks[place] ?? view?.current;
      const at = el && rootOf(el);
      if (el && at) {
        const all = document.createRange();
        all.selectNodeContents(el);
        anchor = anchorFromRange(all, at.root, at.path);
      }
    }
    if (!anchor) return null;
    // Highlighted: the selection is done with.
    keptSelection = undefined;
    window.getSelection()?.removeAllRanges();
    const block = el ? blockIndexFor(el) : -1;
    return { anchor, wholePlace, clip: block >= 0 ? clipNear(block) : null };
  },

  /** The highlights as a document to save: format 'html' (a web page) or 'text'. */
  exportHighlights(list: Highlight[], format: 'html' | 'text') {
    const { book } = requireBook();
    return exportHighlights({ title: book.metadata.title, authors: book.metadata.authors ?? [], lang: book.metadata.language }, list, format);
  },

  /** The highlight in the block the reader is at, if any (Where am I). */
  highlightHere() {
    const el = blocks[place] ?? view?.current;
    return el?.querySelector<HTMLElement>('mark[data-highlight]')?.dataset.highlight ?? el?.closest<HTMLElement>('mark[data-highlight]')?.dataset.highlight ?? null;
  },
});

type Methods = typeof methods;

window.readerBridge = {
  async call(id, method, args) {
    try {
      const fn = methods[method as keyof Methods] as (...a: unknown[]) => unknown;
      if (!fn) throw new Error(`Unknown method ${method}`);
      post({ type: 'result', id, value: (await fn(...args)) ?? null });
    } catch (err) {
      post({ type: 'result', id, error: err instanceof Error ? err.message : String(err) });
    }
  },
};

trackPlace();
post({ type: 'ready' });
