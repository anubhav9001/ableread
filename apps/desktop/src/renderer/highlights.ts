import {
  HIGHLIGHT_COLOURS,
  HIGHLIGHT_BACKGROUNDS,
  exportHighlights,
  highlightSnippet,
  sortHighlights,
  type Highlight,
  type HighlightColour,
  type TextAnchor,
} from '@ableread/web-view';
import { language, t, tp } from '../shared/i18n';
import { openDialog } from './open-dialog';
import { sayStatus } from './status-speech';

/** What is to be highlighted: the words (or, in narration only, the passage's times) and where. */
export interface HighlightTarget {
  anchor?: TextAnchor;
  times?: string;
  clipIndex: number;
  where: string;
  order: number[];
  /** True when nothing was selected and the reader's current paragraph or phrase is taken. */
  wholePlace: boolean;
}

export interface HighlightHost {
  /** The selected words, or the reader's place when nothing is selected. */
  target(): Promise<HighlightTarget | undefined>;
  go(highlight: Highlight): void;
  announce(message: string): void;
  /** The key highlights are stored under, for the open book. */
  storageKey(): string | undefined;
  /** The open book's title and authors, for exporting. */
  book(): { title: string; authors: string[]; lang?: string } | undefined;
  /** Highlights were added, changed or removed: colour them afresh. */
  changed(): void;
  /** Saves an exported file where the reader chooses; the path, or undefined if cancelled. */
  save(name: string, html: string, text: string): Promise<string | undefined>;
}

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const LAST_COLOUR = 'highlightColour';

/** A highlight colour's name in the app's language (web-view's colourName is English). */
export function colourName(id: string): string {
  switch (id) {
    case 'green':
      return t('Green');
    case 'blue':
      return t('Blue');
    case 'pink':
      return t('Pink');
    case 'orange':
      return t('Orange');
    default:
      return t('Yellow');
  }
}

/** A colour's name inside a sentence ("yellow highlight"). */
const colourWord = (id: string) => colourName(id).toLocaleLowerCase(language());

/** Parts joined as sentences, without a second full stop after one that ends in its own. */
export function sentences(...parts: (string | undefined | false)[]): string {
  return parts
    .filter((p): p is string => !!p)
    .map((p, i, all) => (i < all.length - 1 && !/[.!?…:]$/.test(p) ? `${p}.` : p))
    .join(' ');
}

/** "Yellow: the words. Note: …" as said in the list and on arriving at a highlight. */
export function describeHighlight(h: Highlight, max = 80): string {
  return sentences(
    t('{colour}: {words}', { colour: colourName(h.colour), words: highlightSnippet(h, max) }),
    h.note && t('Note: {note}', { note: h.note }),
  );
}

/**
 * Highlights and notes: Control H highlights the selected words (or the paragraph being read)
 * in a colour, with a note if wanted; Control Shift H lists them in book order to go to, edit,
 * delete or export. They are kept per book.
 */
export class Highlights {
  private readonly editDialog = $<HTMLDialogElement>('ui-highlight-dialog');
  private readonly editTitle = $('ui-highlight-title');
  private readonly editWords = $('ui-highlight-words');
  private readonly colour = $('ui-highlight-colour');
  private readonly note = $<HTMLTextAreaElement>('ui-highlight-note');
  private readonly editOk = $<HTMLButtonElement>('ui-highlight-ok');
  private readonly listDialog = $<HTMLDialogElement>('ui-highlights-dialog');
  private readonly list = $<HTMLSelectElement>('ui-highlights-list');
  private readonly filter = $<HTMLSelectElement>('ui-highlights-filter');
  private readonly listStatus = $('ui-highlights-status');
  private adding: HighlightTarget | undefined;
  private editing: Highlight | undefined;

  constructor(private readonly host: HighlightHost) {
    for (const { id } of HIGHLIGHT_COLOURS) {
      const label = document.createElement('label');
      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'highlight-colour';
      radio.value = id;
      const swatch = document.createElement('span');
      swatch.className = 'swatch';
      swatch.style.backgroundColor = HIGHLIGHT_BACKGROUNDS[id];
      swatch.setAttribute('aria-hidden', 'true');
      label.append(radio, swatch, colourName(id));
      this.colour.append(label);
    }
    this.filter.replaceChildren(new Option(t('All colours'), ''), ...HIGHLIGHT_COLOURS.map((c) => new Option(colourName(c.id), c.id)));
    this.editDialog.addEventListener('close', () => this.onEditClosed());
    // Enter in the note adds the highlight; Shift Enter starts a new line.
    this.note.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        this.editDialog.close('ok');
      }
    });
    this.list.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key === 'Enter') this.goSelected();
      else if (e.key === 'Delete') this.deleteSelected();
      else if (e.key === 'F2') this.editSelected();
      else return;
      e.preventDefault();
    });
    this.list.addEventListener('dblclick', () => this.goSelected());
    this.filter.addEventListener('change', () => this.fill());
    $('ui-highlights-go').addEventListener('click', () => this.goSelected());
    $('ui-highlights-edit').addEventListener('click', () => this.editSelected());
    $('ui-highlights-delete').addEventListener('click', () => this.deleteSelected());
    $('ui-highlights-export').addEventListener('click', () => void this.export());
  }

  all(): Highlight[] {
    const key = this.host.storageKey();
    if (!key) return [];
    try {
      const list = JSON.parse(localStorage.getItem(key) ?? '[]');
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }

  private save(list: Highlight[]): boolean {
    const key = this.host.storageKey();
    if (!key) return false;
    sortHighlights(list);
    try {
      if (list.length) localStorage.setItem(key, JSON.stringify(list));
      else localStorage.removeItem(key);
      this.host.changed();
      return true;
    } catch {
      return false;
    }
  }

  /** Control H: highlights the selection (or the place), asking for a colour and note. */
  async add(): Promise<void> {
    const target = await this.host.target();
    if (!target) return this.host.announce(t('No book open.'));
    // The same words highlighted again: change that highlight instead.
    const same = target.anchor && this.all().find((h) => sameAnchor(h.anchor, target.anchor));
    if (same) return this.edit(same, true);
    this.adding = target;
    this.editing = undefined;
    this.editTitle.textContent = t('Add highlight');
    this.editOk.textContent = t('Add');
    const words = highlightSnippet(target, 160);
    this.editWords.textContent = target.wholePlace
      ? t('Nothing was selected, so this is highlighted: {words}', { words })
      : t('Words: {words}', { words });
    this.chooseColour(localStorage.getItem(LAST_COLOUR));
    this.note.value = '';
    this.editDialog.returnValue = '';
    openDialog(this.editDialog, () => this.radios().find((r) => r.checked) ?? null);
  }

  private edit(h: Highlight, already = false): void {
    this.adding = undefined;
    this.editing = h;
    this.editTitle.textContent = t('Edit highlight');
    this.editOk.textContent = t('Save');
    const words = highlightSnippet(h, 160);
    const where = h.where;
    this.editWords.textContent = already
      ? where
        ? t('This is already highlighted. Words: {words}. At: {where}', { words, where })
        : t('This is already highlighted. Words: {words}', { words })
      : where
        ? t('Words: {words}. At: {where}', { words, where })
        : t('Words: {words}', { words });
    this.chooseColour(h.colour);
    this.note.value = h.note;
    this.editDialog.returnValue = '';
    openDialog(this.editDialog, () => this.radios().find((r) => r.checked) ?? null);
  }

  private radios(): HTMLInputElement[] {
    return [...this.colour.querySelectorAll('input')];
  }

  private chooseColour(id: string | null): void {
    const radios = this.radios();
    (radios.find((r) => r.value === id) ?? radios[0]!).checked = true;
  }

  private onEditClosed(): void {
    const ok = this.editDialog.returnValue === 'ok';
    const colour = this.radios().find((r) => r.checked)?.value as HighlightColour;
    const note = this.note.value.trim();
    const adding = this.adding;
    const editing = this.editing;
    this.adding = undefined;
    this.editing = undefined;
    if (editing) {
      if (ok) {
        const list = this.all();
        const h = list.find((x) => x.id === editing.id);
        if (h) {
          h.colour = colour;
          h.note = note;
        }
        this.save(list);
        this.fill(editing.id);
        this.say(note ? t('Saved: {colour}, with a note', { colour: colourName(colour) }) : t('Saved: {colour}', { colour: colourName(colour) }));
      }
      if (this.listDialog.open) setTimeout(() => this.list.focus(), 0);
      return;
    }
    if (!adding || !ok) return;
    localStorage.setItem(LAST_COLOUR, colour);
    const list = this.all();
    const h: Highlight = {
      id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      colour,
      note,
      where: adding.where,
      order: adding.order,
      created: Date.now(),
      clipIndex: adding.clipIndex,
      ...(adding.anchor ? { anchor: adding.anchor } : {}),
      ...(adding.times ? { times: adding.times } : {}),
    };
    list.push(h);
    if (!this.save(list)) return this.host.announce(t('The highlight could not be saved.'));
    this.host.announce(
      note
        ? t('{colour} highlight added, with a note.', { colour: colourName(colour) })
        : t('{colour} highlight added.', { colour: colourName(colour) }),
    );
  }

  /** Control Shift H: the book's highlights and notes, in book order. */
  open(): void {
    if (!this.host.storageKey()) return this.host.announce(t('No book open.'));
    this.filter.value = '';
    this.fill();
    openDialog(this.listDialog, () => (this.list.options.length ? this.list : $('ui-highlights-title')));
  }

  private shown(): Highlight[] {
    const colour = this.filter.value;
    return this.all().filter((h) => !colour || h.colour === colour);
  }

  private fill(selectId?: string): void {
    const all = this.all();
    const list = this.shown();
    const keep = selectId ?? this.list.value;
    this.list.replaceChildren(
      ...list.map((h) => {
        const option = new Option(sentences(describeHighlight(h), h.where), h.id);
        option.style.setProperty('--mark', HIGHLIGHT_BACKGROUNDS[h.colour] ?? '');
        return option;
      }),
    );
    this.list.hidden = !list.length;
    for (const id of ['ui-highlights-go', 'ui-highlights-edit', 'ui-highlights-delete']) $<HTMLButtonElement>(id).disabled = !list.length;
    $<HTMLButtonElement>('ui-highlights-export').disabled = !all.length;
    const colour = this.filter.value ? colourWord(this.filter.value) : '';
    sayStatus(
      this.listStatus,
      list.length
        ? colour
          ? tp(
              '{count} {colour} highlight, in book order. Enter goes to one, F2 changes its colour or note, Delete removes it.',
              '{count} {colour} highlights, in book order. Enter goes to one, F2 changes its colour or note, Delete removes it.',
              list.length,
              { colour },
            )
          : tp(
              '{count} highlight, in book order. Enter goes to one, F2 changes its colour or note, Delete removes it.',
              '{count} highlights, in book order. Enter goes to one, F2 changes its colour or note, Delete removes it.',
              list.length,
            )
        : all.length
          ? t('No {colour} highlights. Choose All colours to see the others.', { colour })
          : t(
              'No highlights in this book yet. While reading, select some text and press Control H, or press Control H to highlight the paragraph you are at.',
            ),
    );
    if (list.length) this.list.selectedIndex = Math.max(0, list.findIndex((h) => h.id === keep));
  }

  /** While the list is open, its own status line speaks (the page's live region is behind the dialog). */
  private say(message: string): void {
    if (!this.listDialog.open) return this.host.announce(message);
    sayStatus(this.listStatus, message, true);
  }

  private selected(): Highlight | undefined {
    return this.all().find((h) => h.id === this.list.value);
  }

  private goSelected(): void {
    const h = this.selected();
    if (!h) return;
    this.listDialog.close();
    this.host.go(h);
  }

  private editSelected(): void {
    const h = this.selected();
    if (!h) return this.say(t('No highlight chosen.'));
    this.edit(h);
  }

  private deleteSelected(): void {
    const h = this.selected();
    if (!h) return;
    const list = this.all();
    const shown = this.shown();
    const at = shown.findIndex((x) => x.id === h.id);
    list.splice(
      list.findIndex((x) => x.id === h.id),
      1,
    );
    this.save(list);
    const left = this.shown();
    this.fill(left[Math.min(at, left.length - 1)]?.id);
    this.say(
      left.length
        ? tp('Deleted {colour} highlight. {count} left.', 'Deleted {colour} highlight. {count} left.', left.length, { colour: colourWord(h.colour) })
        : t('Deleted {colour} highlight. None left.', { colour: colourWord(h.colour) }),
    );
    (left.length ? this.list : $<HTMLButtonElement>('ui-highlights-close')).focus();
  }

  /** Saves the highlights and notes as a web page or a text file, for revision notes or an essay plan. */
  private async export(): Promise<void> {
    const book = this.host.book();
    const list = this.shown().length ? this.shown() : this.all();
    if (!book || !list.length) return;
    const title = book.title.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || t('Book');
    const name = t('{title} - highlights', { title });
    const path = await this.host.save(name, exportHighlights(book, list, 'html'), exportHighlights(book, list, 'text'));
    if (path) this.say(tp('Saved {count} highlight to {path}', 'Saved {count} highlights to {path}', list.length, { path }));
  }

  /** The highlight with this id. */
  get(id: string): Highlight | undefined {
    return this.all().find((h) => h.id === id);
  }
}

function sameAnchor(a: TextAnchor | undefined, b: TextAnchor | undefined): boolean {
  return !!a && !!b && a.docPath === b.docPath && a.block === b.block && a.offset === b.offset && a.text === b.text;
}
