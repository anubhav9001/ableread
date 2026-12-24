import {
  BOOK_LIMITS,
  BookLimitError,
  SUGAMYA_ACCOUNT_API,
  isSugamyaAuthFailure,
  sugamyaDownloadLink,
  parseSugamyaMessage,
  parseSugamyaRequests,
  parseSugamyaUser,
  parseSugamyaBooks,
  parseSugamyaContact,
  sugamyaAccountFields,
  sugamyaAuthorization,
  sugamyaFormatId,
  isSugamyaRequestAccepted,
  sugamyaAskedToKeep,
  sugamyaRequestsWithState,
  type SugamyaAccountCall,
  type SugamyaAsked,
  type SugamyaRequest,
  type SugamyaBook,
  type SugamyaContact,
  type SugamyaPage,
} from '@ableread/engine';
import { xmldomPlatform } from '@ableread/engine/xmldom';
import { t } from '../shared/i18n';
import { net, safeStorage } from 'electron';
import { createWriteStream } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { AppLog } from './log';

/** Download requests per page, and the most pages Reader fetches (1,000 requests). */
const REQUEST_PAGE = 50;
const REQUEST_PAGES_MAX = 20;

/** The reader's Sugamya Pustakalaya account, as the page sees it (never the password). */
export interface SugamyaAccountInfo {
  user: string;
  name: string;
}

interface Saved {
  user: string;
  name: string;
  /** The password, encrypted with Windows' own data protection (safeStorage); base64. */
  password: string;
  /** Books asked for in AbleRead: the library's list has no date or book ID. */
  asked?: SugamyaAsked[];
}

/**
 * The reader's Sugamya Pustakalaya account: sign-in, download requests and downloads. The
 * library has no tokens, so every request carries the reader's user ID and password. The
 * password is kept encrypted with Windows' data protection (only this Windows user can read
 * it), never reaches the page and never goes in the log.
 */
export class SugamyaAccount {
  private saved: Saved | undefined;
  private password = '';

  constructor(
    private readonly file: string,
    private readonly key: string,
    private readonly log: AppLog,
    private readonly userAgent: string,
    /** Development only: a local stand-in for the library (READER_SUGAMYA_TEST_SERVER). */
    private readonly testServer = '',
  ) {}

  private get base(): string {
    return this.testServer || SUGAMYA_ACCOUNT_API;
  }

  async load(): Promise<void> {
    try {
      const saved = JSON.parse(await readFile(this.file, 'utf8')) as Saved;
      if (!saved.user || !saved.password || !safeStorage.isEncryptionAvailable()) return;
      this.password = safeStorage.decryptString(Buffer.from(saved.password, 'base64'));
      this.saved = saved;
    } catch {
      // No account saved yet, or it can't be read on this PC: the reader signs in again.
    }
  }

  info(): SugamyaAccountInfo | null {
    return this.saved ? { user: this.saved.user, name: this.saved.name } : null;
  }

  /** Checks the user ID and password with the library and keeps them. Returns the reader's name. */
  async signIn(user: string, password: string): Promise<SugamyaAccountInfo> {
    user = user.trim();
    if (!user || !password) throw new Error(t('Enter your user ID or email, and your password.'));
    const body = await this.post('getUserInfo', user, password);
    const reader = parseSugamyaUser(xmldomPlatform, body);
    if (!reader) throw new Error(parseSugamyaMessage(xmldomPlatform, body) ?? accountProblem('getUserInfo', 404));
    this.password = password;
    this.saved = {
      user,
      name: reader.name,
      password: safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(password).toString('base64') : '',
      asked: this.saved?.user === user ? this.saved.asked : undefined,
    };
    // Without Windows' data protection the password is kept for this session only.
    if (this.saved.password) await writeFile(this.file, JSON.stringify(this.saved));
    this.log.info('sugamya', `Signed in${this.saved.password ? '' : ' (password not saved: no data protection)'}.`);
    return { user, name: reader.name };
  }

  async signOut(): Promise<void> {
    this.saved = undefined;
    this.password = '';
    await rm(this.file, { force: true });
    this.log.info('sugamya', 'Signed out.');
  }

  /** Asks the library for a book; returns the library's reply, to show the reader. */
  async requestBook(bookId: string, format: string, title = ''): Promise<string> {
    const formatId = sugamyaFormatId(format);
    if (!formatId) throw new Error(t("AbleRead doesn't know Sugamya Pustakalaya's format \"{format}\", so it can't ask for this book.", { format }));
    const body = await this.post('raiseBookDownloadRequest', undefined, undefined, sugamyaAccountFields('raiseBookDownloadRequest', { bookId, formatId }));
    const message = parseSugamyaMessage(xmldomPlatform, body);
    this.log.info('sugamya', `Requested book ${bookId} (format ${formatId}): ${message ?? 'no message'}`);
    if (!message) throw new Error(t("Sugamya Pustakalaya didn't confirm the request. Check My download requests, or try again later."));
    if (title && this.saved && isSugamyaRequestAccepted(message)) {
      const now = Date.now();
      this.saved.asked = sugamyaAskedToKeep([...(this.saved.asked ?? []), { title, format, bookId, at: now }], now);
      if (this.saved.password) await writeFile(this.file, JSON.stringify(this.saved)).catch(() => undefined);
    }
    return message;
  }

  /** The reader's download requests, newest as the library lists them. */
  async requests(): Promise<SugamyaRequest[]> {
    // Every page, not just the first: the library sends REQUEST_PAGE at a time and says how
    // many there are in all (total-results).
    const all: SugamyaRequest[] = [];
    let total = 0;
    let pages = 0;
    let stopped = '';
    for (let page = 1; page <= REQUEST_PAGES_MAX; page++) {
      const body = await this.post('fetchUserDownloadRequests', undefined, undefined, sugamyaAccountFields('fetchUserDownloadRequests', { page, limit: REQUEST_PAGE }));
      const result = parseSugamyaRequests(xmldomPlatform, body);
      pages = page;
      total = result.total;
      if (!result.items.length) break;
      // A library that ignored the page number would send page 1 again: stop rather than repeat it.
      const first = result.items[0]!;
      if (page > 1 && all.some((r) => r.title === first.title && r.format === first.format && r.url === first.url)) {
        stopped = `; page ${page} repeated an earlier page, so AbleRead stopped`;
        break;
      }
      all.push(...result.items);
      // A short page is the last. Without total-results the parser reports the page's own count,
      // so a full page then means "maybe more" and Reader asks for the next one.
      if (result.items.length < REQUEST_PAGE || (total !== result.items.length && all.length >= total)) break;
      if (page === REQUEST_PAGES_MAX) stopped = `; stopped after ${REQUEST_PAGES_MAX} pages`;
    }
    this.log.info('sugamya', `Download requests: ${all.length} of ${total} in ${pages} page${pages === 1 ? '' : 's'} (${all.filter((r) => r.ready).length} ready)${stopped}.`);
    return sugamyaRequestsWithState(all, this.saved?.asked ?? [], Date.now());
  }

  /** A page of the books the reader has downloaded from the library (getUserHistory), newest first as the library lists them. */
  async history(page: number): Promise<SugamyaPage<SugamyaBook>> {
    const body = await this.post('getUserHistory', undefined, undefined, sugamyaAccountFields('getUserHistory', { page, limit: 20 }));
    const result = parseSugamyaBooks(xmldomPlatform, body, true);
    const withId = result.items.filter((b) => b.id).length;
    this.log.info('sugamya', `Download history page ${page}: ${result.items.length} of ${result.total} (${withId} with a book ID)${result.message ? `, "${result.message}"` : ''}.`);
    return result;
  }

  /** How the library tells the reader a book is ready: sms, email or both (null when it doesn't say). */
  async contact(): Promise<SugamyaContact | null> {
    const body = await this.post('getUserPreferenceList');
    const value = parseSugamyaContact(xmldomPlatform, body) ?? null;
    this.log.info('sugamya', `Communication preference: ${value ?? 'not given'}.`);
    return value;
  }

  /** Changes how the library tells the reader a book is ready; returns the library's reply. */
  async setContact(contact: SugamyaContact): Promise<string> {
    if (!['sms', 'email', 'both'].includes(contact)) throw new Error('Unknown communication preference.');
    const body = await this.post('updateUserPreference', undefined, undefined, sugamyaAccountFields('updateUserPreference', { contact }));
    const message = parseSugamyaMessage(xmldomPlatform, body);
    if (!message) throw new Error(t("Sugamya Pustakalaya didn't confirm the change. Try again later."));
    return message;
  }

  /** Downloads a ready book into `dir`, reporting progress (bytes so far, and the total or 0 when unknown). */
  async download(
    url: string,
    title: string,
    dir: string,
    progress: (received: number, total: number) => void,
    cancelled: AbortSignal,
  ): Promise<string> {
    const local = !!this.testServer && url.startsWith(this.testServer + '/');
    const link = local ? { url: new URL(url).href, shape: 'test server' } : sugamyaDownloadLink(url);
    if ('problem' in link) {
      this.log.write('warn', 'sugamya', `Download link refused: ${link.shape}`);
      throw new Error(linkProblem(link.problem));
    }
    this.log.info('sugamya', `Download link: ${link.shape}`);
    url = link.url;
    const init = { headers: { authorization: this.authorization(), 'user-agent': this.userAgent }, signal: cancelled };
    let response: globalThis.Response;
    try {
      response = await net.fetch(url, init);
    } catch (err) {
      if (cancelled.aborted) throw err;
      // The library sometimes sends its file name twice (two Content-Disposition headers), which
      // Chromium refuses outright (net::ERR_RESPONSE_HEADERS_MULTIPLE_CONTENT_DISPOSITION). Node's
      // own fetch accepts it, so the download is tried again that way. Chromium stays the first
      // choice: it follows Windows' proxy settings.
      const why = err instanceof Error ? err.message : String(err);
      if (!/ERR_RESPONSE_HEADERS_MULTIPLE/i.test(why)) {
        this.log.write('warn', 'sugamya', `Download failed: ${why}`);
        throw new Error(t('Could not reach Sugamya Pustakalaya. Check the internet connection and try again.'));
      }
      this.log.info('sugamya', `Download: ${why.replace(/^.*?(net::\S+).*$/s, '$1')}; trying again without Chromium.`);
      response = await fetch(url, init);
    }
    if (!response.ok || !response.body) {
      this.log.write('warn', 'sugamya', `Download failed: HTTP ${response.status}.`);
      throw new Error(
        response.status === 404 || response.status === 410
          ? t('This download link has expired (links last 7 days). Ask for the book again.')
          : accountProblem('fetchUserDownloadRequests', response.status),
      );
    }
    const total = Number(response.headers.get('content-length')) || 0;
    const type = response.headers.get('content-type') ?? '';
    const ext = /epub/i.test(type) || /\.epub$/i.test(new URL(url).pathname) ? '.epub' : '.zip';
    await mkdir(dir, { recursive: true });
    const safeTitle = title.replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 80) || 'book';
    const file = path.join(dir, `${safeTitle} ${Date.now()}${ext}`);
    let received = 0;
    const body = Readable.fromWeb(response.body as import('node:stream/web').ReadableStream);
    body.on('data', (chunk: Buffer) => {
      received += chunk.length;
      if (Math.max(received, total) > BOOK_LIMITS.archiveBytes) body.destroy(new BookLimitError('download'));
      else progress(received, total);
    });
    try {
      await pipeline(body, createWriteStream(file), { signal: cancelled });
    } catch (err) {
      await rm(file, { force: true });
      if (cancelled.aborted) throw err;
      if (err instanceof BookLimitError) throw new Error(t('This book is too large for AbleRead to open safely.'));
      this.log.write('warn', 'sugamya', `Download interrupted after ${received} bytes: ${err instanceof Error ? err.message : String(err)}`);
      throw new Error(t('The download was interrupted. Check the internet connection and try again.'));
    }
    this.log.info('sugamya', `Downloaded ${received} bytes (${ext}).`);
    return file;
  }

  private authorization(user = this.saved?.user ?? '', password = this.password): string {
    if (!user || !password) throw new Error(t('Sign in to Sugamya Pustakalaya first.'));
    return sugamyaAuthorization(user, password);
  }

  /**
   * An account request: POST with the reader's Authorization header, and the app's key and
   * the call's fields both as form fields and as headers. The guide lists them all as
   * "name : value", like the Authorization header, without saying where they go; the key works
   * either way, but asking for a book with them in the form only gave the library's error page.
   */
  private async post(call: SugamyaAccountCall, user?: string, password?: string, fields: Record<string, string> = {}): Promise<string> {
    if (!this.key) throw new Error(t("Sugamya Pustakalaya isn't set up in this copy of AbleRead."));
    const form = new URLSearchParams({ ...fields, strapikey: this.key });
    let response: globalThis.Response;
    try {
      response = await net.fetch(`${this.base}/${call}`, {
        method: 'POST',
        headers: {
          authorization: this.authorization(user, password),
          ...fields,
          strapikey: this.key,
          'content-type': 'application/x-www-form-urlencoded',
          accept: 'application/xml',
          'user-agent': this.userAgent,
        },
        body: form.toString(),
        signal: AbortSignal.timeout(30000),
      });
    } catch {
      throw new Error(t('Could not reach Sugamya Pustakalaya. Check the internet connection and try again.'));
    }
    const body = await response.text();
    // The library's replies are new to Reader: record what came back (never the request).
    const message = parseSugamyaMessage(xmldomPlatform, body);
    const sent = Object.entries(fields).map(([k, v]) => `${k}=${v}`).join(' ');
    this.log.info('sugamya', `${call}${sent ? ` (${sent})` : ''}: HTTP ${response.status}, ${/<nalp[\s>]/.test(body) ? 'XML' : 'not XML'}${message ? `, "${message}"` : ''}.`);
    if (isSugamyaAuthFailure(message)) throw new Error(wrongPassword());
    if (!response.ok || !/<nalp[\s>]/.test(body)) throw new Error(accountProblem(call, response.status));
    return body;
  }
}

/** The engine's SUGAMYA_WRONG_PASSWORD, in the app's language. */
function wrongPassword(): string {
  return t("Sugamya Pustakalaya didn't accept this user ID or password. Check them, or reset your password on the Sugamya Pustakalaya website.");
}

/** What to tell the reader when an account call fails (the engine's sugamyaAccountProblem), in the app's language. */
function accountProblem(call: SugamyaAccountCall, status: number): string {
  if (status === 401 || status === 403) return wrongPassword();
  if (call === 'getUserInfo') {
    return status === 404
      ? t("Sugamya Pustakalaya didn't recognise this user ID or email. Check it and try again.")
      : t("Sugamya Pustakalaya couldn't sign you in right now (error {status}). Try again later.", { status });
  }
  if (call === 'raiseBookDownloadRequest') {
    return t("Sugamya Pustakalaya couldn't take the request for this book (error {status}). Try again later, or ask for it on the Sugamya Pustakalaya website.", {
      status,
    });
  }
  return t("Sugamya Pustakalaya couldn't do this right now (error {status}). Try again later.", { status });
}

/** A download link's problem (the engine's sugamyaDownloadLink words), in the app's language. */
function linkProblem(problem: string): string {
  if (problem.startsWith('Sugamya Pustakalaya has not given a download link')) {
    return t('Sugamya Pustakalaya has not given a download link for this book yet. Try again later.');
  }
  if (problem.startsWith('Sugamya Pustakalaya gave an FTP link')) {
    return t(
      "Sugamya Pustakalaya gave an FTP link for this book, which AbleRead can't download. Download it on the Sugamya Pustakalaya website, then open it in AbleRead.",
    );
  }
  if (problem.startsWith("This download link isn't on Sugamya Pustakalaya's own website")) {
    return t(
      "This download link isn't on Sugamya Pustakalaya's own website, so AbleRead won't send your password to it. Download the book on the Sugamya Pustakalaya website, then open it in AbleRead.",
    );
  }
  return problem;
}
