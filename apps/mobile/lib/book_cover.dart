import 'package:flutter/material.dart';

import 'text_direction.dart';

// Covers for books that bring no picture: a colour chosen from the title, with the title and author
// on it. White is 7.8:1 or more on every colour (docs/design/visual-review.md). The same on Windows
// (book-cover.ts).

const coverColours = [
  Color(0xFF17306B),
  Color(0xFF7A1F3D),
  Color(0xFF1E5631),
  Color(0xFF4B2A7B),
  Color(0xFF8A3B00),
  Color(0xFF0F4C5C),
  Color(0xFF4A4512),
  Color(0xFF6B2E5F),
];

/// The same title always gets the same colour.
Color coverColour(String title) =>
    coverColours[title.codeUnits.fold(0, (sum, unit) => (sum * 31 + unit) % 1000003) % coverColours.length];

/// The title's first letter as readers know it: in Hindi, with its vowel sign.
String firstLetter(String title) => title.characters
    .firstWhere((c) => RegExp(r'[\p{L}\p{N}]', unicode: true).hasMatch(c), orElse: () => '')
    .toUpperCase();

/// A small cover shows the title's first letter; a [large] one the title, author and format.
/// Put it where TalkBack doesn't read it: the title beside it says it all.
class MadeCover extends StatelessWidget {
  const MadeCover({super.key, required this.title, this.author, this.format = '', this.large = false});

  final String title;
  final String? author;
  final String format;
  final bool large;

  @override
  Widget build(BuildContext context) {
    const ink = TextStyle(color: Colors.white, fontSize: 14, height: 1.2, fontWeight: FontWeight.w600);
    return Container(
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        color: coverColour(title),
        border: Border.all(color: Theme.of(context).colorScheme.outline),
        borderRadius: BorderRadius.circular(6),
      ),
      // A picture of a cover: its size is fixed, so its letters don't grow with the text size. The
      // title is beside or below it at the reader's size.
      child: MediaQuery.withNoTextScaling(
        child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          // The spine.
          const SizedBox(width: 5, child: ColoredBox(color: Color(0x40000000))),
          Expanded(
            child: large
                ? Padding(
                    padding: const EdgeInsets.all(7),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      if (format.isNotEmpty)
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 1),
                          decoration: BoxDecoration(color: const Color(0xFFFFC233), borderRadius: BorderRadius.circular(99)),
                          child: Text(format, maxLines: 1, style: ink.copyWith(color: const Color(0xFF111111))),
                        ),
                      const SizedBox(height: 4),
                      Expanded(
                        child: Align(
                          alignment: AlignmentDirectional.bottomStart,
                          child: BookText(title, style: ink, maxLines: 4, overflow: TextOverflow.ellipsis),
                        ),
                      ),
                      if (author case final name?)
                        Padding(
                          padding: const EdgeInsets.only(top: 4),
                          child: BookText(name, style: ink.copyWith(fontWeight: FontWeight.w400), maxLines: 1, overflow: TextOverflow.ellipsis),
                        ),
                    ]),
                  )
                : Center(child: Text(firstLetter(title), style: ink.copyWith(fontSize: 24))),
          ),
        ]),
      ),
    );
  }
}
