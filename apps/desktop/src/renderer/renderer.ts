import {
  BRAILLE_NOT_SPOKEN,
  NarrationTimeline,
  SKIP_SECONDS,
  SLEEP_TIMER_MINUTES,
  currentHeading,
  currentPage,
  defaultReadingMode,
  findPage,
  flattenToc,
  fractionThrough,
  parseGoTo,
  placeAtFraction,
  sectionStarts,
  type GoToPlace,
  nextHeading,
  nextPage,
  previousHeading,
  previousPage,
  readingModes,
  voiceChoice,
  type AudioSource,
  type ModeOption,
  type NavItem,
  type PageTarget,
  type ReadingMode,
  type Resource,
  type TextRef,
  languageDirection,
} from '@ableread/engine';
import type { AppTheme, BookInfo, Command, LanguageInfo, ReaderApi } from '../shared/api';
import { language, setLanguage, t, tp } from '../shared/i18n';
import { translateDom } from './translate-dom';
import {
  blockAt,
  clearBrailleToPrint,
  DEFAULT_READ_ALOUD,
  blockLanguage,
  itemAt,
  setReadAloudOptions,
  type ReadAloudOptions,
  DocumentView,
  headingLevelOf as contentsHeadingLevel,
  pageMarkerLabel,
  prepareBrailleToPrint,
  setBookContents,
  showingBrailleAsPrint,
  showReading,
  spokenRange,
  spokenSpan,
  translateNavLabels,
  type SpokenText,
  anchorFromRange,
  clearMarks,
  KIND_NAMES,
  fillAnswers,
  watchAnswers,
  type Answers,
  type PlainItem,
  colourName,
  plainAnchor,
  plainRangeOf,
  showHighlights,
  watchGestures,
  type Gesture,
  type Highlight,
} from '@ableread/web-view';
import { Bookmarks, type Spot } from './bookmarks';
import { Highlights, type HighlightTarget } from './highlights';
import { CatalogBrowser } from './catalog-browser';
import { DownloadProgress } from './download-progress';
import { needsWords } from './search-button';
import { SugamyaBrowser } from './sugamya-browser';
import { bookCover } from './book-cover';
import { LibraryView } from './library-view';
import { MenuBar } from './menu-bar';
import { NativeHost } from './native-host';
import { openDialog } from './open-dialog';
import { makeRovingList } from './roving-list';
import { makeTabs } from './tabs';
import { log } from './log';
import { PlainReader } from './plain-reader';
import { RecordedPlayer } from './recorded-player';
import { SpeechPlayer } from './speech-player';
import { FORMAT_LABELS } from './book-kind';
import { bookInfoSections, showInfo, type InfoBook, type InfoSection } from './info-dialog';
import { DisplaySettingsView } from './display-settings';
import { keepSaved } from './keep-saved';
import { usePictureViewer } from './picture-viewer';
import { ReadingStats } from './reading-stats';
import { sayStatus, useSpeech } from './status-speech';

// The app's language first (issue #27), so everything below is built in it; then the window's
// own HTML is translated.
if (window.reader) setLanguage((await window.reader.getLanguage()).language);
translateDom();

declare global {
  interface Window {
    reader: ReaderApi;
    readerDebug: unknown;
  }
}

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const menuBar = window.reader ? new MenuBar($('ui-menubar'), window.reader) : undefined;
/** Screen reader mode's native Windows text box, once made (see chooseTextBox). */
let nativeHost: NativeHost | undefined;
const ui = {
  title: $('ui-title'),
  meta: $('ui-meta'),
  library: $<HTMLButtonElement>('ui-library'),
  open: $<HTMLButtonElement>('ui-open'),
  catalogs: $<HTMLButtonElement>('ui-catalogs'),
  play: $<HTMLButtonElement>('ui-play'),
  prevHeading: $<HTMLButtonElement>('ui-prev-heading'),
  prevPhrase: $<HTMLButtonElement>('ui-prev-phrase'),
  nextPhrase: $<HTMLButtonElement>('ui-next-phrase'),
  nextHeading: $<HTMLButtonElement>('ui-next-heading'),
  goto: $<HTMLButtonElement>('ui-goto'),
  speed: $<HTMLSelectElement>('ui-speed'),
  voiceToggle: $<HTMLInputElement>('ui-voice-choice'),
  srToggle: $<HTMLInputElement>('ui-sr-mode'),
  answerDialog: $<HTMLDialogElement>('ui-answer-dialog'),
  answerTitle: $('ui-answer-title'),
  answerText: $<HTMLInputElement>('ui-answer-text'),
  answerLong: $<HTMLTextAreaElement>('ui-answer-long'),
  answerChoice: $<HTMLSelectElement>('ui-answer-choice'),
  srBadge: $('ui-sr-badge'),
  toc: $('ui-toc'),
  tocTree: $('ui-toc-tree'),
  nowHeading: $('ui-now-heading-text'),
  nowPage: $('ui-now-page'),
  nowTime: $('ui-now-time'),
  text: $('ui-text'),
  plain: $<HTMLTextAreaElement>('ui-plain'),
  audioOnly: $('ui-audio-only'),
  start: $('ui-start'),
  home: $('ui-home'),
  homeBack: $<HTMLButtonElement>('ui-home-back'),
  player: $('ui-player'),
  place: $<HTMLInputElement>('ui-place'),
  placeStart: $('ui-place-start'),
  placeEnd: $('ui-place-end'),
  playerSpeed: $<HTMLSelectElement>('ui-player-speed'),
  status: $('ui-status'),
  gotoDialog: $<HTMLDialogElement>('ui-goto-dialog'),
  gotoTimeDialog: $<HTMLDialogElement>('ui-goto-time-dialog'),
  gotoTimeInput: $<HTMLInputElement>('ui-goto-time-input'),
  gotoTimeWhere: $('ui-goto-time-where'),
  sleepDialog: $<HTMLDialogElement>('ui-sleep-dialog'),
  sleepMinutes: $<HTMLSelectElement>('ui-sleep-minutes'),
  sleepStatus: $('ui-sleep-status'),
  gotoInput: $<HTMLInputElement>('ui-goto-input'),
};

const RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];
/** How a book is read, in the app's language (a function: words are looked up when said). */
function modeLabel(m: ReadingMode): string {
  if (m === 'text' && voiceChoice(modes)) return t('Text and audio, read by the Windows voice');
  return m === 'audio' ? t('Audio only') : m === 'textAudio' ? t('Text and audio') : t('Text only');
}

const bookUrl = (path: string) => `reader://book/${path.split('/').map(encodeURIComponent).join('/')}`;

let book: BookInfo | undefined;
let timeline = new NarrationTimeline([]);
let modes: ModeOption[] = [];
let mode: ReadingMode = 'text';
let clipIndex = 0;
const SETTINGS_KEY = 'settings';
interface Settings {
  rate: number;
  headingLevel: number;
  voice: string;
  tocDepth: number;
  toolbarText: boolean;
  /** Open the last book read when Reader starts, instead of My books. */
  openLast: boolean;
  /** Screen reader mode uses the native Windows text box (when available). */
  nativeBox: boolean;
  /** How the book's text looks (display-settings.ts); checked when read. */
  display?: unknown;
  /** eBraille books show as print text (translated back from braille); false shows the braille. */
  brailleAsPrint?: boolean;
  /** Seconds Skip back and Skip forward move recorded audio by. */
  skipSeconds: number;
  /** What is read aloud: page numbers, notes, sidebars, picture descriptions (speech-text.ts). */
  readAloud: ReadAloudOptions;
  /** Swipes on the book text, by touch screen or touchpad (issue #33). */
  gestures: boolean;
  /** What a swipe left or right moves by. */
  swipeBy: 'phrase' | 'page' | 'heading';
}
const settings: Settings = (() => {
  const defaults: Settings = {
    rate: 1,
    headingLevel: 0,
    voice: '',
    tocDepth: 0,
    // Labels next to the toolbar icons, so newcomers can tell the buttons apart; Settings can hide them.
    toolbarText: true,
    openLast: false,
    nativeBox: true,
    skipSeconds: 10,
    readAloud: DEFAULT_READ_ALOUD,
    gestures: true,
    swipeBy: 'phrase',
  };
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') };
  } catch {
    return defaults;
  }
})();
function saveSettings(): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Not saved; the choice still holds until Reader closes.
  }
}
const display = new DisplaySettingsView($('ui-set-display'), settings.display, (d) => {
  settings.display = d;
  saveSettings();
}, $('ui-display-preview'));
let headingLevel = settings.headingLevel;
let rate = RATES.includes(settings.rate) ? settings.rate : 1;
let recorded: RecordedPlayer | undefined;
let tocItems: { item: NavItem; el: HTMLElement; level: number }[] = [];

const view = new DocumentView(ui.text, bookUrl, (target) => {
  rememberSpot();
  void goToText(target, true);
});
const speech = new SpeechPlayer({
  block: onSpeechBlock,
  state: onPlayState,
  finished: () => void onSpeechFinished(),
  word: onSpeechWord,
  missingVoice: (lang) => {
    logVoices();
    const name = new Intl.DisplayNames([language()], { type: 'language' }).of(lang.split('-')[0]!) ?? lang;
    announce(
      t('No Windows voice for {language} that AbleRead can use, so {language} passages may be skipped. AbleRead uses the voices in Windows Settings, Time and language, Speech. Voices added only for a screen reader or other programs can\'t be used yet.', {
        language: name,
      }),
    );
  },
});
const library = new LibraryView(
  {
    show: (empty) => {
      libraryEmpty = empty;
      applyView();
    },
    back: (id) => {
      if (!book?.libraryId || book.libraryId !== id) return false;
      leaveHome();
      return true;
    },
    heading: $('ui-library-heading'),
    status: $('ui-library-status'),
    list: $('ui-library-list'),
  },
  window.reader,
  (info) => openBook(info),
);

/** My books is on screen (the window's home), not the reader. A book can stay open meanwhile. */
let home = true;
/** Kept for the next start: '1' when AbleRead was closed in My books, '0' when in a book. */
const CLOSED_AT_HOME_KEY = 'closedInMyBooks';
function setHome(value: boolean): void {
  home = value;
  // The user guide is not a book of the reader's own: what was on screen before it still counts.
  if (!value && !book?.libraryId) return;
  try {
    localStorage.setItem(CLOSED_AT_HOME_KEY, value ? '1' : '0');
  } catch {
    // Not saved: the next start goes by the setting alone.
  }
}
/** There are no books yet: the home screen says where one can come from. */
let libraryEmpty = false;

/** Reading aloud goes on in My books, so its Pause stays in reach there. */
let playerAtHome = false;

/** Goes to My books. An open book stays open: Escape, or Back to the book, returns to it. */
async function goHome(): Promise<void> {
  // The progress shown for the open book is its place now.
  flushPosition();
  if (!home) playerAtHome = isPlaying();
  setHome(true);
  ui.homeBack.hidden = !book;
  await library.open();
  updateTitle();
  // Straight to the first book, not to what is above the list.
  if (libraryEmpty) $('ui-start-open').focus();
  else library.focusBooks();
}

/** Back to the open book, at its place. */
function leaveHome(): void {
  if (!home || !book) return;
  setHome(false);
  applyView();
  updateTitle();
  updateNow();
  if (mode === 'audio') ui.play.focus();
  else focusPlace();
}

ui.homeBack.addEventListener('click', leaveHome);
// In My books, Up and Down Arrow always go to the books, from anything that doesn't use them itself.
ui.home.addEventListener('keydown', (e) => {
  if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
  if ((e.target as Element).closest('select, input')) return;
  e.preventDefault();
  library.focusBooks();
});
ui.home.addEventListener('keydown', (e) => {
  // Escape in the search box clears it first, as search boxes do.
  if (e.key !== 'Escape' || !book || (e.target instanceof HTMLInputElement && e.target.value)) return;
  e.preventDefault();
  leaveHome();
});

// One progress bar in the online library window, for downloads from either library.
const downloadProgress = new DownloadProgress(
  { box: $('ui-download'), label: $('ui-download-label'), bar: $<HTMLProgressElement>('ui-download-bar'), cancel: $('ui-download-cancel') },
  window.reader,
);
const catalogs = new CatalogBrowser(
  {
    dialog: $<HTMLDialogElement>('ui-catalog'),
    heading: $('ui-catalog-heading'),
    searchForm: $<HTMLFormElement>('ui-catalog-search'),
    searchLabel: $('ui-catalog-search-label'),
    searchInput: $<HTMLInputElement>('ui-catalog-input'),
    back: $<HTMLButtonElement>('ui-catalog-back'),
    start: $<HTMLButtonElement>('ui-catalog-start'),
    status: $('ui-catalog-status'),
    results: $('ui-catalog-results'),
  },
  window.reader,
  (info) => openBook(info),
  downloadProgress,
);
const sugamya = new SugamyaBrowser(
  {
    dialog: $<HTMLDialogElement>('ui-catalog'),
    heading: $('ui-catalog-heading'),
    searchForm: $<HTMLFormElement>('ui-catalog-search'),
    searchLabel: $('ui-catalog-search-label'),
    searchInput: $<HTMLInputElement>('ui-catalog-input'),
    back: $<HTMLButtonElement>('ui-catalog-back'),
    start: $<HTMLButtonElement>('ui-catalog-start'),
    status: $('ui-catalog-status'),
    results: $('ui-catalog-results'),
  },
  window.reader,
  (info, note) => openBook(info, note),
  downloadProgress,
);

needsWords($<HTMLInputElement>('ui-catalog-input'), $<HTMLButtonElement>('ui-catalog-go'));

// Online libraries: one window, with a choice of library that is remembered.
const libraryChoice = $<HTMLSelectElement>('ui-catalog-library');
const LIBRARY_KEY = 'onlineLibrary';
try {
  libraryChoice.value = localStorage.getItem(LIBRARY_KEY) === 'sugamya' ? 'sugamya' : 'gutenberg';
} catch {
  // Not remembered: Project Gutenberg first.
}
function openLibrary(): void {
  const useSugamya = libraryChoice.value === 'sugamya';
  catalogs.active = !useSugamya;
  sugamya.active = useSugamya;
  sugamya.credit.hidden = !useSugamya;
  if (useSugamya) sugamya.open();
  else catalogs.open();
}
// A book downloaded while My books is behind the window is in the list on closing it.
$('ui-catalog').addEventListener('close', async () => {
  if (home && (await library.changed()) && home && !document.querySelector('dialog[open]')) await goHome();
});
libraryChoice.addEventListener('change', () => {
  try {
    localStorage.setItem(LIBRARY_KEY, libraryChoice.value);
  } catch {
    // The choice still applies now.
  }
  openLibrary();
});

// ---- screen reader mode -------------------------------------------------------------

// Screen reader mode: the book as plain text in a text box that holds
// the part around the cursor (see PlainReader). The screen reader's own cursor is the reading position, so Reader saves the exact
// character and comes back to it. Single keys (H, 1 to 6, K, T, L, I, P, G, F, S, [ and ])
// move the cursor through the book's structure, as in Paperback. The formatted chapter stays
// loaded, hidden, underneath, so playback, the contents and saved places keep working.
const SR_MODE_KEY = 'screenReaderMode';
let srMode = (() => {
  try {
    return localStorage.getItem(SR_MODE_KEY) === '1';
  } catch {
    return false;
  }
})();
useSpeech(window.reader);
keepSaved(window.reader);
usePictureViewer(ui.text);
const readingStats = new ReadingStats(() => isPlaying());
const plain = new PlainReader(ui.plain, {
  caret: (offset, block, jump) => void onPlainCaret(offset, block, jump),
  announce: (message) => announce(message),
  table: (item) => showTable(item.html ?? '', item.label, item.count ?? 0),
  field: (item) => answerField(item),
  fieldWords: (item) => fieldWords(item),
  math: (item) => showMath(item.html ?? '', item.label),
  leaving: () => rememberSpot(),
  history: (direction) => void stepHistory(direction),
});

// ---- the native Windows text box for screen reader mode (native-host.ts) ----

/** Uses the native box when Settings asks for it and it can be made; the page's box otherwise. */
async function chooseTextBox(): Promise<void> {
  const want = settings.nativeBox && !!window.reader && (await window.reader.native.available());
  if (want && !nativeHost) nativeHost = new NativeHost(window.reader.native, $('ui-plain-native'));
  plain.useNative(want ? nativeHost : undefined);
  applyView();
}

// Screen reader mode, reading aloud: the cursor stays where it was while the voice reads on. When
// the keyboard comes back to the text (a dialog or the contents list closed, or back from another
// window), the cursor goes to the phrase being read, so the screen reader goes on from there and
// not from where reading started (SR-11, issue 44).
ui.plain.addEventListener('focus', () => {
  if (isPlaying()) placeCaret();
});

if (window.reader) {
  const api = window.reader;
  api.native.onFocused((focused) => {
    if (focused && isPlaying()) placeCaret();
  });
  api.native.onKey((key) => plain.nativeKey(key));
  api.native.onCaret((offset) => plain.nativeCaret(offset));
  api.native.onMenu((letter) => menuBar?.fromOutside(letter ?? undefined));
  api.native.onTab((shift) => {
    // Tab and Shift+Tab leave the box for the page's next or previous control (going round past
    // the "Skip to book text" link, which would only lead back here).
    const all = [...document.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]')].filter(
      (el) =>
        el.tabIndex >= 0 && !el.hidden && !(el as HTMLButtonElement).disabled && el.offsetParent !== null &&
        !el.closest('[hidden], dialog:not([open]), .skip-link'),
    );
    const here = all.indexOf($('ui-plain-native'));
    const next = all[(here + (shift ? -1 : 1) + all.length) % all.length];
    next?.focus();
  });
  if (menuBar) menuBar.onMenus = (open) => nativeHost?.cover(open);
  // A click on the page puts the keyboard there, not back in the box.
  document.addEventListener(
    'mousedown',
    (e) => {
      if (nativeHost?.active && (e.target as HTMLElement | null)?.id !== 'ui-plain-native') api.focusPage('click');
    },
    true,
  );
  // Focus moving to the page while the native box has the keyboard: give the page the keyboard.
  const focus = HTMLElement.prototype.focus;
  HTMLElement.prototype.focus = function (this: HTMLElement, options?: FocusOptions) {
    if (nativeHost?.focused && this.id !== 'ui-plain-native') api.focusPage(`${this.tagName.toLowerCase()}#${this.id || this.className}`);
    return focus.call(this, options);
  };
}

// A smaller text box while Narrator runs (see PlainReader.setSmall).
let narratorOn = false;
window.reader?.onNarrator((running) => {
  narratorOn = running;
  plain.setSmall(running);
});
void window.reader?.narratorRunning().then((running) => {
  narratorOn = running;
  plain.setSmall(running);
});

/**
 * Shows an equation from screen reader mode on its own, in the table window: its words first, in a
 * read-only text box so the arrow keys read them by word and character in any screen reader, then
 * the equation as drawn, a Tab stop, which screen readers with their own maths support (NVDA, JAWS)
 * can explore. Not an application as a table is: in one NVDA has no browse mode, so it said a
 * paragraph's words once and then nothing, and the drawn equation could not be reached.
 */
function showMath(html: string, words: string): void {
  const dialog = $<HTMLDialogElement>('ui-table-dialog');
  const body = $('ui-table-body');
  body.removeAttribute('role');
  body.removeAttribute('aria-roledescription');
  $('ui-table-help').hidden = true;
  $('ui-math-help').hidden = false;
  const said = document.createElement('textarea');
  said.className = 'ui-math-words';
  said.readOnly = true;
  said.rows = 1;
  said.setAttribute('aria-label', t('In words'));
  said.value = words;
  // Setting the words leaves the cursor after them.
  said.setSelectionRange(0, 0);
  const drawn = document.createElement('div');
  drawn.className = 'ui-math-view';
  const template = document.createElement('template');
  template.innerHTML = html;
  drawn.append(template.content);
  drawn.querySelector('math')?.setAttribute('tabindex', '0');
  body.replaceChildren(said, drawn);
  $('ui-table-title').textContent = t('Equation');
  if (!dialog.open) {
    tableReturn = document.activeElement as HTMLElement | null;
    dialog.show();
  }
  said.focus();
}

/** Shows a table from screen reader mode as a real table, so table commands work in it. */
function showTable(html: string, caption: string, rows: number): void {
  const dialog = $<HTMLDialogElement>('ui-table-dialog');
  $('ui-table-body').setAttribute('role', 'application');
  $('ui-table-body').setAttribute('aria-roledescription', t('table window'));
  $('ui-table-help').hidden = false;
  $('ui-math-help').hidden = true;
  const template = document.createElement('template');
  template.innerHTML = html;
  const body = $('ui-table-body');
  body.replaceChildren(template.content);
  $('ui-table-title').textContent = caption ? t('Table: {caption}', { caption }) : tp('Table with {count} row', 'Table with {count} rows', rows);
  // Not modal (aria-modal instead, and Tab kept inside; see closeTable): closing a modal dialog
  // makes Chromium tell screen readers the whole page has focus, and NVDA followed that into browse
  // mode, announcing a menu bar item and taking the arrow keys from the book text.
  if (!dialog.open) {
    tableReturn = document.activeElement as HTMLElement | null;
    dialog.show();
  }
  const first = makeGrid(body.querySelector('table'), $('ui-table-title').textContent ?? '');
  (first ?? $('ui-table-title')).focus();
}

/**
 * Makes a table a grid read cell by cell with the arrow keys, so it works without a screen
 * reader's browse or scan mode (Narrator keeps scan mode off after the book's text box). Ctrl+Home
 * and Ctrl+End go to the first and last cells; Home and End to the ends of the row. Returns the
 * first cell.
 */
function makeGrid(table: HTMLTableElement | null, label: string): HTMLElement | undefined {
  if (!table) return undefined;
  const rows = [...table.rows].filter((r) => r.cells.length > 0);
  if (!rows.length) return undefined;
  table.setAttribute('role', 'grid');
  table.setAttribute('aria-readonly', 'true');
  if (!table.caption && !table.hasAttribute('aria-label')) table.setAttribute('aria-label', label);
  // Column headers: the rows in the table's head, and rows made only of header cells (many books
  // put the header row in the body). Tables with no header cells at all often still start with
  // one (in bold, or words over a body of numbers): that row then gives the columns' names.
  const headRows = new Set(rows.filter((r) => r.parentElement?.tagName === 'THEAD' || [...r.cells].every((c) => c.tagName === 'TH')));
  if (!headRows.size && !table.querySelector('th') && rows.length > 1 && looksLikeHeader(rows)) headRows.add(rows[0]!);
  for (const row of rows) {
    row.setAttribute('role', 'row');
    for (const cell of row.cells) {
      const scope = cell.getAttribute('scope')?.toLowerCase() ?? '';
      cell.setAttribute(
        'role',
        headRows.has(row) || scope.startsWith('col') ? 'columnheader'
        : cell.tagName === 'TH' || scope.startsWith('row') ? 'rowheader'
        : 'gridcell',
      );
      cell.tabIndex = -1;
    }
  }
  const first = rows[0]!.cells[0]!;
  first.tabIndex = 0;
  table.addEventListener('keydown', (e) => {
    const cell = (e.target as HTMLElement).closest('td, th') as HTMLTableCellElement | null;
    if (!cell) return;
    const r = rows.indexOf(cell.parentElement as HTMLTableRowElement);
    const c = cell.cellIndex;
    const at = (row: number, col: number) => {
      const cells = rows[Math.max(0, Math.min(rows.length - 1, row))]!.cells;
      return cells[Math.max(0, Math.min(cells.length - 1, col))];
    };
    const target =
      e.key === 'ArrowDown' ? at(r + 1, c)
      : e.key === 'ArrowUp' ? at(r - 1, c)
      : e.key === 'ArrowRight' ? at(r, c + 1)
      : e.key === 'ArrowLeft' ? at(r, c - 1)
      : e.key === 'Home' ? at(e.ctrlKey ? 0 : r, 0)
      : e.key === 'End' ? at(e.ctrlKey ? rows.length - 1 : r, 1e9)
      : undefined;
    if (!target) return;
    e.preventDefault();
    if (target === cell) return announce(e.key === 'ArrowDown' || e.key === 'ArrowUp' ? t('Edge of the table') : t('Edge of the row'));
    cell.tabIndex = -1;
    target.tabIndex = 0;
    target.focus();
  });
  return first;
}

/**
 * Whether a table without header cells starts with a header row anyway: every cell of its first
 * row has text, and either all of it is bold, or some column holds only numbers below a first
 * cell that isn't one (a serial number column under "S. No.", say).
 */
function looksLikeHeader(rows: HTMLTableRowElement[]): boolean {
  const cells = [...rows[0]!.cells];
  const text = (el: Element | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  if (cells.length < 2 || cells.some((c) => !text(c))) return false;
  const bold = cells.every((c) => {
    const strong = [...c.querySelectorAll('b, strong')].map(text).join(' ');
    return strong.length > 0 && strong.length >= text(c).length - 1;
  });
  if (bold) return true;
  const number = /^[\d०-९.,:%/\-–\s]+$/;
  return cells.some((head, col) => {
    const below = rows.slice(1).map((r) => text(r.cells[col])).filter(Boolean);
    return below.length > 0 && below.every((t) => number.test(t)) && !number.test(text(head));
  });
}

/** True while the place is being moved to follow the text cursor, so the cursor isn't moved back. */
let followingCaret = false;

// ---- status -------------------------------------------------------------------------

/** Speaks a short message through the screen reader (polite live region). */
function announce(message: string): void {
  log(`Said: ${message}`);
  // In the text box, the box speaks for itself (see PlainReader.say). In the native box that is
  // NVDA directly, which reads nothing else there (issue 7). Narrator reads nothing Reader sends
  // there either; it hears headings from the line itself ("Heading level 2: …", see plain-text.ts).
  if (plain.hasFocus) {
    void plain.say(message).then((spoken) => spoken || liveRegion(message));
    return;
  }
  liveRegion(message);
}

function liveRegion(message: string): void {
  // NVDA directly when it runs (it reads no live region here), the live region otherwise.
  sayStatus(ui.status, message, true);
}

function formatTime(seconds: number): string {
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}

/** A time in words ("1 hour 2 minutes 5 seconds"), as the engine's spokenTime, in the app's language. */
function spokenTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const parts = [
    h ? tp('{count} hour', '{count} hours', h) : '',
    m ? tp('{count} minute', '{count} minutes', m) : '',
    s ? tp('{count} second', '{count} seconds', s) : '',
  ].filter(Boolean);
  return parts.join(' ') || tp('{count} second', '{count} seconds', 0);
}

/** The engine's BRAILLE_NOT_SPOKEN, in the app's language. */
function brailleNotSpoken(): string {
  return t(
    "This is a braille book (eBraille): its text is braille cells, which the device voice can't read aloud. Read it on screen or on a braille display.",
  );
}

/** A page marker's words (web-view's pageMarkerLabel says "Page 12"), in the app's language. */
function pageMarkerSaid(marker: Element): string {
  const label = pageMarkerLabel(marker);
  const number = /^Page (.+)$/.exec(label);
  return number ? t('Page {page}', { page: number[1]! }) : label === 'Page' ? t('Page') : label;
}

/** The time at the reader's place in recorded narration ("1:02:03"), or undefined. */
function timeNow(): string | undefined {
  return usesClips() && timeline.duration > 0 ? formatTime(timeline.startOf(clipIndex)) : undefined;
}

function spokenDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  const minutes = tp('{count} minute', '{count} minutes', m);
  return h ? t('{hours} {minutes}', { hours: tp('{count} hour', '{count} hours', h), minutes }) : minutes;
}

// ---- helpers ------------------------------------------------------------------------

function audioSource(): AudioSource {
  return modes.find((m) => m.mode === mode)?.audioSource ?? 'none';
}

function isPlaying(): boolean {
  return !!recorded?.isPlaying || speech.isPlaying;
}

function textResource(path: string): Resource | undefined {
  return book?.readingOrder.find((r) => r.path.toLowerCase() === path.toLowerCase());
}

/** The text location of a clip, when it is in a displayable document (not the DAISY 2.02 NCC). */
function textForClip(index: number | undefined): TextRef | undefined {
  const text = index === undefined ? undefined : book?.narration[index]?.text;
  return text && textResource(text.path) ? text : undefined;
}

function textForTarget(target: TextRef, index: number | undefined): TextRef | undefined {
  return textResource(target.path) ? target : textForClip(index);
}

function usesClips(): boolean {
  return audioSource() === 'recorded' || !book?.readingOrder.length;
}

// ---- opening a book -----------------------------------------------------------------

interface SavedPosition {
  mode: ReadingMode;
  clipIndex: number;
  docPath?: string;
  fragment?: string;
  /** The paragraph (block) within docPath: works for text without ids, and follows the screen reader. */
  block?: number;
  /** The exact cursor position (character) in screen reader mode's text box. */
  plainOffset?: number;
}

function positionKey(): string {
  return `position:${book?.metadata.identifier || book?.metadata.title}`;
}

function loadPosition(): SavedPosition | undefined {
  try {
    return JSON.parse(localStorage.getItem(positionKey()) ?? 'null') ?? undefined;
  } catch {
    return undefined;
  }
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;

/** Saves the place now. */
function writePosition(): void {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  if (!book) return;
  const position: SavedPosition = {
    mode,
    clipIndex,
    docPath: view.currentPath,
    fragment: view.current?.id || undefined,
    block: place ? docBlocks().indexOf(place) : undefined,
    plainOffset: plain.ready ? plain.caret : undefined,
  };
  try {
    localStorage.setItem(positionKey(), JSON.stringify(position));
  } catch {
    // Storage unavailable: the position is simply not remembered.
  }
  // How far, for the progress bar in My books.
  const percent = Math.round(percentThrough() ?? NaN);
  if (book.libraryId && !Number.isNaN(percent) && percent !== sentPercent) {
    sentPercent = percent;
    void window.reader.updateLibrary(book.libraryId, { percent });
  }
}

/** The progress My books was last given for the open book. */
let sentPercent: number | undefined;

/**
 * Saves the place within a second. A steady stream of moves (a screen reader reading on)
 * still saves every second rather than waiting for a pause; closing the window or opening
 * another book saves at once (see flushPosition).
 */
function savePosition(): void {
  if (saveTimer === undefined) saveTimer = setTimeout(writePosition, 1000);
}

/** Closes the book, keeping its place, and goes back to My books. */
async function closeBook(): Promise<void> {
  if (!book) return announce(t('No book open.'));
  const title = book.metadata.title;
  flushPosition();
  recorded?.stop();
  recorded = undefined;
  speech.pause();
  view.clear();
  plain.clear();
  book = undefined;
  setBookContents([]);
  modes = [];
  syncModeUi();
  document.body.classList.remove('book-ebraille');
  readingStats.close();
  timeline = new NarrationTimeline([]);
  clipIndex = 0;
  place = undefined;
  blocksCache = undefined;
  clearHistory();
  ui.title.textContent = t('No book open');
  ui.meta.textContent = '';
  updateTitle();
  tocItems = [];
  ui.tocTree.replaceChildren();
  ui.nowHeading.textContent = '';
  ui.nowPage.textContent = '';
  ui.nowTime.textContent = '';
  await goHome();
  announce(title ? t('Closed {title}.', { title }) : t('Closed the book.'));
}

/** Opens a book; `note` is said after "Opened …" (e.g. the library sent a different book). */
async function openBook(info: BookInfo, note?: string): Promise<void> {
  flushPosition();
  recorded?.stop();
  speech.pause();
  view.clear();
  plain.clear();

  book = info;
  setHome(false);
  sentPercent = undefined;
  // The last book's paragraphs and place go with it: its chapters may have the same file names
  // (OEBPS/ch1.xhtml), and focus then went to a paragraph no longer on the page, leaving the
  // screen reader at the end of the window (issue 16).
  blocksCache = undefined;
  place = undefined;
  // Headings from the contents, for books that style theirs as plain paragraphs (issue 8).
  setBookContents(info.toc);
  // eBraille: shown as print text, translated back from braille by liblouis (web-view, braille.ts),
  // unless the reader chose to see the braille; then the cells, in a font that has them (styles.css).
  const asPrint = info.format === 'ebraille' && settings.brailleAsPrint !== false && (await prepareBrailleToPrint(info.metadata));
  if (!asPrint) clearBrailleToPrint();
  document.body.classList.toggle('book-ebraille', info.format === 'ebraille' && !asPrint);
  readingStats.open(positionKey().replace(/^position:/, ''));
  clearHistory();
  timeline = new NarrationTimeline(info.narration);
  modes = readingModes(info, { brailleAsPrint: asPrint });
  recorded = new RecordedPlayer(info.narration, timeline, bookUrl, {
    clip: onClip,
    state: onPlayState,
    ended: () => {
      announce(t('End of book'));
      // Read to the end: My books lists it as finished.
      window.reader.bookFinished();
    },
  });
  recorded.setRate(rate);
  recorded.skip = settings.readAloud;

  const saved = loadPosition();
  clipIndex = saved?.clipIndex ?? 0;

  const { metadata } = info;
  ui.title.textContent = metadata.title || t('Untitled book');
  ui.meta.textContent = [
    metadata.authors.length ? t('By {authors}.', { authors: metadata.authors.join(', ') }) : '',
    metadata.narrators.length ? t('Narrated by {narrators}.', { narrators: metadata.narrators.join(', ') }) : '',
    `${FORMAT_LABELS[info.format]}.`,
    metadata.duration ? `${spokenDuration(metadata.duration)}.` : '',
  ]
    .filter(Boolean)
    .join(' ');
  updateTitle();
  renderToc();

  const savedOk = saved && modes.find((m) => m.mode === saved.mode)?.available;
  await setMode(savedOk ? saved.mode : defaultReadingMode(info));
  if (saved?.docPath && textResource(saved.docPath) && !usesClips()) {
    await showText({ path: saved.docPath, fragment: saved.fragment }, false);
    const el = saved.block === undefined ? undefined : docBlocks()[saved.block];
    if (el) {
      view.highlightElement(el);
      setPlace(el);
    }
  }
  // A new book (no saved place) starts at the first page with text, not a cover picture.
  if (!place && !usesClips()) {
    for (const doc of textDocuments()) {
      await showText({ path: doc.path }, false);
      if (place) break;
    }
  }
  if (srMode) await showPlain(saved?.plainOffset);
  updateNow();
  const opened = t('Opened {title}. {kind}.', { title: ui.title.textContent ?? '', kind: modeLabel(mode) });
  // Straight into the book, at the saved place, so the screen reader starts reading there. Focus
  // first and the message a moment later: NVDA cut it short when it read the new window title and
  // focus, so the mode wasn't heard (BK-01).
  if (mode !== 'audio') focusPlace();
  setTimeout(() => announce(note ? `${opened} ${note}` : opened), 400);
  window.reader.bookReady();
}

/**
 * The table of contents as a tree: one Tab stop, then Up and Down to move, Right and Left to
 * open and close a part, Home and End, Enter to go there, and a letter to jump to the next
 * entry starting with it. Screen readers switch to focus mode in a tree, so the arrow keys
 * reach it. The entry being read is marked as current.
 */
function renderToc(): void {
  tocItems = [];
  if (!book?.toc.length) {
    ui.tocTree.replaceChildren(document.createTextNode(t('This book has no table of contents.')));
    return;
  }
  const tree = document.createElement('div');
  tree.setAttribute('role', 'tree');
  tree.setAttribute('aria-labelledby', 'ui-toc-heading');
  tree.className = 'toc-tree';
  const add = (items: NavItem[], level: number) => {
    items.forEach((item, i) => {
      const el = document.createElement('div');
      el.setAttribute('role', 'treeitem');
      el.setAttribute('aria-level', String(level));
      el.setAttribute('aria-setsize', String(items.length));
      el.setAttribute('aria-posinset', String(i + 1));
      if (item.children.length) el.setAttribute('aria-expanded', String(!settings.tocDepth || level < settings.tocDepth));
      el.tabIndex = -1;
      el.textContent = item.label || t('Untitled');
      // An Urdu or Arabic heading lines up on the right, by its own letters.
      el.dir = 'auto';
      el.style.paddingInlineStart = `${(level - 1) * 1.1 + 0.4}em`;
      el.addEventListener('click', () => {
        focusTocItem(tocItems.findIndex((t) => t.el === el));
        rememberSpot();
        void goToNav(item, true);
      });
      tocItems.push({ item, el, level });
      tree.append(el);
      add(item.children, level + 1);
    });
  };
  add(showingBrailleAsPrint() ? translateNavLabels(book.toc) : book.toc, 1);
  tree.addEventListener('keydown', onTocKey);
  tocItems[0]!.el.tabIndex = 0;
  ui.tocTree.replaceChildren(tree);
  syncTocVisibility();
}

function focusTocItem(i: number): void {
  const target = tocItems[i];
  if (!target) return;
  for (const t of tocItems) t.el.tabIndex = -1;
  target.el.tabIndex = 0;
  target.el.focus();
}

/** Opens the parts an entry is inside, so it can be seen and reached. */
function revealTocItem(i: number): void {
  let level = tocItems[i]?.level ?? 0;
  for (let j = i - 1; j >= 0 && level > 1; j--) {
    const t = tocItems[j]!;
    if (t.level < level) {
      t.el.setAttribute('aria-expanded', 'true');
      level = t.level;
    }
  }
  syncTocVisibility();
}

/** Hides the entries under closed parts. */
function syncTocVisibility(): void {
  let closedAt = Infinity;
  for (const t of tocItems) {
    if (t.level <= closedAt) closedAt = Infinity;
    t.el.hidden = t.level > closedAt;
    if (!t.el.hidden && t.el.getAttribute('aria-expanded') === 'false') closedAt = t.level;
  }
}

function onTocKey(event: KeyboardEvent): void {
  // Shortcuts are the menu's: Ctrl+Space pauses, it doesn't open the entry as Space does (issue 46).
  if (event.ctrlKey || event.altKey || event.metaKey) return;
  const i = tocItems.findIndex((t) => t.el === document.activeElement);
  if (i < 0) return;
  const here = tocItems[i]!;
  const visible = (j: number) => !!tocItems[j] && !tocItems[j]!.el.hidden;
  const step = (dir: 1 | -1) => {
    for (let j = i + dir; j >= 0 && j < tocItems.length; j += dir) if (visible(j)) return j;
    return i;
  };
  const expanded = here.el.getAttribute('aria-expanded');
  let handled = true;
  switch (event.key) {
    case 'Escape':
      // Back to the book where it is now: where the voice is, if reading aloud (SR-11, issue 44).
      if (showingPlain() || narrow.matches) focusPlace();
      else handled = false;
      break;
    case 'ArrowDown':
      focusTocItem(step(1));
      break;
    case 'ArrowUp':
      focusTocItem(step(-1));
      break;
    case 'Home':
      focusTocItem(0);
      break;
    case 'End': {
      let last = tocItems.length - 1;
      while (last > 0 && !visible(last)) last--;
      focusTocItem(last);
      break;
    }
    case 'ArrowRight':
      if (expanded === 'false') {
        here.el.setAttribute('aria-expanded', 'true');
        syncTocVisibility();
      } else if (expanded === 'true') {
        focusTocItem(i + 1);
      }
      break;
    case 'ArrowLeft':
      if (expanded === 'true') {
        here.el.setAttribute('aria-expanded', 'false');
        syncTocVisibility();
      } else {
        for (let j = i - 1; j >= 0; j--) {
          if (tocItems[j]!.level < here.level) {
            focusTocItem(j);
            break;
          }
        }
      }
      break;
    case 'Enter':
    case ' ':
      rememberSpot();
      void goToNav(here.item, true);
      break;
    default:
      if (event.key.length === 1 && /\S/.test(event.key)) {
        const letter = event.key.toLowerCase();
        for (let k = 1; k <= tocItems.length; k++) {
          const j = (i + k) % tocItems.length;
          if (visible(j) && tocItems[j]!.el.textContent!.trim().toLowerCase().startsWith(letter)) {
            focusTocItem(j);
            break;
          }
        }
      } else {
        handled = false;
      }
  }
  if (handled) event.preventDefault();
}

/** The contents entry for the place: the last one at or before it. */
function currentTocItem(): NavItem | undefined {
  if (!book) return undefined;
  if (usesClips()) return currentHeading(book, clipIndex);
  if (!view.currentPath) return undefined;
  const order = book.readingOrder.map((r) => r.path.toLowerCase());
  const here = order.indexOf(view.currentPath.toLowerCase());
  const anchor = place ?? view.current;
  let found: NavItem | undefined;
  for (const { item } of tocItems) {
    const d = order.indexOf(item.target.path.toLowerCase());
    if (d < 0 || d > here) continue;
    if (d < here || !item.target.fragment) {
      found = item;
      continue;
    }
    const el = view.element(item.target.fragment);
    if (el && anchor && (el === anchor || el.contains(anchor) || el.compareDocumentPosition(anchor) & Node.DOCUMENT_POSITION_FOLLOWING)) {
      found = item;
    }
  }
  return found;
}

// ---- modes --------------------------------------------------------------------------

/** Reads the book this way, from the same place. */
async function setMode(next: ReadingMode): Promise<void> {
  if (!book || !modes.some((m) => m.mode === next && m.available)) return;
  const wasPlaying = isPlaying();
  recorded?.pause();
  speech.pause();

  // Carry the position across: from the device-voice block back to a clip, or the other way.
  if (mode !== next && !usesClips() && place) clipIndex = clipNear(place) ?? clipIndex;
  // Without recorded narration the place is a paragraph, not a clip: keep it. Going back to the
  // start of the chapter made Play start at its first line, such as Contents (issue #41).
  const fromClips = usesClips();
  const keepPath = view.currentPath;
  const keepIndex = place ? docBlocks().indexOf(place) : -1;
  mode = next;

  applyView();
  if (book.readingOrder.length) {
    const fromClip = fromClips ? textForClip(clipIndex) : undefined;
    await showText(fromClip ?? { path: keepPath ?? book.readingOrder[0]!.path }, false);
    const kept = !fromClip && keepPath === view.currentPath && keepIndex >= 0 ? docBlocks()[keepIndex] : undefined;
    if (kept) {
      setPlace(kept);
      if (!usesClips()) view.highlightElement(kept);
    }
  }
  syncModeUi();
  updateNow();
  if (wasPlaying) await play();
}

/** The Windows voice checkbox and its menu item: only for a book with both text and narration. */
function syncModeUi(): void {
  const available = voiceChoice(modes) !== undefined;
  const on = available && mode === 'text';
  ui.voiceToggle.checked = on;
  ui.voiceToggle.disabled = !available;
  window.reader.voiceChoiceChanged({ available, on });
}

/** A book with text and narration: read by the Windows voice instead, or by its narration again. */
async function toggleWindowsVoice(): Promise<void> {
  const narrated = voiceChoice(modes);
  if (!narrated) return announce(t('This is only for books with both text and narration.'));
  await setMode(mode === 'text' ? narrated : 'text');
  // On the checkbox itself the screen reader says "checked".
  if (document.activeElement !== ui.voiceToggle) {
    announce(mode === 'text' ? t('Reading with the Windows voice.') : t("Reading with the book's narration."));
  }
}

// ---- text display -------------------------------------------------------------------

async function showText(ref: TextRef, focus: boolean): Promise<HTMLElement | undefined> {
  const resource = textResource(ref.path);
  if (!resource) return undefined;
  await view.show(resource.path, resource.mediaType);
  paintHighlights();
  showAnswers();
  docBlocks();
  const el = ref.fragment ? view.highlight(ref.fragment) : undefined;
  if (!ref.fragment) view.highlightElement(undefined);
  setPlace(blockOf(el) ?? docBlocks()[0]);
  if (focus) {
    if (showingPlain()) {
      // While reading aloud the cursor isn't kept at the place (see setPlace): put it there first,
      // so the screen reader arrives where the voice now is.
      placeCaret();
      plain.focus();
    } else {
      view.focus(el);
    }
  }
  return el;
}

function showingPlain(): boolean {
  return srMode && mode !== 'audio';
}

/** Shows the formatted text, the plain-text box, or (a book with audio only) neither. */
function applyView(): void {
  // My books, or the reader with its player.
  document.body.classList.toggle('home', home);
  ui.home.hidden = !home || libraryEmpty;
  ui.start.hidden = !home || !libraryEmpty;
  ui.player.hidden = !book || (home && !playerAtHome);
  ui.text.hidden = home || mode === 'audio' || srMode;
  ui.plain.hidden = home || !showingPlain() || plain.usingNative;
  nativeHost?.setActive(!home && showingPlain() && plain.usingNative);
  ui.audioOnly.hidden = home || mode !== 'audio';
  document.body.classList.toggle('now-playing', !home && mode === 'audio');
  if (!home && mode === 'audio') void showPlaying();
  for (const el of [ui.open, ui.catalogs, $('ui-help-button')]) el.hidden = !home;
  for (const el of ['ui-contents', 'ui-bookmarks', 'ui-highlights', 'ui-display']) $(el).hidden = home;
  if (home) ui.library.setAttribute('aria-current', 'page');
  else ui.library.removeAttribute('aria-current');
  // The bar stays one Tab stop when the button that was it goes away.
  const bar = [...ui.library.parentElement!.querySelectorAll('button')];
  if (!bar.some((b) => b.tabIndex === 0 && !b.hidden)) for (const b of bar) b.tabIndex = b === ui.library ? 0 : -1;
}

/** The book the audio view's cover is for. */
let playingCover: BookInfo | undefined;

/** A book with audio only: its cover and title, large. */
async function showPlaying(): Promise<void> {
  if (!book || playingCover === book) return;
  const opened = (playingCover = book);
  const title = ui.title.textContent ?? '';
  $('ui-playing-title').textContent = title;
  const picture = (await window.reader.listLibrary().catch(() => [])).find((b) => b.id === opened.libraryId)?.cover;
  if (book === opened) $('ui-playing-cover').replaceChildren(bookCover({ title, author: opened.metadata.authors?.join(', '), picture }, true));
}

/** The open book as it is shown at the top of Book information and Where am I. */
async function infoBook(): Promise<InfoBook | undefined> {
  if (!book) return undefined;
  const opened = book;
  const title = opened.metadata.title || ui.title.textContent || '';
  const picture = (await window.reader.listLibrary().catch(() => [])).find((b) => b.id === opened.libraryId)?.cover;
  return { title, author: opened.metadata.authors.join(', '), picture };
}

function textDocuments(): Resource[] {
  return (book?.readingOrder ?? []).filter((r) => /html|xml|dtbook/i.test(r.mediaType));
}

/** Fills the text box (once per book) and puts its cursor at the place, or at `offset` exactly. */
async function showPlain(offset?: number): Promise<void> {
  if (!book || !showingPlain()) return;
  const opened = book;
  await plain.load(textDocuments(), bookUrl);
  if (book !== opened || !plain.book) return;
  // A saved cursor position is exact; use it while it still belongs to the place's paragraph
  // (which runs up to the next paragraph, covering text outside any paragraph).
  const blockStart = placeOffset();
  const saved = offset === undefined ? undefined : blockAt(plain.book, offset);
  if (offset !== undefined && saved && saved.start === blockStart) plain.place(offset);
  else if (blockStart !== undefined) plain.place(blockStart);
}

function placeOffset(): number | undefined {
  if (!place || !view.currentPath) return undefined;
  return plain.blockOffset(view.currentPath, docBlocks().indexOf(place));
}

/**
 * The reader moved the text cursor: make that paragraph the place. A jump made by AbleRead's own
 * keys (H, a link, a bookmark) while reading aloud takes the voice there too; the arrow keys don't.
 */
async function onPlainCaret(_offset: number, block: { path: string; index: number } | undefined, jump: boolean): Promise<void> {
  if (!block) return;
  followingCaret = true;
  try {
    if (block.path.toLowerCase() !== view.currentPath?.toLowerCase()) await showText({ path: block.path }, false);
    const el = docBlocks()[block.index];
    if (el && !isPlaying()) view.highlightElement(el);
    if (el && jump && isPlaying()) voiceTo(el);
    else if (el) await followElement(el);
  } finally {
    followingCaret = false;
  }
  savePosition();
}

async function toggleScreenReaderMode(): Promise<void> {
  srMode = !srMode;
  log(`Screen reader mode ${srMode ? 'on' : 'off'}`);
  try {
    localStorage.setItem(SR_MODE_KEY, srMode ? '1' : '0');
  } catch {
    // Not remembered next time; the mode still changes now.
  }
  showScreenReaderMode();
  applyView();
  if (!book) {
    announce(srMode ? t('Screen reader mode on. Books will open as plain text.') : t('Screen reader mode off.'));
    return;
  }
  if (srMode) {
    announce(t('Preparing the text of the book'));
    // The box keeps its cursor while hidden: go back to that exact spot if it is still the place.
    await showPlain(plain.ready ? plain.caret : undefined);
  }
  // Move focus first, so the screen reader doesn't cut the message short.
  const fromToggle = document.activeElement === ui.srToggle || document.activeElement?.id === 'ui-set-sr';
  if (mode !== 'audio' && !fromToggle) focusPlace();
  setTimeout(
    () =>
      announce(
        srMode
          ? t('Screen reader mode on. The book is plain text. Read with the arrow keys; press H for the next heading, or F1 for all keys.')
          : t('Screen reader mode off. The book is shown formatted, one chapter at a time.'),
      ),
    400,
  );
}

/** Keeps the checkbox, the "Screen reader mode" note and the View menu tick in step. */
function showScreenReaderMode(): void {
  ui.srToggle.checked = srMode;
  ui.srBadge.hidden = !srMode;
  window.reader.screenReaderModeChanged(srMode);
}


// ---- the reader's place -------------------------------------------------------------

// The paragraph the reader is at. The app's own reading moves it, and so does a screen
// reader reading the text by itself, which the app learns from focus and scrolling. It is
// the one Tab stop in the text, so tabbing in (or Control E) lands there, and Play starts there.
let place: HTMLElement | undefined;
let blocksCache: { path: string; blocks: HTMLElement[] } | undefined;

function docBlocks(): HTMLElement[] {
  if (!view.currentPath) return [];
  if (blocksCache?.path !== view.currentPath) {
    blocksCache = { path: view.currentPath, blocks: view.blocks() };
    // Every paragraph can take focus (only the place is in the Tab order), so a screen reader that
    // moves focus with its reading cursor (NVDA: "Automatically set system focus to focusable
    // elements") moves the place too, and reading aloud starts where the screen reader is.
    for (const el of blocksCache.blocks) if (!el.hasAttribute('tabindex')) el.tabIndex = -1;
  }
  return blocksCache.blocks;
}

function blockOf(el: Element | undefined): HTMLElement | undefined {
  const blocks = docBlocks();
  return el && blocks.length ? blocks[blockIndexFor(blocks, el)] : undefined;
}

function setPlace(el: HTMLElement | undefined): void {
  if (el === place) return;
  if (place?.isConnected) place.tabIndex = -1;
  place = el;
  if (el) el.tabIndex = 0;
  // While reading aloud the text cursor stays put, so the screen reader doesn't read each phrase
  // over the voice (Narrator reads every line the cursor arrives at); it catches up on pause.
  if (!isPlaying()) placeCaret();
  updateNow();
  savePosition();
}

/** Screen reader mode: puts the text cursor at the place. */
function placeCaret(): void {
  if (!srMode || followingCaret || !plain.ready) return;
  const offset = placeOffset();
  if (offset !== undefined) plain.place(plain.lineStartOf(offset));
}

function focusPlace(): void {
  if (showingPlain()) {
    // While reading aloud the cursor stays put; coming back to the text, it goes to the voice first.
    if (isPlaying()) placeCaret();
    plain.focus();
  } else if (place?.isConnected) place.focus();
  else view.focus();
}

/** The screen reader (or the text cursor) moved to an element: make its paragraph the place. */
async function followElement(el: Element | undefined): Promise<void> {
  if (!el || isPlaying()) return;
  const block = blockOf(el);
  if (!block) return;
  setPlace(block);
  // Recorded narration plays from a clip: start it at this paragraph's first clip.
  const clip = usesClips() ? clipFor(block) : undefined;
  if (clip === undefined || clip === clipIndex) return;
  clipIndex = clip;
  recorded?.moveTo(clip);
  updateNow();
  savePosition();
}

/** The first narration clip of a paragraph in the chapter on screen. */
function clipFor(block: HTMLElement): number | undefined {
  if (!book || !view.currentPath) return undefined;
  const ids = new Set([block.id, ...Array.from(block.querySelectorAll('[id]'), (e) => e.id)].filter(Boolean));
  const path = view.currentPath.toLowerCase();
  return book.narration.find((c) => c.text?.fragment && c.text.path.toLowerCase() === path && ids.has(c.text.fragment))?.index;
}

/** The narration clip of a paragraph, or of the nearest one before it (else after it) that has one. */
function clipNear(block: HTMLElement): number | undefined {
  const blocks = docBlocks();
  const at = blocks.indexOf(block);
  for (const el of [...blocks.slice(0, at + 1).reverse(), ...blocks.slice(at + 1)]) {
    const clip = clipFor(el);
    if (clip !== undefined) return clip;
  }
  return undefined;
}

/** While reading aloud: the voice goes on from a paragraph (the reader jumped there). */
function voiceTo(el: HTMLElement): void {
  const block = blockOf(el) ?? el;
  if (usesClips()) {
    const clip = clipFor(block);
    if (clip !== undefined) recorded?.seek(clip);
    return;
  }
  syncSpeech();
  speech.jump(blockIndexFor(speech.elements, block));
}

function isOnScreen(el: HTMLElement): boolean {
  const box = el.getBoundingClientRect();
  const area = ui.text.getBoundingClientRect();
  return box.bottom > area.top && box.top < area.bottom;
}

// Alt+Shift+Down and Alt+Shift+Up move by heading. So do Alt+Down and Alt+Up, unless the
// screen reader takes them first: NVDA's SentenceNav add-on uses them for next and previous
// sentence everywhere, and Reader never sees them. In screen reader mode's text box, H and
// Shift+H move by heading instead.
document.addEventListener('keydown', (event) => {
  if (!event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
  // (In a drop-down list, and in My books, they are that list's own keys.)
  if (home || (event.target as Element).closest('select')) return;
  if (event.target === ui.plain || plain.hasFocus || document.querySelector('dialog:modal, dialog[aria-modal="true"][open]')) return;
  event.preventDefault();
  handle(event.key === 'ArrowDown' ? 'next-heading' : 'prev-heading');
});

// Tab and Shift+Tab go round within the page. From the first control (Skip to book text),
// Shift+Tab left the page, and Windows put the keyboard in the app's own menu (Help); from the
// last, Tab did the same. Dialogs keep their own order (they are modal).
document.addEventListener(
  'keydown',
  (event) => {
    if (event.key !== 'Tab' || event.ctrlKey || event.altKey || event.metaKey) return;
    if (document.querySelector('dialog:modal, dialog[aria-modal="true"][open]') || menuBar?.active) return;
    const stops = [...document.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]')].filter(
      (el) =>
        el.tabIndex >= 0 && !el.hidden && !(el as HTMLButtonElement).disabled && el.offsetParent !== null &&
        !el.closest('[hidden], dialog, #ui-menubar'),
    );
    if (stops.length < 2) return;
    const first = stops[0]!;
    const last = stops[stops.length - 1]!;
    const here = document.activeElement;
    if (event.shiftKey && (here === first || here === document.body)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && here === last) {
      event.preventDefault();
      first.focus();
    }
  },
  true,
);

// Ctrl+Space is Play or pause (a menu shortcut). The page still sees the Space being let go, and
// a focused checkbox or button acts on that: in Settings, Ctrl+Space started reading and also
// switched screen reader mode (issue #39). Swallow that Space, even if Ctrl is let go first.
{
  let swallowSpace = false;
  document.addEventListener(
    'keydown',
    (event) => {
      if (event.code === 'Space' && (event.ctrlKey || event.metaKey) && !event.altKey) swallowSpace = true;
    },
    true,
  );
  for (const type of ['keypress', 'keyup'] as const) {
    document.addEventListener(
      type,
      (event) => {
        if (event.code !== 'Space' || !swallowSpace) return;
        event.preventDefault();
        if (type === 'keyup') swallowSpace = false;
      },
      true,
    );
  }
}

let tabbing = false;
document.addEventListener('keydown', (event) => (tabbing = event.key === 'Tab'), true);
document.addEventListener('mousedown', () => (tabbing = false), true);

// A window that closes, and Windows coming back to AbleRead, put the keyboard where it was before.
// That is not the reader moving: Next heading in recorded audio moves the place and not the
// keyboard, and the place then went back to the old paragraph.
let returning = false;
document.addEventListener('focusin', (event) => {
  if ((event.target as Element).closest('dialog')) returning = true;
  else if (!ui.text.contains(event.target as Node)) returning = false;
});
window.addEventListener('blur', () => (returning = true));
window.addEventListener('focus', () => setTimeout(() => (returning = false)));
document.addEventListener('close', () => (returning = false), true);
// Keys and clicks outside a window (Escape and Close, inside one, are what bring the keyboard back).
for (const type of ['mousedown', 'keydown'] as const)
  document.addEventListener(type, (event) => (returning &&= !!(event.target as Element).closest?.('dialog')), true);

ui.text.addEventListener('focusin', (event) => {
  const target = event.target as HTMLElement;
  const from = event.relatedTarget as Node | null;
  // Tabbing in from outside goes to the place, not to the first link in the chapter.
  if (tabbing && !(from && ui.text.contains(from)) && place?.isConnected && target !== place) {
    tabbing = false;
    place.focus();
    return;
  }
  if (returning) {
    returning = false;
    if (isPlaying()) return;
    if (place?.isConnected && target !== ui.text && blockOf(target) !== place) return place.focus();
  }
  if (target !== ui.text) void followElement(target);
});

// NVDA and JAWS scroll the text to keep their reading cursor in view. Once the place has
// left the screen, the first paragraph still on screen becomes the place: the reader may
// hear a few lines again, but never misses any.
let scrollTimer: ReturnType<typeof setTimeout> | undefined;

function followScroll(): void {
  clearTimeout(scrollTimer);
  scrollTimer = undefined;
  if (home || isPlaying() || (place?.isConnected && isOnScreen(place))) return;
  void followElement(docBlocks().find(isOnScreen));
}

ui.text.addEventListener(
  'scroll',
  () => {
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(followScroll, 250);
  },
  { passive: true },
);

/** Saves the current book's place straight away, including a scroll not yet looked at. */
function flushPosition(): void {
  if (!book) return;
  plain.flush();
  if (scrollTimer !== undefined) followScroll();
  writePosition();
}

// Quitting right after the screen reader moved must not lose that last move.
window.addEventListener('pagehide', flushPosition);
window.addEventListener('beforeunload', flushPosition);

/** Index of the block holding (or following) an element. */
function blockIndexFor(blocks: readonly HTMLElement[], el: Element | undefined): number {
  if (!el) return 0;
  const i = blocks.findIndex((b) => b === el || b.contains(el) || el.contains(b));
  if (i >= 0) return i;
  const after = blocks.findIndex((b) => el.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
  return after >= 0 ? after : blocks.length - 1;
}

/** Makes sure the device-voice player holds the blocks of the document on screen. */
function syncSpeech(): void {
  if (!view.currentPath) return;
  // Also when the same document was drawn again (reopened, or a display setting changed): the
  // player's blocks are then the old ones, off the page, and the word being read can't be shown.
  if (speech.docPath !== view.currentPath || speech.elements.some((b) => !b.isConnected)) {
    const blocks = view.blocks();
    speech.load(view.currentPath, blocks, blockIndexFor(blocks, view.current), view.lang);
  }
}

async function goToText(ref: TextRef, focus: boolean): Promise<void> {
  const el = await showText(ref, focus);
  if (usesClips()) {
    const match = book?.narration.find(
      (c) => c.text && c.text.path.toLowerCase() === ref.path.toLowerCase() && (!ref.fragment || c.text.fragment === ref.fragment),
    );
    if (match) recorded?.seek(match.index);
    placeCaret();
    return;
  }
  syncSpeech();
  speech.jump(blockIndexFor(speech.elements, el));
  // Screen reader mode: the cursor goes where the voice now is, even while reading aloud.
  placeCaret();
}

// ---- playback -----------------------------------------------------------------------

/** True while play() moves to the starting phrase: that move isn't announced. */
let startingPlay = false;

async function play(): Promise<void> {
  if (!book) return;
  const source = audioSource();
  if (source === 'recorded') {
    await recorded?.play(clipIndex);
  } else if (source === 'tts') {
    if (!view.currentPath) await showText({ path: book.readingOrder[0]!.path }, false);
    syncSpeech();
    // Start where the reader is, which may be where the screen reader got to. The voice says that
    // phrase, so the screen reader mustn't say it too (issue #40).
    startingPlay = true;
    try {
      speech.jump(blockIndexFor(speech.elements, place ?? view.current));
    } finally {
      startingPlay = false;
    }
    speech.play();
  } else {
    announce(book.format === 'ebraille' ? brailleNotSpoken() : t('There is nothing to play in this mode.'));
  }
}

/** When Play or pause last acted (see togglePlay). */
let lastToggle = 0;

function togglePlay(): void {
  // One key press arrived as two Play or pause commands, 10 ms apart, so reading paused and
  // started again at once (issue 43): Ctrl+Space ran the menu shortcut, and letting go of Space
  // also pressed the focused Play button (see issue 39). Nobody presses it twice that fast.
  const now = performance.now();
  if (now - lastToggle < 80) return log('Second Play or pause within 80 ms ignored');
  lastToggle = now;
  if (isPlaying()) {
    recorded?.pause();
    speech.pause();
  } else {
    void play();
  }
}

function onPlayState(playing: boolean): void {
  if (!playing) {
    showReading(undefined);
    // The text cursor stayed put while reading aloud: it moves to where reading stopped.
    placeCaret();
    // Text mode: the screen reader goes on from where reading stopped, if it was in the book text
    // (focus on a button that paused, such as Play, stays there).
    const active = document.activeElement;
    if (!srMode && place?.isConnected && active !== place && (active === document.body || ui.text.contains(active))) view.focus(place);
  }
  setButton(ui.play, playing ? t('Pause') : t('Play'), playing ? 'pause' : 'play');
}

/** Done once the text of the latest clip is on screen and is the place. */
let clipShown: Promise<unknown> = Promise.resolve();

function onClip(index: number): void {
  clipIndex = index;
  if (mode === 'textAudio') {
    const text = textForClip(index);
    if (text) clipShown = showText(text, false);
  }
  updateNow();
  savePosition();
}

/**
 * The device voice reached a word: highlight it, or its sentence, as Settings, Display, Highlight
 * while reading aloud asks (shared rules in web-view, display.ts and speech-text.ts).
 */
function onSpeechWord(_el: HTMLElement, spoken: SpokenText, at: number, length: number): void {
  const unit = display.current.highlight;
  if (unit !== 'sentence' && unit !== 'word') return;
  const span = unit === 'word' ? ([at, at + length] as [number, number]) : spokenSpan(spoken.text, at, 'sentence', view.lang);
  if (span) showReading(spokenRange(spoken, span[0], span[1]));
}

function onSpeechBlock(_index: number, el: HTMLElement): void {
  // A new phrase: the last one's word or sentence highlight goes (the next word sets it again).
  showReading(undefined);
  view.highlightElement(el);
  setPlace(el);
  // When stepping by hand, move the screen reader to the new phrase; never while reading aloud.
  if (!speech.isPlaying && !startingPlay) {
    if (showingPlain()) announce(el.textContent?.replace(/\s+/g, ' ').trim() ?? '');
    else view.focus(el);
  }
  updateNow();
  savePosition();
}

async function onSpeechFinished(): Promise<void> {
  const order = book?.readingOrder ?? [];
  const i = order.findIndex((r) => r.path === view.currentPath);
  const next = order[i + 1];
  if (!next) {
    speech.pause();
    announce(t('End of book'));
    window.reader.bookFinished();
    return;
  }
  await view.show(next.path, next.mediaType);
  paintHighlights();
  showAnswers();
  speech.load(next.path, [...docBlocks()], 0, view.lang);
  speech.play();
}

// ---- navigation ---------------------------------------------------------------------

/**
 * Moves the narration to a clip and waits for its text. Focusing the text any sooner focuses the
 * old paragraph, which takes the narration back there (followElement). False if the reader has
 * moved on meanwhile.
 */
async function seekClip(index: number): Promise<boolean> {
  recorded?.seek(index);
  await clipShown;
  return isPlaying() || clipIndex === index;
}

/**
 * Goes to a contents entry, page or section. `focus` moves the keyboard to the text there; by
 * default only when not reading aloud (the contents always do: the reader chose where to go).
 */
async function goToNav(item: { label: string; target: TextRef; clipIndex?: number }, focus = !isPlaying()): Promise<void> {
  if (usesClips() && item.clipIndex !== undefined) {
    const arrived = seekClip(item.clipIndex);
    if (!isPlaying()) announce(item.label);
    if (!(await arrived)) return;
    placeCaret();
    if (focus && mode !== 'audio') focusPlace();
    return;
  }
  const ref = textForTarget(item.target, item.clipIndex);
  if (ref) await goToText(ref, focus);
}

function stepPhrase(direction: 1 | -1): void {
  if (!book) return;
  if (usesClips()) {
    const next = timeline.nextAudible(clipIndex, direction, settings.readAloud);
    if (next === undefined) return announce(direction > 0 ? t('End of book') : t('Start of book'));
    recorded?.seek(next);
    return;
  }
  syncSpeech();
  const target = speech.position + direction;
  if (target < 0 || target >= speech.elements.length) {
    announce(direction > 0 ? t('End of section') : t('Start of section'));
    return;
  }
  speech.jump(target);
}

/** An h1–h6, or a heading made from the table of contents (web-view, contents-headings.ts). */
function headingLevelOf(el: HTMLElement): number | undefined {
  return contentsHeadingLevel(el);
}

async function stepHeading(direction: 1 | -1): Promise<void> {
  if (!book) return;
  const level = headingLevel || undefined;
  if (usesClips()) {
    const item = direction > 0 ? nextHeading(book, clipIndex, level) : previousHeading(book, clipIndex, level);
    if (!item) return announce(direction > 0 ? t('No next heading') : t('No previous heading'));
    await goToNav(item);
    return;
  }
  syncSpeech();
  const blocks = speech.elements;
  for (let i = speech.position + direction; i >= 0 && i < blocks.length; i += direction) {
    const l = headingLevelOf(blocks[i]!);
    if (l !== undefined && (level === undefined || l <= level)) {
      speech.jump(i);
      placeCaret();
      if (speech.isPlaying) announce(blocks[i]!.textContent?.trim() ?? '');
      return;
    }
  }
  // No more headings in this chapter: look in the next or previous ones.
  const order = textDocuments();
  const fromPath = view.currentPath;
  const fromIndex = place ? docBlocks().indexOf(place) : 0;
  for (let d = order.findIndex((r) => r.path === fromPath) + direction; d >= 0 && d < order.length; d += direction) {
    await showText({ path: order[d]!.path }, false);
    syncSpeech();
    const found = speech.elements;
    for (let i = direction > 0 ? 0 : found.length - 1; i >= 0 && i < found.length; i += direction) {
      const l = headingLevelOf(found[i]!);
      if (l !== undefined && (level === undefined || l <= level)) {
        speech.jump(i);
        placeCaret();
        if (speech.isPlaying) announce(found[i]!.textContent?.trim() ?? '');
        return;
      }
    }
  }
  // None anywhere: stay where the reader was.
  if (fromPath && fromPath !== view.currentPath) {
    await showText({ path: fromPath }, false);
    const el = docBlocks()[fromIndex];
    if (el) {
      view.highlightElement(el);
      setPlace(el);
    }
  }
  announce(direction > 0 ? t('No next heading') : t('No previous heading'));
}

/** Moves to the next or previous table of contents entry at the same level or higher. */
async function stepSection(direction: 1 | -1): Promise<void> {
  if (!book) return;
  if (!tocItems.length) return announce(t('This book has no table of contents.'));
  const current = currentTocItem();
  const here = current ? tocItems.findIndex((t) => t.item === current) : -1;
  // A section's own sub-sections are skipped: the next section is the next entry at the same
  // level or higher (Next heading is the one that goes into sub-sections).
  const level = here < 0 ? Infinity : tocItems[here]!.item.level;
  const later = tocItems.slice(here + 1).find((t) => t.item.level <= level);
  const earlier = tocItems.slice(0, Math.max(0, here)).reverse().find((t) => t.item.level <= level);
  const target = here < 0 ? tocItems.at(direction > 0 ? 0 : -1) : direction > 0 ? later : earlier;
  if (!target) return announce(direction > 0 ? t('No next section') : t('No previous section'));
  const quietNav = usesClips() && !isPlaying();
  await goToNav(target.item);
  // goToNav already says the name when it moves through narration without playing.
  if (!quietNav) announce(target.item.label || t('Untitled'));
}

async function stepPage(direction: 1 | -1): Promise<void> {
  if (!book) return;
  // As Go to page says: "No next page in this section" sounded as if other sections had pages.
  if (!book.pageList.length && !usesClips() && !view.pageMarkers().length) return announce(t('This book has no page numbers.'));
  if (usesClips()) {
    const page = direction > 0 ? nextPage(book, clipIndex) : previousPage(book, clipIndex);
    if (!page) return announce(direction > 0 ? t('No next page') : t('No previous page'));
    await goToNav({ ...page, label: t('Page {page}', { page: page.label }) });
    return;
  }
  syncSpeech();
  const here = speech.elements[speech.position];
  const markers = view.pageMarkers();
  const isAfter = (m: Element) => !!here && !!(here.compareDocumentPosition(m) & Node.DOCUMENT_POSITION_FOLLOWING) && !here.contains(m);
  const marker = direction > 0 ? markers.find(isAfter) : [...markers].reverse().find((m) => !isAfter(m) && !here?.contains(m));
  if (!marker) return announce(direction > 0 ? t('No next page in this section') : t('No previous page in this section'));
  speech.jump(blockIndexFor(speech.elements, marker));
  placeCaret();
  announce(pageMarkerSaid(marker));
}

// ---- read-aloud controls: skip by seconds, go to a time, step out, selected text, sleep timer ----

/** Skip back (-1) or forward (1) by the seconds chosen in Settings, in recorded audio. */
function skipBySeconds(direction: 1 | -1): void {
  if (!book) return;
  if (!usesClips() || !recorded) {
    return announce(t('Skip back and forward move through recorded audio. Use next and previous phrase to move through the text.'));
  }
  const amount = settings.skipSeconds;
  const now = recorded.time;
  if (direction > 0 && now + amount >= timeline.duration) return announce(t('End of book'));
  const to = Math.max(0, now + direction * amount);
  recorded.seekTime(to);
  if (!isPlaying()) {
    const at = spokenTime(to);
    announce(
      direction > 0
        ? tp('Forward {count} second, at {time}', 'Forward {count} seconds, at {time}', amount, { time: at })
        : tp('Back {count} second, at {time}', 'Back {count} seconds, at {time}', amount, { time: at }),
    );
  }
}

function goToTimePrompt(): void {
  if (!book) return;
  ui.gotoTimeInput.value = '';
  const { time } = location();
  ui.gotoTimeWhere.textContent = usesClips() && time ? t('Now at {time}.', { time }) : t('This mode moves by percentage of the book.');
  openDialog(ui.gotoTimeDialog, () => ui.gotoTimeInput);
}

ui.gotoTimeDialog.addEventListener('close', () => {
  if (ui.gotoTimeDialog.returnValue !== 'go' || !book) return;
  const place = parseGoTo(ui.gotoTimeInput.value);
  if (!place) {
    return announce(
      t('{typed} is not a percentage or a time. Type 50 for halfway, or 1:30:00 for one and a half hours in.', { typed: ui.gotoTimeInput.value }),
    );
  }
  rememberSpot();
  void goToTimeOrPercent(place);
});

async function goToTimeOrPercent(place: GoToPlace): Promise<void> {
  if (!book) return;
  if (usesClips() && recorded && timeline.duration > 0) {
    const seconds = 'seconds' in place ? place.seconds : (place.percent / 100) * timeline.duration;
    if (seconds >= timeline.duration) return announce(t('The book is {duration} long.', { duration: spokenDuration(timeline.duration) }));
    recorded.seekTime(seconds);
    if (!isPlaying()) {
      const heading = location().heading;
      const time = spokenTime(seconds);
      announce(heading ? t('At {time}, {heading}', { time, heading }) : t('At {time}', { time }));
    }
    return;
  }
  if ('seconds' in place) return announce(t('This book or mode has no recorded audio. Type a percentage, such as 50.'));
  const fraction = Math.min(place.percent / 100, 0.9999);
  const said = t('{percent} percent', { percent: place.percent });
  if (showingPlain() && plain.book) {
    return goToSpot({ clipIndex, plainOffset: Math.floor(fraction * plain.book.text.length) }, said);
  }
  const docs = textDocuments();
  if (!docs.length) return;
  const at = fraction * docs.length;
  const doc = docs[Math.floor(at)]!;
  await showText({ path: doc.path }, false);
  const blocks = docBlocks();
  await goToSpot({ docPath: doc.path, block: Math.floor((at % 1) * blocks.length), clipIndex }, said);
  if (!isPlaying()) focusPlace();
}

/** "Hindi (hi)" for a language tag; the tag itself where the name isn't known. */
function languageName(lang: string): string | undefined {
  if (!lang) return undefined;
  try {
    const name = new Intl.DisplayNames([language()], { type: 'language' }).of(lang);
    return name && name !== lang ? `${name} (${lang})` : lang;
  } catch {
    return lang;
  }
}

/** Tables, lists, notes and other structures Step out leaves, innermost first. */
const STRUCTURES = 'table, ul, ol, dl, figure, aside, blockquote, [role="doc-footnote"], [role="doc-endnote"], .dtb-note, .dtb-sidebar, .dtb-prodnote';

/** Step out: goes to what follows the table, list or note being read (DAISY's "escape"). */
async function stepOut(): Promise<void> {
  if (!book) return;
  if (showingPlain() && plain.book && !isPlaying()) {
    const offset = plain.caret;
    const item = (['table', 'list', 'figure'] as const).map((k) => itemAt(plain.book!, offset, k)).find((i) => i && i.end > offset);
    if (!item) return announce(t('Not in a table, list or figure.'));
    const out = item.kind === 'table' ? t('Out of table') : item.kind === 'list' ? t('Out of list') : t('Out of figure');
    return goToSpot({ clipIndex, plainOffset: Math.min(item.end + 1, plain.book.text.length) }, out);
  }
  const blocks = docBlocks();
  const here = usesClips() ? (view.current ?? place) : place;
  const structure = here?.closest(STRUCTURES);
  if (!here || !structure || !ui.text.contains(structure)) return announce(t('Not in a table, list or note.'));
  const after = blocks.find((b) => !structure.contains(b) && !!(structure.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING));
  const name = structure.localName === 'table' ? 'table' : /^(ul|ol|dl)$/.test(structure.localName) ? 'list' : 'note';
  if (!after) {
    return announce(
      name === 'table'
        ? t('The table goes on to the end of this section.')
        : name === 'list'
          ? t('The list goes on to the end of this section.')
          : t('The note goes on to the end of this section.'),
    );
  }
  if (usesClips()) {
    const clip = clipFor(after);
    if (clip !== undefined && !(await seekClip(clip))) return;
  } else {
    syncSpeech();
    speech.jump(blockIndexFor(speech.elements, after));
  }
  if (!isPlaying()) {
    announce(name === 'table' ? t('Out of table') : name === 'list' ? t('Out of list') : t('Out of note'));
    focusPlace();
  }
}

/** Reads aloud the text selected in the book (with the mouse or Shift and the arrow keys). */
async function readSelection(): Promise<void> {
  if (!book) return;
  const text = (showingPlain() ? await plain.selectedText() : (window.getSelection()?.toString() ?? '')).replace(/\s+/g, ' ').trim();
  if (!text) return announce(t('No text selected. Select text with Shift and the arrow keys, or the mouse, first.'));
  recorded?.pause();
  speech.speakText(text, view.lang);
}

let sleepTimer: ReturnType<typeof setTimeout> | undefined;
let sleepEnds = 0;

/** "12 minutes left" on the sleep timer, or undefined when it is off. */
function sleepTimerLeft(): string | undefined {
  if (!sleepTimer) return undefined;
  const minutes = Math.max(1, Math.round((sleepEnds - Date.now()) / 60000));
  return tp('{count} minute left', '{count} minutes left', minutes);
}

function setSleepTimer(minutes: number): void {
  clearTimeout(sleepTimer);
  sleepTimer = undefined;
  if (!minutes) return announce(t('Sleep timer off'));
  sleepEnds = Date.now() + minutes * 60000;
  sleepTimer = setTimeout(() => {
    sleepTimer = undefined;
    if (isPlaying()) {
      togglePlay();
      announce(t('Sleep timer: reading stopped'));
    }
  }, minutes * 60000);
  announce(
    isPlaying()
      ? tp('Sleep timer: reading stops in {count} minute', 'Sleep timer: reading stops in {count} minutes', minutes)
      : tp('Sleep timer: reading stops in {count} minute, once you press Play', 'Sleep timer: reading stops in {count} minutes, once you press Play', minutes),
  );
}

function sleepTimerPrompt(): void {
  const left = sleepTimerLeft();
  ui.sleepStatus.textContent = left ? t('Now: {left}.', { left }) : t('The sleep timer is off.');
  // Running: Off first, to turn it off; otherwise half an hour.
  ui.sleepMinutes.value = sleepTimer ? '0' : '30';
  openDialog(ui.sleepDialog, () => ui.sleepMinutes);
}

ui.sleepDialog.addEventListener('close', () => {
  if (ui.sleepDialog.returnValue === 'set') setSleepTimer(Number(ui.sleepMinutes.value));
});

function goToPagePrompt(): void {
  if (!book) return;
  if (!book.pageList.length) return announce(t('This book has no page numbers.'));
  ui.gotoInput.value = '';
  openDialog(ui.gotoDialog, () => ui.gotoInput);
}

/** Where focus was before the table window opened. */
let tableReturn: HTMLElement | null = null;

/** Closes the table window, focus first going back to the book text (or where it was). */
function closeTable(): void {
  const dialog = $<HTMLDialogElement>('ui-table-dialog');
  if (!dialog.open) return;
  if (showingPlain()) plain.focus();
  else (tableReturn?.isConnected ? tableReturn : ui.text).focus();
  dialog.close();
}

{
  const dialog = $<HTMLDialogElement>('ui-table-dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.addEventListener('submit', (e) => {
    e.preventDefault();
    closeTable();
  });
  dialog.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeTable();
    } else if (e.key === 'Tab') {
      // Tab stays in the window: the table (its current cell), or an equation's words and drawing, and the Close button.
      const stops = [...dialog.querySelectorAll<HTMLElement>('[role="grid"] [tabindex="0"], .ui-math-words, .ui-math-view > math, button')];
      const i = stops.indexOf(document.activeElement as HTMLElement);
      e.preventDefault();
      stops[(i + (e.shiftKey ? -1 : 1) + stops.length) % stops.length]?.focus();
    }
  });
  // Clicking outside (it isn't modal) also closes it.
  document.addEventListener('focusin', (e) => {
    if (dialog.open && !dialog.contains(e.target as Node) && e.target !== nativeHost?.placeholder && e.target !== ui.plain) dialog.close();
  });
}

ui.gotoDialog.addEventListener('close', () => {
  if (ui.gotoDialog.returnValue !== 'go' || !book) return;
  const page = findPage(book, ui.gotoInput.value);
  if (!page) return announce(t('Page {page} not found', { page: ui.gotoInput.value }));
  rememberSpot();
  void goToNav({ ...page, label: t('Page {page}', { page: page.label }) });
});

// ---- Go back, and bookmarks --------------------------------------------------------

/** The reader's place now, exact to the character in screen reader mode. */
function currentSpot(): Spot | undefined {
  if (!book) return undefined;
  if (showingPlain() && plain.book) {
    plain.flush();
    const offset = plain.caret;
    const b = blockAt(plain.book, offset);
    return { docPath: b?.path, block: b?.index, clipIndex, plainOffset: offset };
  }
  if (usesClips()) return { clipIndex };
  return { docPath: view.currentPath, block: place ? docBlocks().indexOf(place) : undefined, clipIndex };
}

/** Where a place is in the book, for putting bookmarks in book order. */
function spotOrder(spot: Spot): number[] {
  const order = textDocuments().map((r) => r.path.toLowerCase());
  const doc = spot.docPath ? order.indexOf(spot.docPath.toLowerCase()) : -1;
  return doc < 0 ? [-1, spot.clipIndex] : [doc, spot.block ?? 0, spot.plainOffset ?? 0, spot.clipIndex];
}

/** Moves to a place: the text cursor in screen reader mode, the paragraph, or the narration clip. */
async function goToSpot(spot: Spot, said?: string): Promise<void> {
  if (!book) return;
  if (showingPlain() && plain.ready) {
    const offset =
      spot.plainOffset ?? (spot.docPath && spot.block !== undefined ? plain.blockOffset(spot.docPath, spot.block) : undefined);
    if (offset !== undefined) {
      // A jump: while reading aloud the voice goes there too (onPlainCaret).
      plain.jumpTo(offset);
      plain.focus();
      announce([said, plain.textFrom(offset) || t('Blank')].filter(Boolean).join('. '));
      return;
    }
  }
  if (usesClips() || !spot.docPath || !textResource(spot.docPath)) {
    recorded?.seek(spot.clipIndex);
    if (!isPlaying()) announce([said, location().heading, location().page].filter(Boolean).join('. ') || t('Moved'));
    return;
  }
  await showText({ path: spot.docPath }, false);
  const el = spot.block === undefined ? undefined : docBlocks()[spot.block];
  syncSpeech();
  // Highlights the paragraph and makes it the place; the screen reader is moved there to read it.
  speech.jump(blockIndexFor(speech.elements, el ?? docBlocks()[0]));
  if (said) announce(said);
}

const backStack: Spot[] = [];
const forwardStack: Spot[] = [];
const HISTORY_MAX = 100;

function clearHistory(): void {
  backStack.length = 0;
  forwardStack.length = 0;
}

/** Remembers the place before a jump (a link, the contents, a page number, a bookmark), for Go back. */
function rememberSpot(): void {
  const spot = currentSpot();
  if (!spot) return;
  const last = backStack.at(-1);
  if (!last || JSON.stringify(last) !== JSON.stringify(spot)) backStack.push(spot);
  if (backStack.length > HISTORY_MAX) backStack.shift();
  forwardStack.length = 0;
}

/** Go back (-1) to the place before the last jump, or forward (1) again. */
async function stepHistory(direction: 1 | -1): Promise<void> {
  if (!book) return announce(t('No book open.'));
  const from = direction < 0 ? backStack : forwardStack;
  const to = direction < 0 ? forwardStack : backStack;
  const spot = from.pop();
  if (!spot) return announce(direction < 0 ? t('Nothing to go back to') : t('Nothing to go forward to'));
  const now = currentSpot();
  if (now) to.push(now);
  log(`${direction < 0 ? 'Go back' : 'Go forward'} to ${JSON.stringify(spot)}`);
  await goToSpot(spot);
}

/** The words at the reader's place, cut to a few, as a suggested bookmark name. */
function shortText(text: string): string {
  const words = text.replace(/\s+/g, ' ').trim();
  if (words.length <= 60) return words;
  const cut = words.lastIndexOf(' ', 60);
  return `${words.slice(0, cut > 30 ? cut : 60)}…`;
}

const bookmarks = new Bookmarks({
  storageKey: () => (book ? `bookmarks:${book.metadata.identifier || book.metadata.title}` : undefined),
  announce,
  here: () => {
    const spot = currentSpot();
    if (!spot) return undefined;
    const { heading, page, time } = location();
    let text = '';
    if (spot.plainOffset !== undefined) text = plain.lineAt(spot.plainOffset);
    else if (!usesClips()) text = place?.textContent ?? '';
    const percent = showingPlain() && plain.ready ? t('{percent} percent', { percent: plain.percentThrough() }) : '';
    const where = [heading, page, usesClips() ? timeNow() : percent].filter(Boolean).join(', ');
    return { spot, name: shortText(text) || heading || where, where, order: spotOrder(spot) };
  },
  go: (bookmark) => {
    rememberSpot();
    log(`Bookmark: ${JSON.stringify(bookmark.spot)}`);
    void goToSpot(bookmark.spot, t('Bookmark {name}', { name: bookmark.name }));
  },
});

// ---- window title ----------------------------------------------------------------------
// The title says which screen is shown (issue 15): the open dialog's heading ("My books –
// AbleRead", "Settings – AbleRead"), else the book ("Book title – AbleRead"), else AbleRead.

function dialogName(dialog: HTMLDialogElement): string {
  const by = dialog.getAttribute('aria-labelledby');
  const heading = by ? document.getElementById(by) : dialog.querySelector('h1, h2');
  return (heading?.textContent ?? dialog.getAttribute('aria-label') ?? '').replace(/\s+/g, ' ').trim();
}

/** Open dialogs, the one opened last at the end (one can open over another). */
let openDialogs: HTMLDialogElement[] = [];

function updateTitle(): void {
  const open = Array.from(document.querySelectorAll<HTMLDialogElement>('dialog[open]'));
  openDialogs = [...openDialogs.filter((d) => open.includes(d)), ...open.filter((d) => !openDialogs.includes(d))];
  const top = openDialogs.at(-1);
  const screen = top ? dialogName(top) : home && !libraryEmpty ? $('ui-library-heading').textContent : '';
  const name = screen || (book ? ui.title.textContent || t('Untitled book') : '');
  const title = name ? `${name} – AbleRead` : 'AbleRead';
  if (document.title !== title) document.title = title;
}

// Dialogs opening and closing, and their headings changing (Online libraries moves from page to page).
let titleQueued = false;
new MutationObserver(() => {
  if (titleQueued) return;
  titleQueued = true;
  queueMicrotask(() => {
    titleQueued = false;
    updateTitle();
  });
}).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'], childList: true, characterData: true });

// ---- answers --------------------------------------------------------------------------
// Books with exercises have fields to answer in (answers.ts in web-view). What the reader
// writes is kept per book, and put back whenever the chapter is shown again.

const answersKey = () => (book ? `answers:${book.metadata.identifier || book.metadata.title}` : undefined);

function savedAnswers(): Answers {
  const key = answersKey();
  if (!key) return {};
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? '{}');
    return value && typeof value === 'object' ? value : {};
  } catch {
    return {};
  }
}

function saveAnswers(changes: Answers): void {
  const key = answersKey();
  if (!key) return;
  // Cleared answers are kept too (as '' or false): a box the book ticks stays unticked once unticked.
  const all = { ...savedAnswers(), ...changes };
  try {
    if (Object.keys(all).length) localStorage.setItem(key, JSON.stringify(all));
    else localStorage.removeItem(key);
  } catch {
    announce(t('Your answer could not be saved.'));
  }
}

/** Puts the saved answers into the chapter on screen. */
function showAnswers(): void {
  if (book) fillAnswers(ui.text, savedAnswers());
}

watchAnswers(ui.text, (changes) => saveAnswers(changes));

/** Screen reader mode: what a field is and holds, as said on arriving at it. */
function fieldWords(item: PlainItem): string {
  const f = item.field;
  if (!f) return item.label;
  const value = savedAnswers()[f.key];
  const kind = kindName(f.kind);
  const name = f.label && f.label !== KIND_NAMES[f.kind] ? t('{kind}: {label}', { kind, label: f.label }) : kind;
  if (f.kind === 'checkbox') return value ? t('{name}, ticked. Enter ticks or unticks it.', { name }) : t('{name}, not ticked. Enter ticks or unticks it.', { name });
  if (f.kind === 'radio') return value ? t('{name}, chosen. Enter chooses it.', { name }) : t('{name}, not chosen. Enter chooses it.', { name });
  if (f.kind === 'select') {
    const chosen = f.options?.find((o) => o.value === value)?.label;
    return chosen ? t('{name}, {chosen}. Enter changes it.', { name, chosen }) : t('{name}, nothing chosen. Enter changes it.', { name });
  }
  const text = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().replace(/\.$/, '') : '';
  return text ? t('{name}, {text}. Enter writes your answer.', { name, text }) : t('{name}, empty. Enter writes your answer.', { name });
}

/** An answer field's kind, in the app's language (web-view's KIND_NAMES are English). */
function kindName(kind: keyof typeof KIND_NAMES): string {
  switch (kind) {
    case 'checkbox':
      return t('Tick box');
    case 'radio':
      return t('Choice');
    case 'select':
      return t('List');
    default:
      return t('Answer box');
  }
}

let answering: PlainItem | undefined;

/** Screen reader mode: Enter on a field. Tick boxes and choices change at once; the others open a box to answer in. */
function answerField(item: PlainItem): void {
  const f = item.field;
  if (!f) return;
  const saved = savedAnswers();
  if (f.kind === 'checkbox') {
    const on = !saved[f.key];
    saveAnswers({ [f.key]: on });
    showAnswers();
    return announce(on ? t('Ticked') : t('Not ticked'));
  }
  if (f.kind === 'radio') {
    const changes: Answers = { [f.key]: true };
    for (const other of plain.book?.items ?? []) {
      if (other.field?.group && other.field.group === f.group && other.field.key !== f.key) changes[other.field.key] = false;
    }
    saveAnswers(changes);
    showAnswers();
    return announce(t('Chosen: {label}', { label: f.label }));
  }
  answering = item;
  ui.answerTitle.textContent = f.label && f.label !== KIND_NAMES[f.kind] ? f.label : kindName(f.kind);
  const value = typeof saved[f.key] === 'string' ? (saved[f.key] as string) : '';
  ui.answerText.hidden = f.kind !== 'text';
  ui.answerLong.hidden = f.kind !== 'multiline';
  ui.answerChoice.hidden = f.kind !== 'select';
  for (const el of [ui.answerText, ui.answerLong, ui.answerChoice]) el.closest('label')!.hidden = el.hidden;
  ui.answerText.value = value;
  ui.answerLong.value = value;
  ui.answerChoice.replaceChildren(...(f.options ?? []).map((o) => new Option(o.label || t('(blank)'), o.value)));
  ui.answerChoice.value = value;
  ui.answerDialog.returnValue = '';
  openDialog(ui.answerDialog, () => (f.kind === 'select' ? ui.answerChoice : f.kind === 'multiline' ? ui.answerLong : ui.answerText));
}

ui.answerDialog.addEventListener('close', () => {
  const item = answering;
  answering = undefined;
  const f = item?.field;
  if (!f || ui.answerDialog.returnValue !== 'ok') return;
  const value = f.kind === 'select' ? ui.answerChoice.value : f.kind === 'multiline' ? ui.answerLong.value : ui.answerText.value;
  saveAnswers({ [f.key]: value });
  showAnswers();
  announce(value.trim() ? t('Answer saved') : t('Answer cleared'));
});

// ---- highlights and notes ------------------------------------------------------------

let highlightsShown = localStorage.getItem('showHighlights') !== 'false';
window.reader.highlightsShownChanged(highlightsShown);

/** Colours the highlights in the chapter on screen (or takes the colours away when hidden). */
function paintHighlights(): void {
  if (!highlightsShown || !book) return clearMarks(ui.text);
  const lost = showHighlights(ui.text, view.currentPath, highlights.all());
  if (lost.length) log(`Highlights not found in ${view.currentPath}: ${lost.length}`);
}

function setHighlightsShown(on: boolean): void {
  highlightsShown = on;
  localStorage.setItem('showHighlights', String(on));
  window.reader.highlightsShownChanged(on);
  paintHighlights();
  announce(on ? t('Highlights shown') : t('Highlights hidden. They are still kept, and listed with Control Shift H.'));
}

/** How far through the book the reader is, 0 to 100. */
function percentThrough(): number | undefined {
  if (!book) return undefined;
  if (showingPlain() && plain.ready) return plain.percentThrough();
  if (usesClips()) return timeline.duration > 0 ? (timeline.startOf(clipIndex) / timeline.duration) * 100 : undefined;
  const at = book.readingOrder.findIndex((r) => r.path.toLowerCase() === view.currentPath?.toLowerCase());
  if (at < 0) return undefined;
  const blocks = docBlocks();
  const within = blocks.length ? blockIndexFor(blocks, place ?? view.current) / blocks.length : 0;
  return fractionThrough(sectionStarts(book.readingOrder), at, within) * 100;
}

/** Where the reader is, for a highlight's place in the list. */
function whereNow(): string {
  const { heading, page, time } = location();
  const percent = showingPlain() && plain.ready ? t('{percent} percent', { percent: plain.percentThrough() }) : '';
  return [heading, page, usesClips() ? timeNow() : percent].filter(Boolean).join(', ');
}

const docOrder = (path: string | undefined) =>
  path ? textDocuments().findIndex((r) => r.path.toLowerCase() === path.toLowerCase()) : -1;

/** The selected words, or with nothing selected the phrase being read or the paragraph the reader is at. */
async function highlightTarget(): Promise<HighlightTarget | undefined> {
  if (!book) return undefined;
  if (showingPlain() && plain.ready && plain.book) {
    plain.flush();
    const { start, end } = await plain.selection();
    let anchor = start !== end ? plainAnchor(plain.book, Math.min(start, end), Math.max(start, end)) : undefined;
    const wholePlace = !anchor;
    if (!anchor) {
      const b = blockAt(plain.book, plain.caret);
      if (b) anchor = plainAnchor(plain.book, b.start, b.end);
    }
    if (anchor) return { anchor, clipIndex, where: whereNow(), order: [docOrder(anchor.docPath), anchor.block, anchor.offset], wholePlace };
  }
  if (!textDocuments().length || !view.currentPath) {
    // Narration only: the passage being read.
    const from = timeline.duration > 0 ? timeline.startOf(clipIndex) : undefined;
    const to = timeline.duration > 0 ? timeline.startOf(clipIndex) + timeline.durationOf(clipIndex) : undefined;
    const times =
      from === undefined ? undefined : to !== undefined && to > from ? t('{from} to {to}', { from: formatTime(from), to: formatTime(to) }) : formatTime(from);
    return { clipIndex, times, where: whereNow(), order: [-1, clipIndex], wholePlace: true };
  }
  const selection = window.getSelection();
  const range = selection && selection.rangeCount && !selection.isCollapsed ? selection.getRangeAt(0) : undefined;
  let anchor = range && ui.text.contains(range.commonAncestorContainer) ? anchorFromRange(range, ui.text, view.currentPath) : undefined;
  const wholePlace = !anchor;
  const el = (anchor && range ? range.startContainer.parentElement : undefined) ?? (isPlaying() ? view.current : undefined) ?? place;
  if (!anchor && el) {
    const all = document.createRange();
    all.selectNodeContents(el);
    anchor = anchorFromRange(all, ui.text, view.currentPath);
  }
  if (!anchor) return undefined;
  const block = el ? blockOf(el) : undefined;
  const clip = usesClips() && block ? clipFor(block) : undefined;
  return { anchor, clipIndex: clip ?? clipIndex, where: whereNow(), order: [docOrder(anchor.docPath), anchor.block, anchor.offset], wholePlace };
}

/** "Yellow highlight. Note: …", said on arriving at a highlight. */
function highlightSaid(h: Highlight): string {
  return h.note ? t('{colour} highlight. Note: {note}', { colour: colourName(h.colour), note: h.note }) : t('{colour} highlight', { colour: colourName(h.colour) });
}

/** The highlight last gone to, so F8 again moves on from there. */
let lastHighlight: Highlight | undefined;

async function goToHighlight(h: Highlight): Promise<void> {
  lastHighlight = h;
  log(`Highlight: ${JSON.stringify(h.anchor ?? { clipIndex: h.clipIndex })}`);
  if (!h.anchor) return goToSpot({ clipIndex: h.clipIndex }, highlightSaid(h));
  if (showingPlain() && plain.ready && plain.book) {
    const r = plainRangeOf(plain.book, h.anchor);
    // The cursor goes to the highlight's first word, which is read after the colour and note.
    if (r) return goToSpot({ clipIndex: h.clipIndex, plainOffset: r.start }, highlightSaid(h));
  }
  await goToSpot({ docPath: h.anchor.docPath, block: h.anchor.block, clipIndex: h.clipIndex });
  const mark = ui.text.querySelector<HTMLElement>(`mark[data-highlight="${CSS.escape(h.id)}"]`);
  if (mark && !usesClips() && !isPlaying()) {
    // The screen reader reads the highlighted words from where they start.
    mark.scrollIntoView({ block: 'center' });
    view.focus(mark);
  }
  announce(
    mark || !highlightsShown
      ? highlightSaid(h)
      : t('{highlight}. Its words were not found; this is the paragraph it was in.', { highlight: highlightSaid(h) }),
  );
}

const highlights = new Highlights({
  storageKey: () => (book ? `highlights:${book.metadata.identifier || book.metadata.title}` : undefined),
  announce,
  target: highlightTarget,
  book: () => (book ? { title: book.metadata.title, authors: [...(book.metadata.authors ?? [])], lang: book.metadata.language } : undefined),
  changed: () => paintHighlights(),
  save: async (name, html, text) => (await window.reader.saveExport(name, html, text)) ?? undefined,
  go: (h) => {
    rememberSpot();
    void goToHighlight(h);
  },
});

/** The reader's place in book order, as highlights are ordered. */
function orderNow(): number[] {
  if (!book) return [];
  if (showingPlain() && plain.ready && plain.book) {
    const b = blockAt(plain.book, plain.caret);
    return b ? [docOrder(b.path), b.index, Math.max(0, plain.caret - b.start)] : [-1, clipIndex];
  }
  if (!textDocuments().length || !view.currentPath) return [-1, clipIndex];
  // With narration, the phrase being read is the place.
  const el = usesClips() ? (view.current ?? place) : place;
  const block = el ? blockOf(el) : undefined;
  return [docOrder(view.currentPath), block ? docBlocks().indexOf(block) : 0, 0];
}

const compareOrder = (a: number[], b: number[]) => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d) return d;
  }
  return 0;
};

/** F8 and Shift F8: the next or previous highlight in the book. */
async function stepHighlight(direction: 1 | -1): Promise<void> {
  const list = highlights.all();
  if (!list.length) return announce(t('No highlights in this book. Select some text and press Control H to add one.'));
  let here = orderNow();
  // Still in the paragraph of the highlight last gone to: move on from that highlight, not the paragraph's start.
  if (lastHighlight && here[0] === lastHighlight.order[0] && here[1] === lastHighlight.order[1]) here = lastHighlight.order;
  const found =
    direction > 0 ? list.find((h) => compareOrder(h.order, here) > 0) : [...list].reverse().find((h) => compareOrder(h.order, here) < 0);
  if (!found) return announce(direction > 0 ? t('No more highlights after this') : t('No highlights before this'));
  rememberSpot();
  await goToHighlight(found);
}

/** Where am I: the highlight at the reader's place, if any. */
function highlightHere(): string | undefined {
  if (!book) return undefined;
  const list = highlights.all();
  let h: Highlight | undefined;
  if (showingPlain() && plain.ready && plain.book) {
    const caret = plain.caret;
    h = list.find((x) => {
      const r = x.anchor && plainRangeOf(plain.book!, x.anchor);
      return r && r.start <= caret && caret <= r.end;
    });
  } else if (place) {
    const id = place.querySelector<HTMLElement>('mark[data-highlight]')?.dataset.highlight;
    h = id ? highlights.get(id) : undefined;
  }
  return h && (h.note ? t('{colour}, note: {note}', { colour: colourName(h.colour), note: h.note }) : colourName(h.colour));
}

// Backspace and Shift+Backspace: Go back and Go forward, in the book text and the contents
// (screen reader mode's text box handles them itself, see PlainReader). Not in text fields.
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Backspace' || event.ctrlKey || event.altKey || event.metaKey) return;
  const target = event.target as HTMLElement;
  if (home || target === ui.plain || plain.hasFocus || target.closest('input, textarea, select, [contenteditable], dialog')) return;
  event.preventDefault();
  handle(event.shiftKey ? 'go-forward' : 'go-back');
});

// ---- where am I ---------------------------------------------------------------------

function domHeading(): string | undefined {
  const blocks = docBlocks();
  for (let i = blockIndexFor(blocks, place ?? view.current); i >= 0; i--) {
    if (blocks[i] && headingLevelOf(blocks[i]!) !== undefined) return blocks[i]!.textContent?.trim();
  }
  return undefined;
}

function location(): { heading?: string; page?: string; time?: string } {
  if (!book) return {};
  if (usesClips()) {
    const page = currentPage(book, clipIndex);
    return {
      heading: currentHeading(book, clipIndex)?.label,
      page: page && t('Page {page}', { page: page.label }),
      time: timeline.duration > 0 ? t('{time} of {total}', { time: formatTime(timeline.startOf(clipIndex)), total: formatTime(timeline.duration) }) : undefined,
    };
  }
  return { heading: domHeading() };
}

/** Sets an element's text only when it changes: each change is an event screen readers process. */
function setText(el: HTMLElement, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}

// ---- the player's line through the book -----------------------------------------------

/** The place the reader is moving the slider to, until they stop for a moment. */
let slidingTo: { page: PageTarget } | { percent: number } | undefined;
let slideTimer: ReturnType<typeof setTimeout> | undefined;

/** Pages with a place in the recording, which the slider's arrow keys step through. */
const slidePages = (): PageTarget[] => (book && usesClips() ? book.pageList.filter((p) => p.clipIndex !== undefined) : []);

/** What the slider says: "38 percent, page 38 of 101". */
function placeWords(percent: number, page?: string): string {
  const last = book?.pageList.at(-1)?.label;
  return page && last ? t('{percent} percent, page {page} of {last}', { percent, page, last }) : t('{percent} percent', { percent });
}

function showPlace(percent: number, page?: string): void {
  const words = placeWords(percent, page);
  if (ui.place.value !== String(percent)) ui.place.value = String(percent);
  ui.place.style.setProperty('--at', `${percent}%`);
  if (ui.place.getAttribute('aria-valuetext') !== words) ui.place.setAttribute('aria-valuetext', words);
}

/** Puts the slider at the reader's place. */
function updatePlace(): void {
  if (!book || slidingTo) return;
  // While reading aloud, a slider with the keyboard on it would have each move read over the voice.
  if (isPlaying() && document.activeElement === ui.place) return;
  const percent = Math.min(100, Math.max(0, Math.round(percentThrough() ?? 0)));
  showPlace(percent, usesClips() ? currentPage(book, clipIndex)?.label : undefined);
  const timed = usesClips() && timeline.duration > 0;
  setText(ui.placeStart, timed ? formatTime(timeline.startOf(clipIndex)) : `${percent}%`);
  setText(ui.placeEnd, timed ? formatTime(timeline.duration) : '');
  ui.placeEnd.hidden = !timed;
}

function slideTo(to: NonNullable<typeof slidingTo>): void {
  if (!slidingTo) rememberSpot();
  slidingTo = to;
  if ('percent' in to) showPlace(to.percent);
  else showPlace(timeline.duration > 0 ? Math.round((timeline.startOf(to.page.clipIndex!) / timeline.duration) * 100) : 0, to.page.label);
  clearTimeout(slideTimer);
  // Once the reader stops: each step along the way would load a chapter or start a sound.
  slideTimer = setTimeout(() => void finishSlide(), 350);
}

async function finishSlide(): Promise<void> {
  const to = slidingTo;
  if (!to || !book) return;
  if ('page' in to) {
    await seekClip(to.page.clipIndex!);
    placeCaret();
  } else await goToFraction(Math.min(to.percent / 100, 0.9999));
  // Not if the reader has moved it again meanwhile.
  if (slidingTo !== to) return;
  slidingTo = undefined;
  updateNow();
}

/** Moves the place to a part of the book (0 to 1), leaving the keyboard where it is. */
async function goToFraction(fraction: number): Promise<void> {
  if (usesClips() && recorded && timeline.duration > 0) {
    recorded.seekTime(fraction * timeline.duration);
    return;
  }
  if (showingPlain() && plain.book) return plain.jumpTo(Math.floor(fraction * plain.book.text.length));
  if (!book || !textDocuments().length) return;
  const at = placeAtFraction(sectionStarts(book.readingOrder), fraction);
  await showText({ path: book.readingOrder[at.index]!.path }, false);
  const el = docBlocks()[Math.floor(at.within * docBlocks().length)];
  if (!el) return;
  if (isPlaying()) {
    syncSpeech();
    speech.jump(blockIndexFor(speech.elements, el));
    return;
  }
  view.highlightElement(el);
  setPlace(el);
}

ui.place.addEventListener('input', () => slideTo({ percent: Number(ui.place.value) }));
// Up, Down, Left and Right move by page in a book whose pages are in the recording; else by 1 percent.
ui.place.addEventListener('keydown', (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey || !book) return;
  const rtl = getComputedStyle(ui.place).direction === 'rtl';
  const step = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : e.key === 'ArrowRight' ? (rtl ? -1 : 1) : e.key === 'ArrowLeft' ? (rtl ? 1 : -1) : 0;
  const pages = slidePages();
  if (!step || !pages.length) return;
  e.preventDefault();
  const clip = slidingTo && 'page' in slidingTo ? slidingTo.page.clipIndex! : clipIndex;
  const here = pages.filter((p) => p.clipIndex! <= clip).length - 1;
  const page = pages[Math.min(pages.length - 1, Math.max(0, here + step))];
  if (page) slideTo({ page });
});

function updateNow(): void {
  updatePlace();
  const { heading, page, time } = location();
  setText(ui.nowHeading, heading ?? '');
  setText(ui.nowPage, page ?? '');
  setText($('ui-playing-place'), [heading, page].filter(Boolean).join(' · '));
  setText(ui.nowTime, time ?? '');
  const current = currentTocItem();
  const inTree = ui.tocTree.contains(document.activeElement);
  for (const { item, el } of tocItems) {
    if (item !== current) {
      el.removeAttribute('aria-current');
      continue;
    }
    if (el.getAttribute('aria-current') === 'location') continue;
    el.setAttribute('aria-current', 'location');
    if (el.hidden) revealTocItem(tocItems.findIndex((t) => t.el === el));
    // Tabbing into the contents lands on the current entry, which is kept in view.
    if (!inTree && !el.hidden) {
      for (const t of tocItems) t.el.tabIndex = -1;
      el.tabIndex = 0;
      el.scrollIntoView({ block: 'nearest' });
    }
  }
}

/** eBraille: switches between print text (translated) and the braille itself, and reopens the book. */
async function toggleBraillePrint(): Promise<void> {
  // Only in an eBraille book: elsewhere it changes nothing (a tester pressed it in an EPUB).
  if (!book || book.format !== 'ebraille') return announce(t('This works only in eBraille books.'));
  settings.brailleAsPrint = settings.brailleAsPrint === false;
  saveSettings();
  await openBook(book, settings.brailleAsPrint ? t('Showing print text.') : t('Showing braille.'));
}

function whereAmI(): void {
  if (!book) return announce(t('No book open. Press Control B for My books, or Control O to open a book.'));
  showInfo($<HTMLDialogElement>('ui-info'), t('Where am I?'), whereAmISections(), infoBook(), percentThrough());
}

/** Where am I: the place in the book, how reading is set up, and how long this book has been read. */
function whereAmISections(): InfoSection[] {
  if (!book) return [];
  const { heading } = location();
  const pageLabel = usesClips() ? currentPage(book, clipIndex)?.label : undefined;
  const order = book.readingOrder;
  const sectionAt = usesClips()
    ? order.findIndex((r) => r.path.toLowerCase() === book!.narration[clipIndex]?.text?.path.toLowerCase())
    : order.findIndex((r) => r.path.toLowerCase() === view.currentPath?.toLowerCase());
  const lastPage = book.pageList.at(-1)?.label;
  const percent = percentThrough();
  const elapsed = usesClips() && timeline.duration > 0 ? timeline.startOf(clipIndex) : undefined;
  const left = elapsed === undefined ? undefined : timeline.duration - elapsed;
  const stats = readingStats.current();
  const day = (ms: number) => new Date(ms).toLocaleDateString(language(), { day: 'numeric', month: 'long', year: 'numeric' });
  const minutes = (s: number) => (s < 60 ? t('less than a minute') : spokenDuration(s));
  return [
    {
      heading: t('Your place'),
      rows: [
        [t('Book'), book.metadata.title || ui.title.textContent || undefined],
        [t('Contents entry'), currentTocItem()?.label],
        [t('Heading'), heading],
        [t('Section'), sectionAt >= 0 ? t('{number} of {total}', { number: sectionAt + 1, total: order.length }) : undefined],
        [t('Page'), pageLabel ? (lastPage ? t('{number} of {total}', { number: pageLabel, total: lastPage }) : pageLabel) : undefined],
        [t('Through the book'), percent !== undefined && !Number.isNaN(percent) ? t('{percent} percent', { percent: Math.round(percent) }) : undefined],
        [t('Time'), elapsed !== undefined ? t('{time} of {total}', { time: formatTime(elapsed), total: formatTime(timeline.duration) }) : undefined],
        [
          t('Time left'),
          left !== undefined
            ? rate !== 1
              ? t('{left}, {leftAtSpeed} at speed {rate}', { left: minutes(left), leftAtSpeed: minutes(left / rate), rate })
              : minutes(left)
            : undefined,
        ],
      ],
    },
    {
      heading: t('Reading'),
      rows: [
        [t('Mode'), srMode ? t('{mode}, screen reader mode', { mode: modeLabel(mode) }) : modeLabel(mode)],
        [t('Speed'), String(rate)],
        [t('Voice reads in'), !usesClips() && place ? languageName(blockLanguage(place, view.lang)) : undefined],
        [t('Now'), isPlaying() ? t('Playing') : t('Paused')],
        [t('Highlight here'), highlightHere()],
        [t('Bookmarks in this book'), String(bookmarks.all().length)],
        [t('Highlights in this book'), String(highlights.all().length)],
        [t('Sleep timer'), sleepTimerLeft() ?? t('Off')],
      ],
    },
    {
      heading: t('Reading time'),
      rows: stats
        ? [
            [t('This time'), minutes(stats.session)],
            [t('In all'), minutes(stats.seconds)],
            [t('Times opened'), String(stats.opens)],
            [t('First opened'), day(stats.first)],
          ]
        : [],
    },
  ];
}

// ---- settings -----------------------------------------------------------------------

function setRate(next: number, quiet = false): void {
  rate = next;
  recorded?.setRate(rate);
  speech.setRate(rate);
  ui.speed.value = ui.playerSpeed.value = String(rate);
  settings.rate = rate;
  saveSettings();
  if (!quiet) announce(t('Speed {rate}', { rate }));
}

function setHeadingDepth(level: number, quiet = false): void {
  headingLevel = level;
  settings.headingLevel = level;
  saveSettings();
  $<HTMLSelectElement>('ui-set-depth').value = String(level);
  window.reader.headingDepthChanged(level);
  if (!quiet) announce(level === 0 ? t('Headings: all levels') : level === 1 ? t('Headings: level 1 only') : t('Headings: levels 1 to {level}', { level }));
}

function fillVoices(): void {
  const select = $<HTMLSelectElement>('ui-set-voice');
  const voices = speechSynthesis.getVoices();
  select.replaceChildren(new Option(t("Automatic (matches the book's language)"), ''));
  for (const v of voices) select.add(new Option(`${v.name} (${v.lang})`, v.name));
  select.value = voices.some((v) => v.name === settings.voice) ? settings.voice : '';
}

// Toolbar buttons show an icon; their text is still their name for screen readers, and is
// shown beside the icon when the setting asks for it.
const ICONS: Record<string, string> = {
  library: 'M4 4h3v16H4zM10 4h3v16h-3zM15.5 5l2.9-.8 3.6 15-2.9.8z',
  open: 'M3 7V5a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zM3 9h18',
  catalogs: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM3 12h18M12 3c3.5 3 3.5 15 0 18M12 3c-3.5 3-3.5 15 0 18',
  settings: 'M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M15 4v4M9 10v4M17 16v4',
  play: 'M8 5v14l11-7z',
  pause: 'M7 5h3v14H7zM14 5h3v14h-3z',
  'prev-heading': 'M5 4h14M12 20V8M7 13l5-5 5 5',
  'prev-phrase': 'M6 6v12M18 6l-9 6 9 6z',
  'next-phrase': 'M18 6v12M6 6l9 6-9 6z',
  'next-heading': 'M5 20h14M12 4v12M7 11l5 5 5-5',
  contents: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  bookmarks: 'M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z',
  highlights: 'M4 20h16M6 16l1-4 9-9 4 4-9 9-4 1z',
  display: 'M3 19l5-14 5 14M5 14h6M15 19l3.5-9 3.5 9M16.2 16h4.6',
  help: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.7.4-1.1.9-1.1 1.8M12 17h.01',
  goto: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h6M9 17h4',
};

function setButton(button: HTMLButtonElement, label: string, icon: string): void {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', ICONS[icon] ?? '');
  svg.append(path);
  const text = document.createElement('span');
  text.className = 'ui-btn-text';
  text.textContent = label;
  button.replaceChildren(svg, text);
  button.dataset.tip = label;
}

function applyToolbarText(): void {
  for (const bar of document.querySelectorAll('.ui-controls')) bar.classList.toggle('icons-only', !settings.toolbarText);
}

// Settings is in tabs (Reading aloud, Display, Navigation, Screen reader, General); it opens
// on the tab last used.
const showSettingsTab = makeTabs($('ui-settings-tabs'), $('ui-settings-dialog'));
{
  // Down the side in a wide window, across the top in a narrow one (styles.css).
  const wide = window.matchMedia('(min-width: 52em)');
  const orient = () => $('ui-settings-tabs').setAttribute('aria-orientation', wide.matches ? 'vertical' : 'horizontal');
  wide.addEventListener('change', orient);
  orient();
}
$('ui-speed-slower').addEventListener('click', () => stepRate(-1));
$('ui-speed-faster').addEventListener('click', () => stepRate(1));

function showSettings(): void {
  const dialog = $<HTMLDialogElement>('ui-settings-dialog');
  fillVoices();
  ui.speed.value = String(rate);
  $<HTMLSelectElement>('ui-set-depth').value = String(headingLevel);
  $<HTMLSelectElement>('ui-set-toc-depth').value = String(settings.tocDepth);
  $<HTMLInputElement>('ui-set-sr').checked = srMode;
  $<HTMLInputElement>('ui-set-toolbar-text').checked = settings.toolbarText;
  $<HTMLInputElement>('ui-set-open-last').checked = settings.openLast;
  $<HTMLInputElement>('ui-set-native').checked = settings.nativeBox;
  $<HTMLSelectElement>('ui-set-skip').value = String(settings.skipSeconds);
  $<HTMLInputElement>('ui-set-read-pages').checked = settings.readAloud.pageNumbers;
  $<HTMLInputElement>('ui-set-read-notes').checked = settings.readAloud.notes;
  $<HTMLInputElement>('ui-set-read-sidebars').checked = settings.readAloud.sidebars;
  $<HTMLInputElement>('ui-set-read-pictures').checked = settings.readAloud.pictures;
  void window.reader.getTheme().then((theme) => ($<HTMLSelectElement>('ui-set-theme').value = theme));
  display.refresh();
  openDialog(dialog, () => $('ui-settings-title'));
}

function stepRate(direction: 1 | -1): void {
  const i = RATES.indexOf(rate);
  const next = RATES[Math.min(RATES.length - 1, Math.max(0, i + direction))]!;
  if (next !== rate) setRate(next);
}

function showHelp(): void {
  const dialog = $<HTMLDialogElement>('ui-help');
  if (!dialog.dataset.wired) {
    dialog.dataset.wired = '1';
    dialog.addEventListener('click', (e) => {
      const to = (e.target as HTMLElement).closest<HTMLElement>('[data-help]')?.dataset.help;
      if (to) $(to).focus();
    });
    $('ui-help-guide').addEventListener('click', () => {
      dialog.close();
      handle('user-guide');
    });
  }
  openDialog(dialog, () => $('ui-help-title'));
}

/** About AbleRead: version, Saksham, copyright, licence and third-party software. */
async function showAbout(): Promise<void> {
  const dialog = $<HTMLDialogElement>('ui-about');
  $('ui-about-version').textContent = t('Version {version}', { version: await window.reader.version() });
  if (!dialog.dataset.wired) {
    dialog.dataset.wired = '1';
    dialog.addEventListener('click', (e) => {
      const url = (e.target as HTMLElement).closest<HTMLElement>('[data-about-link]')?.dataset.aboutLink;
      if (url) window.reader.openAboutLink(url);
    });
  }
  openDialog(dialog, () => $('ui-about-title'));
}

/**
 * In a narrow or zoomed-in window the contents would squeeze the book's text into a thin column
 * (WCAG 1.4.10), so they are folded away (styles.css) and open over the text while in use.
 */
const narrow = window.matchMedia('(max-width: 52em)');
let boxCovered = false;
function showContents(open: boolean): void {
  if (open === document.body.classList.contains('toc-open')) return;
  document.body.classList.toggle('toc-open', open);
  // The Windows text box is drawn above the page, so it makes way for the contents.
  if (open && narrow.matches) {
    nativeHost?.cover(true);
    boxCovered = true;
  } else if (!open && boxCovered) {
    boxCovered = false;
    nativeHost?.cover(false);
  }
}
ui.toc.addEventListener('focusout', (e) => {
  // Not when the whole window loses focus: the contents are still there on coming back.
  if (document.hasFocus() && !ui.toc.contains(e.relatedTarget as Node | null)) showContents(false);
});
// The panel is hidden when narrow, so make sure the keyboard isn't left inside it.
narrow.addEventListener('change', () => {
  if (narrow.matches && ui.toc.contains(document.activeElement)) showContents(true);
});

function focusToc(): void {
  showContents(true);
  const current = tocItems.findIndex(({ el }) => el.getAttribute('aria-current') === 'location');
  if (tocItems.length) focusTocItem(current >= 0 ? current : 0);
  else ui.toc.focus();
}

// ---- commands -----------------------------------------------------------------------

async function openFromDialog(): Promise<void> {
  const info = await window.reader.openBookDialog();
  if (info) await openBook(info);
}

async function openSample(): Promise<void> {
  const info = await window.reader.openSampleBook();
  if (info) await openBook(info);
}

async function openUserGuide(): Promise<void> {
  const info = await window.reader.openUserGuide();
  if (info) await openBook(info);
}

function handle(command: Command): void {
  log(`Command: ${command}`);
  if (command.startsWith('level-')) return setHeadingDepth(Number(command.slice(6)));
  if (command === 'settings') return showSettings();
  if (command === 'open') return void openFromDialog();
  if (command === 'library') return void goHome();
  if (command === 'close-book') return void closeBook();
  if (command === 'catalogs') return openLibrary();
  if (command === 'help') return showHelp();
  if (command === 'user-guide') return void openUserGuide();
  if (command === 'about') return void showAbout();
  if (command === 'sr-mode') return void toggleScreenReaderMode();
  if (command === 'braille-print') return void toggleBraillePrint();
  if (command === 'sleep-timer') return sleepTimerPrompt();
  if (command === 'show-highlights') return setHighlightsShown(!highlightsShown);
  if (!book) return announce(t('No book open. Press Control B for My books, or Control O to open a book.'));
  // From My books, a command that moves in the open book goes back to it; Play and the speed don't.
  if (home && !['toggle-play', 'faster', 'slower', 'windows-voice', 'sleep-timer', 'where-am-i', 'book-info'].includes(command)) leaveHome();
  // In screen reader mode, headings and pages move the text cursor through the whole book.
  if (showingPlain() && plain.ready && !isPlaying()) {
    const back = command.startsWith('prev-') ? -1 : 1;
    if (command === 'next-heading' || command === 'prev-heading') {
      return plain.go('heading', back, 'heading', undefined, headingLevel || undefined);
    }
    if (command === 'next-page' || command === 'prev-page') return plain.go('page', back, 'page');
  }
  if (command === 'next-section' || command === 'prev-section') return void stepSection(command === 'next-section' ? 1 : -1);
  switch (command) {
    case 'toggle-play':
      return togglePlay();
    case 'next-phrase':
      return stepPhrase(1);
    case 'prev-phrase':
      return stepPhrase(-1);
    case 'next-heading':
      return void stepHeading(1);
    case 'prev-heading':
      return void stepHeading(-1);
    case 'next-page':
      return void stepPage(1);
    case 'prev-page':
      return void stepPage(-1);
    case 'goto-page':
      return goToPagePrompt();
    case 'skip-back':
      return skipBySeconds(-1);
    case 'skip-forward':
      return skipBySeconds(1);
    case 'goto-time':
      return goToTimePrompt();
    case 'step-out':
      return void stepOut();
    case 'read-selection':
      return void readSelection();
    case 'go-back':
      return void stepHistory(-1);
    case 'go-forward':
      return void stepHistory(1);
    case 'add-bookmark':
      return bookmarks.add();
    case 'bookmarks':
      return bookmarks.open();
    case 'add-highlight':
      return void highlights.add();
    case 'highlights':
      return highlights.open();
    case 'next-highlight':
    case 'prev-highlight':
      return void stepHighlight(command === 'next-highlight' ? 1 : -1);
    case 'faster':
      return stepRate(1);
    case 'slower':
      return stepRate(-1);
    case 'windows-voice':
      return void toggleWindowsVoice();
    case 'focus-toc':
      return focusToc();
    case 'focus-text':
      return mode === 'audio' ? announce(t('The narration plays without text.')) : focusPlace();
    case 'where-am-i':
      return whereAmI();
    case 'book-info':
      return book
        ? showInfo($<HTMLDialogElement>('ui-info'), t('Book information: {title}', { title: book.metadata.title || ui.title.textContent || '' }), bookInfoSections(book, spokenDuration), infoBook())
        : announce(t('No book open. Press Control B for My books, or Control O to open a book.'));
  }
}

// ---- wiring -------------------------------------------------------------------------

// The page carries a warning for when it is opened outside the app (e.g. in a plain browser).
document.getElementById('ui-not-app')?.remove();

function fillSpeeds(): void {
  for (const select of [ui.speed, ui.playerSpeed]) {
    select.replaceChildren(...RATES.map((r) => new Option(r === 1 ? t('Normal (1×)') : `${r}×`, String(r))));
    select.value = String(rate);
    select.onchange = () => setRate(Number(select.value));
  }
}
fillSpeeds();
setRate(rate, true);
setHeadingDepth(headingLevel, true);
function labelToolbar(): void {
  for (const [button, label, icon] of [
    [ui.library, t('My books'), 'library'],
    [ui.open, t('Open book'), 'open'],
    [ui.catalogs, t('Online libraries'), 'catalogs'],
    [$<HTMLButtonElement>('ui-settings'), t('Settings'), 'settings'],
    [ui.prevHeading, t('Previous heading'), 'prev-heading'],
    [ui.prevPhrase, t('Previous phrase'), 'prev-phrase'],
    [ui.nextPhrase, t('Next phrase'), 'next-phrase'],
    [ui.nextHeading, t('Next heading'), 'next-heading'],
    [ui.goto, t('Go to page'), 'goto'],
    [$<HTMLButtonElement>('ui-contents'), t('Contents'), 'contents'],
    [$<HTMLButtonElement>('ui-bookmarks'), t('Bookmarks'), 'bookmarks'],
    [$<HTMLButtonElement>('ui-highlights'), t('Highlights'), 'highlights'],
    [$<HTMLButtonElement>('ui-display'), t('Display'), 'display'],
    [$<HTMLButtonElement>('ui-help-button'), t('Help'), 'help'],
  ] as const) {
    setButton(button, label, icon);
  }
  const playing = isPlaying();
  setButton(ui.play, playing ? t('Pause') : t('Play'), playing ? 'pause' : 'play');
}
labelToolbar();
applyToolbarText();

// The app's language (issue #27): Settings, General. The menus are the main process's; the
// window's own text is translated in place, and later messages are written in the new language.
{
  const select = $<HTMLSelectElement>('ui-set-language');
  const fill = (info: LanguageInfo) => {
    const system = info.available.find((l) => l.code === (info.choice === 'auto' ? info.language : ''))?.name;
    select.replaceChildren(
      new Option(system ? t('Same as Windows ({language})', { language: system }) : t('Same as Windows'), 'auto'),
      ...info.available.map((l) => new Option(l.name, l.code)),
    );
    select.value = info.choice;
  };
  void window.reader.getLanguage().then(fill);
  select.addEventListener('change', async () => {
    const info = await window.reader.setLanguage(select.value);
    setLanguage(info.language);
    // The menus are made afresh.
    syncModeUi();
    translateDom();
    labelToolbar();
    fillSpeeds();
    if (!book) {
      ui.title.textContent = t('No book open');
    }
    await menuBar?.reload();
    fill(info);
    announce(t('App language: {language}. Some messages change the next time they are shown.', { language: select.selectedOptions[0]?.text ?? info.language }));
  });
}
// Each toolbar is one Tab stop; Left and Right (and Home, End) move between its buttons.
for (const toolbar of document.querySelectorAll<HTMLElement>('.ui-controls')) {
  const tools = () => [...toolbar.querySelectorAll<HTMLButtonElement>('button')].filter((b) => !b.disabled && b.offsetParent !== null);
  const current = (b: HTMLButtonElement) => {
    for (const t of tools()) t.tabIndex = t === b ? 0 : -1;
  };
  // The player's Tab stop is Play until another button is used.
  for (const b of toolbar.querySelectorAll('button')) b.tabIndex = b === ui.play || b === ui.library ? 0 : -1;
  toolbar.addEventListener('focusin', (e) => {
    if (e.target instanceof HTMLButtonElement) current(e.target);
  });
  toolbar.addEventListener('keydown', (e) => {
    const list = tools();
    const i = list.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    const next =
      e.key === 'ArrowRight' ? list[(i + 1) % list.length]
      : e.key === 'ArrowLeft' ? list[(i - 1 + list.length) % list.length]
      : e.key === 'Home' ? list[0]
      : e.key === 'End' ? list[list.length - 1]
      : undefined;
    if (!next || e.altKey || e.ctrlKey) return;
    e.preventDefault();
    current(next);
    next.focus();
  });
}
$('ui-set-native').addEventListener('change', (e) => {
  settings.nativeBox = (e.target as HTMLInputElement).checked;
  saveSettings();
  void chooseTextBox();
});
$('ui-set-theme').addEventListener('change', (e) => void window.reader.setTheme((e.target as HTMLSelectElement).value as AppTheme));
$('ui-set-open-last').addEventListener('change', (e) => {
  settings.openLast = (e.target as HTMLInputElement).checked;
  saveSettings();
});
$('ui-set-toolbar-text').addEventListener('change', (e) => {
  settings.toolbarText = (e.target as HTMLInputElement).checked;
  saveSettings();
  applyToolbarText();
});
speech.voice = settings.voice;
settings.readAloud = { ...DEFAULT_READ_ALOUD, ...settings.readAloud };
setReadAloudOptions(settings.readAloud);
for (const [id, key] of [
  ['ui-set-read-pages', 'pageNumbers'],
  ['ui-set-read-notes', 'notes'],
  ['ui-set-read-sidebars', 'sidebars'],
  ['ui-set-read-pictures', 'pictures'],
] as const) {
  $(id).addEventListener('change', (e) => {
    settings.readAloud = { ...settings.readAloud, [key]: (e.target as HTMLInputElement).checked };
    setReadAloudOptions(settings.readAloud);
    if (recorded) recorded.skip = settings.readAloud;
    saveSettings();
  });
}
for (const s of SKIP_SECONDS) $<HTMLSelectElement>('ui-set-skip').add(new Option(tp('{count} second', '{count} seconds', s), String(s)));
if (!(SKIP_SECONDS as readonly number[]).includes(settings.skipSeconds)) settings.skipSeconds = 10;
$('ui-set-skip').addEventListener('change', (e) => {
  settings.skipSeconds = Number((e.target as HTMLSelectElement).value);
  saveSettings();
});
// Swipes on the book text (issue #33): one finger on a touch screen, two on a touchpad. Never
// while Narrator runs, which has its own touch and touchpad gestures.
{
  const swipeOn = () => settings.gestures && !narratorOn && !!book;
  const onGesture = (gesture: Gesture) => {
    if (!swipeOn()) return;
    window.reader?.log('info', `Gesture: ${gesture}`);
    // Left moves on, as turning a page; in a right-to-left book right moves on.
    const rtl = book?.metadata.direction === 'rtl' || (!book?.metadata.direction && languageDirection(book?.metadata.language) === 'rtl');
    const on = (gesture.endsWith('left') ? 1 : -1) * (rtl ? -1 : 1);
    const by = gesture.startsWith('two-swipe') ? 'heading' : settings.swipeBy;
    if (gesture === 'two-tap') return handle('toggle-play');
    handle(`${on > 0 ? 'next' : 'prev'}-${by}` as Command);
  };
  // Screen reader mode's native text box gets the touchpad itself, not the page (issue #38).
  window.reader?.native.onSwipe((direction) => onGesture(`swipe-${direction}`));
  for (const area of [ui.text, ui.plain]) {
    watchGestures(area, onGesture, swipeOn);
    // A precision touchpad's two-finger swipe arrives as sideways scrolling. One swipe, then a
    // pause before the next, so a long swipe doesn't move several times.
    let sideways = 0;
    let quietUntil = 0;
    let resetTimer: ReturnType<typeof setTimeout> | undefined;
    area.addEventListener(
      'wheel',
      (e) => {
        if (!swipeOn() || e.ctrlKey || Math.abs(e.deltaX) < Math.abs(e.deltaY) * 2) return;
        // A wide table that scrolls sideways keeps its scrolling.
        for (let el = e.target instanceof Element ? e.target : null; el && el !== area.parentElement; el = el.parentElement) {
          if (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return;
        }
        clearTimeout(resetTimer);
        resetTimer = setTimeout(() => (sideways = 0), 250);
        if (e.timeStamp < quietUntil) return;
        sideways += e.deltaX;
        if (Math.abs(sideways) < 120) return;
        // Fingers moving left scroll right (positive deltaX): the same as a swipe left.
        onGesture(sideways > 0 ? 'swipe-left' : 'swipe-right');
        sideways = 0;
        quietUntil = e.timeStamp + 600;
      },
      { passive: true },
    );
  }
  const gesturesBox = $<HTMLInputElement>('ui-set-gestures');
  const swipeBy = $<HTMLSelectElement>('ui-set-swipe-by');
  gesturesBox.checked = settings.gestures;
  swipeBy.value = settings.swipeBy;
  swipeBy.disabled = !settings.gestures;
  gesturesBox.addEventListener('change', () => {
    settings.gestures = gesturesBox.checked;
    swipeBy.disabled = !settings.gestures;
    saveSettings();
  });
  swipeBy.addEventListener('change', () => {
    settings.swipeBy = swipeBy.value as Settings['swipeBy'];
    saveSettings();
  });
}
ui.sleepMinutes.add(new Option(t('Off'), '0'));
for (const m of SLEEP_TIMER_MINUTES) {
  ui.sleepMinutes.add(new Option(m < 60 || m % 60 ? tp('{count} minute', '{count} minutes', m) : tp('{count} hour', '{count} hours', m / 60), String(m)));
}
$<HTMLButtonElement>('ui-settings').addEventListener('click', () => handle('settings'));
$('ui-set-depth').addEventListener('change', (e) => setHeadingDepth(Number((e.target as HTMLSelectElement).value)));
$('ui-set-voice').addEventListener('change', (e) => {
  settings.voice = (e.target as HTMLSelectElement).value;
  speech.voice = settings.voice;
  saveSettings();
});
// The voices Windows gives AbleRead, in the log: testers' "no voice for English" reports need
// to show which voices the app could see (voices used only by a screen reader don't count).
let loggedVoices = '';
function logVoices(): void {
  const list = speechSynthesis.getVoices().map((v) => `${v.name} (${v.lang})`).join('; ');
  if (list === loggedVoices) return;
  loggedVoices = list;
  log(`Voices: ${list || 'none'}`);
}
speechSynthesis.addEventListener('voiceschanged', () => {
  logVoices();
  if ($<HTMLDialogElement>('ui-settings-dialog').open) fillVoices();
});
logVoices();
$('ui-set-toc-depth').addEventListener('change', (e) => {
  settings.tocDepth = Number((e.target as HTMLSelectElement).value);
  saveSettings();
  renderToc();
  if (book) updateNow();
});
$('ui-set-sr').addEventListener('change', (e) => {
  if ((e.target as HTMLInputElement).checked !== srMode) void toggleScreenReaderMode();
});
ui.library.addEventListener('click', () => handle('library'));
ui.open.addEventListener('click', () => handle('open'));
ui.catalogs.addEventListener('click', () => handle('catalogs'));
// The start screen's three choices are a list for the arrow keys, as My books is.
makeRovingList(document.querySelector<HTMLElement>('.ui-start-actions')!, 'button', true);
$('ui-start-open').addEventListener('click', () => handle('open'));
$('ui-start-catalogs').addEventListener('click', () => handle('catalogs'));
for (const id of ['ui-start-sample', 'ui-home-sample']) $(id).addEventListener('click', () => void openSample());
$('ui-contents').addEventListener('click', () => handle('focus-toc'));
$('ui-bookmarks').addEventListener('click', () => handle('bookmarks'));
$('ui-highlights').addEventListener('click', () => handle('highlights'));
$('ui-help-button').addEventListener('click', () => handle('help'));
$('ui-sr-off').addEventListener('click', () => handle('sr-mode'));
$('ui-display').addEventListener('click', () => {
  showSettingsTab(2);
  showSettings();
});
ui.play.addEventListener('click', () => handle('toggle-play'));
ui.prevHeading.addEventListener('click', () => handle('prev-heading'));
ui.prevPhrase.addEventListener('click', () => handle('prev-phrase'));
ui.nextPhrase.addEventListener('click', () => handle('next-phrase'));
ui.nextHeading.addEventListener('click', () => handle('next-heading'));
ui.goto.addEventListener('click', () => handle('goto-page'));
ui.voiceToggle.addEventListener('change', () => handle('windows-voice'));
window.reader.onCommand(handle);
showScreenReaderMode();
// "Version 0.7.1" in My books and in Help, so anyone can tell which build is installed.
void window.reader.version().then((v) => {
  for (const el of document.querySelectorAll<HTMLElement>('[data-version]')) el.textContent = t('AbleRead version {version}', { version: v });
});
ui.srToggle.addEventListener('change', () => {
  if (ui.srToggle.checked !== srMode) void toggleScreenReaderMode();
});
applyView();

window.readerDebug = {
  command: handle,
  /** Screen reader mode: the book's last equation in its window. */
  openEquation: () => {
    const item = plain.book?.items.filter((i) => i.kind === 'math').at(-1);
    if (item) showMath(item.html ?? '', item.label);
  },
  state: () => ({
    title: book?.metadata.title,
    mode,
    voiceChoice: { available: !ui.voiceToggle.disabled, on: ui.voiceToggle.checked },
    source: audioSource(),
    clipIndex,
    time: recorded?.time,
    playing: isPlaying(),
    heading: location().heading,
    page: location().page,
    tocEntries: book ? flattenToc(book.toc).length : 0,
    textLength: ui.text.textContent?.length ?? 0,
    highlighted: view.current?.id,
    place: place?.textContent?.replace(/\s+/g, ' ').trim().slice(0, 60),
    caret: plain.ready ? plain.caret : undefined,
    caretLine: plain.ready ? plain.lineAt(plain.caret).slice(0, 60) : undefined,
  }),
};

// The theme changed (Windows' or Settings): the Windows text box takes the page's new colours.
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => nativeHost?.restyle());

void chooseTextBox();

// Start where the reader left off: the book given on the command line; else, if Settings
// asks for it and AbleRead was not closed in My books, the last book read, at its saved place;
// else My books.
void window.reader.initialBook().then(async (info) => {
  if (info) return openBook(info);
  if (settings.openLast && localStorage.getItem(CLOSED_AT_HOME_KEY) !== '1') {
    const last = (await window.reader.listLibrary())[0];
    if (last) {
      try {
        return await openBook(await window.reader.openFromLibrary(last.id));
      } catch {
        // Moved or deleted: My books says so when it is opened from there.
      }
    }
  }
  await goHome();
});
