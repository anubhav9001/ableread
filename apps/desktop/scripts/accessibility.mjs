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
const profile = mkdtempSync(path.join(tmpdir(), 'ableread-check-'));
// The proxy leads nowhere, so nothing is fetched from a real library.
const app = spawn(electron, [desktop, `--user-data-dir=${profile}`, '--proxy-server=127.0.0.1:9', `--remote-debugging-port=${PORT}`], {
  env: { ...process.env, READER_MUTE: '1' },
  stdio: 'ignore',
});
const problems = [];

async function finish(code) {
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
}, 60000);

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
  await command('library');
  await sleep(500);
  await check(`my-books-${theme}`);
  await close();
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
  await command('goto-page');
  await check(`go-to-page-${theme}`);
  await close();
}
await run(`reader.setTheme('light')`);
await size(320, 256);
await check('reader-zoom-400');
const wide = await run('document.documentElement.scrollWidth');
if (wide > 320) problems.push(`At 400% zoom the window scrolls sideways (${wide} pixels wide)`);
if (!(await run(`document.getElementById('ui-text').clientHeight > 40`))) problems.push('At 400% zoom the book text has no room');

console.log(problems.length ? `\n${problems.length} problems:\n${problems.join('\n')}` : '\nACCESSIBILITY CHECKS PASSED');
await finish(problems.length ? 1 : 0);
