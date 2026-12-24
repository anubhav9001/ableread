// The user guide that comes with each app (Help, User guide): a text-only EPUB made from
// docs/help/windows.md or docs/help/android.md when the app is built (apps/desktop/build.mjs,
// apps/mobile/web/build.mjs). Only the Markdown those two files use is understood; anything else
// stops the build, so nothing goes missing from the guide unnoticed.
//
//   node scripts/user-guide.mjs <folder>   writes both, to look at or check
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { strToU8, zipSync } from 'fflate';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NAMES = { windows: 'Windows', android: 'Android' };
const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const CSS = `h1, h2 { line-height: 1.3; }
table { border-collapse: collapse; width: 100%; margin: 1em 0; }
th, td { border: 1px solid; padding: 0.4em 0.6em; text-align: start; vertical-align: top; }
li { margin: 0.3em 0; }
`;

/** Bold, `file names`, and "Chapter 8" as a link to it. */
function inline(text, where) {
  if (/`|\]\(|(^|\s)[*_][^*\s]/.test(text.replace(/\*\*[^*]+\*\*|`[^`]+`/g, ''))) throw new Error(`${where}: Markdown the user guide doesn't know: ${text}`);
  return escape(text)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\bChapter (\d+)\b/g, '<a href="chapter-$1.xhtml">Chapter $1</a>');
}

/** The Markdown as chapters: the opening part, then one for each "## " heading. */
function chapters(markdown, where) {
  const lines = markdown.replace(/\r/g, '').split('\n');
  const out = [];
  let chapter;
  let sections = 0;
  for (let i = 0; i < lines.length; ) {
    const line = lines[i];
    const heading = /^(#{1,3}) (.+)$/.exec(line);
    if (!line.trim()) i++;
    else if (heading) {
      const [, marks, title] = heading;
      if (marks.length < 3) {
        const number = /^Chapter (\d+)/.exec(title)?.[1];
        chapter = { file: number ? `chapter-${number}.xhtml` : out.length ? 'how-to-use.xhtml' : 'start.xhtml', title, body: '', sections: [] };
        if (out.some((c) => c.file === chapter.file)) throw new Error(`${where}: two chapters called ${chapter.file}`);
        out.push(chapter);
        chapter.body += `<h1 id="top">${escape(title)}</h1>\n`;
      } else {
        const id = `s${++sections}`;
        chapter.sections.push({ id, title });
        chapter.body += `<h2 id="${id}">${escape(title)}</h2>\n`;
      }
      i++;
    } else if (/^(- |\d+\. )/.test(line)) {
      const list = line.startsWith('- ') ? 'ul' : 'ol';
      const item = list === 'ul' ? /^- (.+)$/ : /^\d+\. (.+)$/;
      chapter.body += `<${list}>\n`;
      for (let m; (m = item.exec(lines[i] ?? '')); i++) chapter.body += `<li>${inline(m[1], where)}</li>\n`;
      chapter.body += `</${list}>\n`;
    } else if (line.startsWith('|')) {
      const cells = (row) => row.trim().slice(1, -1).split('|').map((c) => inline(c.trim(), where));
      if (!/^\|(-+\|)+$/.test(lines[i + 1] ?? '')) throw new Error(`${where}: a table without a heading row: ${line}`);
      const head = cells(line);
      chapter.body += `<table>\n<thead><tr>${head.map((c) => `<th scope="col">${c}</th>`).join('')}</tr></thead>\n<tbody>\n`;
      for (i += 2; lines[i]?.startsWith('|'); i++) {
        const row = cells(lines[i]);
        if (row.length !== head.length) throw new Error(`${where}: a table row with ${row.length} cells instead of ${head.length}: ${lines[i]}`);
        chapter.body += `<tr>${row.map((c, n) => (n ? `<td>${c}</td>` : `<th scope="row">${c}</th>`)).join('')}</tr>\n`;
      }
      chapter.body += '</tbody>\n</table>\n';
    } else {
      if (/^(\s|>|!|<|```)/.test(line)) throw new Error(`${where}: Markdown the user guide doesn't know: ${line}`);
      const text = [];
      while (lines[i]?.trim() && !/^(#|- |\d+\. |\|)/.test(lines[i])) text.push(lines[i++].trim());
      chapter.body += `<p>${inline(text.join(' '), where)}</p>\n`;
    }
  }
  const files = new Set(out.map((c) => c.file));
  for (const c of out) for (const [, href] of c.body.matchAll(/href="([^"]+)"/g)) if (!files.has(href)) throw new Error(`${where}: "${c.title}" points to ${href}, which isn't there`);
  return out;
}

const page = (title, body) => `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en" xml:lang="en">
<head><title>${escape(title)}</title><link rel="stylesheet" href="guide.css"/></head>
<body>
${body}</body>
</html>
`;

/** The user guide for 'windows' or 'android', as the bytes of an EPUB 3 file. */
export async function userGuide(platform) {
  const where = `docs/help/${platform}.md`;
  // In the app it is called the user guide, as in the Help menu.
  const markdown = (await readFile(path.join(root, where), 'utf8')).replace(/\bHelp for (Windows|Android)\b/g, 'User guide for $1').replace('How to use this document', 'How to use this guide').replace('see the separate document, User guide', 'see the separate User guide');
  const parts = chapters(markdown, where);
  const title = parts[0].title;
  if (title !== `AbleRead by Saksham: User guide for ${NAMES[platform]}`) throw new Error(`${where}: unexpected title "${title}"`);
  const id = `org.saksham.ableread.user-guide.${platform}`;

  const nav = parts
    .map((c) => {
      const inside = c.sections.map((s) => `<li><a href="${c.file}#${s.id}">${escape(s.title)}</a></li>`).join('\n');
      return `<li><a href="${c.file}">${escape(c === parts[0] ? 'About this guide' : c.title)}</a>${inside ? `\n<ol>\n${inside}\n</ol>` : ''}</li>`;
    })
    .join('\n');
  const opf = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id" xml:lang="en">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="id">${id}</dc:identifier>
<dc:title>${escape(title)}</dc:title>
<dc:creator>Saksham</dc:creator>
<dc:publisher>Saksham Trust</dc:publisher>
<dc:language>en</dc:language>
<meta property="dcterms:modified">2026-12-24T00:00:00Z</meta>
<meta property="schema:accessMode">textual</meta>
<meta property="schema:accessModeSufficient">textual</meta>
<meta property="schema:accessibilityFeature">structuralNavigation</meta>
<meta property="schema:accessibilityFeature">tableOfContents</meta>
<meta property="schema:accessibilityHazard">none</meta>
<meta property="schema:accessibilitySummary">Text only, with headings, lists and tables. There are no pictures and no recorded audio.</meta>
</metadata>
<manifest>
<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
<item id="css" href="guide.css" media-type="text/css"/>
${parts.map((c, i) => `<item id="c${i}" href="${c.file}" media-type="application/xhtml+xml"/>`).join('\n')}
</manifest>
<spine>
${parts.map((_, i) => `<itemref idref="c${i}"/>`).join('\n')}
</spine>
</package>
`;
  const files = {
    'META-INF/container.xml': `<?xml version="1.0" encoding="utf-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="EPUB/package.opf" media-type="application/oebps-package+xml"/></rootfiles></container>
`,
    'EPUB/package.opf': opf,
    'EPUB/nav.xhtml': page('Contents', `<nav epub:type="toc" aria-labelledby="toc">\n<h1 id="toc">Contents</h1>\n<ol>\n${nav}\n</ol>\n</nav>\n`),
    'EPUB/guide.css': CSS,
    ...Object.fromEntries(parts.map((c) => [`EPUB/${c.file}`, page(c.title, c.body)])),
  };
  const mtime = new Date(2026, 0, 1); // the same bytes from the same text
  return zipSync({
    // First, and not compressed, as EPUB asks.
    mimetype: [strToU8('application/epub+zip'), { level: 0, mtime }],
    ...Object.fromEntries(Object.entries(files).map(([name, text]) => [name, [strToU8(text), { level: 9, mtime }]])),
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const folder = process.argv[2];
  if (!folder) throw new Error('Say which folder to write to.');
  for (const platform of Object.keys(NAMES)) {
    const bytes = await userGuide(platform);
    await writeFile(path.join(folder, `AbleRead by Saksham - User guide for ${NAMES[platform]}.epub`), bytes);
    console.log(NAMES[platform], bytes.length, 'bytes');
  }
}
