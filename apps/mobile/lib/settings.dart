import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'app_theme.dart';
import 'display_settings.dart';
import 'help_screen.dart';
import 'players.dart' show phoneVoice;
import 'user_guide.dart';
import 'i18n.dart';
import 'scrolling_page.dart';

/// Choices that hold for every book, kept on the phone between sessions.
class AppSettings {
  AppSettings._(this._prefs);

  final SharedPreferences _prefs;

  static const rates = [0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0, 2.5, 3.0];

  static Future<AppSettings> load() async => AppSettings._(await SharedPreferences.getInstance());

  /// 1.0 is normal speed.
  double get rate {
    final r = _prefs.getDouble('readingSpeed') ?? 1.0;
    return rates.contains(r) ? r : 1.0;
  }

  set rate(double value) => _prefs.setDouble('readingSpeed', value);

  /// Which headings next and previous heading stop at: 0 for all, otherwise levels 1 to this.
  int get headingDepth => (_prefs.getInt('headingDepth') ?? 0).clamp(0, 6);
  set headingDepth(int value) => _prefs.setInt('headingDepth', value);

  /// How many levels of the contents are listed: 0 for all.
  int get contentsDepth => (_prefs.getInt('contentsDepth') ?? 0).clamp(0, 6);
  set contentsDepth(int value) => _prefs.setInt('contentsDepth', value);

  /// The chosen reading voice ({name, locale}), or null to match each book's language.
  Map<String, String>? get voice {
    final name = _prefs.getString('voiceName');
    final locale = _prefs.getString('voiceLocale');
    return name == null || locale == null ? null : {'name': name, 'locale': locale};
  }

  set voice(Map<String, String>? value) {
    if (value == null) {
      _prefs.remove('voiceName');
      _prefs.remove('voiceLocale');
    } else {
      _prefs.setString('voiceName', value['name']!);
      _prefs.setString('voiceLocale', value['locale']!);
    }
  }

  /// Screen reader mode: the whole book as one page of plain text.
  bool get screenReaderMode => _prefs.getBool('screenReaderMode') ?? false;
  set screenReaderMode(bool value) => _prefs.setBool('screenReaderMode', value);

  /// Open the last book read when the app starts, instead of My books.
  /// Swipes and two-finger taps on the book text (issue #33); never while TalkBack is on.
  bool get gestures => _prefs.getBool('gestures') ?? true;
  set gestures(bool value) => _prefs.setBool('gestures', value);

  /// What a one-finger swipe left or right moves by: phrase, page or heading.
  String get swipeMovesBy {
    final v = _prefs.getString('swipeMovesBy');
    return swipeChoices.contains(v) ? v! : 'phrase';
  }

  set swipeMovesBy(String value) => _prefs.setString('swipeMovesBy', value);
  static const swipeChoices = ['phrase', 'page', 'heading'];

  static String swipeLabel(String by) => switch (by) {
        'page' => t('Page'),
        'heading' => t('Heading'),
        _ => t('Phrase'),
      };

  bool get openLastBook => _prefs.getBool('openLastBook') ?? false;
  set openLastBook(bool value) => _prefs.setBool('openLastBook', value);

  /// The book opened most recently, for [openLastBook].
  String? get lastBookId => _prefs.getString('lastBookId');
  set lastBookId(String? value) => value == null ? _prefs.remove('lastBookId') : _prefs.setString('lastBookId', value);

  /// Whether a book was on screen, not My books, when the app was last used.
  bool get inBook => _prefs.getBool('inBook') ?? true;
  set inBook(bool value) => _prefs.setBool('inBook', value);

  /// The book to open at start: the last one, if Settings asks for it and the app was closed in it.
  String? get bookAtStart => openLastBook && inBook ? lastBookId : null;

  /// eBraille books show as print text (translated back from braille); false shows the braille.
  bool get brailleAsPrint => _prefs.getBool('brailleAsPrint') ?? true;
  set brailleAsPrint(bool value) => _prefs.setBool('brailleAsPrint', value);

  /// How the book's text looks (display_settings.dart), as the shared rules read it.
  Map<String, Object?> get display {
    try {
      final raw = jsonDecode(_prefs.getString('display') ?? '{}');
      return raw is Map<String, dynamic> ? raw : {};
    } catch (_) {
      return {};
    }
  }

  set display(Map<String, Object?> value) => _prefs.setString('display', jsonEncode(value));

  /// Seconds Skip back and Skip forward move recorded audio by.
  static const skipChoices = [5, 10, 15, 30, 60];
  int get skipSeconds {
    final s = _prefs.getInt('skipSeconds') ?? 10;
    return skipChoices.contains(s) ? s : 10;
  }

  set skipSeconds(int value) => _prefs.setInt('skipSeconds', value);

  /// What is read aloud (by the device voice and in recorded narration): page numbers, notes and
  /// note references, sidebars and producer's notes; and picture descriptions (device voice).
  bool get readPageNumbers => _prefs.getBool('readPageNumbers') ?? true;
  set readPageNumbers(bool value) => _prefs.setBool('readPageNumbers', value);
  bool get readNotes => _prefs.getBool('readNotes') ?? true;
  set readNotes(bool value) => _prefs.setBool('readNotes', value);
  bool get readSidebars => _prefs.getBool('readSidebars') ?? true;
  set readSidebars(bool value) => _prefs.setBool('readSidebars', value);
  bool get readPictures => _prefs.getBool('readPictures') ?? true;
  set readPictures(bool value) => _prefs.setBool('readPictures', value);

  /// The choices as the reading page takes them (web-view's ReadAloudOptions).
  Map<String, bool> get readAloud =>
      {'pageNumbers': readPageNumbers, 'notes': readNotes, 'sidebars': readSidebars, 'pictures': readPictures};

  /// Kinds of narration clip left out (the engine's isSkipped).
  Set<String> get skippedKinds => {
        if (!readPageNumbers) ...['page', 'linenum'],
        if (!readNotes) ...['note', 'noteref'],
        if (!readSidebars) ...['sidebar', 'prodnote'],
      };

  static String speedLabel(double r) => r == 1.0 ? t('Normal (1×)') : '$r×';

  static String depthLabel(int level) => switch (level) {
        0 => t('All levels'),
        1 => t('Level 1 only'),
        _ => t('Levels 1 to {level}', {'level': level}),
      };
}

/// One screen for the reading choices, in groups: text and colours (the rest of Display on its own
/// screen), reading aloud, what is read aloud, navigation, screen reader and starting the app.
class SettingsScreen extends StatefulWidget {
  const SettingsScreen({super.key, required this.settings});

  final AppSettings settings;

  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  AppSettings get _s => widget.settings;

  Future<T?> _choose<T>(String title, List<(T, String)> options, T current) {
    return showDialog<T>(
      context: context,
      builder: (context) => SimpleDialog(
        title: Text(title),
        children: [
          for (final (value, label) in options)
            SimpleDialogOption(
              onPressed: () => Navigator.pop(context, value),
              child: Text(value == current ? t('{choice} (current)', {'choice': label}) : label),
            ),
        ],
      ),
    );
  }

  String _languageLabel(String choice) {
    String name(String code) => availableLanguages.firstWhere((l) => l.code == code, orElse: () => AppLanguage(code, code)).name;
    return choice == 'auto' ? t('Same as the phone ({language})', {'language': name(appLanguage.value)}) : name(choice);
  }

  // The app's language (issue #27); the whole app is built again in it.
  Future<void> _chooseLanguage() async {
    final choice = await _choose(
      t('App language'),
      [('auto', _languageLabel('auto')), for (final l in availableLanguages) (l.code, l.name)],
      languageChoice,
    );
    if (choice != null && choice != languageChoice) await chooseLanguage(choice);
  }

  String _themeLabel(ThemeMode mode) => switch (mode) {
        ThemeMode.system => t('Same as the phone'),
        ThemeMode.light => t('Light'),
        ThemeMode.dark => t('Dark'),
      };

  Future<void> _chooseTheme() async {
    final mode = await _choose(t('App theme'), [for (final m in ThemeMode.values) (m, _themeLabel(m))], appThemeMode.value);
    if (mode != null) await chooseTheme(mode);
    if (mounted) setState(() {});
  }

  Future<void> _chooseSpeed() async {
    final r = await _choose(t('Reading speed'), [for (final r in AppSettings.rates) (r, AppSettings.speedLabel(r))], _s.rate);
    if (r != null) setState(() => _s.rate = r);
  }

  Future<void> _chooseSkip() async {
    final s = await _choose(t('Skip back and forward by'), [for (final s in AppSettings.skipChoices) (s, t('{seconds} seconds', {'seconds': s}))], _s.skipSeconds);
    if (s != null) setState(() => _s.skipSeconds = s);
  }

  Future<void> _chooseDepth() async {
    final l = await _choose(t('Heading depth'), [for (var l = 0; l <= 6; l++) (l, AppSettings.depthLabel(l))], _s.headingDepth);
    if (l != null) setState(() => _s.headingDepth = l);
  }

  Future<void> _chooseContents() async {
    final l = await _choose(t('Contents: levels listed'), [for (var l = 0; l <= 3; l++) (l, AppSettings.depthLabel(l))], _s.contentsDepth);
    if (l != null) setState(() => _s.contentsDepth = l);
  }

  Future<void> _chooseVoice() async {
    List<Map<String, String>> voices = const [];
    try {
      final raw = await phoneVoice.getVoices.timeout(const Duration(seconds: 4)) as List<dynamic>?;
      voices = [
        for (final v in raw ?? const [])
          if (v is Map && v['name'] != null && v['locale'] != null)
            {
              'name': '${v['name']}',
              'locale': '${v['locale']}',
              if (v['network_required'] == '1') 'network': '1',
            }
      ]..sort((a, b) => '${a['locale']} ${a['name']}'.compareTo('${b['locale']} ${b['name']}'));
    } catch (_) {
      // No list: only Automatic is offered.
    }
    if (!mounted) return;
    const automatic = <String, String>{};
    final current = _s.voice;
    final chosen = await showDialog<Map<String, String>>(
      context: context,
      builder: (context) => SimpleDialog(
        title: Text(t('Voice for reading aloud')),
        children: [
          SimpleDialogOption(
            onPressed: () => Navigator.pop(context, automatic),
            child: Text(current == null ? t("Automatic (matches the book's language) (current)") : t("Automatic (matches the book's language)")),
          ),
          if (voices.isEmpty) Padding(padding: const EdgeInsets.all(16), child: Text(t('No voices were found on this phone.'))),
          for (final v in voices)
            SimpleDialogOption(
              onPressed: () => Navigator.pop(context, {'name': v['name']!, 'locale': v['locale']!}),
              child: Text(() {
                final name = v['network'] != null
                    ? t('{language}: {voice}, needs internet', {'language': v['locale'], 'voice': v['name']})
                    : '${v['locale']}: ${v['name']}';
                return current?['name'] == v['name'] ? t('{choice} (current)', {'choice': name}) : name;
              }()),
            ),
        ],
      ),
    );
    if (chosen == null) return;
    setState(() => _s.voice = chosen.isEmpty ? null : chosen);
  }

  @override
  Widget build(BuildContext context) {
    final voice = _s.voice;
    return Scaffold(
      appBar: AppBar(title: Text(t('Settings'))),
      body: ScrollingPage(
        children: [
          SettingsGroup(title: t('Text and colours'), about: t("How the book's text looks"), children: [
            ListTile(
              title: Text(t('Text size')),
              subtitle: Text(displayLabel(_s, 'size')),
              onTap: () async {
                await chooseDisplay(context, _s, 'size', t('Text size'));
                setState(() {});
              },
            ),
            ListTile(
              title: Text(t('Text and background colours')),
              subtitle: Text(displayLabel(_s, 'colours')),
              onTap: () async {
                await chooseDisplay(context, _s, 'colours', t('Text and background colours'));
                setState(() {});
              },
            ),
            ListTile(
              title: Text(t('More display options')),
              subtitle: Text(t('Typeface, bold, spacing, margins, your own colours, highlighting and page numbers')),
              trailing: const Icon(Icons.chevron_right),
              onTap: () async {
                await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => DisplaySettingsScreen(settings: _s)));
                setState(() {});
              },
            ),
          ]),
          SettingsGroup(title: t('Reading aloud'), about: t('Speed and voice, for the phone voice and recorded audio'), children: [
            ListTile(title: Text(t('Reading speed')), subtitle: Text(AppSettings.speedLabel(_s.rate)), onTap: _chooseSpeed),
            ListTile(
              title: Text(t('Voice for reading aloud')),
              subtitle: Text(voice == null ? t("Automatic (matches the book's language)") : '${voice['locale']}: ${voice['name']}'),
              onTap: _chooseVoice,
            ),
            ListTile(
              title: Text(t('Skip back and forward by')),
              subtitle: Text(t('{seconds} seconds of recorded audio', {'seconds': _s.skipSeconds})),
              onTap: _chooseSkip,
            ),
          ]),
          SettingsGroup(title: t('What is read aloud'), about: t('Leave out parts of the book when reading aloud'), children: [
            SwitchListTile(
              title: Text(t('Page numbers')),
              value: _s.readPageNumbers,
              onChanged: (on) => setState(() => _s.readPageNumbers = on),
            ),
            SwitchListTile(
              title: Text(t('Footnotes and note references')),
              value: _s.readNotes,
              onChanged: (on) => setState(() => _s.readNotes = on),
            ),
            SwitchListTile(
              title: Text(t("Sidebars and producer's notes")),
              value: _s.readSidebars,
              onChanged: (on) => setState(() => _s.readSidebars = on),
            ),
            SwitchListTile(
              title: Text(t('Picture descriptions')),
              subtitle: Text(t('Read by the device voice where a picture is')),
              value: _s.readPictures,
              onChanged: (on) => setState(() => _s.readPictures = on),
            ),
          ]),
          SettingsGroup(title: t('Navigation'), about: t('How far the heading and contents commands go'), children: [
            ListTile(
              title: Text(t('Heading depth')),
              subtitle: Text(t('{depth}. Next and previous heading stop at these.', {'depth': AppSettings.depthLabel(_s.headingDepth)})),
              onTap: _chooseDepth,
            ),
            ListTile(
              title: Text(t('Contents: levels listed')),
              subtitle: Text(AppSettings.depthLabel(_s.contentsDepth)),
              onTap: _chooseContents,
            ),
          ]),
          SettingsGroup(title: t('Screen reader'), about: t('For reading with TalkBack or VoiceOver'), children: [
            SwitchListTile(
              title: Text(t('Screen reader mode')),
              subtitle: Text(t('The whole book as one page of plain text, for TalkBack and VoiceOver')),
              value: _s.screenReaderMode,
              onChanged: (on) => setState(() => _s.screenReaderMode = on),
            ),
          ]),
          SettingsGroup(title: t('Touch gestures'), about: t('On the book text, when TalkBack is off'), children: [
            SwitchListTile(
              title: Text(t('Swipe gestures')),
              subtitle: Text(t('Swipe left or right to move on or back. Swipe with two fingers to move by heading. Tap with two fingers to play or pause.')),
              value: _s.gestures,
              onChanged: (on) => setState(() => _s.gestures = on),
            ),
            if (_s.gestures)
              ListTile(
                title: Text(t('One-finger swipe moves by')),
                subtitle: Text(AppSettings.swipeLabel(_s.swipeMovesBy)),
                onTap: () async {
                  final by = await _choose(
                      t('One-finger swipe moves by'), [for (final c in AppSettings.swipeChoices) (c, AppSettings.swipeLabel(c))], _s.swipeMovesBy);
                  if (by != null) setState(() => _s.swipeMovesBy = by);
                },
              ),
          ]),
          SettingsGroup(title: t('Appearance'), children: [
            ListTile(title: Text(t('App theme')), subtitle: Text(_themeLabel(appThemeMode.value)), onTap: _chooseTheme),
          ]),
          SettingsGroup(title: t('Language'), children: [
            ListTile(
              title: Text(t('App language')),
              subtitle: Text(_languageLabel(languageChoice)),
              onTap: _chooseLanguage,
            ),
          ]),
          SettingsGroup(title: t('Starting the app'), children: [
            SwitchListTile(
              title: Text(t('Open the last book when the app starts')),
              subtitle: Text(t('Instead of starting at My books')),
              value: _s.openLastBook,
              onChanged: (on) => setState(() => _s.openLastBook = on),
            ),
          ]),
          SettingsGroup(title: t('Help'), children: [
            ListTile(
              title: Text(t('User guide')),
              trailing: const Icon(Icons.chevron_right),
              onTap: () => openUserGuide(context),
            ),
            ListTile(
              title: Text(t('Help: reading commands')),
              trailing: const Icon(Icons.chevron_right),
              onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const HelpScreen())),
            ),
          ]),
          const SizedBox(height: 24),
        ],
      ),
    );
  }
}
