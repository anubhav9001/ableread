// Builds right-to-left sample books, for trying Arabic, Urdu and Hebrew text:
//   samples/sample-urdu.epub     EPUB 3 in Urdu, lang="ur" but no dir anywhere (Reader works the
//                                direction out), with an English paragraph, a paragraph that starts
//                                with an English word, numbers, a list and page numbers
//   samples/sample-arabic.zip    DAISY 3 text-only in Arabic, labelled en-IN as many Sugamya books
//                                are (so the direction has to come from the text itself)
//   samples/sample-hebrew.epub   EPUB 3 in Hebrew with dir="rtl" and page-progression-direction="rtl"
// Run: npm run samples:rtl

import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { strToU8, zipSync } from 'fflate';

const outDir = path.resolve('samples');
mkdirSync(outDir, { recursive: true });

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function write(name, files) {
  // The EPUB mimetype first and stored, as the format asks.
  const entries = Object.entries(files).map(([k, v]) => [k, [strToU8(v), k === 'mimetype' ? { level: 0 } : {}]]);
  writeFileSync(path.join(outDir, name), zipSync(Object.fromEntries(entries)));
  console.log(`Wrote samples/${name}`);
}

/** An EPUB 3 of chapters { id, title, page, blocks: [html] }. */
function epub({ id, title, author, lang, dir, progression, chapters }) {
  const htmlDir = dir ? ` dir="${dir}"` : '';
  const files = {
    mimetype: 'application/epub+zip',
    'META-INF/container.xml': `<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/package.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`,
    'OEBPS/package.opf': `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid" xml:lang="${lang}"${htmlDir}>
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="uid">${id}</dc:identifier>
    <dc:title>${esc(title)}</dc:title>
    <dc:creator>${esc(author)}</dc:creator>
    <dc:language>${lang}</dc:language>
    <meta property="dcterms:modified">2026-12-07T00:00:00Z</meta>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
${chapters.map((c) => `    <item id="${c.id}" href="${c.id}.xhtml" media-type="application/xhtml+xml"/>`).join('\n')}
  </manifest>
  <spine${progression ? ` page-progression-direction="${progression}"` : ''}>
${chapters.map((c) => `    <itemref idref="${c.id}"/>`).join('\n')}
  </spine>
</package>`,
    'OEBPS/nav.xhtml': `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${lang}" lang="${lang}"${htmlDir}>
<head><title>${esc(title)}</title></head>
<body>
  <nav epub:type="toc"><ol>
${chapters.map((c) => `    <li><a href="${c.id}.xhtml#${c.id}-h">${esc(c.title)}</a></li>`).join('\n')}
  </ol></nav>
  <nav epub:type="page-list"><ol>
${chapters.map((c) => `    <li><a href="${c.id}.xhtml#${c.id}-p">${c.page}</a></li>`).join('\n')}
  </ol></nav>
</body>
</html>`,
  };
  for (const c of chapters) {
    files[`OEBPS/${c.id}.xhtml`] = `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${lang}" lang="${lang}"${htmlDir}>
<head><title>${esc(c.title)}</title></head>
<body>
  <span id="${c.id}-p" role="doc-pagebreak" epub:type="pagebreak" aria-label="${c.page}"/>
  <h1 id="${c.id}-h">${esc(c.title)}</h1>
${c.blocks.map((b, i) => `  ${b.replace(/^<(\w+)/, `<$1 id="${c.id}-${i + 1}"`)}`).join('\n')}
</body>
</html>`;
  }
  return files;
}

write(
  'sample-urdu.epub',
  epub({
    id: 'urn:uuid:ableread-sample-urdu',
    title: 'اردو نمونہ کتاب',
    author: 'AbleRead',
    lang: 'ur',
    chapters: [
      {
        id: 'ch1',
        title: 'باب ۱: کتب خانہ',
        page: '1',
        blocks: [
          '<p>سگمیہ پستکالیہ نابینا افراد کے لیے ایک آن لائن کتب خانہ ہے۔</p>',
          '<p>اس میں ڈیزی، ای پب اور بریل کتابیں ملتی ہیں۔ صفحہ 12 پر باب 3 شروع ہوتا ہے۔</p>',
          '<p>AbleRead میں کتاب کھولیں اور اسے سنیں یا پڑھیں۔</p>',
          '<p lang="en">This paragraph is in English, inside an Urdu book. It should line up on the left.</p>',
          '<ul><li>پہلا نکتہ: کتاب کھولیں۔</li><li>دوسرا نکتہ: آواز سے سنیں۔</li><li>تیسرا نکتہ: (1) سرخی، (2) صفحہ۔</li></ul>',
        ],
      },
      {
        id: 'ch2',
        title: 'باب ۲: پڑھنے کے طریقے',
        page: '2',
        blocks: [
          '<p>آپ صرف متن، صرف آواز، یا دونوں ایک ساتھ پڑھ سکتے ہیں۔</p>',
          '<p>پڑھتے وقت جو جملہ بولا جا رہا ہو وہ نمایاں ہوتا ہے۔</p>',
        ],
      },
    ],
  }),
);

write(
  'sample-hebrew.epub',
  epub({
    id: 'urn:uuid:ableread-sample-hebrew',
    title: 'ספר לדוגמה',
    author: 'AbleRead',
    lang: 'he',
    dir: 'rtl',
    progression: 'rtl',
    chapters: [
      {
        id: 'ch1',
        title: 'פרק ראשון',
        page: '1',
        blocks: [
          '<p>ברוכים הבאים לקורא. זהו ספר לדוגמה בעברית.</p>',
          '<p>בעמוד 12 מתחיל פרק 3, ובו 4 סעיפים.</p>',
          '<p dir="ltr" lang="en">An English line, marked left to right by the book itself.</p>',
        ],
      },
    ],
  }),
);

// DAISY 3, text only: OPF, NCX, DTBook and a SMIL that points at the text without audio.
const arabic = [
  { id: 'h1', tag: 'h1', text: 'الفصل الأول' },
  { id: 'p1', tag: 'p', text: 'مرحباً بكم في القارئ. هذا كتاب تجريبي باللغة العربية.' },
  { id: 'p2', tag: 'p', text: 'يحتوي هذا الفصل على 3 فقرات وصفحة واحدة رقمها 7.' },
  { id: 'p3', tag: 'p', text: 'Sugamya Pustakalaya: هذه الفقرة تبدأ بكلمات إنجليزية.' },
  { id: 'h2', tag: 'h1', text: 'الفصل الثاني' },
  { id: 'p4', tag: 'p', text: 'يمكنكم القراءة بالنص فقط أو بالصوت أو بهما معاً.' },
];
write('sample-arabic.zip', {
  'arabic/book.opf': `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://openebook.org/namespaces/oeb-package/1.0/" unique-identifier="uid">
  <metadata>
    <dc-metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
      <dc:Title>كتاب تجريبي</dc:Title>
      <dc:Creator>AbleRead</dc:Creator>
      <dc:Language>en-IN</dc:Language>
      <dc:Identifier id="uid">ABLEREAD-SAMPLE-AR</dc:Identifier>
      <dc:Format>ANSI/NISO Z39.86-2005</dc:Format>
    </dc-metadata>
    <x-metadata>
      <meta name="dtb:multimediaType" content="textNCX"/>
      <meta name="dtb:totalTime" content="0:00:00.000"/>
    </x-metadata>
  </metadata>
  <manifest>
    <item id="opf" href="book.opf" media-type="text/xml"/>
    <item id="ncx" href="navigation.ncx" media-type="application/x-dtbncx+xml"/>
    <item id="xml" href="dtbook.xml" media-type="application/x-dtbook+xml"/>
    <item id="smil1" href="01.smil" media-type="application/smil"/>
  </manifest>
  <spine><itemref idref="smil1"/></spine>
</package>`,
  'arabic/navigation.ncx': `<?xml version="1.0" encoding="utf-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head><meta name="dtb:uid" content="ABLEREAD-SAMPLE-AR"/></head>
  <docTitle><text>كتاب تجريبي</text></docTitle>
  <navMap>
    <navPoint id="n1" playOrder="1"><navLabel><text>الفصل الأول</text></navLabel><content src="01.smil#t-h1"/></navPoint>
    <navPoint id="n2" playOrder="2"><navLabel><text>الفصل الثاني</text></navLabel><content src="01.smil#t-h2"/></navPoint>
  </navMap>
</ncx>`,
  'arabic/dtbook.xml': `<?xml version="1.0" encoding="utf-8"?>
<dtbook xmlns="http://www.daisy.org/z3986/2005/dtbook/" version="2005-3" xml:lang="en-IN">
<head><meta name="dtb:uid" content="ABLEREAD-SAMPLE-AR"/></head>
<book><bodymatter>
  <level1>
    <pagenum id="pg7" page="normal">7</pagenum>
${arabic
  .slice(0, 4)
  .map((b) => `    <${b.tag} id="${b.id}">${esc(b.text)}</${b.tag}>`)
  .join('\n')}
  </level1>
  <level1>
${arabic
  .slice(4)
  .map((b) => `    <${b.tag} id="${b.id}">${esc(b.text)}</${b.tag}>`)
  .join('\n')}
  </level1>
</bodymatter></book></dtbook>`,
  'arabic/01.smil': `<?xml version="1.0" encoding="utf-8"?>
<smil xmlns="http://www.w3.org/2001/SMIL20/"><body><seq id="s1">
${arabic.map((b) => `  <par id="t-${b.id}"><text src="dtbook.xml#${b.id}"/></par>`).join('\n')}
</seq></body></smil>`,
});
