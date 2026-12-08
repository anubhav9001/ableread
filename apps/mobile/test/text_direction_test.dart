import 'package:accessible_reader/text_direction.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('book text reads in the direction most of its letters are written in', () {
    expect(bookTextDirection('اردو نمونہ کتاب'), TextDirection.rtl);
    expect(bookTextDirection('باب ۱: کتب خانہ'), TextDirection.rtl);
    expect(bookTextDirection('كتاب تجريبي'), TextDirection.rtl);
    expect(bookTextDirection('ספר לדוגמה'), TextDirection.rtl);
    expect(bookTextDirection('AbleRead میں کتاب کھولیں'), TextDirection.rtl);
    expect(bookTextDirection('Gitanjali'), TextDirection.ltr);
    expect(bookTextDirection('गीतांजलि'), TextDirection.ltr);
    expect(bookTextDirection('12, 34'), isNull);
  });

  testWidgets('an Urdu title lines up on the right, an English one on the left', (tester) async {
    await tester.pumpWidget(const MaterialApp(
      home: Scaffold(body: Column(children: [BookText('اردو نمونہ کتاب'), BookText('Gitanjali')])),
    ));
    final texts = tester.widgetList<Text>(find.byType(Text)).toList();
    expect(texts[0].textDirection, TextDirection.rtl);
    expect(texts[1].textDirection, TextDirection.ltr);
  });
}
