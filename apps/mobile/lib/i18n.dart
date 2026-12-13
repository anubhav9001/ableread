import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:intl/intl.dart' show Intl;
import 'package:shared_preferences/shared_preferences.dart';

/// The app's words in the reader's language (issue #27).
///
/// Translations are the repository's `locales/<language>.json`, shared with the Windows app and
/// copied into assets/web/locales by web/build.mjs (with index.json, the languages and their
/// names). Each key is the English text itself: wrap English in [t] (placeholders as {name}) or
/// [tp] (counts). A missing or empty translation falls back to English, so the app (and the
/// widget tests, which load no translations) always has words.
///
/// scripts/i18n.mjs extract collects every t() and tp() call into locales/en.json.

class AppLanguage {
  const AppLanguage(this.code, this.name);

  /// Language code, as in the file name (hi, ur, pt-BR).
  final String code;

  /// The language's name in itself (हिन्दी, اردو).
  final String name;
}

const _prefsKey = 'appLanguage';
const _rtl = {'ar', 'fa', 'he', 'ur', 'ps', 'sd', 'ks', 'ug', 'yi', 'dv'};

var _messages = <String, String>{};
var _choice = 'auto';
var _available = const [AppLanguage('en', 'English')];

/// The language in use; the app rebuilds when it changes.
final appLanguage = ValueNotifier<String>('en');

/// The reader's choice: "auto" (the phone's language) or a language code.
String get languageChoice => _choice;

/// Languages with translations, English first.
List<AppLanguage> get availableLanguages => _available;

bool get isRtlLanguage => _rtl.contains(appLanguage.value.split(RegExp('[-_]')).first);

/// Loads the language list and the reader's language. Call once before runApp.
Future<void> initLanguage({AssetBundle? bundle}) async {
  final assets = bundle ?? rootBundle;
  try {
    final list = jsonDecode(await assets.loadString('assets/web/locales/index.json')) as List<dynamic>;
    _available = [
      for (final l in list.cast<Map<String, dynamic>>()) AppLanguage(l['code'] as String, l['name'] as String),
    ];
  } catch (_) {
    return; // No translations built in: English.
  }
  _choice = (await SharedPreferences.getInstance()).getString(_prefsKey) ?? 'auto';
  await _load(assets);
}

/// Changes the app's language and remembers it.
Future<void> chooseLanguage(String choice, {AssetBundle? bundle}) async {
  _choice = choice;
  await (await SharedPreferences.getInstance()).setString(_prefsKey, choice);
  await _load(bundle ?? rootBundle);
}

/// The language for a choice: an exact match (pt-BR), then the language alone (pt), else English.
String resolveLanguage(String choice, List<String> system) {
  final have = {for (final l in _available) l.code};
  final wanted = choice != 'auto' ? [choice] : system;
  for (final w in wanted) {
    if (have.contains(w)) return w;
    final base = w.split(RegExp('[-_]')).first.toLowerCase();
    if (have.contains(base)) return base;
  }
  return 'en';
}

Future<void> _load(AssetBundle assets) async {
  final system = [for (final l in PlatformDispatcher.instance.locales) l.toLanguageTag()];
  final code = resolveLanguage(_choice, system);
  Future<Map<String, String>> file(String c) async {
    try {
      final data = jsonDecode(await assets.loadString('assets/web/locales/$c.json')) as Map<String, dynamic>;
      return {for (final e in data.entries) if (e.value is String && (e.value as String).isNotEmpty) e.key: e.value as String};
    } catch (_) {
      return const {};
    }
  }

  // English fills in anything the language hasn't translated yet (and gives English plurals).
  _messages = {...await file('en'), if (code != 'en') ...await file(code)};
  appLanguage.value = code;
}

String _fill(String text, Map<String, Object?>? vars) => vars == null
    ? text
    : text.replaceAllMapped(RegExp(r'\{(\w+)\}'), (m) => vars.containsKey(m[1]) ? '${vars[m[1]]}' : m[0]!);

/// The English text in the reader's language. Placeholders: t('Opened {title}', {'title': title}).
String t(String english, [Map<String, Object?>? vars]) => _fill(_messages[english] ?? english, vars);

/// A count with its words: tp('{count} book', '{count} books', 3) gives "3 books".
String tp(String one, String other, int count, [Map<String, Object?>? vars]) {
  String? form(String category) => _messages['${other}_$category'];
  String text;
  try {
    text = Intl.pluralLogic<String>(
      count,
      locale: appLanguage.value,
      zero: form('zero'),
      one: form('one') ?? one,
      two: form('two'),
      few: form('few'),
      many: form('many'),
      other: form('other') ?? other,
    );
  } catch (_) {
    // A language Intl has no plural rules for: English rules.
    text = count == 1 ? (form('one') ?? one) : (form('other') ?? other);
  }
  return _fill(text, {'count': count, ...?vars});
}
