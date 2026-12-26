// What the app opens at start: the last book, only if Settings asks for it and the app was closed in it.
import 'package:ableread/settings.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  Future<String?> atStart(Map<String, Object> saved) async {
    SharedPreferences.setMockInitialValues(saved);
    return (await AppSettings.load()).bookAtStart;
  }

  test('The last book opens at start only when the app was closed in it', () async {
    expect(await atStart({'lastBookId': 'a', 'inBook': true}), isNull, reason: 'not asked for in Settings');
    expect(await atStart({'openLastBook': true, 'lastBookId': 'a', 'inBook': true}), 'a');
    expect(await atStart({'openLastBook': true, 'lastBookId': 'a', 'inBook': false}), isNull, reason: 'closed in My books');
    expect(await atStart({'openLastBook': true, 'lastBookId': 'a'}), 'a', reason: 'updated from a version that did not note it');
  });
}
