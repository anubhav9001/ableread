import type { BookKind, PublicationData, SugamyaBook, SugamyaPage, SugamyaRequest } from '@ableread/engine';

/** A publication as sent to the reader window. Its files are served at reader://book/<path>. */
export type BookInfo = PublicationData & {
  /** Its entry in My books, for keeping how far it has been read. */
  libraryId?: string;
};

/** The app's theme: "system" is the same as Windows. */
export type AppTheme = 'system' | 'light' | 'dark';

/** Commands sent from the application menu (and its keyboard shortcuts) to the reader window. */
export const COMMANDS = [
  'open',
  'library',
  'close-book',
  'catalogs',
  'toggle-play',
  'next-phrase',
  'prev-phrase',
  'next-heading',
  'prev-heading',
  'next-page',
  'prev-page',
  'next-section',
  'prev-section',
  'goto-page',
  'skip-back',
  'skip-forward',
  'goto-time',
  'step-out',
  'read-selection',
  'sleep-timer',
  'go-back',
  'go-forward',
  'add-bookmark',
  'bookmarks',
  'add-highlight',
  'highlights',
  'next-highlight',
  'prev-highlight',
  'show-highlights',
  'faster',
  'slower',
  'windows-voice',
  'level-0',
  'level-1',
  'level-2',
  'level-3',
  'level-4',
  'level-5',
  'level-6',
  'focus-toc',
  'focus-text',
  'where-am-i',
  'book-info',
  'sr-mode',
  'braille-print',
  'settings',
  'help',
  'user-guide',
  'about',
] as const;
export type Command = (typeof COMMANDS)[number];

/** Reading a book that has narration with the Windows voice instead: whether this book has the choice, and it is on. */
export interface VoiceChoice {
  available: boolean;
  on: boolean;
}

/** A book as an online library lists it, to know it again in My books. */
export interface AskedBook {
  title: string;
  /** What tells its copies apart: the format on Sugamya Pustakalaya, the book's address elsewhere. */
  key: string;
  authors?: string[];
}

/** One book in "My books". */
export interface LibraryEntry {
  id: string;
  title: string;
  authors: string[];
  format: BookInfo['format'];
  /** Its text and audio; undefined until AbleRead has looked into the book. */
  kind?: BookKind;
  /** Downloaded by the app into its own folder (removing it deletes the file). */
  downloaded: boolean;
  /** Milliseconds since 1970. */
  lastOpened: number;
  /** Milliseconds since 1970. */
  addedAt: number;
  /** The file has been moved or deleted since. */
  missing: boolean;
  /** Where the book came from; undefined for books listed before AbleRead kept this. */
  source?: BookSource;
  /** The reader's own shelves, for example "Class 12". */
  tags: string[];
  /** Read to the end, or marked finished. */
  finished: boolean;
  /** How far through the book the reader is, 0 to 100; undefined for books not read since AbleRead kept this. */
  percent?: number;
  language?: string;
  publisher?: string;
  narrators: string[];
  /** What the book says about its accessibility, as name and value. */
  accessibility: { name: string; value: string }[];
  /** A small cover picture's address, when the book has a cover. */
  cover?: string;
}

/** Sugamya Pustakalaya, Project Gutenberg, or a file opened from this computer. */
export type BookSource = 'sugamya' | 'gutenberg' | 'device';

/** What can be changed about a book in My books. */
export interface LibraryPatch {
  tags?: string[];
  finished?: boolean;
  percent?: number;
}

/** One entry of the app's menu, as the in-window menu bar draws it. */
export interface MenuEntry {
  /** Position in the menu, e.g. "0.3" (File, fourth item); used to run it. */
  path: string;
  type: 'normal' | 'separator' | 'submenu' | 'checkbox' | 'radio';
  /** Label with its access key marked by "&", as in "&Open book…". */
  label: string;
  accelerator: string;
  enabled: boolean;
  checked: boolean;
  submenu?: MenuEntry[];
}

/** The API the preload script exposes to the reader window as `window.reader`. */
export interface ReaderApi {
  openBookDialog(): Promise<BookInfo | null>;
  /** AbleRead has found out what a book in My books has. */
  onBookKind(listener: (id: string, format: BookInfo['format'], kind: BookKind) => void): void;
  /** Opens the sample book that comes with AbleRead (text and recorded audio). */
  openSampleBook(): Promise<BookInfo | null>;
  /** Opens the user guide that comes with AbleRead; it is not listed in My books. */
  openUserGuide(): Promise<BookInfo | null>;
  /** The app's language: the reader's choice ("auto" follows Windows), the one in use, and the choices (issue #27). */
  getLanguage(): Promise<LanguageInfo>;
  /** Changes the app's language; the menus change at once, and the window applies the answer. */
  setLanguage(choice: string): Promise<LanguageInfo>;
  /** The app's theme: the same as Windows, light or dark. */
  getTheme(): Promise<AppTheme>;
  setTheme(choice: AppTheme): Promise<void>;
  /** Fetches an online catalogue feed (OPDS) as text. */
  fetchCatalog(url: string): Promise<string>;
  /** Fetches a Sugamya Pustakalaya result page (XML); the path comes from sugamyaPath(). */
  fetchSugamya(path: string): Promise<string>;
  /** The reader's Sugamya Pustakalaya account (main/sugamya-account.ts); the password never comes back. */
  sugamya: {
    account(): Promise<{ user: string; name: string } | null>;
    signIn(user: string, password: string): Promise<{ user: string; name: string }>;
    signOut(): Promise<void>;
    /** Asks the library for a book; resolves to the library's reply. */
    request(bookId: string, format: string, title?: string): Promise<string>;
    requests(): Promise<SugamyaRequest[]>;
    /** A page of the books the reader has downloaded from the library. */
    history(page: number): Promise<SugamyaPage<SugamyaBook>>;
    /** How the library tells the reader a book is ready, or null when it doesn't say. */
    contact(): Promise<'sms' | 'email' | 'both' | null>;
    /** Changes it; resolves to the library's reply. */
    setContact(contact: 'sms' | 'email' | 'both'): Promise<string>;
    /** Downloads a ready book into My books and opens it; null when the reader cancelled it. */
    download(url: string, asked: AskedBook): Promise<BookInfo | null>;
    /** Opens the library's website (sign-in help) in the browser. */
    openWebsite(url: string): void;
  };
  /** Downloads a book from a catalogue into the app's books folder and opens it; null when the reader cancelled it. */
  downloadBook(url: string, asked: AskedBook): Promise<BookInfo | null>;
  /**
   * Before a download: when My books has this library book, asks the reader what to do. Gives their own
   * copy, opened, or whether to go on with the download.
   */
  askAboutCopy(source: BookSource, asked: AskedBook): Promise<BookInfo | 'download' | 'cancel'>;
  /** Stops the download under way (either library), and deletes what had come. */
  cancelDownload(): void;
  /** Progress of a book download (either library): bytes so far, and the total or 0 when unknown. */
  onDownloadProgress(listener: (received: number, total: number) => void): void;
  /** "My books", most recently read first. */
  listLibrary(): Promise<LibraryEntry[]>;
  openFromLibrary(id: string): Promise<BookInfo>;
  removeFromLibrary(id: string): Promise<void>;
  updateLibrary(id: string, patch: LibraryPatch): Promise<void>;
  /** The open book has been read to its end. */
  bookFinished(): void;
  /** The book passed on the command line, if any. */
  initialBook(): Promise<BookInfo | null>;
  /** The app's version, e.g. "0.7.1". */
  version(): Promise<string>;
  /** Opens one of the About dialog's links (Saksham, the licence, the source) in the browser. */
  openAboutLink(url: string): void;
  onCommand(listener: (command: Command) => void): void;
  voiceChoiceChanged(state: VoiceChoice): void;
  /** Keeps the View menu's Screen reader mode tick in step. */
  screenReaderModeChanged(on: boolean): void;
  /** Keeps the View menu's Show highlights tick in step. */
  highlightsShownChanged(on: boolean): void;
  /**
   * Asks where to save exported highlights (a web page or a text file, as the reader chooses) and
   * saves them; the file's path, or null when cancelled.
   */
  saveExport(name: string, html: string, text: string): Promise<string | null>;
  /** Heading depth for navigation changed (0 = all levels), so the menu shows it. */
  headingDepthChanged(level: number): void;
  bookReady(): void;
  /** The menu as it is right now (ticks and greyed items included). */
  menuEntries(): Promise<MenuEntry[]>;
  /** Runs a menu item, by its path. */
  runMenuItem(path: string): void;
  /** Adds a line to the tester log (pre-release builds only; see main/log.ts). */
  log(level: 'info' | 'warn' | 'error', message: string): void;
  /** Writes the page's saved settings, places and bookmarks to disk now (see renderer/keep-saved.ts). */
  flushStorage(): void;
  /** Whether Narrator is running now, and when that changes. */
  narratorRunning(): Promise<boolean>;
  onNarrator(listener: (running: boolean) => void): void;
  /** Screen reader mode's native Windows text box (see main/native-box.ts). */
  native: {
    available(): Promise<boolean>;
    /** The whole book's text, and the lines in it that read right to left (PlainBook.rtl). */
    setText(text: string, rtl?: [number, number][]): Promise<void>;
    setCaret(offset: number): void;
    /** The text box's selection, as offsets into the whole book. */
    selection(): Promise<{ start: number; end: number }>;
    layout(visible: boolean, x: number, y: number, w: number, h: number): void;
    style(fg: string, bg: string, face: string, px: number): void;
    focus(): void;
    /** Speaks through NVDA directly when it runs; false when it doesn't (then use the live region). */
    say(message: string): Promise<boolean>;
    onCaret(listener: (offset: number) => void): void;
    onKey(listener: (key: { key: string; code: string; shift: boolean; caret: number }) => void): void;
    onTab(listener: (shift: boolean) => void): void;
    onMenu(listener: (letter: string | null) => void): void;
    onFocused(listener: (focused: boolean) => void): void;
    /** A two-finger sideways touchpad swipe in the box. */
    onSwipe(listener: (direction: 'left' | 'right') => void): void;
  };
  /** Gives the keyboard back to the page when the native box has it. */
  focusPage(why?: string): void;
}

/** The app's language (issue #27). */
export interface LanguageInfo {
  /** "auto" (follow Windows) or a language code. */
  choice: string;
  /** The language in use. */
  language: string;
  /** Languages with translations, each named in itself. */
  available: { code: string; name: string }[];
}
