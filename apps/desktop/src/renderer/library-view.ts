import type { BookInfo, BookSource, LibraryEntry, ReaderApi } from '../shared/api';
import { language, t, tp } from '../shared/i18n';
import { bookCover } from './book-cover';
import { openDialog } from './open-dialog';
import { sayError, sayStatus } from './status-speech';

interface Elements {
  /** Shows My books in the window, or with no books yet, where a book can come from. */
  show: (empty: boolean) => void;
  /** Goes back to the book, if it is the one that is open; false when it isn't. */
  back: (id: string) => boolean;
  heading: HTMLElement;
  status: HTMLElement;
  list: HTMLElement;
}

const FORMAT_LABELS: Record<LibraryEntry['format'], string> = { epub: 'EPUB', daisy3: 'DAISY 3', daisy202: 'DAISY 2.02', ebraille: 'eBraille' };
/** Dates in the app's language (made when needed: the language is set after this module loads). */
const dateFormat = () => new Intl.DateTimeFormat(language(), { dateStyle: 'medium' });

type SortBy = 'lastRead' | 'title' | 'author' | 'added';
type View = 'list' | 'grid';

/** How My books is searched, sorted, filtered and shown; kept between sessions. */
interface Shelf {
  search: string;
  sort: SortBy;
  format: '' | LibraryEntry['format'];
  source: '' | BookSource;
  status: '' | 'finished' | 'unfinished';
  tag: string;
  view: View;
}

const SHELF_KEY = 'library-shelf';
const DEFAULT_SHELF: Shelf = { search: '', sort: 'lastRead', format: '', source: '', status: '', tag: '', view: 'list' };

const sourceLabel = (source: BookSource | undefined): string =>
  source === 'sugamya'
    ? 'Sugamya Pustakalaya'
    : source === 'gutenberg'
      ? 'Project Gutenberg'
      : source === 'device'
        ? t('From this computer')
        : t('Downloaded');

/** Accessibility metadata names, in words. */
function accessibilityName(name: string): string {
  const key = name.replace(/^(schema|a11y|dcterms):/i, '');
  const names: Record<string, string> = {
    accessMode: t('Ways of reading'),
    accessModeSufficient: t('Can be read using'),
    accessibilityFeature: t('Accessibility features'),
    accessibilityHazard: t('Hazards'),
    accessibilitySummary: t('Accessibility summary'),
    accessibilityAPI: t('Accessibility API'),
    accessibilityControl: t('Controls'),
    conformsTo: t('Conforms to'),
    certifiedBy: t('Certified by'),
    certifierCredential: t('Certifier credential'),
    certifierReport: t('Certifier report'),
  };
  return names[key] ?? key;
}

/** "alternativeText" → "alternative text"; "textual,visual" → "textual, visual". */
const humanize = (value: string) =>
  value
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/\s*,\s*/g, ', ');

/** A language code in words, in the app's language: "hi" → "Hindi". */
function languageName(code: string | undefined): string {
  if (!code) return '';
  try {
    return new Intl.DisplayNames([language()], { type: 'language' }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** "My books": every book opened or downloaded, to search, sort, filter, tag and open. */
export class LibraryView {
  private entries: LibraryEntry[] = [];
  private shelf: Shelf = this.loadShelf();
  /** The book the keyboard is on (its id), kept when the list is drawn again. */
  private current: string | undefined;
  private built = false;
  private readonly controls = document.createElement('div');
  private readonly search = document.createElement('input');
  private readonly sort = document.createElement('select');
  private readonly format = document.createElement('select');
  private readonly source = document.createElement('select');
  private readonly tag = document.createElement('select');
  private readonly view = document.createElement('select');
  private readonly chips = document.createElement('div');
  /** "Continue reading": the last book read, above the others. The list leaves it out. */
  private readonly resume = document.createElement('section');
  private resuming: LibraryEntry | undefined;
  /** "Other books": the list's heading while there is a book to continue. */
  private readonly others = document.createElement('h2');
  private readonly books = document.createElement('ul');
  private readonly actions = document.createElement('div');
  private readonly details = document.createElement('button');
  private readonly tags = document.createElement('button');
  private readonly finish = document.createElement('button');
  private readonly remove = document.createElement('button');
  private searchTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly el: Elements,
    private readonly api: ReaderApi,
    private readonly onBook: (info: BookInfo) => Promise<void>,
  ) {}

  private loadShelf(): Shelf {
    try {
      return { ...DEFAULT_SHELF, ...JSON.parse(localStorage.getItem(SHELF_KEY) ?? '{}') };
    } catch {
      return { ...DEFAULT_SHELF };
    }
  }

  private saveShelf(): void {
    localStorage.setItem(SHELF_KEY, JSON.stringify(this.shelf));
  }

  /** Whether books have come or gone since the list was drawn. */
  async changed(): Promise<boolean> {
    const ids = (books: LibraryEntry[]) => books.map((b) => b.id).sort().join();
    return ids(await this.api.listLibrary()) !== ids(this.entries);
  }

  /** Shows the books, as they are now. */
  async open(): Promise<void> {
    this.entries = await this.api.listLibrary();
    this.build();
    this.render();
  }

  // ---- the controls --------------------------------------------------------------------

  /** Makes the search box, sort, filters and the chosen book's buttons, once. */
  private build(): void {
    if (this.built) return this.fillTags();
    this.built = true;

    const field = (label: string, control: HTMLInputElement | HTMLSelectElement, id: string) => {
      const wrap = document.createElement('span');
      wrap.className = 'library-field';
      const l = document.createElement('label');
      l.textContent = label;
      l.htmlFor = control.id = id;
      wrap.append(l, control);
      return wrap;
    };
    const options = (select: HTMLSelectElement, list: [string, string][], value: string) => {
      select.replaceChildren(...list.map(([v, label]) => new Option(label, v)));
      select.value = value;
    };

    this.search.type = 'search';
    this.search.value = this.shelf.search;
    this.search.placeholder = t('Title or author');
    this.search.addEventListener('input', () => {
      clearTimeout(this.searchTimer);
      // Says the count once typing pauses, not after every letter.
      this.searchTimer = setTimeout(() => this.change({ search: this.search.value }), 400);
    });
    this.search.addEventListener('keydown', (e) => {
      // Down arrow from the search box goes to the books.
      if (e.key === 'ArrowDown' && this.focusCurrent()) e.preventDefault();
    });

    options(
      this.sort,
      [
        ['lastRead', t('Last read')],
        ['title', t('Title')],
        ['author', t('Author')],
        ['added', t('Date added')],
      ],
      this.shelf.sort,
    );
    options(
      this.format,
      [['', t('All formats')], ...(Object.entries(FORMAT_LABELS) as [string, string][])],
      this.shelf.format,
    );
    options(
      this.source,
      [
        ['', t('All sources')],
        ['sugamya', sourceLabel('sugamya')],
        ['gutenberg', sourceLabel('gutenberg')],
        ['device', sourceLabel('device')],
      ],
      this.shelf.source,
    );
    options(
      this.view,
      [
        ['list', t('List')],
        ['grid', t('Grid with covers')],
      ],
      this.shelf.view,
    );
    this.fillTags();

    const onChange = (select: HTMLSelectElement, key: keyof Shelf) =>
      select.addEventListener('change', () => this.change({ [key]: select.value } as Partial<Shelf>));
    onChange(this.sort, 'sort');
    onChange(this.format, 'format');
    onChange(this.source, 'source');
    onChange(this.tag, 'tag');
    onChange(this.view, 'view');

    this.controls.className = 'library-controls';
    this.controls.setAttribute('role', 'search');
    this.controls.append(
      field(t('Search My books'), this.search, 'library-search'),
      field(t('Sort by'), this.sort, 'library-sort'),
      field(t('Format'), this.format, 'library-format'),
      field(t('Source'), this.source, 'library-source'),
      field(t('Tag'), this.tag, 'library-tag'),
      field(t('Show as'), this.view, 'library-view'),
      this.chips,
    );

    // One of these is always on; each says "pressed" or "not pressed".
    this.chips.className = 'chips';
    this.chips.setAttribute('role', 'group');
    this.chips.setAttribute('aria-label', t('Show'));
    for (const [status, label] of [
      ['', t('All')],
      ['unfinished', t('Not finished')],
      ['finished', t('Finished')],
    ] as const) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip';
      chip.dataset.status = status;
      chip.textContent = label;
      chip.addEventListener('click', () => this.change({ status }));
      this.chips.append(chip);
    }
    this.resume.className = 'library-resume';
    // The same keys as on a book in the list.
    this.resume.addEventListener('keydown', (e) => {
      if (!this.resuming || !(e.key === 'Delete' || (e.key === 'Enter' && e.altKey))) return;
      e.preventDefault();
      if (e.key === 'Delete') void this.removeBook(this.resuming);
      else this.showDetails(this.resuming);
    });
    this.others.className = 'library-others';
    this.others.textContent = t('Other books');

    this.books.className = 'library-books';
    this.books.addEventListener('keydown', (e) => this.onListKey(e));
    this.books.addEventListener('focusin', (e) => {
      const li = (e.target as HTMLElement).closest<HTMLElement>('.library-item');
      if (li?.dataset.id) this.choose(li.dataset.id);
    });

    // Buttons for the book the keyboard is on: one Tab stop for the list, then these.
    this.actions.className = 'library-actions';
    this.actions.setAttribute('role', 'group');
    for (const [button, label, shortcut, act] of [
      [this.details, t('Book details'), 'Alt+Enter', () => this.showDetails()],
      [this.tags, t('Tags…'), '', () => this.editTags()],
      [this.finish, t('Mark as finished'), '', () => this.toggleFinished()],
      [this.remove, t('Remove'), 'Delete', () => this.removeBook()],
    ] as const) {
      button.type = 'button';
      button.textContent = label;
      button.classList.toggle('danger', button === this.remove);
      if (shortcut) button.setAttribute('aria-keyshortcuts', shortcut);
      button.addEventListener('click', act);
      this.actions.append(button);
    }

    this.el.list.before(this.controls, this.resume, this.others);
  }

  /** The Tag filter's choices: every tag in use. */
  private fillTags(): void {
    const all = [...new Set(this.entries.flatMap((e) => e.tags))].sort((a, b) => a.localeCompare(b, language()));
    if (this.shelf.tag && !all.includes(this.shelf.tag)) this.shelf.tag = '';
    this.tag.replaceChildren(new Option(t('All tags'), ''), ...all.map((name) => new Option(name, name)));
    this.tag.value = this.shelf.tag;
    this.tag.disabled = all.length === 0;
  }

  private change(patch: Partial<Shelf>): void {
    this.shelf = { ...this.shelf, ...patch };
    this.saveShelf();
    this.render(true);
  }

  // ---- the list ------------------------------------------------------------------------

  private shown(): LibraryEntry[] {
    const { search, sort, format, source, status, tag } = this.shelf;
    const words = search.toLocaleLowerCase(language()).split(/\s+/).filter(Boolean);
    const collator = new Intl.Collator(language(), { sensitivity: 'base', numeric: true });
    const author = (e: LibraryEntry) => e.authors[0] ?? '';
    return this.entries
      .filter((e) => {
        if (format && e.format !== format) return false;
        if (source && (e.source ?? '') !== source) return false;
        if (status === 'finished' && !e.finished) return false;
        if (status === 'unfinished' && e.finished) return false;
        if (tag && !e.tags.includes(tag)) return false;
        const haystack = [e.title, ...e.authors].join(' ').toLocaleLowerCase(language());
        return words.every((w) => haystack.includes(w));
      })
      .sort((a, b) =>
        sort === 'title'
          ? collator.compare(a.title, b.title)
          : sort === 'author'
            ? // Books with no author go last.
              (author(a) ? 0 : 1) - (author(b) ? 0 : 1) || collator.compare(author(a), author(b)) || collator.compare(a.title, b.title)
            : sort === 'added'
              ? b.addedAt - a.addedAt
              : b.lastOpened - a.lastOpened,
      );
  }

  /** Draws the list. `announce` says how many books are shown (after a search or filter change). */
  private render(announce = false): void {
    const total = this.entries.length;
    this.el.heading.textContent = t('My books ({count})', { count: total });
    if (!announce) {
      this.el.status.textContent = '';
      this.el.status.classList.remove('error');
    }
    this.controls.hidden = total === 0;
    this.others.hidden = true;
    for (const chip of this.chips.querySelectorAll<HTMLElement>('.chip')) chip.setAttribute('aria-pressed', String(chip.dataset.status === this.shelf.status));
    this.renderResume();
    this.el.show(!total);
    if (!total) return this.el.list.replaceChildren();

    const matching = this.shown();
    const shown = matching.filter((e) => e !== this.resuming);
    this.others.hidden = !this.resuming || !shown.length;
    this.books.classList.toggle('library-grid', this.shelf.view === 'grid');
    this.books.setAttribute('aria-label', t('Books'));
    this.books.replaceChildren(...shown.map((e) => this.renderEntry(e)));
    if (!shown.some((e) => e.id === this.current)) this.current = shown[0]?.id;
    const filtered = matching.length < total;
    const count = filtered
      ? t('{shown} of {total} books shown.', { shown: matching.length, total })
      : tp('{count} book.', '{count} books.', total);

    if (shown.length) {
      // Not again if they are already there: moving the buttons would lose the keyboard on them.
      if (this.el.list.firstChild !== this.books || this.books.nextSibling !== this.actions) this.el.list.replaceChildren(this.books, this.actions);
    } else if (this.resuming) {
      // The only book is above.
      this.el.list.replaceChildren();
    } else {
      this.el.list.replaceChildren(this.noMatch());
    }
    this.updateTabStop();
    if (announce) sayStatus(this.el.status, matching.length ? count : t('No books match.'), true);
  }

  /** Nothing found: says so, with a button that brings every book back. */
  private noMatch(): HTMLElement {
    const box = document.createElement('div');
    box.className = 'library-none';
    const p = document.createElement('p');
    p.textContent = t('No books match. Change the search or the filters to see more.');
    const clear = document.createElement('button');
    clear.type = 'button';
    clear.className = 'primary';
    clear.textContent = t('Clear search and filters');
    clear.addEventListener('click', () => {
      clearTimeout(this.searchTimer);
      this.search.value = this.format.value = this.source.value = this.tag.value = '';
      this.change({ search: '', format: '', source: '', status: '', tag: '' });
      this.search.focus();
    });
    box.append(p, clear);
    return box;
  }

  /** The last book read, unless it is finished, its file is gone, or the reader is looking for something. */
  private renderResume(): void {
    const { search, format, source, status, tag } = this.shelf;
    const last = this.entries.reduce<LibraryEntry | undefined>((a, b) => (a && a.lastOpened >= b.lastOpened ? a : b), undefined);
    this.resume.hidden = !last || last.finished || !!last.missing || !!(search.trim() || format || source || status || tag);
    this.resuming = this.resume.hidden ? undefined : last;
    if (!this.resuming || !last) return this.resume.replaceChildren();
    const heading = document.createElement('h2');
    heading.id = 'library-resume-heading';
    heading.textContent = t('Continue reading');
    this.resume.setAttribute('aria-labelledby', heading.id);
    const title = document.createElement('p');
    title.className = 'library-resume-title';
    title.textContent = last.title;
    title.dir = 'auto';
    const text = document.createElement('div');
    text.className = 'library-text';
    text.append(title);
    const detail = document.createElement('p');
    detail.className = 'catalog-entry-detail';
    detail.textContent = this.detailText(last);
    text.append(detail);
    const state = this.renderState(last);
    if (state) text.append(state);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'primary';
    button.textContent = t('Continue reading');
    button.setAttribute('aria-label', t('Continue reading {title}', { title: last.title }));
    button.addEventListener('click', () => void this.openEntry(last));
    const actions = document.createElement('div');
    actions.className = 'library-actions';
    actions.setAttribute('role', 'group');
    actions.setAttribute('aria-label', t('For {title}', { title: last.title }));
    for (const [label, shortcut, act] of [
      [t('Book details'), 'Alt+Enter', () => this.showDetails(last)],
      [t('Tags…'), '', () => this.editTags(last)],
      [t('Mark as finished'), '', () => this.toggleFinished(last)],
      [t('Remove'), 'Delete', () => this.removeBook(last)],
    ] as const) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.classList.toggle('danger', shortcut === 'Delete');
      if (shortcut) b.setAttribute('aria-keyshortcuts', shortcut);
      b.addEventListener('click', () => void act());
      actions.append(b);
    }
    text.append(button, actions);
    const card = document.createElement('div');
    card.className = 'library-resume-card';
    card.append(this.cover(last, true), text);
    this.resume.replaceChildren(heading, card);
  }

  /** What is said of a book under its title. */
  private detailText(entry: LibraryEntry): string {
    return [
      entry.authors.length ? t('By {authors}', { authors: entry.authors.join(', ') }) : '',
      FORMAT_LABELS[entry.format],
      entry.tags.length ? t('tags: {tags}', { tags: entry.tags.join(', ') }) : '',
      t('last read {date}', { date: dateFormat().format(entry.lastOpened) }),
      entry.missing ? t('file not found') : '',
    ]
      .filter(Boolean)
      .join('. ');
  }

  private cover(entry: LibraryEntry, large: boolean): HTMLElement {
    return bookCover({ title: entry.title, author: entry.authors[0], picture: entry.cover, format: FORMAT_LABELS[entry.format].replace(/ .*/, '') }, large);
  }

  private renderEntry(entry: LibraryEntry): HTMLLIElement {
    const li = document.createElement('li');
    li.className = 'library-item';
    li.dataset.id = entry.id;

    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'catalog-entry library-open';
    open.tabIndex = -1;

    const cover = this.cover(entry, this.shelf.view === 'grid');

    const text = document.createElement('span');
    text.className = 'library-text';
    const title = document.createElement('span');
    title.className = 'catalog-entry-title';
    title.textContent = entry.title;
    title.dir = 'auto';
    const detail = document.createElement('span');
    detail.className = 'catalog-entry-detail';
    detail.textContent = this.detailText(entry);
    text.append(title, detail);
    const state = this.renderState(entry);
    if (state) text.append(state);
    open.append(cover, text);
    open.addEventListener('click', () => void this.openEntry(entry));
    li.append(open);
    return li;
  }

  /** How far the book has been read: words, and a bar that only repeats them (hidden from screen readers). */
  private renderState(entry: LibraryEntry): HTMLElement | undefined {
    const { finished, percent } = entry;
    if (!finished && percent === undefined) return undefined;
    const state = document.createElement('span');
    state.className = 'library-state';
    state.classList.toggle('finished', finished);
    if (!finished && percent) {
      const bar = document.createElement('span');
      bar.className = 'library-progress';
      bar.setAttribute('aria-hidden', 'true');
      const fill = document.createElement('span');
      fill.style.width = `${percent}%`;
      bar.append(fill);
      state.append(bar);
    }
    const words = document.createElement('span');
    words.textContent = finished ? t('Finished') : percent ? t('{percent}% read', { percent }) : t('New');
    state.append(words);
    return state;
  }

  private items(): HTMLElement[] {
    return [...this.books.querySelectorAll<HTMLElement>('.library-item')];
  }

  private currentEntry(): LibraryEntry | undefined {
    return this.entries.find((e) => e.id === this.current);
  }

  /** Makes the book the keyboard is on the list's one Tab stop, and labels its buttons. */
  private updateTabStop(): void {
    for (const li of this.items()) {
      li.querySelector<HTMLButtonElement>('.library-open')!.tabIndex = li.dataset.id === this.current ? 0 : -1;
      li.classList.toggle('current', li.dataset.id === this.current);
    }
    const entry = this.currentEntry();
    if (!entry) return;
    this.actions.setAttribute('aria-label', t('For {title}', { title: entry.title }));
    this.finish.textContent = entry.finished ? t('Mark as not finished') : t('Mark as finished');
  }

  private choose(id: string): void {
    if (this.current === id) return;
    this.current = id;
    this.updateTabStop();
  }

  private focusCurrent(): boolean {
    const button = this.books.querySelector<HTMLButtonElement>(`.library-item[data-id="${CSS.escape(this.current ?? '')}"] .library-open`);
    // With no other books, the one to continue.
    const to = button ?? (this.items().length ? null : this.resumeButton());
    to?.focus();
    return !!to;
  }

  private resumeButton(): HTMLButtonElement | null {
    return this.resume.querySelector<HTMLButtonElement>('button.primary');
  }

  /** Arrow keys move between books (in the grid, up and down move a row); Home and End; Delete and Alt+Enter. */
  private onListKey(e: KeyboardEvent): void {
    const items = this.items();
    const at = items.findIndex((li) => li.dataset.id === this.current);
    if (at < 0) return;
    const grid = this.shelf.view === 'grid';
    // Books in a row of the grid: those as high on the page as the first.
    const columns = grid ? Math.max(1, items.filter((li) => li.offsetTop === items[0]!.offsetTop).length) : 1;
    const rtl = getComputedStyle(this.books).direction === 'rtl';
    let to: number | undefined;
    switch (e.key) {
      case 'ArrowDown':
        to = at + columns;
        break;
      case 'ArrowUp':
        to = at - columns;
        break;
      case 'ArrowRight':
        if (grid) to = at + (rtl ? -1 : 1);
        break;
      case 'ArrowLeft':
        if (grid) to = at + (rtl ? 1 : -1);
        break;
      case 'Home':
        to = 0;
        break;
      case 'End':
        to = items.length - 1;
        break;
      case 'Delete':
        e.preventDefault();
        return void this.removeBook();
      case 'Enter':
        if (e.altKey) {
          e.preventDefault();
          return this.showDetails();
        }
        return;
      default:
        // (No Control shortcuts here: the menu's Control+T and Control+F would take them.)
        return;
    }
    e.preventDefault();
    if (to === undefined || to < 0 || to >= items.length) return;
    this.choose(items[to]!.dataset.id!);
    this.focusCurrent();
  }

  // ---- what can be done with a book -------------------------------------------------------

  private async openEntry(entry: LibraryEntry): Promise<void> {
    if (this.el.back(entry.id)) return;
    sayStatus(this.el.status, t('Opening {title}…', { title: entry.title }));
    try {
      const info = await this.api.openFromLibrary(entry.id);
      await this.onBook(info);
    } catch (err) {
      sayError(this.el.status, errorMessage(err));
    }
  }

  /** Reads the list again, keeping the keyboard on the same book, `on` (or the one now in its place). */
  private async reload(focus: boolean, on = this.current): Promise<void> {
    this.current = on;
    const before = this.items().map((li) => li.dataset.id!);
    const at = before.indexOf(this.current ?? '');
    this.entries = await this.api.listLibrary();
    this.fillTags();
    if (!this.entries.some((e) => e.id === this.current)) {
      const ids = new Set(this.entries.map((e) => e.id));
      this.current = before.slice(at + 1).find((id) => ids.has(id)) ?? before.slice(0, Math.max(0, at)).reverse().find((id) => ids.has(id));
    }
    const now = this.current;
    this.render();
    if (!focus) return;
    if (now && now === this.resuming?.id) this.resumeButton()?.focus();
    else if (!this.focusCurrent()) this.el.heading.focus();
  }

  private async toggleFinished(entry = this.currentEntry()): Promise<void> {
    if (!entry) return;
    await this.api.updateLibrary(entry.id, { finished: !entry.finished });
    // The list and the book to continue are drawn again, which would lose the keyboard.
    const redrawn = [this.books, this.resume, this.actions].some((el) => el.contains(document.activeElement));
    await this.reload(redrawn, entry.id);
    sayStatus(
      this.el.status,
      !entry.finished ? t('{title} marked as finished.', { title: entry.title }) : t('{title} marked as not finished.', { title: entry.title }),
      true,
    );
  }

  private async removeBook(entry = this.currentEntry()): Promise<void> {
    if (!entry) return;
    const question = entry.downloaded
      ? t('Remove "{title}" from My books and delete the downloaded copy?', { title: entry.title })
      : t('Remove "{title}" from My books? The book file itself is not deleted.', { title: entry.title });
    if (!confirm(question)) return;
    await this.api.removeFromLibrary(entry.id);
    await this.reload(true, entry.id);
    sayStatus(this.el.status, t('Removed {title}.', { title: entry.title }));
  }

  /** A small window of its own (Book details, Tags), on top of My books. */
  private subDialog(heading: string, body: HTMLElement[], buttons: HTMLButtonElement[], initial?: () => HTMLElement | null): HTMLDialogElement {
    const dialog = document.createElement('dialog');
    dialog.className = 'ui-catalog library-sub';
    const h = document.createElement('h2');
    h.id = `library-sub-${Date.now()}`;
    h.tabIndex = -1;
    h.textContent = heading;
    dialog.setAttribute('aria-labelledby', h.id);
    const bar = document.createElement('div');
    bar.className = 'library-sub-buttons';
    bar.append(...buttons);
    dialog.append(h, ...body, bar);
    dialog.addEventListener('close', () => dialog.remove());
    document.body.append(dialog);
    openDialog(dialog, initial ?? (() => h));
    return dialog;
  }

  private showDetails(entry = this.currentEntry()): void {
    if (!entry) return;
    const rows: [string, string][] = [
      [t('Title'), entry.title],
      [t('Author'), entry.authors.join(', ')],
      [t('Narrator'), entry.narrators.join(', ')],
      [t('Language'), languageName(entry.language)],
      [t('Format'), FORMAT_LABELS[entry.format]],
      [t('Publisher'), entry.publisher ?? ''],
      [t('Source'), sourceLabel(entry.source)],
      [t('Added'), dateFormat().format(entry.addedAt)],
      [t('Last read'), dateFormat().format(entry.lastOpened)],
      [t('Finished'), entry.finished ? t('Yes') : t('No')],
      [t('Tags'), entry.tags.join(', ') || t('None')],
      ...entry.accessibility.map((a): [string, string] => [accessibilityName(a.name), /summary/i.test(a.name) ? a.value : humanize(a.value)]),
    ];
    if (!entry.accessibility.length) rows.push([t('Accessibility'), t('The book gives no accessibility information.')]);
    if (entry.missing) rows.push([t('File'), t('file not found')]);

    const list = document.createElement('dl');
    list.className = 'library-details';
    for (const [name, value] of rows.filter(([, v]) => v)) {
      const dt = document.createElement('dt');
      dt.textContent = name;
      const dd = document.createElement('dd');
      dd.textContent = value;
      dd.dir = 'auto';
      list.append(dt, dd);
    }
    // Readable with the arrow keys as one block, and reachable with Tab.
    list.tabIndex = 0;
    list.setAttribute('aria-label', t('Details'));
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = t('Close');
    const top = document.createElement('div');
    top.className = 'library-details-top';
    top.append(this.cover(entry, true), list);
    const dialog = this.subDialog(t('Book details: {title}', { title: entry.title }), [top], [close]);
    close.addEventListener('click', () => dialog.close());
  }

  private editTags(entry = this.currentEntry()): void {
    if (!entry) return;
    const all = [...new Set(this.entries.flatMap((e) => e.tags))].sort((a, b) => a.localeCompare(b, language()));
    const boxes: HTMLInputElement[] = [];
    const set = document.createElement('fieldset');
    set.className = 'library-tags';
    const legend = document.createElement('legend');
    legend.textContent = t('Tags');
    set.append(legend);
    for (const name of all) {
      const label = document.createElement('label');
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.value = name;
      box.checked = entry.tags.includes(name);
      boxes.push(box);
      label.append(box, ` ${name}`);
      set.append(label);
    }
    if (!all.length) {
      const p = document.createElement('p');
      p.textContent = t('No tags yet. Type one below, for example Class 12 or Hindi.');
      set.append(p);
    }
    const add = document.createElement('p');
    add.className = 'library-field';
    const addLabel = document.createElement('label');
    addLabel.textContent = t('New tags, separated by commas');
    const input = document.createElement('input');
    input.type = 'text';
    input.id = addLabel.htmlFor = `library-new-tags-${Date.now()}`;
    add.append(addLabel, input);

    const save = document.createElement('button');
    save.type = 'button';
    save.textContent = t('Save');
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.textContent = t('Cancel');
    const dialog = this.subDialog(t('Tags for {title}', { title: entry.title }), [set, add], [save, cancel], () => boxes[0] ?? input);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        save.click();
      }
    });
    cancel.addEventListener('click', () => dialog.close());
    save.addEventListener('click', async () => {
      const tags = [...boxes.filter((b) => b.checked).map((b) => b.value), ...input.value.split(',')];
      await this.api.updateLibrary(entry.id, { tags });
      dialog.close();
      await this.reload(true, entry.id);
      const now = this.entries.find((e) => e.id === entry.id)?.tags ?? [];
      sayStatus(
        this.el.status,
        now.length ? t('Tags for {title}: {tags}.', { title: entry.title, tags: now.join(', ') }) : t('{title} has no tags.', { title: entry.title }),
        true,
      );
    });
  }
}

/** The main process's message, without the "Error invoking remote method …" wrapper Electron adds. */
function errorMessage(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  return message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
}
