// Covers for books that bring no picture: a colour chosen from the title, with the title and author
// on it. White is 7.8:1 or more on every colour (docs/design/visual-review.md). The same on Android
// (book_cover.dart). Always hidden from screen readers: the title beside it says it all.

const COLOURS = ['#17306b', '#7a1f3d', '#1e5631', '#4b2a7b', '#8a3b00', '#0f4c5c', '#4a4512', '#6b2e5f'];

/** The same title always gets the same colour. */
export function coverColour(title: string): string {
  let sum = 0;
  for (let i = 0; i < title.length; i++) sum = (sum * 31 + title.charCodeAt(i)) % 1000003;
  return COLOURS[sum % COLOURS.length]!;
}

/** The title's first letter as readers know it: in Hindi, with its vowel sign. */
export function firstLetter(title: string): string {
  for (const { segment } of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(title))
    if (/[\p{L}\p{N}]/u.test(segment)) return segment.toLocaleUpperCase();
  return '';
}

export interface CoverBook {
  title: string;
  author?: string;
  /** A picture's address, when the book has one. */
  picture?: string;
  /** "DAISY", "EPUB": on large covers. */
  format?: string;
}

/** A small cover shows the title's first letter; a `large` one the title, author and format. */
export function bookCover(book: CoverBook, large = false): HTMLElement {
  const cover = document.createElement('span');
  cover.className = 'book-cover';
  cover.classList.toggle('large', large);
  cover.setAttribute('aria-hidden', 'true');
  const draw = () => {
    cover.classList.add('made');
    cover.style.backgroundColor = coverColour(book.title);
    const part = (className: string, text: string | undefined) => {
      const span = document.createElement('span');
      span.className = className;
      span.dir = 'auto';
      span.textContent = text ?? '';
      return span;
    };
    if (large) {
      cover.replaceChildren(
        ...[part('book-cover-format', book.format), part('book-cover-title', book.title), part('book-cover-author', book.author)].filter((s) => s.textContent),
      );
    } else cover.replaceChildren(part('book-cover-letter', firstLetter(book.title)));
  };
  if (!book.picture) draw();
  else {
    const img = document.createElement('img');
    img.src = book.picture;
    img.alt = '';
    img.loading = 'lazy';
    img.addEventListener('error', draw);
    cover.append(img);
  }
  return cover;
}
