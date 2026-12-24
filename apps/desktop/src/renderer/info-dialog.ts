import type { BookInfo } from '../shared/api';
import { t, tp } from '../shared/i18n';
import { bookCover, type CoverBook } from './book-cover';
import { openDialog } from './open-dialog';

/** The book shown at the top of the window, for the eye: the tables say the same. */
export type InfoBook = CoverBook;

/** One part of an information dialog: a heading and a table of label and value. */
export interface InfoSection {
  heading: string;
  rows: [label: string, value: string | undefined][];
}

/**
 * Shows Book information or Where am I in the information dialog: each part a heading with a
 * two-column table (label, value), so a screen reader can move by heading and read the table
 * row by row, and every value can be selected and copied.
 */
export function showInfo(dialog: HTMLDialogElement, title: string, sections: InfoSection[], book?: Promise<InfoBook | undefined>, percent?: number): void {
  const heading = dialog.querySelector<HTMLElement>('h2')!;
  heading.textContent = title;
  const body = dialog.querySelector<HTMLElement>('.ui-info-body')!;
  const top = document.createElement('div');
  top.className = 'ui-info-top';
  top.setAttribute('aria-hidden', 'true');
  body.replaceChildren(top);
  void book?.then((b) => b && top.isConnected && top.append(...infoTop(b, percent)));
  for (const section of sections) {
    const rows = section.rows.filter((r): r is [string, string] => !!r[1]?.trim());
    if (!rows.length) continue;
    const h = document.createElement('h3');
    h.textContent = section.heading;
    const table = document.createElement('table');
    table.className = 'ui-info-table';
    // The heading names the table, so table navigation says which part it is in.
    h.id = `ui-info-h${body.childElementCount}`;
    table.setAttribute('aria-labelledby', h.id);
    const tbody = table.createTBody();
    for (const [label, value] of rows) {
      const tr = tbody.insertRow();
      const th = document.createElement('th');
      th.scope = 'row';
      th.textContent = label;
      const td = tr.insertCell();
      td.textContent = value;
      tr.prepend(th);
    }
    const part = document.createElement('div');
    part.className = 'ui-info-part';
    part.append(h, table);
    body.append(part);
  }
  openDialog(dialog, () => heading);
}

function infoTop(book: InfoBook, percent: number | undefined): HTMLElement[] {
  const text = document.createElement('div');
  text.className = 'library-text';
  const title = document.createElement('p');
  title.className = 'library-resume-title';
  title.textContent = book.title;
  title.dir = 'auto';
  text.append(title);
  if (book.author) {
    const author = document.createElement('p');
    author.textContent = book.author;
    author.dir = 'auto';
    text.append(author);
  }
  if (percent !== undefined && !Number.isNaN(percent)) {
    const bar = document.createElement('span');
    bar.className = 'library-progress';
    const fill = document.createElement('span');
    fill.style.width = `${percent}%`;
    bar.append(fill);
    text.append(bar);
  }
  return [bookCover(book), text];
}

/** A book format's name (a function: the words are in the app's language, set after this module loads). */
function formatName(format: BookInfo['format']): string {
  switch (format) {
    case 'epub':
      return 'EPUB';
    case 'daisy202':
      return 'DAISY 2.02';
    case 'daisy3':
      return 'DAISY 3';
    case 'ebraille':
      return t('eBraille (braille, already formatted)');
  }
}

/** What a DAISY multimedia type means, in words. */
function multimediaName(type: string): string | undefined {
  switch (type) {
    case 'audiofulltext':
      return t('audio and full text');
    case 'audioparttext':
      return t('audio and part of the text');
    case 'audioonly':
      return t('audio only');
    case 'audioncc':
      return t('audio, with headings only');
    case 'audionctext':
      return t('audio with headings, and text');
    case 'textpartaudio':
      return t('text, with audio for part of it');
    case 'textncc':
      return t('text, with headings only');
    case 'textonly':
    case 'textnctext':
      return t('text only');
    default:
      return undefined;
  }
}

/** Book information: what the book says about itself, what it holds, then every metadata entry. */
export function bookInfoSections(book: BookInfo, spokenDuration: (seconds: number) => string): InfoSection[] {
  const m = book.metadata;
  const type = m.multimediaType ? multimediaName(m.multimediaType.toLowerCase()) ?? m.multimediaType : undefined;
  const contents = countToc(book.toc);
  const pages = book.pageList;
  const many = (name: string) => (m.entries ?? []).filter((e) => e.name.toLowerCase() === name).map((e) => e.value);
  return [
    {
      heading: t('About this book'),
      rows: [
        [t('Title'), m.title],
        [m.authors.length > 1 ? t('Authors') : t('Author'), m.authors.join(', ')],
        [m.narrators.length > 1 ? t('Narrators') : t('Narrator'), m.narrators.join(', ')],
        [t('Publisher'), m.publisher],
        [t('Date'), many('dc:date')[0]],
        [t('Language'), m.language],
        [t('Subject'), many('dc:subject').join('; ')],
        [t('Description'), many('dc:description').join(' ')],
        [t('Rights'), many('dc:rights').join(' ')],
        [t('Identifier'), m.identifier],
      ],
    },
    {
      heading: t('What the book holds'),
      rows: [
        [t('Format'), [formatName(book.format), type].filter(Boolean).join(', ')],
        [
          t('Recorded narration'),
          book.narration.length ? (m.duration ? t('Yes, {duration}', { duration: spokenDuration(m.duration) }) : t('Yes')) : t('No'),
        ],
        [t('Text'), book.readingOrder.length ? tp('{count} section', '{count} sections', book.readingOrder.length) : t('None (audio only)')],
        [t('Contents'), contents ? tp('{count} entry', '{count} entries', contents) : t('None')],
        [
          t('Printed pages'),
          pages.length ? t('{count}, from {first} to {last}', { count: pages.length, first: pages[0]!.label, last: pages.at(-1)!.label }) : t('Not marked'),
        ],
      ],
    },
    {
      heading: t('Accessibility, as the book declares it'),
      rows: (m.entries ?? [])
        .filter((e) => /^(schema:)?access|^a11y:|conformsto|dcterms:conformsto/i.test(e.name))
        .map((e) => [e.name, e.value] as [string, string]),
    },
    {
      heading: t('All metadata in the book'),
      rows: (m.entries ?? []).map((e) => [e.name, e.value] as [string, string]),
    },
  ];
}

function countToc(items: BookInfo['toc']): number {
  return items.reduce((n, item) => n + 1 + countToc(item.children ?? []), 0);
}
