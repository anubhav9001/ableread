// Accessibility checks on the real Windows app: npm run check:accessibility (after npm run build).
//
// Opens AbleRead with an empty, temporary profile (never the reader's own books and settings), goes
// through its main screens in the light and dark themes, and checks on each:
//  - text contrast of at least 4.5:1 (WCAG 1.4.3) against the colour behind it,
//  - a name for everything that can be used (4.1.2),
//  - and that at 400% zoom (320 pixels wide) nothing needs scrolling sideways (1.4.10).
// It does not replace testing with NVDA, JAWS and Narrator. Pictures: --shots <folder>.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const desktop = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : undefined;
if (shots) mkdirSync(shots, { recursive: true });
const PORT = 9377;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const electron = createRequire(path.join(desktop, 'package.json'))('electron');
// A stand-in for Sugamya Pustakalaya, with made-up books, so its lists can be checked too.
const BOOKS = [
  ['1', 'Sample Hindi Stories', 'A. Author', 'Hindi', 'DAISY Audio Only', '186MB'],
  ['2', 'नमूना कथा', 'B. Author', 'Hindi', 'EPUB Text Only', '2MB'],
  ['3', 'Sample Science, Class 9', 'N/A', 'English', 'DAISY Text Only', 'NA'],
].map(
  ([id, title, author, language, format, size]) =>
    `<result><id>${id}</id><title>${title}</title><author>${author}</author><language>${language}</language><download-format>${format}</download-format><dtbook-size>${size}</dtbook-size></result>`,
);
const libraryServer = createServer((_request, response) => {
  response.setHeader('content-type', 'application/xml');
  response.end(`<nalp><total-results>${BOOKS.length}</total-results><books><list>${BOOKS.join('')}</list></books></nalp>`);
});
await new Promise((resolve) => libraryServer.listen(0, '127.0.0.1', resolve));

const profile = mkdtempSync(path.join(tmpdir(), 'ableread-check-'));
// The proxy leads nowhere, so nothing is fetched from a real library.
const app = spawn(electron, [desktop, `--user-data-dir=${profile}`, '--proxy-server=127.0.0.1:9', `--remote-debugging-port=${PORT}`], {
  env: { ...process.env, READER_MUTE: '1', READER_SUGAMYA_TEST_SERVER: `http://127.0.0.1:${libraryServer.address().port}` },
  stdio: 'ignore',
});
const problems = [];

async function finish(code) {
  libraryServer.close();
  app.kill();
  await sleep(800);
  try {
    rmSync(profile, { recursive: true, force: true });
  } catch {
    // Still in use by a closing process: the system clears its temporary folder.
  }
  process.exit(code);
}
setTimeout(() => {
  console.error('The check took too long.');
  void finish(1);
}, 75000);

let page;
for (let i = 0; i < 50 && !page; i++) {
  await sleep(300);
  try {
    const pages = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
    page = pages.find((p) => p.url.startsWith('reader://app'));
  } catch {
    // Not started yet.
  }
}
if (!page) {
  console.error('AbleRead did not open.');
  await finish(1);
}
const socket = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve) => (socket.onopen = resolve));
let last = 0;
const waiting = new Map();
socket.onmessage = ({ data }) => {
  const m = JSON.parse(data);
  if (m.id) waiting.get(m.id)?.(m.result ?? {});
  else if (m.method === 'Runtime.exceptionThrown') problems.push(`Error in the page: ${m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text}`);
};
const cdp = (method, params = {}) =>
  new Promise((resolve) => {
    waiting.set(++last, resolve);
    socket.send(JSON.stringify({ id: last, method, params }));
  });
async function run(expression) {
  const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
  if (r.exceptionDetails) problems.push(`Check failed to run: ${r.exceptionDetails.exception?.description}`);
  return r.result?.value;
}

/** In the page: every visible text whose contrast is under 4.5:1 (disabled controls are exempt). */
function lowContrast() {
  const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = (colour) => {
    canvas.clearRect(0, 0, 1, 1);
    canvas.fillStyle = colour;
    canvas.fillRect(0, 0, 1, 1);
    return canvas.getImageData(0, 0, 1, 1).data;
  };
  const light = (c) => {
    const [r, g, b] = [...c].slice(0, 3).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const behind = (el) => {
    for (; el; el = el.parentElement) {
      const style = getComputedStyle(el);
      // The page of the book is drawn as a gradient of --bg.
      if (style.backgroundImage !== 'none') return rgba(getComputedStyle(document.documentElement).getPropertyValue('--bg'));
      const c = rgba(style.backgroundColor);
      if (c[3] > 240) return c;
    }
    return [255, 255, 255];
  };
  const root = [...document.querySelectorAll('dialog[open]')].pop() ?? document.body;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const low = [];
  let checked = 0;
  while (walker.nextNode()) {
    const text = walker.currentNode.data.trim();
    const el = walker.currentNode.parentElement;
    if (!text || !el.checkVisibility() || el.closest('script, style, option, .visually-hidden, :disabled, label:has(> input:disabled)')) continue;
    if (el.getBoundingClientRect().width < 2) continue;
    checked++;
    const [a, b] = [light(rgba(getComputedStyle(el).color)), light(behind(el))];
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    if (ratio < 4.5) low.push(`"${text.slice(0, 50)}" is ${ratio.toFixed(2)}:1`);
  }
  return { checked, low };
}

const USED = new Set(['button', 'checkbox', 'combobox', 'link', 'menuitem', 'radio', 'slider', 'spinbutton', 'switch', 'tab', 'textbox', 'searchbox', 'treeitem', 'dialog']);

async function check(name) {
  await sleep(350);
  if (shots) writeFileSync(path.join(shots, `${name}.png`), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  const contrast = await run(`(${lowContrast})()`);
  const { nodes = [] } = await cdp('Accessibility.getFullAXTree');
  const used = nodes.filter((n) => !n.ignored && USED.has(n.role?.value));
  const unnamed = used.filter((n) => !n.name?.value?.trim());
  if (!contrast?.checked) problems.push(`${name}: no text found to check`);
  for (const l of contrast?.low ?? []) problems.push(`${name}: contrast ${l}`);
  for (const n of unnamed) problems.push(`${name}: a ${n.role.value} has no name`);
  console.log(`${name}: ${contrast?.checked} texts, ${used.length} controls`);
}

const size = (width, height) => cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
const close = () => run(`document.querySelectorAll('dialog[open]').forEach((d) => d.close())`);
const command = (c) => run(`readerDebug.command('${c}')`);
const click = (id) => run(`document.getElementById('${id}').click()`);

await cdp('Runtime.enable');
await cdp('Page.enable');
await cdp('Accessibility.enable');
await size(1200, 800);
for (const theme of ['light', 'dark']) {
  await run(`reader.setTheme('${theme}')`);
  await close();
  if (theme === 'light') {
    await check('start-light');
    await click('ui-start-sample');
    await sleep(2000);
    await command('next-heading');
    await sleep(1200);
  }
  await check(`reader-${theme}`);
  // The player: the slider's words, and moving by the arrow keys.
  const words = await run(`document.getElementById('ui-place').getAttribute('aria-valuetext')`);
  if (!/^\d+ percent/.test(words ?? '')) problems.push(`reader-${theme}: the place slider does not say the place (${words})`);
  await command('mode-audio');
  await check(`audio-only-${theme}`);
  await command('mode-textAudio');
  await command('library');
  await sleep(500);
  const home = await run(`document.activeElement.id + ' ' + document.title + ' ' + document.getElementById('ui-text').checkVisibility()`);
  if (home !== 'ui-library-heading My books (1) – AbleRead false') problems.push(`my-books-${theme}: not shown as the home screen (${home})`);
  await check(`my-books-${theme}`);
  await run(`(() => { const s = document.getElementById('library-view'); s.value = 'grid'; s.dispatchEvent(new Event('change')); })()`);
  await check(`my-books-covers-${theme}`);
  await run(`(() => { const s = document.getElementById('library-view'); s.value = 'list'; s.dispatchEvent(new Event('change')); })()`);
  const resume = await run(`document.querySelector('.library-resume button')?.getAttribute('aria-label')`);
  if (!resume?.startsWith('Continue reading ')) problems.push(`my-books-${theme}: no Continue reading button`);
  // The book being read is shown once: above the list, not in it too. Marked as finished it goes into the list, and back.
  const where = `document.querySelectorAll('.library-resume-card').length + ' ' + document.querySelectorAll('.library-item').length + ' ' + (document.activeElement.closest('.library-resume, .library-item')?.className.split(' ')[0] ?? 'lost')`;
  const finish = (from) => run(`(() => { const b = [...document.querySelectorAll('${from} .library-actions button')].find((b) => /^Mark as/.test(b.textContent)); b.focus(); b.click(); })()`);
  await finish('.library-resume');
  await sleep(300);
  const moved = await run(where);
  await run(`document.querySelector('.library-open')?.focus()`);
  await finish('#ui-library-list');
  await sleep(300);
  const back = await run(where);
  if (moved !== '0 1 library-item' || back !== '1 0 library-resume') problems.push(`my-books-${theme}: the book being read is not shown once, with the keyboard on it (${moved}; ${back})`);
  await run(`document.querySelector('.chip[data-status="finished"]').click()`);
  const pressed = await run(`[...document.querySelectorAll('.chip')].map((c) => c.getAttribute('aria-pressed')).join()`);
  if (pressed !== 'false,false,true') problems.push(`my-books-${theme}: the Finished filter does not say it is on (${pressed})`);
  await run(`document.querySelector('.chip[data-status=""]').click()`);
  // Escape goes back to the book, with the keyboard in it.
  await run(`document.getElementById('ui-library-heading').focus()`);
  for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await sleep(300);
  if (!(await run(`!!document.activeElement.closest('#ui-text') && document.getElementById('ui-player').checkVisibility()`))) problems.push(`my-books-${theme}: Escape did not go back to the book`);
  await command('settings');
  for (const tab of ['reading', 'display', 'navigation', 'screen-reader', 'general']) {
    await click(`ui-settings-tab-${tab}`);
    await check(`settings-${tab}-${theme}`);
  }
  await close();
  // No internet (see --proxy-server above): the library says so, in an error panel.
  await command('catalogs');
  let failed = false;
  for (let i = 0; i < 40 && !failed; i++) {
    await sleep(250);
    failed = await run(`document.getElementById('ui-catalog-status').classList.contains('error')`);
  }
  if (!failed) problems.push(`library-error-${theme}: no error panel without the internet`);
  await check(`library-error-${theme}`);
  await close();
  // Sugamya Pustakalaya: a search, then with a filter on.
  await command('catalogs');
  await sleep(400);
  await run(`(() => { const s = document.getElementById('ui-catalog-library'); s.value = 'sugamya'; s.dispatchEvent(new Event('change')); })()`);
  await sleep(500);
  await check(`sugamya-start-${theme}`);
  if ((await run(`document.querySelectorAll('.tiles button').length`)) !== 7) problems.push('Sugamya Pustakalaya start page: not 7 tiles');
  await run(`(() => { const i = document.getElementById('ui-catalog-input'); i.value = 'sample'; i.form.requestSubmit(); })()`);
  await sleep(700);
  await check(`sugamya-results-${theme}`);
  const credit = await run(`(() => { const c = document.querySelector('.sugamya-credit'); const b = c.getBoundingClientRect(); return c.checkVisibility() && b.bottom <= innerHeight && c.textContent; })()`);
  if (credit !== 'Powered by TCS Access Infinity, a platform of Tata Consultancy Services') problems.push(`sugamya-results-${theme}: the credit is missing (${credit})`);
  const cards = await run(`[...document.querySelectorAll('#ui-catalog-results .result-card')].length`);
  if (cards !== 3) problems.push(`sugamya-results-${theme}: ${cards} result cards, not 3`);
  await run(`(() => { document.querySelector('.catalog-filters input[value="Hindi"]').click(); document.querySelector('.catalog-filters').requestSubmit(); })()`);
  await sleep(700);
  await check(`sugamya-filtered-${theme}`);
  const chip = await run(`document.querySelector('.chip.removable')?.getAttribute('aria-label')`);
  if (chip !== 'Filter on: Hindi. Remove') problems.push(`sugamya-filtered-${theme}: no way to take the Hindi filter off (${chip})`);
  await run(`(() => { const s = document.getElementById('ui-catalog-library'); s.value = 'gutenberg'; s.dispatchEvent(new Event('change')); })()`);
  await close();
  if (await run(`document.querySelector('.sugamya-credit').checkVisibility()`)) problems.push('The Sugamya Pustakalaya credit shows on another library');
  await command('add-highlight');
  await check(`add-highlight-${theme}`);
  await run(`(() => { document.querySelector('.swatches input[value="${theme === 'light' ? 'green' : 'pink'}"]').click(); document.querySelector('.swatches input:checked').focus(); })()`);
  // Enter saves from the colours too.
  await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
  await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await sleep(300);
  await command('highlights');
  await check(`highlights-${theme}`);
  const saved = await run(`document.querySelector('#ui-highlights-list').textContent`);
  if (!saved.includes(theme === 'light' ? 'Green' : 'Pink')) problems.push(`highlights-${theme}: Enter on a colour didn't save the highlight (${saved})`);
  await close();
  await command('goto-page');
  await check(`go-to-page-${theme}`);
  for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  // Opening and closing windows must not move the reader's place (Chapter 2, from next-heading).
  await sleep(1200);
  const place = await run('(async () => (await reader.listLibrary())[0].percent)()');
  if (!(place > 30)) problems.push(`After closing windows (${theme}) the place went back to ${place}%`);
}
// The slider: Right Arrow moves the place on by a page (or 1 percent), and stays on the slider.
const before = await run(`(() => { const p = document.getElementById('ui-place'); p.focus(); return p.getAttribute('aria-valuetext'); })()`);
for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 });
await sleep(900);
const after = await run(`document.activeElement.id + ': ' + document.getElementById('ui-place').getAttribute('aria-valuetext')`);
if (!after.startsWith('ui-place: ') || after.endsWith(before)) problems.push(`The place slider did not move (${before}, then ${after})`);
console.log(`slider: ${before} -> ${after}`);
const expect = async (what, expression) => {
  if (!(await run(expression))) problems.push(what);
};
// Text only mode has no times: the slider moves through the text, and the keyboard stays on it.
await command('mode-text');
await sleep(400);
await run(`(() => { const p = document.getElementById('ui-place'); p.focus(); p.value = 90; p.dispatchEvent(new Event('input')); })()`);
await sleep(1200);
await expect('Text only: the slider did not move the place', `document.activeElement.id === 'ui-place' && Number(document.getElementById('ui-place').value) > 60`);
await command('mode-textAudio');
// Reading aloud goes on in My books, with Pause in reach; Play there does not open the book.
await command('toggle-play');
await sleep(500);
await command('library');
await sleep(500);
await expect('My books: no Pause while a book is read aloud', `readerDebug.state().playing && document.getElementById('ui-play').checkVisibility() && document.getElementById('ui-play').textContent === 'Pause'`);
await click('ui-play');
await sleep(300);
await expect('My books: Pause left the screen or did not pause', `!readerDebug.state().playing && document.getElementById('ui-home').checkVisibility()`);
// Screen reader mode: its text box makes way for My books, and has the keyboard on coming back.
await click('ui-home-back');
await command('sr-mode');
await sleep(800);
const box = `document.activeElement.closest('#ui-plain, #ui-plain-native')`;
await command('focus-text');
await sleep(300);
await expect('Screen reader mode: the keyboard is not in the text box', `!!${box}`);
await command('library');
await sleep(500);
await expect('Screen reader mode: the text box shows over My books', `![...document.querySelectorAll('.ui-plain')].some((p) => p.checkVisibility()) && document.activeElement.id === 'ui-library-heading'`);
await click('ui-home-back');
await sleep(400);
await expect('Screen reader mode: Back to the book did not go to the text box', `!!${box}`);
await command('sr-mode');
await sleep(300);
// Close book goes to My books, with nothing of the reader left; the book opens again from there.
await command('close-book');
await sleep(600);
await expect('Close book: not at My books', `document.activeElement.id === 'ui-library-heading' && !document.getElementById('ui-player').checkVisibility() && !document.getElementById('ui-toc').checkVisibility() && !document.getElementById('ui-home-back').checkVisibility()`);
await run(`document.querySelector('.library-resume button').click()`);
await sleep(1500);
await expect('Opening from My books: the keyboard is not in the book', `!!document.activeElement.closest('#ui-text') && !document.getElementById('ui-home').checkVisibility()`);
await run(`reader.setTheme('light')`);
await size(320, 256);
await check('reader-zoom-400');
const wide = await run('document.documentElement.scrollWidth');
if (wide > 320) problems.push(`At 400% zoom the window scrolls sideways (${wide} pixels wide)`);
if (!(await run(`document.getElementById('ui-text').clientHeight > 80`))) problems.push('At 400% zoom the book text has no room');

console.log(problems.length ? `\n${problems.length} problems:\n${problems.join('\n')}` : '\nACCESSIBILITY CHECKS PASSED');
await finish(problems.length ? 1 : 0);
