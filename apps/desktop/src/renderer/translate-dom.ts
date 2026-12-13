import { isRtl, language, lookup } from '../shared/i18n';

/**
 * Translates the window's own HTML (index.html): every text node and the attributes screen
 * readers read, looked up by their English text. The English is remembered, so switching
 * language again (or back to English) works. Text the code has changed since (a book's title in
 * the heading, a status message) is left alone: the code writes those with t().
 *
 * scripts/i18n.mjs extract collects the same text from index.html, normalised the same way.
 */

const ATTRIBUTES = ['aria-label', 'title', 'placeholder', 'alt', 'aria-roledescription', 'aria-description'];

/** Book text and other content that isn't the app's own words. */
const SKIP = '#ui-text, #ui-plain, #ui-plain-native, #ui-toc-tree, #ui-catalog-results, #ui-library-list, script, style, kbd, code';

interface Remembered {
  english: string;
  /** What we last wrote, to tell whether the code has replaced it since. */
  shown: string;
}

const texts = new WeakMap<Text, Remembered & { before: string; after: string }>();
const attrs = new WeakMap<Element, Map<string, Remembered>>();

export function normalise(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

export function translateDom(root: ParentNode = document.body): void {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode: (node) => {
      if (node.nodeType !== Node.ELEMENT_NODE || !(node as Element).matches(SKIP)) return NodeFilter.FILTER_ACCEPT;
      // The book text and lists of books are not ours to translate, but their own labels are
      // ("Book text").
      translateAttributes(node as Element);
      return NodeFilter.FILTER_REJECT;
    },
  });
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeType === Node.TEXT_NODE) translateText(node as Text);
    else translateAttributes(node as Element);
  }
  if (root === document.body) {
    document.documentElement.lang = language();
    document.documentElement.dir = isRtl() ? 'rtl' : 'ltr';
  }
}

function translateText(node: Text): void {
  let memo = texts.get(node);
  if (!memo) {
    const key = normalise(node.data);
    if (!key || !/\p{L}/u.test(key)) return;
    const [, before = '', after = ''] = /^(\s*)[\s\S]*?(\s*)$/.exec(node.data) ?? [];
    memo = { english: key, shown: node.data, before, after };
    texts.set(node, memo);
  } else if (node.data !== memo.shown) {
    return; // Changed by the code since; it is the code's to translate.
  }
  const next = `${memo.before}${lookup(memo.english) ?? memo.english}${memo.after}`;
  if (node.data !== next) node.data = next;
  memo.shown = next;
}

function translateAttributes(el: Element): void {
  for (const name of ATTRIBUTES) {
    const value = el.getAttribute(name);
    if (value === null) continue;
    let map = attrs.get(el);
    let memo = map?.get(name);
    if (!memo) {
      const key = normalise(value);
      if (!key || !/\p{L}/u.test(key)) continue;
      memo = { english: key, shown: value };
      if (!map) attrs.set(el, (map = new Map()));
      map.set(name, memo);
    } else if (value !== memo.shown) {
      continue;
    }
    const next = lookup(memo.english) ?? memo.english;
    if (value !== next) el.setAttribute(name, next);
    memo.shown = next;
  }
}
