import 'dart:io';
import 'dart:isolate';

import 'package:archive/archive_io.dart';

/// Books come from anywhere, so nothing a book says about its own size is trusted. These limits
/// are far above real books (a long DAISY audio book is 1 to 2 GB, and its sound hardly
/// compresses) and stop a crafted one from filling the phone or hanging the app.
/// The Windows app has the same limits: packages/engine/src/limits.ts.
class BookLimits {
  const BookLimits({
    this.archiveBytes = 4096 * _mb,
    this.entries = 50000,
    this.fileBytes = 2048 * _mb,
    this.textBytes = 100 * _mb,
    this.totalBytes = 4096 * _mb,
    this.ratio = 100,
    this.ratioFromBytes = 200 * _mb,
    this.time = const Duration(minutes: 10),
  });

  static const _mb = 1024 * 1024;

  /// The book file itself.
  final int archiveBytes;
  final int entries;

  /// One file in the book, and one text file (a chapter, a package file), which is parsed whole.
  final int fileBytes;
  final int textBytes;

  /// Everything in the book, unpacked.
  final int totalBytes;

  /// Unpacked size over file size, for books that unpack to more than [ratioFromBytes].
  final int ratio;
  final int ratioFromBytes;

  /// Checked after each file.
  final Duration time;
}

/// The book goes past a limit in [BookLimits]. The reason is technical, for the app log.
class BookLimitException implements Exception {
  const BookLimitException(this.reason);

  final String reason;

  @override
  String toString() => 'BookLimitException: $reason';
}

final _text = RegExp(r'\.(x?html?|xml|opf|ncx|smil|css|svg|txt)$', caseSensitive: false);

/// Unpacks a zipped book into [target], within [limits]. It runs apart from the screen, which
/// stays responsive. What was written before a failure is left for the caller to delete.
///
/// The archive package keeps every file inside [target] ("../" and absolute paths, and links
/// pointing out), and never unpacks a file past the size the archive gives for it, so sizes
/// checked beforehand hold. test/book_store_test.dart checks both.
Future<void> unpackBook(String zipPath, String target, {BookLimits limits = const BookLimits()}) =>
    Isolate.run(() => _unpack(zipPath, target, limits));

Future<void> _unpack(String zipPath, String target, BookLimits limits) async {
  final clock = Stopwatch()..start();
  final size = await File(zipPath).length();
  if (size > limits.archiveBytes) throw BookLimitException('the file is $size bytes');
  await _check(zipPath, size, limits);
  try {
    await extractFileToDisk(zipPath, target, maxSize: limits.totalBytes, callback: (_) {
      if (clock.elapsed > limits.time) throw const BookLimitException('unpacking took too long');
    });
  } on ArchiveLimitException catch (e) {
    throw BookLimitException(e.message);
  }
}

/// Reads only the list of files, before anything is written.
Future<void> _check(String zipPath, int size, BookLimits limits) async {
  final input = InputFileStream(zipPath);
  try {
    var count = 0;
    var total = 0;
    for (final h in ZipDirectory().headers(input, files: false)) {
      if (++count > limits.entries) throw BookLimitException('more than ${limits.entries} files');
      // Books hold plain and deflated files only (as the EPUB standard says); the other kinds a
      // zip can hold may need any amount of memory. A link (Unix type 0xa000) is never part of a book.
      if (h.compressionMethod != 0 && h.compressionMethod != 8) throw FormatException('Compression type ${h.compressionMethod}');
      if (h.versionMadeBy >> 8 == 3 && (h.externalFileAttributes >> 16) & 0xf000 == 0xa000) {
        throw const FormatException('The archive has a link in it.');
      }
      final bytes = h.uncompressedSize > h.compressedSize ? h.uncompressedSize : h.compressedSize;
      if (bytes < 0 || bytes > (_text.hasMatch(h.filename) ? limits.textBytes : limits.fileBytes)) {
        throw BookLimitException('a file of $bytes bytes');
      }
      total += bytes;
      if (total > limits.totalBytes) throw BookLimitException('more than ${limits.totalBytes} bytes unpacked');
    }
    if (count == 0) throw const FormatException('The file is empty or not a zip archive.');
    if (total > limits.ratioFromBytes && total > size * limits.ratio) {
      throw BookLimitException('$total bytes unpacked from only $size');
    }
  } finally {
    await input.close();
  }
}
