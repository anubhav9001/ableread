// Builds sample books for trying features by hand.
//
// Right-to-left text (Arabic, Urdu and Hebrew):
//   samples/sample-urdu.epub     EPUB 3 in Urdu, lang="ur" but no dir anywhere (Reader works the
//                                direction out), with an English paragraph, a paragraph that starts
//                                with an English word, numbers, a list and page numbers
//   samples/sample-arabic.zip    DAISY 3 text-only in Arabic, labelled en-IN as many Sugamya books
//                                are (so the direction has to come from the text itself)
//   samples/sample-hebrew.epub   EPUB 3 in Hebrew with dir="rtl" and page-progression-direction="rtl"
//
// What is read aloud (Settings, What is read aloud) and Step out (Ctrl+Shift+E):
//   samples/sample-structures.epub  EPUB 3 in English with page numbers inside paragraphs, a note
//                                   reference and its footnote, a sidebar, a picture with a
//                                   description and caption, a table and a list
// A voice for each language (the voice follows each passage's language):
//   samples/sample-languages.epub   EPUB 3 marked en-IN, as many Sugamya books are: English, a Hindi
//                                   paragraph with no language given, one marked lang="hi", a
//                                   Tamil paragraph, a Hindi word inside an English sentence, and
//                                   an English sentence marked as a quotation in English
// Answers (books with exercises):
//   samples/sample-exercises.epub   EPUB 3 with a form of questions: text boxes (labelled, and
//                                   unlabelled after the question), a box for a longer answer, tick
//                                   boxes, a choice of three, a list, and a Submit button and a
//                                   hidden field, which AbleRead takes out
// Run: npm run samples:test

import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { strToU8, zipSync } from 'fflate';

const outDir = path.resolve('samples');
mkdirSync(outDir, { recursive: true });

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function write(name, files) {
  // The EPUB mimetype first and stored, as the format asks.
  const entries = Object.entries(files).map(([k, v]) => [k, [typeof v === 'string' ? strToU8(v) : v, k === 'mimetype' ? { level: 0 } : {}]]);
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
${
  // Only chapters given a page number: one without said "undefined" as its page.
  chapters.some((c) => c.page !== undefined)
    ? `  <nav epub:type="page-list"><ol>
${chapters
  .filter((c) => c.page !== undefined)
  .map((c) => `    <li><a href="${c.id}.xhtml#${c.id}-p">${c.page}</a></li>`)
  .join('\n')}
  </ol></nav>
`
    : ''
}</body>
</html>`,
  };
  for (const c of chapters) {
    files[`OEBPS/${c.id}.xhtml`] = `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${lang}" lang="${lang}"${htmlDir}>
<head><title>${esc(c.title)}</title></head>
<body>
${c.page !== undefined ? `  <span id="${c.id}-p" role="doc-pagebreak" epub:type="pagebreak" aria-label="${c.page}"/>\n` : ''}  <h1 id="${c.id}-h">${esc(c.title)}</h1>
${c.blocks.map((b, i) => `  ${/^<\w+[^>]* id=/.test(b) ? b : b.replace(/^<(\w+)/, `<$1 id="${c.id}-${i + 1}"`)}`).join('\n')}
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

// A 1 x 1 grey PNG, standing in for a picture.
const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
const structures = epub({
  id: 'urn:uuid:ableread-sample-structures',
  title: 'Structures sample',
  author: 'AbleRead',
  lang: 'en',
  chapters: [
    {
      id: 'ch1',
      title: 'Chapter 1. Things to skip',
      page: '1',
      blocks: [
        '<p>This paragraph runs over a page break, here <span id="pg2" role="doc-pagebreak" epub:type="pagebreak" aria-label="2">2</span> and goes on after it.</p>',
        '<p>Libraries lend books in many formats.<a id="ref1" href="#fn1" role="doc-noteref" epub:type="noteref">1</a> The note reference is the number before this sentence.</p>',
        '<figure><img src="map.png" alt="A map of India with Delhi marked"/><figcaption>Figure 1. India.</figcaption></figure>',
        '<table><caption>Formats</caption><tr><th>Format</th><th>Books</th></tr><tr><td>DAISY</td><td>19,000</td></tr><tr><td>EPUB</td><td>8,000</td></tr></table>',
        '<p>This paragraph comes after the table.</p>',
        '<ul><li>First item of the list.</li><li>Second item.</li><li>Third item.</li></ul>',
        '<p>This paragraph comes after the list.</p>',
        '<aside epub:type="sidebar"><p>A sidebar: a box of extra information beside the main text.</p></aside>',
        '<p>This paragraph comes after the sidebar.</p>',
        '<aside id="fn1" role="doc-footnote" epub:type="footnote"><p>1. The footnote: libraries in India lend DAISY and EPUB books.</p></aside>',
        '<p>The last paragraph of the chapter.</p>',
      ],
    },
  ],
});
structures['OEBPS/map.png'] = png;
structures['OEBPS/package.opf'] = structures['OEBPS/package.opf'].replace(
  '<item id="nav"',
  '<item id="map" href="map.png" media-type="image/png"/>\n    <item id="nav"',
);
write('sample-structures.epub', structures);

write(
  'sample-languages.epub',
  epub({
    id: 'urn:uuid:ableread-sample-languages',
    title: 'Languages sample',
    author: 'AbleRead',
    lang: 'en-IN',
    chapters: [
      {
        id: 'ch1',
        title: 'Chapter 1. Many languages',
        blocks: [
          '<p>This paragraph is in English, read by the Indian English voice.</p>',
          '<p>यह अनुच्छेद हिंदी में है, पर किताब इसकी भाषा नहीं बताती। इसे हिंदी की आवाज़ पढ़ेगी।</p>',
          '<p lang="hi" xml:lang="hi">यह अनुच्छेद हिंदी के रूप में चिह्नित है।</p>',
          '<p>இந்தப் பத்தி தமிழில் உள்ளது.</p>',
          '<p>The Hindi word पुस्तक means book; this sentence stays in English.</p>',
          '<blockquote><p><span lang="hi" xml:lang="hi">विद्या ददाति विनयम्, यानी विद्या विनय देती है।</span></p></blockquote>',
          '<p>The last paragraph is in English again.</p>',
        ],
      },
    ],
  }),
);

write(
  'sample-exercises.epub',
  epub({
    id: 'urn:uuid:ableread-sample-exercises',
    title: 'Exercises sample',
    author: 'AbleRead',
    lang: 'en',
    chapters: [
      {
        id: 'ch1',
        title: 'Chapter 1. Exercises',
        page: 1,
        blocks: [
          '<p>Answer the questions. Your answers are kept with the book.</p>',
          '<form action="https://example.com/send" method="post">',
          '<p><label for="q1">1. What is the capital of India?</label> <input type="text" id="q1" name="q1"/></p>',
          '<p>2. How many states does India have? <input type="number" name="q2"/></p>',
          '<p><label for="q3">3. In two or three sentences, say why libraries matter.</label></p>',
          '<p><textarea id="q3" name="q3" rows="3"></textarea></p>',
          '<p>4. Which of these are formats for accessible books? Tick all that apply.</p>',
          '<p><label><input type="checkbox" name="q4" value="daisy"/> DAISY</label> <label><input type="checkbox" name="q4" value="epub"/> EPUB</label> <label><input type="checkbox" name="q4" value="jpeg"/> JPEG</label></p>',
          '<p>5. Which river flows through Varanasi?</p>',
          '<p><input type="radio" name="q5" value="ganga"/> Ganga <input type="radio" name="q5" value="yamuna"/> Yamuna <input type="radio" name="q5" value="narmada"/> Narmada</p>',
          '<p><label for="q6">6. Choose the largest state by area:</label> <select id="q6" name="q6"><option value="">Choose one</option><option>Rajasthan</option><option>Kerala</option><option>Goa</option></select></p>',
          '<input type="hidden" name="secret" value="x"/>',
          '<p><button type="submit">Submit answers</button> <input type="submit" value="Send"/></p>',
          '</form>',
          '<p>The end of the exercises.</p>',
        ],
      },
    ],
  }),
);
