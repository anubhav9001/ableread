import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart' show listEquals;
import 'package:path/path.dart' as p;

import 'app_log.dart';
import 'i18n.dart';
import 'unpack_book.dart';

/// Why a book can't be added or opened, in plain words.
class BookProblem implements Exception {
  BookProblem(this.message);

  /// The technical reason goes in the app log.
  factory BookProblem.from(Object error) {
    if (error is BookProblem) return error;
    AppLog.error('book', error);
    if (error is BookLimitException) return BookProblem(t('This book is too large for AbleRead to open safely.'));
    if (error is FileSystemException) {
      // 28: no space left on the device.
      return BookProblem(error.osError?.errorCode == 28
          ? t('There is not enough space on this phone.')
          : t('The book file could not be opened. It may have been moved or deleted.'));
    }
    return BookProblem(
        t('The file may be damaged, or it may not be a book AbleRead can open. AbleRead opens EPUB, DAISY and eBraille books.'));
  }

  final String message;

  @override
  String toString() => message;
}

/// A book unpacked into the app's storage.
class StoredBook {
  StoredBook({
    required this.id,
    required this.title,
    this.authors = const [],
    required this.addedAt,
    this.wrappedName,
    this.asked,
    DateTime? lastOpened,
    this.source = 'device',
    List<String>? tags,
    this.finished = false,
    this.percent,
    this.format,
    this.kind,
    this.language,
    this.publisher,
    this.narrators = const [],
    this.accessibility = const [],
    this.cover,
  })  : lastOpened = lastOpened ?? addedAt,
        tags = tags ?? [];

  factory StoredBook.fromJson(Map<String, dynamic> json) {
    final addedAt = DateTime.parse(json['addedAt'] as String);
    List<String> strings(String key) => [for (final a in json[key] as List? ?? const []) a as String];
    return StoredBook(
      id: json['id'] as String,
      title: json['title'] as String,
      authors: strings('authors'),
      addedAt: addedAt,
      lastOpened: DateTime.tryParse(json['lastOpened'] as String? ?? ''),
      source: json['source'] as String? ?? 'device',
      tags: strings('tags'),
      finished: json['finished'] == true,
      percent: (json['percent'] as num?)?.round(),
      format: json['format'] as String?,
      kind: json['kind'] as String?,
      language: json['language'] as String?,
      publisher: json['publisher'] as String?,
      narrators: strings('narrators'),
      accessibility: [
        for (final e in json['accessibility'] as List? ?? const [])
          (name: (e as Map<String, dynamic>)['name'] as String, value: e['value'] as String)
      ],
      cover: json['cover'] as String?,
      asked: switch (json['asked']) {
        {'title': final String title, 'key': final String key} => (title: title, key: key),
        _ => null,
      },
    );
  }

  final String id;
  String title;
  List<String> authors;
  final DateTime addedAt;
  DateTime lastOpened;

  /// Where the book came from: 'sugamya', 'gutenberg' or 'device'.
  String source;

  /// The reader's own shelves, for example "Class 12".
  List<String> tags;

  /// Read to the end, or marked finished.
  bool finished;

  /// How far through the book the reader is, 0 to 100; null for books not read since AbleRead kept this.
  int? percent;

  /// What the book is and says about itself, kept when it is opened (null until then).
  String? format;

  /// Its text and audio, for kindLabel (null for books not opened since AbleRead kept this; see [BookStore.findKinds]).
  String? kind;
  String? language;
  String? publisher;
  List<String> narrators;
  List<({String name, String value})> accessibility;

  /// The cover picture: a path inside the book's folder.
  String? cover;

  /// What it was called in the library it was downloaded from, and what tells that library's copies
  /// apart: the format on Sugamya Pustakalaya, the book's address elsewhere.
  ({String title, String key})? asked;

  /// Just imported only: the name of the book file found inside a zip of its own (not saved).
  final String? wrappedName;

  Map<String, dynamic> toJson() => {
        'id': id,
        'title': title,
        'authors': authors,
        'addedAt': addedAt.toIso8601String(),
        'lastOpened': lastOpened.toIso8601String(),
        'source': source,
        'tags': tags,
        'finished': finished,
        'percent': ?percent,
        'format': ?format,
        'kind': ?kind,
        'language': ?language,
        'publisher': ?publisher,
        'narrators': narrators,
        'accessibility': [for (final e in accessibility) {'name': e.name, 'value': e.value}],
        'cover': ?cover,
        if (asked case (:final title, :final key)) 'asked': {'title': title, 'key': key},
      };
}

/// What to do with a book that is in My books already.
enum CopyChoice { open, add, cancel }

/// The book was in My books already, and the reader didn't want it again.
class AddCancelled implements Exception {
  const AddCancelled();
}

String _norm(String s) => s.replaceAll(RegExp(r'\s+'), ' ').trim().toLowerCase();

/// The words of the names, in any order: "Austen, Jane" is "Jane Austen".
Set<String> _names(List<String> authors) =>
    {for (final a in authors) for (final m in RegExp(r'[\p{L}\p{M}]{3,}', unicode: true).allMatches(a.toLowerCase())) m[0]!};

/// Imports zipped books (EPUB, zipped DAISY) by unpacking them under [root],
/// one folder per book, and keeps a small index of what is there.
class BookStore {
  BookStore._(this.root, this.books);

  static Future<BookStore> open(Directory root) async {
    await root.create(recursive: true);
    // What was left when the app was closed or stopped while adding a book.
    await for (final e in root.list(followLinks: false)) {
      if (e is Directory && RegExp(r'^\d+\.(partial|inner)$').hasMatch(p.basename(e.path))) {
        try {
          await e.delete(recursive: true);
        } on FileSystemException catch (error) {
          AppLog.error('book', error);
        }
      }
    }
    final index = File(p.join(root.path, 'books.json'));
    final books = <StoredBook>[];
    if (await index.exists()) {
      try {
        for (final b in jsonDecode(await index.readAsString()) as List) {
          books.add(StoredBook.fromJson(b as Map<String, dynamic>));
        }
      } on FormatException {
        // A damaged index only loses the list; the book folders stay on disk.
      }
    }
    return BookStore._(root, books);
  }

  final Directory root;
  final List<StoredBook> books;

  Directory folder(String id) => Directory(p.join(root.path, id));

  /// Imports a zipped book. [source] says where it came from: 'sugamya', 'gutenberg' or 'device'.
  /// It is unpacked beside its folder and moved there when complete, so a failed or interrupted
  /// import leaves nothing behind (see [open]).
  ///
  /// When the same book is in My books already, [onCopy] decides: the reader's own copy is returned, this
  /// one is added too, or [AddCancelled] is thrown.
  Future<StoredBook> import(String zipPath, String fileName,
      {String source = 'device',
      BookLimits limits = const BookLimits(),
      ({String title, String key})? asked,
      Future<CopyChoice> Function(StoredBook mine)? onCopy}) async {
    final id = DateTime.now().microsecondsSinceEpoch.toString();
    final partial = '$id.partial';
    final target = folder(partial);
    final unpacked = folder('$id.inner');
    String? wrappedName;
    try {
      // Streams from disk, so large audio books are not loaded into memory at once.
      await unpackBook(zipPath, target.path, limits: limits);
      var files = await listFiles(partial);
      // Sugamya Pustakalaya sends an EPUB inside a .zip of its own: unpack the book inside.
      for (var depth = 0; depth < 2; depth++) {
        final inner = wrappedBookPath(files);
        if (inner == null) break;
        wrappedName = p.posix.basenameWithoutExtension(inner);
        if (!p.isWithin(target.path, p.join(target.path, inner))) throw const FormatException('Unsafe file path in archive.');
        await unpackBook(p.join(target.path, inner), unpacked.path, limits: limits);
        await target.delete(recursive: true);
        await unpacked.rename(target.path);
        files = await listFiles(partial);
      }
      if (files.isEmpty) throw const FormatException('The file is empty or not a zip archive.');
      for (final f in files) {
        if (!p.isWithin(target.path, p.join(target.path, f))) throw const FormatException('Unsafe file path in archive.');
      }
      final mine = onCopy == null ? null : await _copyOf(target, files);
      final choice = mine == null ? CopyChoice.add : await onCopy!(mine);
      if (choice == CopyChoice.cancel) throw const AddCancelled();
      if (choice == CopyChoice.open) {
        await target.delete(recursive: true);
        return mine!;
      }
      await target.rename(folder(id).path);
    } catch (e) {
      if (await target.exists()) await target.delete(recursive: true);
      if (await unpacked.exists()) await unpacked.delete(recursive: true);
      if (e is AddCancelled) rethrow;
      throw BookProblem.from(e);
    }
    final book =
        StoredBook(id: id, title: p.basenameWithoutExtension(fileName), addedAt: DateTime.now(), wrappedName: wrappedName, source: source, asked: asked, percent: 0);
    books.insert(0, book);
    await save();
    return book;
  }

  /// The book in My books that the one unpacked in [dir] is another copy of: the file that describes the
  /// whole book (an EPUB or DAISY 3 package, a DAISY 2.02 ncc.html) is the same to the last byte.
  Future<StoredBook?> _copyOf(Directory dir, List<String> files) async {
    final about = files.where((f) => f.toLowerCase().endsWith('.opf') || p.posix.basename(f.toLowerCase()) == 'ncc.html').toList();
    if (about.isEmpty) return null;
    File at(Directory d, String f) => File(p.joinAll([d.path, ...f.split('/')]));
    final wanted = {for (final f in about) f: await at(dir, f).readAsBytes()};
    for (final b in books) {
      var same = true;
      for (final MapEntry(key: f, value: bytes) in wanted.entries) {
        final theirs = at(folder(b.id), f);
        same = await theirs.exists() && await theirs.length() == bytes.length && listEquals(await theirs.readAsBytes(), bytes);
        if (!same) break;
      }
      if (same) return b;
    }
    return null;
  }

  /// Looks into the books opened before AbleRead kept what they have. A quick look at the book's own
  /// description and file names: opening the book again replaces it with what the engine says.
  Future<bool> findKinds() async {
    var found = false;
    for (final book in [...books]) {
      if (book.kind != null || book.format == null) continue;
      try {
        final kind = await _kindOf(book);
        if (kind == null || book.kind != null) continue;
        book.kind = kind;
        found = true;
      } on IOException catch (e) {
        AppLog.error('book', e);
      }
    }
    if (found) await save();
    return found;
  }

  Future<String?> _kindOf(StoredBook book) async {
    final files = await listFiles(book.id);
    Future<String> read(String f) async =>
        utf8.decode(await File(p.joinAll([folder(book.id).path, ...f.split('/')])).readAsBytes(), allowMalformed: true);
    bool ends(String f, String pattern) => RegExp('(?:$pattern)\$', caseSensitive: false).hasMatch(f);
    final about = files.where((f) => book.format == 'daisy202' ? p.posix.basename(f.toLowerCase()) == 'ncc.html' : ends(f, r'\.opf')).firstOrNull;
    if (about == null) return null;
    final words = await read(about);
    if (book.format == 'epub' || book.format == 'ebraille') {
      // Narration is a media overlay; other sound in the book is not.
      final documents = RegExp(r'<(?:\w+:)?itemref\b').allMatches(words).length;
      final narrated = RegExp(r'\smedia-overlay\s*=').allMatches(words).length;
      return narrated == 0 ? 'text' : narrated * 2 < documents ? 'partAudio' : 'textAudio';
    }
    final audio = files.any((f) => ends(f, r'\.(mp3|wav|m4a|mp4|aac|ogg|opus|wma)'));
    final text = book.format == 'daisy202'
        ? files.any((f) => ends(f, r'\.x?html?') && !ends(f, r'(^|/)(ncc|master)\.html?'))
        : RegExp('application/x-dtbook\\+xml|text/xml', caseSensitive: false).hasMatch(words) && files.any((f) => ends(f, r'\.xml'));
    final type = RegExp(r'<meta\b[^>]*multimediaType[^>]*>', caseSensitive: false).firstMatch(words)?[0];
    final declared = RegExp('content\\s*=\\s*["\']([^"\']*)', caseSensitive: false).firstMatch(type ?? '')?[1]?.toLowerCase().replaceAll(RegExp(r'[\s_-]'), '');
    if (!audio) return text ? 'text' : null;
    if (!text || const ['audioonly', 'audioncc', 'audioncx'].contains(declared)) return 'audio';
    return switch (declared) { 'audioparttext' => 'partText', 'textpartaudio' => 'partAudio', _ => 'textAudio' };
  }

  /// The book downloaded from this library before, if there is one.
  StoredBook? downloaded(String source, ({String title, String key}) asked, [List<String> authors = const []]) {
    bool same(StoredBook b) {
      if (b.source != source) return false;
      if (b.asked case (:final title, :final key)) return _norm(title) == _norm(asked.title) && _norm(key) == _norm(asked.key);
      // Downloaded before AbleRead kept what was asked for: the book's own title, and what else is known.
      if (_norm(b.title) != _norm(asked.title)) return false;
      if (source == 'sugamya') return b.format == null || (_norm(asked.key).startsWith('epub') == (b.format == 'epub'));
      final theirs = _names(authors), ours = _names(b.authors);
      return theirs.isEmpty || ours.isEmpty || theirs.any(ours.contains);
    }

    return books.where(same).firstOrNull;
  }

  /// The book's files as container paths ("dir/file.ext", forward slashes).
  Future<List<String>> listFiles(String id) async {
    final dir = folder(id);
    if (!await dir.exists()) return [];
    return [
      await for (final e in dir.list(recursive: true))
        if (e is File) p.relative(e.path, from: dir.path).split(p.separator).join('/')
    ];
  }

  /// The sizes in bytes of the book's text files among [files]: how long each part of the book is.
  Future<Map<String, int>> textSizes(String id, List<String> files) async {
    final dir = folder(id).path;
    final text = files.where((f) => RegExp(r'\.(x?html?|xml)$', caseSensitive: false).hasMatch(f)).toList();
    final sizes = await Future.wait([for (final f in text) File(p.joinAll([dir, ...f.split('/')])).length()]);
    return {for (final (i, f) in text.indexed) f: sizes[i]};
  }

  Future<void> remove(String id) async {
    books.removeWhere((b) => b.id == id);
    final dir = folder(id);
    if (await dir.exists()) await dir.delete(recursive: true);
    await save();
  }

  Future<void> save() =>
      File(p.join(root.path, 'books.json')).writeAsString(jsonEncode([for (final b in books) b.toJson()]));
}

/// The one book inside a zip that holds no book itself (an EPUB container, a DAISY 3 package
/// or a DAISY 2.02 NCC), if there is one. Mac zip leftovers (__MACOSX/, dot files) are ignored.
String? wrappedBookPath(List<String> files) {
  bool isBook(String f) {
    final lower = f.toLowerCase();
    return lower == 'meta-inf/container.xml' || lower.endsWith('.opf') || p.posix.basename(lower) == 'ncc.html';
  }

  if (files.any(isBook)) return null;
  final inner = files.where((f) {
    final lower = f.toLowerCase();
    final name = p.posix.basename(lower);
    return !lower.startsWith('__macosx/') && !name.startsWith('.') && (name.endsWith('.epub') || name.endsWith('.ebrl') || name.endsWith('.zip'));
  }).toList();
  return inner.length == 1 ? inner.single : null;
}
