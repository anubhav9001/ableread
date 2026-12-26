import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:ableread/book_server.dart';
import 'package:ableread/book_store.dart';
import 'package:ableread/unpack_book.dart';
import 'package:ableread/user_guide.dart';
import 'package:archive/archive.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:path/path.dart' as p;

/// Writes a small zipped DAISY-like book to [dir] and returns its path.
String _writeZip(Directory dir, Map<String, String> files) {
  final archive = Archive();
  files.forEach((name, text) => archive.addFile(ArchiveFile.bytes(name, utf8.encode(text))));
  final zip = File(p.join(dir.path, 'book.zip'))..writeAsBytesSync(ZipEncoder().encode(archive));
  return zip.path;
}

void main() {
  late Directory temp;

  setUp(() => temp = Directory.systemTemp.createTempSync('reader_test'));
  tearDown(() => temp.deleteSync(recursive: true));

  test('imports a zipped book, lists its files and remembers it', () async {
    final store = await BookStore.open(Directory(p.join(temp.path, 'books')));
    final zip = _writeZip(temp, {'NCC.HTML': '<html></html>', 'audio/a b.mp3': 'x'});

    final book = await store.import(zip, 'My Book.zip');
    expect(book.title, 'My Book');
    final files = (await store.listFiles(book.id))..sort();
    expect(files, ['NCC.HTML', 'audio/a b.mp3']);
    // Only the text's sizes: how long each part of the book is, for how far through it the reader is.
    expect(await store.textSizes(book.id, files), {'NCC.HTML': 13});

    final reopened = await BookStore.open(store.root);
    expect(reopened.books.single.id, book.id);

    await reopened.remove(book.id);
    expect(reopened.books, isEmpty);
    expect(reopened.folder(book.id).existsSync(), isFalse);
  });

  test('unpacks a book sent inside a zip of its own (as Sugamya Pustakalaya does)', () async {
    final store = await BookStore.open(Directory(p.join(temp.path, 'books')));
    final inner = Archive()
      ..addFile(ArchiveFile.bytes('mimetype', utf8.encode('application/epub+zip')))
      ..addFile(ArchiveFile.bytes('META-INF/container.xml', utf8.encode('<container/>')))
      ..addFile(ArchiveFile.bytes('OEBPS/book.opf', utf8.encode('<package/>')));
    final outer = Archive()
      ..addFile(ArchiveFile.bytes('The Book.epub', ZipEncoder().encode(inner)))
      ..addFile(ArchiveFile.bytes('__MACOSX/._The Book.epub', utf8.encode('x')));
    final zip = File(p.join(temp.path, 'wrapped.zip'))..writeAsBytesSync(ZipEncoder().encode(outer));

    final book = await store.import(zip.path, 'Requested title.zip');
    expect((await store.listFiles(book.id))..sort(), ['META-INF/container.xml', 'OEBPS/book.opf', 'mimetype']);
    expect(Directory('${store.folder(book.id).path}.inner').existsSync(), isFalse);
    expect(book.wrappedName, 'The Book');
  });

  test('finds the one book inside a zip, and only then', () {
    expect(wrappedBookPath(['The Book.epub']), 'The Book.epub');
    expect(wrappedBookPath(['b/x.zip', '__MACOSX/b/._x.zip', '.DS_Store']), 'b/x.zip');
    expect(wrappedBookPath(['META-INF/container.xml', 'extra.epub']), isNull);
    expect(wrappedBookPath(['a.epub', 'b.epub']), isNull);
    expect(wrappedBookPath(['notes.txt']), isNull);
  });

  test('rejects a file that is not a zip', () async {
    final store = await BookStore.open(Directory(p.join(temp.path, 'books')));
    final notZip = File(p.join(temp.path, 'notes.txt'))..writeAsStringSync('hello');
    // In plain words, with nothing technical ("FormatException").
    await expectLater(
        store.import(notZip.path, 'notes.txt'),
        throwsA(isA<BookProblem>().having((e) => '$e', 'message', startsWith('The file may be damaged'))));
    final damaged = File(p.join(temp.path, 'damaged.epub'))..writeAsStringSync('not a book');
    await expectLater(store.import(damaged.path, 'damaged.epub'), throwsA(isA<BookProblem>()));
    final cutShort = File(_writeZip(temp, {'ncc.html': 'x' * 5000}));
    cutShort.writeAsBytesSync(cutShort.readAsBytesSync().sublist(0, 40));
    await expectLater(store.import(cutShort.path, 'cut.zip'), throwsA(isA<BookProblem>()));
    expect(store.books, isEmpty);
  });

  group('a crafted archive', () {
    late BookStore store;
    setUp(() async => store = await BookStore.open(Directory(p.join(temp.path, 'books'))));

    /// Nothing of the book is left: no folder, and nothing in the list.
    void expectNothingLeft() {
      expect(store.books, isEmpty);
      expect(store.root.listSync(), isEmpty);
    }

    String zip(Map<String, int> sizes) {
      final archive = Archive();
      sizes.forEach((name, size) => archive.addFile(ArchiveFile.bytes(name, Uint8List(size))));
      return (File(p.join(temp.path, 'crafted.zip'))..writeAsBytesSync(ZipEncoder().encode(archive))).path;
    }

    Future<void> refused(String path, [BookLimits limits = const BookLimits()]) async {
      await expectLater(store.import(path, 'crafted.zip', limits: limits),
          throwsA(isA<BookProblem>().having((e) => '$e', 'message', startsWith('This book is too large'))));
      expectNothingLeft();
    }

    /// Changes the unpacked size the archive gives: in its list of files, and in each file's own header.
    void claim(String path, int size, {bool list = true, bool own = true}) {
      final bytes = File(path).readAsBytesSync();
      final data = ByteData.sublistView(bytes);
      for (var i = 0; i + 30 < bytes.length; i++) {
        final sign = data.getUint32(i, Endian.little);
        if (list && sign == 0x02014b50) data.setUint32(i + 24, size, Endian.little);
        if (own && sign == 0x04034b50) data.setUint32(i + 22, size, Endian.little);
      }
      File(path).writeAsBytesSync(bytes);
    }

    test('is refused when past a limit, and leaves nothing behind', () async {
      await refused(zip({'ncc.html': 1, 'a.mp3': 1, 'b.mp3': 1}), const BookLimits(entries: 2));
      await refused(zip({'ncc.html': 1, 'a.mp3': 101}), const BookLimits(fileBytes: 100));
      await refused(zip({'ncc.html': 101}), const BookLimits(textBytes: 100));
      await refused(zip({'a.mp3': 90, 'b.mp3': 90}), const BookLimits(totalBytes: 100));
      await refused(zip({'a.mp3': 10}), const BookLimits(archiveBytes: 20));
      await refused(zip({'a.mp3': 90000}), const BookLimits(ratioFromBytes: 1000));
      await refused(zip({'a.mp3': 10, 'b.mp3': 10}), const BookLimits(time: Duration.zero));
      // The same limits for a book inside the zip.
      final inner = File(zip({'ncc.html': 1, 'a.mp3': 90000})).readAsBytesSync();
      final outer = Archive()..addFile(ArchiveFile.bytes('book.zip', inner));
      final wrapped = File(p.join(temp.path, 'outer.zip'))..writeAsBytesSync(ZipEncoder().encode(outer));
      await refused(wrapped.path, const BookLimits(fileBytes: 50000));
    });

    test('that lies about its sizes is not unpacked past them', () async {
      for (final (list, own) in [(true, true), (true, false), (false, true)]) {
        final path = zip({'ncc.html': 1, 'a.mp3': 20000000});
        claim(path, 1000, list: list, own: own);
        try {
          final book = await store.import(path, 'crafted.zip');
          final a = File(p.join(store.folder(book.id).path, 'a.mp3'));
          // Whichever size the library goes by, it was one that was checked.
          expect(a.existsSync() ? a.lengthSync() : 0, lessThanOrEqualTo(20000000));
          expect(list, isFalse, reason: 'the list of files gave 1000 bytes');
          await store.remove(book.id);
        } on BookProblem {
          expectNothingLeft();
        }
        File(p.join(store.root.path, 'books.json')).existsSync() ? File(p.join(store.root.path, 'books.json')).deleteSync() : null;
      }
    });

    test('cannot write outside its folder', () async {
      final archive = Archive();
      for (final name in ['../up.txt', '../../up.txt', 'a/../../up.txt', r'..\up.txt', '/abs.txt', r'C:\abs.txt', 'ncc.html']) {
        archive.addFile(ArchiveFile.bytes(name, utf8.encode('x')));
      }
      final path = File(p.join(temp.path, 'crafted.zip'))..writeAsBytesSync(ZipEncoder().encode(archive));
      Set<String> outside() => {
            for (final e in temp.listSync(recursive: true))
              if (e is File && !p.isWithin(store.root.path, e.path)) e.path
          };
      final before = outside();
      final book = await store.import(path.path, 'crafted.zip');
      expect(await store.listFiles(book.id), contains('ncc.html'));
      expect(outside(), before);
      expect(store.root.listSync().map((e) => p.basename(e.path)).toSet(), {book.id, 'books.json'});
    });

    test('with a link in it, or a kind of compression books do not use, is refused', () async {
      final link = Archive()..addFile(ArchiveFile.symlink('ncc.html', '../books.json'));
      final path = File(p.join(temp.path, 'link.zip'))..writeAsBytesSync(ZipEncoder().encode(link));
      await expectLater(store.import(path.path, 'link.zip'), throwsA(isA<BookProblem>()));
      final odd = zip({'ncc.html': 100});
      final bytes = File(odd).readAsBytesSync();
      final data = ByteData.sublistView(bytes);
      for (var i = 0; i + 30 < bytes.length; i++) {
        if (data.getUint32(i, Endian.little) == 0x02014b50) data.setUint16(i + 10, 14, Endian.little);
      }
      File(odd).writeAsBytesSync(bytes);
      await expectLater(store.import(odd, 'odd.zip'), throwsA(isA<BookProblem>()));
      expectNothingLeft();
    });

    test('interrupted by the app closing is cleaned up at the next start, and books are kept', () async {
      final book = await store.import(zip({'ncc.html': 1}), 'Kept.zip');
      Directory(p.join(store.root.path, '123.partial', 'x')).createSync(recursive: true);
      Directory(p.join(store.root.path, '123.inner')).createSync();
      final again = await BookStore.open(store.root);
      expect(again.root.listSync().map((e) => p.basename(e.path)).toSet(), {book.id, 'books.json'});
      expect(await again.listFiles(book.id), ['ncc.html']);
    });
  });

  test('the user guide opens as a book, replaces an older one, and is not listed in My books', () async {
    final store = await BookStore.open(Directory(p.join(temp.path, 'books')));
    final mine = await store.import(_writeZip(temp, {'ncc.html': 'x'}), 'Mine.zip');
    Uint8List guide(String page) => File(_writeZip(temp, {'META-INF/container.xml': 'x', page: 'x'})).readAsBytesSync();
    await prepareUserGuide(store, guide('old.xhtml'));
    final book = await prepareUserGuide(store, guide('new.xhtml'));
    expect((await store.listFiles(book.id)).toSet(), {'META-INF/container.xml', 'new.xhtml'});
    await store.save();
    final again = await BookStore.open(store.root);
    expect([for (final b in again.books) b.id], [mine.id]);
    expect(store.root.listSync().map((e) => p.basename(e.path)).toSet(), {mine.id, userGuideId, 'books.json'});
  });

  test('a book that is in My books already: asks, and does as told', () async {
    final store = await BookStore.open(Directory(p.join(temp.path, 'books')));
    String zip(String ncc) => _writeZip(temp, {'book/ncc.html': ncc, 'book/a.mp3': 'x'});
    final asked = <String>[];
    Future<StoredBook> add(String ncc, CopyChoice choice) => store.import(zip(ncc), 'Another name.zip', onCopy: (mine) async {
          asked.add(mine.id);
          return choice;
        });
    final mine = await add('one', CopyChoice.cancel);
    expect(asked, isEmpty, reason: 'nothing to ask about a new book');

    expect((await add('one', CopyChoice.open)).id, mine.id);
    await expectLater(add('one', CopyChoice.cancel), throwsA(isA<AddCancelled>()));
    expect(store.books.length, 1);
    expect(store.root.listSync().whereType<Directory>().length, 1, reason: 'the copy not wanted is deleted');

    expect((await add('one', CopyChoice.add)).id, isNot(mine.id));
    expect(store.books.length, 2);
    expect(asked, [mine.id, mine.id, mine.id]);
    // Same size, other words: another book.
    await add('two', CopyChoice.cancel);
    expect(store.books.length, 3);
    expect(asked.length, 3);
  });

  test('finds out what books opened before have', () async {
    final store = await BookStore.open(Directory(p.join(temp.path, 'books')));
    Future<StoredBook> add(String format, Map<String, String> files) async =>
        (await store.import(_writeZip(temp, files), 'b.zip'))..format = format;
    String ncc(String type) => '<html><head><meta name="ncc:multimediaType" content="$type"/></head></html>';
    final full = await add('daisy202', {'ncc.html': ncc('audioFullText'), 'content.html': 'x', 'a.mp3': 'x'});
    final audio = await add('daisy202', {'ncc.html': ncc('audioNcc'), 'a.mp3': 'x'});
    final part = await add('daisy202', {'ncc.html': ncc('audioPartText'), 'content.html': 'x', 'a.mp3': 'x'});
    final daisy3 = await add('daisy3', {'b.opf': '<item media-type="application/x-dtbook+xml" href="b.xml"/>', 'b.xml': 'x'});
    final daisy3Audio = await add('daisy3', {'b.opf': '<item media-type="application/x-dtbncx+xml" href="b.ncx"/>', 'b.ncx': 'x', 'a.mp3': 'x'});
    // Sound in an EPUB is only narration as a media overlay.
    final epub = await add('epub', {'META-INF/container.xml': 'x', 'b.opf': '<itemref idref="a"/>', 'a.xhtml': 'x', 'song.mp3': 'x'});
    final narrated = await add('epub', {'META-INF/container.xml': 'x', 'b.opf': '<item media-overlay="s"/><itemref idref="a"/>', 'a.xhtml': 'x'});
    final unopened = await store.import(_writeZip(temp, {'ncc.html': 'x'}), 'b.zip');
    expect(await store.findKinds(), isTrue);
    expect([for (final b in [full, audio, part, daisy3, daisy3Audio, epub, narrated, unopened]) b.kind],
        ['textAudio', 'audio', 'partText', 'text', 'audio', 'text', 'textAudio', null]);
    expect((await BookStore.open(store.root)).books.last.kind, 'textAudio');
    expect(await store.findKinds(), isFalse);
  });

  test('knows a library book downloaded before, by what was asked for', () async {
    final store = await BookStore.open(Directory(p.join(temp.path, 'books')));
    const audio = (title: 'Gitanjali', key: 'DAISY Audio Only');
    final book = await store.import(_writeZip(temp, {'ncc.html': 'x'}), 'g.zip', source: 'sugamya', asked: audio);
    book
      ..title = 'Gitanjali, song offerings'
      ..format = 'daisy202';
    await store.save();
    final again = await BookStore.open(store.root);
    expect(again.downloaded('sugamya', (title: ' gitanjali ', key: 'DAISY Audio Only'))?.id, book.id);
    expect(again.downloaded('sugamya', (title: 'Gitanjali', key: 'EPUB Text Only')), isNull);
    expect(again.downloaded('gutenberg', audio), isNull);

    // From before the app kept what was asked for.
    again.books.single
      ..asked = null
      ..source = 'gutenberg'
      ..title = 'Poems'
      ..authors = ['Emily Dickinson'];
    expect(again.downloaded('gutenberg', (title: 'Poems', key: 'u'), ['Dickinson, Emily'])?.id, book.id);
    expect(again.downloaded('gutenberg', (title: 'Poems', key: 'u'), ['Eliot, T. S.']), isNull);
  });

  test('server serves assets and book files only with its token', () async {
    final store = await BookStore.open(Directory(p.join(temp.path, 'books')));
    final book = await store.import(_writeZip(temp, {'text/ch 1.html': '<p>Hi</p>'}), 'b.zip');
    final server = BookServer(
      booksRoot: store.root.path,
      loadAsset: (asset) async => Uint8List.fromList(utf8.encode('asset:$asset')),
    );
    await server.start();
    final client = HttpClient();
    Future<(int, String)> get(String url) async {
      final res = await (await client.getUrl(Uri.parse(url))).close();
      return (res.statusCode, await res.transform(utf8.decoder).join());
    }

    try {
      expect(await get(server.readerUrl), (200, 'asset:assets/web/reader.html'));
      expect(await get('${server.bookUrl(book.id)}text/ch%201.html'), (200, '<p>Hi</p>'));
      expect((await get('${server.bookUrl(book.id)}missing.html')).$1, 404);

      final wrongToken = server.readerUrl.replaceFirst(server.token, 'nope');
      expect((await get(wrongToken)).$1, 403);
      final escape = '${server.bookUrl(book.id)}..%2F..%2Fbooks.json';
      expect((await get(escape)).$1, 404);
    } finally {
      client.close(force: true);
      await server.stop();
    }
  });
}
