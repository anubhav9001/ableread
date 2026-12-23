import 'dart:math' as math;

import 'package:flutter/material.dart';

/// One way to read: its short name on the button, its full name for TalkBack, and a tooltip.
class ModeChoice {
  const ModeChoice({required this.value, required this.label, required this.name, required this.tooltip, required this.enabled});

  final String value;
  final String label;
  final String name;
  final String tooltip;
  final bool enabled;
}

/// Text, Audio, Both and Screen reader, side by side; in rows of two when the reader's text size
/// (or a language with long words) would cut a name off. The order is the same either way.
class ModeButtons extends StatelessWidget {
  const ModeButtons({super.key, required this.choices, required this.selected, required this.onChosen});

  final List<ModeChoice> choices;
  final String selected;
  final ValueChanged<String> onChosen;

  /// The widest single word on the buttons: names may break between words, but not inside one.
  double _widestWord(BuildContext context) {
    final style = Theme.of(context).textTheme.labelLarge;
    var widest = 0.0;
    for (final word in choices.expand((c) => c.label.split(' '))) {
      final painter = TextPainter(
          text: TextSpan(text: word, style: style), textDirection: Directionality.of(context), textScaler: MediaQuery.textScalerOf(context))
        ..layout();
      widest = math.max(widest, painter.width);
      painter.dispose();
    }
    return widest;
  }

  Widget _row(List<ModeChoice> row) => SegmentedButton<String>(
        showSelectedIcon: false,
        segments: [
          for (final c in row)
            ButtonSegment(
              value: c.value,
              enabled: c.enabled,
              tooltip: c.tooltip,
              label: Text(c.label, textAlign: TextAlign.center, semanticsLabel: c.name),
            ),
        ],
        // The mode in use may be in the other row.
        emptySelectionAllowed: true,
        selected: {if (row.any((c) => c.value == selected)) selected},
        // Empty: the one in use was tapped, which changes nothing.
        onSelectionChanged: (s) {
          if (s.isNotEmpty) onChosen(s.first);
        },
      );

  @override
  Widget build(BuildContext context) => LayoutBuilder(builder: (context, constraints) {
        // 12 at each side of a name, and the line between two buttons.
        final fits = _widestWord(context) + 26 <= constraints.maxWidth / choices.length;
        final perRow = fits ? choices.length : 2;
        return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          for (var i = 0; i < choices.length; i += perRow) _row(choices.sublist(i, math.min(i + perRow, choices.length))),
        ]);
      });
}
