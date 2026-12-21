import 'dart:io';

import 'package:ableread/sugamya.dart';
import 'package:flutter_test/flutter_test.dart';

// The same Sugamya responses the engine's TypeScript tests use.
String _fixture(String name) => File('../../packages/engine/test/fixtures/sugamya/$name').readAsStringSync();

void main() {
  test('builds request paths without the key', () {
    expect(const SugamyaSearch(' tagore ').path(1), 'authortitle/tagore/page/1/limit/20/format/xml');
    expect(const SugamyaIn('Art and Architecture').path(2), 'category/Art%20and%20Architecture/page/2/limit/20/format/xml');
    expect(const SugamyaFormat('DAISY Audio Only').path(1), 'bookFormat/DAISY%20Audio%20Only/page/1/limit/20/format/xml');
    expect(const SugamyaInFormat(format: 'EPUB Text Only', label: 'EPUB text', terms: 'tagore').sources.map((q) => q.path(1)),
        ['title/tagore/page/1/limit/20/format/xml', 'author/tagore/page/1/limit/20/format/xml']);
    expect(const SugamyaNames(grades: true).path(1), 'gradelist/page/1/limit/20/format/xml');
  });

  test('reads search results, marking NA as not available', () {
    final page = parseSugamyaBooks(_fixture('search.xml'));
    expect(page.total, 35);
    expect(page.items.map((b) => [b.id, b.title, b.author, b.size]), [
      ['474', 'Nauka Doobi', 'Ravindranath Tagore', 'Not available'],
      ['2861', 'The Postmaster', 'Rabindranath Tagore', 'Not available'],
    ]);
  });

  test('says which details are not available', () {
    const xml = '<nalp><books><list><result><author>N/A</author><id>9</id><language>NA</language>'
        '<title>Koyal Song</title><download-format>DAISY Audio Only</download-format><dtbook-size>0BS</dtbook-size>'
        '</result></list></books></nalp>';
    final book = parseSugamyaBooks(xml).items.single;
    expect([book.author, book.language, book.size, book.publisher], ['Not available', 'Not available', 'Not available', '']);
    expect(book.detail, 'Author not available. Language not available. DAISY Audio Only');
    expect(book.byLine, 'Author: Not available');
  });

  test("reads a book's details", () {
    final book = parseSugamyaBooks(_fixture('book.xml')).items.single;
    expect([book.id, book.format, book.size, book.language], ['5884', 'daisy3', '27MB', 'Malayalam']);
    expect(book.detail, 'VAIKKAM MUHAMMED BASHIR. Malayalam. DAISY 3');
  });

  test('reads names and "no data" messages', () {
    expect(parseSugamyaNames(_fixture('categories.xml')).items, ['Animals', 'Art and Architecture', 'Biographies and Memoirs']);
    final none = parseSugamyaBooks(_fixture('none.xml'));
    expect(none.items, isEmpty);
    expect(none.message, 'No data existing');
  });

  test('knows which formats Reader can open', () {
    for (final f in ['DAISY Audio Only', 'daisy3', 'EPUB Text Only']) {
      expect(sugamyaFormatReadable(f), isTrue);
    }
    for (final f in ['Formatted Braille', 'Word', '']) {
      expect(sugamyaFormatReadable(f), isFalse);
    }
  });

  group('filters', () {
    SugamyaBook book(String language, String format) => SugamyaBook(
        id: '1', title: 'T', author: 'A', publisher: '', synopsis: '', format: format, size: '', language: language, isbn: '');

    test('reads the side with fewer books, and keeps the matches', () {
      // Hindi (10,302) has fewer books than DAISY audio (19,449): read Hindi, keep DAISY audio.
      final q = SugamyaFiltered(languages: const ['Hindi'], formats: const ['DAISY Audio Only']);
      expect(q.sources.single, isA<SugamyaLanguage>());
      expect(q.sources.single.path(1), 'language/Hindi/page/1/limit/20/format/xml');
      expect(q.keep(book('Hindi', 'DAISY Audio Only')), isTrue);
      expect(q.keep(book('Hindi', 'EPUB Text Only')), isFalse);
      // EPUB text (8,399) has fewer than English (13,944): read the format.
      final e = SugamyaFiltered(languages: const ['English'], formats: const ['EPUB Text Only']);
      expect(e.sources.single, isA<SugamyaFormat>());
      expect(e.title, 'English books in EPUB text');
    });

    test('within another list, that list is read', () {
      const popular = SugamyaLatest();
      final q = SugamyaFiltered(languages: const ['Urdu', 'Hindi'], formats: const [], within: popular, withinTitle: 'Latest books');
      expect(q.sources.single, same(popular));
      expect(q.title, 'Latest books: Urdu and Hindi books');
      expect(q.keep(book('urdu', 'EPUB Text Only')), isTrue);
    });
  });
}
