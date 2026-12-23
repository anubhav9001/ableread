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
import type { DownloadProgress } from './download-progress';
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
    el.start.addEventListener('click', () => this.active && void this.show({ kind: 'start' }));
  }

  open(): void {
    this.el.searchLabel.textContent = t('Search Sugamya Pustakalaya by title, author or ISBN');
    openDialog(this.el.dialog, () => null);
    this.history = [];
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

  private renderStart(): void {
    this.el.heading.textContent = NAME;
    const intro = paragraph(
      t(
        "India's accessible online library, from DAISY Forum of India. Search by title or author above, or browse below. Each list is one Tab stop: move through it with the Up and Down Arrow keys, and press Enter to choose.",
      ),
    );
    const list = document.createElement('ul');
    list.className = 'catalog-list';
    makeRovingList(list);
    list.append(
      this.entry(t('Categories'), t('Books by subject'), () => this.show({ kind: 'list', title: t('Categories'), query: { kind: 'categories' } })),
      this.entry(t('School books by grade'), t('From pre-kindergarten upwards'), () =>
        this.show({ kind: 'list', title: t('Grades'), query: { kind: 'grades' } }),
      ),
      this.entry(t('Books by format'), t('DAISY audio, EPUB text, braille and the other formats'), () => this.show({ kind: 'formats' })),
      this.entry(t('Books by language'), t('English, Hindi, Gujarati, Kannada and {count} more', { count: SUGAMYA_LANGUAGES.length - 4 }), () =>
        this.show({ kind: 'languages' }),
      ),
      this.entry(t('Popular books'), t('Downloaded {count} times or more in the past year', { count: SUGAMYA_POPULAR_TIMES }), () =>
        this.show({ kind: 'list', title: t('Popular books'), query: sugamyaPopularQuery() }),
      ),
      this.entry(t('Latest books'), t('Added in the last 15 days'), () =>
        this.show({ kind: 'list', title: t('Latest books'), query: { kind: 'latest' } }),
      ),
      this.entry(t('All books'), t("The library's whole catalogue, a page at a time"), () =>
        this.show({ kind: 'list', title: t('All books'), query: { kind: 'all' } }),
      ),
      this.entry(t('My download requests'), this.account ? t('Books you asked for, and downloading them') : t('Sign in first'), () =>
        this.show(this.account ? { kind: 'requests' } : { kind: 'account' }),
      ),
      this.account
        ? this.entry(t('Your account'), t('Signed in as {name}', { name: this.account.name || this.account.user }), () => this.show({ kind: 'account' }))
        : this.entry(t('Sign in'), t('With your Sugamya Pustakalaya user ID or email, to download books'), () => this.show({ kind: 'account' })),
    );
    this.el.results.replaceChildren(intro, list);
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
          list.append(this.entry(book.title, bookSummary(book), () => this.show({ kind: 'book', id: book.id })));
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
        list.append(this.entry(book.title, bookSummary(book), () => (book.id ? this.show({ kind: 'book', id: book.id }) : undefined)));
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
          const li = this.entry(book.title, bookSummary(book), () => this.show({ kind: 'book', id: book.id }));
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
    toggle.textContent = t('Filters: {filters}', { filters: [...languages, ...formatNames].join(', ') });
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
    const ticked = (fieldset: HTMLFieldSetElement) => [...fieldset.querySelectorAll<HTMLInputElement>('input:checked')].map((b) => b.value);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const l = ticked(languageGroup);
      const f = ticked(formatGroup);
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
    });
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
    // Enter in the field searches; the button is for the mouse, so it isn't another Tab stop.
    go.tabIndex = -1;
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
            list.append(this.entry(book.title, bookSummary(book), () => this.show({ kind: 'book', id: book.id })));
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
    const submit = document.createElement('button');
    submit.type = 'submit';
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
      list.append(this.entry(r.title, detail, () => this.chooseRequest(r)));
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
        return this.download(r.url, r.title);
      case 'renew':
        return this.renew(r);
      case 'preparing':
        return this.checkAgain(r);
      case 'expired':
        return this.askAgain(r);
      default:
        if (r.ready) return this.download(r.url, r.title);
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
    if (now?.ready) return this.download(now.url, now.title);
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
          await this.download(fresh.url, title);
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

  private async download(url: string, title: string): Promise<void> {
    if (this.downloading) return this.setStatus(t('Still downloading {title}.', { title: this.downloading }));
    this.downloading = title;
    this.progress.start(title, (message) => this.setStatus(message));
    try {
      const info = await this.api.sugamya.download(url, title);
      this.progress.finish();
      this.downloading = '';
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
          const detail = next.li.querySelector('.catalog-entry-detail');
          if (book && detail) detail.textContent = bookSummary(book);
        } catch {
          // The entry keeps what the search gave; the book's page still has every detail.
        }
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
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
