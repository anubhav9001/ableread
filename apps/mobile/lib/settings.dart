import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_tts/flutter_tts.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'display_settings.dart';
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
  bool get openLastBook => _prefs.getBool('openLastBook') ?? false;
  set openLastBook(bool value) => _prefs.setBool('openLastBook', value);

  /// The book opened most recently, for [openLastBook].
  String? get lastBookId => _prefs.getString('lastBookId');
  set lastBookId(String? value) => value == null ? _prefs.remove('lastBookId') : _prefs.setString('lastBookId', value);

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

  static String speedLabel(double r) => r == 1.0 ? 'Normal (1×)' : '$r×';

  static String depthLabel(int level) => switch (level) {
        0 => 'All levels',
        1 => 'Level 1 only',
        _ => 'Levels 1 to $level',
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
              child: Text(value == current ? '$label (current)' : label),
            ),
        ],
      ),
    );
  }

  Future<void> _chooseSpeed() async {
    final r = await _choose('Reading speed', [for (final r in AppSettings.rates) (r, AppSettings.speedLabel(r))], _s.rate);
    if (r != null) setState(() => _s.rate = r);
  }

  Future<void> _chooseSkip() async {
    final s = await _choose('Skip back and forward by', [for (final s in AppSettings.skipChoices) (s, '$s seconds')], _s.skipSeconds);
    if (s != null) setState(() => _s.skipSeconds = s);
  }

  Future<void> _chooseDepth() async {
    final l = await _choose('Heading depth', [for (var l = 0; l <= 6; l++) (l, AppSettings.depthLabel(l))], _s.headingDepth);
    if (l != null) setState(() => _s.headingDepth = l);
  }

  Future<void> _chooseContents() async {
    final l = await _choose('Contents: levels listed', [for (var l = 0; l <= 3; l++) (l, AppSettings.depthLabel(l))], _s.contentsDepth);
    if (l != null) setState(() => _s.contentsDepth = l);
  }

  Future<void> _chooseVoice() async {
    List<Map<String, String>> voices = const [];
    try {
      final raw = await FlutterTts().getVoices.timeout(const Duration(seconds: 4)) as List<dynamic>?;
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
        title: const Text('Voice for reading aloud'),
        children: [
          SimpleDialogOption(
            onPressed: () => Navigator.pop(context, automatic),
            child: Text("Automatic (matches the book's language)${current == null ? ' (current)' : ''}"),
          ),
          if (voices.isEmpty) const Padding(padding: EdgeInsets.all(16), child: Text('No voices were found on this phone.')),
          for (final v in voices)
            SimpleDialogOption(
              onPressed: () => Navigator.pop(context, {'name': v['name']!, 'locale': v['locale']!}),
              child: Text('${v['locale']}: ${v['name']}${v['network'] != null ? ', needs internet' : ''}'
                  '${current?['name'] == v['name'] ? ' (current)' : ''}'),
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
    // A heading, with a line on what the group is for.
    Widget section(String title, [String? about]) => Padding(
          padding: const EdgeInsets.fromLTRB(16, 20, 16, 4),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Semantics(header: true, child: Text(title, style: Theme.of(context).textTheme.titleSmall)),
              if (about != null) Text(about, style: Theme.of(context).textTheme.bodySmall),
            ],
          ),
        );
    return Scaffold(
      appBar: AppBar(title: const Text('Settings')),
      body: ScrollingPage(
        children: [
          section('Text and colours', "How the book's text looks"),
          ListTile(
            title: const Text('Text size'),
            subtitle: Text(displayLabel(_s, 'size')),
            onTap: () async {
              await chooseDisplay(context, _s, 'size', 'Text size');
              setState(() {});
            },
          ),
          ListTile(
            title: const Text('Text and background colours'),
            subtitle: Text(displayLabel(_s, 'colours')),
            onTap: () async {
              await chooseDisplay(context, _s, 'colours', 'Text and background colours');
              setState(() {});
            },
          ),
          ListTile(
            title: const Text('More display options'),
            subtitle: const Text('Typeface, bold, spacing, margins, your own colours, highlighting and page numbers'),
            trailing: const Icon(Icons.chevron_right),
            onTap: () async {
              await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => DisplaySettingsScreen(settings: _s)));
              setState(() {});
            },
          ),
          section('Reading aloud', 'Speed and voice, for the phone voice and recorded audio'),
          ListTile(title: const Text('Reading speed'), subtitle: Text(AppSettings.speedLabel(_s.rate)), onTap: _chooseSpeed),
          ListTile(
            title: const Text('Voice for reading aloud'),
            subtitle: Text(voice == null ? "Automatic (matches the book's language)" : '${voice['locale']}: ${voice['name']}'),
            onTap: _chooseVoice,
          ),
          ListTile(
            title: const Text('Skip back and forward by'),
            subtitle: Text('${_s.skipSeconds} seconds of recorded audio'),
            onTap: _chooseSkip,
          ),
          section('What is read aloud', 'Leave out parts of the book when reading aloud'),
          SwitchListTile(
            title: const Text('Page numbers'),
            value: _s.readPageNumbers,
            onChanged: (on) => setState(() => _s.readPageNumbers = on),
          ),
          SwitchListTile(
            title: const Text('Footnotes and note references'),
            value: _s.readNotes,
            onChanged: (on) => setState(() => _s.readNotes = on),
          ),
          SwitchListTile(
            title: const Text("Sidebars and producer's notes"),
            value: _s.readSidebars,
            onChanged: (on) => setState(() => _s.readSidebars = on),
          ),
          SwitchListTile(
            title: const Text('Picture descriptions'),
            subtitle: const Text('Read by the device voice where a picture is'),
            value: _s.readPictures,
            onChanged: (on) => setState(() => _s.readPictures = on),
          ),
          section('Navigation', 'How far the heading and contents commands go'),
          ListTile(
            title: const Text('Heading depth'),
            subtitle: Text('${AppSettings.depthLabel(_s.headingDepth)}. Next and previous heading stop at these.'),
            onTap: _chooseDepth,
          ),
          ListTile(
            title: const Text('Contents: levels listed'),
            subtitle: Text(AppSettings.depthLabel(_s.contentsDepth)),
            onTap: _chooseContents,
          ),
          section('Screen reader', 'For reading with TalkBack or VoiceOver'),
          SwitchListTile(
            title: const Text('Screen reader mode'),
            subtitle: const Text('The whole book as one page of plain text, for TalkBack and VoiceOver'),
            value: _s.screenReaderMode,
            onChanged: (on) => setState(() => _s.screenReaderMode = on),
          ),
          section('Starting the app'),
          SwitchListTile(
            title: const Text('Open the last book when the app starts'),
            subtitle: const Text('Instead of starting at My books'),
            value: _s.openLastBook,
            onChanged: (on) => setState(() => _s.openLastBook = on),
          ),
        ],
      ),
    );
  }
}
