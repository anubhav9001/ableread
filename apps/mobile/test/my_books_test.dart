import 'package:flutter_test/flutter_test.dart';
import 'package:ableread/book_cover.dart';
import 'package:ableread/book_store.dart';
import 'package:ableread/my_books.dart';

StoredBook book(String id, String title, {List<String> authors = const [], String format = 'epub', String source = 'device', int day = 1, int read = 1, bool finished = false, List<String>? tags}) =>
    StoredBook(id: id, title: title, authors: authors, addedAt: DateTime(2026, 12, day), lastOpened: DateTime(2026, 12, read), format: format, source: source, finished: finished, tags: tags);

/// From Windows (coverColour in book-cover.ts), for the three titles below.
const coverTestColours = [4, 4, 2];

void main() {
  final books = [
    book('1', 'Learning Modern Linux', authors: ['Michael Hausenblas'], day: 3, read: 10, tags: ['Computers']),
    book('2', 'Turning Point', authors: ['A. P. J. Abdul Kalam'], format: 'daisy202', source: 'sugamya', day: 2, read: 20, finished: true),
    book('3', 'Pride and Prejudice', authors: ['Jane Austen'], source: 'gutenberg', day: 1, read: 5),
    book('4', 'Sample', day: 4, read: 1),
  ];
  List<String> ids(Shelf s) => [for (final b in s.apply(books)) b.id];

  test('sorts by last read, title, author (no author last) and date added', () {
    final s = Shelf();
    expect(ids(s), ['2', '1', '3', '4']);
    expect(ids(s..sort = 'title'), ['1', '3', '4', '2']);
    expect(ids(s..sort = 'author'), ['2', '3', '1', '4']);
    expect(ids(s..sort = 'added'), ['4', '1', '2', '3']);
  });

  test('searches title and author, every word', () {
    expect(ids(Shelf()..search = 'kalam'), ['2']);
    expect(ids(Shelf()..search = 'jane pride'), ['3']);
    expect(ids(Shelf()..search = 'linux kalam'), isEmpty);
  });

  test('filters by format, source, finished and tag', () {
    expect(ids(Shelf()..format = 'daisy202'), ['2']);
    expect(ids(Shelf()..source = 'gutenberg'), ['3']);
    expect(ids(Shelf()..status = 'finished'), ['2']);
    expect(ids(Shelf()..status = 'unfinished'), ['1', '3', '4']);
    expect(ids(Shelf()..tag = 'Computers'), ['1']);
    expect((Shelf()..tag = 'x'..source = 'device').filters, 2);
  });

  test('Continue reading is the last book read, unless it is finished or something is being looked for', () {
    // The last one read, 2, is finished.
    expect(bookToContinue(Shelf(), books), isNull);
    final unfinished = books.where((b) => b.id != '2').toList();
    expect(bookToContinue(Shelf(), unfinished)?.id, '1');
    expect(bookToContinue(Shelf()..search = 'jane', unfinished), isNull);
    expect(bookToContinue(Shelf()..status = 'unfinished', unfinished), isNull);
    expect(bookToContinue(Shelf(), []), isNull);
  });

  test('made covers: the same colour as on Windows, and the first letter as readers know it', () {
    expect([for (final title in ['Sample Book for the Reader', 'Godaan', 'गोदान']) coverColour(title)],
        [for (final i in coverTestColours) coverColours[i]]);
    expect([firstLetter('the Blue Umbrella'), firstLetter('"1984"'), firstLetter('गोदान'), firstLetter('…')], ['T', '1', 'गो', '']);
  });

  test('says how many are shown', () {
    expect(shownText(2, 4), '2 of 4 books shown.');
    expect(shownText(4, 4), '4 books.');
    expect(shownText(0, 4), 'No books match.');
  });

  test('keeps the new details, and reads lists saved before them', () {
    final b = book('5', 'T', tags: ['Hindi'], finished: true)
      ..cover = 'OEBPS/cover.jpg'
      ..accessibility = [(name: 'schema:accessMode', value: 'textual')];
    final again = StoredBook.fromJson(b.toJson());
    expect([again.tags, again.finished, again.cover, again.source, again.accessibility.first.value, again.lastOpened],
        [['Hindi'], true, 'OEBPS/cover.jpg', 'device', 'textual', DateTime(2026, 12, 1)]);
    final old = StoredBook.fromJson({'id': '6', 'title': 'Old', 'addedAt': '2026-12-01T00:00:00.000'});
    expect([old.source, old.tags, old.finished, old.lastOpened], ['device', <String>[], false, DateTime(2026, 12, 1)]);
  });

  test('how far a book has been read is kept, and said in words', () {
    final b = book('6', 'T')..percent = 38;
    final again = StoredBook.fromJson(b.toJson());
    expect([again.percent, bookStateText(again)], [38, '38% read']);
    expect(bookStateText(book('7', 'T')..percent = 0), 'New');
    expect(bookStateText(book('8', 'T', finished: true)..percent = 90), 'Finished');
    // A book from before this was kept: nothing is claimed.
    expect(bookStateText(book('9', 'T')), '');
  });
}
