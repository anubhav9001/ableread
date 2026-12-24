import 'dart:async';
import 'dart:io';
import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:flutter_tts/flutter_tts.dart';
import 'package:just_audio/just_audio.dart';

import 'app_log.dart';
import 'models.dart';

/// Plays the book's recorded narration clip by clip with the phone's native player.
/// Back-to-back clips of the same file play on without seeking, so narration has no gaps.
class RecordedPlayer {
  RecordedPlayer({
    required this.clips,
    required this.filePath,
    required this.onClip,
    required this.onState,
    required this.onEnded,
    this.clipStarts = const [],
  }) {
    _position = _player
        .createPositionStream(minPeriod: const Duration(milliseconds: 40), maxPeriod: const Duration(milliseconds: 80))
        .listen(_onPosition);
    _state = _player.playerStateStream.listen((state) {
      // Clips without an end run to the end of their file.
      if (state.processingState == ProcessingState.completed && playing && !_loading) _advance();
    });
  }

  final List<Clip> clips;

  /// Maps a book path to the file on disk (resolving case differences).
  final String Function(String bookPath) filePath;
  final void Function(int index) onClip;
  final void Function(bool playing) onState;
  final VoidCallback onEnded;

  /// Each clip's start on the book's clock (seconds), from the engine's timeline.
  final List<double> clipStarts;

  /// Kinds of clip the reader chose not to hear (Settings, Reading aloud): page, note...
  Set<String> skipped = const {};

  // Calls, headphones unplugged and other apps' sound are handled by the playback service
  // (playback_service.dart), so the reader's own state stays right.
  final AudioPlayer _player = AudioPlayer(handleInterruptions: false);
  late final StreamSubscription<Duration> _position;
  late final StreamSubscription<PlayerState> _state;
  int index = 0;
  bool playing = false;
  bool _loading = false;
  String? _file;
  int _token = 0;
  double _rate = 1;

  /// Where in its clip a paused [seekTime] left off (seconds), so Play starts there.
  double _pendingOffset = 0;

  bool _audible(int i) => clips[i].audio != null && !skipped.contains(clips[i].kind);

  int? nextAudible(int from, int direction) {
    for (var i = from + direction; i >= 0 && i < clips.length; i += direction) {
      if (_audible(i)) return i;
    }
    return null;
  }

  double _duration(int i) {
    final audio = clips[i].audio;
    final end = audio?.end;
    return audio == null || end == null ? 0 : math.max(0, end - audio.begin);
  }

  double get duration => clips.isEmpty || clipStarts.length < clips.length ? 0 : clipStarts.last + _duration(clips.length - 1);

  /// Seconds into the book: the clip's start on the book's clock, and how far into the clip.
  double get time {
    if (index >= clipStarts.length) return 0;
    final audio = clips[index].audio;
    var into = _pendingOffset;
    if (audio != null && playing && !_loading) into = math.max(0, _player.position.inMicroseconds / 1e6 - audio.begin);
    final length = _duration(index);
    return clipStarts[index] + (length > 0 ? math.min(into, length) : into);
  }

  /// Moves to a time in the book (seconds); keeps playing if playing. Returns false if there is no audio there.
  bool seekTime(double seconds) {
    if (clipStarts.length < clips.length) return false;
    final t = seconds.clamp(0, duration).toDouble();
    int? found;
    for (var i = 0; i < clips.length && clipStarts[i] <= t; i++) {
      if (clips[i].audio != null) found = i;
    }
    found ??= nextAudible(-1, 1);
    if (found == null) return false;
    final offset = (t - clipStarts[found]).clamp(0, _duration(found)).toDouble();
    index = found;
    if (playing) {
      _start(found, offset);
    } else {
      _pendingOffset = offset;
      onClip(found);
    }
    return true;
  }

  Future<void> play([int? from]) async {
    final start = from ?? index;
    final offset = start == index ? _pendingOffset : 0.0;
    final here = start < clips.length && clips[start].audio != null && (offset > 0 || _audible(start));
    final first = here ? start : nextAudible(start, 1);
    if (first == null) return onEnded();
    playing = true;
    onState(true);
    await _start(first, first == start ? offset : 0);
  }

  Future<void> pause() async {
    if (!playing) return;
    // Play carries on from here, not from the start of the recording: in an audio-only DAISY
    // book one recording can be a long passage (issue 43). Moving elsewhere (seek) forgets it.
    final audio = index < clips.length ? clips[index].audio : null;
    if (audio != null && !_loading) _pendingOffset = math.max(0, _player.position.inMicroseconds / 1e6 - audio.begin);
    playing = false;
    _token++;
    await _player.pause();
    onState(false);
  }

  /// Moves to a clip; keeps playing if playing.
  void seek(int i) {
    index = i;
    _pendingOffset = 0;
    if (playing) {
      _start(i);
    } else {
      onClip(i);
    }
  }

  Future<void> setRate(double rate) async {
    _rate = rate;
    await _player.setSpeed(rate);
  }

  Future<void> _start(int i, [double offset = 0]) async {
    final audio = clips[i].audio!;
    final token = ++_token;
    index = i;
    _pendingOffset = 0;
    _loading = true;
    onClip(i);
    try {
      final path = filePath(audio.path);
      if (path != _file) {
        _file = path;
        await _player.setFilePath(path);
      }
      if (token != _token) return;
      await _player.seek(Duration(microseconds: ((audio.begin + offset) * 1e6).round()));
      await _player.setSpeed(_rate);
      // play() completes only when playback stops, so it is not awaited.
      unawaited(_player.play());
    } catch (e) {
      debugPrint('Cannot play ${audio.path}: $e');
      if (token == _token) await pause();
    } finally {
      if (token == _token) _loading = false;
    }
  }

  void _onPosition(Duration position) {
    if (!playing || _loading) return;
    final end = clips[index].audio?.end;
    if (end != null && position.inMicroseconds / 1e6 >= end - 0.03) _advance();
  }

  void _advance() {
    final current = clips[index].audio;
    final next = nextAudible(index, 1);
    if (next == null) {
      // At the end of the book Play starts the last recording again, not its last moment.
      pause().then((_) => _pendingOffset = 0);
      onEnded();
      return;
    }
    final upcoming = clips[next].audio!;
    final continuous = current?.end != null &&
        upcoming.path == current!.path &&
        (upcoming.begin - current.end!).abs() < 0.05 &&
        _player.processingState != ProcessingState.completed;
    if (continuous) {
      index = next;
      onClip(next);
    } else {
      _start(next);
    }
  }

  Future<void> dispose() async {
    await _position.cancel();
    await _state.cancel();
    await _player.dispose();
  }
}

/// The phone's voice. One for the whole app: each new FlutterTts takes the voice's messages away from
/// the one before, and the open book then stopped after one paragraph.
final phoneVoice = FlutterTts();

/// Reads text blocks aloud with the phone's text-to-speech voice.
class SpeechReader {
  SpeechReader({required this.onBlock, required this.onState, required this.onFinished, required this.onVoiceFailed, this.onWord}) {
    _listen();
  }

  /// The voice's messages come to this book: again on each play, as another book (the user guide)
  /// may have been open over it.
  void _listen() {
    _tts.setCompletionHandler(_onDone);
    // Word positions as the voice reads (Android 8 and later), for the word or sentence highlight.
    _tts.setProgressHandler((text, start, end, word) {
      if (playing && _speaking == _token) onWord?.call(index, start, end);
    });
  }

  /// The voice reached a word of block `index`: its start and end in the block's text.
  final void Function(int index, int start, int end)? onWord;

  final void Function(int index) onBlock;
  final void Function(bool playing) onState;

  /// Called after the last loaded block while reading; loads the next document or stops.
  final Future<void> Function() onFinished;

  /// The phone's speech engine could not be started.
  final void Function() onVoiceFailed;

  final FlutterTts _tts = phoneVoice;
  List<TextBlock> blocks = const [];
  int index = 0;
  bool playing = false;
  int _token = 0;
  int _speaking = -1;
  Future<bool>? _ready;
  String _lang = '';

  /// A chosen voice ({name, locale}); null reads each book in a voice for its language.
  Map<String, String>? voice;

  /// Connects to the phone's default speech engine, retrying a few times.
  ///
  /// On some phones the first connection, made as the app starts, fails, and flutter_tts
  /// never tries again by itself (its check for a lost connection cannot see Android's
  /// internals on recent versions). Choosing the engine afresh makes a new connection.
  Future<bool> _connect() async {
    if (!Platform.isAndroid) return true;
    for (var attempt = 0; attempt < 2; attempt++) {
      try {
        final engine = await _tts.getDefaultEngine.timeout(const Duration(seconds: 2)) as String?;
        if (engine == null) return false;
        // Returns nothing on success; a failed connection throws.
        await _tts.setEngine(engine).timeout(const Duration(seconds: 3));
        return true;
      } catch (_) {
        // Try again below.
      }
      await Future<void>.delayed(const Duration(milliseconds: 500));
    }
    return false;
  }

  Future<void> load(TextDoc doc) async {
    blocks = doc.blocks;
    index = doc.index.clamp(0, blocks.isEmpty ? 0 : blocks.length - 1);
    // The language is set when reading starts, so opening a book never waits on the voice.
    _lang = doc.lang;
  }

  Future<void> play() async {
    // Starting on a part the reader chose not to hear (a page number, a note): go on to the next.
    while (index < blocks.length && blocks[index].skip) {
      index++;
    }
    if (index >= blocks.length) {
      index = blocks.isEmpty ? 0 : blocks.length - 1;
      onFinished();
      return;
    }
    playing = true;
    _listen();
    onState(true);
    if (!await (_ready ??= _connect())) {
      _ready = null; // Try again on the next Play.
      await pause();
      onVoiceFailed();
      return;
    }
    // The voice is set afresh for the first block read (_useLanguage).
    _speakingLang = null;
    if (playing) _speak();
  }

  Future<void> pause() async {
    final was = playing;
    playing = false;
    _token++;
    await _tts.stop();
    if (was) onState(false);
  }

  /// Moves to a block; keeps reading if reading.
  void jump(int i) {
    if (i < 0 || i >= blocks.length) return;
    index = i;
    if (playing) {
      _speak();
    } else {
      onBlock(i);
    }
  }

  /// Reads aloud only this text (Read selected text), then stops.
  Future<void> speakText(String text, [String lang = '']) async {
    await pause();
    if (!await (_ready ??= _connect())) {
      _ready = null;
      onVoiceFailed();
      return;
    }
    _speaking = -1;
    await _useLanguage(lang);
    await _tts.speak(text);
  }

  /// 1.0 is normal speed. Both Android and iOS treat 0.5 as their normal rate.
  Future<void> setRate(double rate) async {
    await _tts.setSpeechRate((0.5 * rate).clamp(0.1, 1.0));
    if (playing) _speak();
  }

  /// The language the voice is set to now; null until reading starts.
  String? _speakingLang;

  /// Languages this phone has no voice for, so they aren't asked for again.
  final Set<String> _missing = {};

  static String _primary(String lang) => lang.toLowerCase().split(RegExp('[-_]')).first;

  /// Sets the voice for a block in `lang` (the book's language when empty): the chosen voice when
  /// it speaks that language, else the phone's voice for it. A language the phone has no voice for
  /// is read by the chosen voice, or the book's language.
  Future<void> _useLanguage(String lang) async {
    lang = lang.isEmpty ? _lang : lang;
    if (lang == _speakingLang) return;
    _speakingLang = lang;
    final chosen = voice;
    if (chosen != null && (lang.isEmpty || _primary(chosen['locale'] ?? '') == _primary(lang))) {
      try {
        await _tts.setVoice(chosen);
        return;
      } catch (_) {
        // The voice has gone (uninstalled); fall back to the language.
        voice = null;
      }
    }
    if (lang.isNotEmpty && !_missing.contains(lang)) {
      try {
        final ok = await _tts.setLanguage(lang);
        if (ok == 1 || ok == true) return;
      } catch (_) {}
      _missing.add(lang);
      AppLog.info('speech', 'No voice on this phone for $lang; reading it in the book\'s voice.');
    }
    // No voice for the passage's language: the chosen voice, or the book's language.
    if (chosen != null) {
      try {
        await _tts.setVoice(chosen);
        return;
      } catch (_) {}
    }
    if (_lang.isNotEmpty && lang != _lang) {
      try {
        await _tts.setLanguage(_lang);
      } catch (_) {}
    }
  }

  Future<void> _speak() async {
    final token = ++_token;
    onBlock(index);
    await _tts.stop();
    if (token != _token) return;
    await _useLanguage(blocks[index].lang);
    if (token != _token) return;
    _speaking = token;
    await _tts.speak(blocks[index].text);
  }

  void _onDone() {
    if (!playing || _speaking != _token) return;
    var next = index + 1;
    while (next < blocks.length && blocks[next].skip) {
      next++;
    }
    if (next < blocks.length) {
      index = next;
      _speak();
    } else {
      onFinished();
    }
  }

  Future<void> dispose() => _tts.stop();
}
