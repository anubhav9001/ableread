import 'dart:async';
import 'dart:io';
import 'dart:ui';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';

import 'app_log.dart';
import 'field_label.dart';
import 'book_server.dart';
import 'app_theme.dart';
import 'book_store.dart';
import 'catalog_screen.dart';
import 'help_screen.dart';
import 'my_books.dart';
import 'i18n.dart';
import 'opds.dart';
import 'playback_service.dart';
import 'reader_screen.dart';
import 'scrolling_page.dart';
import 'settings.dart';
import 'sugamya.dart';
import 'sugamya_account.dart';
import 'sugamya_account_screen.dart';
import 'sugamya_screen.dart';
import 'text_direction.dart';
import 'user_guide.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await AppLog.init();
  // Every error goes to the tester log as well.
  final showError = FlutterError.onError;
  FlutterError.onError = (details) {
    AppLog.error('flutter', details.exception, details.stack);
    showError?.call(details);
  };
  PlatformDispatcher.instance.onError = (error, stack) {
    AppLog.error('app', error, stack);
    return false;
  };
  final docs = await getApplicationDocumentsDirectory();
  final store = await BookStore.open(Directory(p.join(docs.path, 'books')));
  final server = BookServer(
    booksRoot: store.root.path,
    loadAsset: (asset) async => (await rootBundle.load(asset)).buffer.asUint8List(),
  );
  await server.start();
  setUpUserGuide(store, server);
  // The language first, so the notification channel is named in it.
  await initLanguage();
  await initTheme();
  await startPlaybackService();
  runApp(ReaderApp(store: store, server: server));
}

class ReaderApp extends StatelessWidget {
  const ReaderApp({super.key, required this.store, required this.server});

  final BookStore store;
  final BookServer server;

  @override
  Widget build(BuildContext context) {
    // Rebuilt when the app's language changes (Settings, App language; issue #27).
    return ValueListenableBuilder<String>(
      valueListenable: appLanguage,
      builder: (context, code, _) {
        // Material's own words (Back, OK) in the language if Flutter has them, else English.
        final locale = Locale.fromSubtags(languageCode: code.split('-').first);
        final material = GlobalMaterialLocalizations.delegate.isSupported(locale) ? locale : const Locale('en');
        return ValueListenableBuilder<ThemeMode>(
          valueListenable: appThemeMode,
          builder: (context, mode, _) => MaterialApp(
            key: ValueKey(code),
            themeMode: mode,
            title: t('AbleRead'),
            theme: appTheme(Brightness.light),
            darkTheme: appTheme(Brightness.dark),
            scrollBehavior: const AppScrollBehavior(),
            locale: material,
            supportedLocales: {const Locale('en'), material}.toList(),
            localizationsDelegates: GlobalMaterialLocalizations.delegates,
            // Right-to-left app languages (Urdu, Arabic) even where Material has no words for them.
            builder: (context, child) =>
                Directionality(textDirection: isRtlLanguage ? TextDirection.rtl : TextDirection.ltr, child: child!),
            home: LibraryScreen(store: store, server: server),
          ),
        );
      },
    );
  }
}

class LibraryScreen extends StatefulWidget {
  const LibraryScreen({super.key, required this.store, required this.server});

  final BookStore store;
  final BookServer server;

  @override
  State<LibraryScreen> createState() => _LibraryScreenState();
}

class _LibraryScreenState extends State<LibraryScreen> {
  final _catalogClient = CatalogClient();
  final _sugamyaAccount = SugamyaAccount();
  bool _importing = false;

  /// Search, sort, filters and view (null until loaded).
  Shelf? _shelf;
  final _search = TextEditingController();
  final _searchFocus = FocusNode();

  /// Before another screen or menu opens: otherwise coming back puts the keyboard up again over the books.
  void _leaveSearch() => _searchFocus.unfocus();

  Timer? _searchTimer;

  /// How many books are shown, for TalkBack: changed after a search pauses or a filter changes, not each letter.
  String _count = '';

  /// The sample book that comes with the app (assets/web/samples, from the web build).
  static const _sampleAsset = 'assets/web/samples/sample-daisy202.zip';
  bool _hasSample = false;

  @override
  void initState() {
    super.initState();
    widget.store.findKinds().then((found) {
      if (found && mounted) setState(() {});
    });
    Shelf.load().then((shelf) {
      if (!mounted) return;
      _search.text = shelf.search;
      setState(() => _shelf = shelf);
      _updateCount();
    });
    rootBundle.load(_sampleAsset).then((_) {
      if (mounted) setState(() => _hasSample = true);
    }, onError: (_) {});
    // Settings can ask to go straight back into the last book read, if the app was closed in it.
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      final id = (await AppSettings.load()).bookAtStart;
      if (!mounted || id == null) return;
      final book = widget.store.books.where((b) => b.id == id).firstOrNull;
      if (book != null) await _open(book);
    });
  }

  @override
  void dispose() {
    _searchTimer?.cancel();
    _search.dispose();
    _searchFocus.dispose();
    _catalogClient.close();
    super.dispose();
  }

  /// The screen shown: My books, Libraries or Settings (the bar at the bottom).
  int _tab = 0;
  AppSettings? _settings;

  /// The Sugamya Pustakalaya account, for its card.
  SugamyaAccountInfo? _account;

  Future<void> _showTab(int tab) async {
    _leaveSearch();
    // Loaded again each time: the reader and its Settings may have changed them.
    if (tab == 2) _settings = await AppSettings.load();
    if (!mounted) return;
    setState(() => _tab = tab);
    if (tab == 0) _updateCount();
    if (tab == 1) {
      // After the screen is shown: reading the phone's secure storage can be slow, or fail.
      final account = await _sugamyaAccount.info().catchError((_) => null);
      if (mounted) setState(() => _account = account);
    }
  }

  void _browseOnline() => _showTab(1);

  /// Online libraries: a choice of Sugamya Pustakalaya or Project Gutenberg.
  Widget _libraries() {
    final catalog = builtInCatalogs.first;
    Future<void> open(Widget screen) async {
      await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => screen));
      if (mounted) await _showTab(_tab);
    }

    return Scaffold(
      appBar: AppBar(title: Text(t('Online libraries'))),
      body: ScrollingPage(
        padding: const EdgeInsets.all(16),
        children: [
          _libraryCard(
            const Color(0xFF7A1F3D),
            sugamyaName,
            t("India's accessible library, from DAISY Forum of India"),
            () => open(SugamyaStartScreen(
                services: SugamyaServices(
                    client: SugamyaClient(_catalogClient), account: _sugamyaAccount, store: widget.store, onBook: _open))),
            state: _account == null ? t('Not signed in') : t('Signed in as {name}', {'name': _account!.shownName}),
          ),
          _libraryCard(
            const Color(0xFF1E5631),
            catalog.name,
            t('Free classics; download and open in one step'),
            () => open(CatalogScreen(
              catalog: catalog,
              url: catalog.url,
              client: _catalogClient,
              store: widget.store,
              onBook: _open,
            )),
          ),
        ],
      ),
    );
  }

  /// A library: its name on a band of its colour, then a line about it.
  Widget _libraryCard(Color colour, String name, String about, VoidCallback onTap, {String? state}) {
    final text = Theme.of(context).textTheme;
    return Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: Card(
        clipBehavior: Clip.antiAlias,
        child: MergeSemantics(
          child: Semantics(
            button: true,
            child: InkWell(
              onTap: onTap,
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Ink(
                  color: colour,
                  padding: const EdgeInsets.all(16),
                  child: Row(children: [
                    const Icon(Icons.local_library_outlined, color: Colors.white),
                    const SizedBox(width: 12),
                    Expanded(child: Text(name, style: text.titleMedium!.copyWith(color: Colors.white))),
                  ]),
                ),
                Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(about),
                    if (state != null) ...[const SizedBox(height: 6), Text(state, style: text.bodySmall)],
                  ]),
                ),
              ]),
            ),
          ),
        ),
      ),
    );
  }

  /// Adds the sample book (text and recorded audio) to My books and opens it.
  Future<void> _addSample() async {
    setState(() => _importing = true);
    try {
      final data = await rootBundle.load(_sampleAsset);
      final file = File(p.join((await getTemporaryDirectory()).path, 'sample-daisy202.zip'));
      await file.writeAsBytes(data.buffer.asUint8List(data.offsetInBytes, data.lengthInBytes));
      final book = await widget.store.import(file.path, 'sample-daisy202.zip');
      await file.delete();
      if (!mounted) return;
      setState(() {});
      await _open(book);
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(t('Could not add the sample book: {error}', {'error': e}))));
    } finally {
      if (mounted) setState(() => _importing = false);
    }
  }

  /// One place a book can come from: an icon, its name and a line about it, on a card.
  Widget _startCard(IconData icon, String name, String about, VoidCallback? onTap, {bool main = false}) {
    final scheme = Theme.of(context).colorScheme;
    final text = Theme.of(context).textTheme;
    final ink = main ? scheme.onPrimary : scheme.onSurface;
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Card(
        color: main ? scheme.primary : null,
        clipBehavior: Clip.antiAlias,
        child: MergeSemantics(
          child: Semantics(
            button: true,
            enabled: onTap != null,
            child: InkWell(
              onTap: onTap,
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Row(children: [
                  Icon(icon, size: 32, color: main ? ink : scheme.primary),
                  const SizedBox(width: 16),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(name, style: text.titleMedium!.copyWith(color: ink)),
                      const SizedBox(height: 2),
                      Text(about, style: text.bodySmall!.copyWith(color: main ? ink : scheme.onSurfaceVariant)),
                    ]),
                  ),
                ]),
              ),
            ),
          ),
        ),
      ),
    );
  }

  /// With no books yet: the app's name, and where a book can come from.
  Widget _emptyLibrary() => Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 420),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Center(
                  child: ExcludeSemantics(
                    child: ClipRRect(borderRadius: BorderRadius.circular(16), child: Image.asset('assets/brand/logo.png', width: 80, height: 80)),
                  ),
                ),
                const SizedBox(height: 12),
                // The product's name: the same in every language.
                Text('AbleRead by Saksham', textAlign: TextAlign.center, style: Theme.of(context).textTheme.titleLarge),
                const SizedBox(height: 20),
                Semantics(
                  header: true,
                  child: Text(t('Start reading'), textAlign: TextAlign.center, style: Theme.of(context).textTheme.headlineSmall),
                ),
                const SizedBox(height: 8),
                Text(t('You have no books yet. Choose where your book comes from.'), textAlign: TextAlign.center),
                const SizedBox(height: 24),
                _startCard(Icons.file_open_outlined, t('Add a book from this phone'), t('EPUB, DAISY or eBraille'), _importing ? null : _addBook),
                _startCard(Icons.public, t('Find a book in an online library'), t('Sugamya Pustakalaya or Project Gutenberg'), _browseOnline,
                    main: true),
                if (_hasSample)
                  _startCard(Icons.auto_stories_outlined, t('Try a sample book'), t('A short book with text and recorded audio'),
                      _importing ? null : _addSample),
              ],
            ),
          ),
        ),
      );

  Future<void> _addBook() async {
    final file = await FilePicker.pickFile(dialogTitle: t('Choose an EPUB, eBraille or zipped DAISY book'));
    if (file?.path == null) return;
    setState(() => _importing = true);
    try {
      final book = await widget.store.import(file!.path!, file.name, onCopy: (mine) => askAboutCopy(context, mine));
      if (!mounted) return;
      setState(() {});
      await _open(book);
    } on AddCancelled {
      return;
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(t('Could not add the book: {error}', {'error': e}))));
    } finally {
      if (mounted) setState(() => _importing = false);
    }
  }

  Future<void> _open(StoredBook book) async {
    _leaveSearch();
    AppLog.info('book', 'Opening "${book.title}"');
    (await AppSettings.load())
      ..lastBookId = book.id
      ..inBook = true;
    if (!mounted) return;
    await Navigator.of(context).push(MaterialPageRoute<void>(
      builder: (_) => ReaderScreen(store: widget.store, server: widget.server, book: book),
    ));
    if (mounted) _updateCount();
  }

  Future<void> _remove(StoredBook book) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(t('Remove book?')),
        content: Text(t('"{title}" will be deleted from this phone.', {'title': book.title})),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: Text(t('Cancel'))),
          FilledButton(
            style: FilledButton.styleFrom(
                backgroundColor: Theme.of(context).colorScheme.error, foregroundColor: Theme.of(context).colorScheme.onError),
            onPressed: () => Navigator.pop(context, true),
            child: Text(t('Remove')),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    await widget.store.remove(book.id);
    if (mounted) _updateCount();
  }

  void _updateCount() {
    final shelf = _shelf;
    if (shelf == null) return;
    setState(() => _count = shownText(shelf.apply(widget.store.books).length, widget.store.books.length));
  }

  void _shelfChanged() {
    unawaited(_shelf!.save());
    _updateCount();
  }

  Future<void> _sortAndFilter() async {
    _leaveSearch();
    await showSortAndFilter(context, _shelf!, widget.store.books, _shelfChanged);
    if (mounted) setState(() {});
  }

  Future<void> _tags(StoredBook book) async {
    final tags = await editTags(context, book, widget.store.books);
    if (tags == null) return;
    book.tags = {for (final t in tags) t.trim()}.where((t) => t.isNotEmpty).toList();
    await widget.store.save();
    _updateCount();
  }

  Future<void> _toggleFinished(StoredBook book) async {
    book.finished = !book.finished;
    await widget.store.save();
    _updateCount();
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text(book.finished
            ? t('{title} marked as finished.', {'title': book.title})
            : t('{title} marked as not finished.', {'title': book.title}))));
  }

  /// A book's options: details, tags, finished, remove.
  Widget _bookMenu(StoredBook book) => PopupMenuButton<String>(
        tooltip: t('More options for {title}', {'title': book.title}),
        onOpened: _leaveSearch,
        onSelected: (choice) => switch (choice) {
          'details' => Navigator.of(context).push(MaterialPageRoute<void>(builder: (context) => bookDetailsScreen(context, widget.store, book))),
          'tags' => _tags(book),
          'finished' => _toggleFinished(book),
          _ => _remove(book),
        },
        itemBuilder: (_) => [
          PopupMenuItem(value: 'details', child: Text(t('Book details'))),
          PopupMenuItem(value: 'tags', child: Text(t('Tags…'))),
          PopupMenuItem(value: 'finished', child: Text(book.finished ? t('Mark as not finished') : t('Mark as finished'))),
          PopupMenuItem(value: 'remove', child: Text(t('Remove from phone'))),
        ],
      );

  /// The search box, Sort and filter, and List or grid, above the books.
  Widget _controls(Shelf shelf) => Padding(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // No hintText: TalkBack would read it as well as the name.
            TextField(
              controller: _search,
              focusNode: _searchFocus,
              textInputAction: TextInputAction.search,
              decoration: InputDecoration(
                label: FieldLabel(t('Search My books'), controller: _search),
                prefixIcon: const Icon(Icons.search),
                border: const OutlineInputBorder(),
                suffixIcon: _search.text.isEmpty
                    ? null
                    : IconButton(
                        tooltip: t('Clear search'),
                        icon: const Icon(Icons.clear),
                        onPressed: () {
                          _search.clear();
                          setState(() => shelf.search = '');
                          _shelfChanged();
                        },
                      ),
              ),
              onChanged: (text) {
                setState(() => shelf.search = text);
                _searchTimer?.cancel();
                // The count is said once typing pauses, not after every letter.
                _searchTimer = Timer(const Duration(milliseconds: 600), _shelfChanged);
              },
            ),
            // Wraps at large text sizes rather than running off the screen.
            Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                TextButton.icon(
                  onPressed: _sortAndFilter,
                  icon: const Icon(Icons.filter_list),
                  label: Text(shelf.filters == 0
                      ? t('Sort and filter')
                      : tp('Sort and filter, {count} filter on', 'Sort and filter, {count} filters on', shelf.filters)),
                ),
                IconButton(
                  tooltip: shelf.grid ? t('Show as list') : t('Show as grid with covers'),
                  icon: Icon(shelf.grid ? Icons.view_list : Icons.grid_view),
                  onPressed: () {
                    setState(() => shelf.grid = !shelf.grid);
                    unawaited(shelf.save());
                  },
                ),
              ],
            ),
            ShelfChips(shelf: shelf, onChanged: _shelfChanged),
            const SizedBox(height: 4),
            Semantics(liveRegion: true, child: Text(_count, style: Theme.of(context).textTheme.bodySmall)),
          ],
        ),
      );

  /// With room under the last book, so Add book never covers it.
  static const _booksPadding = EdgeInsets.fromLTRB(12, 12, 12, 96);

  /// The books, without [reading]: the one shown under Continue reading.
  Widget _books(Shelf shelf, StoredBook? reading) {
    final shown = shelf.apply(widget.store.books).where((b) => b != reading).toList();
    // The only book is above: just the room for Add book.
    if (shown.isEmpty && reading != null) return SliverToBoxAdapter(child: SizedBox(height: _booksPadding.bottom));
    if (shown.isEmpty) {
      return SliverPadding(
        padding: const EdgeInsets.all(24),
        sliver: SliverToBoxAdapter(
          child: NoBooksMatch(onClear: () {
            _searchTimer?.cancel();
            _search.clear();
            setState(shelf.clear);
            _shelfChanged();
          }),
        ),
      );
    }
    if (shelf.grid) {
      return SliverPadding(
        padding: _booksPadding,
        sliver: SliverGrid.builder(
        gridDelegate: SliverGridDelegateWithMaxCrossAxisExtent(
          maxCrossAxisExtent: MediaQuery.textScalerOf(context).scale(1) < 1.6 ? 180 : 420,
          // The cover, and room for the title, format and progress at the reader's text size.
          mainAxisExtent: 200 + MediaQuery.textScalerOf(context).scale(14) * 10,
          mainAxisSpacing: 8,
          crossAxisSpacing: 8,
        ),
        itemCount: shown.length,
        itemBuilder: (context, i) =>
            BookCard(store: widget.store, book: shown[i], onOpen: () => _open(shown[i]), menu: _bookMenu(shown[i])),
      ));
    }
    return SliverPadding(
      padding: _booksPadding,
      sliver: SliverList.builder(
      itemCount: shown.length,
      itemBuilder: (context, i) {
        final book = shown[i];
        final detail = bookDetailLine(book);
        return Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: Card(
            clipBehavior: Clip.antiAlias,
            child: ListTile(
              contentPadding: const EdgeInsetsDirectional.only(start: 12, end: 4, top: 4, bottom: 4),
              leading: BookCover(store: widget.store, book: book, width: 48, height: 68),
              title: BookText(book.title, style: Theme.of(context).textTheme.titleMedium),
              subtitle: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                if (detail.isNotEmpty) Text(detail),
                if (bookStateText(book).isNotEmpty) ...[const SizedBox(height: 6), BookProgress(book: book)],
              ]),
              onTap: () => _open(book),
              trailing: _bookMenu(book),
            ),
          ),
        );
      },
    ));
  }

  /// Three screens, with their bar at the bottom. Back goes to My books, then out of the app.
  @override
  Widget build(BuildContext context) => PopScope(
        canPop: _tab == 0,
        onPopInvokedWithResult: (popped, _) {
          if (!popped) _showTab(0);
        },
        child: Scaffold(
          body: IndexedStack(index: _tab, sizing: StackFit.expand, children: [
            _myBooks(),
            // Each scrolls by itself: My books, still there behind them, has this screen's own scrolling.
            _tab == 1 ? PrimaryScrollController.none(child: _libraries()) : const SizedBox.shrink(),
            if (_settings case final settings? when _tab == 2)
              PrimaryScrollController.none(child: SettingsScreen(settings: settings))
            else
              const SizedBox.shrink(),
          ]),
          bottomNavigationBar: NavigationBar(
            selectedIndex: _tab,
            onDestinationSelected: _showTab,
            destinations: [
              NavigationDestination(icon: const Icon(Icons.menu_book_outlined), selectedIcon: const Icon(Icons.menu_book), label: t('My books')),
              NavigationDestination(icon: const Icon(Icons.public), label: t('Libraries')),
              NavigationDestination(icon: const Icon(Icons.settings_outlined), selectedIcon: const Icon(Icons.settings), label: t('Settings')),
            ],
          ),
        ),
      );

  Widget _myBooks() {
    final books = widget.store.books;
    final shelf = _shelf;
    final reading = shelf == null ? null : bookToContinue(shelf, books);
    return Scaffold(
      appBar: AppBar(
        title: Text(t('My books')),
        actions: [
          PopupMenuButton<String>(
            tooltip: t('Help'),
            icon: const Icon(Icons.help_outline),
            onOpened: _leaveSearch,
            onSelected: (choice) => choice == 'guide'
                ? openUserGuide(context)
                : Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const HelpScreen())),
            itemBuilder: (_) => [
              PopupMenuItem(value: 'guide', child: Text(t('User guide'))),
              PopupMenuItem(value: 'commands', child: Text(t('Reading commands'))),
            ],
          ),
        ],
      ),
      body: books.isEmpty
          ? _emptyLibrary()
          : shelf == null
              ? const SizedBox.shrink()
              // All one page to scroll, so large text leaves room for the books.
              : CustomScrollView(slivers: [
                  SliverToBoxAdapter(child: _controls(shelf)),
                  if (reading != null) ...[
                    SliverPadding(
                      padding: const EdgeInsets.fromLTRB(12, 12, 12, 4),
                      sliver: SliverToBoxAdapter(
                          child: ContinueReading(store: widget.store, book: reading, onOpen: () => _open(reading), menu: _bookMenu(reading))),
                    ),
                    if (books.length > 1)
                      SliverPadding(
                        padding: const EdgeInsets.fromLTRB(12, 12, 12, 0),
                        sliver: SliverToBoxAdapter(
                            child: Semantics(header: true, child: Text(t('Other books'), style: Theme.of(context).textTheme.titleLarge))),
                      ),
                  ],
                  _books(shelf, reading),
                ]),
      // With no books, the screen's own buttons do this (and more). With none found, it would cover
      // the message and its button when the keyboard is up.
      floatingActionButton: books.isEmpty || (shelf != null && shelf.apply(books).isEmpty)
          ? null
          : FloatingActionButton.extended(
              onPressed: _importing ? null : _addBook,
              icon: _importing ? const SizedBox.square(dimension: 20, child: CircularProgressIndicator()) : const Icon(Icons.add),
              label: Text(_importing ? t('Adding book…') : t('Add book')),
            ),
    );
  }
}
