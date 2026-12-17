#!/usr/bin/env node
// AI first drafts for translators (issue #27). See docs/translating.md, "AI suggestions".
//
// The English is put in an Excel workbook, Claude drafts each language, and the drafts go to
// Hosted Weblate as suggestions. Translators then accept or improve each one there, and
// Weblate's pull request brings the finished translations into locales/<language>.json.
//
//   node scripts/translate-sheet.mjs export     writes translation-work/AbleRead-translations.xlsx:
//                                               one sheet per Weblate language with the English,
//                                               notes for each line, and what Weblate already has.
//                                               Run again after new English: earlier drafts stay.
//   node scripts/translate-sheet.mjs ai         fills the "AI suggestion" column with Claude, for
//                                               lines Weblate doesn't have yet. Saves as it goes,
//                                               so it can be stopped and run again.
//   node scripts/translate-sheet.mjs suggest    writes translation-work/upload/<language>.json from
//                                               the sheet ("Your change" wins over the AI draft).
//   node scripts/translate-sheet.mjs suggest --upload
//                                               also sends them to Weblate as suggestions; needs
//                                               WEBLATE_TOKEN in config.local.json.
//
//   --langs ar,hi    only these languages (default: every language on Weblate).
//   --limit 100      ai: draft at most this many lines per language (to try it out).
//
// The ai step uses the Claude API: put ANTHROPIC_API_KEY in config.local.json (gitignored), or sign
// in once with `ant auth login`.

import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WORK = path.join(root, 'translation-work');
const BOOK = path.join(WORK, 'AbleRead-translations.xlsx');
const WEBLATE = 'https://hosted.weblate.org/api';
const PROJECT = 'ableread/apps';
const MODEL = 'claude-opus-5-5';
const BATCH = 50;

const COLUMNS = [
  { header: 'English', key: 'english', width: 60 },
  { header: 'Plural form', key: 'plural', width: 22 },
  { header: 'Notes', key: 'notes', width: 40 },
  { header: 'On Weblate now', key: 'weblate', width: 50 },
  { header: 'AI suggestion', key: 'ai', width: 60 },
  { header: 'Your change', key: 'mine', width: 50 },
  { header: 'Check', key: 'check', width: 40 },
  { header: 'Key', key: 'key', width: 30 },
];
const RTL = new Set(['ar', 'fa', 'he', 'ur', 'ps', 'sd', 'ug', 'yi', 'ckb', 'dv']);

// --- Helpers ---------------------------------------------------------------------------------

const args = process.argv.slice(2);
const option = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const bcp47 = (code) => code.replace('_', '-');
const placeholders = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
const accessKeys = (s) => (s.match(/&(?=[^\s&])/g) ?? []).length;

async function config() {
  try {
    return JSON.parse(await readFile(path.join(root, 'config.local.json'), 'utf8'));
  } catch {
    return {};
  }
}

async function weblateLanguages() {
  const res = await fetch(`${WEBLATE}/components/${PROJECT}/translations/`);
  if (!res.ok) throw new Error(`Weblate: ${res.status} listing languages`);
  const { results } = await res.json();
  return results.map((t) => t.language_code).filter((c) => c !== 'en');
}

async function weblateFile(code) {
  const res = await fetch(`${WEBLATE}/translations/${PROJECT}/${code}/file/`);
  if (!res.ok) throw new Error(`Weblate: ${res.status} downloading ${code}`);
  const data = await res.json();
  return Object.fromEntries(Object.entries(data).filter(([, v]) => typeof v === 'string' && v));
}

/** A few whole numbers that take this plural form, so the translator knows which form it is. */
function pluralExamples(lang, category) {
  const rules = new Intl.PluralRules(lang);
  const found = [];
  for (let n = 0; n <= 200 && found.length < 4; n++) if (rules.select(n) === category) found.push(n);
  return found.join(', ');
}

/** The lines to translate into `lang`: English plurals become one line per plural form of `lang`. */
function linesFor(lang, en) {
  const lines = [];
  const plurals = new Set();
  for (const key of Object.keys(en)) {
    const m = key.match(/^(.*)_(one|other)$/s);
    if (m && en[`${m[1]}_one`] !== undefined && en[`${m[1]}_other`] !== undefined) plurals.add(m[1]);
  }
  for (const [key, english] of Object.entries(en)) {
    const m = key.match(/^(.*)_(one|other)$/s);
    if (m && plurals.has(m[1])) {
      if (m[2] === 'other') continue; // added with _one, in this language's forms
      for (const cat of new Intl.PluralRules(lang).resolvedOptions().pluralCategories) {
        lines.push({
          key: `${m[1]}_${cat}`,
          english: cat === 'one' ? en[`${m[1]}_one`] : en[`${m[1]}_other`],
          plural: `${cat} (for ${pluralExamples(lang, cat)})`,
        });
      }
      continue;
    }
    lines.push({ key, english, plural: '' });
  }
  return lines.map((l) => ({ ...l, notes: notesFor(l.english) }));
}

function notesFor(english) {
  const notes = [];
  const ph = placeholders(english);
  if (ph) notes.push(`Keep ${ph.split(',').map((p) => `{${p}}`).join(' ')} as they are.`);
  if (accessKeys(english)) notes.push('Menu item: put one & before a letter (the access key).');
  if (/\b(Ctrl|Control|Shift|Alt|F\d+|Page Up|Page Down|Enter|Escape|Tab|Home|End|Delete|Insert)\b/.test(english))
    notes.push('Keep key names in English.');
  return notes.join(' ');
}

/** Problems with a translation, or '' if it looks right. */
function check(english, text) {
  if (!text) return '';
  const problems = [];
  if (placeholders(english) !== placeholders(text)) problems.push('The {placeholders} differ from the English.');
  if (accessKeys(english) && accessKeys(text) !== 1) problems.push('Needs exactly one & before a letter.');
  return problems.join(' ');
}

// --- The workbook ----------------------------------------------------------------------------

async function openBook() {
  const book = new ExcelJS.Workbook();
  if (existsSync(BOOK)) await book.xlsx.readFile(BOOK);
  return book;
}

/** The rows of a language sheet, by key. */
function readSheet(sheet) {
  const rows = new Map();
  if (!sheet) return rows;
  sheet.eachRow((row, n) => {
    if (n === 1) return;
    const get = (i) => {
      const v = row.getCell(i + 1).value;
      return v == null ? '' : typeof v === 'object' && 'richText' in v ? v.richText.map((r) => r.text).join('') : String(v);
    };
    const r = Object.fromEntries(COLUMNS.map((c, i) => [c.key, get(i)]));
    rows.set(r.key, r);
  });
  return rows;
}

function writeSheet(book, code, rows) {
  const old = book.getWorksheet(code);
  if (old) book.removeWorksheet(old.id);
  const sheet = book.addWorksheet(code, {
    views: [{ state: 'frozen', ySplit: 1, rightToLeft: RTL.has(code.split(/[-_]/)[0]) }],
  });
  sheet.columns = COLUMNS;
  sheet.getRow(1).font = { bold: true };
  for (const r of rows) sheet.addRow(r);
  sheet.eachRow((row) => (row.alignment = { wrapText: true, vertical: 'top' }));
  sheet.autoFilter = { from: 'A1', to: `${String.fromCharCode(64 + COLUMNS.length)}1` };
}

function writeReadMe(book) {
  const old = book.getWorksheet('Read me');
  if (old) book.removeWorksheet(old.id);
  const sheet = book.addWorksheet('Read me');
  sheet.columns = [{ header: 'AbleRead translations: how this workbook works', key: 'a', width: 110 }];
  sheet.getRow(1).font = { bold: true };
  for (const line of [
    'There is one sheet for each language, named by its language code (ar is Arabic, hi is Hindi, and so on).',
    'English: the text in the app. Plural form: for lines with a number, which numbers this form is for.',
    'Notes: what to keep as it is. On Weblate now: the translation already on Hosted Weblate, if any.',
    'AI suggestion: a first draft by Claude. It may be wrong; translators decide.',
    'Your change: type a better translation here if you want to correct the draft before it goes to Weblate.',
    'Check: problems found automatically, such as a missing {placeholder} or menu &.',
    'Key: the line\'s name in the app. Do not change it.',
    'The drafts go to Weblate as suggestions. Translators accept or improve each one there.',
  ])
    sheet.addRow({ a: line });
  // The "Read me" sheet first, then the languages in the order they were added.
  sheet.orderNo = -1;
}

async function saveBook(book) {
  await mkdir(WORK, { recursive: true });
  // Excel locks an open workbook: say so plainly instead of failing with EBUSY.
  try {
    await book.xlsx.writeFile(BOOK);
  } catch (e) {
    if (e.code === 'EBUSY') throw new Error(`Close ${path.basename(BOOK)} in Excel first, then run this again.`);
    throw e;
  }
}

async function languages() {
  const only = option('--langs');
  return only ? only.split(',').map((s) => s.trim()) : weblateLanguages();
}

// --- Steps -----------------------------------------------------------------------------------

async function exportSheet() {
  const en = JSON.parse(await readFile(path.join(root, 'locales', 'en.json'), 'utf8'));
  const book = await openBook();
  for (const code of await languages()) {
    const before = readSheet(book.getWorksheet(code));
    const weblate = await weblateFile(code);
    const rows = linesFor(bcp47(code), en).map((l) => {
      const was = before.get(l.key);
      const same = was && was.english === l.english; // a draft of older English is dropped
      const r = { ...l, weblate: weblate[l.key] ?? '', ai: same ? was.ai : '', mine: same ? was.mine : '' };
      return { ...r, check: check(r.english, r.mine || r.ai) };
    });
    writeSheet(book, code, rows);
    const todo = rows.filter((r) => !r.weblate && !r.ai).length;
    console.log(`${code}: ${rows.length} lines, ${rows.filter((r) => r.weblate).length} on Weblate, ${todo} still to draft.`);
  }
  writeReadMe(book);
  await saveBook(book);
  console.log(`Wrote ${path.relative(root, BOOK)}`);
}

const SYSTEM = `You translate the user interface of AbleRead, a free reading app for blind and partially sighted people. It reads DAISY and EPUB books aloud and works with screen readers (NVDA, JAWS, Narrator on Windows; TalkBack on Android). Many users are new to computers.

Rules:
- Translate the meaning naturally, as a native speaker would write software text in that language. Prefer the terms the language's versions of Windows and Android use (for example for File, Settings, Bookmark, Table of contents).
- Keep it short and plain: screen readers read every word.
- Words in braces, like {title} or {count}, stay exactly as they are, untranslated. Move them to where they belong in the sentence.
- If the English has & before a letter (a menu access key, as in "&File"), put exactly one & before a suitable letter of your translation.
- Keep key names in English: Control, Ctrl, Shift, Alt, Enter, Escape, Tab, Page Up, Page Down, Home, End, Delete, Insert, F1 to F12, arrow keys.
- Keep these names as they are: AbleRead, Saksham, DAISY, EPUB, Sugamya Pustakalaya, Bookshare, Project Gutenberg, NVDA, JAWS, Narrator, TalkBack, Windows, Android.
- A line with a plural form is the text for the numbers listed with it. Write the form of the sentence that is grammatical for those numbers.
- Keep the same punctuation style at the end (a full stop stays a full stop in that language's own form).
- Use the earlier translations given, so that the same English term is always translated the same way.
Return one translation for every id you are given.`;

const SCHEMA = {
  type: 'object',
  properties: {
    translations: {
      type: 'array',
      items: {
        type: 'object',
        properties: { id: { type: 'string' }, text: { type: 'string' } },
        required: ['id', 'text'],
        additionalProperties: false,
      },
    },
  },
  required: ['translations'],
  additionalProperties: false,
};

async function aiDrafts() {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  // A key in config.local.json is used by this script only (an ANTHROPIC_API_KEY set for all of
  // Windows would also change what other programs, such as Claude Code, are billed to).
  const apiKey = process.env.ANTHROPIC_API_KEY || (await config()).ANTHROPIC_API_KEY;
  const client = new Anthropic(apiKey ? { apiKey } : {});
  const limit = Number(option('--limit') ?? Infinity);
  const book = await openBook();
  for (const code of await languages()) {
    const sheet = book.getWorksheet(code);
    if (!sheet) throw new Error(`No sheet for ${code}: run "export" first.`);
    const rows = [...readSheet(sheet).values()];
    const todo = rows.filter((r) => !r.weblate && !r.ai && !r.mine).slice(0, limit);
    const name = new Intl.DisplayNames(['en'], { type: 'language' }).of(bcp47(code));
    console.log(`${code} (${name}): drafting ${todo.length} lines.`);
    for (let i = 0; i < todo.length; i += BATCH) {
      const batch = todo.slice(i, i + BATCH);
      // Short terms already translated keep the wording the same throughout.
      const glossary = rows
        .filter((r) => (r.weblate || r.mine || r.ai) && r.english.split(/\s+/).length <= 4)
        .slice(0, 200)
        .map((r) => ({ english: r.english, translation: r.weblate || r.mine || r.ai }));
      const items = batch.map((r, j) => ({ id: String(j), english: r.english, plural_form: r.plural || undefined, notes: r.notes || undefined }));
      const response = await client.beta.messages
        .stream({
        model: MODEL,
        max_tokens: 32000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'high', format: { type: 'json_schema', schema: SCHEMA } },
        system: SYSTEM,
        messages: [
          {
            role: 'user',
            content: `Translate into ${name} (language code ${bcp47(code)}).\n\nEarlier translations:\n${JSON.stringify(glossary)}\n\nLines:\n${JSON.stringify(items)}`,
          },
        ],
        })
        .finalMessage();
      if (response.stop_reason !== 'end_turn') throw new Error(`Claude stopped early (${response.stop_reason}) in ${code}.`);
      const text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
      const { translations } = JSON.parse(text);
      for (const t of translations) {
        const r = batch[Number(t.id)];
        if (!r) continue;
        r.ai = t.text.trim();
        r.check = check(r.english, r.ai);
      }
      writeSheet(book, code, rows);
      await saveBook(book);
      console.log(`  ${Math.min(i + BATCH, todo.length)} of ${todo.length} drafted.`);
    }
    const flagged = rows.filter((r) => r.check).length;
    if (flagged) console.log(`  ${flagged} lines have something in the Check column: look at them before uploading.`);
  }
}

async function suggest() {
  const upload = args.includes('--upload');
  const token = process.env.WEBLATE_TOKEN || (await config()).WEBLATE_TOKEN;
  if (upload && !token) throw new Error('Add WEBLATE_TOKEN to config.local.json (Weblate: your profile, API access).');
  const book = await openBook();
  await mkdir(path.join(WORK, 'upload'), { recursive: true });
  for (const code of await languages()) {
    const sheet = book.getWorksheet(code);
    if (!sheet) throw new Error(`No sheet for ${code}: run "export" first.`);
    const out = {};
    let skipped = 0;
    for (const r of readSheet(sheet).values()) {
      const text = (r.mine || r.ai).trim();
      if (!text || r.weblate) continue; // nothing to suggest, or a translator already did it
      if (check(r.english, text)) {
        skipped++;
        continue;
      }
      out[r.key] = text;
    }
    const file = path.join(WORK, 'upload', `${code}.json`);
    await writeFile(file, `${JSON.stringify(out, null, 2)}\n`);
    console.log(`${code}: ${Object.keys(out).length} suggestions in ${path.relative(root, file)}${skipped ? `, ${skipped} left out (see Check column)` : ''}.`);
    if (!upload || !Object.keys(out).length) continue;
    const form = new FormData();
    form.append('file', new Blob([JSON.stringify(out)], { type: 'application/json' }), `${code}.json`);
    form.append('method', 'suggest');
    const res = await fetch(`${WEBLATE}/translations/${PROJECT}/${code}/file/`, {
      method: 'POST',
      headers: { Authorization: `Token ${token}` },
      body: form,
    });
    const body = await res.text();
    if (!res.ok) throw new Error(`Weblate refused the ${code} upload (${res.status}): ${body}`);
    const result = JSON.parse(body);
    console.log(`  Weblate: ${result.accepted ?? 0} suggestions added, ${result.skipped ?? 0} skipped, ${result.not_found ?? 0} not found.`);
  }
}

/**
 * Brings in a language translated elsewhere, from a file made like AbleRead-Hindi-to-translate.xlsx
 * (columns ID, English, <translation>, Notes; ID n is row n of the language's sheet). The text
 * goes in the "AI suggestion" column, so it still only reaches Weblate as a suggestion.
 */
async function importFile() {
  const file = args[1];
  const code = option('--langs');
  if (!file || !code || code.includes(',')) throw new Error('Use: import <file.xlsx> --langs <one language code>');
  const book = await openBook();
  const sheet = book.getWorksheet(code);
  if (!sheet) throw new Error(`No sheet for ${code}: run "export --langs ${code}" first.`);
  const rows = [...readSheet(sheet).values()];
  const src = new ExcelJS.Workbook();
  await src.xlsx.readFile(path.resolve(file));
  const ws = src.worksheets[0];
  let added = 0;
  let changedEnglish = 0;
  const problems = [];
  ws.eachRow((row, n) => {
    if (n === 1) return;
    const id = Number(row.getCell(1).value);
    const r = rows[id - 1];
    const cell = (i) => {
      const v = row.getCell(i).value;
      return v == null ? '' : typeof v === 'object' && 'richText' in v ? v.richText.map((t) => t.text).join('') : String(v);
    };
    const text = cell(3).trim();
    if (!r || !text) return;
    if (cell(2).trim() !== r.english.trim()) changedEnglish++; // a service may have translated it too
    r.ai = text;
    r.check = check(r.english, text);
    if (r.check) problems.push(`ID ${id}: ${r.check}\n    English: ${r.english}\n    ${code}: ${text}`);
    added++;
  });
  writeSheet(book, code, rows);
  await saveBook(book);
  console.log(`${code}: ${added} of ${rows.length} lines brought in.`);
  if (changedEnglish) console.log(`  ${changedEnglish} lines had different English in the file (matched by ID).`);
  if (problems.length) console.log(`  ${problems.length} lines need a look, and won't be uploaded until fixed:\n  ${problems.join('\n  ')}`);
}

const steps = { export: exportSheet, ai: aiDrafts, suggest, import: importFile };
const step = steps[args[0]];
if (!step) {
  console.log('Use: node scripts/translate-sheet.mjs export | ai | suggest [--upload] [--langs ar,hi] [--limit N]');
  process.exit(1);
}
step().catch((e) => {
  const signIn = /resolve authentication|invalid x-api-key|authentication_error/i.test(String(e.message));
  console.error(signIn ? 'The Claude API needs a key: add ANTHROPIC_API_KEY to config.local.json, or run "ant auth login".' : (e.message ?? e));
  process.exit(1);
});
