import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:path/path.dart' as p;

import 'app_log.dart';
import 'book_server.dart';
import 'book_store.dart';
import 'i18n.dart';
import 'playback_service.dart';
import 'reader_screen.dart';
import 'unpack_book.dart';

/// Help, User guide: the text-only EPUB that comes with the app (scripts/user-guide.mjs, made by the
/// web build). It opens as a book but is not listed in My books, so Continue reading and "Open the
/// last book" stay with the reader's own books. Its place is remembered as any book's.
const _asset = 'assets/web/user-guide.epub';
const userGuideId = 'user-guide';

BookStore? _store;
BookServer? _server;

/// At the app's start: where the guide is unpacked, and what serves it to the reader.
void setUpUserGuide(BookStore store, BookServer server) {
  _store = store;
  _server = server;
}

/// Unpacks the guide beside the books, afresh each time (it is small), so an updated app shows its own.
Future<StoredBook> prepareUserGuide(BookStore store, Uint8List epub) async {
  final zip = File(p.join(store.root.path, '$userGuideId.epub'));
  final folder = store.folder(userGuideId);
  try {
    await zip.writeAsBytes(epub);
    if (await folder.exists()) await folder.delete(recursive: true);
    await unpackBook(zip.path, folder.path);
  } finally {
    if (await zip.exists()) await zip.delete();
  }
  return StoredBook(id: userGuideId, title: t('User guide'), addedAt: DateTime.now());
}

/// The guide's own screen while it is open. (Asking the route itself: changing the app's language
/// replaces every screen without closing them.)
Route<void>? _shown;
bool _opening = false;

/// Opens the user guide over this screen; Back returns here. If it is open already (its own menu or
/// Settings was used), goes back to it.
Future<void> openUserGuide(BuildContext context) async {
  final navigator = Navigator.of(context);
  final messenger = ScaffoldMessenger.of(context);
  if (_opening) return;
  final shown = _shown;
  if (shown != null && shown.isActive) return navigator.popUntil((route) => route == shown);
  _opening = true;
  try {
    // The book under it stops reading aloud.
    await playback?.pause();
    final data = await rootBundle.load(_asset);
    final book = await prepareUserGuide(_store!, data.buffer.asUint8List(data.offsetInBytes, data.lengthInBytes));
    if (!navigator.mounted) return;
    final route = MaterialPageRoute<void>(
      builder: (_) => ReaderScreen(store: _store!, server: _server!, book: book),
    );
    _shown = route;
    _opening = false;
    await navigator.push(route);
  } catch (e, stack) {
    AppLog.error('book', 'Could not open the user guide: $e', stack);
    if (messenger.mounted) {
      messenger.showSnackBar(SnackBar(content: Text(t('Could not open the user guide: {error}', {'error': BookProblem.from(e)}))));
    }
  } finally {
    _opening = false;
  }
}
