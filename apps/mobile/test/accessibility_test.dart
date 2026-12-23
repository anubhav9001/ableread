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
import 'dart:io';
import 'dart:typed_data';

import 'package:ableread/about_screen.dart';
import 'package:ableread/app_theme.dart';
import 'package:ableread/book_server.dart';
import 'package:ableread/book_store.dart';
import 'package:ableread/display_settings.dart';
import 'package:ableread/help_screen.dart';
import 'package:ableread/highlights.dart';
import 'package:ableread/main.dart';
import 'package:ableread/mode_buttons.dart';
import 'package:ableread/opds.dart';
import 'package:ableread/settings.dart';
import 'package:ableread/sugamya.dart';
import 'package:ableread/sugamya_account.dart';
import 'package:ableread/sugamya_account_screen.dart';
import 'package:ableread/sugamya_screen.dart';
import 'package:flutter/material.dart';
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

/// Shows [screen] on a phone-sized display with the app's own theme.
Future<void> _show(WidgetTester tester, Widget screen, {Brightness brightness = Brightness.light, double textScale = 1}) async {
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 2.625;
  tester.platformDispatcher.textScaleFactorTestValue = textScale;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  await tester.pumpWidget(MaterialApp(theme: appTheme(brightness), home: screen));
  await tester.pumpAndSettle();
}

Future<void> _meetsGuidelines(WidgetTester tester) async {
  await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
  await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
  await expectLater(tester, meetsGuideline(textContrastGuideline));
}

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
  'Reading mode buttons': (() => _modes(), null),
  'An error panel': (() => Scaffold(body: ErrorPanel(message: 'No connection.', retryLabel: 'Try again', onRetry: () {})), null),
  'Online libraries': (
    () => LibraryScreen(store: _store, server: _server),
    (tester) async {
      await tester.tap(find.byTooltip('Online libraries'));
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
  'Settings': (() => SettingsScreen(settings: _settings), null),
  'Settings, reading speed dialog': (
    () => SettingsScreen(settings: _settings),
    (tester) async {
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
    testWidgets('My books: the top buttons, book menus and Add book are labelled buttons', (tester) async {
      final semantics = tester.ensureSemantics();
      await _show(tester, LibraryScreen(store: _store, server: _server));
      for (final label in ['Online libraries', 'Settings', 'Help: reading commands', 'More options for Gitanjali']) {
        expect(tester.getSemantics(find.byTooltip(label)), isSemantics(tooltip: label, isButton: true), reason: label);
      }
      expect(find.bySemanticsLabel('Add book'), findsOneWidget);
      expect(find.bySemanticsLabel(RegExp('Gitanjali')), findsWidgets);
      semantics.dispose();
    });

    testWidgets('My books: how far each book has been read is said in words', (tester) async {
      final semantics = tester.ensureSemantics();
      await _show(tester, LibraryScreen(store: _store, server: _server));
      expect(find.bySemanticsLabel(RegExp(r'South Africa[\s\S]*38% read')), findsOneWidget);
      expect(find.bySemanticsLabel(RegExp(r'Gitanjali[\s\S]*Finished')), findsOneWidget);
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

    testWidgets('Sugamya sign-in: the fields are labelled and the password is hidden', (tester) async {
      final semantics = tester.ensureSemantics();
      await _show(tester, SugamyaSignInScreen(services: _sugamya()));
      // The form is not a list: TalkBack read "in list" and a number after each field (issue 14).
      expect(find.byType(ListView), findsNothing);
      final fields = find.byType(EditableText);
      expect(tester.getSemantics(fields.at(0)), isSemantics(label: 'User ID or email', isTextField: true));
      expect(tester.getSemantics(fields.at(1)), isSemantics(label: 'Password', isTextField: true, isObscured: true));
      expect(tester.getSemantics(find.widgetWithText(FilledButton, 'Sign in')), isSemantics(isButton: true));
      semantics.dispose();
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
      expect(tester.getSemantics(find.bySemanticsLabel('Note (optional)')), isSemantics(isTextField: true));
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
