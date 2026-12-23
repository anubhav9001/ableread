// The reading mode buttons at the reader's text size, measured in Roboto, the phone's own font:
// the test font's letters are far wider.
import 'dart:io';

import 'package:ableread/app_theme.dart';
import 'package:ableread/mode_buttons.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

Widget _modes({String selected = 'both', ValueChanged<String>? onChosen}) => Scaffold(
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: ModeButtons(
            choices: [
              for (final (value, label, name) in [
                ('text', 'Text', 'Text only'),
                ('audio', 'Audio', 'Audio only'),
                ('both', 'Both', 'Text and audio'),
                ('sr', 'Screen reader', 'Screen reader mode'),
              ])
                ModeChoice(value: value, label: label, name: name, tooltip: name, enabled: true),
            ],
            selected: selected,
            onChosen: onChosen ?? (_) {},
          ),
        ),
      ),
    );

/// On a phone 384 wide, as a Galaxy S25 Ultra is.
Future<void> _show(WidgetTester tester, Widget screen, {required double textScale}) async {
  tester.view.physicalSize = const Size(1440, 3120);
  tester.view.devicePixelRatio = 3.75;
  tester.platformDispatcher.textScaleFactorTestValue = textScale;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  await tester.pumpWidget(MaterialApp(theme: appTheme(Brightness.light), home: screen));
  await tester.pumpAndSettle();
}

void main() {
  setUpAll(() async {
    final fonts = '${Platform.environment['FLUTTER_ROOT']}/bin/cache/artifacts/material_fonts';
    final loader = FontLoader('Roboto');
    for (final f in ['Roboto-Regular.ttf', 'Roboto-Medium.ttf']) {
      loader.addFont(File('$fonts/$f').readAsBytes().then(ByteData.sublistView));
    }
    await loader.load();
  });

  testWidgets('Reading modes: no name is cut off at any text size, and the one in use is said', (tester) async {
    final semantics = tester.ensureSemantics();
    for (final scale in [1.0, 1.15, 1.3, 1.5, 2.0]) {
      final chosen = <String>[];
      await _show(tester, _modes(onChosen: chosen.add), textScale: scale);
      for (final label in ['Text', 'Audio', 'Both', 'Screen reader']) {
        final paragraph = tester.renderObject<RenderParagraph>(find.descendant(of: find.text(label), matching: find.byType(RichText)));
        expect(paragraph.didExceedMaxLines, isFalse, reason: '$label at $scale');
        // Each word whole: no line is narrower than the longest word needs.
        expect(paragraph.getMinIntrinsicWidth(double.infinity), lessThanOrEqualTo(paragraph.size.width + 0.5), reason: '$label at $scale');
      }
      // Side by side as before at ordinary sizes; two rows at the largest.
      final rows = {for (final l in ['Text', 'Both']) tester.getCenter(find.text(l)).dy}.length;
      if (scale <= 1.15) expect(rows, 1, reason: 'rows at $scale');
      if (scale == 2.0) expect(rows, 2, reason: 'rows at $scale');
      expect(tester.getSemantics(find.text('Both')), isSemantics(isSelected: true, isInMutuallyExclusiveGroup: true), reason: 'in use at $scale');
      await tester.tap(find.text('Screen reader'));
      // Tapping the one in use changes nothing.
      await tester.tap(find.text('Both'));
      expect(chosen, ['sr'], reason: 'at $scale');
    }
    semantics.dispose();
  });
}
