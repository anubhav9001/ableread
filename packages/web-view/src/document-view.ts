import {
  documentDirection,
  dtbookToHtml,
  effectiveLanguage,
  explicitDirection,
  firstStrongDirection,
  guessRtlLanguage,
  languageDirection,
  mainDirection,
  resolveHref,
  resolvePath,
  type TextDirection,
  type TextRef,
} from '@ableread/engine';
import { printLanguage, showingBrailleAsPrint, translateBrailleDocument } from './braille.js';
import { markContentsHeadings } from './contents-headings.js';
import { prepareMath } from './math.js';
import { prepareAnswerFields } from './answers.js';

/** Elements read as one unit by the device voice, and stepped through as "phrases" in text mode. */
export const BLOCKS = 'h1,h2,h3,h4,h5,h6,p,li,dt,dd,th,td,figcaption,caption,blockquote,pre,aside,div.dtb-line';
const INLINE_IDS = ['span', 'b', 'i', 'em', 'strong', 'u', 's', 'sub', 'sup', 'small', 'big', 'font', 'cite', 'code', 'abbr', 'q', 'bdi', 'bdo']
  .map((t) => `${t}[id]`)
  .join(',');
export const PAGE_MARKERS =
  '[role="doc-pagebreak"],[epub\\:type~="pagebreak"],[*|type~="pagebreak"],.page-normal,.page-front,.page-special,.pagenum,.dtb-pagenum';
/**
 * What a page marker is called: its aria-label, else "Page" and its title or text. Some books
 * give only the number as the title ("6"), which was said alone, or nothing at all.
 */
export function pageMarkerLabel(el: Element): string {
  const label = el.getAttribute('aria-label')?.replace(/\s+/g, ' ').trim();
  if (label) return /^page\b/i.test(label) || !/^[\divxlcdm]+$/i.test(label) ? label : `Page ${label}`;
  const number = (el.getAttribute('title') || el.textContent || '').replace(/\s+/g, ' ').trim();
  return number ? (/^page\b/i.test(number) ? number : `Page ${number}`) : 'Page';
}
// Forms are not removed but unwrapped, keeping their answer fields (answers.ts).
export const REMOVED = 'script,iframe,object,embed,style,link,meta,base,noscript';

/**
 * Parses one text document of the book (XHTML, HTML or DTBook) into an HTML body. Nothing in it loads.
 * `dir` is the direction to show it in (right to left for Arabic, Urdu, Hebrew...): see markDirections.
 */
export function parseBookDocument(text: string, path: string, mediaType: string): { body: Element; lang: string; dir: TextDirection } {
  const parser = new DOMParser();
  const xml = /xml/.test(mediaType) || /\.(xhtml|xml)$/i.test(path);
  let source = parser.parseFromString(text, xml ? 'application/xml' : 'text/html');
  if (xml && source.getElementsByTagName('parsererror').length > 0) source = parser.parseFromString(text, 'text/html');
  const root = source.documentElement;
  let lang = root.getAttribute('xml:lang') ?? root.getAttribute('lang') ?? '';
  const rootDir = root.getAttribute('dir');
  if (root.localName.toLowerCase() === 'dtbook') {
    source = parser.parseFromString(`<body>${dtbookToHtml(source)}</body>`, 'text/html');
  }
  const body = source.getElementsByTagName('body')[0] ?? source.documentElement;
  // Headings from the table of contents, where the book styled them as plain paragraphs.
  markContentsHeadings(body, path);
  // eBraille shown as print text: its braille translated back to print (braille.ts).
  if (showingBrailleAsPrint()) {
    translateBrailleDocument(body);
    lang = printLanguage(lang);
  }
  const all = body.textContent ?? '';
  const dir = documentDirection({ dir: explicitDirection(body.getAttribute('dir')) ?? rootDir, text: all, lang });
  // Urdu or Arabic labelled as English (as many books are) would be read in an English voice.
  if (dir === 'rtl') lang = effectiveLanguage(lang, all);
  markDirections(body, dir, lang);
  return { body, lang, dir };
}

/**
 * Marks each readable block written the other way from its document (an English paragraph in an
 * Urdu book, or the other way round) with its own dir, so it lines up on its own side and its
 * punctuation and numbers fall in the right places. Blocks inside something the book already
 * marked with a direction are left as the book has them. A right-to-left block whose language
 * (its own, or `lang`, the document's) isn't one written that way gets one guessed from its
 * letters, so the screen reader and the voice read it as Urdu, Arabic or Hebrew.
 */
export function markDirections(root: Element, base: TextDirection, lang = ''): void {
  for (const block of innermostBlocks(root)) {
    if (block.localName.toLowerCase() === 'math') continue;
    const text = block.textContent ?? '';
    const dir = mainDirection(text, 400, 12) ?? firstStrongDirection(text);
    const marked = block.closest('[dir]');
    if (dir && dir !== base && !(marked && marked !== root && root.contains(marked))) block.setAttribute('dir', dir);
    if (dir === 'rtl') {
      const stated = block.closest('[lang]');
      const own = stated && stated !== root && root.contains(stated) ? (stated.getAttribute('lang') ?? '') : lang;
      if (languageDirection(own) !== 'rtl') {
        const guess = guessRtlLanguage(text);
        if (guess) block.setAttribute('lang', guess);
      }
    }
  }
}

/** The innermost readable blocks under `root`, in document order. */
export function innermostBlocks(root: ParentNode): HTMLElement[] {
  // An equation on its own line, outside any paragraph, is a block of its own: without this,
  // reading aloud went straight past it (it belonged to no block).
  return Array.from(root.querySelectorAll<HTMLElement>(`${BLOCKS}, math`)).filter((b) =>
    b.localName.toLowerCase() === 'math'
      ? !b.parentElement?.closest(BLOCKS)
      : !b.querySelector(BLOCKS) && (b.textContent ?? '').trim() !== '',
  );
}

/**
 * Shows one text document of the book inside the reader page itself (not an iframe), so
 * the screen reader treats book text as part of one web page with full browse mode.
 */
export class DocumentView {
  currentPath: string | undefined;
  current: HTMLElement | undefined;
  lang = '';
  /** The shown document's direction: right to left for Arabic, Urdu, Hebrew and so on. */
  dir: TextDirection = 'ltr';
  /** Settles once the shown document's equations have their words (data-speech; see math.ts). */
  mathReady: Promise<void> = Promise.resolve();

  constructor(
    private readonly el: HTMLElement,
    private readonly url: (path: string) => string,
    onLink: (target: TextRef) => void,
    /** Where taps are heard: the phone app gives the page itself (see reader.ts, onTextClick). */
    clicks: EventTarget = el,
    /** For the phone app: ids inside paragraphs are kept out of the page (see quietIds). */
    private readonly quiet = false,
  ) {
    clicks.addEventListener('click', (event) => {
      const link = (event.target as Element).closest<HTMLAnchorElement>('a[data-book-href]');
      if (!link || !this.currentPath) return;
      event.preventDefault();
      onLink(resolveHref(this.currentPath, link.dataset.bookHref!));
    });
  }

  async show(path: string, mediaType: string): Promise<void> {
    if (path === this.currentPath) return;
    const text = await (await fetch(this.url(path))).text();
    const { body, lang, dir } = parseBookDocument(text, path, mediaType);
    this.lang = lang;
    this.dir = dir;
    this.sanitize(body, path);

    this.el.replaceChildren(...Array.from(body.childNodes, (n) => document.importNode(n, true)));
    this.quietIds();
    this.el.lang = this.lang;
    this.el.dir = this.dir;
    this.el.scrollTop = 0;
    this.currentPath = path;
    this.current = undefined;
    // The equations' words, for the device voice (math.ts); in the background, the page is already shown.
    this.mathReady = prepareMath(this.el, this.lang).catch(() => undefined);
  }

  clear(): void {
    this.el.replaceChildren();
    this.inline.clear();
    this.currentPath = undefined;
    this.current = undefined;
  }

  /** Highlights the element with this id (the phrase being read). */
  highlight(fragment: string | undefined): HTMLElement | undefined {
    const target = fragment ? this.element(fragment) : undefined;
    this.highlightElement(target);
    return target;
  }

  highlightElement(target: HTMLElement | undefined): void {
    if (this.current === target) return;
    this.current?.classList.remove('current-phrase');
    this.current = target;
    if (!target) return;
    target.classList.add('current-phrase');
    target.scrollIntoView({ block: 'center' });
  }

  /** Moves keyboard focus, and so the screen reader's reading cursor, to an element. */
  focus(target: HTMLElement | undefined = this.current): void {
    const el = target ?? this.el;
    if (!el.hasAttribute('tabindex')) el.tabIndex = -1;
    el.focus();
  }

  /** The innermost readable blocks, in document order. */
  blocks(): HTMLElement[] {
    return innermostBlocks(this.el);
  }

  /** The element with this id in the document. */
  element(fragment: string): HTMLElement | undefined {
    return this.inline.get(fragment) ?? this.el.querySelector<HTMLElement>(`#${CSS.escape(fragment)}`) ?? undefined;
  }

  /** What had each id that quietIds took off. */
  private inline = new Map<string, HTMLElement>();

  /**
   * Books with recorded sentences give each one an id, and Chrome makes an item of its own of
   * anything with an id: TalkBack read a paragraph, and then every sentence in it again. The ids
   * move to data-id, which Chrome takes no notice of, so a paragraph is one item.
   */
  private quietIds(): void {
    this.inline.clear();
    if (!this.quiet) return;
    for (const el of Array.from(this.el.querySelectorAll<HTMLElement>(INLINE_IDS))) {
      if (!this.inline.has(el.id)) this.inline.set(el.id, el);
      el.dataset.id = el.id;
      el.removeAttribute('id');
    }
  }

  pageMarkers(): HTMLElement[] {
    return Array.from(this.el.querySelectorAll<HTMLElement>(PAGE_MARKERS));
  }

  private sanitize(root: Element, docPath: string): void {
    // Book-relative resource links must point into the book, not at the reader page.
    const inBook = (value: string) =>
      /^(data|https?):|^#/i.test(value) ? value : this.url(resolvePath(docPath, value.split('#')[0]!));
    const rewrite = (el: Element, name: string) => {
      const value = el.getAttribute(name);
      if (value) el.setAttribute(name, inBook(value.trim()));
    };

    for (const el of Array.from(root.querySelectorAll(REMOVED))) el.remove();
    // Each field the same key in every view: after the same removals as screen reader mode's.
    prepareAnswerFields(root, docPath);
    for (const el of [root, ...Array.from(root.querySelectorAll('*'))]) {
      for (const a of Array.from(el.attributes)) {
        if (a.name.toLowerCase().startsWith('on')) el.removeAttribute(a.name);
      }
      rewrite(el, 'src');
      rewrite(el, 'poster');
      // SVG images (e.g. EPUB cover pages) use href or xlink:href instead of src.
      if (el.localName === 'image' || el.localName === 'use') {
        rewrite(el, 'href');
        rewrite(el, 'xlink:href');
      }
      const srcset = el.getAttribute('srcset');
      if (srcset) {
        const candidates = srcset.split(',').map((c) => {
          const [url = '', ...size] = c.trim().split(/\s+/);
          return [inBook(url), ...size].join(' ');
        });
        el.setAttribute('srcset', candidates.join(', '));
      }
      if (el.localName === 'a') {
        const href = el.getAttribute('href');
        if (!href || href === '#') continue;
        // Links within the page too (footnotes, "back to contents"): Reader follows them itself,
        // so it moves its place there and Go back can return.
        el.setAttribute('href', '#');
        if (!/^[a-z][a-z0-9+.-]*:/i.test(href)) el.setAttribute('data-book-href', href);
      }
    }
  }
}
