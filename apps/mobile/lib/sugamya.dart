import 'package:xml/xml.dart';

import 'i18n.dart';
import 'opds.dart';

// Sugamya Pustakalaya, India's accessible online library (DAISY Forum of India), through its
// NALP API. Mirrors packages/engine/src/sugamya.ts, which the desktop app uses.

const sugamyaName = 'Sugamya Pustakalaya';
const sugamyaApi = 'https://sugamyapustakalaya.org.in/rest/NALPAPIService/getNALPData';
const sugamyaPageSize = 20;

/// Kept for a detail the library marks as not available (NA or N/A); shown as [sugamyaValue] says.
const sugamyaNotAvailable = 'Not available';

/// A detail as shown: "Not available" in the reader's language, else the library's value.
String sugamyaValue(String value) => value == sugamyaNotAvailable ? t('Not available') : value;

/// Built in at build time: `flutter build apk --dart-define-from-file=../../config.local.json`.
/// config.local.json stays on the build PC; git ignores it.
const sugamyaApiKey = String.fromEnvironment('SUGAMYA_API_KEY');

class SugamyaBook {
  const SugamyaBook({
    required this.id,
    required this.title,
    required this.author,
    required this.publisher,
    required this.synopsis,
    required this.format,
    required this.size,
    required this.language,
    required this.isbn,
  });

  final String id;
  final String title;
  final String author;
  final String publisher;
  final String synopsis;

  /// e.g. "DAISY Audio Only", "daisy3"; empty in search results.
  final String format;
  final String size;
  final String language;
  final String isbn;

  /// "Author. Language. Format" for a list entry, saying which of them are not available.
  String get detail => [
        author == sugamyaNotAvailable ? t('Author not available') : author,
        language == sugamyaNotAvailable ? t('Language not available') : language,
        format == sugamyaNotAvailable ? t('Format not available') : (format.isEmpty ? '' : sugamyaFormatLabel(format)),
      ].map((s) => s.replaceAll(RegExp(r'\.+$'), '')).where((s) => s.isNotEmpty).join('. ');

  /// The author line of the book's details.
  String get byLine => author == sugamyaNotAvailable ? t('Author: {author}', {'author': t('Not available')}) : t('By {authors}', {'authors': author});
}

class SugamyaPage<T> {
  const SugamyaPage(this.items, this.total, {this.message});

  final List<T> items;
  final int total;
  final String? message;
}

/// What can be asked of the library.
sealed class SugamyaQuery {
  const SugamyaQuery();
  String path(int page);
}

class SugamyaSearch extends SugamyaQuery {
  const SugamyaSearch(this.terms);
  final String terms;
  @override
  String path(int page) => 'authortitle/${Uri.encodeComponent(terms.trim())}/${_tail(page)}';
}

class SugamyaLatest extends SugamyaQuery {
  const SugamyaLatest();
  @override
  String path(int page) => 'latest/${_tail(page)}';
}

/// A book counts as popular when it was delivered at least this many times in the past year.
const sugamyaPopularTimes = 50;

/// Popular books: delivered at least [sugamyaPopularTimes] times in the year up to [now].
class SugamyaPopular extends SugamyaQuery {
  SugamyaPopular([DateTime? now]) : now = (now ?? DateTime.now()).toUtc();
  final DateTime now;

  // YYYY-MM-DD, as TCS confirmed (not the guide's YYYY-DD-MM).
  static String _day(DateTime d) => d.toIso8601String().substring(0, 10);

  @override
  String path(int page) => 'popularbooks/noOfTimesDelivered/$sugamyaPopularTimes/startDate/'
      '${_day(DateTime.utc(now.year - 1, now.month, now.day))}/endDate/${_day(now)}/${_tail(page)}';
}

/// Categories (or, with [grades], school grades): a list of names, not books.
class SugamyaNames extends SugamyaQuery {
  const SugamyaNames({this.grades = false});
  final bool grades;
  @override
  String path(int page) => '${grades ? 'gradelist' : 'categorylist'}/${_tail(page)}';
}

class SugamyaIn extends SugamyaQuery {
  const SugamyaIn(this.name, {this.grade = false});
  final String name;
  final bool grade;
  @override
  String path(int page) => '${grade ? 'grade' : 'category'}/${Uri.encodeComponent(name.trim())}/${_tail(page)}';
}

/// Books in one format, by the name the library shows (see [sugamyaBrowseFormats]).
class SugamyaFormat extends SugamyaQuery {
  const SugamyaFormat(this.name);
  final String name;
  @override
  String path(int page) => 'bookFormat/${Uri.encodeComponent(name.trim())}/${_tail(page)}';
}

/// A title search: its results give each book's format and language.
class SugamyaTitleSearch extends SugamyaQuery {
  const SugamyaTitleSearch(this.terms);
  final String terms;
  @override
  String path(int page) => 'title/${Uri.encodeComponent(terms.trim())}/${_tail(page)}';
}

/// An author search: its results give each book's format and language.
class SugamyaAuthorSearch extends SugamyaQuery {
  const SugamyaAuthorSearch(this.terms);
  final String terms;
  @override
  String path(int page) => 'author/${Uri.encodeComponent(terms.trim())}/${_tail(page)}';
}

/// Books in one format whose title or author matches. The library can't combine bookFormat with
/// a search (title/…/bookFormat/… ignores the format), so Reader runs [sources], the title and the
/// author searches, and keeps the books in the format ([isInSugamyaFormat]). As in the engine.
class SugamyaInFormat extends SugamyaQuery {
  const SugamyaInFormat({required this.format, required this.label, required this.terms});
  final String format;
  final String label;
  final String terms;
  List<SugamyaQuery> get sources => [SugamyaTitleSearch(terms), SugamyaAuthorSearch(terms)];
  @override
  String path(int page) => throw UnsupportedError('A search within a format is several searches; see sources.');
}

/// Whether a search result is in a format, by the library's format name.
bool isInSugamyaFormat(SugamyaBook book, String format) {
  String norm(String s) => s.replaceAll(RegExp(r'\s+'), ' ').trim().toLowerCase();
  return norm(book.format) == norm(format);
}

/// Formats to browse by, as the library's Advanced search lists them (bookFormat finds books by
/// that name, not by format ID or short name): every one, the formats Reader can open first, most
/// books first, then braille, which Reader lists but can't open. The counts are from November 2026. As in the engine's
/// SUGAMYA_BROWSE_FORMATS (desktop).
/// A getter, so the labels are in the reader's language (name is the library's own, never translated).
List<({String name, String label, String about, int books})> get sugamyaBrowseFormats => [
      (name: 'DAISY Audio Only', label: t('DAISY audio'), about: t('Recorded audio, about 19,000 books'), books: 19449),
      (name: 'EPUB Text Only', label: t('EPUB text'), about: t('Text, ready in seconds, about 8,000 books'), books: 8399),
      (name: 'Structured Epub without proofreading', label: t('Structured EPUB'), about: t('Text with headings, ready in seconds, about 1,700 books'), books: 1724),
      (name: 'DAISY Text Only', label: t('DAISY text'), about: t('Text, about 800 books'), books: 789),
      (name: 'DAISY Multimedia', label: t('DAISY text and audio'), about: t('Text with recorded audio, about 350 books'), books: 353),
      (name: 'EPUB Audio', label: t('EPUB audio'), about: t('About 20 books'), books: 20),
      (name: 'EPUB with Media Overlay', label: t('EPUB text and audio'), about: t('Text with recorded audio, about 10 books'), books: 9),
      (name: 'Formatted Braille', label: t('Formatted braille'), about: t("About 1,200 books, for a braille display or embosser. AbleRead can't open braille files"), books: 1200),
      (name: 'Braille with tactile', label: t('Braille with tactile graphics'), about: t("About 2 books. AbleRead can't open braille files"), books: 2),
    ];

/// The label for a format name the library uses: AbleRead's own for the formats above.
String sugamyaFormatName(String name) {
  for (final f in sugamyaBrowseFormats) {
    if (_norm(f.name) == _norm(name)) return f.label;
  }
  final other = sugamyaFormatLabel(name);
  return other.isEmpty ? other : other[0].toUpperCase() + other.substring(1);
}

String _norm(String s) => s.replaceAll(RegExp(r'\s+'), ' ').trim().toLowerCase();

/// Languages the library has books in, most books first, as language/ names them (December
/// 2026). Counts change. As SUGAMYA_LANGUAGES in the engine (desktop).
const sugamyaLanguages = <({String name, int books})>[
  (name: 'English', books: 13944),
  (name: 'Hindi', books: 10302),
  (name: 'Gujarati', books: 3501),
  (name: 'Kannada', books: 2768),
  (name: 'Punjabi', books: 290),
  (name: 'Marathi', books: 236),
  (name: 'Telugu', books: 230),
  (name: 'Sanskrit', books: 226),
  (name: 'Odia', books: 160),
  (name: 'Tamil', books: 105),
  (name: 'Malayalam', books: 65),
  (name: 'Urdu', books: 36),
  (name: 'Assamese', books: 25),
  (name: 'Khasi', books: 17),
  (name: 'Nepali', books: 9),
  (name: 'Bengali', books: 8),
  (name: 'Maithili', books: 6),
  (name: 'French', books: 5),
  (name: 'German', books: 4),
  (name: 'Sindhi', books: 3),
  (name: 'Kashmiri', books: 2),
  (name: 'Bodo', books: 1),
  (name: 'Dogri', books: 1),
  (name: 'Konkani', books: 1),
  (name: 'Spanish', books: 1),
];

/// Books in one language, by the name the library uses (see [sugamyaLanguages]).
class SugamyaLanguage extends SugamyaQuery {
  const SugamyaLanguage(this.name);
  final String name;
  @override
  String path(int page) => 'language/${Uri.encodeComponent(name.trim())}/${_tail(page)}';
}

/// Whether a book is in one of [languages] and one of [formats] (an empty list allows any).
bool matchesSugamyaFilters(SugamyaBook book, List<String> languages, List<String> formats) =>
    (languages.isEmpty || languages.any((l) => _norm(l) == _norm(book.language))) &&
    (formats.isEmpty || formats.any((f) => isInSugamyaFormat(book, f)));

/// Books in the ticked languages and formats, or within another list ([within]) when there is
/// one. The library has no call for both a language and a format, so AbleRead reads the side with
/// fewer books in all, one list per language or format, and keeps the books that match the other
/// side. As sugamyaFilterSources in the engine (desktop).
class SugamyaFiltered extends SugamyaQuery {
  const SugamyaFiltered({required this.languages, required this.formats, this.within, this.withinTitle = ''});
  final List<String> languages;
  final List<String> formats;
  final SugamyaQuery? within;
  final String withinTitle;

  List<SugamyaQuery> get sources {
    if (within != null) return [within!];
    int count(Iterable<({String name, int books})> list, String name) =>
        list.where((x) => _norm(x.name) == _norm(name)).firstOrNull?.books ?? 100000;
    final formatCounts = sugamyaBrowseFormats.map((f) => (name: f.name, books: f.books));
    final inLanguages = languages.fold(0, (n, l) => n + count(sugamyaLanguages, l));
    final inFormats = formats.fold(0, (n, f) => n + count(formatCounts, f));
    return formats.isNotEmpty && (languages.isEmpty || inFormats <= inLanguages)
        ? [for (final f in formats) SugamyaFormat(f)]
        : [for (final l in languages) SugamyaLanguage(l)];
  }

  bool keep(SugamyaBook book) => matchesSugamyaFilters(book, languages, formats);

  /// "Hindi and Marathi books in DAISY audio and EPUB text", for the list's title.
  String get title {
    String list(List<String> items) => items.length < 2
        ? (items.firstOrNull ?? '')
        : t('{first} and {last}', {'first': items.sublist(0, items.length - 1).join(', '), 'last': items.last});
    final formatNames = formats.map(sugamyaFormatName).toList();
    final filters = formats.isEmpty
        ? t('{languages} books', {'languages': list(languages)})
        : languages.isEmpty
            ? t('{formats} books', {'formats': list(formatNames)})
            : t('{languages} books in {formats}', {'languages': list(languages), 'formats': list(formatNames)});
    return within == null ? filters : t('{title}: {filters}', {'title': withinTitle, 'filters': filters});
  }

  @override
  String path(int page) => throw UnsupportedError('Filtered books come from several lists; see sources.');
}

String _tail(int page) => 'page/$page/limit/$sugamyaPageSize/format/xml';

String _text(XmlElement el, String name) =>
    (el.childElements.where((e) => e.localName == name).firstOrNull?.innerText ?? '').replaceAll(RegExp(r'\s+'), ' ').trim();

/// A book detail: empty when not given, "Not available" when the library says NA or N/A.
String _detail(XmlElement el, String name) {
  final value = _text(el, name);
  return RegExp(r'^N/?A$', caseSensitive: false).hasMatch(value) ? sugamyaNotAvailable : value;
}

({List<XmlElement> results, int total, String? message}) _parse(String body) {
  final root = XmlDocument.parse(body).rootElement;
  final results = root.descendantElements.where((e) => e.localName == 'result').toList();
  final message = root.childElements.where((e) => e.localName == 'message').map((m) => _text(m, 'string')).firstOrNull;
  final total = int.tryParse(_text(root, 'total-results')) ?? results.length;
  return (results: results, total: total, message: results.isEmpty ? message : null);
}

SugamyaPage<SugamyaBook> parseSugamyaBooks(String body) {
  final r = _parse(body);
  final books = [
    for (final e in r.results)
      if (_text(e, 'id').isNotEmpty)
        SugamyaBook(
          id: _text(e, 'id'),
          title: _text(e, 'title').isEmpty ? t('Untitled') : _text(e, 'title'),
          author: _detail(e, 'author'),
          publisher: _detail(e, 'publisher'),
          synopsis: _detail(e, 'brief-synopsis'),
          format: _detail(e, 'download-format'),
          // A size of 0 means the library doesn't know it.
          size: RegExp(r'^0\s*\w*$').hasMatch(_text(e, 'dtbook-size')) ? sugamyaNotAvailable : _detail(e, 'dtbook-size'),
          language: _detail(e, 'language'),
          isbn: _detail(e, 'isbn13'),
        ),
  ];
  return SugamyaPage(books, r.total, message: r.message);
}

SugamyaPage<String> parseSugamyaNames(String body) {
  final r = _parse(body);
  return SugamyaPage([for (final e in r.results) if (_text(e, 'title').isNotEmpty) _text(e, 'title')], r.total,
      message: r.message);
}

/// Whether Reader can open a Sugamya download format (DAISY and EPUB, not braille or Word).
bool sugamyaFormatReadable(String format) =>
    RegExp('daisy|epub', caseSensitive: false).hasMatch(format) && !RegExp('braille', caseSensitive: false).hasMatch(format);

String sugamyaFormatLabel(String format) =>
    const {'daisy3': 'DAISY 3', 'daisy202': 'DAISY 2.02', 'zedai': 'ZedAI', 'wordml': 'Word'}[format.toLowerCase()] ?? format;

/// Requests to the library, with the app's key added; uses the catalogue client's retries.
class SugamyaClient {
  SugamyaClient(this._client);

  final CatalogClient _client;

  bool get available => sugamyaApiKey.isNotEmpty;

  Future<String> _get(String path) async {
    if (!available) throw CatalogException(t("Sugamya Pustakalaya isn't set up in this copy of AbleRead."));
    final body = await _client.text('$sugamyaApi/$path?API_key=${Uri.encodeQueryComponent(sugamyaApiKey)}',
        'application/xml');
    if (body.contains("Don't have access")) {
      throw CatalogException(t("Sugamya Pustakalaya didn't allow this request."));
    }
    return body;
  }

  Future<SugamyaPage<SugamyaBook>> books(SugamyaQuery query, int page, {int limit = sugamyaPageSize}) async => parseSugamyaBooks(
      await _get(limit == sugamyaPageSize ? query.path(page) : query.path(page).replaceFirst('/limit/$sugamyaPageSize/', '/limit/$limit/')));

  Future<SugamyaPage<String>> names(SugamyaNames query, int page) async =>
      parseSugamyaNames(await _get(query.path(page)));

  Future<SugamyaBook?> book(String id) async =>
      parseSugamyaBooks(await _get('id/${Uri.encodeComponent(id)}/page/1/limit/1/format/xml')).items.firstOrNull;
}
