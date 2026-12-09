import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

/// The answers written in one book's exercises (answer boxes, tick boxes, choices, lists), kept
/// on the phone by field key: text, or for a tick box or choice whether it is ticked. The reader
/// page (web/src/reader.ts) sends each change, and gets them all back when the book is opened.
/// Cleared answers are kept too ('' or false), so a box the book ticks stays unticked.
class AnswerStore {
  AnswerStore(this.bookId);

  final String bookId;

  String get _key => 'answers:$bookId';

  Future<Map<String, Object>> load() async {
    final raw = (await SharedPreferences.getInstance()).getString(_key);
    if (raw == null) return {};
    try {
      final map = jsonDecode(raw) as Map<String, dynamic>;
      return {
        for (final e in map.entries)
          if (e.value is String || e.value is bool) e.key: e.value as Object,
      };
    } catch (_) {
      return {};
    }
  }

  Future<void> _saving = Future.value();

  /// Saves [changes] (field key to answer) on top of what is kept, one change after another
  /// (typing sends a change for each letter).
  Future<void> save(Map<String, Object?> changes) => _saving = _saving.then((_) => _save(changes)).catchError((_) {});

  Future<void> _save(Map<String, Object?> changes) async {
    final all = await load();
    for (final e in changes.entries) {
      final v = e.value;
      if (v is String || v is bool) all[e.key] = v!;
    }
    await (await SharedPreferences.getInstance()).setString(_key, jsonEncode(all));
  }
}
