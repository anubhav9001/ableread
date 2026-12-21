import { contextBridge, ipcRenderer } from 'electron';
import type { Command, ReaderApi } from '../shared/api';

const api: ReaderApi = {
  openBookDialog: () => ipcRenderer.invoke('open-book-dialog'),
  openSampleBook: () => ipcRenderer.invoke('open-sample-book'),
  getLanguage: () => ipcRenderer.invoke('language-get'),
  setLanguage: (choice: string) => ipcRenderer.invoke('language-set', choice),
  fetchCatalog: (url) => ipcRenderer.invoke('catalog-fetch', url),
  fetchSugamya: (path) => ipcRenderer.invoke('sugamya-fetch', path),
  sugamya: {
    account: () => ipcRenderer.invoke('sugamya-account'),
    signIn: (user, password) => ipcRenderer.invoke('sugamya-sign-in', user, password),
    signOut: () => ipcRenderer.invoke('sugamya-sign-out'),
    request: (bookId, format, title) => ipcRenderer.invoke('sugamya-request', bookId, format, title),
    requests: () => ipcRenderer.invoke('sugamya-requests'),
    history: (page) => ipcRenderer.invoke('sugamya-history', page),
    contact: () => ipcRenderer.invoke('sugamya-contact'),
    setContact: (contact) => ipcRenderer.invoke('sugamya-set-contact', contact),
    download: (url, title) => ipcRenderer.invoke('sugamya-download', url, title),
    openWebsite: (url) => void ipcRenderer.invoke('open-external', url),
  },
  downloadBook: (url, title) => ipcRenderer.invoke('catalog-download', url, title),
  onDownloadProgress: (listener) => void ipcRenderer.on('download-progress', (_e, received: number, total: number) => listener(received, total)),
  listLibrary: () => ipcRenderer.invoke('library-list'),
  openFromLibrary: (id) => ipcRenderer.invoke('library-open', id),
  removeFromLibrary: (id) => ipcRenderer.invoke('library-remove', id),
  updateLibrary: (id, patch) => ipcRenderer.invoke('library-update', id, patch),
  bookFinished: () => ipcRenderer.send('book-finished'),
  initialBook: () => ipcRenderer.invoke('initial-book'),
  version: () => ipcRenderer.invoke('app-version'),
  openAboutLink: (url) => void ipcRenderer.invoke('open-about-link', url),
  onCommand: (listener) => {
    ipcRenderer.on('command', (_event, command: Command) => listener(command));
  },
  modeChanged: (state) => ipcRenderer.send('mode-changed', state),
  screenReaderModeChanged: (on) => ipcRenderer.send('sr-mode-changed', on),
  highlightsShownChanged: (on) => ipcRenderer.send('highlights-shown-changed', on),
  saveExport: (name, html, text) => ipcRenderer.invoke('save-export', name, html, text),
  headingDepthChanged: (level) => ipcRenderer.send('heading-depth-changed', level),
  bookReady: () => ipcRenderer.send('book-ready'),
  menuEntries: () => ipcRenderer.invoke('menu-entries'),
  runMenuItem: (path) => ipcRenderer.send('menu-run', path),
  log: (level, message) => ipcRenderer.send('log', level, message),
  flushStorage: () => ipcRenderer.send('flush-storage'),
  narratorRunning: () => ipcRenderer.invoke('narrator-running'),
  native: {
    available: () => ipcRenderer.invoke('native-available'),
    setText: (text, rtl) => ipcRenderer.invoke('native-text', text, rtl),
    setCaret: (offset) => ipcRenderer.send('native-set-caret', offset),
    selection: () => ipcRenderer.invoke('native-selection'),
    layout: (visible, x, y, w, h) => ipcRenderer.send('native-layout', visible, x, y, w, h),
    style: (fg, bg, face, px) => ipcRenderer.send('native-style', fg, bg, face, px),
    focus: () => ipcRenderer.send('native-focus'),
    say: (message) => ipcRenderer.invoke('native-say', message),
    onCaret: (listener) => void ipcRenderer.on('native-caret', (_e, offset: number) => listener(offset)),
    onKey: (listener) => void ipcRenderer.on('native-key', (_e, key) => listener(key)),
    onTab: (listener) => void ipcRenderer.on('native-tab', (_e, shift: boolean) => listener(shift)),
    onMenu: (listener) => void ipcRenderer.on('native-menu', (_e, letter: string | null) => listener(letter)),
    onFocused: (listener) => void ipcRenderer.on('native-focused', (_e, focused: boolean) => listener(focused)),
    onSwipe: (listener) => void ipcRenderer.on('native-swipe', (_e, direction: 'left' | 'right') => listener(direction)),
  },
  focusPage: (why) => ipcRenderer.send('focus-page', why),
  onNarrator: (listener) => {
    ipcRenderer.on('narrator', (_event, running: boolean) => listener(running));
  },
};

contextBridge.exposeInMainWorld('reader', api);
