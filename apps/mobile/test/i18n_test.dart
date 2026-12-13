import 'dart:convert';
import 'dart:typed_data';

import 'package:ableread/i18n.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Translations as web/build.mjs writes them into assets/web/locales.
class _Locales extends CachingAssetBundle {
  _Locales(this.files);
  final Map<String, Object> files;

  @override
  Future<ByteData> load(String key) async {
    final name = key.replaceFirst('assets/web/locales/', '');
    final data = files[name];
    if (data == null) throw StateError('No $key');
    return ByteData.sublistView(Uint8List.fromList(utf8.encode(jsonEncode(data))));
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  final bundle = _Locales({
    'index.json': [
      {'code': 'en', 'name': 'English'},
      {'code': 'pl', 'name': 'Polski'},
    ],
    'en.json': {'Settings': 'Settings', '{count} books_one': '{count} book', '{count} books_other': '{count} books'},
    'pl.json': {
      'Settings': 'Ustawienia',
      'Opened {title}': 'Otwarto {title}',
      'Empty': '',
      '{count} books_one': '{count} książka',
      '{count} books_few': '{count} książki',
      '{count} books_many': '{count} książek',
      '{count} books_other': '{count} książki',
    },
  });

  setUp(() => SharedPreferences.setMockInitialValues({}));

  test('English when no translations are built in', () {
    expect(t('Settings'), 'Settings');
    expect(t('Opened {title}', {'title': 'Kim'}), 'Opened Kim');
    expect(tp('{count} book', '{count} books', 1), '1 book');
    expect(tp('{count} book', '{count} books', 3), '3 books');
  });

  test('a chosen language, with English for what is not translated', () async {
    await initLanguage(bundle: bundle);
    expect(availableLanguages.map((l) => l.name), ['English', 'Polski']);
    await chooseLanguage('pl', bundle: bundle);
    expect(appLanguage.value, 'pl');
    expect(t('Settings'), 'Ustawienia');
    expect(t('Opened {title}', {'title': 'Kim'}), 'Otwarto Kim');
    expect(t('Empty'), 'Empty');
    expect(t('Not in the file'), 'Not in the file');
    expect(tp('{count} book', '{count} books', 1), '1 książka');
    expect(tp('{count} book', '{count} books', 3), '3 książki');
    expect(tp('{count} book', '{count} books', 5), '5 książek');
    expect((await SharedPreferences.getInstance()).getString('appLanguage'), 'pl');
    await chooseLanguage('en', bundle: bundle);
    expect(t('Settings'), 'Settings');
  });

  test('the phone language: exact, then the language alone, else English', () async {
    await initLanguage(bundle: bundle);
    expect(resolveLanguage('auto', ['pl-PL']), 'pl');
    expect(resolveLanguage('auto', ['ta-IN', 'en-IN']), 'en');
    expect(resolveLanguage('pl', ['en-US']), 'pl');
  });
}
