import {
  BUILT_IN_CATALOGS,
  bestDownload,
  readOpdsFeed,
  searchUrl,
  type Catalog,
  type OpdsEntry,
  type OpdsFeed,
} from '@ableread/engine';
import { browserPlatform } from '@ableread/engine/browser';
import { t, tp } from '../shared/i18n';
import { sayAfterFocus, sayError, sayStatus } from './status-speech';
import type { BookInfo, ReaderApi } from '../shared/api';
import { bookCover } from './book-cover';
import type { DownloadProgress } from './download-progress';
import { openDialog } from './open-dialog';
import { makeRovingList } from './roving-list';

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

/**
 * Browses an online OPDS catalogue (Project Gutenberg for now): start page, search,
 * categories, one book's details, and "Download and open".
 */
export class CatalogBrowser {
  private catalog: Catalog = BUILT_IN_CATALOGS[0]!;
  private history: string[] = [];
  private current: string | undefined;
  /** Counts the pages asked for, so a slow one doesn't replace what the reader went to since. */
  private asked = 0;
  /** False while another library uses the same window. */
  active = true;

  constructor(
    private readonly el: Elements,
    private readonly api: ReaderApi,
    private readonly onBook: (info: BookInfo) => Promise<void>,
    private readonly progress: DownloadProgress,
  ) {
    el.searchForm.addEventListener('submit', (event) => {
      if (!this.active) return;
      event.preventDefault();
      const terms = el.searchInput.value.trim();
      if (terms && this.catalog.searchTemplate) void this.load(searchUrl(this.catalog.searchTemplate, terms));
    });
    el.back.addEventListener('click', () => {
      if (!this.active) return;
      const previous = this.history.pop();
      if (previous) void this.load(previous, false);
    });
    el.start.addEventListener('click', () => this.active && void this.load(this.catalog.url));
  }

  open(): void {
    this.el.searchLabel.textContent = t('Search {library}', { library: this.catalog.name });
    openDialog(this.el.dialog, () => null);
    // Show the page again: another library may have used the window since.
    void this.load(this.current ?? this.catalog.url, false).then(() => this.active && this.el.searchInput.focus());
  }

  private setStatus(message: string): void {
    sayStatus(this.el.status, message);
  }

  private async load(url: string, remember = true): Promise<void> {
    const asked = ++this.asked;
    const late = () => asked !== this.asked || !this.active;
    this.setStatus(t('Loading…'));
    try {
      const feed = readOpdsFeed(browserPlatform, await this.api.fetchCatalog(url), url);
      if (late()) return;
      if (remember && this.current) this.history.push(this.current);
      this.current = url;
      this.render(feed);
    } catch (err) {
      if (late()) return;
      sayError(this.el.status, errorMessage(err));
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.textContent = t('Try again');
      retry.className = 'primary';
      retry.addEventListener('click', () => void this.load(url, remember));
      this.el.results.replaceChildren(retry);
      retry.focus();
    }
    this.el.back.disabled = this.history.length === 0;
  }

  private render(feed: OpdsFeed): void {
    const download = bestDownload(feed);
    this.el.heading.textContent = download ? download.entry.title : feed.title || this.catalog.name;
    this.el.results.replaceChildren();

    if (download) {
      this.renderBook(download.entry, download.link.href, download.link.length);
      this.setStatus(t('Book details: {title}', { title: download.entry.title }));
    } else {
      const list = document.createElement('ul');
      list.className = 'catalog-list';
      makeRovingList(list);
      for (const entry of feed.entries.filter((e) => e.navigation)) list.append(this.renderEntry(entry));
      this.el.results.append(list);
      if (feed.next) {
        const more = document.createElement('button');
        more.type = 'button';
        more.textContent = t('More results');
        more.addEventListener('click', () => void this.load(feed.next!));
        this.el.results.append(more);
      }
      this.setStatus(
        feed.entries.length ? tp('{title}: {count} item', '{title}: {count} items', list.children.length, { title: feed.title }) : t('Nothing found.'),
      );
    }
    // Put the screen reader at the top of the new page, then say the status after it.
    this.el.heading.focus();
    sayAfterFocus(this.el.status);
  }

  private renderEntry(entry: OpdsEntry): HTMLLIElement {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'catalog-entry';
    const title = document.createElement('span');
    title.className = 'catalog-entry-title';
    title.textContent = entry.title;
    title.dir = 'auto';
    button.append(title);
    const detail = entry.authors.join(', ') || entry.summary;
    if (detail) {
      const small = document.createElement('span');
      small.className = 'catalog-entry-detail';
      small.textContent = detail;
      button.append(small);
    }
    // A book (it has an author), not a shelf of them.
    if (entry.authors.length) {
      const text = document.createElement('span');
      text.className = 'library-text';
      text.append(...button.childNodes);
      button.classList.add('result-card');
      button.append(bookCover({ title: entry.title }), text);
    }
    button.addEventListener('click', () => void this.load(entry.navigation!.href));
    li.append(button);
    return li;
  }

  private renderBook(entry: OpdsEntry, href: string, length: number | undefined): void {
    const details = document.createElement('div');
    details.className = 'catalog-book';
    if (entry.authors.length) details.append(paragraph(t('By {authors}', { authors: entry.authors.join(', ') })));
    if (entry.language) details.append(paragraph(t('Language: {language}', { language: entry.language })));
    if (entry.summary) details.append(paragraph(entry.summary));

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'catalog-download';
    button.textContent = length
      ? t('Download and open ({size} KB)', { size: Math.max(1, Math.round(length / 1024)) })
      : t('Download and open');
    button.addEventListener('click', async () => {
      const asked = { title: entry.title, key: href, authors: entry.authors };
      try {
        const mine = await this.api.askAboutCopy('gutenberg', asked);
        if (mine === 'cancel') return this.setStatus(this.progress.cancelledText(entry.title));
        if (mine !== 'download') {
          this.el.dialog.close();
          return await this.onBook(mine);
        }
        this.progress.start(entry.title, (message) => this.setStatus(message));
        button.disabled = true;
        const info = await this.api.downloadBook(href, asked);
        // Before finish(), which may put focus back on it.
        button.disabled = false;
        this.progress.finish();
        if (!info) return this.setStatus(this.progress.cancelledText(entry.title));
        this.el.dialog.close();
        await this.onBook(info);
      } catch (err) {
        button.disabled = false;
        this.progress.finish();
        sayError(this.el.status, t('Download failed. {reason}', { reason: errorMessage(err) }));
      }
    });
    details.append(button);
    this.el.results.append(details);
  }
}

/** The main process's message, without the "Error invoking remote method …" wrapper Electron adds. */
function errorMessage(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  return message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
}

function paragraph(text: string): HTMLParagraphElement {
  const p = document.createElement('p');
  p.textContent = text;
  return p;
}
