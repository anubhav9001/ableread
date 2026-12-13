#!/usr/bin/env node
// Translations for both apps (issue #27). See docs/translating.md.
//
//   node scripts/i18n.mjs extract   writes locales/en.json, the template translators work from:
//                                   every t()/tp() call in the Windows and Android code, and the
//                                   text of the Windows window (index.html).
//   node scripts/i18n.mjs check     checks every locales/<language>.json against it: valid JSON,
//                                   the same {placeholders}, no keys that no longer exist; prints
//                                   how much of each language is translated. Exit code 1 on errors.
//   node scripts/i18n.mjs check --strict   also fails when en.json is out of date with the code.
//   node scripts/i18n.mjs pseudo    writes locales/en-XA.json, every string in capitals inside ⟦ ⟧,
//                                   to find text that isn't translated yet. Not committed (.gitignore).

import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOCALES = path.join(root, 'locales');
const SOURCES = [
  { dir: 'apps/desktop/src', ext: '.ts' },
  { dir: 'apps/mobile/lib', ext: '.dart' },
  { dir: 'apps/mobile/web/src', ext: '.ts' },
];
const HTML = ['apps/desktop/src/renderer/index.html'];

const normalise = (s) => s.replace(/\s+/g, ' ').trim();
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s) =>
  s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e) =>
    e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : (ENTITIES[e] ?? m),
  );

// --- Collecting the English ------------------------------------------------------------------

async function* files(dir, ext) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* files(p, ext);
    else if (entry.name.endsWith(ext) && !entry.name.endsWith('.d.ts') && !entry.name.endsWith('.g.dart')) yield p;
  }
}

/** Reads a string literal (or several joined with + in TypeScript, or side by side in Dart) at i. */
function readStrings(src, i, dart) {
  const parts = [];
  for (;;) {
    while (/\s/.test(src[i] ?? '')) i++;
    const q = src[i];
    if (q !== "'" && q !== '"' && q !== '`') break;
    let s = '';
    let j = i + 1;
    for (; j < src.length && src[j] !== q; j++) {
      if (src[j] === '\\') {
        const n = src[++j];
        s += n === 'n' ? '\n' : n === 't' ? '\t' : n;
      } else if ((q === '`' && src[j] === '$' && src[j + 1] === '{') || (dart && src[j] === '$')) {
        return { error: 'interpolation (use {name} placeholders instead)', end: j };
      } else s += src[j];
    }
    parts.push(s);
    i = j + 1;
    let k = i;
    while (/\s/.test(src[k] ?? '')) k++;
    if (!dart && src[k] === '+') i = k + 1;
    else if (!(dart && (src[k] === "'" || src[k] === '"'))) break;
  }
  return parts.length ? { value: parts.join(''), end: i } : undefined;
}

/** The source with comments blanked out (newlines kept, so line numbers stay right). */
function stripComments(src) {
  let out = '';
  let quote = '';
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quote) {
      out += c;
      if (c === '\\') out += src[++i] ?? '';
      else if (c === quote) quote = '';
    } else if (c === "'" || c === '"' || c === '`') {
      quote = c;
      out += c;
    } else if (c === '/' && src[i + 1] === '/') {
      while (i < src.length && src[i] !== '\n') i++;
      out += '\n';
    } else if (c === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      const stop = end < 0 ? src.length : end + 2;
      out += src.slice(i, stop).replace(/[^\n]/g, ' ');
      i = stop - 1;
    } else out += c;
  }
  return out;
}

function scanCode(raw, file, out, problems) {
  const dart = file.endsWith('.dart');
  const src = stripComments(raw);
  const re = /(?<![\w$.])(tp?)\(/g;
  for (let m; (m = re.exec(src)); ) {
    const line = src.slice(0, m.index).split('\n').length;
    const first = readStrings(src, m.index + m[0].length, dart);
    if (!first) continue; // t(someVariable): not a source string.
    if (first.error) {
      problems.push(`${file}:${line}: ${m[1]}() ${first.error}`);
      continue;
    }
    if (m[1] === 't') {
      out.set(first.value, first.value);
    } else {
      let i = first.end;
      while (/\s/.test(src[i])) i++;
      if (src[i] !== ',') {
        problems.push(`${file}:${line}: tp() needs the singular and plural text`);
        continue;
      }
      const other = readStrings(src, i + 1, dart);
      if (!other || other.error) {
        problems.push(`${file}:${line}: tp() plural text ${other?.error ?? 'missing'}`);
        continue;
      }
      out.set(`${other.value}_one`, first.value);
      out.set(`${other.value}_other`, other.value);
    }
  }
}

/** Text nodes and screen-reader attributes of the window's HTML (see renderer/translate-dom.ts). */
function scanHtml(src, out) {
  const ATTRS = new Set(['aria-label', 'title', 'placeholder', 'alt', 'aria-roledescription', 'aria-description']);
  const SKIP_TAGS = new Set(['script', 'style', 'kbd', 'code']);
  const SKIP_IDS = new Set(['ui-text', 'ui-plain', 'ui-plain-native', 'ui-toc-tree', 'ui-catalog-results', 'ui-library-list']);
  const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
  const stack = []; // true for each open element whose content is skipped
  const add = (text) => {
    const key = normalise(decode(text));
    if (key && /\p{L}/u.test(key)) out.set(key, key);
  };
  const re = /<!--[\s\S]*?-->|<!doctype[^>]*>|<\/?([a-zA-Z][\w-]*)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>|([^<]+)/gi;
  for (let m; (m = re.exec(src)); ) {
    const [whole, tag, attrText = '', selfClose, text] = m;
    if (text !== undefined) {
      if (!stack.includes(true)) add(text);
      continue;
    }
    if (!tag) continue; // comment or doctype
    const name = tag.toLowerCase();
    if (whole.startsWith('</')) {
      stack.pop();
      continue;
    }
    const attrs = {};
    for (const a of attrText.matchAll(/([^\s=>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) attrs[a[1].toLowerCase()] = a[2] ?? a[3] ?? a[4] ?? '';
    const skipped = stack.includes(true) || SKIP_TAGS.has(name) || SKIP_IDS.has(attrs.id);
    if (!stack.includes(true)) for (const [k, v] of Object.entries(attrs)) if (ATTRS.has(k)) add(v);
    if (!VOID.has(name) && !selfClose) stack.push(skipped);
  }
}

async function collect() {
  const out = new Map();
  const problems = [];
  for (const { dir, ext } of SOURCES) {
    for await (const file of files(path.join(root, dir), ext)) {
      scanCode(await readFile(file, 'utf8'), path.relative(root, file), out, problems);
    }
  }
  for (const file of HTML) scanHtml(await readFile(path.join(root, file), 'utf8'), out);
  // The same English as plain text and as a count: Weblate (i18next) would see one string twice.
  for (const key of out.keys()) {
    if (out.has(`${key}_one`) || out.has(`${key}_other`)) problems.push(`"${key}" is used both with t() and as the plural of tp(); use tp() everywhere`);
  }
  return { english: Object.fromEntries([...out].sort(([a], [b]) => a.localeCompare(b, 'en'))), problems };
}

// --- Checking translations -------------------------------------------------------------------

const placeholders = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

async function check(strict) {
  const { english, problems } = await collect();
  let errors = problems.length;
  for (const p of problems) console.error(`error: ${p}`);
  const onDisk = JSON.parse(await readFile(path.join(LOCALES, 'en.json'), 'utf8'));
  if (JSON.stringify(onDisk) !== JSON.stringify(english)) {
    const msg = 'locales/en.json is out of date with the code: run node scripts/i18n.mjs extract';
    if (strict) {
      console.error(`error: ${msg}`);
      errors++;
    } else console.warn(`warning: ${msg}`);
  }
  const keys = Object.keys(english);
  for (const name of (await readdir(LOCALES)).filter((f) => f.endsWith('.json') && f !== 'en.json').sort()) {
    const lang = name.slice(0, -5);
    let data;
    try {
      data = JSON.parse(await readFile(path.join(LOCALES, name), 'utf8'));
    } catch (e) {
      console.error(`error: ${name}: not valid JSON (${e.message})`);
      errors++;
      continue;
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      console.error(`error: ${name}: must be one object of "English": "translation" pairs`);
      errors++;
      continue;
    }
    let done = 0;
    for (const [key, value] of Object.entries(data)) {
      if (typeof value !== 'string') {
        console.error(`error: ${name}: "${key}" must be text`);
        errors++;
        continue;
      }
      // Plural forms other than one/other (two, few, many) belong to an English _other key.
      const base = /_(zero|one|two|few|many|other)$/.test(key) ? key.replace(/_(zero|one|two|few|many|other)$/, '') : undefined;
      const source = english[key] ?? (base !== undefined ? english[`${base}_other`] : undefined);
      if (source === undefined) {
        console.warn(`warning: ${name}: "${key}" is no longer used`);
        continue;
      }
      if (!value) continue;
      const want = placeholders(source);
      const have = placeholders(value);
      // A singular form may leave out {count} ("one book").
      const ok = same(want, have) || (base !== undefined && !/_other$/.test(key) && same(want.filter((p) => p !== 'count'), have.filter((p) => p !== 'count')));
      if (!ok) {
        console.error(`error: ${name}: "${key}" has placeholders {${have.join('}, {')}} but the English has {${want.join('}, {')}}`);
        errors++;
      }
      if (english[key] !== undefined) done++;
    }
    console.log(`${lang}: ${done} of ${keys.length} translated (${Math.floor((done / keys.length) * 100)}%)`);
  }
  console.log(`${keys.length} English strings.`);
  if (errors) {
    console.error(`${errors} error(s).`);
    process.exit(1);
  }
}

const [, , command, flag] = process.argv;
if (command === 'extract') {
  const { english, problems } = await collect();
  for (const p of problems) console.error(`error: ${p}`);
  await writeFile(path.join(LOCALES, 'en.json'), `${JSON.stringify(english, null, 2)}\n`);
  console.log(`locales/en.json: ${Object.keys(english).length} strings.`);
  if (problems.length) process.exit(1);
} else if (command === 'pseudo') {
  const { english } = await collect();
  const pseudo = Object.fromEntries(
    Object.entries(english).map(([k, v]) => [k, `⟦${v.split(/(\{\w+\})/).map((p, i) => (i % 2 ? p : p.toUpperCase())).join('')}⟧`]),
  );
  await writeFile(path.join(LOCALES, 'en-XA.json'), `${JSON.stringify(pseudo, null, 2)}\n`);
  console.log('locales/en-XA.json written. Rebuild, then choose "English (Pseudo-Accents)" in Settings. Delete it when done.');
} else if (command === 'check') {
  await check(flag === '--strict');
} else {
  console.error('Usage: node scripts/i18n.mjs extract | check [--strict] | pseudo');
  process.exit(2);
}
