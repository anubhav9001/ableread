// Accessibility checks on the real Windows app: npm run check:accessibility (after npm run build).
//
// Opens AbleRead with an empty, temporary profile (never the reader's own books and settings), goes
// through its main screens in the light and dark themes, and checks on each:
//  - text contrast of at least 4.5:1 (WCAG 1.4.3) against the colour behind it,
//  - a name for everything that can be used (4.1.2),
//  - and that at 400% zoom (320 pixels wide) nothing needs scrolling sideways (1.4.10).
// It does not replace testing with NVDA, JAWS and Narrator. Pictures: --shots <folder>.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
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
/** The sample book without its text: a DAISY book with audio only. */
function audioOnlyBook() {
  const { strFromU8, strToU8, unzipSync, zipSync } = createRequire(path.join(desktop, '../../packages/engine/package.json'))('fflate');
  const files = unzipSync(readFileSync(path.join(desktop, 'samples', 'sample-daisy202.zip')));
  delete files['content.html'];
  for (const name of Object.keys(files)) {
    if (name.endsWith('.smil')) files[name] = strToU8(strFromU8(files[name]).replace(/content\.html#\w+/g, 'ncc.html#n0'));
  }
  files['ncc.html'] = strToU8(strFromU8(files['ncc.html']).replaceAll('sample book', 'audio only').replace('sample-daisy202-0002', 'audio-only').replace('audioFullText', 'audioNcc'));
  return zipSync(files, { level: 0 });
}
// Its one download sends a little and then waits, until it is cancelled.
let downloadsStopped = 0;
const libraryServer = createServer((request, response) => {
  // The sample book itself: a second copy of the one in My books.
  if (request.url.startsWith('/downloadFile/sample')) {
    response.writeHead(200, { 'content-type': 'application/zip' });
    return response.end(readFileSync(path.join(desktop, 'samples', 'sample-daisy202.zip')));
  }
  if (request.url.startsWith('/downloadFile/audio')) {
    response.writeHead(200, { 'content-type': 'application/zip' });
    return response.end(audioOnlyBook());
  }
  if (request.url.startsWith('/downloadFile/')) {
    response.writeHead(200, { 'content-type': 'application/epub+zip', 'content-length': '30000000' });
    response.write(Buffer.alloc(3000000));
    setTimeout(() => response.write(Buffer.alloc(1000)), 400);
    response.on('close', () => downloadsStopped++);
    return;
  }
  response.setHeader('content-type', 'application/xml');
  if (request.url.includes('getUserInfo')) {
    return response.end('<nalp><user><list><result><name>Test Reader</name></result></list></user></nalp>');
  }
  if (request.url.includes('fetchUserDownloadRequests')) {
    const url = `http://127.0.0.1:${libraryServer.address().port}/downloadFile/a.epub`;
    return response.end(
      `<nalp><total-results>1</total-results><books><list><result><available-to-download>Available for Download</available-to-download><download-format>EPUB Text Only</download-format><downloadUrl>${url}</downloadUrl><title>Sample Science</title></result></list></books></nalp>`,
    );
  }
  response.end(`<nalp><total-results>${BOOKS.length}</total-results><books><list>${BOOKS.join('')}</list></books></nalp>`);
});
await new Promise((resolve) => libraryServer.listen(0, '127.0.0.1', resolve));

const profile = mkdtempSync(path.join(tmpdir(), 'ableread-check-'));
// The proxy leads nowhere, so nothing is fetched from a real library.
const app = spawn(electron, [desktop, `--user-data-dir=${profile}`, '--proxy-server=127.0.0.1:9', `--remote-debugging-port=${PORT}`], {
  env: { ...process.env, READER_MUTE: '1', READER_TEST_COPY_ANSWERS: 'open,cancel,add,cancel,open', READER_SUGAMYA_TEST_SERVER: `http://127.0.0.1:${libraryServer.address().port}` },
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
}, 110000);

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
/** Moves the cursor of the Windows text box from this program, as a screen reader does. */
function moveCursorFromOutside(offset) {
  const koffi = createRequire(import.meta.url)('koffi');
  const user32 = koffi.load('user32.dll');
  const find = user32.func('intptr __stdcall FindWindowExW(intptr parent, intptr after, str16 cls, str16 name)');
  const owner = user32.func('uint32 __stdcall GetWindowThreadProcessId(intptr hwnd, _Out_ uint32* pid)');
  const send = user32.func('intptr __stdcall SendMessageW(intptr hwnd, uint32 msg, uintptr w, intptr l)');
  for (let top = find(0, 0, 'Chrome_WidgetWin_1', null); top; top = find(0, top, 'Chrome_WidgetWin_1', null)) {
    const pid = [0];
    owner(top, pid);
    const box = pid[0] === app.pid && find(top, 0, 'RICHEDIT50W', null);
    if (!box) continue;
    send(box, 0x00b1 /* EM_SETSEL */, offset, offset);
    return true;
  }
  return false;
}
const command = (c) => run(`readerDebug.command('${c}')`);
const click = (id) => run(`document.getElementById('${id}').click()`);

await cdp('Runtime.enable');
await cdp('Page.enable');
await cdp('Accessibility.enable');
await size(1200, 800);
/** A key, as from the keyboard. */
const press = async (key, windowsVirtualKeyCode, modifiers = 0) => {
  const text = key === 'Enter' ? '\r' : undefined;
  for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode, modifiers, ...(type === 'keyDown' && text ? { text } : {}) });
  await sleep(120);
};
for (const theme of ['light', 'dark']) {
  await run(`reader.setTheme('${theme}')`);
  await close();
  if (theme === 'light') {
    await check('start-light');
    // The start screen: on the first of three choices; the arrow keys stay on them.
    const choice = () => run(`document.activeElement.id.replace('ui-start-', '')`);
    const choices = [await choice()];
    for (const [key, code] of [['ArrowUp', 38], ['ArrowDown', 40], ['ArrowRight', 39], ['ArrowDown', 40], ['ArrowLeft', 37], ['Home', 36]]) {
      await press(key, code);
      choices.push(await choice());
    }
    await press('Tab', 9, 8);
    choices.push(await run(`document.activeElement.closest('.ui-controls') ? 'toolbar' : document.activeElement.id`));
    if (choices.join(' ') !== 'open open catalogs sample sample catalogs open toolbar') problems.push(`start-light: the arrow keys do not stay on the choices (${choices.join(' ')})`);
    await click('ui-start-sample');
    await sleep(2000);
    await command('next-heading');
    await sleep(1200);
  }
  await check(`reader-${theme}`);
  const placeBefore = await run('(async () => (await reader.listLibrary())[0].percent)()');
  // The player: the slider's words, and moving by the arrow keys.
  const words = await run(`document.getElementById('ui-place').getAttribute('aria-valuetext')`);
  if (!/^\d+ percent/.test(words ?? '')) problems.push(`reader-${theme}: the place slider does not say the place (${words})`);
  await command('library');
  await sleep(500);
  const home = await run(`document.activeElement.className.split(' ').pop() + ' ' + document.title + ' ' + document.getElementById('ui-text').checkVisibility()`);
  // Straight on the first book, with the search box, sort and filters closed behind one button.
  if (home !== 'current My books (1) – AbleRead false') problems.push(`my-books-${theme}: not shown as the home screen (${home})`);
  await check(`my-books-${theme}`);
  const open = `document.getElementById('library-toggle').getAttribute('aria-expanded') + ' ' + document.getElementById('library-controls').checkVisibility() + ' ' + document.activeElement.id`;
  const closed = await run(open);
  await press('Tab', 9, 8);
  const toggle = await run(`document.activeElement.id`);
  await press('Enter', 13);
  const opened = await run(open);
  // The buttons fade into their colours (150 ms).
  await sleep(300);
  await check(`my-books-filters-${theme}`);
  await press('Escape', 27);
  const shut = await run(open);
  if (`${closed}, ${toggle}, ${opened}, ${shut}` !== 'false false , library-toggle, true true library-search, false false library-toggle') problems.push(`my-books-${theme}: the Search, sort and filter button does not open and close (${closed}, ${toggle}, ${opened}, ${shut})`);
  await run(`(() => { const s = document.getElementById('library-view'); s.value = 'grid'; s.dispatchEvent(new Event('change')); })()`);
  await check(`my-books-covers-${theme}`);
  await run(`(() => { const s = document.getElementById('library-view'); s.value = 'list'; s.dispatchEvent(new Event('change')); })()`);
  const resume = await run(`document.querySelector('.library-resume [role="option"]') && document.querySelector('.library-resume').textContent`);
  if (!resume?.startsWith('Continue reading')) problems.push(`my-books-${theme}: no book to continue`);
  // The book being read is shown once: above the list, not in it too. Marked as finished it goes into the list, and back.
  const where = `document.querySelectorAll('.library-resume-card').length + ' ' + document.querySelectorAll('.library-item').length + ' ' + (document.activeElement.closest('.library-resume, .library-item')?.className.split(' ')[0] ?? 'lost')`;
  const finish = () => run(`(() => { const b = [...document.querySelectorAll('.library-actions button')].find((b) => /^Mark as/.test(b.textContent)); b.focus(); b.click(); })()`);
  await finish();
  await sleep(300);
  const moved = await run(where);
  await finish();
  await sleep(300);
  const back = await run(where);
  if (moved !== '0 1 library-item' || back !== '1 0 library-resume') problems.push(`my-books-${theme}: the book being read is not shown once, with the keyboard on it (${moved}; ${back})`);
  await run(`document.querySelector('.chip[data-status="finished"]').click()`);
  const pressed = await run(`[...document.querySelectorAll('.chip')].map((c) => c.getAttribute('aria-pressed')).join()`);
  if (pressed !== 'false,false,true') problems.push(`my-books-${theme}: the Finished filter does not say it is on (${pressed})`);
  await run(`document.querySelector('.chip[data-status=""]').click()`);
  // Nothing found: a button brings every book back, and the keyboard goes to the books.
  await run(`(() => { const i = document.getElementById('library-search'); i.value = 'zzz'; i.dispatchEvent(new Event('input')); })()`);
  await sleep(500);
  await check(`my-books-none-${theme}`);
  await run(`document.querySelector('.library-none button').click()`);
  const cleared = await run(`document.activeElement.className.split(' ').pop() + ' ' + document.getElementById('library-search').value + document.querySelectorAll('.library-resume-card').length`);
  if (cleared !== 'current 1') problems.push(`my-books-${theme}: Clear search and filters did not bring the books back (${cleared})`);
  // Escape goes back to the book, with the keyboard in it.
  await press('Escape', 27);
  await sleep(300);
  if (!(await run(`!!document.activeElement.closest('#ui-text') && document.getElementById('ui-player').checkVisibility()`))) problems.push(`my-books-${theme}: Escape did not go back to the book`);
  // The windows about the book and the app.
  for (const [what, id] of [['help', 'ui-help'], ['about', 'ui-about'], ['where-am-i', 'ui-info'], ['book-info', 'ui-info']]) {
    await command(what);
    await sleep(150);
    await check(`${what}-${theme}`);
    const wide = await run(`(() => { const d = document.getElementById('${id}'); return !d.open ? 'not open' : d.scrollWidth > d.clientWidth ? 'scrolls sideways' : ''; })()`);
    if (wide) problems.push(`${what}-${theme}: ${wide}`);
    if (what === 'help') {
      const lost = await run(`[...document.querySelectorAll('[data-help]')].filter((b) => { b.click(); return document.activeElement.id !== b.dataset.help || document.activeElement.textContent !== b.textContent; }).map((b) => b.textContent).join()`);
      if (lost) problems.push(`help-${theme}: these buttons do not go to their part: ${lost}`);
    }
    await close();
  }
  await command('settings');
  for (const tab of ['general', 'reading', 'display', 'navigation', 'screen-reader']) {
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
  // Signing in: the password can be shown.
  await click('ui-catalog-start');
  await sleep(300);
  await run(`[...document.querySelectorAll('.catalog-account button')].pop().click()`);
  await check(`sugamya-sign-in-${theme}`);
  await run(`document.querySelector('.sugamya-sign-in input[type=checkbox]').click()`);
  if ((await run(`document.getElementById('ui-sugamya-password').type`)) !== 'text') problems.push(`sugamya-sign-in-${theme}: Show password does not show it`);
  // Project Gutenberg answers late (here with an error): it must not take over from the library chosen since.
  if (theme === 'light') await run(`(() => { const s = document.getElementById('ui-catalog-library'); for (const v of ['gutenberg', 'sugamya']) { s.value = v; s.dispatchEvent(new Event('change')); } })()`);
  if (theme === 'light') await sleep(2500);
  const shown = await run(`document.getElementById('ui-catalog-heading').textContent + document.getElementById('ui-catalog-status').classList.contains('error')`);
  if (theme === 'light' && shown !== 'Sugamya Pustakalayafalse') problems.push(`The library left behind took over the window (${shown})`);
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
  if (!(place > 0) || place < placeBefore) problems.push(`After closing windows (${theme}) the place went back from ${placeBefore}% to ${place}%`);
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
// Paused, a heading or page moves the narration along with the text (it used to go back at once).
await run(`document.getElementById('ui-text').focus()`);
const steps = [];
for (const c of ['prev-heading', 'prev-heading', 'prev-heading', 'next-heading', 'next-page', 'prev-page']) {
  await command(c);
  await sleep(500);
  steps.push(await run(`(() => { const s = readerDebug.state(); return s.clipIndex + ' ' + s.heading + ', ' + s.page + ', at ' + s.place; })()`));
}
const clips = steps.map((s) => parseInt(s, 10));
if (!(clips[3] > clips[2] && clips[4] > clips[3] && clips[5] < clips[4]) || !steps[3].endsWith('at Chapter 2. How Books Are Read')) problems.push(`Paused, the narration did not follow the headings and pages:\n  ${steps.join('\n  ')}`);
// A book with text and narration: the Windows voice can read it instead, from the same place and back.
const voice = `(({ mode, source, voiceChoice: v, place }) => [mode, source, v.available, v.on, document.getElementById('ui-voice-choice').disabled, place].join(' '))(readerDebug.state())`;
const narrated = await run(voice);
await command('windows-voice');
await sleep(400);
const byVoice = await run(voice);
await run(`document.getElementById('ui-voice-choice').click()`);
await sleep(400);
const backAgain = await run(voice);
const herePlace = narrated.split(' ').slice(5).join(' ');
if (!herePlace || narrated !== `textAudio recorded true false false ${herePlace}` || byVoice !== `text tts true true false ${herePlace}` || backAgain !== narrated) problems.push(`Windows voice instead of narration: wrong (${narrated} | ${byVoice} | ${backAgain})`);
// The Windows voice has no times: the slider moves through the text, and the keyboard stays on it.
await command('windows-voice');
await sleep(400);
await run(`(() => { const p = document.getElementById('ui-place'); p.focus(); p.value = 90; p.dispatchEvent(new Event('input')); })()`);
await sleep(1200);
await expect('Windows voice: the slider did not move the place', `document.activeElement.id === 'ui-place' && Number(document.getElementById('ui-place').value) > 60`);
// From there, back to the narration: it goes on from the new place, not the old one.
const movedTo = await run(`readerDebug.state().place`);
const oldClip = await run(`readerDebug.state().clipIndex`);
await command('windows-voice');
await sleep(500);
await expect('Back to the narration: not at the place the Windows voice had reached', `readerDebug.state().mode === 'textAudio' && readerDebug.state().clipIndex > ${oldClip} && readerDebug.state().place === ${JSON.stringify(movedTo)}`);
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
// A braille display's panning keys and the screen reader's say all move the cursor with no key
// press: AbleRead has to follow, or the saved place stays behind.
if (moveCursorFromOutside(40)) {
  await sleep(900);
  await expect('Screen reader mode: a cursor moved without a key is not followed', `readerDebug.state().caret === 40`);
} else problems.push('Screen reader mode: the Windows text box was not found');
// An equation opens with its words in a text box, for the arrow keys, then as drawn, for NVDA and JAWS to explore.

await run(`readerDebug.openEquation()`);
await sleep(300);
const inMath = `document.activeElement.className + ' ' + document.activeElement.localName`;
const mathStops = [await run(`${inMath} + ' ' + document.activeElement.readOnly + ' ' + document.activeElement.selectionStart + ' ' + document.activeElement.value`)];
for (let i = 0; i < 3; i++) {
  await press('Tab', 9);
  mathStops.push(await run(`document.activeElement.localName`));
}
if (!/^ui-math-words textarea true 0 .+/.test(mathStops[0]) || mathStops.slice(1).join(' ') !== 'math button textarea') problems.push(`Equation window: the words or the drawn equation cannot be reached (${mathStops.join(', ')})`);
await expect('Equation window: an application, where NVDA has no browse mode', `!document.querySelector('.ui-math-words').closest('[role="application"]')`);
await check('equation');
await press('Escape', 27);
await expect('Equation window: Escape did not go back to the text', `!document.getElementById('ui-table-dialog').open && !!${box}`);
await command('library');
await sleep(500);
await expect('Screen reader mode: the text box shows over My books', `![...document.querySelectorAll('.ui-plain')].some((p) => p.checkVisibility()) && document.activeElement.matches('.library-open')`);
await click('ui-home-back');
await sleep(400);
await expect('Screen reader mode: Back to the book did not go to the text box', `!!${box}`);
await command('sr-mode');
await sleep(300);
// Close book goes to My books, with nothing of the reader left; the book opens again from there.
await command('close-book');
await sleep(600);
await expect('Close book: not at My books', `document.activeElement.matches('.library-open') && !document.getElementById('ui-player').checkVisibility() && !document.getElementById('ui-toc').checkVisibility() && !document.getElementById('ui-home-back').checkVisibility()`);
await run(`document.querySelector('.library-resume .library-open').click()`);
await sleep(1500);
await expect('Opening from My books: the keyboard is not in the book', `!!document.activeElement.closest('#ui-text') && !document.getElementById('ui-home').checkVisibility()`);
await run(`reader.setTheme('light')`);
await size(320, 256);
await check('reader-zoom-400');
const wide = await run('document.documentElement.scrollWidth');
for (const what of ['help', 'about', 'book-info']) {
  await command(what);
  await sleep(200);
  const side = await run(`(() => { const d = document.querySelector('dialog[open]'); return d.scrollWidth - d.clientWidth; })()`);
  if (side > 0) problems.push(`At 400% zoom ${what} scrolls sideways (by ${side} pixels)`);
  await close();
}
if (wide > 320) problems.push(`At 400% zoom the window scrolls sideways (${wide} pixels wide)`);
if (!(await run(`document.getElementById('ui-text').clientHeight > 80`))) problems.push('At 400% zoom the book text has no room');
await size(1200, 800);
// A download can be cancelled, in either library: nothing is left behind, and focus goes back to the book chosen.
await run(`reader.sugamya.signIn('test', 'test').then(() => 1)`);
await command('catalogs');
await sleep(300);
await run(`(() => { const s = document.getElementById('ui-catalog-library'); s.value = 'sugamya'; s.dispatchEvent(new Event('change')); })()`);
await sleep(500);
// Search: its button is off until something is typed, then Tab goes from the box to it.
const searches = async (where, box, button) => {
  await run(`(() => { const i = document.querySelector('${box}'); i.value = '  '; i.dispatchEvent(new Event('input')); i.focus(); })()`);
  await expect(`${where}: Search is on with nothing to search for`, `document.querySelector('${button}').disabled`);
  await cdp('Input.insertText', { text: 'science' });
  await press('Tab', 9);
  await expect(`${where}: Tab does not go from the box to Search`, `document.activeElement === document.querySelector('${button}')`);
  await press('Enter', 13);
  await sleep(900);
  await expect(`${where}: Enter on Search did not search`, `/science/.test(document.getElementById('ui-catalog-heading').textContent)`);
};
await searches('Library search', '#ui-catalog-input', '#ui-catalog-go');
await click('ui-catalog-start');
await sleep(500);
await run(`[...document.querySelectorAll('.tiles button')].find((b) => /format/i.test(b.textContent)).click()`);
await sleep(400);
await run(`document.querySelector('#ui-catalog-results .catalog-list button').click()`);
await sleep(700);
await searches('Search in one format', '.catalog-format-search input', '.catalog-format-search button');
await click('ui-catalog-start');
await sleep(500);
await run(`document.querySelector('.catalog-account button').click()`);
await sleep(700);
await run(`(() => { const b = [...document.querySelectorAll('#ui-catalog-results button')].find((e) => /Sample Science/.test(e.textContent)); b.focus(); b.click(); })()`);
await sleep(700);
await expect('Download: no progress', `document.getElementById('ui-download-cancel').checkVisibility() && document.getElementById('ui-download-bar').getAttribute('aria-valuetext').startsWith('10 percent')`);
await check('download');
await run(`(() => { const b = document.getElementById('ui-download-cancel'); b.focus(); b.click(); })()`);
await sleep(700);
await expect('Download: not cancelled, or focus lost', `document.getElementById('ui-download').hidden && document.getElementById('ui-catalog-status').textContent === 'Sample Science: download cancelled.' && /Sample Science/.test(document.activeElement.textContent) && document.getElementById('ui-catalog').open`);
if (downloadsStopped !== 1) problems.push('Download: Cancel did not stop it');
await run(`(() => { window.cancelled = reader.downloadBook('http://127.0.0.1:${libraryServer.address().port}/downloadFile/b.epub', { title: 'Other', key: 'b' }); setTimeout(() => reader.cancelDownload(), 500); })()`);
await expect('Download from another library: not cancelled', `window.cancelled.then((r) => r === null)`);
if (downloadsStopped !== 2) problems.push('Download from another library: Cancel did not stop it');
const left = existsSync(path.join(profile, 'books')) ? readdirSync(path.join(profile, 'books')) : [];
if (left.length) problems.push(`Download: cancelled, but left ${left.join(', ')}`);
// A book that is in My books already: the reader is asked (READER_TEST_COPY_ANSWERS answers, in turn).
const again = `reader.downloadBook('http://127.0.0.1:${libraryServer.address().port}/downloadFile/sample.zip', { title: 'Library title', key: 'k1' })`;
const ask = (key) => `reader.askAboutCopy('gutenberg', { title: 'Library title', key: '${key}' })`;
const copies = `reader.listLibrary().then((l) => l.length)`;
const files = () => (existsSync(path.join(profile, 'books')) ? readdirSync(path.join(profile, 'books')).length : 0);
const mineId = await run(`reader.listLibrary().then((l) => l[0].id)`);
await expect('Same book, Open my copy: another one opened', `${again}.then((b) => b.libraryId === '${mineId}')`);
await expect('Same book, Cancel: it opened', `${again}.then((b) => b === null)`);
await expect('Same book: listed twice though not wanted', `${copies}.then((n) => n === 1)`);
if (files()) problems.push('Same book: the copy not wanted was left on the disk');
await expect('Same book, Add another copy: not added', `${again}.then(async (b) => b.libraryId !== '${mineId}' && (await ${copies}) === 2)`);
// Two books: the arrow keys go from book to book and stop at the ends; they never leave the list.
await close();
await command('library');
await sleep(500);
const books = `[...document.querySelectorAll('.library-open')]`;
const at = async () => run(`${books}.indexOf(document.activeElement) + '/' + ${books}.length`);
const walk = [await at()];
for (const [key, code] of [['ArrowUp', 38], ['ArrowDown', 40], ['ArrowDown', 40], ['ArrowDown', 40], ['ArrowRight', 39], ['Home', 36], ['End', 35], ['ArrowUp', 38]]) {
  await press(key, code);
  walk.push(await at());
}
if (walk.join(' ') !== '0/2 0/2 1/2 1/2 1/2 1/2 0/2 1/2 0/2') problems.push(`My books: the arrow keys do not stay in the list (${walk.join(' ')})`);
// From the other parts of My books they go to the books; Tab goes on to the book's buttons, one stop.
await press('Tab', 9);
const onActions = await run(`document.activeElement.textContent`);
await press('ArrowRight', 39);
const nextAction = await run(`document.activeElement.textContent`);
await press('ArrowDown', 40);
const fromActions = await at();
await run(`document.getElementById('library-toggle').focus()`);
await press('ArrowDown', 40);
const fromToggle = await at();
// Back past the filter button and Back to the book is the toolbar; F10 is the menu bar.
for (let i = 0; i < 3; i++) await press('Tab', 9, 8);
const toolbar = await run(`!!document.activeElement.closest('.ui-controls')`);
if (`${onActions}, ${nextAction}, ${fromActions}, ${fromToggle}, ${toolbar}` !== 'Book details, Tags…, 0/2, 0/2, true') problems.push(`My books: Tab or the arrow keys go to the wrong place (${onActions}, ${nextAction}, ${fromActions}, ${fromToggle}, ${toolbar})`);
await click('ui-home-back');
await expect('Downloading it again, Cancel: not asked first', `${ask('k1')}.then((a) => a === 'cancel')`);
await expect('Downloading it again, Open my copy: not opened', `${ask('k1')}.then((a) => a.libraryId && a.libraryId !== '${mineId}')`);
await expect('A library book not in My books: asked about', `${ask('k2')}.then((a) => a === 'download')`);
await run(`reader.listLibrary().then((l) => reader.removeFromLibrary(l.find((b) => b.id !== '${mineId}').id))`);
await run(`reader.sugamya.signOut()`);
await close();
// Help, User guide: from the Reading commands window, opens as a book, text only, with its tables and
// contents; it is not listed in My books, and Continue reading still offers the reader's own book.
await command('help');
await click('ui-help-guide');
await sleep(1500);
await expect('User guide: did not open as a text book', `!document.querySelector('dialog[open]') && readerDebug.state().title === 'AbleRead by Saksham: User guide for Windows' && readerDebug.state().mode === 'text' && document.getElementById('ui-voice-choice').disabled && !document.getElementById('ui-voice-choice').checked && readerDebug.state().tocEntries > 80 && !!document.activeElement.closest('#ui-text')`);
await check('user-guide');
await command('library');
await sleep(600);
await expect('User guide: listed in My books, or took the place of the book to continue', `(async () => (await reader.listLibrary()).length === 1 && !/User guide/.test(document.querySelector('.library-resume').textContent))()`);

// "Open the last book read when AbleRead starts": only when AbleRead was closed in a book. Closed
// in My books, it starts there (Dipendra's report).
const restart = async () => {
  await sleep(300);
  await cdp('Page.reload');
  await sleep(2500);
};
await run(`(() => { const box = document.getElementById('ui-set-open-last'); box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true })); })()`);
await restart();
await expect('Closed in My books: did not start in My books, on the first book', `!!document.activeElement.closest('.library-open')`);
await press('Enter', 13);
await sleep(1500);
await restart();
await expect('Closed in a book: did not open it again', `!document.activeElement.closest('.library-open') && !!readerDebug.state().title`);

// A book with audio only: its cover, the narration, and no choice of voice.
const audioId = await run(`reader.downloadBook('http://127.0.0.1:${libraryServer.address().port}/downloadFile/audio.zip', { title: 'Audio only', key: 'k3' }).then((b) => b.libraryId)`);
await command('library');
await sleep(500);
await expect('My books: a card does not say its format and what the book has', `(() => { const lines = [...document.querySelectorAll('.library-format')].map((l) => l.textContent); return lines.includes('DAISY 2.02, Full text and full audio') && lines.includes('DAISY 2.02, Audio only'); })()`);
await run(`(() => { const s = document.getElementById('library-view'); s.value = 'grid'; s.dispatchEvent(new Event('change')); })()`);
await expect('My books as a grid: the format is not shown under the cover', `(() => { const line = document.querySelector('.library-grid .library-format'); return !!line && line.getBoundingClientRect().height > 12 && document.querySelector('.library-grid .library-more').getBoundingClientRect().height <= 1; })()`);
await check('my-books-kinds-grid');
await run(`(() => { const s = document.getElementById('library-view'); s.value = 'list'; s.dispatchEvent(new Event('change')); })()`);
await run(`[...document.querySelectorAll('.library-open')].find((b) => /audio only/.test(b.closest('[role="option"], li, .library-item, .library-resume')?.textContent ?? b.textContent)).click()`);
await sleep(1500);
await expect('A book with audio only: not opened with its narration alone', `(({ mode, source, voiceChoice: v }) => mode === 'audio' && source === 'recorded' && !v.available && !v.on)(readerDebug.state()) && document.getElementById('ui-audio-only').checkVisibility()`);
for (const theme of ['light', 'dark']) {
  await run(`reader.setTheme('${theme}')`);
  await check(`audio-only-${theme}`);
}
await command('book-info');
await sleep(300);
await expect('Book information: does not say the format and what the book has', `/Format\\s*DAISY 2\\.02\\s*Text and audio\\s*Audio only/.test(document.getElementById('ui-info').textContent)`);
await press('Escape', 27);
if (!audioId) problems.push('A book with audio only: not added to My books');

console.log(problems.length ? `\n${problems.length} problems:\n${problems.join('\n')}` : '\nACCESSIBILITY CHECKS PASSED');
await finish(problems.length ? 1 : 0);
