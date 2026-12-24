import { build } from 'esbuild';
import { existsSync } from 'node:fs';
import { cp, mkdir, writeFile } from 'node:fs/promises';
import { buildLocales } from '../../../scripts/locales.mjs';
import { userGuide } from '../../../scripts/user-guide.mjs';

// Output goes into the Flutter app's assets, which the app serves to its WebView.
const out = '../assets/web';
await mkdir(`${out}/mathmaps`, { recursive: true });
await mkdir(`${out}/samples`, { recursive: true });
await mkdir(`${out}/locales`, { recursive: true });
// Translations (issue #27): locales/ at the repository root, shared with the Windows app; the app
// reads index.json for the languages and their names (lib/i18n.dart).
{
  const { messages, languages } = await buildLocales();
  await Promise.all(Object.entries(messages).map(([code, m]) => writeFile(`${out}/locales/${code}.json`, JSON.stringify(m))));
  await writeFile(`${out}/locales/index.json`, JSON.stringify(languages.map(({ code, name }) => ({ code, name }))));
}
await Promise.all([
  build({
    entryPoints: ['src/reader.ts'],
    outfile: `${out}/reader.js`,
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: ['chrome100', 'safari15'],
    logLevel: 'warning',
  }),
  // Help, User guide: a text-only EPUB made from docs/help/android.md.
  userGuide('android').then((bytes) => writeFile(`${out}/user-guide.epub`, bytes)),
  cp('src/reader.html', `${out}/reader.html`),
  cp('src/reader.css', `${out}/reader.css`),
  // Maths in words (packages/web-view/src/math.ts): Speech Rule Engine and its rule files.
  cp('../../../node_modules/speech-rule-engine/lib/sre.js', `${out}/sre.js`),
  // liblouis (WebAssembly), for eBraille as print text (web-view, braille.ts).
  cp('../../../packages/web-view/vendor/liblouis/liblouis.js', `${out}/liblouis.js`),
  ...['base', 'en', 'hi'].map((l) => cp(`../../../node_modules/speech-rule-engine/lib/mathmaps/${l}.json`, `${out}/mathmaps/${l}.json`)),
]);
// The sample book offered on the empty My books screen, made by apps/desktop (npm run samples).
const sample = '../../desktop/samples/sample-daisy202.zip';
if (existsSync(sample)) await cp(sample, `${out}/samples/sample-daisy202.zip`);
else console.warn('No sample book: run npm run samples in apps/desktop first. The app hides Try a sample book.');
console.log('Mobile web reader built into assets/web');
