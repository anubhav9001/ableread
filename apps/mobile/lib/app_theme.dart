import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

// The AbleRead by Saksham colours (docs/design/visual-review.md), the same as on Windows
// (styles.css). Written out rather than made from a seed, so navy and amber come out exactly.

const _navy = Color(0xFF17306B);
const _amber = Color(0xFFFFC233);
const _black = Color(0xFF111111);

const _light = ColorScheme(
  brightness: Brightness.light,
  primary: _navy,
  onPrimary: Colors.white,
  primaryContainer: Color(0xFFDCE3F5),
  onPrimaryContainer: Color(0xFF0B1A40),
  secondary: _amber,
  onSecondary: _black,
  secondaryContainer: Color(0xFFFFF4D6),
  onSecondaryContainer: Color(0xFF1A1A1A),
  tertiary: Color(0xFF1E6B34),
  onTertiary: Colors.white,
  error: Color(0xFFB3261E),
  onError: Colors.white,
  surface: Colors.white,
  onSurface: Color(0xFF1A1A1A),
  onSurfaceVariant: Color(0xFF3D4452),
  surfaceContainerLowest: Color(0xFFF4F6FB),
  surfaceContainerLow: Colors.white,
  surfaceContainer: Colors.white,
  surfaceContainerHigh: Colors.white,
  surfaceContainerHighest: Color(0xFFE8ECF5),
  outline: Color(0xFF5A6478),
  outlineVariant: Color(0xFF8792AC),
);

const _dark = ColorScheme(
  brightness: Brightness.dark,
  primary: _amber,
  onPrimary: _black,
  primaryContainer: Color(0xFF22305E),
  onPrimaryContainer: Color(0xFFF2F4FA),
  secondary: _amber,
  onSecondary: _black,
  secondaryContainer: Color(0xFF3A2F0A),
  onSecondaryContainer: Color(0xFFFFE8A8),
  tertiary: Color(0xFF8FD9A0),
  onTertiary: _black,
  error: Color(0xFFFFB4AB),
  onError: _black,
  surface: Color(0xFF18234A),
  onSurface: Color(0xFFF2F4FA),
  onSurfaceVariant: Color(0xFFC5CBDA),
  surfaceContainerLowest: Color(0xFF0E1630),
  surfaceContainerLow: Color(0xFF18234A),
  surfaceContainer: Color(0xFF22305E),
  surfaceContainerHigh: Color(0xFF22305E),
  surfaceContainerHighest: Color(0xFF22305E),
  outline: Color(0xFF9AA8CE),
  outlineVariant: Color(0xFF6C7DAE),
);

/// A scroll bar that stays in view on everything that scrolls up and down (dialogs, sheets, pages),
/// so it is plain to see that there is more. Android shows none by itself. Nothing is drawn where
/// all of it fits.
class AppScrollBehavior extends MaterialScrollBehavior {
  const AppScrollBehavior();

  @override
  Widget buildScrollbar(BuildContext context, Widget child, ScrollableDetails details) =>
      axisDirectionToAxis(details.direction) == Axis.vertical && details.physics is! NeverScrollableScrollPhysics
          ? Scrollbar(controller: details.controller, thumbVisibility: true, trackVisibility: true, child: child)
          : child;
}

/// The app's colours, light or dark (the accessibility tests check both).
ThemeData appTheme(Brightness brightness) {
  final dark = brightness == Brightness.dark;
  final scheme = dark ? _dark : _light;
  RoundedRectangleBorder rounded(double radius) => RoundedRectangleBorder(borderRadius: BorderRadius.circular(radius));
  final button = ButtonStyle(shape: WidgetStatePropertyAll(rounded(10)));
  return ThemeData(
    useMaterial3: true,
    colorScheme: scheme,
    scaffoldBackgroundColor: scheme.surfaceContainerLowest,
    // Nothing is smaller than 14.
    textTheme: const TextTheme(
      titleLarge: TextStyle(fontSize: 20, fontWeight: FontWeight.w600),
      titleMedium: TextStyle(fontSize: 17, fontWeight: FontWeight.w600),
      bodySmall: TextStyle(fontSize: 14, height: 1.4),
      labelMedium: TextStyle(fontSize: 14),
      labelSmall: TextStyle(fontSize: 14),
    ),
    appBarTheme: AppBarTheme(
      backgroundColor: dark ? const Color(0xFF13244F) : _navy,
      foregroundColor: Colors.white,
      // The same colour when the page scrolls under it.
      scrolledUnderElevation: 0,
    ),
    cardTheme: CardThemeData(
      color: scheme.surface,
      elevation: dark ? 0 : 1,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14), side: BorderSide(color: scheme.outlineVariant)),
    ),
    filledButtonTheme: FilledButtonThemeData(style: button),
    outlinedButtonTheme:
        OutlinedButtonThemeData(style: button.copyWith(side: WidgetStatePropertyAll(BorderSide(color: scheme.outline)))),
    textButtonTheme: TextButtonThemeData(style: button),
    // The screen shown is marked by a filled shape, not by a tint alone.
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: scheme.surface,
      indicatorColor: scheme.primary,
      iconTheme: WidgetStateProperty.resolveWith(
          (s) => IconThemeData(color: s.contains(WidgetState.selected) ? scheme.onPrimary : scheme.onSurfaceVariant)),
      labelTextStyle: WidgetStateProperty.resolveWith((s) => TextStyle(
          fontSize: 14,
          fontWeight: s.contains(WidgetState.selected) ? FontWeight.w700 : FontWeight.w500,
          color: s.contains(WidgetState.selected) ? scheme.onSurface : scheme.onSurfaceVariant)),
    ),
    scrollbarTheme: ScrollbarThemeData(
      thumbColor: WidgetStatePropertyAll(scheme.outline),
      trackColor: WidgetStatePropertyAll(scheme.surfaceContainerHighest),
      trackBorderColor: const WidgetStatePropertyAll(Colors.transparent),
      thickness: const WidgetStatePropertyAll(8),
      radius: const Radius.circular(4),
      crossAxisMargin: 2,
      minThumbLength: 48,
    ),
    dialogTheme: DialogThemeData(shape: rounded(14)),
    // The filter that is on is filled, as the reading mode in use is.
    chipTheme: ChipThemeData(
      backgroundColor: scheme.surface,
      selectedColor: scheme.primary,
      checkmarkColor: scheme.onPrimary,
      side: BorderSide(color: scheme.outline),
      shape: rounded(10),
      iconTheme: IconThemeData(color: scheme.onSurface, size: 18),
      labelStyle: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: scheme.onSurface),
      secondaryLabelStyle: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: scheme.onPrimary),
    ),
    // The mode in use is filled, as a pale tint alone is hard to tell from the others.
    segmentedButtonTheme: SegmentedButtonThemeData(
      style: ButtonStyle(
        backgroundColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? scheme.primary : scheme.surface),
        foregroundColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.disabled)
            ? scheme.onSurface.withValues(alpha: 0.38)
            : s.contains(WidgetState.selected)
                ? scheme.onPrimary
                : scheme.onSurface),
      ),
    ),
    floatingActionButtonTheme: const FloatingActionButtonThemeData(backgroundColor: _amber, foregroundColor: _black),
    inputDecorationTheme: InputDecorationTheme(filled: true, fillColor: scheme.surface),
    snackBarTheme: SnackBarThemeData(behavior: SnackBarBehavior.floating, shape: rounded(10)),
    progressIndicatorTheme: ProgressIndicatorThemeData(linearTrackColor: scheme.surfaceContainerLowest),
  );
}

// ---- Settings, App theme: the same as the phone, light or dark ----

const _key = 'appTheme';

/// The theme in use; the app is shown again when it changes.
final appThemeMode = ValueNotifier<ThemeMode>(ThemeMode.system);

Future<void> initTheme() async {
  final saved = (await SharedPreferences.getInstance()).getString(_key);
  appThemeMode.value = ThemeMode.values.asNameMap()[saved] ?? ThemeMode.system;
}

Future<void> chooseTheme(ThemeMode mode) async {
  appThemeMode.value = mode;
  await (await SharedPreferences.getInstance()).setString(_key, mode.name);
}

/// A bar for how far something is: an outline, and a filled part that stands out from the rest.
/// Hidden from TalkBack: the words beside it say the same.
class OutlinedProgress extends StatelessWidget {
  const OutlinedProgress({super.key, required this.value});

  /// 0 to 1.
  final double value;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return ExcludeSemantics(
      child: Container(
        height: 14,
        clipBehavior: Clip.antiAlias,
        decoration: BoxDecoration(
          color: scheme.brightness == Brightness.dark ? scheme.surfaceContainerLowest : Colors.white,
          border: Border.all(color: scheme.outline, width: 2),
          borderRadius: BorderRadius.circular(7),
        ),
        child: FractionallySizedBox(
          alignment: AlignmentDirectional.centerStart,
          widthFactor: value.clamp(0.0, 1.0),
          child: ColoredBox(color: scheme.primary),
        ),
      ),
    );
  }
}

/// A problem that stops the screen from being shown: what happened and, where it can help, a button.
class ErrorPanel extends StatelessWidget {
  const ErrorPanel({super.key, required this.message, this.retryLabel, this.onRetry});

  final String message;
  final String? retryLabel;
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: Container(
          constraints: const BoxConstraints(maxWidth: 480),
          padding: const EdgeInsets.all(24),
          decoration: BoxDecoration(
            color: scheme.surface,
            border: Border.all(color: scheme.error, width: 2),
            borderRadius: BorderRadius.circular(14),
          ),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            ExcludeSemantics(child: Icon(Icons.error_outline, size: 36, color: scheme.error)),
            const SizedBox(height: 12),
            Text(message, textAlign: TextAlign.center),
            if (onRetry != null) ...[
              const SizedBox(height: 16),
              FilledButton.icon(onPressed: onRetry, icon: const Icon(Icons.refresh), label: Text(retryLabel!)),
            ],
          ]),
        ),
      ),
    );
  }
}
