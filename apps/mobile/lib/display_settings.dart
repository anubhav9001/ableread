import 'package:flutter/material.dart';

import 'i18n.dart';
import 'scrolling_page.dart';
import 'settings.dart';

/// The choices for how the book's text looks, as in the shared rules (web-view, display.ts,
/// DISPLAY_CHOICES), which apply them. Values are what the rules expect; labels are what the reader sees.
Map<String, List<(Object, String)>> get displayChoices => {
  'font': [
    ('book', t("The book's own")),
    ('sans', t('Sans serif (plain)')),
    ('serif', t('Serif')),
    ('readable', t('Wide and readable (Verdana)')),
    ('mono', t('Even width (monospace)')),
  ],
  'size': [
    for (final n in [75, 90, 100, 115, 130, 150, 175, 200, 250, 300]) (n, t('{n} percent', {'n': n}))
  ],
  'line': [(0, t('Normal')), (1.2, t('Tight (1.2)')), (1.5, '1.5'), (2, t('Double (2)')), (2.5, '2.5'), (3, t('Triple (3)'))],
  'word': [(0, t('Normal')), (0.15, t('Wider')), (0.3, t('Widest'))],
  'letter': [(0, t('Normal')), (0.05, t('Wider')), (0.12, t('Widest'))],
  'width': [('full', t('Full width (narrow margins)')), ('normal', t('Normal')), ('narrow', t('Narrow column (wide margins)'))],
  'colours': [
    ('app', t('Follow the app (light or dark)')),
    ('dark', t('White on black')),
    ('light', t('Black on white')),
    ('yellow-black', t('Yellow on black')),
    ('white-black', t('White on dark blue')),
    ('black-yellow', t('Black on yellow')),
    ('sepia', t('Dark brown on cream (sepia)')),
    ('custom', t('Your own colours')),
  ],
  'highlight': [
    ('phrase', t('By phrase (the paragraph or line being read)')),
    ('sentence', t('By sentence')),
    ('word', t('By word')),
    ('off', t('Off')),
  ],
  'highlightColour': [('yellow', t('Yellow')), ('green', t('Green')), ('blue', t('Light blue')), ('pink', t('Pink')), ('underline', t('Underline only'))],
};

/// Colours to pick from for "Your own colours" (no colour wheel: named colours read well with TalkBack).
List<(String, String)> get namedColours => [
  ('#000000', t('Black')),
  ('#ffffff', t('White')),
  ('#ffff00', t('Yellow')),
  ('#ffff66', t('Light yellow')),
  ('#00ff00', t('Bright green')),
  ('#00ffff', t('Cyan')),
  ('#00264d', t('Dark blue')),
  ('#1f3864', t('Navy')),
  ('#3b2a1a', t('Dark brown')),
  ('#f6ecd6', t('Cream')),
  ('#222222', t('Dark grey')),
  ('#dddddd', t('Light grey')),
  ('#ff9900', t('Orange')),
  ('#ffcccc', t('Pink')),
];

const _defaults = <String, Object>{
  'font': 'book',
  'bold': false,
  'size': 100,
  'line': 0,
  'word': 0,
  'letter': 0,
  'justify': false,
  'width': 'normal',
  'colours': 'app',
  'fg': '#000000',
  'bg': '#ffffff',
  'hidePages': false,
  'highlight': 'phrase',
  'highlightColour': 'yellow',
};

/// What [key] (a display choice, such as 'size') is now set to, as the reader sees it.
String displayLabel(AppSettings settings, String key) {
  final value = {..._defaults, ...settings.display}[key];
  for (final (v, label) in displayChoices[key]!) {
    if (v == value || (v is num && value is num && v.toDouble() == value.toDouble())) return label;
  }
  return '$value';
}

/// Asks for one display choice (Settings shows text size and colours itself) and saves it.
Future<void> chooseDisplay(BuildContext context, AppSettings settings, String key, String title) async {
  final d = {..._defaults, ...settings.display};
  final current = d[key];
  final chosen = await showDialog<Object>(
    context: context,
    builder: (context) => SimpleDialog(
      title: Text(title),
      children: [
        for (final (value, label) in displayChoices[key]!)
          SimpleDialogOption(
            onPressed: () => Navigator.pop(context, value),
            child: Text(value == current ? t('{choice} (current)', {'choice': label}) : label),
          ),
      ],
    ),
  );
  if (chosen != null) settings.display = {...d, key: chosen};
}

/// Settings, Display: how the book's text looks. Each choice is saved at once; the reader applies
/// them when you go back to the book.
class DisplaySettingsScreen extends StatefulWidget {
  const DisplaySettingsScreen({super.key, required this.settings});

  final AppSettings settings;

  @override
  State<DisplaySettingsScreen> createState() => _DisplaySettingsScreenState();
}

class _DisplaySettingsScreenState extends State<DisplaySettingsScreen> {
  late Map<String, Object?> _d = {..._defaults, ...widget.settings.display};

  void _set(String key, Object value) {
    setState(() => _d = {..._d, key: value});
    widget.settings.display = _d;
  }

  String _label(String key) {
    final value = _d[key];
    for (final (v, label) in displayChoices[key]!) {
      if (v == value || (v is num && value is num && v.toDouble() == value.toDouble())) return label;
    }
    return '$value';
  }

  String _colourName(String hex) => namedColours.where((c) => c.$1 == hex.toLowerCase()).map((c) => c.$2).firstOrNull ?? hex;

  Future<void> _choose(String key, String title) async {
    final current = _d[key];
    final chosen = await showDialog<Object>(
      context: context,
      builder: (context) => SimpleDialog(
        title: Text(title),
        children: [
          for (final (value, label) in displayChoices[key]!)
            SimpleDialogOption(
              onPressed: () => Navigator.pop(context, value),
              child: Text(value == current ? t('{choice} (current)', {'choice': label}) : label),
            ),
        ],
      ),
    );
    if (chosen != null) _set(key, chosen);
  }

  Future<void> _chooseColour(String key, String title) async {
    final current = '${_d[key]}'.toLowerCase();
    final chosen = await showDialog<String>(
      context: context,
      builder: (context) => SimpleDialog(
        title: Text(title),
        children: [
          for (final (hex, name) in namedColours)
            SimpleDialogOption(
              onPressed: () => Navigator.pop(context, hex),
              child: Row(children: [
                ExcludeSemantics(
                  child: Container(
                    width: 28,
                    height: 28,
                    margin: const EdgeInsets.only(right: 12),
                    decoration: BoxDecoration(color: Color(int.parse('ff${hex.substring(1)}', radix: 16)), border: Border.all()),
                  ),
                ),
                Text(hex == current ? t('{choice} (current)', {'choice': name}) : name),
              ]),
            ),
        ],
      ),
    );
    if (chosen != null) _set(key, chosen);
  }

  @override
  Widget build(BuildContext context) {
    ListTile choice(String key, String title) => ListTile(title: Text(title), subtitle: Text(_label(key)), onTap: () => _choose(key, title));
    SwitchListTile toggle(String key, String title, [String? subtitle]) => SwitchListTile(
          title: Text(title),
          subtitle: subtitle == null ? null : Text(subtitle),
          value: _d[key] == true,
          onChanged: (on) => _set(key, on),
        );
    return Scaffold(
      appBar: AppBar(title: Text(t('Display'))),
      body: Column(children: [
        DisplayPreview(display: _d),
        Expanded(child: ScrollingPage(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
            child: Text(t("How the book's text looks. Changes are saved at once and show when you go back to the book.")),
          ),
          SettingsGroup(title: t('Text'), children: [
            choice('size', t('Text size')),
            choice('font', t('Typeface')),
            toggle('bold', t('Bold text')),
          ]),
          SettingsGroup(title: t('Colours'), children: [
            choice('colours', t('Text and background colours')),
            if (_d['colours'] == 'custom') ...[
              ListTile(title: Text(t('Text colour')), subtitle: Text(_colourName('${_d['fg']}')), onTap: () => _chooseColour('fg', t('Text colour'))),
              ListTile(
                  title: Text(t('Background colour')), subtitle: Text(_colourName('${_d['bg']}')), onTap: () => _chooseColour('bg', t('Background colour'))),
            ],
          ]),
          SettingsGroup(title: t('Spacing and layout'), children: [
            choice('line', t('Line spacing')),
            choice('word', t('Space between words')),
            choice('letter', t('Space between letters')),
            choice('width', t('Line length and margins')),
            toggle('justify', t("Keep the book's justified text"), t('Lines spread to both edges')),
          ]),
          SettingsGroup(title: t('While reading aloud'), children: [
            choice('highlight', t('Highlight while reading aloud')),
            choice('highlightColour', t('Highlight colour')),
          ]),
          SettingsGroup(title: t('Page numbers'), children: [
            toggle('hidePages', t('Hide printed page numbers in the text')),
          ]),
          const SizedBox(height: 12),
          ListTile(
            title: Text(t('Reset display settings')),
            leading: const Icon(Icons.restart_alt),
            onTap: () {
              setState(() => _d = {..._defaults});
              widget.settings.display = _d;
            },
          ),
        ],
      )),
      ]),
    );
  }
}

/// The colours of each theme, and of the highlight, as in web-view's display.ts.
const _themes = {
  'dark': ('#ffffff', '#000000'),
  'light': ('#000000', '#ffffff'),
  'yellow-black': ('#ffff00', '#000000'),
  'white-black': ('#ffffff', '#00264d'),
  'black-yellow': ('#000000', '#ffff66'),
  'sepia': ('#3b2a1a', '#f6ecd6'),
};
const _highlights = {
  'yellow': ('#ffe066', '#000000'),
  'green': ('#a8eba8', '#000000'),
  'blue': ('#bcd8ff', '#000000'),
  'pink': ('#ffc2dc', '#000000'),
};

Color _hex(String hex) => Color(int.parse('ff${hex.substring(1)}', radix: 16));

/// Two sentences in the chosen look, with what reading aloud would mark. Hidden from TalkBack: the
/// choices below say the same in words.
class DisplayPreview extends StatelessWidget {
  const DisplayPreview({super.key, required this.display});

  final Map<String, Object?> display;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    double number(String key) => (display[key] as num? ?? 0).toDouble();
    final (fg, bg) = switch (display['colours']) {
      'custom' => (_hex('${display['fg']}'), _hex('${display['bg']}')),
      final String c when _themes.containsKey(c) => (_hex(_themes[c]!.$1), _hex(_themes[c]!.$2)),
      _ => (scheme.onSurface, scheme.surface),
    };
    // As the page: 18 at 100 percent.
    final size = 18 * number('size') / 100;
    final style = TextStyle(
      color: fg,
      fontSize: size,
      height: number('line') == 0 ? 1.6 : number('line'),
      fontWeight: display['bold'] == true ? FontWeight.bold : FontWeight.normal,
      wordSpacing: number('word') * size,
      letterSpacing: number('letter') * size,
      fontFamily: switch (display['font']) { 'serif' => 'serif', 'mono' => 'monospace', _ => null },
    );
    final mark = _highlights[display['highlightColour']];
    final marked = mark == null
        ? const TextStyle(decoration: TextDecoration.underline, decorationThickness: 2)
        : TextStyle(backgroundColor: _hex(mark.$1), color: _hex(mark.$2));
    final first = t('Reading is for everyone.');
    // By word: the first word; else the sentence.
    final end = display['highlight'] == 'off' ? 0 : display['highlight'] == 'word' ? '$first '.indexOf(' ') : first.length;
    return ExcludeSemantics(
      child: Container(
        width: double.infinity,
        margin: const EdgeInsets.fromLTRB(16, 12, 16, 4),
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
        constraints: const BoxConstraints(maxHeight: 130),
        clipBehavior: Clip.antiAlias,
        decoration: BoxDecoration(color: bg, border: Border.all(color: scheme.outline), borderRadius: BorderRadius.circular(14)),
        // Cut off rather than growing: large sizes would leave no room for the choices.
        child: SingleChildScrollView(
          // Not scrolled by hand, and apart from the page below, which has the scroll bar.
          primary: false,
          physics: const NeverScrollableScrollPhysics(),
          // Its size is the book's own setting.
          child: MediaQuery.withNoTextScaling(
            child: Text.rich(
              TextSpan(children: [
                TextSpan(text: first.substring(0, end), style: marked),
                TextSpan(text: '${first.substring(end)} ${t('This is how the text of your books will look.')}'),
              ]),
              style: style,
            ),
          ),
        ),
      ),
    );
  }
}

/// A picture from the book, to enlarge: pinch to zoom and drag, or Larger and Smaller.
class PictureScreen extends StatefulWidget {
  const PictureScreen({super.key, required this.src, required this.alt});

  final String src;
  final String alt;

  @override
  State<PictureScreen> createState() => _PictureScreenState();
}

class _PictureScreenState extends State<PictureScreen> {
  final _zoom = TransformationController();

  void _scale(double by) {
    final now = _zoom.value.getMaxScaleOnAxis();
    final next = (now * by).clamp(1.0, 8.0);
    setState(() => _zoom.value = Matrix4.identity()..scaleByDouble(next, next, next, 1));
  }

  @override
  void dispose() {
    _zoom.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(
          title: Text(t('Picture')),
          actions: [
            IconButton(tooltip: t('Larger'), icon: const Icon(Icons.zoom_in), onPressed: () => _scale(1.5)),
            IconButton(tooltip: t('Smaller'), icon: const Icon(Icons.zoom_out), onPressed: () => _scale(1 / 1.5)),
          ],
        ),
        body: Column(
          children: [
            Padding(
              padding: const EdgeInsets.all(16),
              child: Text(widget.alt.isEmpty ? t('This picture has no description.') : widget.alt),
            ),
            Expanded(
              child: InteractiveViewer(
                transformationController: _zoom,
                minScale: 1,
                maxScale: 8,
                child: Center(child: Image.network(widget.src, semanticLabel: widget.alt, fit: BoxFit.contain)),
              ),
            ),
          ],
        ),
      );
}
