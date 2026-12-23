import 'package:flutter/material.dart';

import 'announcer.dart';
import 'field_label.dart';
import 'app_theme.dart';
import 'i18n.dart';
import 'opds.dart';
import 'result_card.dart';
import 'scrolling_page.dart';
import 'sugamya.dart';
import 'sugamya_account.dart';
import 'sugamya_account_screen.dart';
import 'sugamya_credit.dart';
import 'text_direction.dart';

/// Sugamya Pustakalaya's start page: search, and ways to browse.
class SugamyaStartScreen extends StatefulWidget {
  const SugamyaStartScreen({super.key, required this.services});

  final SugamyaServices services;

  @override
  State<SugamyaStartScreen> createState() => _SugamyaStartScreenState();
}

class _SugamyaStartScreenState extends State<SugamyaStartScreen> {
  SugamyaAccountInfo? _account;

  SugamyaServices get services => widget.services;
  SugamyaClient get client => services.client;

  @override
  void initState() {
    super.initState();
    _refresh();
  }

  Future<void> _refresh() async {
    final account = await services.account.info();
    if (mounted) setState(() => _account = account);
  }

  /// Opens a screen; the account may have changed when the reader comes back.
  Future<void> _open(BuildContext context, Widget screen) async {
    await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => screen));
    await _refresh();
  }

  final _terms = TextEditingController();

  @override
  void dispose() {
    _terms.dispose();
    super.dispose();
  }

  void _search() {
    final terms = _terms.text.trim();
    if (terms.isEmpty) return;
    _open(context, SugamyaListScreen(services: services, title: t('Search results for {terms}', {'terms': terms}), query: SugamyaSearch(terms)));
  }

  /// One way to browse: an icon, its name and a line about it.
  Widget _tile(IconData icon, String name, String about, VoidCallback onTap) {
    final theme = Theme.of(context);
    return Card(
      clipBehavior: Clip.antiAlias,
      child: MergeSemantics(
        child: Semantics(
          button: true,
          child: InkWell(
            onTap: onTap,
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Icon(icon, size: 28, color: theme.colorScheme.primary),
                const SizedBox(height: 8),
                Text(name, style: theme.textTheme.titleMedium),
                const SizedBox(height: 2),
                Text(about, style: theme.textTheme.bodySmall!.copyWith(color: theme.colorScheme.onSurfaceVariant)),
              ]),
            ),
          ),
        ),
      ),
    );
  }

  /// The tiles side by side, or one to a row at large text sizes.
  Widget _tiles(List<Widget> tiles) {
    final across = MediaQuery.textScalerOf(context).scale(1) < 1.4 ? 2 : 1;
    return Column(children: [
      for (var i = 0; i < tiles.length; i += across)
        Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: IntrinsicHeight(
            child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              for (var j = i; j < i + across; j++) ...[
                if (j > i) const SizedBox(width: 12),
                Expanded(child: j < tiles.length ? tiles[j] : const SizedBox.shrink()),
              ],
            ]),
          ),
        ),
    ]);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        bottomNavigationBar: const SugamyaBottom(),
        appBar: AppBar(title: const Text(sugamyaName)),
        body: ScrollingPage(
          padding: const EdgeInsets.only(bottom: 24),
          children: [
            Padding(
              padding: const EdgeInsets.all(16),
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                TextField(
                  controller: _terms,
                  textInputAction: TextInputAction.search,
                  style: Theme.of(context).textTheme.titleMedium,
                  decoration: InputDecoration(
                    label: FieldLabel(t('Search by title or author'), controller: _terms),
                    border: const OutlineInputBorder(),
                    contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 18),
                    suffixIcon: IconButton(tooltip: t('Search'), icon: const Icon(Icons.search), onPressed: _search),
                  ),
                  onSubmitted: (_) => _search(),
                ),
                const SizedBox(height: 12),
                Text(t("India's accessible online library, from DAISY Forum of India. Search above, or browse below.")),
                const SizedBox(height: 20),
                Semantics(
                  header: true,
                  child: Text(t('Browse'),
                      style: Theme.of(context).textTheme.titleMedium!.copyWith(color: Theme.of(context).colorScheme.primary)),
                ),
                const SizedBox(height: 8),
                _tiles([
                _tile(Icons.category_outlined, t('Categories'), t('Books by subject'),
                    () => _open(context, SugamyaListScreen(services: services, title: t('Categories'), query: const SugamyaNames()))),
                _tile(Icons.school_outlined, t('School books by grade'), t('From pre-kindergarten upwards'),
                    () => _open(context, SugamyaListScreen(services: services, title: t('Grades'), query: const SugamyaNames(grades: true)))),
                _tile(Icons.description_outlined, t('Books by format'), t('DAISY audio, EPUB text, braille and the other formats'),
                    () => _open(context, SugamyaFormatsScreen(services: services))),
                _tile(Icons.translate, t('Books by language'), t('English, Hindi, Gujarati, Kannada and {count} more', {'count': sugamyaLanguages.length - 4}),
                    () => _open(context, SugamyaLanguagesScreen(services: services))),
                _tile(Icons.star_outline, t('Popular books'), t('Downloaded {times} times or more in the past year', {'times': sugamyaPopularTimes}),
                    () => _open(context, SugamyaListScreen(services: services, title: t('Popular books'), query: SugamyaPopular()))),
                _tile(Icons.schedule, t('Latest books'), t('Added in the last 15 days'),
                    () => _open(context, SugamyaListScreen(services: services, title: t('Latest books'), query: const SugamyaLatest()))),
                ]),
              ]),
            ),
            SettingsGroup(title: t('Your account'), children: [
            ListTile(
              title: Text(t('My download requests')),
              subtitle: Text(_account == null ? t('Sign in first') : t('Books you asked for, and downloading them')),
              onTap: () => _open(context, _account == null ? SugamyaSignInScreen(services: services) : SugamyaRequestsScreen(services: services)),
            ),
            ListTile(
              title: Text(_account == null ? t('Sign in') : t('Your account')),
              subtitle: Text(_account == null
                  ? t('With your Sugamya Pustakalaya user ID or email, to download books')
                  : t('Signed in as {name}', {'name': _account!.shownName})),
              onTap: () => _open(context, SugamyaSignInScreen(services: services)),
            ),
            ]),
          ],
        ),
      );
}

/// The formats Reader can open; choosing one lists the library's books in it.
class SugamyaFormatsScreen extends StatelessWidget {
  const SugamyaFormatsScreen({super.key, required this.services});

  final SugamyaServices services;

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(t('Books by format'))),
        bottomNavigationBar: const SugamyaBottom(),
        body: ListView(
          children: [
            Padding(padding: const EdgeInsets.all(16), child: Text(t("Choose a format to list the library's books in it."))),
            for (final format in sugamyaBrowseFormats)
              ListTile(
                title: Text(format.label),
                subtitle: Text(format.about),
                onTap: () => Navigator.of(context).push(MaterialPageRoute(
                  builder: (_) => SugamyaListScreen(services: services, title: t('{format} books', {'format': format.label}), query: SugamyaFormat(format.name)),
                )),
              ),
          ],
        ),
      );
}

/// The languages the library has books in; choosing one lists its books.
class SugamyaLanguagesScreen extends StatelessWidget {
  const SugamyaLanguagesScreen({super.key, required this.services});

  final SugamyaServices services;

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(t('Books by language'))),
        bottomNavigationBar: const SugamyaBottom(),
        body: ListView(
          children: [
            Padding(padding: const EdgeInsets.all(16), child: Text(t("Choose a language to list the library's books in it."))),
            for (final language in sugamyaLanguages)
              ListTile(
                title: Text(language.name),
                subtitle: Text(tp('About {count} book', 'About {count} books', language.books)),
                onTap: () => Navigator.of(context).push(MaterialPageRoute(
                  builder: (_) => SugamyaListScreen(
                      services: services, title: t('{language} books', {'language': language.name}), query: SugamyaLanguage(language.name)),
                )),
              ),
          ],
        ),
      );
}

/// Filtered lists read the library's lists this many books at a time.
const _filterBatch = 200;

/// A list of books, or of category or grade names, one page at a time.
class SugamyaListScreen extends StatefulWidget {
  const SugamyaListScreen({super.key, required this.services, required this.title, required this.query});

  final SugamyaServices services;
  SugamyaClient get client => services.client;
  final String title;
  final SugamyaQuery query;

  @override
  State<SugamyaListScreen> createState() => _SugamyaListScreenState();
}

class _SugamyaListScreenState extends State<SugamyaListScreen> {
  final _announcer = Announcer();
  final _books = <SugamyaBook>[];
  final _names = <String>[];
  int _page = 0;
  int _total = 0;
  bool _loading = true;
  String? _error;

  bool get _isNames => widget.query is SugamyaNames;

  /// A search within a format (SugamyaInFormat): where each of its searches has got to.
  late final _sources = [
    if (widget.query case final SugamyaInFormat q)
      for (final s in q.sources) (query: s, page: 0, done: false)
  ];
  final _seen = <String>{};
  bool get _moreInFormat => _sources.any((s) => !s.done);

  /// Filtered books (SugamyaFiltered): where each list it reads has got to; total -1 until known.
  late final _filterSources = [
    if (widget.query case final SugamyaFiltered q)
      for (final s in q.sources) (query: s, page: 0, total: -1)
  ];
  bool get _filterDone => _filterSources.every((x) => x.total >= 0 && x.page * _filterBatch >= x.total);

  /// Every book looked at so far (not only the ones shown), counted by language and by format,
  /// for the Filters lists.
  final _looked = <String>{};
  final _byLanguage = <String, int>{};
  final _byFormat = <String, int>{};
  int _noLanguage = 0;
  int _noFormat = 0;

  void _found(Iterable<SugamyaBook> books) {
    for (final book in books) {
      if (!_looked.add('${book.id}|${book.format}')) continue;
      if (book.language.isEmpty || book.language == sugamyaNotAvailable) {
        _noLanguage++;
      } else {
        _byLanguage.update(book.language, (n) => n + 1, ifAbsent: () => 1);
      }
      if (book.format.isEmpty || book.format == sugamyaNotAvailable) {
        _noFormat++;
      } else {
        final known = sugamyaBrowseFormats.where((f) => isInSugamyaFormat(book, f.name)).firstOrNull;
        _byFormat.update(known?.name ?? book.format, (n) => n + 1, ifAbsent: () => 1);
      }
    }
  }
  int get _count => _isNames ? _names.length : _books.length;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _announcer.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final page = _page + 1;
      final query = widget.query;
      if (query is SugamyaInFormat) {
        await _loadInFormat(query);
      } else if (query is SugamyaFiltered) {
        await _loadFiltered(query);
      } else if (query is SugamyaNames) {
        final result = await widget.client.names(query, page);
        _names.addAll(result.items);
        _total = result.total;
      } else {
        final result = await widget.client.books(query, page);
        _books.addAll(result.items);
        _total = result.total;
        _found(result.items);
        _fillFormats(result.items.where((b) => b.format.isEmpty).map((b) => b.id).toList());
      }
      _page = page;
      if (!mounted) return;
      setState(() => _loading = false);
      _announcer.say(
          context,
          _count == 0
              ? _emptyText
              : widget.query is SugamyaFiltered
                  ? _filterProgress
              : widget.query is SugamyaInFormat
                  ? _moreInFormat
                      ? tp('{title}: {count} book, more may follow', '{title}: {count} books, more may follow', _count, {'title': widget.title})
                      : tp('{title}: {count} book', '{title}: {count} books', _count, {'title': widget.title})
                  : _isNames
                      ? tp('{title}: {count} item', '{title}: {count} items', _total, {'title': widget.title})
                      : tp('{title}: {count} book', '{title}: {count} books', _total, {'title': widget.title}));
    } catch (e) {
      if (!mounted) return;
      final message = e is CatalogException ? e.message : t('Could not load the library: {error}', {'error': e});
      setState(() {
        _loading = false;
        if (_count == 0) _error = message;
      });
      if (_count > 0) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
      _announcer.say(context, message);
    }
  }

  /// Up to a page of matches, reading at most a few pages of each search, so a rare format doesn't
  /// mean many calls before anything shows. As on Windows (renderFormatSearch).
  Future<void> _loadInFormat(SugamyaInFormat query) async {
    var added = 0;
    for (var round = 0; round < 5 && added < sugamyaPageSize && _moreInFormat; round++) {
      for (var i = 0; i < _sources.length; i++) {
        final s = _sources[i];
        if (s.done) continue;
        final page = s.page + 1;
        final result = await widget.client.books(s.query, page);
        _sources[i] = (query: s.query, page: page, done: result.items.isEmpty || page * sugamyaPageSize >= result.total);
        for (final book in result.items.where((b) => isInSugamyaFormat(b, query.format))) {
          if (_seen.add('${book.id}|${book.format}')) {
            _books.add(book);
            added++;
          }
        }
      }
    }
  }

  /// Up to a page of matches, reading at most 5 batches of each list each time, one list after
  /// another. As on Windows (renderFiltered).
  Future<void> _loadFiltered(SugamyaFiltered query) async {
    var added = 0;
    for (var round = 0; round < 5 && added < sugamyaPageSize && !_filterDone; round++) {
      final i = _filterSources.indexWhere((x) => x.total < 0 || x.page * _filterBatch < x.total);
      final s = _filterSources[i];
      final page = s.page + 1;
      final result = await widget.client.books(s.query, page, limit: _filterBatch);
      _filterSources[i] = (query: s.query, page: page, total: result.items.isEmpty ? 0 : result.total);
      _found(result.items);
      for (final book in result.items.where(query.keep)) {
        if (_seen.add('${book.id}|${book.format}')) {
          _books.add(book);
          added++;
        }
      }
    }
  }

  String get _filterProgress {
    if (_filterDone) return tp('{count} book found.', '{count} books found.', _books.length);
    final read = _filterSources.fold(0, (n, x) => n + (x.total < 0 ? 0 : (x.page * _filterBatch).clamp(0, x.total)));
    final total = _filterSources.fold(0, (n, x) => n + (x.total < 0 ? 0 : x.total));
    return t('{count} found so far, after looking through {read} of {total} books. Choose More results to look further.',
        {'count': _books.length, 'read': read, 'total': total});
  }

  /// Filters: Languages and Formats, each a list of check boxes; Show books applies them. On a
  /// format's books the Languages list is made from the books loaded so far, and on a language's
  /// books the Formats list is, each with how many of those books it has; elsewhere both are.
  Future<void> _showFilters() async {
    final query = widget.query;
    final filtered = query is SugamyaFiltered ? query : null;
    // The list the filters narrow, when they narrow one (a search, a category, popular books…).
    final within = filtered != null ? filtered.within : (query is SugamyaFormat || query is SugamyaLanguage ? null : query);
    final withinTitle = filtered != null ? filtered.withinTitle : widget.title;
    final languages = <String>{
      if (query is SugamyaLanguage) query.name,
      ...?filtered?.languages,
    };
    final formats = <String>{
      if (query is SugamyaFormat) query.name,
      ...?filtered?.formats,
    };
    final sourcesAreFormats = filtered != null && filtered.within == null && filtered.sources.first is SugamyaFormat;
    final liveLanguages = within != null || query is SugamyaFormat || sourcesAreFormats;
    final liveFormats = within != null || query is SugamyaLanguage || (filtered != null && filtered.within == null && !sourcesAreFormats);
    final done = query is SugamyaFiltered ? _filterDone : _page * sugamyaPageSize >= _total;
    final where = done
        ? tp('in the {count} book in the list', 'in all {count} books in the list', _looked.length)
        : tp('in the {count} book loaded so far', 'in the {count} books loaded so far', _looked.length);
    List<({String value, String label})> options(Map<String, int> counts, String Function(String) name, Set<String> ticked) {
      final list = counts.entries.toList()..sort((a, b) => b.value.compareTo(a.value) != 0 ? b.value.compareTo(a.value) : name(a.key).compareTo(name(b.key)));
      return [
        for (final e in list) (value: e.key, label: tp('{name}, {count} book', '{name}, {count} books', e.value, {'name': name(e.key)})),
        // A ticked box is always listed, so it can be unticked.
        for (final v in ticked)
          if (!counts.containsKey(v)) (value: v, label: name(v)),
      ];
    }

    final languageOptions = liveLanguages
        ? options(_byLanguage, (v) => v, languages)
        : [for (final l in sugamyaLanguages) (value: l.name, label: l.name)];
    final formatOptions = liveFormats
        ? options(_byFormat, sugamyaFormatName, formats)
        : [for (final f in sugamyaBrowseFormats) (value: f.name, label: f.label)];
    final applied = await showModalBottomSheet<({List<String> languages, List<String> formats})>(
      context: context,
      isScrollControlled: true,
      builder: (context) => StatefulBuilder(
        builder: (context, setSheet) {
          Widget group(String title, List<({String value, String label})> list, Set<String> ticked, String note) => Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 16, 16, 4),
                    child: Semantics(header: true, child: Text(title, style: Theme.of(context).textTheme.titleMedium)),
                  ),
                  if (list.isEmpty) Padding(padding: const EdgeInsets.symmetric(horizontal: 16), child: Text(t('None found yet. Choose More results to look further.'))),
                  for (final o in list)
                    CheckboxListTile(
                      title: Text(o.label),
                      value: ticked.contains(o.value),
                      onChanged: (on) => setSheet(() => on == true ? ticked.add(o.value) : ticked.remove(o.value)),
                    ),
                  if (note.isNotEmpty) Padding(padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4), child: Text(note)),
                ],
              );
          return SafeArea(
            child: DraggableScrollableSheet(
              expand: false,
              initialChildSize: 0.8,
              builder: (context, controller) => ScrollingPage(
                controller: controller,
                children: [
                  group(
                      liveLanguages ? t('Languages {where}', {'where': where}) : t('Languages'),
                      languageOptions,
                      languages,
                      liveLanguages && _noLanguage > 0
                          ? tp("{count} book doesn't say its language.", "{count} books don't say their language.", _noLanguage)
                          : ''),
                  group(
                      liveFormats ? t('Formats {where}', {'where': where}) : t('Formats'),
                      formatOptions,
                      formats,
                      liveFormats && _noFormat > 0 ? tp("{count} book doesn't say its format.", "{count} books don't say their format.", _noFormat) : ''),
                  Padding(
                    padding: const EdgeInsets.all(16),
                    child: FilledButton(
                      onPressed: () => Navigator.pop(context, (languages: languages.toList(), formats: formats.toList())),
                      child: Text(t('Show books')),
                    ),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
    if (applied == null || !mounted) return;
    _apply(applied.languages, applied.formats, within, withinTitle);
  }

  /// Shows the books in these languages and formats, in place of this list.
  void _apply(List<String> chosenLanguages, List<String> chosenFormats, SugamyaQuery? within, String withinTitle) {
    void replace(String title, SugamyaQuery q) => Navigator.of(context)
        .pushReplacement(MaterialPageRoute<void>(builder: (_) => SugamyaListScreen(services: widget.services, title: title, query: q)));
    if (within != null) {
      // Within a list: nothing ticked shows the whole list again.
      if (chosenLanguages.isEmpty && chosenFormats.isEmpty) return replace(withinTitle, within);
      final q = SugamyaFiltered(languages: chosenLanguages, formats: chosenFormats, within: within, withinTitle: withinTitle);
      return replace(q.title, q);
    }
    if (chosenLanguages.isEmpty && chosenFormats.isEmpty) {
      _announcer.say(context, t('Tick at least one language or format.'));
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(t('Tick at least one language or format.'))));
      return;
    }
    // One language or one format alone is the library's own list, with its count.
    if (chosenLanguages.length == 1 && chosenFormats.isEmpty) {
      return replace(t('{language} books', {'language': chosenLanguages.first}), SugamyaLanguage(chosenLanguages.first));
    }
    if (chosenFormats.length == 1 && chosenLanguages.isEmpty) {
      return replace(t('{format} books', {'format': sugamyaFormatName(chosenFormats.first)}), SugamyaFormat(chosenFormats.first));
    }
    final q = SugamyaFiltered(languages: chosenLanguages, formats: chosenFormats);
    replace(q.title, q);
  }

  /// Search results leave out each book's format and language, and each format of a book is a
  /// separate entry, so the same title can appear more than once. Look each one up (a few at a
  /// time) and add its format and language, so the copies can be told apart.
  Future<void> _fillFormats(List<String> ids) async {
    final queue = [...ids];
    Future<void> worker() async {
      while (queue.isNotEmpty && mounted) {
        final id = queue.removeAt(0);
        try {
          final book = await widget.client.book(id);
          final i = _books.indexWhere((b) => b.id == id);
          if (book != null && i >= 0 && mounted) setState(() => _books[i] = book);
        } catch (_) {
          // The entry keeps what the search gave; the book's page still has every detail.
        }
      }
    }

    await Future.wait([worker(), worker(), worker(), worker()]);
  }

  String get _emptyText => switch (widget.query) {
        SugamyaLatest() => t('No books were added in the last 15 days.'),
        SugamyaFiltered() => _filterDone ? t('The library has no books that match these filters.') : _filterProgress,
        SugamyaInFormat(:final label, :final terms) => _moreInFormat
            ? t('No {format} books found for {terms} yet. Choose More results to look further.', {'format': label, 'terms': terms})
            : t('No {format} books found for {terms}. The search looks in titles and authors.', {'format': label, 'terms': terms}),
        _ => t('Nothing found.'),
      };

  /// "Search DAISY audio books by title or author": a search within the format on screen.
  Future<void> _searchInFormat(String format, String label) async {
    final controller = TextEditingController();
    final terms = await showDialog<String>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(t('Search {format} books', {'format': label})),
        content: TextField(
          controller: controller,
          autofocus: true,
          textInputAction: TextInputAction.search,
          decoration: InputDecoration(label: FieldLabel(t('Title or author'), controller: controller)),
          onSubmitted: (v) => Navigator.pop(context, v),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: Text(t('Cancel'))),
          TextButton(onPressed: () => Navigator.pop(context, controller.text), child: Text(t('Search'))),
        ],
      ),
    );
    if (terms == null || terms.trim().isEmpty || !mounted) return;
    _open(SugamyaListScreen(
      services: widget.services,
      title: t('{format} books: {terms}', {'format': label, 'terms': terms.trim()}),
      query: SugamyaInFormat(format: format, label: label, terms: terms.trim()),
    ));
  }

  void _open(Widget screen) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => screen));

  @override
  Widget build(BuildContext context) {
    final query = widget.query;
    final more = query is SugamyaInFormat
        ? _moreInFormat
        : query is SugamyaFiltered
            ? !_filterDone
            : _page * sugamyaPageSize < _total;
    final filters = query is SugamyaFiltered ? [...query.languages, ...query.formats.map(sugamyaFormatName)] : const <String>[];
    final format = query is SugamyaFormat ? sugamyaBrowseFormats.where((f) => f.name == query.name).firstOrNull : null;
    // Each filter that is on, to take off with a tap.
    final chips = query is SugamyaFiltered
        ? Padding(
            padding: const EdgeInsets.fromLTRB(12, 0, 12, 8),
            child: Wrap(spacing: 8, children: [
              for (final name in query.languages)
                RemovableFilter(name: name, onRemove: () => _apply(query.languages.where((l) => l != name).toList(), query.formats, query.within, query.withinTitle)),
              for (final name in query.formats)
                RemovableFilter(
                    name: sugamyaFormatName(name),
                    onRemove: () => _apply(query.languages, query.formats.where((f) => f != name).toList(), query.within, query.withinTitle)),
            ]),
          )
        : null;
    return Scaffold(
      appBar: AppBar(
        title: Text(widget.title, overflow: TextOverflow.ellipsis),
        actions: [
          if (format != null)
            IconButton(
              tooltip: t('Search {format} books by title or author', {'format': format.label}),
              icon: const Icon(Icons.search),
              onPressed: () => _searchInFormat(format.name, format.label),
            ),
          if (!_isNames && query is! SugamyaInFormat)
            IconButton(
              tooltip: filters.isEmpty ? t('Filters') : t('Filters: {filters}', {'filters': filters.join(', ')}),
              icon: const Icon(Icons.filter_list),
              onPressed: _loading && _count == 0 ? null : _showFilters,
            ),
        ],
      ),
      bottomNavigationBar: SugamyaBottom(children: [AnnouncementRegion(announcer: _announcer)]),
      body: _error != null
          ? ErrorPanel(message: _error!, retryLabel: t('Try again'), onRetry: _load)
          : _count == 0
              ? Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  ?chips,
                  Expanded(
                    child: Center(
                      child: _loading
                          ? CircularProgressIndicator(semanticsLabel: t('Loading'))
                          : SingleChildScrollView(padding: const EdgeInsets.all(24), child: Text(_emptyText, textAlign: TextAlign.center)),
                    ),
                  ),
                ])
              : ListView.builder(
                  padding: const EdgeInsets.symmetric(vertical: 12),
                  itemCount: 1 + _count + (more ? 1 : 0),
                  itemBuilder: (context, row) {
                    if (row == 0) return chips ?? const SizedBox.shrink();
                    final i = row - 1;
                    if (i == _count) {
                      return ListTile(
                        title: Text(_loading ? t('Loading more…') : t('More results')),
                        onTap: _loading ? null : _load,
                      );
                    }
                    if (_isNames) {
                      final name = _names[i];
                      final grades = (widget.query as SugamyaNames).grades;
                      return ListTile(
                        title: Text(name),
                        onTap: () => _open(SugamyaListScreen(
                            services: widget.services, title: name, query: SugamyaIn(name, grade: grades))),
                      );
                    }
                    final book = _books[i];
                    String known(String value) => value == sugamyaNotAvailable ? '' : value;
                    final mine = widget.services.inMyBooks(book.title) ? t('In My books') : '';
                    return ResultCard(
                      title: book.title,
                      spoken: [book.detail, known(book.size), mine].where((s) => s.isNotEmpty).join('. '),
                      author: book.author == sugamyaNotAvailable ? t('Author not available') : book.author,
                      badges: [
                        if (known(book.format).isNotEmpty) sugamyaFormatLabel(book.format),
                        if (known(book.language).isNotEmpty) book.language,
                        if (known(book.size).isNotEmpty) book.size,
                      ],
                      state: mine,
                      good: true,
                      onTap: () => _open(SugamyaBookScreen(services: widget.services, id: book.id, title: book.title)),
                    );
                  },
                ),
    );
  }
}

/// One book's details.
class SugamyaBookScreen extends StatefulWidget {
  const SugamyaBookScreen({super.key, required this.services, required this.id, required this.title});

  final SugamyaServices services;
  SugamyaClient get client => services.client;
  final String id;
  final String title;

  @override
  State<SugamyaBookScreen> createState() => _SugamyaBookScreenState();
}

class _SugamyaBookScreenState extends State<SugamyaBookScreen> {
  SugamyaBook? _book;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _error = null);
    try {
      final book = await widget.client.book(widget.id);
      if (!mounted) return;
      setState(() {
        _book = book;
        if (book == null) _error = t('This book could not be found in Sugamya Pustakalaya.');
      });
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = e is CatalogException ? e.message : t('Could not load the book: {error}', {'error': e}));
    }
  }

  @override
  Widget build(BuildContext context) {
    final book = _book;
    return Scaffold(
      appBar: AppBar(title: Text(book?.title ?? widget.title, overflow: TextOverflow.ellipsis)),
      bottomNavigationBar: const SugamyaBottom(),
      body: _error != null
          ? ErrorPanel(message: _error!, retryLabel: t('Try again'), onRetry: _load)
          : book == null
              ? Center(child: CircularProgressIndicator(semanticsLabel: t('Loading')))
              : ScrollingPage(
                  padding: const EdgeInsets.all(16),
                  children: [
                    Semantics(header: true, child: BookText(book.title, style: Theme.of(context).textTheme.headlineSmall)),
                    for (final line in [
                      if (book.author.isNotEmpty) book.byLine,
                      if (book.publisher.isNotEmpty) t('Publisher: {publisher}', {'publisher': sugamyaValue(book.publisher)}),
                      if (book.language.isNotEmpty) t('Language: {language}', {'language': sugamyaValue(book.language)}),
                      if (book.format == sugamyaNotAvailable)
                        t('Format: {format}', {'format': t('Not available')})
                      else if (book.format.isNotEmpty)
                        sugamyaFormatReadable(book.format)
                            ? t('Format: {format}. AbleRead can open this format.', {'format': sugamyaFormatLabel(book.format)})
                            : t("Format: {format}. AbleRead can't open this format.", {'format': sugamyaFormatLabel(book.format)}),
                      if (book.size.isNotEmpty) t('Size: {size}', {'size': sugamyaValue(book.size)}),
                      if (book.isbn.isNotEmpty) t('ISBN: {isbn}', {'isbn': sugamyaValue(book.isbn)}),
                      if (book.synopsis.isNotEmpty) book.synopsis,
                    ])
                      Padding(padding: const EdgeInsets.only(top: 12), child: Text(line)),
                    const SizedBox(height: 16),
                    SugamyaRequestPart(services: widget.services, id: book.id, title: book.title, format: book.format),
                  ],
                ),
    );
  }
}
