import { describe, expect, it } from 'vitest';
import { DOMParser } from '@xmldom/xmldom';
import { parsePackage } from '../src/opf.js';
import {
  MemoryContainer,
  NarrationTimeline,
  ZipContainer,
  currentHeading,
  defaultReadingMode,
  findPage,
  nextHeading,
  openPublication,
  parseClock,
  previousHeading,
  readingModes,
  voiceChoice,
  bookKind,
  type Publication,
  type ReadingMode,
  wrappedBookPath,
} from '../src/index.js';
import { xmldomPlatform } from '../src/platform/xmldom.js';
import { daisy202AudioOnly, daisy202FullText, daisy3, ebraille, epub3, zip } from './fixtures.js';

const open = (files: Record<string, string | Uint8Array>) =>
  openPublication(ZipContainer.fromBytes(zip(files)), xmldomPlatform);

const available = (pub: Publication) =>
  Object.fromEntries(readingModes(pub).map((m) => [m.mode, m.available ? m.audioSource : 'unavailable'])) as Record<
    ReadingMode,
    string
  >;

describe('parseClock', () => {
  it.each([
    ['npt=12.345s', 12.345],
    ['0:01:02.5', 62.5],
    ['01:02.5', 62.5],
    ['500ms', 0.5],
    ['2min', 120],
    ['1.5h', 5400],
    ['12', 12],
    ['3.5s', 3.5],
  ])('%s → %d seconds', (input, seconds) => {
    expect(parseClock(input)).toBeCloseTo(seconds);
  });

  it('rejects garbage', () => {
    expect(parseClock('soon')).toBeUndefined();
    expect(parseClock(undefined)).toBeUndefined();
  });
});

describe('EPUB 3 with media overlays', () => {
  it('reads metadata, TOC, pages and synced narration', async () => {
    const pub = await open(epub3());
    expect(pub.format).toBe('epub');
    expect(pub.metadata).toMatchObject({
      title: 'Sample EPUB',
      authors: ['A. Writer'],
      narrators: ['R. Voice'],
      language: 'hi',
      identifier: 'urn:isbn:9780000000001',
      duration: 5,
    });
    // Book information lists everything the package declares, by its own names.
    expect(pub.metadata.entries).toEqual(expect.arrayContaining([
      { name: 'dc:title', value: 'Sample EPUB' },
      { name: 'dc:creator', value: 'A. Writer' },
      { name: 'dc:language', value: 'hi' },
    ]));
    expect(pub.readingOrder.map((r) => r.path)).toEqual(['OEBPS/text/ch1.xhtml']);
    expect(pub.narration).toHaveLength(3);
    expect(pub.narration[1]).toMatchObject({
      text: { path: 'OEBPS/text/ch1.xhtml', fragment: 's2' },
      audio: { path: 'OEBPS/audio/ch1.mp3', begin: 2, end: 3.5 },
    });

    expect(pub.toc[0]).toMatchObject({ label: 'Chapter 1', level: 1, clipIndex: 0 });
    expect(pub.toc[0]!.children[0]).toMatchObject({ label: 'Section 1.1', level: 2, clipIndex: 1 });
    expect(findPage(pub, ' 1 ')?.clipIndex).toBe(2);

    expect(available(pub)).toEqual({ text: 'tts', audio: 'unavailable', textAudio: 'recorded' });
    expect(defaultReadingMode(pub)).toBe('textAudio');

    const timeline = new NarrationTimeline(pub.narration);
    expect(timeline.duration).toBeCloseTo(5);
    expect(timeline.complete).toBe(true);
    expect(timeline.indexAt(2.7)).toBe(1);
    expect(timeline.startOf(2)).toBeCloseTo(3.5);
  });

  it('falls back to device voice when there is no recorded narration', async () => {
    const pub = await open(epub3({ withOverlay: false }));
    expect(pub.narration).toHaveLength(0);
    expect(available(pub)).toEqual({ text: 'tts', audio: 'unavailable', textAudio: 'unavailable' });
    expect(defaultReadingMode(pub)).toBe('text');
  });
});

describe('DAISY 3', () => {
  it('reads OPF, NCX and SMIL, merging back-to-back audio clips', async () => {
    const pub = await open(daisy3());
    expect(pub.format).toBe('daisy3');
    expect(pub.metadata).toMatchObject({
      title: 'Sample DAISY 3',
      authors: ['B. Author'],
      narrators: ['C. Reader'],
      multimediaType: 'audioFullText',
      duration: 6,
    });
    expect(pub.metadata.entries).toEqual(expect.arrayContaining([
      { name: 'dc:title', value: 'Sample DAISY 3' },
      { name: 'dtb:multimediaType', value: 'audioFullText' },
    ]));
    expect(pub.readingOrder).toEqual([{ path: 'book/dtbook.xml', mediaType: 'application/x-dtbook+xml', size: expect.any(Number) }]);
    expect(pub.narration.map((c) => [c.audio?.begin, c.audio?.end])).toEqual([
      [0, 2.5],
      [2.5, 6],
    ]);

    // The NCX targets a <seq> id and a <par> id inside the SMIL file.
    expect(pub.toc[0]).toMatchObject({ label: 'Part One', clipIndex: 0 });
    expect(pub.toc[0]!.children[0]).toMatchObject({ label: 'Chapter A', clipIndex: 1 });
    expect(pub.pageList[0]).toMatchObject({ label: '1', kind: 'normal', clipIndex: 1 });

    expect(available(pub)).toEqual({ text: 'tts', audio: 'unavailable', textAudio: 'recorded' });
    expect(defaultReadingMode(pub)).toBe('textAudio');
  });
});

describe('DAISY 2.02', () => {
  it('opens an audio-only book with an upper-case NCC and windows-1252 text', async () => {
    const pub = await open(daisy202AudioOnly());
    expect(pub.format).toBe('daisy202');
    expect(pub.metadata).toMatchObject({
      title: 'Sample DAISY 2.02 Café',
      authors: ['D. Poet'],
      narrators: ['E. Speaker'],
      duration: 7,
    });
    expect(pub.metadata.entries).toEqual(expect.arrayContaining([
      { name: 'dc:title', value: 'Sample DAISY 2.02 Café' },
      { name: 'ncc:narrator', value: 'E. Speaker' },
    ]));
    expect(pub.readingOrder).toEqual([]);
    expect(pub.narration).toHaveLength(3);
    expect(pub.toc).toHaveLength(1);
    expect(pub.toc[0]).toMatchObject({ label: 'Introduction', level: 1, clipIndex: 0 });
    expect(pub.toc[0]!.children[0]).toMatchObject({ label: 'Chapter 1', level: 2, clipIndex: 1 });
    expect(pub.pageList[0]).toMatchObject({ label: '1', kind: 'normal', clipIndex: 2 });

    expect(available(pub)).toEqual({ text: 'unavailable', audio: 'recorded', textAudio: 'unavailable' });
    expect(defaultReadingMode(pub)).toBe('audio');
    expect(new NarrationTimeline(pub.narration).duration).toBeCloseTo(7);
  });

  it('opens a full-text, full-audio book', async () => {
    const pub = await open(daisy202FullText());
    expect(pub.readingOrder.map((r) => r.path)).toEqual(['content.html']);
    expect(pub.toc[0]?.clipIndex).toBe(0);
    expect(available(pub)).toEqual({ text: 'tts', audio: 'unavailable', textAudio: 'recorded' });
    expect(defaultReadingMode(pub)).toBe('textAudio');
  });
});

describe('the device voice instead of the narration', () => {
  const choice = async (files: Record<string, string | Uint8Array>) => voiceChoice(readingModes(await open(files)));

  it('is a choice only in a book with text and narration', async () => {
    expect(await choice(daisy202FullText())).toBe('textAudio');
    expect(await choice(epub3())).toBe('textAudio');
    expect(await choice(epub3({ withOverlay: false }))).toBeUndefined();
    expect(await choice(daisy202AudioOnly())).toBeUndefined();
    expect(await choice(ebraille())).toBeUndefined();
  });

  it('is a choice where the narration is not linked to the text, which the narration then hides', async () => {
    const pub = await open(epub3());
    pub.narration = pub.narration.map((c) => ({ ...c, text: undefined }));
    expect(voiceChoice(readingModes(pub))).toBe('audio');
    expect(defaultReadingMode(pub)).toBe('text');
  });

  it('is not one for braille cells: a narrated eBraille book keeps its narration', async () => {
    const pub = await open(epub3());
    pub.format = 'ebraille';
    expect(voiceChoice(readingModes(pub))).toBeUndefined();
    expect(defaultReadingMode(pub)).toBe('textAudio');
    expect(voiceChoice(readingModes(pub, { brailleAsPrint: true }))).toBe('textAudio');
  });
});

describe('what a book has', () => {
  it('is text, audio or both', async () => {
    const kind = async (files: Record<string, string | Uint8Array>) => bookKind(await open(files));
    expect(await kind(daisy202FullText())).toBe('textAudio');
    expect(await kind(epub3())).toBe('textAudio');
    expect(await kind(epub3({ withOverlay: false }))).toBe('text');
    expect(await kind(daisy202AudioOnly())).toBe('audio');
    expect(await kind(ebraille())).toBe('text');
  });

  it('is only partly narrated, or partly text, when the book says so or few of its documents are narrated', async () => {
    const pub = await open(epub3());
    const first = pub.readingOrder[0]!;
    pub.readingOrder = [...pub.readingOrder, ...['a', 'b', 'c', 'd', 'e'].map((name) => ({ ...first, path: `${name}.xhtml` }))];
    expect(bookKind(pub)).toBe('partAudio');
    pub.metadata.multimediaType = 'audioFullText';
    expect(bookKind(pub)).toBe('textAudio');
    pub.metadata.multimediaType = 'textPartAudio';
    expect(bookKind(pub)).toBe('partAudio');
    pub.metadata.multimediaType = 'audioPartText';
    expect(bookKind(pub)).toBe('partText');
  });
});

describe('navigation', () => {
  it('moves by heading, optionally limited to a level', async () => {
    const pub = await open(daisy202AudioOnly());
    expect(nextHeading(pub, 0)?.label).toBe('Chapter 1');
    expect(nextHeading(pub, 0, 1)).toBeUndefined();
    expect(previousHeading(pub, 2)?.label).toBe('Chapter 1');
    expect(currentHeading(pub, 2)?.label).toBe('Chapter 1');
  });

  it('works from an unzipped folder too', async () => {
    const pub = await openPublication(new MemoryContainer(daisy3()), xmldomPlatform);
    expect(pub.narration).toHaveLength(2);
  });
});

describe('a book inside a zip of its own', () => {
  it('opens the one EPUB inside (as Sugamya Pustakalaya sends them)', async () => {
    const pub = await open({ 'The Book.epub': zip(epub3()) });
    expect(pub.format).toBe('epub');
    expect(pub.readingOrder.length).toBeGreaterThan(0);
  });

  it('ignores Mac zip leftovers', async () => {
    const pub = await open({ 'b/The Book.epub': zip(epub3()), '__MACOSX/b/._The Book.epub': 'x', '.DS_Store': 'x' });
    expect(pub.format).toBe('epub');
  });

  it('leaves real books and unclear zips alone', () => {
    expect(wrappedBookPath(ZipContainer.fromBytes(zip(epub3())))).toBeUndefined();
    expect(wrappedBookPath(ZipContainer.fromBytes(zip({ 'a.epub': 'x', 'b.epub': 'y' })))).toBeUndefined();
    expect(wrappedBookPath(ZipContainer.fromBytes(zip({ 'notes.txt': 'x' })))).toBeUndefined();
  });

  it('still says when there is no book', async () => {
    await expect(open({ 'notes.txt': 'x' })).rejects.toThrow('Not a supported book');
  });
});

describe('eBraille', () => {
  it('opens a packaged .ebrl as eBraille, with its contents, pages and braille metadata', async () => {
    const pub = await open(ebraille());
    expect(pub.format).toBe('ebraille');
    expect(pub.metadata.title).toBe('Sample eBraille');
    expect(pub.readingOrder.map((r) => r.path)).toEqual(['ebraille/chapter1.html', 'ebraille/chapter2.html']);
    expect(pub.toc.map((t) => t.label)).toEqual(['⠠⠉⠓⠁⠏⠞⠑⠗ ⠼⠁', '⠠⠉⠓⠁⠏⠞⠑⠗ ⠼⠃']);
    expect(pub.pageList.map((p) => p.label)).toEqual(['1', '2']);
    expect(pub.metadata.entries).toEqual(expect.arrayContaining([{ name: 'a11y:brailleSystem', value: 'UEB' }]));
  });

  it('opens an unpackaged file set (package.opf and index.html at the root, no container)', async () => {
    const pub = await open(ebraille({ packaged: false }));
    expect(pub.format).toBe('ebraille');
    expect(pub.readingOrder).toHaveLength(2);
  });

  it('opens a .ebrl inside a .zip', async () => {
    const pub = await open({ 'Sample.ebrl': zip(ebraille()) });
    expect(pub.format).toBe('ebraille');
  });

  it('offers Text only: the device voice cannot read braille cells', async () => {
    const pub = await open(ebraille());
    expect(defaultReadingMode(pub)).toBe('text');
    const modes = readingModes(pub);
    expect(modes.find((m) => m.mode === 'text')).toMatchObject({ available: true, audioSource: 'none' });
    expect(modes.find((m) => m.mode === 'audio')).toMatchObject({ available: false });
    expect(modes.find((m) => m.mode === 'textAudio')).toMatchObject({ available: false });
  });

  it('shown as print text (translated by liblouis), it is read like any other book', async () => {
    const pub = await open(ebraille());
    const modes = readingModes(pub, { brailleAsPrint: true });
    expect(modes.find((m) => m.mode === 'text')).toMatchObject({ available: true, audioSource: 'tts' });
  });

  it('an ordinary EPUB 3 is still EPUB', async () => {
    expect((await open(epub3())).format).toBe('epub');
  });
});

describe('cover picture', () => {
  const opf = (manifest: string, meta = '') =>
    new DOMParser().parseFromString(
      `<package xmlns="http://www.idpf.org/2007/opf"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>T</dc:title>${meta}</metadata><manifest>${manifest}</manifest><spine/></package>`,
      'application/xml',
    );
  it('finds the EPUB 3 cover-image', () => {
    const pkg = parsePackage(opf('<item id="a" href="images/c.jpg" media-type="image/jpeg" properties="cover-image"/>'), 'OEBPS/content.opf');
    expect(pkg.metadata.cover).toBe('OEBPS/images/c.jpg');
  });
  it('finds the EPUB 2 cover meta, only when it names a picture', () => {
    const item = '<item id="c" href="c.png" media-type="image/png"/><item id="p" href="p.xhtml" media-type="application/xhtml+xml"/>';
    expect(parsePackage(opf(item, '<meta name="cover" content="c"/>'), 'content.opf').metadata.cover).toBe('c.png');
    expect(parsePackage(opf(item, '<meta name="cover" content="p"/>'), 'content.opf').metadata.cover).toBeUndefined();
    expect(parsePackage(opf(item), 'content.opf').metadata.cover).toBeUndefined();
  });
});
