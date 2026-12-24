// Accessibility checks for AbleRead's screens, run without a phone: flutter test
//
// Every screen is shown in the light and dark themes and at normal and double text size, and
// must pass Flutter's Android accessibility guidelines:
//  - tap targets at least 48 x 48,
//  - every tappable thing has a label TalkBack can read,
//  - text contrast of at least 4.5:1 (3:1 for large text),
// and must not overflow at double text size. Then a few checks of what TalkBack is told:
// labels, buttons, headings, switches and text fields.
//
// The reader itself (the book text) is a web view: test it on a phone with TalkBack.

import 'dart:convert';
import 'dart:async';
import 'dart:io';
import 'dart:typed_data';

import 'package:ableread/about_screen.dart';
import 'package:ableread/app_theme.dart';
import 'package:ableread/book_server.dart';
import 'package:ableread/book_store.dart';
import 'package:ableread/catalog_screen.dart';
import 'package:ableread/display_settings.dart';
import 'package:ableread/download_progress.dart';
import 'package:ableread/help_screen.dart';
import 'package:ableread/highlights.dart';
import 'package:ableread/info_screen.dart';
import 'package:ableread/main.dart';
import 'package:ableread/my_books.dart';
import 'package:ableread/player_bar.dart';
import 'package:ableread/opds.dart';
import 'package:ableread/settings.dart';
import 'package:ableread/result_card.dart';
import 'package:ableread/sugamya.dart';
import 'package:ableread/sugamya_account.dart';
import 'package:ableread/sugamya_account_screen.dart';
import 'package:ableread/sugamya_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:path/path.dart' as p;
import 'package:shared_preferences/shared_preferences.dart';

class _MemorySecrets implements SugamyaSecrets {
  _MemorySecrets([this.values]);
  Map<String, String>? values;
  @override
  Future<Map<String, String>?> read() async => values;
  @override
  Future<void> write(Map<String, String> v) async => values = {...?values, ...v};
  @override
  Future<void> clear() async => values = null;
}

const _signedIn = {'user': 'reader1', 'name': 'Asha Reader', 'password': 'not-a-real-password', 'asked': ''};

late Directory _temp;
late BookStore _store;
late BookServer _server;
late CatalogClient _catalog;

/// A store with two books in it, written as the app writes its index.
Future<BookStore> _storeWithBooks(Directory root) async {
  await root.create(recursive: true);
  await File(p.join(root.path, 'books.json')).writeAsString(jsonEncode([
    {'id': '1', 'title': 'The Making of Modern South Africa', 'authors': <String>[], 'addedAt': '2026-12-01T10:00:00.000', 'format': 'daisy202', 'percent': 38},
    {'id': '2', 'title': 'Gitanjali', 'authors': ['Rabindranath Tagore'], 'addedAt': '2026-12-02T10:00:00.000', 'format': 'epub', 'finished': true},
  ]));
  return BookStore.open(root);
}

SugamyaServices _sugamya({bool signedIn = false}) => SugamyaServices(
      client: SugamyaClient(_catalog),
      account: SugamyaAccount(secrets: _MemorySecrets(signedIn ? {..._signedIn} : null)),
      store: _store,
      onBook: (_) async {},
    );

/// An online library that answers with one book's details.
class _OneBookCatalog extends CatalogClient {
  /// Sends part of the book, then nothing until it is cancelled.
  @override
  Future<void> download(String url, File file, [void Function(int received, int total)? progress, DownloadCancel? cancel]) =>
      cancel!.read(StreamController<List<int>>(onListen: () => progress!(400000, 1000000)).stream, (_) {});

  @override
  Future<OpdsFeed> feed(String url) async => const OpdsFeed(title: 'Pride and Prejudice', entries: [
        OpdsEntry(title: 'Pride and Prejudice', authors: ['Jane Austen'], language: 'en', summary: 'A novel of manners.', acquisitions: [
          OpdsLink(
              href: 'https://example.org/1342.epub',
              rel: 'http://opds-spec.org/acquisition',
              type: 'application/epub+zip',
              title: 'EPUB3 (E-readers incl. Send-to-Kindle)',
              length: 1024000),
        ]),
      ]);
}

/// Sugamya Pustakalaya, answering with one book's details.
class _OneBookSugamya extends SugamyaClient {
  _OneBookSugamya() : super(_catalog);

  @override
  Future<SugamyaBook?> book(String id) async => const SugamyaBook(
      id: '1', title: 'Gitanjali', author: 'Rabindranath Tagore', publisher: 'Macmillan', synopsis: 'Poems.', format: 'daisy3', size: '2MB', language: 'English', isbn: '');
}

/// Shows [screen] on a phone-sized display with the app's own theme.
Future<void> _show(WidgetTester tester, Widget screen, {Brightness brightness = Brightness.light, double textScale = 1}) async {
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 2.625;
  tester.platformDispatcher.textScaleFactorTestValue = textScale;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  await tester.pumpWidget(MaterialApp(theme: appTheme(brightness), scrollBehavior: const AppScrollBehavior(), home: screen));
  await tester.pumpAndSettle();
}

Future<void> _meetsGuidelines(WidgetTester tester) async {
  await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
  await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
  await expectLater(tester, meetsGuideline(textContrastGuideline));
}

/// The reader's controls, as the reader shows them.
Widget _player({ValueChanged<int>? onStep, VoidCallback? onMode, ValueChanged<double>? onSeek}) => Scaffold(
      bottomNavigationBar: PlayerBar(
        place: 0.38,
        placeWords: '38 percent, Page 38 of 101',
        start: '12:18',
        end: '32:40',
        onSeek: onSeek ?? (_) {},
        onStep: onStep ?? (_) {},
        mode: 'Text and audio',
        onMode: onMode ?? () {},
        speed: 1.25,
        onSpeed: () {},
        buttons: [
          for (final (name, icon) in [
            ('Previous heading', Icons.keyboard_double_arrow_up),
            ('Previous phrase', Icons.skip_previous),
            ('Play', Icons.play_arrow),
            ('Next phrase', Icons.skip_next),
            ('Next heading', Icons.keyboard_double_arrow_down),
          ])
            IconButton(tooltip: name, icon: Icon(icon), onPressed: () {}),
        ],
      ),
    );

/// A button that opens the choice of reading mode.
class _ModeHost extends StatelessWidget {
  const _ModeHost();

  @override
  Widget build(BuildContext context) => Scaffold(
        body: Center(
          child: ElevatedButton(
            onPressed: () => chooseMode(
                context,
                const [
                  ModeChoice(value: 'text', name: 'Text only', about: 'Shows the text.', enabled: true),
                  ModeChoice(value: 'audio', name: 'Audio only', about: 'Plays the book aloud.', enabled: false),
                  ModeChoice(value: 'both', name: 'Text and audio', about: 'Plays the book and highlights the text.', enabled: true),
                ],
                'both'),
            child: const Text('Ask'),
          ),
        ),
      );
}

/// Each screen, and how to reach it (some are opened from another screen).
final _screens = <String, (Widget Function(), Future<void> Function(WidgetTester)?)>{
  'My books, empty': (() => LibraryScreen(store: _emptyStore, server: _server), null),
  'My books, with books': (() => LibraryScreen(store: _store, server: _server), null),
  'My books, grid': (
    () => LibraryScreen(store: _store, server: _server),
    (tester) async {
      await tester.tap(find.byTooltip('Show as grid with covers'));
      await tester.pumpAndSettle();
    }
  ),
  'My books, Help menu': (
    () => LibraryScreen(store: _store, server: _server),
    (tester) async {
      await tester.tap(find.byTooltip('Help'));
      await tester.pumpAndSettle();
    }
  ),
  'Already in My books': (
    () => Builder(
        builder: (context) => Scaffold(
            body: TextButton(onPressed: () => askAboutCopy(context, _store.books.first, download: true), child: const Text('Ask')))),
    (tester) async {
      await tester.tap(find.text('Ask'));
      await tester.pumpAndSettle();
      expect(find.text('Open my copy'), findsOneWidget);
    }
  ),
  'Download progress': (
    () => Scaffold(body: DownloadProgressBar(title: 'Gitanjali', received: 12000000, total: 30000000, onCancel: () {})),
    null
  ),
  'Player bar': (() => _player(), null),
  'Reading mode sheet': (
    () => const _ModeHost(),
    (tester) async {
      await tester.tap(find.text('Ask'));
      await tester.pumpAndSettle();
    }
  ),
  'An error panel': (() => Scaffold(body: ErrorPanel(message: 'No connection.', retryLabel: 'Try again', onRetry: () {})), null),
  'Online libraries': (
    () => LibraryScreen(store: _store, server: _server),
    (tester) async {
      await tester.tap(find.text('Libraries'));
      await tester.pumpAndSettle();
    }
  ),
  'Remove book dialog': (
    () => LibraryScreen(store: _store, server: _server),
    (tester) async {
      await tester.tap(find.byTooltip('More options for Gitanjali'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Remove from phone'));
      await tester.pumpAndSettle();
    }
  ),
  'My books, nothing found': (
    () => LibraryScreen(store: _store, server: _server),
    (tester) async {
      await tester.enterText(find.byType(TextField).first, 'zzz');
      await tester.pump(const Duration(seconds: 1));
      await tester.pumpAndSettle();
    }
  ),
  'Book details': (() => Builder(builder: (context) => bookDetailsScreen(context, _store, _store.books.first)), null),
  'Settings': (() => SettingsScreen(settings: _settings), null),
  'Settings, reading speed dialog': (
    () => SettingsScreen(settings: _settings),
    (tester) async {
      await tester.ensureVisible(find.text('Reading speed'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Reading speed'));
      await tester.pumpAndSettle();
    }
  ),
  'Display settings': (() => DisplaySettingsScreen(settings: _settings), null),
  'Help': (() => const HelpScreen(), null),
  'About AbleRead': (() => const AboutScreen(), null),
  'Highlights, none yet': (() => _highlightsScreen('empty'), null),
  'Highlights and notes': (() => _highlightsScreen('1'), null),
  'Highlight options menu': (
    () => _highlightsScreen('1'),
    (tester) async {
      await tester.tap(find.byType(PopupMenuButton<String>).first);
      await tester.pumpAndSettle();
    }
  ),
  'Add highlight dialog': (
    () => const _AskHighlightHost(),
    (tester) async {
      await tester.tap(find.text('Ask'));
      await tester.pumpAndSettle();
    }
  ),
  'Library results': (
    () => Scaffold(
          body: ListView(children: [
            ResultCard(title: 'Sample Hindi Stories', spoken: 'A. Author. Hindi. DAISY audio. In My books', author: 'A. Author', badges: const ['DAISY audio', 'Hindi', '186MB'], state: 'In My books', good: true, onTap: () {}),
            ResultCard(title: 'Being Prepared', spoken: 'Being prepared', state: 'Being prepared', onTap: () {}),
            Wrap(children: [RemovableFilter(name: 'Hindi', onRemove: () {})]),
          ]),
        ),
    null
  ),
  'Sugamya, signed out': (() => SugamyaStartScreen(services: _sugamya()), null),
  'Sugamya, signed in': (() => SugamyaStartScreen(services: _sugamya(signedIn: true)), null),
  'Sugamya, books by format': (() => SugamyaFormatsScreen(services: _sugamya()), null),
  'Sugamya sign-in': (() => SugamyaSignInScreen(services: _sugamya()), null),
  'Sugamya, your account': (() => SugamyaSignInScreen(services: _sugamya(signedIn: true)), null),
};

late BookStore _emptyStore;

final _sampleHighlights = [
  {
    'id': 'a1',
    'colour': 'green',
    'note': 'Define this for the essay',
    'where': 'Chapter 1, Page 3',
    'order': [0, 1, 26],
    'created': 1,
    'clipIndex': 0,
    'anchor': {'docPath': 'ch1.xhtml', 'block': 1, 'offset': 26, 'text': 'an online library for people with print disabilities'},
  },
  {
    'id': 'a2',
    'colour': 'yellow',
    'note': '',
    'where': 'Chapter 2',
    'order': [1, 0, 0],
    'created': 2,
    'clipIndex': 4,
    'anchor': {'docPath': 'ch2.xhtml', 'block': 0, 'offset': 0, 'text': 'गीतांजलि की कविताएँ'},
  },
];

Widget _highlightsScreen(String bookId) =>
    HighlightsScreen(store: HighlightStore(bookId), bookTitle: 'Gitanjali', export: (_, _) async => '');

/// A button that opens the Add highlight dialog, so the dialog itself can be checked.
class _AskHighlightHost extends StatelessWidget {
  const _AskHighlightHost();

  @override
  Widget build(BuildContext context) => Scaffold(
        body: Center(
          child: ElevatedButton(
            onPressed: () => askHighlight(context,
                title: 'Add highlight', action: 'Add', words: 'Words: an online library for people with print disabilities', colour: 'yellow'),
            child: const Text('Ask'),
          ),
        ),
      );
}
late AppSettings _settings;

void main() {
  setUpAll(() {
    PackageInfo.setMockInitialValues(
        appName: 'AbleRead', packageName: 'org.saksham.ableread', version: '0.13.0', buildNumber: '29', buildSignature: '');
  });

  setUp(() async {
    // Display set to "Your own colours", so its two extra choices are checked too.
    SharedPreferences.setMockInitialValues({
      'display': jsonEncode({'colours': 'custom'}),
      'highlights:1': jsonEncode(_sampleHighlights),
    });
    _settings = await AppSettings.load();
    _temp = Directory.systemTemp.createTempSync('ableread_a11y');
    _store = await _storeWithBooks(Directory(p.join(_temp.path, 'books')));
    _emptyStore = await BookStore.open(Directory(p.join(_temp.path, 'empty')));
    _server = BookServer(booksRoot: _store.root.path, loadAsset: (_) async => Uint8List(0));
    _catalog = CatalogClient();
  });

  tearDown(() {
    _catalog.close();
    _temp.deleteSync(recursive: true);
  });

  for (final MapEntry(key: name, value: (build, reach)) in _screens.entries) {
    for (final brightness in Brightness.values) {
      for (final scale in [1.0, 2.0]) {
        testWidgets('$name, ${brightness.name} theme, text ${(scale * 100).round()}%', (tester) async {
          final semantics = tester.ensureSemantics();
          await _show(tester, build(), brightness: brightness, textScale: scale);
          if (reach != null) await reach(tester);
          await _meetsGuidelines(tester);
          semantics.dispose();
        });
      }
    }
  }

  group('what TalkBack is told', () {
    testWidgets('My books: Help, book menus and Add book are labelled buttons', (tester) async {
      final semantics = tester.ensureSemantics();
      await _show(tester, LibraryScreen(store: _store, server: _server));
      for (final label in ['Help', 'More options for Gitanjali']) {
        expect(tester.getSemantics(find.byTooltip(label)), isSemantics(tooltip: label, isButton: true), reason: label);
      }
      expect(find.bySemanticsLabel('Add book'), findsOneWidget);
      expect(find.bySemanticsLabel(RegExp('Gitanjali')), findsWidgets);
      semantics.dispose();
    });

    testWidgets('The bar at the bottom: three tabs that say which is shown, and Back returns to My books', (tester) async {
      final semantics = tester.ensureSemantics();
      await _show(tester, LibraryScreen(store: _store, server: _server));
      expect(tester.getSemantics(find.bySemanticsLabel(RegExp(r'^My books[\s\S]*Tab 1 of 3'))), isSemantics(isSelected: true));
      await tester.tap(find.text('Libraries'));
      await tester.pumpAndSettle();
      expect(find.bySemanticsLabel(RegExp(r'^Sugamya Pustakalaya[\s\S]*Not signed in')), findsOneWidget);
      expect(find.bySemanticsLabel(RegExp('Gitanjali')), findsNothing);
      await tester.tap(find.text('Settings'));
      await tester.pumpAndSettle();
      expect(find.text('Text and colours'), findsOneWidget);
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.bySemanticsLabel(RegExp('Gitanjali')), findsWidgets);
      semantics.dispose();
    });

    testWidgets('Player: the place is one slider with its page in words; the mode and speed are named', (tester) async {
      final semantics = tester.ensureSemantics();
      final steps = <int>[];
      double? sought;
      await _show(tester, _player(onStep: steps.add, onSeek: (v) => sought = v));
      final slider = find.bySemanticsLabel('Place in the book');
      expect(slider, findsOneWidget);
      expect(tester.getSemantics(slider), isSemantics(isSlider: true, value: '38 percent, Page 38 of 101', hasIncreaseAction: true, hasDecreaseAction: true));
      final node = tester.getSemantics(slider);
      node.owner!.performAction(node.id, SemanticsAction.increase);
      node.owner!.performAction(node.id, SemanticsAction.decrease);
      expect(steps, [1, -1]);
      await tester.drag(find.byType(Slider), const Offset(60, 0));
      await tester.pumpAndSettle();
      expect(sought, greaterThan(0.38));
      // From a keyboard: focus is on the node with the name, and the arrow keys move the place.
      Focus.of(tester.element(find.descendant(of: find.byType(Slider), matching: find.byType(CompositedTransformTarget)).first)).requestFocus();
      await tester.pumpAndSettle();
      expect(tester.getSemantics(slider), isSemantics(isFocusable: true, isFocused: true));
      sought = null;
      await tester.sendKeyEvent(LogicalKeyboardKey.arrowRight);
      await tester.pumpAndSettle();
      expect(sought, greaterThan(0.38));
      expect(tester.getSemantics(find.bySemanticsLabel('Reading mode: Text and audio')), isSemantics(isButton: true));
      expect(tester.getSemantics(find.bySemanticsLabel('Reading speed: 1.25×')), isSemantics(isButton: true));
      semantics.dispose();
    });

    testWidgets('Reading modes: a radio choice, clear of the phone buttons, and arrow keys do not choose', (tester) async {
      final semantics = tester.ensureSemantics();
      await _show(tester, const _ModeHost());
      tester.view.viewPadding = const FakeViewPadding(bottom: 180);
      tester.view.padding = const FakeViewPadding(bottom: 180);
      addTearDown(tester.view.resetViewPadding);
      addTearDown(tester.view.resetPadding);
      await tester.tap(find.text('Ask'));
      await tester.pumpAndSettle();
      final last = find.widgetWithText(ListTile, 'Text and audio');
      expect(tester.getRect(last).bottom * tester.view.devicePixelRatio, lessThan(tester.view.physicalSize.height - 179.5));
      expect(tester.getSemantics(last), isSemantics(hasCheckedState: true, isChecked: true, isInMutuallyExclusiveGroup: true, hasTapAction: true));
      expect(tester.getSemantics(find.widgetWithText(ListTile, 'Audio only')), isSemantics(isChecked: false, isEnabled: false));
      await tester.sendKeyEvent(LogicalKeyboardKey.tab);
      await tester.sendKeyEvent(LogicalKeyboardKey.arrowDown);
      await tester.pumpAndSettle();
      expect(last, findsOneWidget);
      semantics.dispose();
    });

    testWidgets('Player, phone sideways: one row, and two at large text, in the same order', (tester) async {
      final semantics = tester.ensureSemantics();
      for (final (scale, most) in [(1.0, 72.0), (2.0, 136.0)]) {
        await tester.pumpWidget(const SizedBox());
        await _show(tester, _player(), textScale: scale);
        tester.view.physicalSize = const Size(3600, 1440); // Wide, as the test font is.
        tester.view.devicePixelRatio = 3.75;
        await tester.pumpAndSettle();
        expect(tester.getSize(find.byType(PlayerBar)).height, lessThanOrEqualTo(most), reason: 'text $scale');
        expect(tester.getSize(find.byType(Slider)).width, greaterThan(100), reason: 'text $scale');
        await _meetsGuidelines(tester);
        final order = [for (final n in tester.semantics.simulatedAccessibilityTraversal()) n.label.isEmpty ? n.tooltip : n.label];
        expect(order.first, 'Place in the book');
        expect(order.sublist(order.length - 2), ['Reading mode: Text and audio', 'Reading speed: 1.25×'], reason: 'text $scale');
      }
      semantics.dispose();
    });

    testWidgets('A page scrolled to its end is clear of the phone buttons', (tester) async {
      await _show(
          tester,
          InfoScreen(title: 'Book information', sections: [
            InfoSection('About', [for (var i = 1; i <= 40; i++) ('Row $i', 'Value')])
          ]));
      tester.view.viewPadding = const FakeViewPadding(bottom: 180);
      tester.view.padding = const FakeViewPadding(bottom: 180);
      addTearDown(tester.view.resetViewPadding);
      addTearDown(tester.view.resetPadding);
      await tester.pump();
      await tester.drag(find.byType(SingleChildScrollView), const Offset(0, -9000));
      await tester.pumpAndSettle();
      expect(tester.getRect(find.widgetWithText(ListTile, 'Row 40')).bottom * tester.view.devicePixelRatio,
          lessThan(tester.view.physicalSize.height - 179.5));
    });

    testWidgets('A scroll bar shows that a dialog or sheet has more, and only then', (tester) async {
      Finder barIn(Finder box) => find.descendant(of: box, matching: find.byType(Scrollbar));
      await _show(tester, const _ModeHost());
      await tester.tap(find.text('Ask'));
      await tester.pumpAndSettle();
      final sheet = barIn(find.byType(BottomSheet));
      expect(sheet, findsOneWidget);
      expect(sheet, isNot(paints..rrect()));
      await tester.pumpWidget(const SizedBox());
      await _show(tester, const _ModeHost(), textScale: 3);
      await tester.tap(find.text('Ask'));
      await tester.pumpAndSettle();
      await tester.pump(const Duration(seconds: 5));
      for (final brightness in Brightness.values) {
        expect(tester.widget<Scrollbar>(sheet).thumbVisibility, isTrue);
        final scheme = appTheme(brightness).colorScheme;
        // The bar stands out from what is behind it by 3 to 1.
        for (final behind in [scheme.surface, scheme.surfaceContainerLowest, scheme.surfaceContainerHighest]) {
          final (a, b) = (scheme.outline.computeLuminance() + 0.05, behind.computeLuminance() + 0.05);
          expect(a > b ? a / b : b / a, greaterThanOrEqualTo(3), reason: '$brightness');
        }
      }
      expect(sheet, paints..rrect(color: appTheme(Brightness.light).colorScheme.outline));
    });

    testWidgets('Player: it takes under half of the screen at the largest text size', (tester) async {
      await _show(tester, _player(), textScale: 2);
      expect(tester.getSize(find.byType(PlayerBar)).height, lessThan(2400 / 2.625 / 3));
    });

    testWidgets('Display: the sample shows the look and is hidden from TalkBack', (tester) async {
      final semantics = tester.ensureSemantics();
      await _show(tester, DisplaySettingsScreen(settings: _settings));
      expect(find.byType(DisplayPreview), findsOneWidget);
      expect(find.bySemanticsLabel(RegExp('Reading is for everyone')), findsNothing);
      semantics.dispose();
    });

    testWidgets('My books: the search box has its name alone, empty or not', (tester) async {
      final semantics = tester.ensureSemantics();
      await _show(tester, LibraryScreen(store: _store, server: _server));
      final box = find.widgetWithText(TextField, 'Search My books');
      final field = find.descendant(of: box, matching: find.byType(EditableText));
      // Empty: the name must be the tooltip and nothing else, or Android gets it as placeholder text (see FieldLabel).
      expect(tester.getSemantics(field), isSemantics(tooltip: 'Search My books', label: '', hint: '', value: '', isTextField: true));
      await tester.enterText(box, 'Gitanjali');
      await tester.pumpAndSettle();
      expect(tester.getSemantics(field), isSemantics(label: 'Search My books', value: 'Gitanjali', isTextField: true));
      semantics.dispose();
    });

    testWidgets('My books: how far each book has been read is said in words', (tester) async {
      final semantics = tester.ensureSemantics();
      await _show(tester, LibraryScreen(store: _store, server: _server));
      expect(find.bySemanticsLabel(RegExp(r'South Africa[\s\S]*38% read')), findsOneWidget);
      expect(find.bySemanticsLabel(RegExp(r'Gitanjali[\s\S]*Finished')), findsOneWidget);
      semantics.dispose();
    });

    testWidgets('My books: the book being read is shown once, with its menu; a search puts it in the list', (tester) async {
      final semantics = tester.ensureSemantics();
      await _show(tester, LibraryScreen(store: _store, server: _server));
      // Nothing to continue: the last book read is finished.
      expect(find.text('Other books'), findsNothing);
      final book = _store.books.firstWhere((b) => b.title == 'Gitanjali')..finished = false;
      addTearDown(() => book.finished = true);
      await _show(tester, const SizedBox());
      await _show(tester, LibraryScreen(store: _store, server: _server));
      expect(find.byType(ContinueReading), findsOneWidget);
      expect(find.widgetWithText(ListTile, 'Gitanjali'), findsNothing);
      expect(find.byTooltip('More options for Gitanjali'), findsOneWidget);
      expect(tester.getSemantics(find.text('Other books')), isSemantics(isHeader: true));
      expect(find.text('2 books.'), findsOneWidget);
      await tester.enterText(find.widgetWithText(TextField, 'Search My books'), 'gitan');
      await tester.pumpAndSettle(const Duration(seconds: 1));
      expect(find.byType(ContinueReading), findsNothing);
      expect(find.widgetWithText(ListTile, 'Gitanjali'), findsOneWidget);
      semantics.dispose();
    });

    testWidgets('My books, empty: each place a book can come from is one button', (tester) async {
      final semantics = tester.ensureSemantics();
      await _show(tester, LibraryScreen(store: _emptyStore, server: _server));
      for (final name in ['Add a book from this phone', 'Find a book in an online library']) {
        final card = find.bySemanticsLabel(RegExp('^$name'));
        expect(card, findsOneWidget, reason: name);
        expect(tester.getSemantics(card), isSemantics(isButton: true, hasTapAction: true), reason: name);
      }
      semantics.dispose();
    });

    testWidgets('Settings: App theme changes the theme and says which is in use', (tester) async {
      addTearDown(() => appThemeMode.value = ThemeMode.system);
      await _show(tester, SettingsScreen(settings: _settings));
      await tester.scrollUntilVisible(find.text('App theme'), 200);
      await tester.tap(find.text('App theme'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Dark'));
      await tester.pumpAndSettle();
      expect(appThemeMode.value, ThemeMode.dark);
      expect(find.widgetWithText(ListTile, 'Dark'), findsOneWidget);
    });

    testWidgets('Settings: section titles are headings, and the switches say whether they are on', (tester) async {
      final semantics = tester.ensureSemantics();
      await _show(tester, SettingsScreen(settings: _settings));
      for (final heading in ['Text and colours', 'Reading aloud', 'What is read aloud', 'Navigation', 'Screen reader', 'Starting the app']) {
        await tester.scrollUntilVisible(find.text(heading), 200);
        expect(tester.getSemantics(find.text(heading)), isSemantics(label: heading, isHeader: true), reason: heading);
      }
      await tester.scrollUntilVisible(find.text('Page numbers'), -200);
      final pages = find.widgetWithText(SwitchListTile, 'Page numbers');
      expect(tester.getSemantics(pages), isSemantics(hasToggledState: true, isToggled: true));
      await tester.scrollUntilVisible(find.text('Screen reader mode'), 200);
      final mode = find.widgetWithText(SwitchListTile, 'Screen reader mode');
      expect(tester.getSemantics(mode), isSemantics(hasToggledState: true, isToggled: false));
      await tester.tap(find.text('Screen reader mode'));
      await tester.pumpAndSettle();
      expect(tester.getSemantics(mode), isSemantics(isToggled: true));
      semantics.dispose();
    });

    testWidgets('My books: the Help menu has the user guide and the reading commands', (tester) async {
      await _show(tester, LibraryScreen(store: _store, server: _server));
      await tester.tap(find.byTooltip('Help'));
      await tester.pumpAndSettle();
      expect(find.text('User guide'), findsOneWidget);
      await tester.tap(find.text('Reading commands'));
      await tester.pumpAndSettle();
      expect(find.byType(HelpScreen), findsOneWidget);
    });

    testWidgets('Help: each group of commands has a heading, and each command is read as one item', (tester) async {
      final semantics = tester.ensureSemantics();
      await _show(tester, const HelpScreen());
      expect(tester.getSemantics(find.text('Reading modes')), isSemantics(isHeader: true));
      await tester.scrollUntilVisible(find.text('Play or Pause'), 300);
      final play = find.ancestor(of: find.text('Play or Pause'), matching: find.byType(MergeSemantics));
      expect(tester.getSemantics(play), isSemantics(label: 'Play or Pause\nStarts or stops reading from the current phrase.'));
      await tester.scrollUntilVisible(find.text('Privacy policy'), 300);
      expect(tester.getSemantics(find.text('Privacy policy')), isSemantics(label: 'Privacy policy', isButton: true));
      semantics.dispose();
    });

    testWidgets('About: the logo is described, parts have headings, links are buttons, and the licence list opens', (tester) async {
      final semantics = tester.ensureSemantics();
      await _show(tester, const AboutScreen());
      expect(find.bySemanticsLabel(RegExp('^AbleRead logo')), findsOneWidget);
      for (final heading in ['Made by Saksham', 'Copyright and licence', 'Third-party software']) {
        await tester.scrollUntilVisible(find.text(heading), 200);
        expect(tester.getSemantics(find.text(heading)), isSemantics(label: heading, isHeader: true), reason: heading);
      }
      for (final link in ['Saksham website: saksham.org', 'Read the Apache License 2.0', 'Source code on GitHub', 'Privacy policy', 'All open-source licences']) {
        await tester.scrollUntilVisible(find.text(link), 200);
        expect(tester.getSemantics(find.text(link)), isSemantics(label: link, isButton: true), reason: link);
      }
      expect(find.text('Copyright © 2026 Saksham Trust, New Delhi, India.'), findsOneWidget);
      await tester.tap(find.text('All open-source licences'));
      await tester.pumpAndSettle();
      expect(find.byType(LicensePage), findsOneWidget);
      semantics.dispose();
    });

    testWidgets('Sugamya Pustakalaya: every screen credits its platform', (tester) async {
      for (final screen in <Widget Function()>[
        () => SugamyaStartScreen(services: _sugamya()),
        () => SugamyaFormatsScreen(services: _sugamya()),
        () => SugamyaLanguagesScreen(services: _sugamya()),
        () => SugamyaListScreen(services: _sugamya(), title: 'T', query: const SugamyaSearch('x')),
        () => SugamyaBookScreen(services: _sugamya(), id: '1', title: 'T'),
        () => SugamyaSignInScreen(services: _sugamya()),
        () => SugamyaRequestsScreen(services: _sugamya(signedIn: true)),
      ]) {
        await tester.pumpWidget(const SizedBox());
        await tester.pumpWidget(MaterialApp(theme: appTheme(Brightness.light), home: screen()));
        await tester.pump(const Duration(seconds: 1));
        expect(find.text('Powered by TCS Access Infinity, a platform of Tata Consultancy Services'), findsOneWidget,
            reason: '${screen().runtimeType}');
      }
    });

    testWidgets('A library book: one button, and keyboard focus is on the node with its name', (tester) async {
      final semantics = tester.ensureSemantics();
      await _show(tester, Scaffold(body: ListView(children: [ResultCard(title: 'Agnigarbh', spoken: 'Gujarati. 165 MB', badges: const ['165 MB'], onTap: () {})])));
      await tester.sendKeyEvent(LogicalKeyboardKey.tab);
      await tester.pumpAndSettle();
      expect(tester.getSemantics(find.bySemanticsLabel('Agnigarbh\nGujarati. 165 MB')),
          isSemantics(isButton: true, isEnabled: true, isFocusable: true, isFocused: true, hasTapAction: true));
      semantics.dispose();
    });

    testWidgets('A download can be cancelled, and the book asked for again', (tester) async {
      const paths = MethodChannel('plugins.flutter.io/path_provider');
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(paths, (_) async => Directory.systemTemp.path);
      addTearDown(() => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(paths, null));
      await _show(
          tester,
          CatalogScreen(
              catalog: const Catalog(id: 'g', name: 'Project Gutenberg', url: 'https://example.org/'),
              url: 'https://example.org/1342',
              client: _OneBookCatalog(),
              store: _store,
              onBook: (_) async => fail('the cancelled book opened')));
      Future<void> settle() async {
        for (var i = 0; i < 5; i++) {
          await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
          await tester.pump(const Duration(milliseconds: 100));
        }
      }

      expect(find.text('Cancel download'), findsNothing);
      await tester.tap(find.text('Download and open (1000 KB)'));
      await settle();
      expect(find.text('Downloading…'), findsOneWidget);
      await tester.tap(find.text('Cancel download'));
      await settle();
      expect(find.text('Pride and Prejudice: download cancelled.'), findsOneWidget);
      expect(find.text('Cancel download'), findsNothing);
      expect(find.text('Download and open (1000 KB)'), findsOneWidget);
    });

    testWidgets('Details and menus are not lists: TalkBack says no "4 of 5" after each line', (tester) async {
      final semantics = tester.ensureSemantics();
      final services = SugamyaServices(client: _OneBookSugamya(), account: _sugamya().account, store: _store, onBook: (_) async {});
      for (final (screen, words) in <(Widget, String)>[
        (
          CatalogScreen(
              catalog: const Catalog(id: 'g', name: 'Project Gutenberg', url: 'https://example.org/'),
              url: 'https://example.org/1342',
              client: _OneBookCatalog(),
              store: _store,
              onBook: (_) async {}),
          'Download and open (1000 KB)'
        ),
        (SugamyaBookScreen(services: services, id: '1', title: 'Gitanjali'), 'Publisher: Macmillan'),
        (
          const InfoScreen(title: 'Book information', sections: [
            InfoSection('About', [('Author', 'Jane Austen')])
          ]),
          'Author'
        ),
      ]) {
        await _show(tester, screen);
        expect(find.text(words), findsOneWidget);
        expect(find.byType(ListView), findsNothing, reason: words);
        // What Android reads "in list" and the position from.
        for (final node in find.semantics.byPredicate((n) => n.getSemanticsData().scrollChildCount != null).evaluate()) {
          fail('$words: ${node.getSemanticsData().scrollChildCount} items are counted');
        }
      }
      semantics.dispose();
    });

    testWidgets('Sugamya sign-in: the fields are labelled and the password is hidden', (tester) async {
      final semantics = tester.ensureSemantics();
      await _show(tester, SugamyaSignInScreen(services: _sugamya()));
      // The form is not a list: TalkBack read "in list" and a number after each field (issue 14).
      expect(find.byType(ListView), findsNothing);
      final fields = find.byType(EditableText);
      expect(tester.getSemantics(fields.at(0)), isSemantics(tooltip: 'User ID or email', label: '', isTextField: true));
      expect(tester.getSemantics(fields.at(1)), isSemantics(tooltip: 'Password', label: '', isTextField: true, isObscured: true));
      expect(tester.getSemantics(find.widgetWithText(FilledButton, 'Sign in')), isSemantics(isButton: true));
      semantics.dispose();
    });

    testWidgets('Sugamya sign-in: the password can be shown and hidden again', (tester) async {
      await _show(tester, SugamyaSignInScreen(services: _sugamya()));
      bool hidden() => tester.widget<EditableText>(find.byType(EditableText).at(1)).obscureText;
      expect(hidden(), isTrue);
      await tester.tap(find.byTooltip('Show password'));
      await tester.pump();
      expect(hidden(), isFalse);
      await tester.tap(find.byTooltip('Hide password'));
      await tester.pump();
      expect(hidden(), isTrue);
    });

    testWidgets('My books, nothing found: one button brings every book back', (tester) async {
      await _show(tester, LibraryScreen(store: _store, server: _server));
      await tester.enterText(find.byType(TextField).first, 'zzz');
      await tester.pump(const Duration(seconds: 1));
      await tester.pumpAndSettle();
      expect(find.text('Add book'), findsNothing);
      await tester.tap(find.text('Clear search and filters'));
      await tester.pumpAndSettle();
      expect(find.text('Clear search and filters'), findsNothing);
      expect(tester.widget<TextField>(find.byType(TextField).first).controller!.text, isEmpty);
    });

    testWidgets('My books: after a search, coming back from another screen leaves the keyboard closed', (tester) async {
      await _show(tester, LibraryScreen(store: _store, server: _server));
      bool typing() => tester.widget<EditableText>(find.byType(EditableText).first).focusNode.hasFocus;
      for (final open in [find.byTooltip('Help'), find.byTooltip(RegExp('^More options for')).first]) {
        await tester.tap(find.byType(TextField).first);
        await tester.pumpAndSettle();
        expect(typing(), isTrue);
        await tester.tap(open);
        await tester.pumpAndSettle();
        await tester.binding.handlePopRoute();
        await tester.pumpAndSettle();
        expect(typing(), isFalse);
      }
    });

    testWidgets('Highlights: each is read with its colour, words and note; the colour choices are named', (tester) async {
      final semantics = tester.ensureSemantics();
      await _show(tester, _highlightsScreen('1'));
      expect(find.bySemanticsLabel(RegExp(r'^Green: an online library for people with print disabilities\. Note: Define this for the essay')), findsOneWidget);
      expect(tester.getSemantics(find.widgetWithText(SwitchListTile, 'Show highlights in the text')), isSemantics(hasToggledState: true, isToggled: true));
      expect(find.byTooltip('Export highlights and notes'), findsOneWidget);
      await _show(tester, const _AskHighlightHost());
      await tester.tap(find.text('Ask'));
      await tester.pumpAndSettle();
      for (final name in ['Yellow', 'Green', 'Blue', 'Pink', 'Orange']) {
        expect(tester.getSemantics(find.widgetWithText(RadioListTile<String>, name)), isSemantics(label: name, hasCheckedState: true), reason: name);
      }
      expect(tester.getSemantics(find.descendant(of: find.widgetWithText(TextField, 'Note (optional)'), matching: find.byType(EditableText))), isSemantics(tooltip: 'Note (optional)', label: '', isTextField: true));
      semantics.dispose();
    });

    testWidgets('Display: colour swatches are hidden from TalkBack; only the colour names are read', (tester) async {
      final semantics = tester.ensureSemantics();
      await _show(tester, DisplaySettingsScreen(settings: _settings));
      await tester.tap(find.text('Text colour'));
      await tester.pumpAndSettle();
      expect(find.bySemanticsLabel(RegExp(r'^Black \(current\)$')), findsOneWidget);
      expect(find.bySemanticsLabel('Cream'), findsOneWidget);
      semantics.dispose();
    });
  });
}
