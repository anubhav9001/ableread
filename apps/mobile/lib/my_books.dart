import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:path/path.dart' as p;
import 'package:shared_preferences/shared_preferences.dart';

import 'app_theme.dart';
import 'field_label.dart';
import 'book_cover.dart';
import 'book_store.dart';
import 'i18n.dart';
import 'info_screen.dart';
import 'models.dart' show kindLabel;
import 'result_card.dart';
import 'text_direction.dart';

// My books: search, sort, filter, tags, details and covers (issue 17). As on Windows (library-view.ts).

const formatLabels = {'epub': 'EPUB', 'daisy202': 'DAISY 2.02', 'daisy3': 'DAISY 3', 'ebraille': 'eBraille'};

String sourceLabel(String source) => switch (source) {
      'sugamya' => 'Sugamya Pustakalaya',
      'gutenberg' => 'Project Gutenberg',
      _ => t('From this phone'),
    };

/// How My books is searched, sorted, filtered and shown; kept between sessions.
class Shelf {
  String search = '';

  /// 'lastRead', 'title', 'author' or 'added'.
  String sort = 'lastRead';
  String format = '';
  String source = '';

  /// '', 'finished' or 'unfinished'.
  String status = '';
  String tag = '';
  bool grid = false;

  static const _key = 'library-shelf';

  static Future<Shelf> load() async {
    final shelf = Shelf();
    try {
      final json = jsonDecode((await SharedPreferences.getInstance()).getString(_key) ?? '{}') as Map<String, dynamic>;
      shelf
        ..search = json['search'] as String? ?? ''
        ..sort = json['sort'] as String? ?? 'lastRead'
        ..format = json['format'] as String? ?? ''
        ..source = json['source'] as String? ?? ''
        ..status = json['status'] as String? ?? ''
        ..tag = json['tag'] as String? ?? ''
        ..grid = json['grid'] == true;
    } on FormatException {
      // Start afresh.
    }
    return shelf;
  }

  Future<void> save() async => (await SharedPreferences.getInstance()).setString(
      _key,
      jsonEncode(
          {'search': search, 'sort': sort, 'format': format, 'source': source, 'status': status, 'tag': tag, 'grid': grid}));

  void clearFilters() => format = source = status = tag = '';

  /// The search too.
  void clear() {
    search = '';
    clearFilters();
  }

  /// How many filters are on (not counting the search).
  int get filters => [format, source, status, tag].where((f) => f.isNotEmpty).length;

  /// The books to show, in order.
  List<StoredBook> apply(List<StoredBook> books) {
    final words = search.toLowerCase().split(RegExp(r'\s+')).where((w) => w.isNotEmpty).toList();
    String author(StoredBook b) => b.authors.isEmpty ? '' : b.authors.first.toLowerCase();
    final shown = books.where((b) {
      if (format.isNotEmpty && b.format != format) return false;
      if (source.isNotEmpty && b.source != source) return false;
      if (status == 'finished' && !b.finished) return false;
      if (status == 'unfinished' && b.finished) return false;
      if (tag.isNotEmpty && !b.tags.contains(tag)) return false;
      final haystack = [b.title, ...b.authors].join(' ').toLowerCase();
      return words.every(haystack.contains);
    }).toList();
    int byTitle(StoredBook a, StoredBook b) => a.title.toLowerCase().compareTo(b.title.toLowerCase());
    shown.sort(switch (sort) {
      'title' => byTitle,
      // Books with no author go last.
      'author' => (a, b) {
          final x = author(a), y = author(b);
          if (x.isEmpty != y.isEmpty) return x.isEmpty ? 1 : -1;
          final c = x.compareTo(y);
          return c != 0 ? c : byTitle(a, b);
        },
      'added' => (a, b) => b.addedAt.compareTo(a.addedAt),
      _ => (a, b) => b.lastOpened.compareTo(a.lastOpened),
    });
    return shown;
  }
}

/// Every tag in use, in order.
List<String> allTags(List<StoredBook> books) => ({for (final b in books) ...b.tags}.toList()..sort());

/// "2 of 23 books shown." or "23 books."
String shownText(int shown, int total) => shown == 0
    ? t('No books match.')
    : shown < total
        ? t('{shown} of {total} books shown.', {'shown': shown, 'total': total})
        : tp('{count} book.', '{count} books.', total);

/// The last book read, unless it is finished or the reader is looking for something ([shelf]).
StoredBook? bookToContinue(Shelf shelf, List<StoredBook> books) {
  if (books.isEmpty || shelf.filters > 0 || shelf.search.trim().isNotEmpty) return null;
  final last = books.reduce((a, b) => b.lastOpened.isAfter(a.lastOpened) ? b : a);
  return last.finished ? null : last;
}

/// "Continue reading", above the other books: the last book read, a button to go back into it, and
/// its [menu]. The list leaves this book out, so it has everything a book in the list has.
class ContinueReading extends StatelessWidget {
  const ContinueReading({super.key, required this.store, required this.book, required this.onOpen, required this.menu});

  final BookStore store;
  final StoredBook book;
  final VoidCallback onOpen;
  final Widget menu;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final detail = bookDetailLine(book);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Semantics(header: true, child: Text(t('Continue reading'), style: text.titleLarge)),
      const SizedBox(height: 8),
      Card(
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            // The words need the room at the largest text sizes.
            if (MediaQuery.textScalerOf(context).scale(1) < 1.6) ...[
              BookCover(store: store, book: book, width: 100, height: 142),
              const SizedBox(width: 14),
            ],
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                // One stop for TalkBack, then the button.
                MergeSemantics(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    BookText(book.title, style: text.titleMedium, maxLines: 4, overflow: TextOverflow.ellipsis),
                    if (detail.isNotEmpty) Text(detail, style: text.bodySmall),
                    if (bookStateText(book).isNotEmpty) ...[const SizedBox(height: 8), BookProgress(book: book)],
                  ]),
                ),
                const SizedBox(height: 12),
                Row(children: [
                  Expanded(
                    child: FilledButton(
                      onPressed: onOpen,
                      child: Text(t('Continue reading'),
                          textAlign: TextAlign.center, semanticsLabel: t('Continue reading {title}', {'title': book.title})),
                    ),
                  ),
                  menu,
                ]),
              ]),
            ),
          ]),
        ),
      ),
    ]);
  }
}

/// All, Not finished or Finished, and each other filter that is on, to take off with a tap.
class ShelfChips extends StatelessWidget {
  const ShelfChips({super.key, required this.shelf, required this.onChanged});

  final Shelf shelf;
  final VoidCallback onChanged;

  @override
  Widget build(BuildContext context) {
    void set(VoidCallback change) {
      change();
      onChanged();
    }

    Widget on(String name, VoidCallback clear) => RemovableFilter(name: name, onRemove: () => set(clear));
    return Wrap(spacing: 8, children: [
      for (final (value, name) in [('', t('All')), ('unfinished', t('Not finished')), ('finished', t('Finished'))])
        ChoiceChip(
          label: Text(name),
          selected: shelf.status == value,
          onSelected: (_) => set(() => shelf.status = value),
        ),
      if (shelf.format.isNotEmpty) on(formatLabels[shelf.format] ?? shelf.format, () => shelf.format = ''),
      if (shelf.source.isNotEmpty) on(sourceLabel(shelf.source), () => shelf.source = ''),
      if (shelf.tag.isNotEmpty) on(shelf.tag, () => shelf.tag = ''),
    ]);
  }
}

/// Nothing found in My books: says so, with a button that brings every book back.
class NoBooksMatch extends StatelessWidget {
  const NoBooksMatch({super.key, required this.onClear});

  final VoidCallback onClear;

  @override
  Widget build(BuildContext context) => Card(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(children: [
            ExcludeSemantics(child: Icon(Icons.search_off, size: 40, color: Theme.of(context).colorScheme.primary)),
            const SizedBox(height: 12),
            // The line above has just said that no books match.
            Text(t('Change the search or the filters to see more.'), textAlign: TextAlign.center),
            const SizedBox(height: 16),
            FilledButton(onPressed: onClear, child: Text(t('Clear search and filters'), textAlign: TextAlign.center)),
          ]),
        ),
      );
}

/// The book's cover, from its folder, or one made from its title. Hidden from TalkBack (the title says it all).
class BookCover extends StatelessWidget {
  const BookCover({super.key, required this.store, required this.book, required this.width, required this.height});

  final BookStore store;
  final StoredBook book;
  final double width;
  final double height;

  @override
  Widget build(BuildContext context) {
    final cover = book.cover;
    final file = cover == null ? null : File(p.joinAll([store.folder(book.id).path, ...cover.split('/')]));
    final made = MadeCover(
      title: book.title,
      author: book.authors.firstOrNull,
      format: (formatLabels[book.format] ?? '').split(' ').first,
      large: width >= 90,
    );
    return ExcludeSemantics(
      child: SizedBox(
        width: width,
        height: height,
        child: file == null
            ? made
            : Image.file(
                file,
                fit: BoxFit.cover,
                // Decoded small: a cover can be several megapixels.
                cacheHeight: (height * MediaQuery.devicePixelRatioOf(context)).round(),
                errorBuilder: (_, _, _) => made,
              ),
      ),
    );
  }
}

/// Sort and filter, in a sheet. Returns when it is closed; [onChanged] runs after each change.
Future<void> showSortAndFilter(BuildContext context, Shelf shelf, List<StoredBook> books, VoidCallback onChanged) {
  final tags = allTags(books);
  if (shelf.tag.isNotEmpty && !tags.contains(shelf.tag)) shelf.tag = '';
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    builder: (context) => StatefulBuilder(
      builder: (context, setState) {
        Widget choice(String label, String value, Map<String, String> options, void Function(String) set) => Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: DropdownButtonFormField<String>(
                initialValue: options.containsKey(value) ? value : options.keys.first,
                decoration: InputDecoration(labelText: label, border: const OutlineInputBorder()),
                items: [for (final o in options.entries) DropdownMenuItem(value: o.key, child: Text(o.value))],
                onChanged: (v) {
                  setState(() => set(v ?? ''));
                  onChanged();
                },
              ),
            );
        return SafeArea(
          child: SingleChildScrollView(
            padding: EdgeInsets.fromLTRB(16, 0, 16, 16 + MediaQuery.viewInsetsOf(context).bottom),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Semantics(header: true, child: Text(t('Sort and filter'), style: Theme.of(context).textTheme.titleLarge)),
                const SizedBox(height: 16),
                choice(t('Sort by'), shelf.sort,
                    {'lastRead': t('Last read'), 'title': t('Title'), 'author': t('Author'), 'added': t('Date added')}, (v) => shelf.sort = v),
                choice(t('Format'), shelf.format, {'': t('All formats'), ...formatLabels}, (v) => shelf.format = v),
                choice(t('Source'), shelf.source, {
                  '': t('All sources'),
                  for (final s in ['sugamya', 'gutenberg', 'device']) s: sourceLabel(s),
                }, (v) => shelf.source = v),
                if (tags.isNotEmpty) choice(t('Tag'), shelf.tag, {'': t('All tags'), for (final tag in tags) tag: tag}, (v) => shelf.tag = v),
                Row(
                  children: [
                    if (shelf.filters > 0)
                      TextButton(
                        onPressed: () {
                          setState(shelf.clearFilters);
                          onChanged();
                        },
                        child: Text(t('Clear filters')),
                      ),
                    const Spacer(),
                    FilledButton(onPressed: () => Navigator.pop(context), child: Text(t('Done'))),
                  ],
                ),
              ],
            ),
          ),
        );
      },
    ),
  );
}

/// Tags for one book: the tags in use as check boxes, and a field for new ones. Returns the new tags, or null if cancelled.
Future<List<String>?> editTags(BuildContext context, StoredBook book, List<StoredBook> books) {
  final all = allTags(books);
  final chosen = {...book.tags};
  final field = TextEditingController();
  return showDialog<List<String>>(
    context: context,
    builder: (context) => StatefulBuilder(
      builder: (context, setState) {
        void save() => Navigator.pop(context, [...chosen, ...field.text.split(',').map((s) => s.trim()).where((s) => s.isNotEmpty)]);
        return AlertDialog(
          title: Text(t('Tags for {title}', {'title': book.title})),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (all.isEmpty) Text(t('No tags yet. Type one below, for example Class 12 or Hindi.')),
                for (final tag in all)
                  CheckboxListTile(
                    value: chosen.contains(tag),
                    title: Text(tag),
                    contentPadding: EdgeInsets.zero,
                    onChanged: (on) => setState(() => on == true ? chosen.add(tag) : chosen.remove(tag)),
                  ),
                TextField(
                  controller: field,
                  autofocus: all.isEmpty,
                  textInputAction: TextInputAction.done,
                  onSubmitted: (_) => save(),
                  decoration: InputDecoration(label: FieldLabel(t('New tags, separated by commas'), controller: field)),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(context), child: Text(t('Cancel'))),
            TextButton(onPressed: save, child: Text(t('Save'))),
          ],
        );
      },
    ),
  );
}

/// Book details from My books: what was kept when the book was last opened.
Widget bookDetailsScreen(BuildContext context, BookStore store, StoredBook book) {
  String date(DateTime d) => DateFormat.yMMMd(Localizations.localeOf(context).toLanguageTag()).format(d);
  final opened = book.format != null;
  return InfoScreen(title: t('Book details'), top: InfoBookTop(store: store, book: book), sections: [
    InfoSection(t('About this book'), [
      (t('Title'), book.title),
      (book.authors.length > 1 ? t('Authors') : t('Author'), book.authors.join(', ')),
      (book.narrators.length > 1 ? t('Narrators') : t('Narrator'), book.narrators.join(', ')),
      (t('Language'), book.language),
      (t('Format'), formatLabels[book.format]),
      (t('Text and audio'), kindLabel(book.kind)),
      (t('Publisher'), book.publisher),
    ]),
    InfoSection(t('In My books'), [
      (t('Source'), sourceLabel(book.source)),
      (t('Added'), date(book.addedAt)),
      (t('Last read'), date(book.lastOpened)),
      (t('Finished'), book.finished ? t('Yes') : t('No')),
      (t('Tags'), book.tags.isEmpty ? t('None') : book.tags.join(', ')),
    ]),
    InfoSection(t('Accessibility, as the book declares it'), [
      for (final e in book.accessibility) (e.name, e.value),
      if (book.accessibility.isEmpty)
        (t('Accessibility'), opened ? t('The book gives no accessibility information.') : t('Open the book once to see this.')),
    ]),
  ]);
}

/// The book at the top of an information screen, for the eye: the rows below say the same.
class InfoBookTop extends StatelessWidget {
  const InfoBookTop({super.key, required this.store, required this.book, this.progress = false});

  final BookStore store;
  final StoredBook book;

  /// With how far the book has been read.
  final bool progress;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return ExcludeSemantics(
      child: Row(children: [
        // The words need the room at the largest text sizes.
        if (MediaQuery.textScalerOf(context).scale(1) < 1.6) ...[
          BookCover(store: store, book: book, width: 72, height: 102),
          const SizedBox(width: 14),
        ],
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            BookText(book.title, style: text.titleLarge),
            if (book.authors.isNotEmpty) BookText(book.authors.join(', '), style: text.bodySmall),
            if (progress && bookStateText(book).isNotEmpty) ...[const SizedBox(height: 8), BookProgress(book: book)],
          ]),
        ),
      ]),
    );
  }
}

/// "Finished", "38% read" or "New"; empty when AbleRead doesn't know yet.
String bookStateText(StoredBook book) => switch (book) {
      StoredBook(finished: true) => t('Finished'),
      StoredBook(percent: null) => '',
      StoredBook(percent: 0) => t('New'),
      StoredBook(:final percent) => t('{percent}% read', {'percent': percent}),
    };

/// How far a book has been read: a bar and the words, or a tick when it is finished.
class BookProgress extends StatelessWidget {
  const BookProgress({super.key, required this.book});

  final StoredBook book;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final words = Text(bookStateText(book),
        style: Theme.of(context).textTheme.bodySmall!.copyWith(fontWeight: FontWeight.w600, color: book.finished ? scheme.tertiary : scheme.onSurface));
    if (book.finished) {
      return Row(mainAxisSize: MainAxisSize.min, children: [
        ExcludeSemantics(child: Icon(Icons.check, size: 18, color: scheme.tertiary)),
        const SizedBox(width: 4),
        Flexible(child: words),
      ]);
    }
    if ((book.percent ?? 0) == 0) return words;
    // The bar gives way to the words at large text sizes.
    return Wrap(spacing: 10, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
      SizedBox(width: 110, child: OutlinedProgress(value: book.percent! / 100)),
      words,
    ]);
  }
}

/// The book is in My books already: open that copy, add this one too, or neither?
Future<CopyChoice> askAboutCopy(BuildContext context, StoredBook mine, {bool download = false}) async {
  if (!context.mounted) return CopyChoice.cancel;
  final choice = await showDialog<CopyChoice>(
    context: context,
    builder: (context) => AlertDialog(
      scrollable: true,
      title: Text(t('Already in My books')),
      content: Text('${t('"{title}" is already in My books.', {'title': mine.title})} '
          '${t('Open your copy to carry on from your place, with your bookmarks and notes.')}'),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context, CopyChoice.cancel), child: Text(t('Cancel'))),
        TextButton(
            onPressed: () => Navigator.pop(context, CopyChoice.add), child: Text(download ? t('Download another copy') : t('Add another copy'))),
        FilledButton(onPressed: () => Navigator.pop(context, CopyChoice.open), child: Text(t('Open my copy'))),
      ],
    ),
  );
  return choice ?? CopyChoice.cancel;
}

/// "DAISY 2.02, Full text and full audio"; empty for a book not opened yet.
String formatAndKind(StoredBook book) => [?formatLabels[book.format], ?kindLabel(book.kind)].join(', ');

/// One line about a book under its title: author, format and what it has, tags. How far it is read is beside it (BookProgress).
String bookDetailLine(StoredBook book) => [
      if (book.authors.isNotEmpty) t('By {authors}', {'authors': book.authors.join(', ')}),
      if (book.format != null) formatAndKind(book),
      if (book.tags.isNotEmpty) t('tags: {tags}', {'tags': book.tags.join(', ')}),
    ].join('. ');

/// A book in the grid: its cover and title; tap to open.
class BookCard extends StatelessWidget {
  const BookCard({super.key, required this.store, required this.book, required this.onOpen, required this.menu});

  final BookStore store;
  final StoredBook book;
  final VoidCallback onOpen;
  final Widget menu;

  @override
  Widget build(BuildContext context) {
    final detail = bookDetailLine(book);
    final state = bookStateText(book);
    return Card(
      clipBehavior: Clip.antiAlias,
      child: Stack(
        children: [
          InkWell(
            onTap: onOpen,
            child: Semantics(
              button: true,
              label: [book.title, if (detail.isNotEmpty) detail, if (state.isNotEmpty) state].join('. '),
              excludeSemantics: true,
              child: Padding(
                padding: const EdgeInsets.all(10),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Expanded(child: Center(child: BookCover(store: store, book: book, width: 110, height: 156))),
                    const SizedBox(height: 8),
                    // Room at the end for the book's menu, which never covers the cover.
                    Padding(
                      padding: const EdgeInsetsDirectional.only(end: 36),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        BookText(book.title, maxLines: 2, overflow: TextOverflow.ellipsis, style: Theme.of(context).textTheme.titleSmall),
                        if (book.format != null)
                          Text(formatAndKind(book), maxLines: 3, overflow: TextOverflow.ellipsis, style: Theme.of(context).textTheme.bodySmall),
                        if (state.isNotEmpty) ...[const SizedBox(height: 4), BookProgress(book: book)],
                      ]),
                    ),
                  ],
                ),
              ),
            ),
          ),
          PositionedDirectional(bottom: 0, end: 0, child: menu),
        ],
      ),
    );
  }
}
