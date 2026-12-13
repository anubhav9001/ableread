// The translations a build includes (issue #27), shared by apps/desktop/build.mjs and
// apps/mobile/web/build.mjs: English, and every locales/<language>.json at least
// ABLEREAD_MIN_TRANSLATED percent translated (default 80), each with its name in itself.

import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'locales');

function nativeName(code) {
  try {
    const name = new Intl.DisplayNames([code], { type: 'language' }).of(code) ?? code;
    return name.charAt(0).toLocaleUpperCase(code) + name.slice(1);
  } catch {
    return code;
  }
}

/** { messages: { en: {...}, hi: {...} }, languages: [{ code, name, percent }] } */
export async function buildLocales() {
  const min = Number(process.env.ABLEREAD_MIN_TRANSLATED ?? 80);
  const en = JSON.parse(await readFile(path.join(dir, 'en.json'), 'utf8'));
  const keys = Object.keys(en);
  const messages = { en };
  const languages = [{ code: 'en', name: 'English', percent: 100 }];
  for (const file of (await readdir(dir)).filter((f) => f.endsWith('.json') && f !== 'en.json').sort()) {
    const code = file.slice(0, -5);
    const data = JSON.parse(await readFile(path.join(dir, file), 'utf8'));
    const percent = Math.floor((keys.filter((k) => typeof data[k] === 'string' && data[k]).length / Math.max(keys.length, 1)) * 100);
    if (percent < min) {
      console.log(`Translations: ${code} left out (${percent}% translated, under ${min}%).`);
      continue;
    }
    messages[code] = data;
    languages.push({ code, name: nativeName(code), percent });
  }
  return { messages, languages };
}
