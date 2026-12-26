import { BOOK_LIMITS, BookLimitError, SUGAMYA_API, isSugamyaPath, openPublication, type Container } from '@ableread/engine';
import { xmldomPlatform } from '@ableread/engine/xmldom';
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, nativeTheme, net, protocol, shell, type MenuItem, type MenuItemConstructorOptions } from 'electron';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, realpathSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { AppTheme, AskedBook, BookInfo, BookSource, Command, LanguageInfo, LibraryPatch, MenuEntry, VoiceChoice } from '../shared/api';
import { availableLanguages, language, resolveLanguage, setLanguage, t } from '../shared/i18n';
import { FileCache, mimeType, openContainer } from './book-files';
import { Library } from './library';
import { AppLog, isPreRelease } from './log';
import { NativeBox } from './native-box';
import { Nvda } from './nvda';
import { SugamyaAccount } from './sugamya-account';

// One custom scheme serves both the reader UI (reader://app/…) and the open book's files
// (reader://book/…), so audio can stream with range requests and text can be fetched.
protocol.registerSchemesAsPrivileged([
  { scheme: 'reader', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } },
]);

const rendererDir = path.join(__dirname, 'renderer');
const smokeIndex = process.argv.indexOf('--smoke');
const smoke = smokeIndex >= 0;
const initialPath = smoke ? process.argv[smokeIndex + 1] : process.argv.slice(app.isPackaged ? 1 : 2).find((a) => !a.startsWith('-'));

// The smoke test starts from a fresh profile, so no remembered reading position skews it.
if (smoke) app.setPath('userData', mkdtempSync(path.join(tmpdir(), 'reader-smoke-')));


const log = new AppLog(path.join(app.getPath('userData'), 'logs'), isPreRelease(app.getVersion(), app.isPackaged) && !smoke);
process.on('uncaughtException', (err) => log.error('main', `Uncaught: ${err.stack ?? err}`));
process.on('unhandledRejection', (err) => log.error('main', `Unhandled rejection: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`));

let window: BrowserWindow | undefined;
let container: Container | undefined;
const cache = new FileCache();
const booksDir = () => path.join(app.getPath('userData'), 'books');
let library: Library | undefined;
/** The open book's file, for marking it finished in My books. */
let currentFile: string | undefined;

/** A cover thumbnail for My books: about 240 pixels high, as JPEG; undefined if the picture can't be read. */
function coverThumbnail(bytes: Uint8Array): Uint8Array | undefined {
  const image = nativeImage.createFromBuffer(Buffer.from(bytes));
  if (image.isEmpty()) return undefined;
  const { height } = image.getSize();
  return (height > 240 ? image.resize({ height: 240, quality: 'good' }) : image).toJPEG(80);
}

/** Reads a book file. What goes wrong is said in plain words; the technical reason is in the app log. */
async function readBook(file: string) {
  try {
    return await openPublication(await openContainer(file), xmldomPlatform);
  } catch (err) {
    log.error('book', `Could not open ${path.basename(file)}: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
    if (err instanceof BookLimitError) throw new Error(t('This book is too large for AbleRead to open safely.'));
    // Windows' own errors (ENOENT, EACCES…) are about the file, not what is in it.
    const code = (err as NodeJS.ErrnoException | undefined)?.code;
    if (typeof code === 'string' && /^E[A-Z]+$/.test(code)) throw new Error(t('The book file could not be opened. It may have been moved or deleted.'));
    throw new Error(t('The file may be damaged, or it may not be a book AbleRead can open. AbleRead opens EPUB, DAISY and eBraille books.'));
  }
}

/** Help, User guide (scripts/user-guide.mjs). */
const userGuideFile = () => (app.isPackaged ? path.join(process.resourcesPath, 'user-guide.epub') : path.join(__dirname, 'user-guide.epub'));

async function loadBook(file: string, source?: BookSource, read?: Awaited<ReturnType<typeof readBook>>, asked?: AskedBook): Promise<BookInfo> {
  const { container: c, ...info } = read ?? (await readBook(file));
  container = c;
  cache.clear();
  log.info(
    'book',
    `Opened "${info.metadata.title || path.basename(file)}" (${path.basename(file)}): ${info.format}, ` +
      `${info.readingOrder.length} documents, ${info.toc.length} top contents entries, ` +
      `${info.pageList.length} pages, ${info.narration.length} narration clips.`,
  );
  window?.setTitle(`${info.metadata.title || path.basename(file)} – AbleRead`);
  currentFile = file;
  const cover = info.metadata.cover;
  const coverBytes = cover ? () => c.readBytes(cover) : undefined;
  // The user guide stays out of My books, so Continue reading still offers the reader's own book.
  const libraryId = smoke || file === userGuideFile() ? undefined : await library?.record(file, info, source, coverBytes, coverThumbnail, asked);
  return { ...info, libraryId };
}

/** Development only: answers to the question below, for the checks (READER_TEST_COPY_ANSWERS=open,add,cancel). */
const testAnswers = app.isPackaged ? [] : (process.env.READER_TEST_COPY_ANSWERS ?? '').split(',').filter(Boolean);

/** The book is in My books already: open that copy, add this one too, or neither? */
async function askAboutCopy(title: string, download = false): Promise<'open' | 'add' | 'cancel'> {
  const test = testAnswers.shift();
  if (test) return test as 'open' | 'add' | 'cancel';
  const { response } = await dialog.showMessageBox(window!, {
    type: 'question',
    title: t('Already in My books'),
    message: t('"{title}" is already in My books.', { title }),
    detail: t('Open your copy to carry on from your place, with your bookmarks and notes.'),
    buttons: [t('Open my copy'), download ? t('Download another copy') : t('Add another copy'), t('Cancel')],
    defaultId: 0,
    cancelId: 2,
    noLink: true,
  });
  return (['open', 'add', 'cancel'] as const)[response] ?? 'cancel';
}

/** Opens a book that may be new to My books; null when it is there already and the reader cancelled. */
async function loadNew(file: string, source?: BookSource, asked?: AskedBook): Promise<BookInfo | null> {
  const book = await readBook(file);
  const mine = smoke || file === userGuideFile() ? undefined : await library?.copyOf(file, book);
  const choice = mine ? await askAboutCopy(mine.title) : 'add';
  if (choice === 'cancel') return null;
  return mine && choice === 'open' ? loadBook(mine.file) : loadBook(file, source, book, asked);
}

/**
 * Opens a book just downloaded. One that can't be opened, or isn't wanted after all, is deleted: it
 * would only take up space. `another`: the reader has said they want a second copy.
 */
async function loadDownload(file: string, source: BookSource, asked: AskedBook, another: boolean): Promise<BookInfo | null> {
  try {
    const info = another ? await loadBook(file, source, undefined, asked) : await loadNew(file, source, asked);
    if (!info || currentFile !== file) await rm(file, { force: true }).catch(() => undefined);
    return info;
  } catch (err) {
    await rm(file, { force: true }).catch(() => undefined);
    throw err;
  }
}

ipcMain.handle('library-list', () => library?.list() ?? []);
ipcMain.handle('library-open', async (_event, id: string) => {
  const file = await library?.fileFor(id);
  if (!file) throw new Error(t('This book is no longer in My books.'));
  return loadBook(file);
});
ipcMain.handle('library-remove', (_event, id: string) => library?.remove(id));
ipcMain.handle('library-update', (_event, id: string, patch: LibraryPatch) => library?.update(String(id), patch));
ipcMain.on('book-finished', () => {
  if (currentFile) void library?.finished(currentFile);
});

// ---- online catalogues (OPDS) ----

const USER_AGENT = `AccessibleReader/${app.getVersion()} (desktop)`;

/** "Busy" answers that are usually gone a moment later. */
const BUSY = new Set([502, 503, 504]);

/** The library's own error answer: not tried again. */
class CatalogError extends Error {}

/**
 * Catalogue traffic is HTTPS only and happens only when the reader asks for it. Busy
 * answers and network failures are tried twice more, waiting 2 then 4 seconds.
 */
/** With `cancelled` (a book download), the 30 seconds are for the library to answer, not for the whole book. */
async function catalogFetch(url: string, accept: string, cancelled?: AbortSignal): Promise<globalThis.Response> {
  const testServer = !!sugamyaTestServer && url.startsWith(`${sugamyaTestServer}/`);
  if (new URL(url).protocol !== 'https:' && !testServer) throw new Error(t('Only secure (HTTPS) catalogues can be used.'));
  for (let attempt = 0; ; attempt++) {
    let failure: string;
    const late = new AbortController();
    const timer = cancelled && setTimeout(() => late.abort(), 30000);
    try {
      const signal = cancelled ? AbortSignal.any([cancelled, late.signal]) : AbortSignal.timeout(30000);
      const response = await net.fetch(url, { headers: { 'user-agent': USER_AGENT, accept }, signal });
      if (response.ok) return response;
      if (!BUSY.has(response.status)) throw new CatalogError(t('The library answered with an error ({status}).', { status: response.status }));
      failure = t('The library is busy right now (error {status}). Please try again in a minute.', { status: response.status });
    } catch (err) {
      if (err instanceof CatalogError || cancelled?.aborted) throw err;
      failure = t('Could not reach the library. Check the internet connection and try again.');
    } finally {
      clearTimeout(timer);
    }
    log.info('network', `Catalogue request failed (attempt ${attempt + 1}): ${failure}`);
    if (attempt === 2) throw new Error(failure);
    await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
    cancelled?.throwIfAborted();
  }
}

ipcMain.handle('catalog-fetch', async (_event, url: string) =>
  (await catalogFetch(url, 'application/atom+xml, application/xml;q=0.9, */*;q=0.5')).text(),
);

// ---- Sugamya Pustakalaya ----

declare const __SUGAMYA_API_KEY__: string;

ipcMain.handle('sugamya-fetch', async (_event, path: string) => {
  if (!__SUGAMYA_API_KEY__) throw new Error(t("Sugamya Pustakalaya isn't set up in this copy of AbleRead."));
  if (!isSugamyaPath(path)) throw new Error(t('That is not a Sugamya Pustakalaya request.'));
  const url = `${sugamyaTestServer || SUGAMYA_API}/${path}?API_key=${encodeURIComponent(__SUGAMYA_API_KEY__)}`;
  const body = await (await catalogFetch(url, 'application/xml')).text();
  if (/Don't have access/i.test(body)) throw new Error(t("Sugamya Pustakalaya didn't allow this request."));
  return body;
});

// The reader's account, for download requests (see sugamya-account.ts). A local stand-in
// for the library can be used in development: READER_SUGAMYA_TEST_SERVER=http://127.0.0.1:port.
const sugamyaTestServer = !app.isPackaged && /^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.READER_SUGAMYA_TEST_SERVER ?? '')
  ? process.env.READER_SUGAMYA_TEST_SERVER!
  : '';
const sugamya = new SugamyaAccount(
  path.join(app.getPath('userData'), 'sugamya-account.json'),
  __SUGAMYA_API_KEY__,
  log,
  USER_AGENT,
  sugamyaTestServer,
);
const sugamyaReady = app.whenReady().then(() => sugamya.load());

ipcMain.handle('sugamya-account', async () => {
  await sugamyaReady;
  return sugamya.info();
});
ipcMain.handle('sugamya-sign-in', async (_event, user: string, password: string) => sugamya.signIn(String(user), String(password)));
ipcMain.handle('sugamya-sign-out', () => sugamya.signOut());
ipcMain.handle('sugamya-request', (_event, bookId: string, format: string, title?: string) =>
  sugamya.requestBook(String(bookId), String(format), String(title ?? '')),
);
ipcMain.handle('sugamya-requests', () => sugamya.requests());
ipcMain.handle('sugamya-history', (_event, page: number) => sugamya.history(Math.max(1, Math.floor(Number(page) || 1))));
ipcMain.handle('sugamya-contact', () => sugamya.contact());
ipcMain.handle('sugamya-set-contact', (_event, contact: string) => sugamya.setContact(String(contact) as 'sms' | 'email' | 'both'));
/** Sends a download's progress to the page, at most every quarter second (and the last one). */
function progressSender(sender: Electron.WebContents): (received: number, total: number) => void {
  let last = 0;
  return (received, total) => {
    const now = Date.now();
    if (now - last < 250 && received !== total) return;
    last = now;
    sender.send('download-progress', received, total);
  };
}

/** The reader has just said to download a book again: it isn't asked about a second time. */
let anotherCopy = false;
ipcMain.handle('ask-about-copy', async (_event, source: BookSource, asked: unknown) => {
  anotherCopy = false;
  const mine = await library?.downloaded(source, askedBook(asked));
  if (!mine) return 'download';
  const choice = await askAboutCopy(mine.title, true);
  if (choice === 'open') return loadBook(mine.file);
  anotherCopy = choice === 'add';
  return anotherCopy ? 'download' : 'cancel';
});
const askedBook = (value: unknown): AskedBook => {
  const { title, key, authors } = (value ?? {}) as Partial<AskedBook>;
  return { title: String(title ?? ''), key: String(key ?? ''), authors: Array.isArray(authors) ? authors.map(String) : [] };
};

let downloading: AbortController | undefined;
ipcMain.on('cancel-download', () => downloading?.abort());

/** Downloads a book with `get` (which returns its file) and opens it, or gives null when the reader cancelled. */
async function downloadAndOpen(source: BookSource, asked: AskedBook, get: (cancelled: AbortSignal) => Promise<string>): Promise<BookInfo | null> {
  const mine = new AbortController();
  const another = anotherCopy;
  anotherCopy = false;
  downloading = mine;
  try {
    const file = await get(mine.signal);
    if (mine.signal.aborted) await rm(file, { force: true });
    mine.signal.throwIfAborted();
    // Down: too late to cancel.
    if (downloading === mine) downloading = undefined;
    return await loadDownload(file, source, asked, another);
  } catch (err) {
    if (!mine.signal.aborted) throw err;
    log.info('network', 'Download cancelled by the reader.');
    return null;
  } finally {
    if (downloading === mine) downloading = undefined;
  }
}

ipcMain.handle('sugamya-download', (event, url: string, value: unknown) => {
  const asked = askedBook(value);
  return downloadAndOpen('sugamya', asked, (cancelled) => sugamya.download(String(url), asked.title, booksDir(), progressSender(event.sender), cancelled));
});
ipcMain.handle('open-external', (_event, url: string) => {
  // Only the library's own website, from the sign-in screen.
  if (/^https:\/\/sugamyapustakalaya\.org\.in(\/|$)/.test(String(url))) void shell.openExternal(String(url));
});

// The About dialog's links, and only those.
const ABOUT_LINKS = [
  'https://saksham.org',
  'https://www.apache.org/licenses/LICENSE-2.0',
  'https://github.com/anubhav9001/ableread',
  'https://github.com/anubhav9001/ableread/blob/main/docs/privacy-policy.md',
];
ipcMain.handle('open-about-link', (_event, url: string) => {
  if (ABOUT_LINKS.includes(String(url))) void shell.openExternal(String(url));
});

ipcMain.handle('catalog-download', (event, url: string, value: unknown) => {
  const asked = askedBook(value);
  return downloadAndOpen('gutenberg', asked, (cancelled) => catalogDownload(String(url), asked.title, progressSender(event.sender), cancelled));
});

/** Downloads a catalogue's book into the app's books folder; returns its file. */
async function catalogDownload(url: string, title: string, progress: (received: number, total: number) => void, cancelled: AbortSignal): Promise<string> {
  const response = await catalogFetch(url, 'application/epub+zip, application/zip;q=0.9, */*;q=0.5', cancelled);
  const total = Number(response.headers.get('content-length')) || 0;
  const tooLarge = () => new Error(t('This book is too large for AbleRead to open safely.'));
  if (total > BOOK_LIMITS.archiveBytes) {
    await response.body?.cancel();
    throw tooLarge();
  }
  const chunks: Uint8Array[] = [];
  let received = 0;
  const reader = response.body?.getReader();
  for (let part = await reader?.read(); part && !part.done; part = await reader!.read()) {
    received += part.value.length;
    if (received > BOOK_LIMITS.archiveBytes) {
      await reader!.cancel();
      throw tooLarge();
    }
    chunks.push(part.value);
    progress(received, total);
  }
  const bytes = new Uint8Array(received);
  let at = 0;
  for (const c of chunks) {
    bytes.set(c, at);
    at += c.length;
  }
  const ext = /epub/i.test(response.headers.get('content-type') ?? '') || /epub/i.test(url) ? '.epub' : '.zip';
  const dir = booksDir();
  await mkdir(dir, { recursive: true });
  const safeTitle = title.replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 80) || 'book';
  const file = path.join(dir, `${safeTitle} ${Date.now()}${ext}`);
  await writeFile(file, bytes);
  return file;
}

function bytesResponse(bytes: Uint8Array, type: string, range: string | null): Response {
  const headers: Record<string, string> = {
    'content-type': type,
    'accept-ranges': 'bytes',
    'access-control-allow-origin': 'reader://app',
  };
  const m = range ? /^bytes=(\d*)-(\d*)$/.exec(range.trim()) : null;
  if (!m || (!m[1] && !m[2])) {
    return new Response(bytes as BodyInit, { headers: { ...headers, 'content-length': String(bytes.length) } });
  }
  const size = bytes.length;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (start >= size || start > end) {
    return new Response(null, { status: 416, headers: { ...headers, 'content-range': `bytes */${size}` } });
  }
  return new Response(bytes.subarray(start, end + 1) as BodyInit, {
    status: 206,
    headers: { ...headers, 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': String(end - start + 1) },
  });
}

function registerProtocol(): void {
  protocol.handle('reader', async (request) => {
    const url = new URL(request.url);
    const file = decodeURIComponent(url.pathname.replace(/^\//, ''));
    try {
      if (url.host === 'app') {
        const full = path.join(rendererDir, file || 'index.html');
        if (!full.startsWith(rendererDir + path.sep)) return new Response('Forbidden', { status: 403 });
        return new Response((await readFile(full)) as BodyInit, { headers: { 'content-type': mimeType(full) } });
      }
      if (url.host === 'covers') {
        const bytes = await library?.coverBytes(file.replace(/\.jpg$/, ''));
        return bytes ? new Response(bytes as BodyInit, { headers: { 'content-type': 'image/jpeg' } }) : new Response('Not found', { status: 404 });
      }
      if (url.host === 'book' && container) {
        const stored = container.resolve(file);
        if (!stored) return new Response('Not found', { status: 404 });
        return bytesResponse(await cache.get(container, stored), mimeType(stored), request.headers.get('range'));
      }
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return new Response('Not found', { status: 404 });
      console.error(err);
      return new Response('Error', { status: 500 });
    }
    return new Response('Not found', { status: 404 });
  });
}

function send(command: Command) {
  return () => window?.webContents.send('command', command);
}

function buildMenu(): void {
  const item = (label: string, command: Command, accelerator?: string): MenuItemConstructorOptions => ({
    label,
    accelerator,
    click: send(command),
  });
  const radio = (id: string, label: string, command: Command, accelerator?: string): MenuItemConstructorOptions => ({
    id,
    type: 'radio',
    label,
    accelerator,
    click: send(command),
  });

  const themeItem = (choice: AppTheme, label: string): MenuItemConstructorOptions => ({
    id: `theme-${choice}`,
    type: 'radio',
    label,
    checked: nativeTheme.themeSource === choice,
    click: () => setTheme(choice),
  });

  const template: MenuItemConstructorOptions[] = [
    {
      label: t('&File'),
      submenu: [
        item(t('&My books…'), 'library', 'CmdOrCtrl+B'),
        item(t('&Open book…'), 'open', 'CmdOrCtrl+O'),
        item(t('Online &libraries…'), 'catalogs', 'CmdOrCtrl+L'),
        item(t('&Close book'), 'close-book', 'CmdOrCtrl+W'),
        item(t('Book &information…'), 'book-info', 'CmdOrCtrl+Shift+I'),
        { type: 'separator' },
        item(t('&Settings…'), 'settings', 'CmdOrCtrl+,'),
        { type: 'separator' },
        { role: 'quit', label: t('E&xit') },
      ],
    },
    {
      label: t('&Reading'),
      submenu: [
        // Off until a book with both text and narration is open.
        { id: 'windows-voice', type: 'checkbox', label: t('&Windows voice instead of narration'), accelerator: 'CmdOrCtrl+Shift+V', enabled: false, click: send('windows-voice') },
        { type: 'separator' },
        item(t('&Faster'), 'faster', 'CmdOrCtrl+]'),
        item(t('&Slower'), 'slower', 'CmdOrCtrl+['),
      ],
    },
    {
      label: t('&Playback'),
      submenu: [
        item(t('&Play or pause'), 'toggle-play', 'CmdOrCtrl+Space'),
        { type: 'separator' },
        item(t('&Next phrase'), 'next-phrase', 'Alt+Right'),
        item(t('P&revious phrase'), 'prev-phrase', 'Alt+Left'),
        // Shown here but handled by the page (see renderer.ts), so in the book's text box in
        // screen reader mode they are left to the screen reader's own sentence commands.
        // Alt+Down and Alt+Up work too, when the screen reader leaves them (see renderer.ts).
        { ...item(t('Next &heading'), 'next-heading', 'Alt+Shift+Down'), registerAccelerator: false },
        { ...item(t('Previous h&eading'), 'prev-heading', 'Alt+Shift+Up'), registerAccelerator: false },
        item(t('Next pa&ge'), 'next-page', 'Alt+PageDown'),
        item(t('Previous pag&e'), 'prev-page', 'Alt+PageUp'),
        item(t('Next se&ction'), 'next-section', 'CmdOrCtrl+PageDown'),
        item(t('Previous sec&tion'), 'prev-section', 'CmdOrCtrl+PageUp'),
        item(t('&Go to page…'), 'goto-page', 'CmdOrCtrl+G'),
        { type: 'separator' },
        item(t('Skip &back'), 'skip-back', 'Alt+Shift+Left'),
        item(t('Skip &forward'), 'skip-forward', 'Alt+Shift+Right'),
        item(t('Go to t&ime or percentage…'), 'goto-time', 'CmdOrCtrl+Shift+G'),
        item(t('Step &out of table, list or note'), 'step-out', 'CmdOrCtrl+Shift+E'),
        item(t('Read &selected text'), 'read-selection', 'CmdOrCtrl+Shift+Space'),
        { type: 'separator' },
        item(t('Sleep ti&mer…'), 'sleep-timer', 'CmdOrCtrl+Shift+S'),
      ],
    },
    {
      label: t('&Navigate'),
      submenu: [
        item(t('&Table of contents'), 'focus-toc', 'CmdOrCtrl+T'),
        item(t('Book &text'), 'focus-text', 'CmdOrCtrl+E'),
        item(t('&Where am I?…'), 'where-am-i', 'CmdOrCtrl+I'),
        { type: 'separator' },
        // Handled by the page (see renderer.ts), so Backspace still deletes in search boxes.
        { ...item(t('Go &back'), 'go-back', 'Backspace'), registerAccelerator: false },
        { ...item(t('Go &forward'), 'go-forward', 'Shift+Backspace'), registerAccelerator: false },
        item(t('&Add bookmark…'), 'add-bookmark', 'CmdOrCtrl+D'),
        item(t('Book&marks…'), 'bookmarks', 'CmdOrCtrl+Shift+B'),
        { type: 'separator' },
        item(t('Add highlight or &note…'), 'add-highlight', 'CmdOrCtrl+H'),
        item(t('Highlights and n&otes…'), 'highlights', 'CmdOrCtrl+Shift+H'),
        item(t('Ne&xt highlight'), 'next-highlight', 'F8'),
        item(t('Previo&us highlight'), 'prev-highlight', 'Shift+F8'),
        { type: 'separator' },
        {
          label: t('Heading &depth'),
          submenu: [
            radio('level-0', t('&All levels'), 'level-0'),
            radio('level-1', t('Level &1 only'), 'level-1'),
            ...[2, 3, 4, 5, 6].map((n) => radio(`level-${n}`, t('Levels 1 to &{n}', { n }), `level-${n}` as Command)),
          ],
        },
      ],
    },
    {
      label: t('&View'),
      submenu: [
        { id: 'sr-mode', type: 'checkbox', label: t('&Screen reader mode'), accelerator: 'CmdOrCtrl+Shift+R', click: send('sr-mode') },
        item(t('eBraille: switch &braille or print text'), 'braille-print', 'CmdOrCtrl+Shift+T'),
        { id: 'show-highlights', type: 'checkbox', label: t('Show &highlights'), checked: true, click: send('show-highlights') },
        {
          label: t('App &theme'),
          submenu: [themeItem('system', t('&Same as Windows')), themeItem('light', t('&Light')), themeItem('dark', t('&Dark'))],
        },
        { type: 'separator' },
        { role: 'zoomIn', label: t('Zoom &in') },
        { role: 'zoomOut', label: t('Zoom &out') },
        { role: 'resetZoom', label: t('&Actual size') },
        ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' } as MenuItemConstructorOptions]),
      ],
    },
    {
      label: t('&Help'),
      submenu: [
        item(t('&User guide'), 'user-guide'),
        item(t('&Reading commands'), 'help', 'F1'),
        { type: 'separator' },
        { label: t('Report a &problem…'), click: () => void shell.openExternal('https://github.com/anubhav9001/ableread/issues/new/choose') },
        { label: t('Pri&vacy policy'), click: () => void shell.openExternal('https://github.com/anubhav9001/ableread/blob/main/docs/privacy-policy.md') },
        ...(log.enabled
          // The Microsoft Store version's data can be in a folder of its own, which File Explorer finds only by its real path.
          ? [{ label: t('Open &log folder'), click: () => void shell.openPath(realpathSync.native(log.dir)) } as MenuItemConstructorOptions]
          : []),
        item(t('&About AbleRead'), 'about'),
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// The menu bar is drawn inside the window (see menu-bar.ts) so it behaves like a Windows menu
// with the keyboard: arrow keys only, and Escape steps back one level. The application menu
// stays set, hidden, so its shortcut keys keep working; the window asks it for its items.
const ROLE_KEYS: Record<string, string> = { zoomin: 'Ctrl+Plus', zoomout: 'Ctrl+Minus', resetzoom: 'Ctrl+0', toggledevtools: 'Ctrl+Shift+I' };

function describe(items: MenuItem[], prefix: string): MenuEntry[] {
  return items.map((it, i) => {
    const path = prefix ? `${prefix}.${i}` : String(i);
    const role = (it.role ?? '').toLowerCase();
    return {
      path,
      type: it.type === 'submenu' || it.submenu ? 'submenu' : it.type === 'checkbox' || it.type === 'radio' || it.type === 'separator' ? it.type : 'normal',
      label: it.label,
      accelerator: String(it.accelerator ?? ROLE_KEYS[role] ?? '').replace(/CmdOrCtrl|CommandOrControl/, 'Ctrl').replace(/\+-$/, '+Minus'),
      enabled: it.enabled,
      checked: it.checked,
      submenu: it.submenu ? describe(it.submenu.items, path) : undefined,
    };
  });
}

ipcMain.on('log', (_event, level: 'info' | 'warn' | 'error', message: string) => log.write(level, 'window', String(message)));

ipcMain.handle('menu-entries', () => describe(Menu.getApplicationMenu()?.items ?? [], ''));

// ---- screen reader mode's native text box (see native-box.ts) ----

let nativeBox: NativeBox | undefined;

/** Menu items by their accelerator, in NativeBox's spelling ("ctrl+shift+r"), for keys pressed in the native box. */
function menuAccelerator(accelerator: string): (() => void) | undefined {
  if (!accelerator) return undefined;
  const find = (items: MenuItem[]): MenuItem | undefined => {
    for (const it of items) {
      if (it.submenu) {
        const inner = find(it.submenu.items);
        if (inner) return inner;
      } else if (it.accelerator && it.enabled && it.registerAccelerator !== false) {
        const parts = String(it.accelerator).toLowerCase().replace(/cmdorctrl|commandorcontrol/, 'ctrl').split('+');
        const key = parts.pop()!;
        const spelled = [parts.includes('ctrl') && 'ctrl', parts.includes('alt') && 'alt', parts.includes('shift') && 'shift', key].filter(Boolean).join('+');
        if (spelled === accelerator) return it;
      }
    }
    return undefined;
  };
  const item = find(Menu.getApplicationMenu()?.items ?? []);
  if (!item || !window) return undefined;
  return () => {
    log.info('native', `Shortcut ${accelerator}: ${item.label.replace(/&/g, '')}`);
    // The page gets the keyboard first, so a command that moves focus there can; focus on the
    // placeholder (the book text) comes back to the box (see native-host.ts).
    toPage();
    item.click(undefined, window, window?.webContents);
    // A command that leaves focus where it was (Faster, Slower, the eBraille switch…) gave no
    // focus event, so the keyboard stayed with the page and the arrow keys stopped moving through
    // the book. Unless the command moved focus or opened a dialog, the box gets it back.
    setTimeout(() => {
      if (!window || !nativeBox?.shown || nativeBox.hasKeyboard) return;
      window.webContents
        .executeJavaScript("document.activeElement?.id === 'ui-plain-native' && !document.querySelector('dialog[open]')")
        .then((stay: boolean) => {
          if (stay && nativeBox?.shown && !nativeBox.hasKeyboard && window?.isFocused()) {
            log.info('native', 'Keyboard back to the box after the shortcut');
            nativeBox.focus();
          }
        })
        .catch(() => undefined);
    }, 250);
  };
}

/**
 * Puts the keyboard back in the native box, shortly, when the box should have it and the page took
 * it on its own. Tab, the menu bar, shortcuts and clicks say first that the page should have it.
 */
function backToBox(): void {
  if (!nativeBox?.wanted) return;
  setTimeout(() => {
    if (nativeBox?.wanted && nativeBox.shown && !nativeBox.hasKeyboard && window?.isFocused()) {
      log.info('native', 'Keyboard back to the box');
      nativeBox.focus();
    }
  }, 120);
}

/** Moves the keyboard from the native box to the page. */
function toPage(): void {
  nativeBox?.release();
  window?.webContents.focus();
}

function ensureNativeBox(): NativeBox | undefined {
  if (nativeBox || !window) return nativeBox;
  const send = (channel: string, ...args: unknown[]) => window?.webContents.send(channel, ...args);
  nativeBox = NativeBox.create(
    window,
    {
      caret: (offset) => send('native-caret', offset),
      key: (key) => send('native-key', key),
      tab: (shift) => {
        toPage();
        send('native-tab', shift);
      },
      menu: (letter) => {
        toPage();
        send('native-menu', letter ?? null);
      },
      swipe: (direction) => send('native-swipe', direction),
      focus: (focused) => {
        send('native-focused', focused);
        // Chromium sometimes takes the keyboard for its page without anyone asking (closing a
        // dialog, coming back to the window): give it back to the box if that's where it was.
        if (!focused) backToBox();
      },
    },
    menuAccelerator,
    log,
  );
  if (nativeBox) nativeBox.narrator = !!narrator;
  return nativeBox;
}

ipcMain.handle('native-available', () => !!ensureNativeBox());
ipcMain.handle('native-text', (_e, text: string, rtl?: [number, number][]) => {
  const t0 = Date.now();
  ensureNativeBox()?.setText(text, rtl);
  log.info('native', `Text set: ${text.length} characters in ${Date.now() - t0} ms`);
});
ipcMain.on('native-set-caret', (_e, offset: number) => nativeBox?.setCaret(offset));
ipcMain.handle('native-selection', () => nativeBox?.selection ?? { start: 0, end: 0 });
ipcMain.on('native-layout', (_e, visible: boolean, x: number, y: number, w: number, h: number) => nativeBox?.layout(visible, x, y, w, h));
ipcMain.on('native-style', (_e, fg: string, bg: string, face: string, px: number) =>
  nativeBox?.style(fg, bg, face, px * 0.75 * (window?.webContents.getZoomFactor() ?? 1)),
);
ipcMain.on('native-focus', () => nativeBox?.focus());
// NVDA reads nothing the native box or the page sends while the box has the keyboard (issue 7),
// so Reader's messages go straight to NVDA when it runs. False otherwise: the page then uses its
// live region. (Narrator reads none of these either, nor UI Automation notifications as Paperback
// sends them, from a window inside Chromium's, of its own, or inside the box; see
// NativeBox.arriveByKey for what it does follow.)
let nvda: Nvda | undefined | null = null;
ipcMain.handle('native-say', (_e, message: string) => {
  if (nvda === null) nvda = Nvda.create(log);
  return nvda?.say(message) ?? false;
});
ipcMain.on('focus-page', (_e, why?: string) => {
  if (!nativeBox) return;
  log.info('native', `Page takes the keyboard (${why ?? 'focus moved'})`);
  toPage();
});

ipcMain.on('menu-run', (_event, path: string) => {
  let items = Menu.getApplicationMenu()?.items ?? [];
  let found: MenuItem | undefined;
  for (const i of path.split('.').map(Number)) {
    found = items[i];
    items = found?.submenu?.items ?? [];
  }
  log.info('menu', `${(found?.label ?? path).replace(/&/g, '')}`);
  if (found && found.enabled && window) found.click(undefined, window, window.webContents);
});

function createWindow(): void {
  window = new BrowserWindow({
    width: 1200,
    height: 800,
    // Shown once the page has painted, in the page's own colour, so there is no blank white flash.
    show: false,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0e1630' : '#f4f6fb',
    title: 'AbleRead',
    autoHideMenuBar: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Keep narration running when the window is minimised or in the background.
      backgroundThrottling: false,
    },
  });
  // Links inside books must never replace the reader page or open new windows.
  // The window draws its own menu bar; the application menu stays for its shortcut keys.
  window.setMenuBarVisibility(false);
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  // Errors and warnings from the page, and the page crashing or hanging, go to the log too.
  window.webContents.on('console-message', (event) => {
    if (event.level === 'warning' || event.level === 'error') log.write(event.level === 'error' ? 'error' : 'warn', 'console', `${event.message} (${path.basename(event.sourceId || '')}:${event.lineNumber})`);
  });
  window.webContents.on('render-process-gone', (_e, details) => log.error('window', `Page process gone: ${details.reason} (exit ${details.exitCode})`));
  window.on('unresponsive', () => log.error('window', 'The window stopped responding.'));
  window.on('responsive', () => log.info('window', 'The window is responding again.'));
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  if (smoke || process.env.READER_MUTE === '1') window.webContents.setAudioMuted(true);
  if (!smoke) window.once('ready-to-show', () => window?.show());
  // Coming back to the window: the native box gets the keyboard back if it had it.
  // Coming back to the window, Chromium gives its page the keyboard: hand it back to the native
  // box if the box had it (a click on the page says otherwise first; see renderer.ts).
  window.on('focus', backToBox);
  window.webContents.on('focus', backToBox);
  window.on('closed', () => {
    nativeBox?.destroy();
    nativeBox = undefined;
  });
  window.loadURL('reader://app/index.html');
}

/** Opens a book, or says in a Windows message box why it can't be opened (null then). */
async function loadOrTell(file: string): Promise<BookInfo | null> {
  try {
    return await loadNew(file);
  } catch (err) {
    if (smoke) app.exit(2);
    else dialog.showErrorBox(t('Could not open book'), err instanceof Error ? err.message : String(err));
    return null;
  }
}

ipcMain.handle('open-book-dialog', async () => {
  const result = await dialog.showOpenDialog(window!, {
    title: t('Open book'),
    properties: ['openFile'],
    filters: [
      { name: t('Books (EPUB, DAISY, eBraille)'), extensions: ['epub', 'ebrl', 'zip', 'html', 'htm', 'opf'] },
      { name: t('All files'), extensions: ['*'] },
    ],
  });
  const file = result.filePaths[0];
  if (result.canceled || !file) return null;
  return loadOrTell(file);
});

ipcMain.handle('open-sample-book', () =>
  loadOrTell(
    app.isPackaged
      ? path.join(process.resourcesPath, 'samples', 'sample-daisy202.zip')
      : path.join(app.getAppPath(), 'samples', 'sample-daisy202.zip'),
  ),
);

ipcMain.handle('open-user-guide', () => loadOrTell(userGuideFile()));

ipcMain.handle('app-version', () => app.getVersion());

// The app's language (issue #27): "auto" follows Windows' display language. Kept by the main
// process, which needs it for the menus before the window has loaded.
const languageFile = () => path.join(app.getPath('userData'), 'language.json');
let languageChoice = 'auto';
function loadLanguage(): void {
  try {
    languageChoice = String(JSON.parse(readFileSync(languageFile(), 'utf8')).choice ?? 'auto');
  } catch {
    languageChoice = 'auto';
  }
  setLanguage(resolveLanguage(languageChoice, app.getPreferredSystemLanguages()));
}
const languageInfo = (): LanguageInfo => ({ choice: languageChoice, language: language(), available: availableLanguages() });
ipcMain.handle('language-get', () => languageInfo());
ipcMain.handle('language-set', (_event, choice: string) => {
  languageChoice = String(choice || 'auto');
  try {
    writeFileSync(languageFile(), JSON.stringify({ choice: languageChoice }));
  } catch (err) {
    log.write('warn', 'app', `Language not saved: ${err}`);
  }
  setLanguage(resolveLanguage(languageChoice, app.getPreferredSystemLanguages()));
  log.info('app', `Language: ${languageChoice} (${language()})`);
  buildMenu();
  return languageInfo();
});

// The app's theme: "system" follows Windows; light and dark hold whatever Windows uses. Kept by the
// main process, so the window opens in the right colours. The page follows prefers-color-scheme,
// which nativeTheme.themeSource decides.
const themeFile = () => path.join(app.getPath('userData'), 'theme.json');
const asTheme = (value: unknown): AppTheme => (value === 'light' || value === 'dark' ? value : 'system');
function loadTheme(): void {
  try {
    nativeTheme.themeSource = asTheme(JSON.parse(readFileSync(themeFile(), 'utf8')).choice);
  } catch {
    nativeTheme.themeSource = 'system';
  }
}
function setTheme(choice: AppTheme): void {
  nativeTheme.themeSource = choice;
  try {
    writeFileSync(themeFile(), JSON.stringify({ choice }));
  } catch (err) {
    log.write('warn', 'app', `Theme not saved: ${err}`);
  }
  log.info('app', `Theme: ${choice}`);
  const entry = Menu.getApplicationMenu()?.getMenuItemById(`theme-${choice}`);
  if (entry) entry.checked = true;
}
ipcMain.handle('theme-get', () => nativeTheme.themeSource);
ipcMain.handle('theme-set', (_event, choice: unknown) => setTheme(asTheme(choice)));

ipcMain.handle('initial-book', () => (initialPath ? loadOrTell(path.resolve(initialPath)) : null));

ipcMain.on('voice-choice-changed', (_event, state: VoiceChoice) => {
  const entry = Menu.getApplicationMenu()?.getMenuItemById('windows-voice');
  if (!entry) return;
  entry.enabled = state.available;
  entry.checked = state.on;
});

ipcMain.on('heading-depth-changed', (_event, level: number) => {
  const entry = Menu.getApplicationMenu()?.getMenuItemById(`level-${level}`);
  if (entry) entry.checked = true;
});

ipcMain.on('sr-mode-changed', (_event, on: boolean) => {
  const entry = Menu.getApplicationMenu()?.getMenuItemById('sr-mode');
  if (entry) entry.checked = on;
});

ipcMain.on('highlights-shown-changed', (_event, on: boolean) => {
  const entry = Menu.getApplicationMenu()?.getMenuItemById('show-highlights');
  if (entry) entry.checked = on;
});

ipcMain.handle('save-export', async (_event, name: string, html: string, text: string) => {
  const result = await dialog.showSaveDialog(window!, {
    title: t('Export highlights and notes'),
    defaultPath: path.join(app.getPath('documents'), `${String(name).replace(/[\\/:*?"<>|]+/g, ' ').trim() || t('Highlights')}.html`),
    filters: [
      { name: t('Web page (opens in a browser or Word)'), extensions: ['html'] },
      { name: t('Text file'), extensions: ['txt'] },
    ],
  });
  if (result.canceled || !result.filePath) return null;
  const file = result.filePath;
  const asText = /\.txt$/i.test(file);
  // A byte order mark, so Notepad and Word read Hindi and other scripts correctly.
  await writeFile(file, `\ufeff${asText ? String(text) : String(html)}`, 'utf8');
  log.info('highlights', `Exported to ${path.basename(file)}`);
  return file;
});

ipcMain.on('book-ready', () => {
  if (smoke) void runSmokeTest();
});

/** Opens the book hidden and muted, plays it for a moment, and checks the reader moved through the narration. */
async function runSmokeTest(): Promise<void> {
  const run = (js: string) => window!.webContents.executeJavaScript(js);
  const before = await run('readerDebug.state()');
  await run("readerDebug.command('toggle-play')");
  await new Promise((r) => setTimeout(r, 4000));
  const playing = await run('readerDebug.state()');
  await run("readerDebug.command('next-heading')");
  await new Promise((r) => setTimeout(r, 500));
  const afterHeading = await run('readerDebug.state()');
  console.log(JSON.stringify({ before, playing, afterHeading }, null, 2));
  const ok = playing.clipIndex > before.clipIndex && afterHeading.heading !== playing.heading;
  console.log(ok ? 'SMOKE TEST PASSED' : 'SMOKE TEST FAILED');
  app.exit(ok ? 0 : 1);
}

/**
 * Tells the window whether Narrator is running (checked every few seconds), because the
 * screen reader mode text box is kept smaller for Narrator (see plain-reader.ts).
 */
let narrator: boolean | undefined;
function watchNarrator(): void {
  if (process.platform !== 'win32' || smoke) return;
  const check = () =>
    execFile('tasklist', ['/FI', 'IMAGENAME eq Narrator.exe', '/NH', '/FO', 'CSV'], { windowsHide: true }, (err, out) => {
      // READER_FAKE_NARRATOR=1 lets tests try the Narrator-sized box without Narrator.
      const running = process.env.READER_FAKE_NARRATOR === '1' || (!err && /narrator\.exe/i.test(out));
      if (running === narrator) return;
      narrator = running;
      if (nativeBox) nativeBox.narrator = running;
      log.info('app', `Narrator ${running ? 'is running' : 'is not running'}`);
      window?.webContents.send('narrator', running);
    });
  check();
  setInterval(check, 4000);
}

ipcMain.handle('narrator-running', () => narrator ?? false);
// Chromium writes localStorage (settings, places, bookmarks) to disk only now and then, so
// changes made just before Reader was closed by force, as an installer does when updating it,
// were lost: testers found their settings back as they were. The page asks for this after each
// change (renderer/keep-saved.ts).
ipcMain.on('flush-storage', (event) => event.sender.session.flushStorageData());

app.whenReady().then(() => {
  log.start(app.getVersion(), process.versions);
  watchNarrator();
  library = new Library(path.join(app.getPath('userData'), 'library.json'), booksDir(), path.join(app.getPath('userData'), 'covers'));
  registerProtocol();
  loadLanguage();
  loadTheme();
  buildMenu();
  createWindow();
  // Once AbleRead has started, so that it opens as quickly as before.
  if (!smoke) {
    setTimeout(() => {
      void library?.findKinds(
        async (file) => openPublication(await openContainer(file), xmldomPlatform),
        (id, format, kind) => window?.webContents.send('book-kind', id, format, kind),
      );
    }, 3000);
  }
});

app.on('window-all-closed', () => {
  log.info('app', 'AbleRead closed.');
  app.quit();
});
