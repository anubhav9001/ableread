import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:ableread/answers.dart';

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  test('answers are kept per book, cleared ones included', () async {
    final store = AnswerStore('book-1');
    expect(await store.load(), isEmpty);

    // Typing sends a change per letter; they are saved in order.
    await Future.wait([
      store.save({'ch1.xhtml#0': 'D'}),
      store.save({'ch1.xhtml#0': 'Delhi'}),
      store.save({'ch1.xhtml#3': true}),
      store.save({'ch1.xhtml#6': true, 'ch1.xhtml#7': false}),
    ]);
    expect(await store.load(), {'ch1.xhtml#0': 'Delhi', 'ch1.xhtml#3': true, 'ch1.xhtml#6': true, 'ch1.xhtml#7': false});

    // Unticked and cleared stay saved, so a box the book ticks stays unticked.
    await store.save({'ch1.xhtml#3': false, 'ch1.xhtml#0': ''});
    final saved = await store.load();
    expect(saved['ch1.xhtml#3'], false);
    expect(saved['ch1.xhtml#0'], '');

    // Another book has its own.
    expect(await AnswerStore('book-2').load(), isEmpty);
  });

  test('values that are not answers are ignored', () async {
    SharedPreferences.setMockInitialValues({'answers:b': '{"a#0":"x","a#1":3,"a#2":null}'});
    expect(await AnswerStore('b').load(), {'a#0': 'x'});
    await AnswerStore('b').save({'a#3': 5, 'a#4': true});
    expect(await AnswerStore('b').load(), {'a#0': 'x', 'a#4': true});
  });
}
