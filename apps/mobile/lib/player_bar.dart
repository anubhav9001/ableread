import 'package:flutter/material.dart';

import 'i18n.dart';
import 'settings.dart';

/// One way to read: its name, and a line on what it does.
class ModeChoice {
  const ModeChoice({required this.value, required this.name, required this.about, required this.enabled});

  final String value;
  final String name;
  final String about;
  final bool enabled;
}

/// Asks how to read: the ways, each with what it does. Null when closed without choosing.
Future<String?> chooseMode(BuildContext context, List<ModeChoice> choices, String selected) => showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      builder: (context) => SingleChildScrollView(
        // Clear of the phone's own buttons.
        padding: EdgeInsets.only(bottom: 16 + MediaQuery.viewPaddingOf(context).bottom),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 24),
            child: Semantics(header: true, child: Text(t('Reading mode'), style: Theme.of(context).textTheme.titleLarge)),
          ),
          // Not a RadioGroup: there an arrow key chooses, which would close this at the first press.
          for (final c in choices)
            MergeSemantics(
              child: Semantics(
                inMutuallyExclusiveGroup: true,
                checked: c.value == selected,
                child: ListTile(
                  enabled: c.enabled,
                  leading: Icon(c.value == selected ? Icons.radio_button_checked : Icons.radio_button_unchecked,
                      color: c.value == selected ? Theme.of(context).colorScheme.primary : null),
                  title: Text(c.name),
                  subtitle: Text(c.about),
                  onTap: () => Navigator.pop(context, c.value),
                ),
              ),
            ),
        ]),
      ),
    );

/// Asks for the reading speed.
Future<double?> chooseSpeed(BuildContext context, double rate) => showDialog<double>(
      context: context,
      builder: (context) => SimpleDialog(title: Text(t('Reading speed')), children: [
        for (final r in AppSettings.rates)
          SimpleDialogOption(
            onPressed: () => Navigator.pop(context, r),
            child: Text(r == rate ? t('{choice} (current)', {'choice': AppSettings.speedLabel(r)}) : AppSettings.speedLabel(r)),
          ),
      ]),
    );

/// A phone held sideways: little height, so the controls take as little of it as they can.
bool isShortScreen(BuildContext context) {
  final size = MediaQuery.sizeOf(context);
  return size.height < 500 && size.width > size.height;
}

/// The reader's controls, at the bottom in reach of a thumb: the place in the book as a slider, the
/// play buttons, then how the book is read and how fast.
class PlayerBar extends StatefulWidget {
  const PlayerBar({
    super.key,
    required this.place,
    required this.placeWords,
    required this.start,
    required this.end,
    required this.onSeek,
    required this.onStep,
    required this.buttons,
    required this.mode,
    required this.onMode,
    required this.speed,
    required this.onSpeed,
  });

  /// 0 to 1.
  final double place;

  /// What TalkBack says of the place: "38 percent, Page 38 of 101".
  final String placeWords;
  final String start;
  final String end;
  final ValueChanged<double> onSeek;

  /// TalkBack's swipe up (1) or down (-1) on the slider.
  final ValueChanged<int> onStep;

  /// Previous heading, Previous phrase, Play, Next phrase, Next heading.
  final List<Widget> buttons;
  final String mode;
  final VoidCallback onMode;
  final double speed;
  final VoidCallback onSpeed;

  @override
  State<PlayerBar> createState() => _PlayerBarState();
}

class _PlayerBarState extends State<PlayerBar> {
  /// Where the finger is, until it lets go.
  double? _dragging;

  /// The slider's keyboard focus: said here, as the Slider's own semantics are left out.
  final _sliderFocus = FocusNode(debugLabel: 'Place in the book');

  @override
  void initState() {
    super.initState();
    _sliderFocus.addListener(() => setState(() {}));
  }

  @override
  void dispose() {
    _sliderFocus.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final small = Theme.of(context).textTheme.bodySmall!.copyWith(color: scheme.onSurface);
    final place = (_dragging ?? widget.place).clamp(0.0, 1.0);
    String percent(double p) => t('{percent} percent', {'percent': (p * 100).round()});
    // The small words at each side don't grow past 1.3 times: the same is in Where am I, at any size.
    Widget side(String text) => ExcludeSemantics(
        child: text.isEmpty ? const SizedBox(width: 8) : MediaQuery.withClampedTextScaling(maxScaleFactor: 1.3, child: Text(text, style: small)));
    final chip = OutlinedButton.styleFrom(
        minimumSize: const Size(48, 48), padding: const EdgeInsets.symmetric(horizontal: 14), foregroundColor: scheme.onSurface);
    // A slider takes all the height it is offered.
    final slider = SizedBox(height: 48, child: Row(children: [
      side(_dragging == null ? widget.start : '${(place * 100).round()}%'),
      Expanded(
        child: Semantics(
          container: true,
          slider: true,
          focusable: true,
          focused: _sliderFocus.hasFocus,
          label: t('Place in the book'),
          value: widget.placeWords,
          increasedValue: percent((widget.place + 0.05).clamp(0.0, 1.0)),
          decreasedValue: percent((widget.place - 0.05).clamp(0.0, 1.0)),
          onIncrease: () => widget.onStep(1),
          onDecrease: () => widget.onStep(-1),
          child: ExcludeSemantics(
            child: Slider(
              focusNode: _sliderFocus,
              value: place,
              inactiveColor: scheme.outline,
              onChanged: (v) => setState(() => _dragging = v),
              onChangeEnd: (v) {
                setState(() => _dragging = null);
                widget.onSeek(v);
              },
            ),
          ),
        ),
      ),
      side(widget.end),
    ]));
    final speedText = '${widget.speed == widget.speed.roundToDouble() ? widget.speed.round() : widget.speed}×';
    final mode = OutlinedButton(
      style: chip,
      onPressed: widget.onMode,
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        Flexible(child: Text(widget.mode, semanticsLabel: t('Reading mode: {mode}', {'mode': widget.mode}))),
        const SizedBox(width: 4),
        const Icon(Icons.arrow_drop_down),
      ]),
    );
    final speed = OutlinedButton(
      style: chip,
      onPressed: widget.onSpeed,
      child: Text(speedText, semanticsLabel: t('Reading speed: {speed}', {'speed': AppSettings.speedLabel(widget.speed)})),
    );

    // The slider, buttons, mode and speed are in this order for TalkBack however they are laid out.
    Widget layout(double width) {
      if (!isShortScreen(context)) {
        return Column(mainAxisSize: MainAxisSize.min, children: [
          slider,
          Row(mainAxisAlignment: MainAxisAlignment.spaceEvenly, children: widget.buttons),
          const SizedBox(height: 4),
          Wrap(alignment: WrapAlignment.center, spacing: 8, children: [mode, speed]),
        ]);
      }
      // One row, where it leaves the slider enough length: not with very large text or long names.
      double textWidth(String text) {
        final painter = TextPainter(
            text: TextSpan(text: text, style: Theme.of(context).textTheme.labelLarge),
            textDirection: Directionality.of(context),
            textScaler: MediaQuery.textScalerOf(context))
          ..layout();
        final w = painter.width;
        painter.dispose();
        return w;
      }

      const buttons = 4 * 48 + 56, padding = 2 * 28 + 28 + 3 * 8;
      final words = [widget.mode, speedText, widget.start, widget.end].map(textWidth).reduce((a, b) => a + b);
      final play = Row(mainAxisSize: MainAxisSize.min, children: widget.buttons);
      const gap = SizedBox(width: 8);
      if (width - buttons - padding - words >= 120) return Row(children: [Expanded(child: slider), gap, play, gap, mode, gap, speed]);
      return Column(mainAxisSize: MainAxisSize.min, children: [
        Row(children: [Expanded(child: slider), gap, play]),
        Wrap(alignment: WrapAlignment.center, spacing: 8, children: [mode, speed]),
      ]);
    }

    return Material(
      color: scheme.surface,
      shape: Border(top: BorderSide(color: scheme.outlineVariant)),
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(12, 0, 12, 4),
          child: LayoutBuilder(builder: (context, box) => layout(box.maxWidth)),
        ),
      ),
    );
  }
}
