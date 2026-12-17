import { children, descendants, type XmlPlatform } from './xml.js';

/**
 * Sugamya Pustakalaya, India's accessible online library (DAISY Forum of India), through
 * its NALP API (Access Infinity 2.1). Search and browse need only the app's API key; the
 * apps add it to each request themselves, so it never passes through this module.
 */

export const SUGAMYA_API = 'https://sugamyapustakalaya.org.in/rest/NALPAPIService/getNALPData';
export const SUGAMYA_SITE = 'https://sugamyapustakalaya.org.in';
export const SUGAMYA_PAGE_SIZE = 20;
/** Shown for a detail the library marks as not available (NA or N/A). */
export const SUGAMYA_NOT_AVAILABLE = 'Not available';

/** One book in a search or browse result. Search results leave out format and language. */
export interface SugamyaBook {
  id: string;
  title: string;
  author: string;
  publisher: string;
  synopsis: string;
  /** e.g. "DAISY Audio Only", "daisy3", "EPUB Text Only"; empty when not given. */
  format: string;
  /** e.g. "27MB"; empty when not given or "NA". */
  size: string;
  language: string;
  isbn: string;
  freelyAvailable: boolean;
}

export interface SugamyaPage<T> {
  items: T[];
  total: number;
  page: number;
  /** A message from the library instead of results, e.g. "No data existing". */
  message?: string;
}

/** What the library can be asked for. Each path still needs `?API_key=` added by the app. */
export type SugamyaQuery =
  | { kind: 'search'; terms: string }
  | { kind: 'latest' }
  | { kind: 'popular'; from: string; to: string }
  | { kind: 'categories' }
  | { kind: 'category'; name: string }
  | { kind: 'grades' }
  | { kind: 'grade'; name: string }
  | { kind: 'format'; name: string }
  | { kind: 'title'; terms: string }
  | { kind: 'author'; terms: string }
  | { kind: 'book'; id: string }
  | { kind: 'language'; name: string }
  | { kind: 'isbn'; isbn: string }
  | { kind: 'all' };

/**
 * Languages the library has books in, most books first, as language/ names them (December
 * 2026, with AbleRead's own key; the E10 key wasn't allowed this call). Counts change.
 */
export const SUGAMYA_LANGUAGES: readonly { name: string; books: number }[] = [
  { name: 'English', books: 13944 },
  { name: 'Hindi', books: 10302 },
  { name: 'Gujarati', books: 3501 },
  { name: 'Kannada', books: 2768 },
  { name: 'Punjabi', books: 290 },
  { name: 'Marathi', books: 236 },
  { name: 'Telugu', books: 230 },
  { name: 'Sanskrit', books: 226 },
  { name: 'Odia', books: 160 },
  { name: 'Tamil', books: 105 },
  { name: 'Malayalam', books: 65 },
  { name: 'Urdu', books: 36 },
  { name: 'Assamese', books: 25 },
  { name: 'Khasi', books: 17 },
  { name: 'Nepali', books: 9 },
  { name: 'Bengali', books: 8 },
  { name: 'Maithili', books: 6 },
  { name: 'French', books: 5 },
  { name: 'German', books: 4 },
  { name: 'Sindhi', books: 3 },
  { name: 'Kashmiri', books: 2 },
  { name: 'Bodo', books: 1 },
  { name: 'Dogri', books: 1 },
  { name: 'Konkani', books: 1 },
  { name: 'Spanish', books: 1 },
];

/** The ISBN in a search, when the search is only an ISBN-10 or ISBN-13 (hyphens and spaces allowed). */
export function sugamyaIsbn(terms: string): string | undefined {
  const t = terms.trim();
  if (!/^[0-9][0-9 -]{8,}[0-9Xx]$/.test(t)) return undefined;
  const digits = t.replace(/[ -]/g, '');
  return digits.length === 10 || digits.length === 13 ? t : undefined;
}

/**
 * Formats to browse by, as the library's Advanced search lists them (bookFormat finds books by
 * that name, not by format ID or short name): every one, the formats Reader can open first, most
 * books first, then braille, which Reader lists but can't open. The counts are from November 2026.
 */
export const SUGAMYA_BROWSE_FORMATS: readonly { name: string; label: string; about: string; books: number }[] = [
  { name: 'DAISY Audio Only', label: 'DAISY audio', about: 'Recorded audio, about 19,000 books', books: 19449 },
  { name: 'EPUB Text Only', label: 'EPUB text', about: 'Text, ready in seconds, about 8,000 books', books: 8399 },
  { name: 'Structured Epub without proofreading', label: 'Structured EPUB', about: 'Text with headings, ready in seconds, about 1,700 books', books: 1724 },
  { name: 'DAISY Text Only', label: 'DAISY text', about: 'Text, about 800 books', books: 789 },
  { name: 'DAISY Multimedia', label: 'DAISY text and audio', about: 'Text with recorded audio, about 350 books', books: 353 },
  { name: 'EPUB Audio', label: 'EPUB audio', about: 'About 20 books', books: 20 },
  { name: 'EPUB with Media Overlay', label: 'EPUB text and audio', about: 'Text with recorded audio, about 10 books', books: 9 },
  { name: 'Formatted Braille', label: 'Formatted braille', about: "About 1,200 books, for a braille display or embosser. AbleRead can't open braille files", books: 1200 },
  { name: 'Braille with tactile', label: 'Braille with tactile graphics', about: "About 2 books. AbleRead can't open braille files", books: 2 },
];

/**
 * Searching by title or author within one format. The library can't combine bookFormat with a
 * search (title/…/bookFormat/… ignores the format), so Reader runs the title and the author
 * searches, which give each book's format, and keeps the books in the chosen format.
 */
export function sugamyaFormatSearchQueries(terms: string): SugamyaQuery[] {
  return [
    { kind: 'title', terms },
    { kind: 'author', terms },
  ];
}

/** Whether a search result is in a format, by the library's format name (as in SUGAMYA_BROWSE_FORMATS). */
export function isInSugamyaFormat(book: Pick<SugamyaBook, 'format'>, formatName: string): boolean {
  const norm = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();
  return norm(book.format) === norm(formatName);
}

/**
 * Books in some languages and some formats (either may be empty, meaning all). The library has
 * no call for both, so AbleRead reads the side with fewer books in all (by the counts above),
 * one list per language or format, and keeps the books that match the other side.
 */
export function sugamyaFilterSources(languages: readonly string[], formats: readonly string[]): { queries: SugamyaQuery[]; keep: (book: SugamyaBook) => boolean } {
  const norm = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();
  const count = (list: readonly { name: string; books: number }[], name: string) => list.find((x) => norm(x.name) === norm(name))?.books ?? 100_000;
  const inLanguages = languages.reduce((n, l) => n + count(SUGAMYA_LANGUAGES, l), 0);
  const inFormats = formats.reduce((n, f) => n + count(SUGAMYA_BROWSE_FORMATS, f), 0);
  const wantLanguage = new Set(languages.map(norm));
  const wantFormat = new Set(formats.map(norm));
  return formats.length && (!languages.length || inFormats <= inLanguages)
    ? { queries: formats.map((name) => ({ kind: 'format', name })), keep: (b) => !wantLanguage.size || wantLanguage.has(norm(b.language)) }
    : { queries: languages.map((name) => ({ kind: 'language', name })), keep: (b) => !wantFormat.size || wantFormat.has(norm(b.format)) };
}

/** The request path (after getNALPData/) for a query and page. */
export function sugamyaPath(query: SugamyaQuery, page = 1, limit = SUGAMYA_PAGE_SIZE): string {
  const tail = `page/${page}/limit/${limit}/format/xml`;
  // encodeURIComponent leaves ! ' ( ) * as they are, and isSugamyaPath refuses them: a search for
  // "NSB's Banking Basics" said "That is not a Sugamya Pustakalaya request". The library reads %27.
  const part = (s: string) => encodeURIComponent(s.trim()).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  switch (query.kind) {
    case 'search':
      return `authortitle/${part(query.terms)}/${tail}`;
    case 'latest':
      return `latest/${tail}`;
    case 'popular':
      return `popularbooks/noOfTimesDelivered/${SUGAMYA_POPULAR_TIMES}/startDate/${part(query.from)}/endDate/${part(query.to)}/${tail}`;
    case 'categories':
      return `categorylist/${tail}`;
    case 'category':
      return `category/${part(query.name)}/${tail}`;
    case 'grades':
      return `gradelist/${tail}`;
    case 'grade':
      return `grade/${part(query.name)}/${tail}`;
    case 'format':
      return `bookFormat/${part(query.name)}/${tail}`;
    case 'title':
      return `title/${part(query.terms)}/${tail}`;
    case 'author':
      return `author/${part(query.terms)}/${tail}`;
    case 'book':
      return `id/${part(query.id)}/page/1/limit/1/format/xml`;
    case 'language':
      return `language/${part(query.name)}/${tail}`;
    case 'isbn':
      return `isbn/${part(query.isbn)}/${tail}`;
    case 'all':
      return `metadata/${tail}`;
  }
}

/** Only these characters may reach the library in a path, so a path can't be redirected elsewhere. */
export function isSugamyaPath(path: string): boolean {
  return /^(authortitle|title|author|latest|popularbooks|categorylist|category|gradelist|grade|bookFormat|id|language|isbn|metadata)\/[A-Za-z0-9%._~\-/]*format\/xml$/.test(path);
}

const text = (el: Element | undefined, name: string): string => {
  const child = el && children(el, name)[0];
  return (child?.textContent ?? '').replace(/\s+/g, ' ').trim();
};

/** A book detail: empty when not given, "Not available" when the library says NA or N/A. */
const detail = (el: Element, name: string): string => {
  const value = text(el, name);
  return /^N\/?A$/i.test(value) ? SUGAMYA_NOT_AVAILABLE : value;
};

function parse(doc: Document): { results: Element[]; total: number; page: number; message?: string } {
  const root = doc.documentElement;
  const message = text(children(root, 'message')[0], 'string') || undefined;
  const results = descendants(root, 'result');
  const total = Number(text(root, 'total-results')) || results.length;
  const page = Number(text(root, 'requested-page')) || 1;
  return { results, total, page, message: results.length ? undefined : message };
}

/** Reads a page of books. `keepWithoutId` keeps entries without a book ID (download history lists some). */
export function parseSugamyaBooks(xml: XmlPlatform, body: string, keepWithoutId = false): SugamyaPage<SugamyaBook> {
  const { results, total, page, message } = parse(xml.parseXml(body));
  const items = results.map((r) => ({
    id: text(r, 'id'),
    title: text(r, 'title') || 'Untitled',
    author: detail(r, 'author'),
    publisher: detail(r, 'publisher'),
    synopsis: detail(r, 'brief-synopsis'),
    format: detail(r, 'download-format'),
    // A size of 0 means the library doesn't know it.
    size: /^0\s*\w*$/.test(text(r, 'dtbook-size')) ? SUGAMYA_NOT_AVAILABLE : detail(r, 'dtbook-size'),
    language: detail(r, 'language'),
    isbn: detail(r, 'isbn13'),
    freelyAvailable: text(r, 'freely-available') === 'true',
  }));
  return { items: keepWithoutId ? items : items.filter((b) => b.id), total, page, message };
}

/**
 * The titles in an ISBN search (isbn/). The library answers it without book IDs or formats, so
 * the app looks each title up and keeps the books with the same ISBN (sugamyaSameIsbn).
 */
export function parseSugamyaIsbnTitles(xml: XmlPlatform, body: string): string[] {
  return parse(xml.parseXml(body)).results.map((r) => text(r, 'title')).filter(Boolean);
}

/** Whether two ISBNs are the same, ignoring hyphens, spaces and case. */
export function sugamyaSameIsbn(a: string, b: string): boolean {
  const n = (s: string) => s.replace(/[\s-]/g, '').toUpperCase();
  return !!n(a) && n(a) === n(b);
}

/** Reads a page of names (categories or grades). */
export function parseSugamyaNames(xml: XmlPlatform, body: string): SugamyaPage<string> {
  const { results, total, page, message } = parse(xml.parseXml(body));
  return { items: results.map((r) => text(r, 'title')).filter(Boolean), total, page, message };
}

/** "Author. Language. Format" for a list entry, saying which of them are not available. */
export function sugamyaBookSummary(book: SugamyaBook): string {
  const na = SUGAMYA_NOT_AVAILABLE;
  return [
    book.author === na ? 'Author not available' : book.author,
    book.language === na ? 'Language not available' : book.language,
    book.format === na ? 'Format not available' : book.format && sugamyaFormatLabel(book.format),
  ]
    .map((part) => part.replace(/\.+$/, ''))
    .filter(Boolean)
    .join('. ');
}

/** The author line of a book's details. */
export function sugamyaByLine(book: SugamyaBook): string {
  return book.author === SUGAMYA_NOT_AVAILABLE ? `Author: ${SUGAMYA_NOT_AVAILABLE}` : `By ${book.author}`;
}

/** Whether Reader can open a Sugamya download format (DAISY and EPUB, not braille or Word). */
export function sugamyaFormatReadable(format: string): boolean {
  return /daisy|epub/i.test(format) && !/braille/i.test(format);
}

/** A format name as a reader would say it, e.g. "daisy3" → "DAISY 3". */
export function sugamyaFormatLabel(format: string): string {
  const known: Record<string, string> = { daisy3: 'DAISY 3', daisy202: 'DAISY 2.02', zedai: 'ZedAI', wordml: 'Word' };
  return known[format.toLowerCase()] ?? format;
}

// ---- Popular books ----

/** A book counts as popular when it was delivered at least this many times in the past year. */
export const SUGAMYA_POPULAR_TIMES = 50;

/** Popular books: delivered at least SUGAMYA_POPULAR_TIMES times in the year up to `now`. */
export function sugamyaPopularQuery(now = new Date()): SugamyaQuery {
  const day = (d: Date) => d.toISOString().slice(0, 10); // YYYY-MM-DD, as TCS confirmed (not the guide's YYYY-DD-MM)
  const from = new Date(now);
  from.setUTCFullYear(from.getUTCFullYear() - 1);
  return { kind: 'popular', from: day(from), to: day(now) };
}

// ---- The reader's account: download requests ----

/** The account services (POST only, with the reader's user ID or email and password). */
export const SUGAMYA_ACCOUNT_API = 'https://sugamyapustakalaya.org.in/rest/NALPAPIService';
/** Links for the sign-in screen, as the website's own home page gives them; the library has no API for these. */
export const SUGAMYA_FORGOT_PASSWORD = `${SUGAMYA_SITE}/forgotPasswordLink.action`;
export const SUGAMYA_JOIN = `${SUGAMYA_SITE}/signupLink.action`;

export type SugamyaAccountCall =
  | 'getUserInfo'
  | 'raiseBookDownloadRequest'
  | 'fetchUserDownloadRequests'
  | 'getUserHistory'
  | 'getUserPreferenceList'
  | 'updateUserPreference';

/** How the library tells the reader a book is ready (updateUserPreference). */
export type SugamyaContact = 'sms' | 'email' | 'both';

/** Format IDs from the API guide's table, for raiseBookDownloadRequest. Keys are lower case. */
const FORMAT_IDS: Record<string, number> = {
  braille: 1,
  brailledtbook: 2,
  daisy202: 4,
  daisy3: 5,
  'daisy audio only': 6,
  'daisy text only': 7,
  html: 9,
  latex: 10,
  odt: 11,
  rtf: 12,
  text: 13,
  word: 14,
  wordml: 15,
  xhtml: 16,
  zedai: 17,
  'formatted braille': 18,
  'hard braille': 19,
  'daisy multimedia': 20,
  'epub audio': 21,
  'epub text only': 22,
  'epub with media overlay': 23,
  'structured epub without proofreading': 24,
  'braille with tactile': 25,
};

/** The format ID the library wants for a download request, from a result's download-format. */
export function sugamyaFormatId(format: string): number | undefined {
  return FORMAT_IDS[format.trim().replace(/\s+/g, ' ').toLowerCase()];
}

/** The Authorization header for the reader's user ID (or email) and password. */
export function sugamyaAuthorization(user: string, password: string): string {
  const bytes = new TextEncoder().encode(`${user.trim()}:${password}`);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return `Basic ${btoa(binary)}`;
}

/** The form fields of an account request (the key is added by the app). */
export function sugamyaAccountFields(
  call: SugamyaAccountCall,
  args: { bookId?: string; formatId?: number; page?: number; limit?: number; contact?: SugamyaContact } = {},
): Record<string, string> {
  if (call === 'raiseBookDownloadRequest') return { bookId: String(args.bookId ?? ''), formatId: String(args.formatId ?? '') };
  if (call === 'fetchUserDownloadRequests' || call === 'getUserHistory') return { page: String(args.page ?? 1), limit: String(args.limit ?? 50) };
  // The guide: preference "now always has to be 1" (communication), value sms, email or both.
  if (call === 'updateUserPreference') return { preference: '1', preferencevalue: args.contact ?? 'email' };
  return {};
}

/**
 * The library's own web addresses, where the reader's password may go (over HTTPS only).
 * library.daisyindia.org is DAISY Forum of India's older address for the same library; it now
 * forwards to sugamyapustakalaya.org.in.
 */
export const SUGAMYA_HOSTS = ['sugamyapustakalaya.org.in', 'www.sugamyapustakalaya.org.in', 'library.daisyindia.org'];

/** Whether a download link is the library's own, over HTTPS, so the reader's password may go with it. */
export function isSugamyaDownloadUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && SUGAMYA_HOSTS.includes(u.hostname.toLowerCase()) && !u.username && !u.password;
  } catch {
    return false;
  }
}

/** A download link as AbleRead will use it, or why it can't; `shape` is safe for the log. */
export type SugamyaDownloadLink = { url: string; shape: string } | { problem: string; shape: string };

/**
 * Makes a download link from fetchUserDownloadRequests usable: a link relative to the site is
 * made whole, and http on the library's own host becomes https (the site answers only https).
 * Only links that then point at the library over HTTPS are returned with a `url`; FTP links
 * (as in the API guide's example) and other hosts get a `problem` to show the reader.
 * `shape` is the link without its file name (scheme, host, the first part of the path), for the log.
 */
export function sugamyaDownloadLink(raw: string): SugamyaDownloadLink {
  const text = raw.trim();
  if (!text) return { problem: 'Sugamya Pustakalaya has not given a download link for this book yet. Try again later.', shape: '(none)' };
  let u: URL;
  try {
    u = new URL(text, `${SUGAMYA_SITE}/`);
  } catch {
    return { problem: SUGAMYA_LINK_PROBLEM, shape: '(not a link)' };
  }
  const host = u.hostname.toLowerCase();
  const folders = u.pathname.split('/').slice(0, -1); // without the file name
  const shape = `${u.protocol}//${u.host}${folders.slice(0, 4).join('/')}/…`;
  if (u.protocol === 'http:' && SUGAMYA_HOSTS.includes(host)) u.protocol = 'https:';
  if (u.protocol === 'ftp:') {
    return {
      problem: "Sugamya Pustakalaya gave an FTP link for this book, which AbleRead can't download. Download it on the Sugamya Pustakalaya website, then open it in AbleRead.",
      shape,
    };
  }
  if (!isSugamyaDownloadUrl(u.href)) return { problem: SUGAMYA_LINK_PROBLEM, shape };
  return { url: u.href, shape };
}

const SUGAMYA_LINK_PROBLEM =
  "This download link isn't on Sugamya Pustakalaya's own website, so AbleRead won't send your password to it. Download the book on the Sugamya Pustakalaya website, then open it in AbleRead.";

/** The library's own message in a reply (e.g. "Your download request has been registered…"). */
export function parseSugamyaMessage(xml: XmlPlatform, body: string): string | undefined {
  if (!/^\s*(<\?xml[^>]*>\s*)?<nalp[\s>]/.test(body)) return undefined;
  return text(children(xml.parseXml(body).documentElement, 'message')[0], 'string') || undefined;
}

export interface SugamyaUser {
  name: string;
  email: string;
}

/** The reader's details from getUserInfo; undefined when the reply has none (not signed in). */
export function parseSugamyaUser(xml: XmlPlatform, body: string): SugamyaUser | undefined {
  if (!/<nalp[\s>]/.test(body)) return undefined;
  const result = descendants(xml.parseXml(body).documentElement, 'result')[0];
  if (!result) return undefined;
  return { name: text(result, 'name'), email: text(result, 'email') };
}

/** The reader's communication preference (getUserPreferenceList): sms, email or both; undefined when not given. */
export function parseSugamyaContact(xml: XmlPlatform, body: string): SugamyaContact | undefined {
  if (!/<nalp[\s>]/.test(body)) return undefined;
  for (const r of descendants(xml.parseXml(body).documentElement, 'result')) {
    if (text(r, 'id') !== '1' && !/communication/i.test(text(r, 'name'))) continue;
    const value = text(r, 'value').toLowerCase();
    if (value === 'sms' || value === 'email' || value === 'both') return value;
  }
  return undefined;
}

/** One of the reader's download requests. */
export interface SugamyaRequest {
  title: string;
  format: string;
  /** The library's status text, e.g. "Available for Download". */
  status: string;
  /** Whether the book can be downloaded now. */
  ready: boolean;
  /** The download link (needs the reader's sign-in, valid for 7 days); empty until ready. */
  url: string;
  /** What AbleRead makes of it (sugamyaRequestsWithState); the library's list alone doesn't say. */
  state?: SugamyaRequestState;
  /** The book's ID, when AbleRead asked for it (the library's list leaves it out). */
  bookId?: string;
  /** When Reader asked for it (ms since 1970), if it did. */
  askedAt?: number;
}

/** How long the library's download links last, in days. */
export const SUGAMYA_LINK_DAYS = 7;

/**
 * Formats the library makes as soon as it's asked (seconds, not hours), so Reader downloads the
 * book at once and asks again by itself when a link has expired. DFI confirmed (November 2026):
 * every text-only format is ready at once; any format with audio (DAISY Audio Only 6, DAISY
 * Multimedia 20, EPUB Audio 21, EPUB with Media Overlay 23) takes time. DAISY 2.02 (4) and DAISY 3
 * (5) may hold audio, so they count as taking time too.
 */
const INSTANT_FORMAT_IDS = new Set([1, 2, 7, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 22, 24, 25]);

export function isSugamyaInstantFormat(format: string): boolean {
  const id = sugamyaFormatId(format);
  return id !== undefined && INSTANT_FORMAT_IDS.has(id);
}

/** A request AbleRead made, remembered because the library's list has no date or book ID. */
export interface SugamyaAsked {
  title: string;
  format: string;
  bookId: string;
  /** ms since 1970. */
  at: number;
}

/**
 * ready: has a link. renew: an instant format with no link and no status (it expired): Reader
 * asks again and downloads. preparing: the library's status says it's working on it (e.g.
 * "Queued"), or Reader asked less than 7 days ago. expired: Reader asked more than 7 days ago,
 * and there's no link or status. unknown: no link, and Reader doesn't know when it was asked
 * (asked on the website): it may still be being prepared, or its link may have expired.
 */
export type SugamyaRequestState = 'ready' | 'renew' | 'preparing' | 'expired' | 'unknown';

const requestKey = (title: string, format: string) =>
  `${title.replace(/\s+/g, ' ').trim().toLowerCase()}|${format.replace(/\s+/g, ' ').trim().toLowerCase()}`;

/**
 * Adds Reader's view to the library's list, and keeps one entry per book and format (asking
 * again adds a new entry beside the expired one): the ready one if there is one.
 */
export function sugamyaRequestsWithState(items: SugamyaRequest[], asked: SugamyaAsked[], now: number): SugamyaRequest[] {
  const latest = new Map<string, SugamyaAsked>();
  for (const a of asked) {
    const key = requestKey(a.title, a.format);
    if (!latest.has(key) || latest.get(key)!.at < a.at) latest.set(key, a);
  }
  const kept = new Map<string, SugamyaRequest>();
  for (const r of items) {
    const key = requestKey(r.title, r.format);
    const had = kept.get(key);
    if (had && (had.ready || !r.ready)) continue;
    const a = latest.get(key);
    // A status other than "Available…" (e.g. "Queued") means the library is still working on it.
    // An expired link leaves no status at all (and "NA" for the link).
    const working = !r.ready && !!r.status.trim() && !/^available/i.test(r.status.trim());
    const state: SugamyaRequestState = r.ready
      ? 'ready'
      : working
        ? 'preparing'
        : isSugamyaInstantFormat(r.format)
          ? 'renew'
          : !a
            ? 'unknown'
            : now - a.at > SUGAMYA_LINK_DAYS * 86_400_000
              ? 'expired'
              : 'preparing';
    // Re-inserting would move it; Map keeps the first position when a key is set again.
    kept.set(key, { ...r, state, ...(a ? { bookId: a.bookId, askedAt: a.at } : {}) });
  }
  return [...kept.values()];
}

/** The requests AbleRead still needs to remember: a link can't outlive 7 days, so 30 is plenty. */
export function sugamyaAskedToKeep(asked: SugamyaAsked[], now: number): SugamyaAsked[] {
  return asked.filter((a) => now - a.at < 30 * 86_400_000).slice(-200);
}

/** The book in search results with exactly this title, if there's only one. */
export function sugamyaBookByTitle(books: SugamyaBook[], title: string): SugamyaBook | undefined {
  const same = books.filter((b) => requestKey(b.title, '') === requestKey(title, ''));
  return same.length === 1 ? same[0] : undefined;
}

/** Reads fetchUserDownloadRequests. */
export function parseSugamyaRequests(xml: XmlPlatform, body: string): SugamyaPage<SugamyaRequest> {
  const { results, total, page, message } = parse(xml.parseXml(body));
  const items = results.map((r) => {
    const status = text(r, 'available-to-download');
    const url = text(r, 'downloadurl'); // <downloadUrl>; names are matched in lower case
    return {
      title: text(r, 'title') || 'Untitled',
      format: detail(r, 'download-format'),
      status,
      // The app checks the link is the library's own before sending the password with it.
      ready: /^available/i.test(status) && /^https?:\/\//i.test(url),
      url: /^https?:\/\//i.test(url) ? url : '',
    };
  });
  return { items, total, page, message };
}

/** Whether the library took a download request ("Your download request has been registered successfully…"). */
export function isSugamyaRequestAccepted(message: string): boolean {
  return /registered successfully/i.test(message);
}

/** What AbleRead adds when the library won't take a request for a copy (its own reply comes first). */
export const SUGAMYA_REQUEST_REFUSED =
  "AbleRead can't get this copy from Sugamya Pustakalaya yet. You can download it on the Sugamya Pustakalaya website, then open it in AbleRead.";

/** What AbleRead says when the library doesn't accept the user ID or password. */
export const SUGAMYA_WRONG_PASSWORD =
  "Sugamya Pustakalaya didn't accept this user ID or password. Check them, or reset your password on the Sugamya Pustakalaya website.";

/** Whether the library's message means the user ID or password was wrong ("Security Autentication Failed"). */
export function isSugamyaAuthFailure(message: string | undefined): boolean {
  return !!message && /auth?enti?cation failed/i.test(message);
}

/**
 * What to tell the reader when an account call doesn't give the library's XML reply. A wrong
 * password comes back as XML ("Security Autentication Failed"); the HTML error page (HTTP 404)
 * comes when the library can't handle the request itself, e.g. a user ID it doesn't know at
 * sign-in, or a request it can't match to a book.
 */
export function sugamyaAccountProblem(call: SugamyaAccountCall, status: number): string {
  if (status === 401 || status === 403) return SUGAMYA_WRONG_PASSWORD;
  if (call === 'getUserInfo') return status === 404 ? "Sugamya Pustakalaya didn't recognise this user ID or email. Check it and try again." : `Sugamya Pustakalaya couldn't sign you in right now (error ${status}). Try again later.`;
  if (call === 'raiseBookDownloadRequest') return `Sugamya Pustakalaya couldn't take the request for this book (error ${status}). Try again later, or ask for it on the Sugamya Pustakalaya website.`;
  return `Sugamya Pustakalaya couldn't do this right now (error ${status}). Try again later.`;
}

const titleWords = (title: string) =>
  new Set(title.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter((w) => w.length > 3));

/**
 * Whether the book the library sent looks like a different book from the one asked for: fewer
 * than half the longer words shared. Sugamya Pustakalaya once sent "The Social Construction of
 * Reality" for "THE Social Dimensions OF Early Buddhism".
 */
export function sugamyaTitlesDiffer(asked: string, got: string): boolean {
  const a = titleWords(asked);
  const b = titleWords(got);
  if (!a.size || !b.size) return false;
  let shared = 0;
  for (const w of b) if (a.has(w)) shared++;
  return shared / Math.min(a.size, b.size) < 0.5;
}

/** What Reader says when the library sent a different book. */
export function sugamyaWrongBookNote(asked: string, got: string): string {
  return `Sugamya Pustakalaya sent "${got}", not "${asked}", which you asked for. You may want to tell the library.`;
}
