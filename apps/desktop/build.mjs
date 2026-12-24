import { build } from 'esbuild';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { buildLocales } from '../../scripts/locales.mjs';
import { userGuide } from '../../scripts/user-guide.mjs';

// The Sugamya Pustakalaya API key comes from config.local.json at the repository root, which
// git ignores, and is built into the main process only (never the reader window).
let sugamyaKey = '';
try {
  sugamyaKey = JSON.parse(await readFile('../../config.local.json', 'utf8')).SUGAMYA_API_KEY?.trim() ?? '';
} catch {
  // No local config: Sugamya Pustakalaya says it isn't set up in this copy.
}

// Translations (issue #27): locales/<language>.json at the repository root, shared with the
// Android app, built into both processes (src/shared/i18n.ts).
const { messages: locales } = await buildLocales();

const common = { bundle: true, sourcemap: true, logLevel: 'warning', define: { __LOCALES__: JSON.stringify(locales) } };

await mkdir('dist/renderer/mathmaps', { recursive: true });
await Promise.all([
  build({
    ...common,
    entryPoints: ['src/main/main.ts'],
    outfile: 'dist/main.cjs',
    platform: 'node',
    format: 'cjs',
    target: 'node22',
    external: ['electron', 'koffi'],
    define: { ...common.define, __SUGAMYA_API_KEY__: JSON.stringify(sugamyaKey) },
  }),
  build({
    ...common,
    entryPoints: ['src/preload/preload.ts'],
    outfile: 'dist/preload.cjs',
    platform: 'node',
    format: 'cjs',
    external: ['electron'],
  }),
  build({
    ...common,
    entryPoints: ['src/renderer/renderer.ts'],
    outfile: 'dist/renderer/renderer.js',
    platform: 'browser',
    format: 'esm',
    target: 'chrome130',
  }),
  cp('src/renderer/index.html', 'dist/renderer/index.html'),
  cp('src/renderer/styles.css', 'dist/renderer/styles.css'),
  // Help, User guide: a text-only EPUB made from docs/help/windows.md.
  userGuide('windows').then((bytes) => writeFile('dist/user-guide.epub', bytes)),
  // The logo, for About AbleRead.
  cp('../../docs/brand/logo.svg', 'dist/renderer/logo.svg'),
  // Maths in words (packages/web-view/src/math.ts): Speech Rule Engine and its rule files.
  cp('../../node_modules/speech-rule-engine/lib/sre.js', 'dist/renderer/sre.js'),
  // liblouis (WebAssembly), for eBraille as print text (web-view, braille.ts).
  cp('../../packages/web-view/vendor/liblouis/liblouis.js', 'dist/renderer/liblouis.js'),
  ...['base', 'en', 'hi'].map((l) => cp(`../../node_modules/speech-rule-engine/lib/mathmaps/${l}.json`, `dist/renderer/mathmaps/${l}.json`)),
]);
console.log('Desktop build complete');
