import type { BookInfo, BookSource, LibraryEntry, ReaderApi } from '../shared/api';
import { language, t, tp } from '../shared/i18n';
import { bookCover } from './book-cover';
import { FORMAT_LABELS, formatAndKind, kindLabel } from './book-kind';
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
  /** The one button for the search box, sort, filters and view, which stay closed until it is pressed. */
  private readonly toggle = document.createElement('button');
  private readonly clear = document.createElement('button');
  private readonly controls = document.createElement('div');
  private readonly search = document.createElement('input');
  private readonly sort = document.createElement('select');
  private readonly format = document.createElement('select');
  private readonly source = document.createElement('select');
  private readonly tag = document.createElement('select');
  private readonly view = document.createElement('select');
  private readonly chips = document.createElement('div');
  /** Every book, as one list for the arrow keys: the one to continue, then the others. */
  private readonly box = document.createElement('div');
  /** "Continue reading": the last book read, above the others. */
  private readonly resume = document.createElement('div');
  private resuming: LibraryEntry | undefined;
  /** "Other books": the list's heading while there is a book to continue. */
  private readonly others = document.createElement('h2');
  private readonly otherBooks = document.createElement('div');
  private readonly books = document.createElement('ul');
  private readonly actions = document.createElement('div');
  private readonly details = document.createElement('button');
  private readonly tags = document.createElement('button');
  private readonly finish = document.createElement('button');
  private readonly remove = document.createElement('button');
  /** Letters typed to go to a title, and when the last one was. */
  private typed = '';
  private typedAt = 0;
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

  /** Shows the books, as they are now, from the first one. */
  async open(): Promise<void> {
    this.entries = await this.api.listLibrary();
    this.current = undefined;
    this.build();
    this.expand(false);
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
      this.clear,
    );
    this.clear.type = 'button';
    this.clear.textContent = t('Clear search and filters');
    this.clear.addEventListener('click', () => this.clearFilters());
    this.controls.id = 'library-controls';
    this.controls.addEventListener('keydown', (e) => {
      // Escape in the search box clears it first, as search boxes do.
      if (e.key !== 'Escape' || (e.target === this.search && this.search.value)) return;
      e.preventDefault();
      e.stopPropagation();
      this.expand(false);
      this.toggle.focus();
    });
    this.toggle.type = 'button';
    this.toggle.id = 'library-toggle';
    this.toggle.setAttribute('aria-controls', this.controls.id);
    this.toggle.addEventListener('click', () => {
      this.expand(!!this.controls.hidden);
      if (!this.controls.hidden) this.search.focus();
    });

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
    // A list box, so that screen readers leave the arrow keys to it. (As a page of buttons, the arrow
    // keys went on from the books to the toolbar and the menu bar.)
    this.box.className = 'library-box';
    this.box.setAttribute('role', 'listbox');
    this.resume.className = 'library-resume';
    this.resume.setAttribute('role', 'group');
    this.resume.setAttribute('aria-labelledby', 'library-resume-heading');
    this.others.id = 'library-others-heading';
    this.others.setAttribute('role', 'presentation');
    this.others.className = 'library-others';
    this.others.textContent = t('Other books');

    this.books.className = 'library-books';
    this.books.setAttribute('role', 'presentation');
    this.otherBooks.append(this.others, this.books);
    this.box.append(this.resume, this.otherBooks);
    this.box.addEventListener('keydown', (e) => this.onListKey(e));
    this.api.onBookKind((id, format, kind) => this.kindFound(id, format, kind));
    this.box.addEventListener('focusin', (e) => {
      const id = (e.target as HTMLElement).closest<HTMLElement>('.library-open')?.dataset.id;
      if (id) this.choose(id);
    });

    // Buttons for the book the keyboard is on: one Tab stop for the list, and one for these.
    this.actions.className = 'library-actions';
    this.actions.setAttribute('role', 'toolbar');
    this.actions.addEventListener('keydown', (e) => {
      const buttons = [...this.actions.querySelectorAll<HTMLButtonElement>('button')];
      const at = buttons.indexOf(e.target as HTMLButtonElement);
      const step = getComputedStyle(this.actions).direction === 'rtl' ? -1 : 1;
      const to = e.key === 'ArrowRight' ? at + step : e.key === 'ArrowLeft' ? at - step : e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length - 1 : undefined;
      if (at < 0 || to === undefined || e.altKey || e.ctrlKey) return;
      e.preventDefault();
      buttons[(to + buttons.length) % buttons.length]!.focus();
    });
    this.actions.addEventListener('focusin', (e) => {
      for (const b of this.actions.querySelectorAll('button')) b.tabIndex = b === e.target ? 0 : -1;
    });
    for (const [button, label, shortcut, act] of [
      [this.details, t('Book details'), 'Alt+Enter', () => this.showDetails()],
      [this.tags, t('Tags…'), '', () => this.editTags()],
      [this.finish, t('Mark as finished'), '', () => this.toggleFinished()],
      [this.remove, t('Remove'), 'Delete', () => this.removeBook()],
    ] as const) {
      button.type = 'button';
      button.textContent = label;
      button.tabIndex = button === this.details ? 0 : -1;
      button.classList.toggle('danger', button === this.remove);
      if (shortcut) button.setAttribute('aria-keyshortcuts', shortcut);
      button.addEventListener('click', act);
      this.actions.append(button);
    }

    this.el.list.before(this.toggle, this.controls);
  }

  /** Opens or closes the search box, sort, filters and view. */
  private expand(open: boolean): void {
    this.controls.hidden = !open;
    this.toggle.setAttribute('aria-expanded', String(open));
  }

  private filtered(): boolean {
    const { search, format, source, status, tag } = this.shelf;
    return !!(search.trim() || format || source || status || tag);
  }

  private clearFilters(): void {
    clearTimeout(this.searchTimer);
    this.search.value = this.format.value = this.source.value = this.tag.value = '';
    this.change({ search: '', format: '', source: '', status: '', tag: '' });
    this.focusBooks();
  }

  /** The keyboard goes to the books (the first, on coming here), or to the way out when none matches. */
  focusBooks(): void {
    if (this.focusCurrent()) return;
    (this.el.list.querySelector<HTMLElement>('.library-none button') ?? this.el.heading).focus();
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
    this.toggle.hidden = total === 0;
    if (!total) this.expand(false);
    for (const chip of this.chips.querySelectorAll<HTMLElement>('.chip')) chip.setAttribute('aria-pressed', String(chip.dataset.status === this.shelf.status));
    this.renderResume();
    this.el.show(!total);
    if (!total) return this.el.list.replaceChildren();

    const matching = this.shown();
    const shown = matching.filter((e) => e !== this.resuming);
    this.others.hidden = !this.resuming;
    this.otherBooks.hidden = !shown.length;
    this.otherBooks.setAttribute('role', this.resuming ? 'group' : 'presentation');
    if (this.resuming) this.otherBooks.setAttribute('aria-labelledby', this.others.id);
    else this.otherBooks.removeAttribute('aria-labelledby');
    this.books.classList.toggle('library-grid', this.shelf.view === 'grid');
    this.books.replaceChildren(...shown.map((e) => this.renderEntry(e)));
    if (!matching.some((e) => e.id === this.current)) this.current = (this.resuming ?? shown[0])?.id;
    const filtered = this.filtered();
    const count = filtered
      ? t('{shown} of {total} books shown.', { shown: matching.length, total })
      : tp('{count} book.', '{count} books.', total);

    // The filters are out of sight, so what they leave out is said here.
    this.toggle.textContent = filtered ? t('Search, sort and filter: {shown} of {total} books shown', { shown: matching.length, total }) : t('Search, sort and filter');
    this.clear.hidden = !filtered || !matching.length;
    this.box.setAttribute('aria-label', filtered ? count : t('Books'));

    if (matching.length) {
      // Not again if they are already there: moving the buttons would lose the keyboard on them.
      if (this.el.list.firstChild !== this.box || this.box.nextSibling !== this.actions) this.el.list.replaceChildren(this.box, this.actions);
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
    clear.addEventListener('click', () => this.clearFilters());
    box.append(p, clear);
    return box;
  }

  /** The last book read, unless it is finished, its file is gone, or the reader is looking for something. */
  private renderResume(): void {
    const last = this.entries.reduce<LibraryEntry | undefined>((a, b) => (a && a.lastOpened >= b.lastOpened ? a : b), undefined);
    this.resume.hidden = !last || last.finished || !!last.missing || this.filtered();
    this.resuming = this.resume.hidden ? undefined : last;
    if (!this.resuming || !last) return this.resume.replaceChildren();
    const heading = document.createElement('h2');
    heading.id = 'library-resume-heading';
    heading.setAttribute('role', 'presentation');
    heading.textContent = t('Continue reading');
    const title = document.createElement('span');
    title.className = 'library-resume-title';
    title.textContent = last.title;
    title.dir = 'auto';
    const detail = document.createElement('span');
    detail.className = 'catalog-entry-detail';
    detail.append(...this.bookLine(last));
    const text = document.createElement('span');
    text.className = 'library-text';
    text.append(title, detail);
    const state = this.renderState(last);
    if (state) text.append(state);
    // For the eye only: the whole card opens the book, and the group is called Continue reading.
    const go = document.createElement('span');
    go.className = 'library-resume-go';
    go.setAttribute('aria-hidden', 'true');
    go.textContent = t('Continue reading');
    text.append(go);
    const card = this.option(last, 'library-resume-card');
    card.append(this.cover(last, true), text);
    this.resume.replaceChildren(heading, card);
  }

  /** What is said of a book under its title. */
  private bookLine(entry: LibraryEntry): HTMLElement[] {
    const part = (className: string, text: string) => {
      const span = document.createElement('span');
      span.className = className;
      span.textContent = text;
      return span;
    };
    const rest = [
      entry.tags.length ? t('tags: {tags}', { tags: entry.tags.join(', ') }) : '',
      t('last read {date}', { date: dateFormat().format(entry.lastOpened) }),
      entry.missing ? t('file not found') : '',
    ]
      .filter(Boolean)
      .join('. ');
    // Its format and what it has are shown in the grid too, where the rest is only for screen readers.
    return [
      ...(entry.authors.length ? [part('library-more', `${t('By {authors}', { authors: entry.authors.join(', ') })}. `)] : []),
      part('library-format', formatAndKind(entry)),
      part('library-more', `. ${rest}`),
    ];
  }

  /** What a book has is known now: its line changes where it stands, and the keyboard stays where it is. */
  private kindFound(id: string, format: LibraryEntry['format'], kind: LibraryEntry['kind']): void {
    const entry = this.entries.find((e) => e.id === id);
    if (!entry) return;
    entry.format = format;
    entry.kind = kind;
    const line = this.box.querySelector(`[data-id="${CSS.escape(id)}"] .library-format`);
    if (line) line.textContent = formatAndKind(entry);
  }

  private cover(entry: LibraryEntry, large: boolean): HTMLElement {
    return bookCover({ title: entry.title, author: entry.authors[0], picture: entry.cover, format: FORMAT_LABELS[entry.format].replace(/ .*/, '') }, large);
  }

  private renderEntry(entry: LibraryEntry): HTMLLIElement {
    const li = document.createElement('li');
    li.className = 'library-item';
    li.setAttribute('role', 'presentation');
    const open = this.option(entry, 'catalog-entry');
    const cover = this.cover(entry, this.shelf.view === 'grid');

    const text = document.createElement('span');
    text.className = 'library-text';
    const title = document.createElement('span');
    title.className = 'catalog-entry-title';
    title.textContent = entry.title;
    title.dir = 'auto';
    const detail = document.createElement('span');
    detail.className = 'catalog-entry-detail';
    detail.append(...this.bookLine(entry));
    text.append(title, detail);
    const state = this.renderState(entry);
    if (state) text.append(state);
    open.append(cover, text);
    li.append(open);
    return li;
  }

  /** A book in the list: Enter or a click opens it. */
  private option(entry: LibraryEntry, className: string): HTMLButtonElement {
    const open = document.createElement('button');
    open.type = 'button';
    open.className = `${className} library-open`;
    open.setAttribute('role', 'option');
    open.dataset.id = entry.id;
    open.tabIndex = -1;
    open.addEventListener('click', () => void this.openEntry(entry));
    return open;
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

  /** The books on screen, in the order of the arrow keys. */
  private items(): HTMLButtonElement[] {
    return [...this.box.querySelectorAll<HTMLButtonElement>('.library-open')];
  }

  private currentEntry(): LibraryEntry | undefined {
    return this.entries.find((e) => e.id === this.current);
  }

  /** Makes the book the keyboard is on the list's one Tab stop, and labels its buttons. */
  private updateTabStop(): void {
    const items = this.items();
    items.forEach((open, i) => {
      const on = open.dataset.id === this.current;
      open.tabIndex = on ? 0 : -1;
      open.classList.toggle('current', on);
      open.setAttribute('aria-selected', String(on));
      open.setAttribute('aria-posinset', String(i + 1));
      open.setAttribute('aria-setsize', String(items.length));
    });
    // Tab from another book starts at the first of its buttons.
    if (!this.actions.contains(document.activeElement)) for (const b of this.actions.querySelectorAll('button')) b.tabIndex = b === this.details ? 0 : -1;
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
    const to = this.items().find((b) => b.dataset.id === this.current);
    to?.focus();
    return !!to;
  }

  /**
   * Arrow keys move between books (in the grid, up and down move a row) and stop at the first and the
   * last; Home, End, Page Up and Page Down; letters go to a title; Delete and Alt+Enter.
   */
  private onListKey(e: KeyboardEvent): void {
    const items = this.items();
    const at = items.findIndex((b) => b.dataset.id === this.current);
    // (No Control shortcuts here: the menu's Control+T and Control+F would take them.)
    if (at < 0 || e.ctrlKey || e.metaKey) return;
    if (e.altKey) {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      return this.showDetails();
    }
    const last = items.length - 1;
    const grid = this.shelf.view === 'grid';
    // The book to continue has a row of its own, above the grid.
    const first = this.resuming ? 1 : 0;
    // Books in a row of the grid: those as high on the page as the first.
    const top = (b: HTMLElement | undefined) => b?.getBoundingClientRect().top;
    const columns = grid ? Math.max(1, items.slice(first).filter((b) => top(b) === top(items[first])).length) : 1;
    const sideways = grid ? (getComputedStyle(this.books).direction === 'rtl' ? -1 : 1) : 0;
    let to: number;
    switch (e.key) {
      case 'ArrowDown':
        // From above a short last row, its last book.
        to = at < first ? first : at + columns <= last ? at + columns : Math.floor((at - first) / columns) < Math.floor((last - first) / columns) ? last : at;
        break;
      case 'ArrowUp':
        to = at < first ? at : at - columns >= first ? at - columns : first ? 0 : at;
        break;
      case 'ArrowRight':
        to = at + sideways;
        break;
      case 'ArrowLeft':
        to = at - sideways;
        break;
      case 'PageDown':
        to = Math.min(at + 10, last);
        break;
      case 'PageUp':
        to = Math.max(at - 10, 0);
        break;
      case 'Home':
        to = 0;
        break;
      case 'End':
        to = last;
        break;
      case 'Delete':
        e.preventDefault();
        return void this.removeBook();
      default: {
        const found = this.byLetters(e, items, at);
        if (found === undefined) return;
        to = found;
      }
    }
    e.preventDefault();
    if (to === at || to < 0 || to > last) return;
    this.choose(items[to]!.dataset.id!);
    this.focusCurrent();
  }

  /** Typing goes to the next book whose title starts so; the same letter again goes on to the one after. */
  private byLetters(e: KeyboardEvent, items: HTMLElement[], at: number): number | undefined {
    const more = e.timeStamp - this.typedAt < 1000 && this.typed !== '';
    if ([...e.key].length !== 1 || (e.key === ' ' && !more)) return undefined;
    const lower = (text: string) => text.toLocaleLowerCase(language());
    this.typed = (more ? this.typed : '') + lower(e.key);
    this.typedAt = e.timeStamp;
    const same = [...this.typed].every((c) => c === this.typed[0]);
    const wanted = same ? this.typed[0]! : this.typed;
    const titles = items.map((b) => lower(this.entries.find((x) => x.id === b.dataset.id)?.title ?? ''));
    const from = same ? at + 1 : at;
    const order = titles.map((_, i) => (from + i) % titles.length);
    return order.find((i) => titles[i]!.startsWith(wanted)) ?? at;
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
    const before = this.items().map((b) => b.dataset.id!);
    const at = before.indexOf(this.current ?? '');
    this.entries = await this.api.listLibrary();
    this.fillTags();
    if (!this.entries.some((e) => e.id === this.current)) {
      const ids = new Set(this.entries.map((e) => e.id));
      this.current = before.slice(at + 1).find((id) => ids.has(id)) ?? before.slice(0, Math.max(0, at)).reverse().find((id) => ids.has(id));
    }
    this.render();
    if (!focus) return;
    this.focusBooks();
  }

  private async toggleFinished(entry = this.currentEntry()): Promise<void> {
    if (!entry) return;
    await this.api.updateLibrary(entry.id, { finished: !entry.finished });
    // The list and the book to continue are drawn again, which would lose the keyboard.
    const redrawn = [this.box, this.actions].some((el) => el.contains(document.activeElement));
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
      [t('Text and audio'), entry.kind ? kindLabel(entry.kind) : ''],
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
