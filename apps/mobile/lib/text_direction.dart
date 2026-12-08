import 'package:flutter/widgets.dart';

// Book text in the app's own screens (titles, contents, bookmarks): right to left for Arabic,
// Urdu, Hebrew and so on, judged from the letters, as the engine's direction.ts does. The app's
// own words stay left to right.

final _rtlLetter = RegExp(
    r'[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}\p{Script=Samaritan}\p{Script=Mandaic}\p{Script=Adlam}\p{Script=Hanifi_Rohingya}]',
    unicode: true);
final _letter = RegExp(r'\p{L}', unicode: true);

/// The direction most of [text] is written in, or null when it has no letters (then the screen's own applies).
TextDirection? bookTextDirection(String text) {
  var rtl = 0;
  var all = 0;
  for (final m in _letter.allMatches(text)) {
    all++;
    if (_rtlLetter.hasMatch(m[0]!)) rtl++;
    if (all >= 400) break;
  }
  if (all == 0) return null;
  return rtl * 2 > all ? TextDirection.rtl : TextDirection.ltr;
}

/// A [Text] of book text (a title, a heading, a bookmark name) that reads in its own direction.
class BookText extends StatelessWidget {
  const BookText(this.text, {super.key, this.style, this.overflow, this.maxLines, this.semanticsLabel});

  final String text;
  final TextStyle? style;
  final TextOverflow? overflow;
  final int? maxLines;
  final String? semanticsLabel;

  @override
  Widget build(BuildContext context) => Text(text,
      textDirection: bookTextDirection(text),
      style: style,
      overflow: overflow,
      maxLines: maxLines,
      semanticsLabel: semanticsLabel);
}
