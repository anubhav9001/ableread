// Answers: books with exercises have fields to write in (a text box, a tick box, a choice, a
// list). They are kept, safely: forms are unwrapped so nothing is ever sent anywhere, buttons
// and fields that make no sense in a book are taken out, and every field gets a name a screen
// reader can read. What the reader writes is saved by the app under the field's key (its
// document and its place among the document's fields) and put back when the page is shown.

/** The fields a reader can answer in. */
export const ANSWER_FIELDS = 'input, textarea, select';

/** Field kinds, as said: "Answer box", "Tick box"... */
export type AnswerKind = 'text' | 'multiline' | 'checkbox' | 'radio' | 'select';

/** Saved answers by field key: text, or for a tick box or choice whether it is ticked. */
export type Answers = Record<string, string | boolean>;

const TEXT_TYPES = new Set(['', 'text', 'search', 'number', 'email', 'tel', 'url', 'date', 'month', 'week', 'time', 'datetime-local']);
const DROPPED_TYPES = new Set(['hidden', 'submit', 'reset', 'button', 'image', 'file', 'password', 'color', 'range']);

const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

export function answerKind(el: Element): AnswerKind | undefined {
  const tag = el.localName.toLowerCase();
  if (tag === 'textarea') return 'multiline';
  if (tag === 'select') return 'select';
  if (tag !== 'input') return undefined;
  const type = (el.getAttribute('type') ?? '').toLowerCase();
  if (type === 'checkbox' || type === 'radio') return type;
  return TEXT_TYPES.has(type) ? 'text' : undefined;
}

/** How a kind of field is called. */
export const KIND_NAMES: Record<AnswerKind, string> = {
  text: 'Answer box',
  multiline: 'Answer box',
  checkbox: 'Tick box',
  radio: 'Choice',
  select: 'List',
};

/** The field's name as given by the book: its label, aria-label, title or placeholder. */
function givenName(el: Element, root: ParentNode): string {
  const own = clean(el.getAttribute('aria-label') ?? el.getAttribute('title'));
  if (own) return own;
  const by = el.getAttribute('aria-labelledby');
  if (by) {
    const text = by
      .split(/\s+/)
      .map((id) => clean((root as Element).querySelector?.(`[id="${CSS.escape(id)}"]`)?.textContent))
      .join(' ')
      .trim();
    if (text) return text;
  }
  const id = el.getAttribute('id');
  const label = (id && (root as Element).querySelector?.(`label[for="${CSS.escape(id)}"]`)) || el.closest('label');
  if (label) {
    // The label's text without the field's own (a select's options).
    const copy = label.cloneNode(true) as Element;
    for (const f of Array.from(copy.querySelectorAll(ANSWER_FIELDS))) f.remove();
    const text = clean(copy.textContent);
    if (text) return text;
  }
  return clean(el.getAttribute('placeholder'));
}

/** The question a field answers, when the book gives it no name: the text before it. */
function nearbyText(el: Element): string {
  // A choice or tick box is usually followed by its words ("[ ] Paris").
  const kind = answerKind(el);
  if (kind === 'radio' || kind === 'checkbox') {
    let after = '';
    for (let n = el.nextSibling; n && after.length < 80; n = n.nextSibling) {
      if (n.nodeType === 1 && (n as Element).matches(ANSWER_FIELDS)) break;
      after += n.textContent ?? '';
    }
    if (clean(after)) return clean(after).slice(0, 80);
  }
  // Text before the field in its paragraph, else the paragraph before.
  let before = '';
  for (let n = el.previousSibling; n; n = n.previousSibling) before = (n.textContent ?? '') + before;
  if (clean(before)) return clean(before).slice(-80);
  let block: Element | null = el.parentElement;
  while (block && !block.previousElementSibling && block.parentElement) block = block.parentElement;
  return clean(block?.previousElementSibling?.textContent).slice(-80);
}

/**
 * Makes a document's fields safe and answerable, before it is shown or read (all views do
 * this the same way, so each field has the same key everywhere). Forms are unwrapped, so
 * nothing can be sent; buttons and hidden, password and file fields are taken out; each field
 * gets data-answer (its key) and a name if it had none.
 */
export function prepareAnswerFields(root: Element, docPath: string): void {
  for (const form of Array.from(root.querySelectorAll('form'))) form.replaceWith(...Array.from(form.childNodes));
  for (const el of Array.from(root.querySelectorAll('button, input'))) {
    if (el.localName.toLowerCase() === 'button' || DROPPED_TYPES.has((el.getAttribute('type') ?? '').toLowerCase())) el.remove();
  }
  let index = 0;
  for (const el of Array.from(root.querySelectorAll(ANSWER_FIELDS))) {
    const kind = answerKind(el);
    if (!kind) {
      el.remove();
      continue;
    }
    for (const name of ['form', 'formaction', 'autofocus', 'onchange', 'oninput']) el.removeAttribute(name);
    el.setAttribute('data-answer', `${docPath}#${index++}`);
    if (kind === 'text' || kind === 'multiline') el.setAttribute('autocomplete', 'off');
    // The name goes on the field itself, so it keeps it where its label is left behind (screen
    // reader mode's simplified page) or never was (the question is the text before it).
    const given = givenName(el, root);
    const question = given ? '' : nearbyText(el);
    el.setAttribute('aria-label', given || (question ? (kind === 'radio' || kind === 'checkbox' ? question : `Answer: ${question}`) : KIND_NAMES[kind]));
  }
}

/** A field's name, as a screen reader would say it. */
export function answerLabel(el: Element): string {
  const root = (el.getRootNode?.() as ParentNode | undefined) ?? el.ownerDocument;
  return givenName(el, root ?? el.ownerDocument!) || KIND_NAMES[answerKind(el) ?? 'text'];
}

/** What a field holds now. */
export function answerValue(el: Element): string | boolean {
  const kind = answerKind(el);
  if (kind === 'checkbox' || kind === 'radio') return (el as HTMLInputElement).checked;
  return (el as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement).value;
}

/**
 * Puts saved answers into the fields under `root`. A field with no saved answer goes back to
 * how the book has it (an answer cleared elsewhere, as in screen reader mode, is cleared here too).
 */
export function fillAnswers(root: ParentNode, answers: Answers): void {
  for (const el of Array.from(root.querySelectorAll<HTMLElement>('[data-answer]'))) {
    const saved = answers[el.dataset.answer!];
    const kind = answerKind(el);
    if (kind === 'checkbox' || kind === 'radio') {
      const box = el as HTMLInputElement;
      box.checked = saved === undefined ? box.defaultChecked : saved === true;
    } else if (kind === 'select') {
      const list = el as HTMLSelectElement;
      if (typeof saved === 'string') list.value = saved;
      else {
        const start = Array.from(list.options).findIndex((o) => o.defaultSelected);
        list.selectedIndex = start >= 0 ? start : 0;
      }
    } else {
      const box = el as HTMLInputElement | HTMLTextAreaElement;
      box.value = typeof saved === 'string' ? saved : box.defaultValue;
    }
  }
}

/**
 * Calls `save` with each change the reader makes to a field under `root` (its key and new
 * answer). A choice chosen also saves its group's other choices as not chosen.
 */
export function watchAnswers(root: Element, save: (changes: Answers) => void): void {
  const changed = (event: Event) => {
    const el = event.target as HTMLElement;
    const key = el?.dataset?.answer;
    if (!key) return;
    const changes: Answers = { [key]: answerValue(el) };
    const name = el.getAttribute('name');
    if (answerKind(el) === 'radio' && name) {
      for (const other of Array.from(root.querySelectorAll<HTMLInputElement>(`input[type="radio" i][name="${CSS.escape(name)}"][data-answer]`))) {
        if (other !== el && other.dataset.answer!.split('#')[0] === key.split('#')[0]) changes[other.dataset.answer!] = other.checked;
      }
    }
    save(changes);
  };
  root.addEventListener('input', changed);
  root.addEventListener('change', changed);
}

/**
 * How a field is read aloud: "Answer box: capital of India, Delhi", "Tick box, ticked". When
 * `around` (the text it is read with) already has the field's name, the name is not said again.
 */
export function answerWords(el: Element, around = ''): string {
  const kind = answerKind(el) ?? 'text';
  const value = answerValue(el);
  const own = answerLabel(el).replace(/^Answer: /, '');
  const label = own && clean(around).includes(own) ? '' : own;
  const name = label && label !== KIND_NAMES[kind] ? `${KIND_NAMES[kind]}: ${label}` : KIND_NAMES[kind];
  if (kind === 'checkbox') return `${name}, ${value ? 'ticked' : 'not ticked'}`;
  if (kind === 'radio') return `${name}, ${value ? 'chosen' : 'not chosen'}`;
  if (kind === 'select') {
    const option = (el as HTMLSelectElement).selectedOptions?.[0];
    return `${name}, ${clean(option?.textContent) || 'nothing chosen'}`;
  }
  return `${name}, ${clean(String(value)) || 'empty'}`;
}
