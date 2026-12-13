import type { BookInfo, LibraryEntry, ReaderApi } from '../shared/api';
import { language, t } from '../shared/i18n';
import { openDialog } from './open-dialog';
import { sayStatus } from './status-speech';

interface Elements {
  dialog: HTMLDialogElement;
  heading: HTMLElement;
  status: HTMLElement;
  list: HTMLElement;
}

const FORMAT_LABELS: Record<LibraryEntry['format'], string> = { epub: 'EPUB', daisy3: 'DAISY 3', daisy202: 'DAISY 2.02', ebraille: 'eBraille' };
/** Dates in the app's language (made when needed: the language is set after this module loads). */
const dateFormat = () => new Intl.DateTimeFormat(language(), { dateStyle: 'medium' });

/** "My books": every book opened or downloaded, most recently read first. */
export class LibraryView {
  constructor(
    private readonly el: Elements,
    private readonly api: ReaderApi,
    private readonly onBook: (info: BookInfo) => Promise<void>,
  ) {}

  /** Shows the list; returns false (and stays closed) when `onlyIfBooks` and there are none. */
  async open(onlyIfBooks = false): Promise<boolean> {
    const entries = await this.api.listLibrary();
    if (onlyIfBooks && entries.length === 0) return false;
    this.render(entries);
    openDialog(this.el.dialog, () => this.el.heading);
    return true;
  }

  private render(entries: LibraryEntry[]): void {
    this.el.heading.textContent = t('My books ({count})', { count: entries.length });
    this.el.status.textContent = '';
    if (!entries.length) {
      const p = document.createElement('p');
      p.textContent = t('No books yet. Use Open book (Control O) or Online libraries (Control L) to add one.');
      this.el.list.replaceChildren(p);
      return;
    }
    const list = document.createElement('ul');
    list.className = 'catalog-list';
    list.append(...entries.map((e) => this.renderEntry(e)));
    this.el.list.replaceChildren(list);
  }

  private renderEntry(entry: LibraryEntry): HTMLLIElement {
    const li = document.createElement('li');
    li.className = 'library-item';

    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'catalog-entry';
    const title = document.createElement('span');
    title.className = 'catalog-entry-title';
    title.textContent = entry.title;
    title.dir = 'auto';
    const detail = document.createElement('span');
    detail.className = 'catalog-entry-detail';
    detail.textContent = [
      entry.authors.length ? t('By {authors}', { authors: entry.authors.join(', ') }) : '',
      FORMAT_LABELS[entry.format],
      t('last read {date}', { date: dateFormat().format(entry.lastOpened) }),
      entry.missing ? t('file not found') : '',
    ]
      .filter(Boolean)
      .join('. ');
    open.append(title, detail);
    open.addEventListener('click', () => void this.openEntry(entry));

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = t('Remove');
    remove.setAttribute('aria-label', t('Remove {title}', { title: entry.title }));
    remove.addEventListener('click', () => void this.removeEntry(entry, li));

    li.append(open, remove);
    return li;
  }

  private async openEntry(entry: LibraryEntry): Promise<void> {
    sayStatus(this.el.status, t('Opening {title}…', { title: entry.title }));
    try {
      const info = await this.api.openFromLibrary(entry.id);
      this.el.dialog.close();
      await this.onBook(info);
    } catch (err) {
      sayStatus(this.el.status, errorMessage(err));
    }
  }

  private async removeEntry(entry: LibraryEntry, li: HTMLLIElement): Promise<void> {
    const question = entry.downloaded
      ? t('Remove "{title}" from My books and delete the downloaded copy?', { title: entry.title })
      : t('Remove "{title}" from My books? The book file itself is not deleted.', { title: entry.title });
    if (!confirm(question)) return;
    await this.api.removeFromLibrary(entry.id);
    // Keep the keyboard near where it was: the next book's button, or the previous one's.
    const neighbour = (li.nextElementSibling ?? li.previousElementSibling)?.querySelector<HTMLButtonElement>('.catalog-entry');
    const entries = await this.api.listLibrary();
    this.render(entries);
    sayStatus(this.el.status, t('Removed {title}.', { title: entry.title }));
    const title = neighbour?.querySelector('.catalog-entry-title')?.textContent;
    const again = [...this.el.list.querySelectorAll<HTMLButtonElement>('.catalog-entry')].find(
      (b) => b.querySelector('.catalog-entry-title')?.textContent === title,
    );
    (again ?? this.el.heading).focus();
  }
}

/** The main process's message, without the "Error invoking remote method …" wrapper Electron adds. */
function errorMessage(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  return message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
}
