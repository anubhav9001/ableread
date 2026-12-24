// Makes the web page versions of the help documents from windows.md and android.md.
// node docs/help/build.mjs   (needs website/node_modules, for markdown-it)
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const here = new URL('.', import.meta.url);
const MarkdownIt = createRequire(new URL('../../website/package.json', here))('markdown-it');
const css = `:root{color-scheme:light dark;--bg:#fff;--fg:#1b1b1f;--soft:#eef2f7;--line:#6b7280;--link:#0b4a8f;--head:#0b3a70}
@media(prefers-color-scheme:dark){:root{--bg:#14161a;--fg:#f1f1f3;--soft:#23272e;--line:#9aa3af;--link:#9ccaff;--head:#c5dfff}}
body{margin:0 auto;padding:1.5rem 1rem 4rem;max-width:46rem;background:var(--bg);color:var(--fg);font:1.125rem/1.65 "Segoe UI",Roboto,Arial,sans-serif}
h1,h2,h3{color:var(--head);line-height:1.3}h2{margin-top:3rem;padding-top:1rem;border-top:2px solid var(--line)}h3{margin-top:2rem}
a{color:var(--link)}a:focus-visible{outline:3px solid var(--link);outline-offset:3px}li{margin:.3rem 0}
table{border-collapse:collapse;width:100%;margin:1rem 0}th,td{border:1px solid var(--line);padding:.5rem .75rem;text-align:left;vertical-align:top;overflow-wrap:break-word}th{background:var(--soft)}
code{background:var(--soft);padding:.1em .3em}.skip{position:absolute;left:-999rem}.skip:focus{position:static}
@media print{body{max-width:none;font-size:11pt}h2,h3{break-after:avoid}tr{break-inside:avoid}}`;
for (const [src, name] of [['windows.md', 'Help for Windows'], ['android.md', 'Help for Android']]) {
  const md = new MarkdownIt();
  const tokens = md.parse(readFileSync(new URL(src, here), 'utf8'), {});
  const chapters = [], seen = new Map();
  tokens.forEach((t, i) => {
    if (t.type === 'heading_open') {
      const text = tokens[i + 1].content, chapter = /^Chapter (\d+)/.exec(text);
      let id = chapter ? `chapter-${chapter[1]}` : text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const n = seen.get(id) ?? 0;
      seen.set(id, n + 1);
      if (n) id += `-${n + 1}`;
      t.attrSet('id', id);
      if (t.tag === 'h2' && chapter) chapters.push([id, text]);
      tokens[i + 1].heading = true;
    }
    if (t.type === 'th_open') t.attrSet('scope', 'col');
  });
  // "Chapter 8" in the text becomes a link to it.
  for (const t of tokens) if (t.type === 'inline' && !t.heading) for (const c of t.children) if (c.type === 'text' && /Chapter \d/.test(c.content)) {
    c.type = 'html_inline';
    c.content = md.utils.escapeHtml(c.content).replace(/Chapter (\d+)/g, '<a href="#chapter-$1">Chapter $1</a>');
  }
  const body = md.renderer.render(tokens, md.options, {});
  const toc = `<nav aria-labelledby="contents"><h2 id="contents">Contents</h2><ul>\n${chapters.map(([id, t]) => `<li><a href="#${id}">${md.utils.escapeHtml(t)}</a></li>`).join('\n')}\n</ul></nav>\n`;
  const at = body.indexOf('<h2');
  const title = `AbleRead by Saksham: ${name}`;
  writeFileSync(new URL(`AbleRead by Saksham - ${name}.html`, here), `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><style>${css}</style></head>
<body><a class="skip" href="#how-to-use-this-document">Skip the contents</a><main>
${body.slice(0, at)}${toc}${body.slice(at)}</main></body></html>\n`);
  const ids = new Set([...body.matchAll(/id="([^"]+)"/g)].map((m) => m[1]));
  for (const [, h] of (toc + body).matchAll(/href="#([^"]+)"/g)) if (!ids.has(h)) throw new Error(`${src}: no ${h}`);
  console.log(name, chapters.length, 'chapters');
}
