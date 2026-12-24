import {
  SUGAMYA_NOT_AVAILABLE,
  SUGAMYA_PAGE_SIZE,
  parseSugamyaBooks,
  parseSugamyaNames,
  SUGAMYA_FORGOT_PASSWORD,
  SUGAMYA_JOIN,
  SUGAMYA_POPULAR_TIMES,
  SUGAMYA_SITE,
  isSugamyaRequestAccepted,
  sugamyaFormatId,
  sugamyaFormatLabel,
  sugamyaFormatReadable,
  sugamyaPath,
  sugamyaPopularQuery,
  sugamyaBookByTitle,
  sugamyaTitlesDiffer,
  isSugamyaInstantFormat,
  SUGAMYA_LINK_DAYS,
  SUGAMYA_BROWSE_FORMATS,
  SUGAMYA_LANGUAGES,
  sugamyaIsbn,
  sugamyaFilterSources,
  parseSugamyaIsbnTitles,
  sugamyaSameIsbn,
  sugamyaFormatSearchQueries,
  isInSugamyaFormat,
  type SugamyaBook,
  type SugamyaQuery,
  type SugamyaRequest,
} from '@ableread/engine';
import { browserPlatform } from '@ableread/engine/browser';
import type { BookInfo, ReaderApi } from '../shared/api';
import { bookCover } from './book-cover';
import type { DownloadProgress } from './download-progress';
import { needsWords } from './search-button';
import { openDialog } from './open-dialog';
import { makeRovingList } from './roving-list';
import { sayAfterFocus, sayError, sayStatus } from './status-speech';
import { t, tp } from '../shared/i18n';

interface Elements {
  dialog: HTMLDialogElement;
  heading: HTMLElement;
  searchForm: HTMLFormElement;
  searchLabel: HTMLElement;
  searchInput: HTMLInputElement;
  back: HTMLButtonElement;
  start: HTMLButtonElement;
  status: HTMLElement;
  results: HTMLElement;
}

/** A page of the Sugamya browser, kept so Back can show it again. */
type View =
  | { kind: 'start' }
  | { kind: 'formats' }
  | { kind: 'formatSearch'; format: { name: string; label: string }; terms: string }
  | { kind: 'list'; title: string; query: SugamyaQuery }
  | { kind: 'book'; id: string }
  | { kind: 'account' }
  | { kind: 'requests' }
  | { kind: 'languages' }
  | { kind: 'filtered'; languages: string[]; formats: string[]; within?: { title: string; query: SugamyaQuery } }
  | { kind: 'history' };

const NAME = 'Sugamya Pustakalaya';

const TILE_ICONS = {
  categories: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  grades: 'M2 9l10-5 10 5-10 5zM6 11.5V16c3 3 9 3 12 0v-4.5M22 9v6',
  formats: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h6M9 17h6',
  languages: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM3 12h18M12 3c3.5 3 3.5 15 0 18M12 3c-3.5 3-3.5 15 0 18',
  popular: 'M12 3l2.7 5.8 6.3.8-4.6 4.4 1.2 6.3L12 17.2l-5.6 3.1 1.2-6.3L3 9.6l6.3-.8z',
  latest: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM12 7v5l3.5 2',
  all: 'M4 4h3v16H4zM10 4h3v16h-3zM15.5 5l2.9-.8 3.6 15-2.9.8z',
};

/** A format the library can be browsed by (SUGAMYA_BROWSE_FORMATS). */
type BrowseFormat = { name: string; label: string; about?: string };

/**
 * Browses Sugamya Pustakalaya in the Online libraries window: search by title or author,
 * categories, school books by grade, latest and popular books, and each book's details.
 * With the reader's Sugamya account it asks for books (the library prepares each one, which
 * can take hours) and downloads them from My download requests into My books.
 */
export class SugamyaBrowser {
  /** False while another library uses the same window. */
  active = false;
  private history: View[] = [];
  /** The title being downloaded, for progress in the status line. */
  private downloading = '';
  /** The reader's account: their name, or null when signed out. */
  private account: { user: string; name: string } | null = null;
  private current: View | undefined;
  readonly credit = document.createElement('p');
  /** Titles downloaded from the library before, for "In My books" on its results. */
  private mine = new Set<string>();
  /** Counts pages shown, so lookups for a page the reader has left can stop. */
  private shown = 0;

  constructor(
    private readonly el: Elements,
    private readonly api: ReaderApi,
    private readonly onBook: (info: BookInfo, note?: string) => Promise<void>,
    private readonly progress: DownloadProgress,
  ) {
    el.searchForm.addEventListener('submit', (event) => {
      if (!this.active) return;
      event.preventDefault();
      const terms = el.searchInput.value.trim();
      // An ISBN on its own is looked up by ISBN; anything else searches titles and authors.
      const isbn = sugamyaIsbn(terms);
      if (terms)
        void this.show({
          kind: 'list',
          title: t('Search results for {terms}', { terms }),
          query: isbn ? { kind: 'isbn', isbn } : { kind: 'search', terms },
        });
    });
    el.back.addEventListener('click', () => {
      if (!this.active) return;
      const previous = this.history.pop();
      if (previous) void this.show(previous, false);
    });
    // The declaration every Sugamya Pustakalaya screen carries at the bottom: after the part of the
    // window each screen redraws. The same words in every language, as they are a credit.
    this.credit.className = 'sugamya-credit';
    this.credit.lang = 'en';
    this.credit.dir = 'ltr';
    this.credit.hidden = true;
    this.credit.textContent = 'Powered by TCS Access Infinity, a platform of Tata Consultancy Services';
    el.results.after(this.credit);
    el.start.addEventListener('click', () => this.active && void this.show({ kind: 'start' }));
  }

  open(): void {
    this.el.searchLabel.textContent = t('Search Sugamya Pustakalaya by title, author or ISBN');
    openDialog(this.el.dialog, () => null);
    this.history = [];
    void this.api
      .listLibrary()
      .then((books) => (this.mine = new Set(books.filter((b) => b.source === 'sugamya').map((b) => norm(b.title)))))
      .catch(() => undefined);
    void this.api.sugamya
      .account()
      .catch(() => null)
      .then((account) => {
        this.account = account;
        return this.show({ kind: 'start' }, false);
      })
      .then(() => this.el.searchInput.focus());
  }

  private setStatus(message: string): void {
    sayStatus(this.el.status, message);
  }

  private setError(message: string): void {
    sayError(this.el.status, message);
  }

  private async fetch(path: string): Promise<string> {
    return this.api.fetchSugamya(path);
  }

  private async show(view: View, remember = true): Promise<void> {
    this.shown++;
    this.el.dialog.classList.toggle('sugamya-start', view.kind === 'start');
    this.setStatus(view.kind === 'start' || view.kind === 'formats' || view.kind === 'languages' || view.kind === 'account' ? '' : t('Loading…'));
    try {
      if (view.kind === 'start') this.renderStart();
      else if (view.kind === 'formats') this.renderFormats();
      else if (view.kind === 'languages') this.renderLanguages();
      else if (view.kind === 'filtered') await this.renderFiltered(view.languages, view.formats, view.within);
      else if (view.kind === 'history') await this.renderHistory();
      else if (view.kind === 'formatSearch') await this.renderFormatSearch(view.format, view.terms);
      else if (view.kind === 'book') await this.renderBook(view.id);
      else if (view.kind === 'account') this.renderAccount();
      else if (view.kind === 'requests') await this.renderRequests();
      else await this.renderList(view.title, view.query);
      if (remember && this.current) this.history.push(this.current);
      this.current = view;
      this.el.heading.focus();
      sayAfterFocus(this.el.status);
    } catch (err) {
      this.setError(errorMessage(err));
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.textContent = t('Try again');
      retry.className = 'primary';
      retry.addEventListener('click', () => void this.show(view, remember));
      this.el.results.replaceChildren(retry);
      retry.focus();
    }
    this.el.back.disabled = this.history.length === 0;
  }

  /** Tiles on the start page, each with a picture for the eye. */
  private tile(icon: keyof typeof TILE_ICONS, entry: HTMLLIElement): HTMLLIElement {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', TILE_ICONS[icon]);
    svg.append(path);
    entry.querySelector('button')!.prepend(svg);
    return entry;
  }

  private renderStart(): void {
    this.el.heading.textContent = NAME;
    const intro = paragraph(
      t(
        "India's accessible online library, from DAISY Forum of India. Search by title or author above, or browse below. Each list is one Tab stop: move through it with the Up and Down Arrow keys, and press Enter to choose.",
      ),
    );
    const list = document.createElement('ul');
    list.className = 'catalog-list tiles';
    makeRovingList(list);
    list.append(
      this.tile('categories', this.entry(t('Categories'), t('Books by subject'), () => this.show({ kind: 'list', title: t('Categories'), query: { kind: 'categories' } }))),
      this.tile('grades', this.entry(t('School books by grade'), t('From pre-kindergarten upwards'), () =>
        this.show({ kind: 'list', title: t('Grades'), query: { kind: 'grades' } }),
      )),
      this.tile('formats', this.entry(t('Books by format'), t('DAISY audio, EPUB text, braille and the other formats'), () => this.show({ kind: 'formats' }))),
      this.tile('languages', this.entry(t('Books by language'), t('English, Hindi, Gujarati, Kannada and {count} more', { count: SUGAMYA_LANGUAGES.length - 4 }), () =>
        this.show({ kind: 'languages' }),
      )),
      this.tile('popular', this.entry(t('Popular books'), t('Downloaded {count} times or more in the past year', { count: SUGAMYA_POPULAR_TIMES }), () =>
        this.show({ kind: 'list', title: t('Popular books'), query: sugamyaPopularQuery() }),
      )),
      this.tile('latest', this.entry(t('Latest books'), t('Added in the last 15 days'), () =>
        this.show({ kind: 'list', title: t('Latest books'), query: { kind: 'latest' } }),
      )),
      this.tile('all', this.entry(t('All books'), t("The library's whole catalogue, a page at a time"), () =>
        this.show({ kind: 'list', title: t('All books'), query: { kind: 'all' } }),
      )),
    );
    const account = document.createElement('ul');
    account.className = 'catalog-list';
    makeRovingList(account);
    account.append(
      this.entry(t('My download requests'), this.account ? t('Books you asked for, and downloading them') : t('Sign in first'), () =>
        this.show(this.account ? { kind: 'requests' } : { kind: 'account' }),
      ),
      this.account
        ? this.entry(t('Your account'), t('Signed in as {name}', { name: this.account.name || this.account.user }), () => this.show({ kind: 'account' }))
        : this.entry(t('Sign in'), t('With your Sugamya Pustakalaya user ID or email, to download books'), () => this.show({ kind: 'account' })),
    );
    const section = (title: string, ...parts: HTMLElement[]) => {
      const heading = document.createElement('h3');
      heading.textContent = title;
      const s = document.createElement('section');
      s.append(heading, ...parts);
      return s;
    };
    const yours = section(t('Your account'), account);
    yours.className = 'catalog-account';
    this.el.results.replaceChildren(intro, section(t('Browse'), list), yours);
  }

  /** The formats AbleRead can open; choosing one lists the library's books in it. */
  private renderFormats(): void {
    this.el.heading.textContent = t('Books by format');
    const list = document.createElement('ul');
    list.className = 'catalog-list';
    makeRovingList(list);
    for (const format of SUGAMYA_BROWSE_FORMATS) {
      list.append(
        this.entry(formatLabel(format), formatAbout(format), () =>
          this.show({ kind: 'list', title: t('{format} books', { format: formatLabel(format) }), query: { kind: 'format', name: format.name } }),
        ),
      );
    }
    this.el.results.replaceChildren(paragraph(t("Choose a format to list the library's books in it.")), list);
  }

  /** The languages the library has books in; choosing one lists its books. */
  private renderLanguages(): void {
    this.el.heading.textContent = t('Books by language');
    const list = document.createElement('ul');
    list.className = 'catalog-list';
    makeRovingList(list);
    for (const language of SUGAMYA_LANGUAGES) {
      list.append(
        this.entry(language.name, tp('About {count} book', 'About {count} books', language.books), () =>
          this.show({ kind: 'list', title: t('{language} books', { language: language.name }), query: { kind: 'language', name: language.name } }),
        ),
      );
    }
    this.el.results.replaceChildren(paragraph(t("Choose a language to list the library's books in it.")), list);
  }

  /**
   * Books in the ticked languages and formats. The library can't be asked for both, so AbleRead
   * reads the side with fewer books a few hundred at a time and keeps the ones that match.
   */
  private async renderFiltered(languages: string[], formats: string[], within?: { title: string; query: SugamyaQuery }): Promise<void> {
    // Within another list (a search, a category, popular books…) that list is read and filtered.
    const { queries, keep } = within ? { queries: [within.query], keep: (b: SugamyaBook) => matchesFilters(b, languages, formats) } : sugamyaFilterSources(languages, formats);
    const BATCH = 200;
    const sources = queries.map((query) => ({ query, page: 0, total: Infinity }));
    const seen = new Set<string>();
    const list = document.createElement('ul');
    list.className = 'catalog-list';
    makeRovingList(list);
    const done = () => sources.every((x) => x.page * BATCH >= x.total);
    // The lists in Filters come from every book looked at, not only the ones that matched.
    const filters = within
      ? this.filterForm(languages, formats, 'both', within)
      : this.filterForm(languages, formats, queries[0]?.kind === 'format' ? 'languages' : 'formats');
    const read = () => sources.reduce((n, x) => n + (Number.isFinite(x.total) ? Math.min(x.page * BATCH, x.total) : 0), 0);
    const total = () => sources.reduce((n, x) => n + (Number.isFinite(x.total) ? x.total : 0), 0);
    const progress = () =>
      done()
        ? tp('{count} book found.', '{count} books found.', list.children.length)
        : t('{count} found so far, after looking through {read} of {total} books. Choose More results to look further.', {
            count: list.children.length,
            read: read(),
            total: total(),
          });
    const more = this.button(t('More results'), async () => {
      const before = list.children.length;
      more.disabled = true;
      this.setStatus(t('Loading more…'));
      try {
        await loadMore();
        this.setStatus(progress());
        list.children[before]?.querySelector('button')?.focus();
      } catch (err) {
        this.setError(errorMessage(err));
      }
      more.disabled = false;
    });
    // Up to a page of matches, reading at most 5 batches (1,000 books) each time, one list after another.
    const loadMore = async (): Promise<void> => {
      let added = 0;
      for (let round = 0; round < 5 && added < SUGAMYA_PAGE_SIZE && !done(); round++) {
        const source = sources.find((x) => x.page * BATCH < x.total)!;
        source.page++;
        const result = parseSugamyaBooks(browserPlatform, await this.fetch(sugamyaPath(source.query, source.page, BATCH)));
        source.total = result.items.length ? result.total : 0;
        filters.found(result.items, done());
        for (const book of result.items.filter(keep)) {
          const key = `${book.id}|${book.format}`;
          if (seen.has(key)) continue;
          seen.add(key);
          list.append(this.bookEntry(book));
          added++;
        }
      }
      more.hidden = done();
    };
    await loadMore();
    this.el.heading.textContent = within ? t('{title}: {filters}', { title: within.title, filters: filterTitle(languages, formats) }) : filterTitle(languages, formats);
    if (!list.children.length && done()) {
      const nothing = t('The library has no books that match these filters.');
      this.el.results.replaceChildren(filters.el, paragraph(nothing));
      this.setStatus(nothing);
      return;
    }
    this.el.results.replaceChildren(filters.el, ...(list.children.length ? [list] : [paragraph(progress())]), more);
    this.setStatus(progress());
  }

  /** The books the reader has downloaded from the library, a page at a time. */
  private async renderHistory(): Promise<void> {
    const list = document.createElement('ul');
    list.className = 'catalog-list';
    makeRovingList(list);
    let page = 0;
    let total = 0;
    const more = this.button(t('More results'), async () => {
      const before = list.children.length;
      more.disabled = true;
      this.setStatus(t('Loading more…'));
      try {
        await loadPage();
        this.setStatus(t('{shown} of {total}', { shown: list.children.length, total }));
        list.children[before]?.querySelector('button')?.focus();
      } catch (err) {
        this.setError(errorMessage(err));
      }
      more.disabled = false;
    });
    const loadPage = async (): Promise<void> => {
      page++;
      const result = await this.api.sugamya.history(page);
      total = result.total;
      for (const book of result.items) {
        list.append(this.bookEntry(book));
      }
      more.hidden = !result.items.length || page * SUGAMYA_PAGE_SIZE >= total;
    };
    await loadPage();
    this.el.heading.textContent = t('Download history');
    if (!list.children.length) {
      this.el.results.replaceChildren(paragraph(t('Sugamya Pustakalaya has no downloads in your history.')));
      this.setStatus(t('Nothing found.'));
      return;
    }
    this.el.results.replaceChildren(paragraph(t('Books you have downloaded from Sugamya Pustakalaya, as the library lists them.')), list, more);
    this.setStatus(tp('Download history: {count} book', 'Download history: {count} books', total));
  }

  /** How the library tells the reader a book is ready: SMS, email or both. */
  private contactChoice(): HTMLFieldSetElement {
    const fieldset = document.createElement('fieldset');
    fieldset.className = 'sugamya-contact';
    const legend = document.createElement('legend');
    legend.textContent = t('How Sugamya Pustakalaya tells you a book is ready');
    fieldset.append(legend);
    const options: { value: 'email' | 'sms' | 'both'; label: string }[] = [
      { value: 'email', label: t('Email') },
      { value: 'sms', label: t('SMS') },
      { value: 'both', label: t('Email and SMS') },
    ];
    const radios = options.map(({ value, label }) => {
      const id = `ui-sugamya-contact-${value}`;
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = 'sugamya-contact';
      input.id = id;
      input.value = value;
      input.disabled = true;
      const l = document.createElement('label');
      l.htmlFor = id;
      l.textContent = label;
      fieldset.append(input, l);
      return input;
    });
    const save = this.button(t('Save'), async () => {
      const chosen = radios.find((r) => r.checked)?.value as 'email' | 'sms' | 'both' | undefined;
      if (!chosen) return;
      save.disabled = true;
      this.setStatus(t('Saving…'));
      try {
        this.setStatus(sentence(await this.api.sugamya.setContact(chosen)));
      } catch (err) {
        this.setError(errorMessage(err));
      }
      save.disabled = false;
    });
    save.disabled = true;
    fieldset.append(save);
    const note = paragraph(t('Loading your setting…'));
    fieldset.append(note);
    void this.api.sugamya
      .contact()
      .then((value) => {
        for (const r of radios) {
          r.disabled = false;
          r.checked = r.value === value;
        }
        save.disabled = false;
        note.textContent = value ? '' : t("Sugamya Pustakalaya didn't say which one is set now.");
        note.hidden = !!value;
      })
      .catch((err) => {
        note.textContent = errorMessage(err);
        note.className = 'ui-catalog-status error';
      });
    return fieldset;
  }

  /** A page of books, or of category or grade names; "More results" adds the next page. */
  private async renderList(title: string, query: SugamyaQuery): Promise<void> {
    const names = query.kind === 'categories' || query.kind === 'grades';
    const list = document.createElement('ul');
    list.className = 'catalog-list';
    makeRovingList(list);
    const more = document.createElement('button');
    more.type = 'button';
    more.textContent = t('More results');
    let page = 0;
    let total = 0;
    // On a format's page, Filters lists the languages of the books loaded so far, and the other way round.
    const filters =
      query.kind === 'format' ? this.filterForm([], [query.name], 'languages')
      : query.kind === 'language' ? this.filterForm([query.name], [], 'formats')
      : names || query.kind === 'isbn' ? undefined
      : this.filterForm([], [], 'both', { title, query });

    const loadPage = async (): Promise<void> => {
      page++;
      const body = await this.fetch(sugamyaPath(query, page));
      if (names) {
        const result = parseSugamyaNames(browserPlatform, body);
        total = result.total;
        for (const name of result.items) {
          const next: SugamyaQuery = query.kind === 'categories' ? { kind: 'category', name } : { kind: 'grade', name };
          list.append(this.entry(name, '', () => this.show({ kind: 'list', title: name, query: next })));
        }
      } else {
        const result = query.kind === 'isbn' ? await this.isbnBooks(query.isbn, body) : parseSugamyaBooks(browserPlatform, body);
        total = result.total;
        const missing: { id: string; li: HTMLLIElement }[] = [];
        for (const book of result.items) {
          const li = this.bookEntry(book);
          list.append(li);
          if (!book.format) missing.push({ id: book.id, li });
        }
        void this.fillFormats(missing);
        filters?.found(result.items, page * SUGAMYA_PAGE_SIZE >= result.total);
      }
      more.hidden = page * SUGAMYA_PAGE_SIZE >= total;
    };

    await loadPage();
    this.el.heading.textContent = title;
    if (!list.children.length) {
      this.el.results.replaceChildren(paragraph(query.kind === 'latest' ? t('No books were added in the last 15 days.') : t('Nothing found.')));
      this.setStatus(t('Nothing found.'));
      return;
    }
    more.addEventListener('click', async () => {
      const before = list.children.length;
      more.disabled = true;
      this.setStatus(t('Loading more…'));
      try {
        await loadPage();
        this.setStatus(t('{shown} of {total}', { shown: list.children.length, total }));
        list.children[before]?.querySelector('button')?.focus();
      } catch (err) {
        this.setError(errorMessage(err));
      }
      more.disabled = false;
    });
    // A format's books can be searched by title or author within that format.
    const format = query.kind === 'format' ? SUGAMYA_BROWSE_FORMATS.find((f) => f.name === query.name) : undefined;
    this.el.results.replaceChildren(...(filters ? [filters.el] : []), ...(format ? [this.formatSearchForm(format)] : []), list, more);
    this.setStatus(names ? tp('{title}: {count} item', '{title}: {count} items', total, { title }) : tp('{title}: {count} book', '{title}: {count} books', total, { title }));
  }

  /**
   * An ISBN search's books. The library's answer has titles but no book IDs, so each title is
   * looked up and the books with the same ISBN are kept (each of its formats is one entry).
   */
  private async isbnBooks(isbn: string, body: string): Promise<{ items: SugamyaBook[]; total: number }> {
    const items: SugamyaBook[] = [];
    for (const title of parseSugamyaIsbnTitles(browserPlatform, body)) {
      const found = parseSugamyaBooks(browserPlatform, await this.fetch(sugamyaPath({ kind: 'title', terms: title }, 1, 50))).items;
      for (const book of found) if (sugamyaSameIsbn(book.isbn, isbn) && !items.some((b) => b.id === book.id && b.format === book.format)) items.push(book);
    }
    return { items, total: items.length };
  }

  /**
   * Filters: Languages and Formats, each a group of check boxes. Each group is one Tab stop (the
   * arrow keys move between its boxes, Space ticks one), and Show books applies them, so ticking
   * a box doesn't reload the list.
   *
   * Nothing is stored: on a page of one format's books the Languages list is made from the books
   * the library has sent so far, and on a language's page the Formats list is, each with how many
   * of those books it has. `found` adds books as more results load. `live` says which list is made
   * from the books; the other lists every language or format the library has.
   */
  private filterForm(
    languages: string[],
    formats: string[],
    live: 'languages' | 'formats' | 'both' | 'none',
    within?: { title: string; query: SugamyaQuery },
  ): { el: HTMLElement; found: (books: readonly SugamyaBook[], done: boolean) => void } {
    const form = document.createElement('form');
    form.className = 'catalog-filters';
    const fill = (fieldset: HTMLFieldSetElement, legend: string, name: string, list: { value: string; label: string }[], ticked: string[], note = '') => {
      let options = list;
      // Keep what the reader has ticked when the list is made again.
      const now = [...fieldset.querySelectorAll<HTMLInputElement>('input:checked')].map((b) => b.value);
      const keep = fieldset.querySelector('input') ? now : ticked;
      // A ticked box is always listed, so it can be unticked.
      for (const value of keep) if (!options.some((o) => o.value === value)) {
        const f = SUGAMYA_BROWSE_FORMATS.find((x) => x.name === value);
        options = [...options, { value, label: f ? formatLabel(f) : value }];
      }
      const l = document.createElement('legend');
      l.textContent = legend;
      fieldset.replaceChildren(l);
      for (const o of options) {
        const id = `ui-filter-${name}-${this.shown}-${o.value.replace(/\W+/g, '-')}`;
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.id = id;
        box.value = o.value;
        box.checked = keep.includes(o.value);
        const label = document.createElement('label');
        label.htmlFor = id;
        label.textContent = o.label;
        const row = document.createElement('div');
        row.className = 'catalog-filter';
        row.append(box, label);
        fieldset.append(row);
      }
      if (!options.length) fieldset.append(paragraph(t('None found yet. Choose More results to look further.')));
      // Books the library gives no language or format for, so the counts add up to the total.
      if (note) fieldset.append(paragraph(note));
      makeRovingList(fieldset, 'input[type=checkbox]');
    };
    const languageGroup = document.createElement('fieldset');
    const formatGroup = document.createElement('fieldset');
    const allLanguages = () => SUGAMYA_LANGUAGES.map((x) => ({ value: x.name, label: x.name }));
    const allFormats = () => SUGAMYA_BROWSE_FORMATS.map((f) => ({ value: f.name, label: formatLabel(f) }));
    const liveLanguages = live === 'languages' || live === 'both';
    const liveFormats = live === 'formats' || live === 'both';
    fill(languageGroup, t('Languages'), 'language', liveLanguages ? [] : allLanguages(), languages);
    fill(formatGroup, t('Formats'), 'format', liveFormats ? [] : allFormats(), formats);

    // The books looked at so far, counted by language and by format.
    const byLanguage = new Map<string, { label: string; books: number }>();
    const byFormat = new Map<string, { label: string; books: number }>();
    const seen = new Set<string>();
    let noLanguage = 0;
    let noFormat = 0;
    const add = (counts: Map<string, { label: string; books: number }>, value: string, label: string) => {
      const c = counts.get(value) ?? { label, books: 0 };
      c.books++;
      counts.set(value, c);
    };
    const options = (counts: Map<string, { label: string; books: number }>) =>
      [...counts]
        .sort((a, b) => b[1].books - a[1].books || a[1].label.localeCompare(b[1].label))
        .map(([value, c]) => ({ value, label: tp('{name}, {count} book', '{name}, {count} books', c.books, { name: c.label }) }));
    const found = (books: readonly SugamyaBook[], done: boolean) => {
      if (live === 'none') return;
      for (const book of books) {
        const key = `${book.id}|${book.format}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (book.language && book.language !== SUGAMYA_NOT_AVAILABLE) add(byLanguage, book.language, book.language);
        else noLanguage++;
        if (!book.format || book.format === SUGAMYA_NOT_AVAILABLE) noFormat++;
        else {
          const f = SUGAMYA_BROWSE_FORMATS.find((x) => isInSugamyaFormat(book, x.name));
          const other = sugamyaFormatLabel(book.format);
          add(byFormat, f ? f.name : book.format, f ? formatLabel(f) : other.charAt(0).toUpperCase() + other.slice(1));
        }
      }
      const where = done
        ? tp('in the {count} book in the list', 'in all {count} books in the list', seen.size)
        : tp('in the {count} book loaded so far', 'in the {count} books loaded so far', seen.size);
      const noLanguageNote = noLanguage ? tp("{count} book doesn't say its language.", "{count} books don't say their language.", noLanguage) : '';
      const noFormatNote = noFormat ? tp("{count} book doesn't say its format.", "{count} books don't say their format.", noFormat) : '';
      if (liveLanguages) fill(languageGroup, t('Languages {where}', { where }), 'language', options(byLanguage), languages, noLanguageNote);
      if (liveFormats) fill(formatGroup, t('Formats {where}', { where }), 'format', options(byFormat), formats, noFormatNote);
    };

    const go = document.createElement('button');
    go.type = 'submit';
    go.textContent = t('Show books');
    form.append(languageGroup, formatGroup, go);
    // Behind a Filters button, so the books come first. The button says what is ticked now.
    const formatNames = formats.map((name) => {
      const f = SUGAMYA_BROWSE_FORMATS.find((x) => x.name === name);
      return f ? formatLabel(f) : name;
    });
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'catalog-filters-toggle';
    toggle.textContent = languages.length + formats.length ? t('Filters: {filters}', { filters: [...languages, ...formatNames].join(', ') }) : t('Filters');
    form.id = `ui-filters-${this.shown}`;
    toggle.setAttribute('aria-controls', form.id);
    toggle.setAttribute('aria-expanded', 'false');
    form.hidden = true;
    toggle.addEventListener('click', () => {
      form.hidden = !form.hidden;
      toggle.setAttribute('aria-expanded', String(!form.hidden));
      if (!form.hidden) form.querySelector<HTMLInputElement>('input[tabindex="0"]')?.focus();
    });
    const wrap = document.createElement('div');
    wrap.append(toggle, form);
    // Each filter that is on, to take off with one press. (One alone, outside another list, is the
    // whole list: there is nothing to take off.)
    const on = [...languages.map((value) => ({ value, name: value })), ...formats.map((value, i) => ({ value, name: formatNames[i]! }))];
    if (on.length && (within || on.length > 1)) {
      const chips = document.createElement('div');
      chips.className = 'chips result-filters';
      chips.setAttribute('role', 'group');
      chips.setAttribute('aria-label', t('Filters'));
      for (const { value, name } of on) {
        const chip = this.button(name, () => apply(languages.filter((x) => x !== value), formats.filter((x) => x !== value)));
        chip.className = 'chip removable';
        chip.setAttribute('aria-label', t('Filter on: {name}. Remove', { name }));
        chips.append(chip);
      }
      if (within) {
        const clear = this.button(t('Clear filters'), () => apply([], []));
        chips.append(clear);
      }
      toggle.after(chips);
    }
    const ticked = (fieldset: HTMLFieldSetElement) => [...fieldset.querySelectorAll<HTMLInputElement>('input:checked')].map((b) => b.value);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      apply(ticked(languageGroup), ticked(formatGroup));
    });
    const apply = (l: string[], f: string[]): void => {
      if (within) {
        // Within a list: nothing ticked shows the whole list again.
        if (!l.length && !f.length) void this.show({ kind: 'list', title: within.title, query: within.query });
        else void this.show({ kind: 'filtered', languages: l, formats: f, within });
        return;
      }
      if (!l.length && !f.length) {
        this.setError(t('Tick at least one language or format.'));
        return;
      }
      // One language or one format alone is the library's own list, with its count.
      if (l.length === 1 && !f.length) void this.show({ kind: 'list', title: t('{language} books', { language: l[0]! }), query: { kind: 'language', name: l[0]! } });
      else if (f.length === 1 && !l.length) {
        const format = SUGAMYA_BROWSE_FORMATS.find((x) => x.name === f[0]);
        const title = format ? formatLabel(format) : sugamyaFormatLabel(f[0]!);
        void this.show({ kind: 'list', title: t('{format} books', { format: title }), query: { kind: 'format', name: f[0]! } });
      } else void this.show({ kind: 'filtered', languages: l, formats: f });
    };
    return { el: wrap, found };
  }

  /** "Search DAISY audio books by title or author": a search within one format. */
  private formatSearchForm(format: BrowseFormat, terms = ''): HTMLFormElement {
    const form = document.createElement('form');
    form.className = 'catalog-format-search';
    form.setAttribute('role', 'search');
    const id = `ui-format-search-${this.shown}`;
    const label = document.createElement('label');
    label.htmlFor = id;
    label.textContent = t('Search {format} books by title or author', { format: formatLabel(format) });
    const input = document.createElement('input');
    input.id = id;
    input.type = 'search';
    input.value = terms;
    input.autocomplete = 'off';
    const go = document.createElement('button');
    go.type = 'submit';
    go.textContent = t('Search');
    needsWords(input, go);
    form.append(label, input, go);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const typed = input.value.trim();
      if (typed) void this.show({ kind: 'formatSearch', format, terms: typed });
    });
    return form;
  }

  /**
   * Books in one format whose title or author matches: the title and author searches, keeping
   * the books in that format (see sugamyaFormatSearchQueries), a page at a time.
   */
  private async renderFormatSearch(format: BrowseFormat, terms: string): Promise<void> {
    const sources = sugamyaFormatSearchQueries(terms).map((query) => ({ query, page: 0, done: false }));
    const seen = new Set<string>();
    const list = document.createElement('ul');
    list.className = 'catalog-list';
    makeRovingList(list);
    const more = this.button(t('More results'), async () => {
      const before = list.children.length;
      more.disabled = true;
      this.setStatus(t('Loading more…'));
      try {
        const added = await loadMore();
        this.setStatus(added ? tp('{count} book', '{count} books', list.children.length) : t('No more books found.'));
        list.children[before]?.querySelector('button')?.focus();
      } catch (err) {
        this.setError(errorMessage(err));
      }
      more.disabled = false;
    });
    // Up to a page of matches, reading at most a few pages of each search, so a rare format
    // doesn't mean many calls before anything shows.
    const loadMore = async (): Promise<number> => {
      let added = 0;
      for (let round = 0; round < 5 && added < SUGAMYA_PAGE_SIZE && sources.some((s) => !s.done); round++) {
        for (const s of sources.filter((x) => !x.done)) {
          s.page++;
          const result = parseSugamyaBooks(browserPlatform, await this.fetch(sugamyaPath(s.query, s.page)));
          if (!result.items.length || s.page * SUGAMYA_PAGE_SIZE >= result.total) s.done = true;
          for (const book of result.items.filter((b: SugamyaBook) => isInSugamyaFormat(b, format.name))) {
            const key = `${book.id}|${book.format}`;
            if (seen.has(key)) continue;
            seen.add(key);
            list.append(this.bookEntry(book));
            added++;
          }
        }
      }
      more.hidden = sources.every((s) => s.done);
      return added;
    };
    await loadMore();
    const label = formatLabel(format);
    this.el.heading.textContent = t('{format} books: {terms}', { format: label, terms });
    const form = this.formatSearchForm(format, terms);
    if (!list.children.length) {
      const nothing = more.hidden
        ? t('No {format} books found for {terms}. The search looks in titles and authors.', { format: label, terms })
        : t('No {format} books found for {terms} yet. Choose More results to look further.', { format: label, terms });
      this.el.results.replaceChildren(form, paragraph(nothing), more);
      this.setStatus(nothing);
      return;
    }
    this.el.results.replaceChildren(form, list, more);
    const count = list.children.length;
    this.setStatus(
      more.hidden
        ? tp('{count} {format} book for {terms}.', '{count} {format} books for {terms}.', count, { format: label, terms })
        : tp('{count} {format} book for {terms}, more may follow.', '{count} {format} books for {terms}, more may follow.', count, { format: label, terms }),
    );
  }

  private async renderBook(id: string): Promise<void> {
    const [book] = parseSugamyaBooks(browserPlatform, await this.fetch(sugamyaPath({ kind: 'book', id }))).items;
    if (!book) throw new Error(t('This book could not be found in Sugamya Pustakalaya.'));
    this.el.heading.textContent = book.title;
    const details = document.createElement('div');
    details.className = 'catalog-book';
    if (book.author) details.append(paragraph(book.author === SUGAMYA_NOT_AVAILABLE ? t('Author: Not available') : t('By {authors}', { authors: book.author })));
    if (book.publisher) details.append(paragraph(t('Publisher: {publisher}', { publisher: book.publisher })));
    if (book.language) details.append(paragraph(t('Language: {language}', { language: book.language })));
    if (book.format === SUGAMYA_NOT_AVAILABLE) {
      details.append(paragraph(t('Format: Not available')));
    } else if (book.format) {
      const label = sugamyaFormatLabel(book.format);
      details.append(
        paragraph(
          sugamyaFormatReadable(book.format)
            ? t('Format: {format}. AbleRead can open this format.', { format: label })
            : t("Format: {format}. AbleRead can't open this format.", { format: label }),
        ),
      );
    }
    if (book.size) details.append(paragraph(t('Size: {size}', { size: book.size })));
    if (book.isbn) details.append(paragraph(t('ISBN: {isbn}', { isbn: book.isbn })));
    if (book.synopsis) details.append(paragraph(book.synopsis));
    this.el.results.replaceChildren(details, ...this.requestPart(book.id, book.title, book.format));
    this.setStatus(t('Book details: {title}', { title: book.title }));
  }

  /** "Ask for this book", or what stands in its way. */
  private requestPart(id: string, title: string, format: string): HTMLElement[] {
    if (!format || format === SUGAMYA_NOT_AVAILABLE || !sugamyaFormatReadable(format) || !sugamyaFormatId(format)) {
      return [paragraph(t("AbleRead can't download this copy. Search for the same title in a DAISY or EPUB format."))];
    }
    if (!this.account) {
      return [
        paragraph(t('To download this book, sign in with your Sugamya Pustakalaya account.')),
        this.button(t('Sign in to ask for this book'), () => this.show({ kind: 'account' })),
      ];
    }
    const ask = this.button(t('Ask for this book'), async () => {
      ask.disabled = true;
      this.setStatus(t('Asking Sugamya Pustakalaya…'));
      try {
        const reply = await this.api.sugamya.request(id, format, title);
        const accepted = isSugamyaRequestAccepted(reply);
        // The library makes some formats in seconds: wait for the link and download, as if it were direct.
        const instant = accepted && isSugamyaInstantFormat(format);
        if (instant) {
          this.setStatus(t('Sugamya Pustakalaya is making {title}. This usually takes a few seconds…', { title }));
          if (await this.downloadWhenReady(title, format)) return;
        }
        const note = paragraph(
          instant
            ? t(
                "{reply} Sugamya Pustakalaya hasn't finished making it yet. When it's ready, it shows in " +
                  'My download requests; download it from there.',
                { reply: sentence(reply) },
              )
            : accepted
              ? t(
                  "{reply} Sugamya Pustakalaya prepares the book, which can take a few hours. When it's ready, " +
                    'it shows in My download requests (and the library sends you an email or SMS); download it from there.',
                  { reply: sentence(reply) },
                )
              : t(
                  "Sugamya Pustakalaya says: {reply} AbleRead can't get this copy from Sugamya Pustakalaya yet. " +
                    'You can download it on the Sugamya Pustakalaya website, then open it in AbleRead.',
                  { reply: sentence(reply) },
                ),
        );
        note.tabIndex = -1;
        if (accepted) ask.replaceWith(note, this.button(t('My download requests'), () => this.show({ kind: 'requests' })));
        else ask.replaceWith(note, this.button(t('Open the Sugamya Pustakalaya website'), () => this.api.sugamya.openWebsite(SUGAMYA_SITE)));
        this.setStatus(reply);
        note.focus();
      } catch (err) {
        this.setError(t('{title}: {reason}', { title, reason: errorMessage(err) }));
        ask.disabled = false;
      }
    });
    ask.className = 'catalog-download';
    return [ask];
  }

  /** Sign in, or (when signed in) who is signed in, with Sign out. */
  private renderAccount(): void {
    this.el.heading.textContent = this.account ? t('Your Sugamya Pustakalaya account') : t('Sign in to Sugamya Pustakalaya');
    if (this.account) {
      this.el.results.replaceChildren(
        paragraph(t('Signed in as {name} ({user}).', { name: this.account.name || this.account.user, user: this.account.user })),
        paragraph(t('AbleRead keeps your password encrypted on this computer, for this Windows user only.')),
        this.button(t('My download requests'), () => this.show({ kind: 'requests' })),
        this.button(t('Download history'), () => this.show({ kind: 'history' })),
        this.contactChoice(),
        this.button(t('Sign out'), async () => {
          await this.api.sugamya.signOut();
          this.account = null;
          await this.show({ kind: 'start' });
          this.setStatus(t('Signed out of Sugamya Pustakalaya.'));
        }),
      );
      return;
    }
    const form = document.createElement('form');
    form.className = 'sugamya-sign-in';
    const field = (label: string, type: string, autocomplete: AutoFill): HTMLInputElement => {
      const id = `ui-sugamya-${type}`;
      const l = document.createElement('label');
      l.htmlFor = id;
      l.textContent = label;
      const input = document.createElement('input');
      input.id = id;
      input.type = type;
      input.autocomplete = autocomplete;
      input.required = true;
      form.append(l, input);
      return input;
    };
    const user = field(t('User ID or email'), 'text', 'username');
    const password = field(t('Password'), 'password', 'current-password');
    const show = document.createElement('label');
    show.className = 'ui-check';
    const showBox = document.createElement('input');
    showBox.type = 'checkbox';
    showBox.addEventListener('change', () => (password.type = showBox.checked ? 'text' : 'password'));
    show.append(showBox, ` ${t('Show password')}`);
    form.append(show);
    const submit = document.createElement('button');
    submit.type = 'submit';
    submit.className = 'primary';
    submit.textContent = t('Sign in');
    form.append(submit);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      submit.disabled = true;
      this.setStatus(t('Signing in…'));
      try {
        this.account = await this.api.sugamya.signIn(user.value, password.value);
        password.value = '';
        // Back to where the reader was (a book's details, usually), now with Ask for this book.
        const previous = this.history.pop();
        await this.show(previous ?? { kind: 'start' }, false);
        this.setStatus(t('Signed in as {name}.', { name: this.account.name || this.account.user }));
      } catch (err) {
        this.setError(errorMessage(err));
        submit.disabled = false;
        password.select();
        password.focus();
      }
    });
    this.el.results.replaceChildren(
      paragraph(t('Sign in with the user ID or email and password of your Sugamya Pustakalaya membership.')),
      form,
      this.button(t('Forgot your password? (opens the Sugamya Pustakalaya website)'), () => this.api.sugamya.openWebsite(SUGAMYA_FORGOT_PASSWORD)),
      this.button(t('Not a member yet? Join on the Sugamya Pustakalaya website'), () => this.api.sugamya.openWebsite(SUGAMYA_JOIN)),
    );
  }

  /** The books the reader asked for; ready ones download into My books. */
  private async renderRequests(): Promise<void> {
    const requests = await this.api.sugamya.requests();
    this.el.heading.textContent = t('My download requests');
    const refresh = this.button(t('Refresh'), () => this.show({ kind: 'requests' }, false));
    if (!requests.length) {
      this.el.results.replaceChildren(paragraph(t('You have no download requests. Find a book and choose Ask for this book.')), refresh);
      this.setStatus(t('No download requests.'));
      return;
    }
    const list = document.createElement('ul');
    list.className = 'catalog-list';
    makeRovingList(list);
    for (const r of requests) {
      const format = r.format && r.format !== SUGAMYA_NOT_AVAILABLE ? sugamyaFormatLabel(r.format) : '';
      const detail = [format, requestDetail(r)].filter(Boolean).join('. ');
      const li = this.entry(r.title, detail, () => this.chooseRequest(r));
      makeCard(li, r.title);
      li.querySelector('.catalog-entry-detail')!.classList.toggle('ready', r.ready);
      list.append(li);
    }
    const ready = requests.filter((r) => r.ready).length;
    this.el.results.replaceChildren(
      paragraph(t('Choose a book that is ready to download it into My books and open it. Download links last 7 days.')),
      list,
      refresh,
    );
    this.setStatus(tp('{count} request, {ready} ready to download.', '{count} requests, {ready} ready to download.', requests.length, { ready }));
  }

  /** What choosing a download request does, by what Reader knows of it (sugamyaRequestsWithState). */
  private async chooseRequest(r: SugamyaRequest): Promise<void> {
    switch (r.state) {
      case 'ready':
        return this.download(r.url, r);
      case 'renew':
        return this.renew(r);
      case 'preparing':
        return this.checkAgain(r);
      case 'expired':
        return this.askAgain(r);
      default:
        if (r.ready) return this.download(r.url, r);
        return this.setStatus(
          t(
            '{title}: no download link yet. If you asked for it more than {days} days ago, the link has expired: ' +
              'find the book and choose Ask for this book again.',
            { title: r.title, days: SUGAMYA_LINK_DAYS },
          ),
        );
    }
  }

  /**
   * A request still being prepared: asks the library for its status now (DFI: Reader should check
   * whenever the reader chooses a request), and downloads the book if it has become ready.
   */
  private async checkAgain(r: SugamyaRequest): Promise<void> {
    if (this.downloading) return this.setStatus(t('Still downloading {title}.', { title: this.downloading }));
    this.setStatus(t('{title}: checking with Sugamya Pustakalaya…', { title: r.title }));
    const same = (x: SugamyaRequest) => norm(x.title) === norm(r.title) && norm(x.format) === norm(r.format);
    let now: SugamyaRequest | undefined;
    try {
      const fresh = (await this.api.sugamya.requests()).filter(same);
      now = fresh.find((x) => x.ready) ?? fresh[0];
    } catch (err) {
      return this.setError(err instanceof Error ? err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(err));
    }
    if (now?.ready) return this.download(now.url, now);
    const status = now?.status.trim();
    this.setStatus(
      status
        ? t('{title}: still being prepared ({status}). Books with audio can take a few hours; choose it again later to check.', { title: r.title, status })
        : t('{title}: still being prepared. Books with audio can take a few hours; choose it again later to check.', { title: r.title }),
    );
  }

  /** The book's ID: remembered when AbleRead asked for it, or found by its exact title. */
  private async bookIdFor(r: SugamyaRequest): Promise<string | undefined> {
    if (r.bookId) return r.bookId;
    const found = parseSugamyaBooks(browserPlatform, await this.fetch(sugamyaPath({ kind: 'search', terms: r.title }))).items;
    return sugamyaBookByTitle(found, r.title)?.id;
  }

  /** A format the library makes at once whose link expired: ask again, wait for the link, download. */
  private async renew(r: SugamyaRequest): Promise<void> {
    if (this.downloading) return this.setStatus(t('Still downloading {title}.', { title: this.downloading }));
    this.downloading = r.title;
    this.setStatus(t('{title}: the download link expired. Asking Sugamya Pustakalaya for a new one…', { title: r.title }));
    try {
      const id = await this.bookIdFor(r);
      if (!id) {
        this.downloading = '';
        return this.setStatus(
          t("{title}: the download link expired, and AbleRead couldn't find the book to ask again. Search for it and choose Ask for this book.", {
            title: r.title,
          }),
        );
      }
      const reply = await this.api.sugamya.request(id, r.format, r.title);
      if (!isSugamyaRequestAccepted(reply)) {
        this.downloading = '';
        return this.setStatus(t('{title}: Sugamya Pustakalaya says: {reply}', { title: r.title, reply }));
      }
      this.downloading = '';
      if (await this.downloadWhenReady(r.title, r.format)) return;
      this.setStatus(t("{title}: AbleRead asked for a new link, but it isn't ready yet. Choose Refresh in a minute.", { title: r.title }));
    } catch (err) {
      this.downloading = '';
      this.setError(t('{title}: {reason}', { title: r.title, reason: errorMessage(err) }));
    }
  }

  /**
   * After asking for a format the library makes at once: waits for its link (seen within
   * seconds; up to 30 s), then downloads and opens it. False when the link didn't come.
   */
  private async downloadWhenReady(title: string, format: string): Promise<boolean> {
    this.downloading = title;
    try {
      for (let i = 0; i < 10; i++) {
        await new Promise((done) => setTimeout(done, 3000));
        const fresh = (await this.api.sugamya.requests()).find((x) => x.ready && sameRequest(x, { title, format }));
        if (fresh) {
          this.downloading = '';
          await this.download(fresh.url, { title, format });
          return true;
        }
      }
      return false;
    } finally {
      if (this.downloading === title) this.downloading = '';
    }
  }

  /** A format the library prepares over hours whose link expired: ask again. */
  private async askAgain(r: SugamyaRequest): Promise<void> {
    this.setStatus(t('{title}: the download link expired. Asking Sugamya Pustakalaya again…', { title: r.title }));
    try {
      const id = await this.bookIdFor(r);
      if (!id) return this.setStatus(t('{title}: the download link expired. Search for the book and choose Ask for this book again.', { title: r.title }));
      const reply = await this.api.sugamya.request(id, r.format, r.title);
      this.setStatus(
        isSugamyaRequestAccepted(reply)
          ? t(
              '{title}: the download link expired, so AbleRead asked for the book again. Sugamya Pustakalaya prepares it, which can take a few hours; choose Refresh later.',
              { title: r.title },
            )
          : t('{title}: Sugamya Pustakalaya says: {reply}', { title: r.title, reply }),
      );
    } catch (err) {
      this.setError(t('{title}: {reason}', { title: r.title, reason: errorMessage(err) }));
    }
  }

  private async download(url: string, { title, format }: { title: string; format: string }): Promise<void> {
    if (this.downloading) return this.setStatus(t('Still downloading {title}.', { title: this.downloading }));
    this.downloading = title;
    const asked = { title, key: format };
    try {
      const mine = await this.api.askAboutCopy('sugamya', asked);
      if (mine !== 'download') {
        this.downloading = '';
        if (mine === 'cancel') return this.setStatus(this.progress.cancelledText(title));
        this.el.dialog.close();
        return await this.onBook(mine);
      }
    } catch (err) {
      this.downloading = '';
      return this.setError(errorMessage(err));
    }
    this.progress.start(title, (message) => this.setStatus(message));
    try {
      const info = await this.api.sugamya.download(url, asked);
      this.progress.finish();
      this.downloading = '';
      if (!info) return this.setStatus(this.progress.cancelledText(title));
      this.el.dialog.close();
      const got = info.metadata.title;
      await this.onBook(info, got && sugamyaTitlesDiffer(title, got)
          ? t('Sugamya Pustakalaya sent "{got}", not "{asked}", which you asked for. You may want to tell the library.', { got, asked: title })
          : undefined);
    } catch (err) {
      this.progress.finish();
      this.downloading = '';
      this.setError(t('Download failed. {reason}', { reason: errorMessage(err) }));
    }
  }

  private button(label: string, onClick: () => void | Promise<void>): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', () => void onClick());
    return button;
  }

  /**
   * Search results leave out each book's format and language, and each format of a book is a
   * separate entry, so the same title can appear more than once. Look each one up (a few at
   * a time) and add its format and language, so the copies can be told apart.
   */
  private async fillFormats(entries: { id: string; li: HTMLLIElement }[]): Promise<void> {
    const queue = [...entries];
    const page = this.shown;
    const worker = async (): Promise<void> => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        if (this.shown !== page) return;
        try {
          const [book] = parseSugamyaBooks(browserPlatform, await this.fetch(sugamyaPath({ kind: 'book', id: next.id }))).items;
          const text = next.li.querySelector<HTMLElement>('.library-text');
          if (book && text) this.describeBook(text, book);
        } catch {
          // The entry keeps what the search gave; the book's page still has every detail.
        }
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
  }

  /** A book in the library's lists: a card, and one button, that opens its details. */
  private bookEntry(book: SugamyaBook): HTMLLIElement {
    const li = this.entry(book.title, '', () => (book.id ? this.show({ kind: 'book', id: book.id }) : undefined));
    this.describeBook(makeCard(li, book.title), book);
    return li;
  }

  /**
   * What is known of a book under its title. Screen readers get one sentence, as always; on
   * screen it is the author, and the language, format and size as badges.
   */
  private describeBook(text: HTMLElement, book: SugamyaBook): void {
    const mine = this.mine.has(norm(book.title)) ? t('In My books') : '';
    const known = (value: string) => (value && value !== SUGAMYA_NOT_AVAILABLE ? value : '');
    const spoken = text.querySelector('.catalog-entry-detail')!;
    spoken.classList.add('visually-hidden');
    spoken.textContent = [bookSummary(book), known(book.size), mine].filter(Boolean).join('. ');
    text.querySelector('.result-shown')?.remove();
    const shown = document.createElement('span');
    shown.className = 'result-shown';
    shown.setAttribute('aria-hidden', 'true');
    const part = (className: string, words: string) => {
      const span = document.createElement('span');
      span.className = className;
      span.textContent = words;
      shown.append(span);
    };
    if (book.author) part('result-author', known(book.author) || t('Author not available'));
    for (const badge of [known(book.format) && sugamyaFormatLabel(book.format), known(book.language), known(book.size)]) if (badge) part('badge', badge);
    if (mine) part('result-mine', mine);
    text.append(shown);
  }

  private entry(title: string, detail: string, onChoose: () => Promise<void> | void): HTMLLIElement {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'catalog-entry';
    const name = document.createElement('span');
    name.className = 'catalog-entry-title';
    name.textContent = title;
    name.dir = 'auto';
    button.append(name);
    const d = document.createElement('span');
    d.className = 'catalog-entry-detail';
    d.textContent = detail;
    button.append(d);
    button.addEventListener('click', () => void onChoose());
    li.append(button);
    return li;
  }
}

/** Puts a cover beside an entry's words; returns the part that holds the words. */
function makeCard(li: HTMLLIElement, title: string): HTMLElement {
  const button = li.querySelector('button')!;
  const text = document.createElement('span');
  text.className = 'library-text';
  text.append(...button.childNodes);
  button.classList.add('result-card');
  button.append(bookCover({ title }), text);
  return text;
}

/** "Hindi and Marathi books in DAISY audio and EPUB text", for the filtered list's heading. */
/** Whether a book is in one of the languages and one of the formats (an empty list allows any). */
function matchesFilters(book: SugamyaBook, languages: readonly string[], formats: readonly string[]): boolean {
  const norm = (x: string) => x.replace(/\s+/g, ' ').trim().toLowerCase();
  return (!languages.length || languages.some((l) => norm(l) === norm(book.language))) && (!formats.length || formats.some((f) => isInSugamyaFormat(book, f)));
}

function filterTitle(languages: string[], formats: string[]): string {
  const list = (items: string[]) => (items.length < 2 ? (items[0] ?? '') : t('{first} and {last}', { first: items.slice(0, -1).join(', '), last: items[items.length - 1]! }));
  const formatNames = formats.map((name) => {
    const f = SUGAMYA_BROWSE_FORMATS.find((x) => x.name === name);
    return f ? formatLabel(f) : name;
  });
  if (!formats.length) return t('{languages} books', { languages: list(languages) });
  if (!languages.length) return t('{formats} books', { formats: list(formatNames) });
  return t('{languages} books in {formats}', { languages: list(languages), formats: list(formatNames) });
}

function errorMessage(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  return message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
}

function paragraph(text: string): HTMLParagraphElement {
  const p = document.createElement('p');
  p.textContent = text;
  return p;
}

/** How a download request reads in the list. */
function requestDetail(r: SugamyaRequest): string {
  switch (r.state) {
    case 'ready':
      return t('Ready to download');
    case 'renew':
      return t('Download link expired. Choose it to download again');
    case 'preparing':
      return r.status && !/^available/i.test(r.status) ? t('Being prepared ({status})', { status: r.status }) : t('Being prepared');
    case 'expired':
      return t('Download link expired (links last {days} days). Choose it to ask again', { days: SUGAMYA_LINK_DAYS });
    default:
      return r.ready ? t('Ready to download') : r.status || t('No download link yet');
  }
}

const norm = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase();
/** The library's replies sometimes lack a full stop ("…available for download"). */
const sentence = (text: string) => (/[.!?]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`);
const sameRequest = (a: { title: string; format: string }, b: { title: string; format: string }) => norm(a.title) === norm(b.title) && norm(a.format) === norm(b.format);

/** A browse format's name in the app's language (the engine's labels are English). */
function formatLabel(format: BrowseFormat): string {
  switch (format.name) {
    case 'DAISY Audio Only':
      return t('DAISY audio');
    case 'EPUB Text Only':
      return t('EPUB text');
    case 'Structured Epub without proofreading':
      return t('Structured EPUB');
    case 'DAISY Text Only':
      return t('DAISY text');
    case 'DAISY Multimedia':
      return t('DAISY text and audio');
    case 'EPUB Audio':
      return t('EPUB audio');
    case 'EPUB with Media Overlay':
      return t('EPUB text and audio');
    case 'Formatted Braille':
      return t('Formatted braille');
    case 'Braille with tactile':
      return t('Braille with tactile graphics');
    default:
      return format.label;
  }
}

/** What a browse format holds, in the app's language. */
function formatAbout(format: BrowseFormat): string {
  switch (format.name) {
    case 'DAISY Audio Only':
      return t('Recorded audio, about 19,000 books');
    case 'EPUB Text Only':
      return t('Text, ready in seconds, about 8,000 books');
    case 'Structured Epub without proofreading':
      return t('Text with headings, ready in seconds, about 1,700 books');
    case 'DAISY Text Only':
      return t('Text, about 800 books');
    case 'DAISY Multimedia':
      return t('Text with recorded audio, about 350 books');
    case 'EPUB Audio':
      return t('About 20 books');
    case 'EPUB with Media Overlay':
      return t('Text with recorded audio, about 10 books');
    case 'Formatted Braille':
      return t("About 1,200 books, for a braille display or embosser. AbleRead can't open braille files");
    case 'Braille with tactile':
      return t("About 2 books. AbleRead can't open braille files");
    default:
      return format.about ?? '';
  }
}

/** A book's author, language and format, as the engine's sugamyaBookSummary says them, in the app's language. */
function bookSummary(book: SugamyaBook): string {
  const na = SUGAMYA_NOT_AVAILABLE;
  return [
    book.author === na ? t('Author not available') : book.author,
    book.language === na ? t('Language not available') : book.language,
    book.format === na ? t('Format not available') : book.format && sugamyaFormatLabel(book.format),
  ]
    .map((part) => part.replace(/\.+$/, ''))
    .filter(Boolean)
    .join('. ');
}
