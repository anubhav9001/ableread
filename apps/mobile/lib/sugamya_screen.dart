import 'package:flutter/material.dart';

import 'announcer.dart';
import 'i18n.dart';
import 'opds.dart';
import 'sugamya.dart';
import 'sugamya_account.dart';
import 'sugamya_account_screen.dart';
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

  Future<void> _search(BuildContext context) async {
    final controller = TextEditingController();
    final terms = await showDialog<String>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(t('Search Sugamya Pustakalaya')),
        content: TextField(
          controller: controller,
          autofocus: true,
          textInputAction: TextInputAction.search,
          decoration: InputDecoration(labelText: t('Title or author')),
          onSubmitted: (v) => Navigator.pop(context, v),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: Text(t('Cancel'))),
          TextButton(onPressed: () => Navigator.pop(context, controller.text), child: Text(t('Search'))),
        ],
      ),
    );
    if (terms == null || terms.trim().isEmpty || !context.mounted) return;
    _open(context, SugamyaListScreen(services: services, title: t('Search results for {terms}', {'terms': terms.trim()}), query: SugamyaSearch(terms)));
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(
          title: const Text(sugamyaName),
          actions: [
            IconButton(tooltip: t('Search Sugamya Pustakalaya'), icon: const Icon(Icons.search), onPressed: () => _search(context)),
          ],
        ),
        body: ListView(
          children: [
            Padding(
              padding: const EdgeInsets.all(16),
              child: Text(t("India's accessible online library, from DAISY Forum of India. "
                  'Search by title or author with the Search button, or browse below.')),
            ),
            ListTile(
              title: Text(t('Search by title or author')),
              leading: const Icon(Icons.search),
              onTap: () => _search(context),
            ),
            ListTile(
              title: Text(t('Categories')),
              subtitle: Text(t('Books by subject')),
              onTap: () => _open(context, SugamyaListScreen(services: services, title: t('Categories'), query: const SugamyaNames())),
            ),
            ListTile(
              title: Text(t('School books by grade')),
              subtitle: Text(t('From pre-kindergarten upwards')),
              onTap: () =>
                  _open(context, SugamyaListScreen(services: services, title: t('Grades'), query: const SugamyaNames(grades: true))),
            ),
            ListTile(
              title: Text(t('Books by format')),
              subtitle: Text(t('DAISY audio, EPUB text, braille and the other formats')),
              onTap: () => _open(context, SugamyaFormatsScreen(services: services)),
            ),
            ListTile(
              title: Text(t('Popular books')),
              subtitle: Text(t('Downloaded {times} times or more in the past year', {'times': sugamyaPopularTimes})),
              onTap: () => _open(context, SugamyaListScreen(services: services, title: t('Popular books'), query: SugamyaPopular())),
            ),
            ListTile(
              title: Text(t('Latest books')),
              subtitle: Text(t('Added in the last 15 days')),
              onTap: () => _open(context, SugamyaListScreen(services: services, title: t('Latest books'), query: const SugamyaLatest())),
            ),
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
      } else if (query is SugamyaNames) {
        final result = await widget.client.names(query, page);
        _names.addAll(result.items);
        _total = result.total;
      } else {
        final result = await widget.client.books(query, page);
        _books.addAll(result.items);
        _total = result.total;
        _fillFormats(result.items.where((b) => b.format.isEmpty).map((b) => b.id).toList());
      }
      _page = page;
      if (!mounted) return;
      setState(() => _loading = false);
      _announcer.say(
          context,
          _count == 0
              ? _emptyText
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
          decoration: InputDecoration(labelText: t('Title or author')),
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
    final more = query is SugamyaInFormat ? _moreInFormat : _page * sugamyaPageSize < _total;
    final format = query is SugamyaFormat ? sugamyaBrowseFormats.where((f) => f.name == query.name).firstOrNull : null;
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
        ],
      ),
      bottomNavigationBar: SafeArea(child: AnnouncementRegion(announcer: _announcer)),
      body: _error != null
          ? Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(mainAxisSize: MainAxisSize.min, children: [
                  Text(_error!, textAlign: TextAlign.center),
                  const SizedBox(height: 16),
                  FilledButton.icon(onPressed: _load, icon: const Icon(Icons.refresh), label: Text(t('Try again'))),
                ]),
              ),
            )
          : _count == 0
              ? Center(child: _loading ? CircularProgressIndicator(semanticsLabel: t('Loading')) : Text(_emptyText))
              : ListView.builder(
                  itemCount: _count + (more ? 1 : 0),
                  itemBuilder: (context, i) {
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
                    return ListTile(
                      title: BookText(book.title),
                      subtitle: book.detail.isEmpty ? null : Text(book.detail, maxLines: 2, overflow: TextOverflow.ellipsis),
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
      body: _error != null
          ? Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(mainAxisSize: MainAxisSize.min, children: [
                  Text(_error!, textAlign: TextAlign.center),
                  const SizedBox(height: 16),
                  FilledButton.icon(onPressed: _load, icon: const Icon(Icons.refresh), label: Text(t('Try again'))),
                ]),
              ),
            )
          : book == null
              ? Center(child: CircularProgressIndicator(semanticsLabel: t('Loading')))
              : ListView(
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
