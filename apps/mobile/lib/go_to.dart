// Go to time or percentage, and times as spoken (as the engine's goto.ts).

import 'dart:math' as math;

import 'i18n.dart';

/// A place in recorded audio as spoken: "1 hour 2 minutes 5 seconds" (the engine's spokenTime).
String spokenTime(double seconds) {
  final total = math.max(0, seconds.floor());
  final h = total ~/ 3600, m = (total % 3600) ~/ 60, s = total % 60;
  final said = [
    if (h > 0) tp('{count} hour', '{count} hours', h),
    if (m > 0) tp('{count} minute', '{count} minutes', m),
    if (s > 0) tp('{count} second', '{count} seconds', s),
  ].join(' ');
  return said.isEmpty ? tp('{count} second', '{count} seconds', 0) : said;
}

/// "50", "50%" or "50 percent" of the book; "12:30" or "1:12:30" into it (the engine's parseGoTo).
({double? percent, double? seconds})? parseGoTo(String input) {
  final text = input.trim().toLowerCase().replaceAll(RegExp(r'\s+'), ' ');
  final percent = RegExp(r'^(\d+(?:[.,]\d+)?) ?(?:%|percent|per cent)?$').firstMatch(text);
  if (percent != null) {
    final value = double.parse(percent[1]!.replaceAll(',', '.'));
    return value <= 100 ? (percent: value, seconds: null) : null;
  }
  final time = RegExp(r'^(?:(\d+)[:.])?(\d{1,3})[:.](\d{1,2})$').firstMatch(text);
  if (time != null) {
    final h = time[1] == null ? null : int.parse(time[1]!);
    final m = int.parse(time[2]!), s = int.parse(time[3]!);
    if (s >= 60 || (h != null && m >= 60)) return null;
    return (percent: null, seconds: ((h ?? 0) * 3600 + m * 60 + s).toDouble());
  }
  return null;
}
