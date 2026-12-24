import 'package:flutter/material.dart';

import 'i18n.dart';
import 'models.dart';
import 'scrolling_page.dart';

/// One part of an information screen: a heading and its rows of label and value.
class InfoSection {
  const InfoSection(this.heading, this.rows);

  final String heading;
  final List<(String, String?)> rows;
}

/// Book information or Where am I: each part a heading (TalkBack's headings control moves between
/// them), each row one item read as "label, value". Empty rows are left out.
class InfoScreen extends StatelessWidget {
  const InfoScreen({super.key, required this.title, required this.sections, this.top});

  final String title;

  /// Above the parts: the book, for the eye.
  final Widget? top;
  final List<InfoSection> sections;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: Text(title)),
      body: ScrollingPage(
        padding: const EdgeInsets.only(bottom: 16),
        children: [
          if (top != null) Padding(padding: const EdgeInsets.fromLTRB(16, 16, 16, 0), child: top),
          for (final section in sections)
            if (section.rows.any((r) => (r.$2 ?? '').trim().isNotEmpty))
              SettingsGroup(title: section.heading, children: [
              for (final (label, value) in section.rows)
                if ((value ?? '').trim().isNotEmpty)
                  // One item for TalkBack, label then value ("Author: DAISY Consortium").
                  Semantics(
                    container: true,
                    label: t('{label}: {value}', {'label': label, 'value': value!.trim()}),
                    child: ExcludeSemantics(
                      child: ListTile(
                        title: Text(label, style: theme.textTheme.bodySmall),
                        subtitle: Text(value.trim(), style: theme.textTheme.bodyLarge),
                      ),
                    ),
                  ),
              ]),
        ],
      ),
    );
  }
}

// Getters, so they are in the reader's language each time.
Map<String, String> get _formats =>
    {'epub': 'EPUB', 'daisy202': 'DAISY 2.02', 'daisy3': 'DAISY 3', 'ebraille': t('eBraille (braille, already formatted)')};

/// What a DAISY multimedia type means, in words.
Map<String, String> get _multimedia => {
      'audiofulltext': t('audio and full text'),
      'audioparttext': t('audio and part of the text'),
      'audioonly': t('audio only'),
      'audioncc': t('audio, with headings only'),
      'audionctext': t('audio with headings, and text'),
      'textpartaudio': t('text, with audio for part of it'),
      'textncc': t('text, with headings only'),
      'textonly': t('text only'),
      'textnctext': t('text only'),
    };

/// "1 hour 20 minutes", "less than a minute".
String spokenDuration(num seconds) {
  if (seconds < 60) return t('less than a minute');
  final h = seconds ~/ 3600;
  final m = ((seconds % 3600) / 60).round();
  return [if (h > 0) tp('{count} hour', '{count} hours', h), tp('{count} minute', '{count} minutes', m)].join(' ');
}

/// Book information: what the book says about itself, what it holds, then every metadata entry.
/// As on Windows (info-dialog.ts).
List<InfoSection> bookInfoSections(OpenedBook book) {
  List<String> many(String name) => [for (final e in book.entries) if (e.name.toLowerCase() == name) e.value];
  final type = book.multimediaType == null ? null : _multimedia[book.multimediaType!.toLowerCase()] ?? book.multimediaType;
  final contents = book.toc.expand((n) => n.flatten()).length;
  final pages = book.pageLabels;
  return [
    InfoSection(t('About this book'), [
      (t('Title'), book.title),
      (book.authors.length > 1 ? t('Authors') : t('Author'), book.authors.join(', ')),
      (book.narrators.length > 1 ? t('Narrators') : t('Narrator'), book.narrators.join(', ')),
      (t('Publisher'), book.publisher),
      (t('Date'), many('dc:date').firstOrNull),
      (t('Language'), book.language),
      (t('Subject'), many('dc:subject').join('; ')),
      (t('Description'), many('dc:description').join(' ')),
      (t('Rights'), many('dc:rights').join(' ')),
      (t('Identifier'), book.identifier),
    ]),
    InfoSection(t('What the book holds'), [
      (t('Format'), [_formats[book.format] ?? book.format, ?type].join(', ')),
      (
        t('Recorded narration'),
        book.narration.isEmpty
            ? t('No')
            : book.declaredDuration != null
                ? t('Yes, {duration}', {'duration': spokenDuration(book.declaredDuration!)})
                : t('Yes')
      ),
      (
        t('Text'),
        book.readingOrder.isEmpty ? t('None (audio only)') : tp('{count} section', '{count} sections', book.readingOrder.length)
      ),
      (t('Contents'), contents == 0 ? t('None') : tp('{count} entry', '{count} entries', contents)),
      (
        t('Printed pages'),
        pages.isEmpty ? t('Not marked') : t('{count}, from {first} to {last}', {'count': pages.length, 'first': pages.first, 'last': pages.last})
      ),
    ]),
    InfoSection(t('Accessibility, as the book declares it'), [
      for (final e in book.entries)
        if (RegExp(r'^(schema:)?access|^a11y:|conformsto', caseSensitive: false).hasMatch(e.name)) (e.name, e.value),
    ]),
    InfoSection(t('All metadata in the book'), [for (final e in book.entries) (e.name, e.value)]),
  ];
}
