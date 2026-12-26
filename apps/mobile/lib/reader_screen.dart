import 'app_log.dart';
import 'app_theme.dart';
import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show CustomSemanticsAction;
import 'package:flutter/services.dart';
import 'package:path/path.dart' as p;
import 'package:shared_preferences/shared_preferences.dart';
import 'package:webview_flutter/webview_flutter.dart';

import 'announcer.dart';
import 'field_label.dart';
import 'book_server.dart';
import 'book_store.dart';
import 'bookmarks.dart';
import 'answers.dart';
import 'highlights.dart';
import 'display_settings.dart';
import 'go_to.dart';
import 'help_screen.dart';
import 'i18n.dart';
import 'info_screen.dart';
import 'my_books.dart';
import 'models.dart';
import 'playback_service.dart';
import 'player_bar.dart';
import 'players.dart';
import 'reader_bridge.dart';
import 'reading_stats.dart';
import 'scrolling_page.dart';
import 'settings.dart';
import 'text_direction.dart';
import 'user_guide.dart';

class ReaderScreen extends StatefulWidget {
  const ReaderScreen({super.key, required this.store, required this.server, required this.book});

  final BookStore store;
  final BookServer server;
  final StoredBook book;

  @override
  State<ReaderScreen> createState() => _ReaderScreenState();
}

class _ReaderScreenState extends State<ReaderScreen> implements PlaybackControls {
  late final ReaderBridge _bridge = ReaderBridge(
    onLink: _followLink,
    onPlace: _onPlace,
    onTable: (open) {
      if (mounted) setState(() => _tableOpen = open);
    },
    onPicture: (src, alt) =>
        Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => PictureScreen(src: src, alt: alt))),
    onAnswers: (changes) => _answers.save(changes),
    onGesture: _onGesture,
  );
  late final AnswerStore _answers = AnswerStore(widget.book.id);
  late final SpeechReader _speech =
      SpeechReader(
      onBlock: _onBlock,
      onState: _onPlayState,
      onFinished: _onSpeechFinished,
      onWord: (index, start, end) => _bridge.call('spokenWord', [index, start, end]),
      onVoiceFailed: () => _announce(t(
          "The phone's reading voice could not be started. If this copy of the app is a Dual App, "
          'open the normal copy instead, or check Text-to-speech in accessibility settings.')));
  RecordedPlayer? _recorded;
  OpenedBook? _book;
  String? _error;

  ReadingMode _mode = ReadingMode.text;
  int _clipIndex = 0;
  TextDoc? _doc;
  late final ReadingStats _stats = ReadingStats(widget.book.id, playing: () => _isPlaying);
  int _headingLevel = 0;
  int _contentsDepth = 0;
  double _rate = 1;
  int _skipSeconds = 10;
  bool _gestures = true;
  String _swipeMovesBy = 'phrase';
  bool _gesturesSent = false;
  Map<String, bool> _readAloud = const {};
  bool _playing = false;
  bool? _pageDark;
  String _heading = '';
  String _page = '';
  String _time = '';

  /// The time part of [_time] alone ("1:05", not "1:05 of 3:20"), for bookmark and highlight places.
  String _timeAt = '';
  Timer? _saveTimer;

  @override
  void initState() {
    super.initState();
    _open();
  }

  @override
  void dispose() {
    _stats.close();
    _saveTimer?.cancel();
    _sleepTimer?.cancel();
    playback?.detach(this);
    _save();
    _recorded?.dispose();
    _speech.dispose();
    _announcer.dispose();
    super.dispose();
  }

  // ---- opening ----------------------------------------------------------------------

  Future<void> _open() async {
    try {
      final files = await widget.store.listFiles(widget.book.id);
      final byLower = {for (final f in files) f.toLowerCase(): f};
      final dir = widget.store.folder(widget.book.id).path;
      await _bridge.load(widget.server.readerUrl);
      final settings = await AppSettings.load();
      _textOnly = settings.screenReaderMode;
      _headingLevel = settings.headingDepth;
      _contentsDepth = settings.contentsDepth;
      _rate = settings.rate;
      _skipSeconds = settings.skipSeconds;
      _gestures = settings.gestures;
      _swipeMovesBy = settings.swipeMovesBy;
      _readAloud = settings.readAloud;
      _speech.voice = settings.voice;
      await _speech.setRate(_rate);
      await _bridge.call('display', [settings.display]);
      if (mounted) await _bridge.call('theme', [_pageDark = Theme.of(context).brightness == Brightness.dark]);
      await _bridge.call('readAloud', [_readAloud]);
      final opened =
          await _bridge.call<Map<String, dynamic>>('open', [widget.server.bookUrl(widget.book.id), files, _textOnly, settings.brailleAsPrint, await widget.store.textSizes(widget.book.id, files)]);
      final book = OpenedBook.fromJson(opened!);
      AppLog.info('book',
          'Opened "${book.title}": ${book.narration.length} narration clips, ${book.toc.length} top contents entries, screen reader mode ${_textOnly ? 'on' : 'off'}.');
      await _sendHighlights();
      await _bridge.call('setAnswers', [await _answers.load()]);

      _recorded = RecordedPlayer(
        clips: book.narration,
        filePath: (path) => p.joinAll([dir, ...(byLower[path.toLowerCase()] ?? path).split('/')]),
        onClip: _onClip,
        onState: _onPlayState,
        onEnded: _bookEnded,
        clipStarts: book.clipStarts,
      )..skipped = settings.skippedKinds;

      // Keep the library entry in step with the book itself, for My books (search, filters, details).
      final stored = widget.book;
      if (book.title.isNotEmpty) stored.title = book.title;
      stored
        ..authors = book.authors
        ..lastOpened = DateTime.now()
        ..format = book.format
        ..kind = book.kind
        ..language = book.language
        ..publisher = book.publisher
        ..narrators = book.narrators
        ..accessibility = [
          for (final e in book.entries)
            if (RegExp(r'^(schema:)?access|^a11y:|conformsto', caseSensitive: false).hasMatch(e.name)) (name: e.name, value: e.value)
        ]
        ..cover = book.cover == null ? null : (byLower[book.cover!.toLowerCase()] ?? book.cover);
      await widget.store.save();
      await _recorded!.setRate(_rate);

      final saved = await _loadPosition();
      _clipIndex = (saved?['clipIndex'] as int?) ?? 0;
      final savedMode = ReadingMode.values.asNameMap()[saved?['mode']];
      setState(() => _book = book);
      playback?.attach(this);
      unawaited(_stats.open());
      await _setMode(savedMode != null && book.option(savedMode).available ? savedMode : book.defaultMode,
          restore: true, savedBlockPath: saved?['docPath'] as String?, savedBlock: saved?['block'] as int?);
      if (_screenReaderOn && _mode != ReadingMode.audio) {
        // Like a printed book left open: the screen reader goes on reading where it stopped.
        await _moveScreenReaderToPlace();
      } else {
        _announce(t('{title}. {kind}.', {'title': book.title, 'kind': _kind}));
      }
    } catch (e, stack) {
      AppLog.error('book', 'Could not open this book: $e', stack);
      setState(() => _error = t('Could not open this book: {error}', {'error': BookProblem.from(e)}));
    }
  }

  // ---- helpers ----------------------------------------------------------------------

  String get _source => _book?.option(_mode).audioSource ?? 'none';

  /// Recorded-audio books move clip by clip; device-voice reading moves block by block.
  bool get _usesClips => _source == 'recorded' || !(_book?.hasText ?? false);

  /// TalkBack or VoiceOver is on.
  bool get _screenReaderOn => mounted && MediaQuery.of(context).accessibleNavigation;

  static const _accessibility = MethodChannel('org.saksham.ableread/accessibility');

  // ---- gestures (issue #33) ----------------------------------------------------------

  /// Tells the page whether to watch for swipes: the setting, and never with TalkBack, which
  /// uses swipes itself (its users have the same commands as actions on the Play button).
  void _applyGestures() {
    if (_book == null) return;
    final on = _gestures && !_screenReaderOn;
    if (on == _gesturesSent) return;
    _gesturesSent = on;
    unawaited(_bridge.call('setGestures', [on]));
  }

  void _onGesture(String gesture) {
    if (!_gestures || _screenReaderOn) return;
    AppLog.info('reader', 'Gesture: $gesture');
    Future<void> by(int direction) => switch (_swipeMovesBy) {
          'page' => _stepPage(direction),
          'heading' => _stepHeading(direction),
          _ => _stepPhrase(direction),
        };
    // Left moves on, as turning a page; in a right-to-left book (Urdu, Arabic) right moves on.
    final rtl = _book?.rtl ?? false;
    switch (gesture) {
      case 'swipe-left':
        by(rtl ? -1 : 1);
      case 'swipe-right':
        by(rtl ? 1 : -1);
      case 'two-swipe-left':
        _stepHeading(rtl ? -1 : 1);
      case 'two-swipe-right':
        _stepHeading(rtl ? 1 : -1);
      case 'two-tap':
        _togglePlay();
    }
  }

  /// The reading commands as TalkBack and VoiceOver actions on the Play button: with the button
  /// focused, TalkBack's actions menu (or swipe up or down, then double-tap) moves through the
  /// book without leaving it.
  Map<CustomSemanticsAction, VoidCallback> get _readingActions => {
        CustomSemanticsAction(label: t('Next phrase')): () => _stepPhrase(1),
        CustomSemanticsAction(label: t('Previous phrase')): () => _stepPhrase(-1),
        CustomSemanticsAction(label: t('Next heading')): () => _stepHeading(1),
        CustomSemanticsAction(label: t('Previous heading')): () => _stepHeading(-1),
        CustomSemanticsAction(label: t('Next page')): () => _stepPage(1),
        CustomSemanticsAction(label: t('Previous page')): () => _stepPage(-1),
        if (_recorded != null && _usesClips) ...{
          CustomSemanticsAction(label: t('Forward {seconds} seconds', {'seconds': _skipSeconds})): () => _skipBySeconds(1),
          CustomSemanticsAction(label: t('Back {seconds} seconds', {'seconds': _skipSeconds})): () => _skipBySeconds(-1),
        },
        CustomSemanticsAction(label: t('Where am I')): _showWhereAmI,
      };

  /// Puts TalkBack's or VoiceOver's cursor on the current place in the text.
  Future<void> _moveScreenReaderToPlace() async {
    // Let the screen reader finish settling on the newly opened screen first.
    await Future<void>.delayed(const Duration(milliseconds: 800));
    if (!mounted) return;
    if (Platform.isAndroid) {
      try {
        await _accessibility.invokeMethod<bool>('focusWebView');
      } on PlatformException {
        // Without it the place is still shown; the screen reader just starts at the top.
      }
    }
    await _bridge.call('startAt', [_usesClips ? null : _doc?.index]);
  }

  bool get _isPlaying => (_recorded?.playing ?? false) || _speech.playing;

  final _announcer = Announcer();

  /// Notes a menu choice in the tester log, and gives it back.
  String _logged(String choice) {
    AppLog.info('reader', 'Menu: $choice');
    return choice;
  }

  /// Read to the end: says so, and My books lists the book as finished.
  void _bookEnded() {
    _announce(t('End of book'));
    if (!widget.book.finished) {
      widget.book.finished = true;
      unawaited(widget.store.save());
    }
  }

  void _announce(String message) {
    AppLog.info('reader', 'Said: $message');
    if (mounted) _announcer.say(context, message);
  }

  String _formatTime(double seconds) {
    final s = seconds.floor();
    String two(int n) => n.toString().padLeft(2, '0');
    return s >= 3600 ? '${s ~/ 3600}:${two(s % 3600 ~/ 60)}:${two(s % 60)}' : '${s ~/ 60}:${two(s % 60)}';
  }

  Future<void> _pauseAll() async {
    await _recorded?.pause();
    await _speech.pause();
  }

  // ---- position -----------------------------------------------------------------------

  String get _positionKey => 'position:${widget.book.id}';

  // ---- screen reader mode -------------------------------------------------------------

  /// Screen reader mode: the whole book as one text-only page, read straight through with
  /// TalkBack or VoiceOver, keeping its headings, lists, tables and links. A setting for all books.
  static const _textOnlyKey = 'screenReaderMode';
  bool _textOnly = false;

  Future<void> _setTextOnly(bool on) async {
    AppLog.info('reader', 'Screen reader mode ${on ? 'on' : 'off'}');
    if (on == _textOnly) return;
    await _pauseAll();
    setState(() => _textOnly = on);
    await (await SharedPreferences.getInstance()).setBool(_textOnlyKey, on);
    if (on) _announce(t('Preparing the text of the whole book'));
    final keep = _doc?.index;
    await _bridge.call('setTextOnly', [on]);
    if (!_usesClips && _doc != null) {
      await _loadDoc(await _bridge.call<Map<String, dynamic>>('textAt', [TextRef(_doc!.path).toJson(), null]),
          highlight: false);
      final doc = _doc!;
      if (keep != null && keep < doc.blocks.length) {
        doc.index = keep;
        _speech.index = keep;
      }
      await _bridge.call('highlightBlock', [doc.index, false]);
    } else if (_mode == ReadingMode.textAudio) {
      await _bridge.call('showClip', [_clipIndex, false]);
    }
    _announce(on
        ? t('Screen reader mode on. The whole book is one page of plain text.')
        : t('Screen reader mode off. The book is shown chapter by chapter.'));
    if (_screenReaderOn && _mode != ReadingMode.audio) await _moveScreenReaderToPlace();
  }

  Future<Map<String, dynamic>?> _loadPosition() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_positionKey);
    return raw == null ? null : jsonDecode(raw) as Map<String, dynamic>;
  }

  /// How far through the book the reader is, 0 to 100, as Where am I says.
  double? _percentThrough() {
    final book = _book;
    if (book == null) return null;
    if (_usesClips) {
      return book.duration > 0 && _clipIndex < book.clipStarts.length ? book.clipStarts[_clipIndex] / book.duration * 100 : null;
    }
    final doc = _doc;
    final section = doc == null ? -1 : book.readingOrder.indexWhere((r) => r.toLowerCase() == doc.path.toLowerCase());
    if (doc == null || section < 0) return null;
    return book.fractionThrough(section, doc.blocks.isEmpty ? 0.0 : doc.index / doc.blocks.length) * 100;
  }

  /// The progress in My books has changed since it was last written.
  bool _percentChanged = false;

  void _scheduleSave() {
    // Straight away, so My books is right however soon the reader goes back to it.
    final percent = _percentThrough()?.round().clamp(0, 100);
    if (percent != null && percent != widget.book.percent) {
      widget.book.percent = percent;
      _percentChanged = true;
    }
    _saveTimer?.cancel();
    _saveTimer = Timer(const Duration(seconds: 1), _save);
  }

  Future<void> _save() async {
    if (_book == null) return;
    if (_percentChanged) {
      _percentChanged = false;
      unawaited(widget.store.save());
    }
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(
        _positionKey, jsonEncode({'mode': _mode.name, 'clipIndex': _clipIndex, 'docPath': _doc?.path, 'block': _doc?.index}));
  }

  // ---- modes --------------------------------------------------------------------------

  /// [restore] is for opening the book: it returns to the saved place, putting the screen reader there.
  Future<void> _setMode(ReadingMode next, {bool restore = false, String? savedBlockPath, int? savedBlock}) async {
    AppLog.info('reader', 'Mode: ${next.name}${restore ? ' (restored)' : ''}');
    final book = _book;
    if (book == null) return;
    if (!book.option(next).available) return;
    final wasPlaying = _isPlaying;
    final wasByBlock = !_usesClips;
    await _pauseAll();

    // Carry the place across from block-by-block reading to a clip.
    if (wasByBlock && _doc != null) {
      final clip = await _bridge.call<int>('clipForBlock', [_doc!.index]);
      if (clip != null) _clipIndex = clip;
    }
    setState(() => _mode = next);

    if (!_usesClips) {
      // Keep the exact block, from the saved place or from the mode being left.
      final path = restore ? savedBlockPath : (wasByBlock ? _doc?.path : null);
      final block = restore ? savedBlock : (wasByBlock ? _doc?.index : null);
      await _loadDoc(await _bridge.call<Map<String, dynamic>>('textAt', [path == null ? null : TextRef(path).toJson(), _clipIndex]));
      if (block != null && _doc != null && path == _doc!.path) _speech.jump(block);
    } else if (_mode == ReadingMode.textAudio) {
      await _bridge.call('showClip', [_clipIndex, restore]);
    }
    await _updateLocation();
    if (wasPlaying) await _play();
  }

  /// [highlight] is false when following the screen reader, so the page doesn't jump under it.
  Future<void> _loadDoc(Map<String, dynamic>? json, {bool highlight = true}) async {
    if (json == null) return;
    final doc = TextDoc.fromJson(json);
    _doc = doc;
    await _speech.load(doc);
    if (highlight) await _bridge.call('highlightBlock', [doc.index, false]);
  }

  // ---- playback -----------------------------------------------------------------------

  Future<void> _play() async {
    if (_source == 'recorded') {
      await _recorded?.play(_clipIndex);
    } else if (_source == 'tts') {
      _speech.play();
    } else {
      // As the engine's BRAILLE_NOT_SPOKEN: the device voice can't read braille cells.
      _announce(_book?.format == 'ebraille'
          ? t("This is a braille book (eBraille): its text is braille cells, which the device voice can't read aloud. Read it on screen or on a braille display.")
          : t('There is nothing to play in this mode.'));
    }
  }

  Future<void> _togglePlay() async {
    if (_isPlaying) {
      await _pauseAll();
    } else {
      await _play();
    }
  }

  void _onPlayState(bool playing) {
    if (mounted) setState(() => _playing = _isPlaying);
    _showPlayback();
    // While reading aloud the app itself knows the place; following the screen reader is for when it is quiet.
    _bridge.call('setTracking', [!_isPlaying]);
    // The word or sentence highlight goes when reading stops.
    if (!_isPlaying) _bridge.call('spokenWord', [-1, 0, 0]);
  }

  void _onClip(int index) {
    _clipIndex = index;
    if (_mode == ReadingMode.textAudio) _bridge.call('showClip', [index, false]);
    _updateLocation();
    _scheduleSave();
  }

  void _onBlock(int index) {
    _doc?.index = index;
    // The screen reader stays on the button pressed (see _sayBlock), so it can be pressed again.
    _bridge.call('highlightBlock', [index, false]);
    // A new phrase: the last word or sentence highlight goes (the next word sets it again).
    _bridge.call('spokenWord', [-1, 0, 0]);
    _updateLocation();
    _scheduleSave();
  }

  /// TalkBack or VoiceOver read on through the text by itself: remember where it got to.
  Future<void> _onPlace(String path, int index, int? clip) async {
    _stats.active();
    if (_isPlaying || _book == null) return;
    if (_usesClips) {
      // In screen reader mode TalkBack can read on into another chapter: find its clip there.
      clip ??= await _bridge.call<int>('clipIn', [path, index]);
      if (clip == null || clip == _clipIndex) return;
      _clipIndex = clip;
    } else {
      var doc = _doc;
      if (doc != null && doc.path != path) {
        await _loadDoc(await _bridge.call<Map<String, dynamic>>('textAt', [TextRef(path).toJson(), null]),
            highlight: false);
        await _bridge.call('notePlace', [index]);
        doc = _doc;
      }
      if (doc == null || doc.path != path || index >= doc.blocks.length) return;
      doc.index = index;
      _speech.index = index;
    }
    _updateLocation();
    _scheduleSave();
  }

  Future<void> _onSpeechFinished() async {
    final next = await _bridge.call<Map<String, dynamic>>('textDocument', [1]);
    if (next == null) {
      await _speech.pause();
      _bookEnded();
      return;
    }
    await _loadDoc(next);
    _speech.play();
  }

  // ---- navigation ---------------------------------------------------------------------

  Future<void> _goTo({int? clipIndex, TextRef? target, required String label}) async {
    if (_usesClips && clipIndex != null) {
      _recorded?.seek(clipIndex);
      if (!_isPlaying) _announce(label);
      return;
    }
    if (target != null || clipIndex != null) await _goToText(target, clipIndex: clipIndex);
    if (!_isPlaying) _announce(label);
  }

  Future<void> _goToText(TextRef? target, {int? clipIndex}) async {
    if (_usesClips) return;
    final wasPlaying = _speech.playing;
    await _loadDoc(await _bridge.call<Map<String, dynamic>>('textAt', [target?.toJson(), clipIndex]));
    if (wasPlaying) {
      _speech.play();
    } else {
      _onBlock(_doc!.index);
    }
  }

  Future<void> _stepPhrase(int direction) async {
    if (_usesClips) {
      final next = _recorded?.nextAudible(_clipIndex, direction);
      if (next == null) return _announce(direction > 0 ? t('End of book') : t('Start of book'));
      _recorded!.seek(next);
      return;
    }
    final doc = _doc;
    if (doc == null) return;
    final target = doc.index + direction;
    if (target >= 0 && target < doc.blocks.length) {
      _speech.jump(target);
      return _sayBlock();
    }
    await _changeDoc(direction);
  }

  /// Reads out the current block after stepping by hand, unless reading aloud already does.
  void _sayBlock() {
    final doc = _doc;
    if (doc != null && !_speech.playing && doc.index < doc.blocks.length) _announce(doc.blocks[doc.index].text);
  }

  Future<void> _changeDoc(int direction) async {
    final next = await _bridge.call<Map<String, dynamic>>('textDocument', [direction]);
    if (next == null) return _announce(direction > 0 ? t('End of book') : t('Start of book'));
    final wasPlaying = _speech.playing;
    await _loadDoc(next);
    if (wasPlaying) {
      _speech.play();
    } else {
      _onBlock(_doc!.index);
      _sayBlock();
    }
  }

  Future<void> _stepHeading(int direction) async {
    if (_usesClips) {
      final r = await _bridge.call<Map<String, dynamic>>('clipNav', ['heading', direction, _clipIndex, _headingLevel]);
      if (r == null) return _announce(direction > 0 ? t('No next heading') : t('No previous heading'));
      return _goTo(clipIndex: r['clipIndex'] as int, label: r['label'] as String);
    }
    final doc = _doc;
    if (doc == null) return;
    for (var i = doc.index + direction; i >= 0 && i < doc.blocks.length; i += direction) {
      final level = doc.blocks[i].heading;
      if (level != null && (_headingLevel == 0 || level <= _headingLevel)) {
        _speech.jump(i);
        _announce(doc.blocks[i].text);
        return;
      }
    }
    // No more headings in this chapter: look in the next or previous ones.
    final fromPath = doc.path;
    final fromIndex = doc.index;
    while (true) {
      final json = await _bridge.call<Map<String, dynamic>>('textDocument', [direction]);
      if (json == null) break;
      final candidate = TextDoc.fromJson(json);
      final blocks = candidate.blocks;
      for (var i = direction > 0 ? 0 : blocks.length - 1; i >= 0 && i < blocks.length; i += direction) {
        final level = blocks[i].heading;
        if (level != null && (_headingLevel == 0 || level <= _headingLevel)) {
          await _loadDoc(json, highlight: false);
          _speech.jump(i);
          _announce(blocks[i].text);
          return;
        }
      }
    }
    // None anywhere: stay where the reader was.
    await _loadDoc(await _bridge.call<Map<String, dynamic>>('textAt', [TextRef(fromPath).toJson(), null]), highlight: false);
    _speech.jump(fromIndex);
    _announce(direction > 0 ? t('No next heading') : t('No previous heading'));
  }

  Future<void> _stepPage(int direction) async {
    // As on Windows: not "No next page", which sounds as if the end was reached.
    if (!(_book?.hasPages ?? false)) return _announce(t('This book has no page numbers.'));
    if (_usesClips) {
      final r = await _bridge.call<Map<String, dynamic>>('clipNav', ['page', direction, _clipIndex, 0]);
      if (r == null) return _announce(direction > 0 ? t('No next page') : t('No previous page'));
      return _goTo(clipIndex: r['clipIndex'] as int, label: r['label'] as String);
    }
    final r = await _bridge.call<Map<String, dynamic>>('pageInText', [direction, _doc?.index ?? 0]);
    if (r == null) return _announce(direction > 0 ? t('No next page in this section') : t('No previous page in this section'));
    _speech.jump(r['index'] as int);
    _announce(r['label'] as String);
  }

  /// Next (1) or previous (-1) entry of the table of contents.
  Future<void> _stepSection(int direction) async {
    final r = await _bridge.call<Map<String, dynamic>>('section', [direction, _contentsDepth, _usesClips, _clipIndex]);
    if (r == null) return _announce(direction > 0 ? t('No next section') : t('No previous section'));
    if (r['none'] == true) return _announce(t('This book has no table of contents.'));
    await _goTo(
      clipIndex: r['clipIndex'] as int?,
      target: r['target'] == null ? null : TextRef.fromJson(r['target'] as Map<String, dynamic>),
      label: r['label'] as String,
    );
  }

  Future<void> _goToPage() async {
    if (!(_book?.hasPages ?? false)) return _announce(t('This book has no page numbers.'));
    final controller = TextEditingController();
    final label = await showDialog<String>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(t('Go to page')),
        content: TextField(
          controller: controller,
          autofocus: true,
          decoration: InputDecoration(label: FieldLabel(t('Page number'), controller: controller)),
          onSubmitted: (v) => Navigator.pop(context, v),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: Text(t('Cancel'))),
          TextButton(onPressed: () => Navigator.pop(context, controller.text), child: Text(t('Go'))),
        ],
      ),
    );
    if (label == null || label.trim().isEmpty) return;
    final r = await _bridge.call<Map<String, dynamic>>('findPage', [label]);
    if (r == null) return _announce(t('Page {page} not found', {'page': label}));
    _rememberSpot();
    await _goTo(
      clipIndex: r['clipIndex'] as int?,
      target: r['target'] == null ? null : TextRef.fromJson(r['target'] as Map<String, dynamic>),
      label: r['label'] as String,
    );
  }

  Future<void> _showContents() async {
    final entries = [
      for (final e in _book?.toc ?? const <NavEntry>[]) ...e.flatten(),
    ].where((e) => _contentsDepth == 0 || e.level <= _contentsDepth).toList();
    final chosen = await showModalBottomSheet<NavEntry>(
      context: context,
      isScrollControlled: true,
      builder: (context) => DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.7,
        builder: (context, scroll) => Column(
          children: [
            Padding(
              padding: const EdgeInsets.all(16),
              child: Text(t('Contents'), style: Theme.of(context).textTheme.titleLarge, semanticsLabel: t('Contents')),
            ),
            Expanded(
              child: entries.isEmpty
                  ? Center(child: Text(t('This book has no table of contents.')))
                  : ListView.builder(
                      controller: scroll,
                      itemCount: entries.length,
                      itemBuilder: (context, i) {
                        final e = entries[i];
                        return ListTile(
                          contentPadding: EdgeInsets.only(left: 16.0 * e.level, right: 16),
                          title: BookText(e.label, semanticsLabel: t('{heading}, level {level}', {'heading': e.label, 'level': e.level})),
                          onTap: () => Navigator.pop(context, e),
                        );
                      },
                    ),
            ),
          ],
        ),
      ),
    );
    if (chosen == null) return;
    _rememberSpot();
    await _goTo(clipIndex: chosen.clipIndex, target: chosen.target, label: chosen.label);
  }

  Future<void> _openSettings() async {
    final settings = await AppSettings.load();
    if (!mounted) return;
    await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => SettingsScreen(settings: settings)));
    await _applySettings(settings);
  }

  Future<void> _openUserGuide() async {
    await _pauseAll();
    if (!mounted) return;
    await openUserGuide(context);
    // The speed, colours or other settings may have been changed there.
    if (mounted) await _applySettings(await AppSettings.load());
  }

  Future<void> _applySettings(AppSettings settings) async {
    if (!mounted) return;
    if (settings.rate != _rate) {
      _rate = settings.rate;
      await _recorded?.setRate(_rate);
      await _speech.setRate(_rate);
    }
    _speech.voice = settings.voice;
    _skipSeconds = settings.skipSeconds;
    _gestures = settings.gestures;
    _swipeMovesBy = settings.swipeMovesBy;
    _applyGestures();
    _recorded?.skipped = settings.skippedKinds;
    await _bridge.call('display', [settings.display]);
    final readAloud = settings.readAloud;
    if (readAloud.entries.any((e) => _readAloud[e.key] != e.value)) {
      _readAloud = readAloud;
      await _bridge.call('readAloud', [readAloud]);
      // The text again, with the new choices of what is read.
      final doc = _doc;
      if (doc != null) {
        final keep = doc.index;
        await _loadDoc(await _bridge.call<Map<String, dynamic>>('textAt', [TextRef(doc.path).toJson(), null]), highlight: false);
        if (_doc != null && keep < _doc!.blocks.length) {
          _doc!.index = keep;
          _speech.index = keep;
        }
      }
    }
    setState(() {
      _headingLevel = settings.headingDepth;
      _contentsDepth = settings.contentsDepth;
    });
    await _setTextOnly(settings.screenReaderMode);
  }

  // ---- Go back, and bookmarks ---------------------------------------------------------

  final _backStack = <Spot>[];
  final _forwardStack = <Spot>[];
  static const _historyMax = 100;
  late final BookmarkStore _bookmarks = BookmarkStore(widget.book.id);

  /// The reader's place now.
  Spot get _spot => _usesClips || _doc == null
      ? Spot(clipIndex: _clipIndex)
      : Spot(clipIndex: _clipIndex, docPath: _doc!.path, block: _doc!.index);

  /// Remembers the place before a jump (a link, the contents, a page number, a bookmark), for Go back.
  void _rememberSpot([Spot? spot]) {
    final here = spot ?? _spot;
    if (_backStack.isEmpty || !_backStack.last.sameAs(here)) _backStack.add(here);
    if (_backStack.length > _historyMax) _backStack.removeAt(0);
    _forwardStack.clear();
    if (mounted) setState(() {});
  }

  /// A link in the book was followed, from block [from] (when the page knows it).
  Future<void> _followLink(TextRef target, (String, int)? from) async {
    if (_usesClips) return;
    _rememberSpot(from == null ? null : Spot(clipIndex: _clipIndex, docPath: from.$1, block: from.$2));
    AppLog.info('reader', 'Link to ${target.path}#${target.fragment ?? ''}');
    await _goToText(target);
    if (!_speech.playing) _sayBlock();
  }

  /// Go back (-1) to the place before the last jump, or forward (1) again.
  Future<void> _stepHistory(int direction) async {
    final from = direction < 0 ? _backStack : _forwardStack;
    final to = direction < 0 ? _forwardStack : _backStack;
    if (from.isEmpty) return _announce(direction < 0 ? t('Nothing to go back to') : t('Nothing to go forward to'));
    final spot = from.removeLast();
    to.add(_spot);
    setState(() {});
    AppLog.info('reader', '${direction < 0 ? 'Go back' : 'Go forward'} to ${jsonEncode(spot.toJson())}');
    await _goToSpot(spot);
  }

  /// Moves to a place, and the screen reader with it; [said] comes first ("Bookmark: …").
  Future<void> _goToSpot(Spot spot, {String? said}) async {
    if (_usesClips || spot.docPath == null) {
      _recorded?.seek(spot.clipIndex);
      if (!_isPlaying) {
        await _updateLocation();
        _announce([said ?? '', _heading, _page].where((s) => s.isNotEmpty).join('. '));
        // Text and audio: TalkBack goes to the text there too (issue 10).
        if (_screenReaderOn && _mode != ReadingMode.audio) await _moveScreenReaderToPlace();
      }
      return;
    }
    await _loadDoc(await _bridge.call<Map<String, dynamic>>('textAt', [TextRef(spot.docPath!).toJson(), null]),
        highlight: false);
    final doc = _doc;
    if (doc == null || doc.blocks.isEmpty) return;
    final block = (spot.block ?? 0).clamp(0, doc.blocks.length - 1);
    _speech.jump(block);
    if (_speech.playing) return;
    _onBlock(block);
    if (_screenReaderOn && _mode != ReadingMode.audio) {
      if (said != null) _announce(said);
      await _moveScreenReaderToPlace();
    } else {
      _announce([said ?? '', doc.blocks[block].text].where((s) => s.isNotEmpty).join('. '));
    }
  }

  /// The block's words, cut to a few, as a suggested bookmark name.
  String _shortText(String text) {
    final words = text.replaceAll(RegExp(r'\s+'), ' ').trim();
    if (words.length <= 60) return words;
    final cut = words.lastIndexOf(' ', 60);
    return '${words.substring(0, cut > 30 ? cut : 60)}…';
  }

  Future<void> _addBookmark() async {
    final spot = _spot;
    await _updateLocation();
    final doc = _doc;
    final text = !_usesClips && doc != null && doc.index < doc.blocks.length ? doc.blocks[doc.index].text : '';
    final where = [_heading, _page, if (_usesClips) _timeAt].where((s) => s.isNotEmpty).join(', ');
    final suggested = _shortText(text).isNotEmpty ? _shortText(text) : (_heading.isNotEmpty ? _heading : where);
    if (!mounted) return;
    final name = await askBookmarkName(context, title: t('Add bookmark'), action: t('Add'), initial: suggested, where: where);
    if (name == null) return;
    final clean = name.replaceAll(RegExp(r'\s+'), ' ').trim();
    final list = await _bookmarks.load();
    for (final b in list) {
      if (b.spot.sameAs(spot)) {
        b.name = clean.isNotEmpty ? clean : b.name;
        await _bookmarks.save(list);
        _announce(t('There was already a bookmark here; it is now called {name}.', {'name': b.name}));
        return _backToBookmarkedText();
      }
    }
    final docOrder = spot.docPath == null ? -1 : (_book?.readingOrder.indexOf(spot.docPath!) ?? -1);
    final bookmark = Bookmark(
      id: '${DateTime.now().microsecondsSinceEpoch.toRadixString(36)}${math.Random().nextInt(1 << 20).toRadixString(36)}',
      name: clean.isNotEmpty ? clean : (suggested.isNotEmpty ? suggested : t('Bookmark')),
      where: where,
      spot: spot,
      order: docOrder < 0 ? [-1, spot.clipIndex] : [docOrder, spot.block ?? 0, spot.clipIndex],
      created: DateTime.now().millisecondsSinceEpoch,
    );
    await _bookmarks.save([...list, bookmark]);
    AppLog.info('reader', 'Bookmark added at ${jsonEncode(spot.toJson())}');
    _announce(t('Bookmark added: {name}', {'name': bookmark.name}));
    await _backToBookmarkedText();
  }

  /// After adding a bookmark, TalkBack goes back to the text that was bookmarked, not the menu
  /// button it was left on (issue 10). Not while reading aloud, which keeps its own place.
  Future<void> _backToBookmarkedText() async {
    if (_screenReaderOn && _mode != ReadingMode.audio && !_isPlaying) await _moveScreenReaderToPlace();
  }

  // ---- highlights and notes ----------------------------------------------------------

  late final HighlightStore _highlights = HighlightStore(widget.book.id);

  /// Sends the book's highlights to the page to be coloured (or not, when hidden).
  Future<void> _sendHighlights() async {
    final list = await _highlights.load();
    final shown = await HighlightStore.shown();
    await _bridge.call('setHighlights', [
      [for (final h in list) h.toJson()],
      shown
    ]);
  }

  /// Highlights the selected words, or with nothing selected the paragraph (or phrase) being read,
  /// asking for a colour and a note.
  Future<void> _addHighlight() async {
    final target = await _bridge.call<Map<String, dynamic>>('highlightTarget', [_usesClips]);
    await _updateLocation();
    final where = [_heading, _page, if (_usesClips) _timeAt].where((s) => s.isNotEmpty).join(', ');
    final anchor = (target?['anchor'] as Map?)?.cast<String, dynamic>();
    final times = anchor == null && _usesClips && _timeAt.isNotEmpty ? _timeAt : null;
    if (anchor == null && !_usesClips) return _announce(t('There is no text here to highlight.'));
    final list = await _highlights.load();
    if (anchor != null) {
      for (final h in list) {
        if (jsonEncode(h.anchor) == jsonEncode(anchor)) {
          if (!mounted) return;
          final result = await askHighlight(context,
              title: t('Change highlight'), action: t('Save'), words: t('This is already highlighted. {words}', {'words': h.snippet(160)}), colour: h.colour, note: h.note);
          if (result == null) return;
          h
            ..colour = result.colour
            ..note = result.note;
          await _highlights.save(list);
          await _sendHighlights();
          return _announce(t('Saved: {colour}', {'colour': colourName(h.colour)}));
        }
      }
    }
    final draft = Highlight(
      id: '${DateTime.now().microsecondsSinceEpoch.toRadixString(36)}${math.Random().nextInt(1 << 20).toRadixString(36)}',
      colour: await HighlightStore.lastColour(),
      note: '',
      where: where,
      order: const [],
      created: DateTime.now().millisecondsSinceEpoch,
      clipIndex: (target?['clip'] as int?) ?? _clipIndex,
      anchor: anchor,
      times: times,
    );
    if (!mounted) return;
    final whole = (target?['wholePlace'] as bool?) ?? true;
    final result = await askHighlight(context,
        title: t('Add highlight'),
        action: t('Add'),
        words: whole
            ? t('Nothing was selected, so this is highlighted: {words}', {'words': draft.snippet(160)})
            : t('Words: {words}', {'words': draft.snippet(160)}),
        colour: draft.colour);
    if (result == null) return;
    final docPath = draft.docPath;
    final docOrder = docPath == null ? -1 : (_book?.readingOrder.indexWhere((r) => r.toLowerCase() == docPath.toLowerCase()) ?? -1);
    final highlight = Highlight(
      id: draft.id,
      colour: result.colour,
      note: result.note,
      where: where,
      order: docOrder < 0 ? [-1, draft.clipIndex] : [docOrder, draft.block ?? 0, (anchor?['offset'] as num?)?.toInt() ?? 0],
      created: draft.created,
      clipIndex: draft.clipIndex,
      anchor: anchor,
      times: times,
    );
    await HighlightStore.setLastColour(result.colour);
    await _highlights.save([...list, highlight]);
    await _sendHighlights();
    AppLog.info('reader', 'Highlight added at ${jsonEncode(anchor ?? {'clipIndex': draft.clipIndex})}');
    _announce(result.note.isEmpty
        ? t('{colour} highlight added.', {'colour': colourName(result.colour)})
        : t('{colour} highlight added, with a note.', {'colour': colourName(result.colour)}));
  }

  Future<void> _showHighlights() async {
    final chosen = await Navigator.of(context).push<Highlight>(MaterialPageRoute(
        builder: (_) => HighlightsScreen(
              store: _highlights,
              bookTitle: _book?.title ?? widget.book.title,
              export: (list, format) async =>
                  (await _bridge.call<String>('exportHighlights', [
                    [for (final h in list) h.toJson()],
                    format
                  ])) ??
                  '',
              onChanged: _sendHighlights,
            )));
    if (chosen == null || !mounted) return;
    _rememberSpot();
    AppLog.info('reader', 'Highlight: ${jsonEncode(chosen.anchor ?? {'clipIndex': chosen.clipIndex})}');
    final said = sentences([
      t('{colour} highlight', {'colour': colourName(chosen.colour)}),
      if (chosen.note.isNotEmpty) t('Note: {note}', {'note': chosen.note}),
    ]);
    await _goToSpot(Spot(clipIndex: chosen.clipIndex, docPath: _usesClips ? null : chosen.docPath, block: chosen.block), said: said);
  }

  Future<void> _showBookmarks() async {
    final chosen = await Navigator.of(context)
        .push<Bookmark>(MaterialPageRoute(builder: (_) => BookmarksScreen(store: _bookmarks)));
    if (chosen == null || !mounted) return;
    _rememberSpot();
    AppLog.info('reader', 'Bookmark: ${jsonEncode(chosen.spot.toJson())}');
    await _goToSpot(chosen.spot, said: t('Bookmark {name}', {'name': chosen.name}));
  }

  // ---- Where am I, and Book information ----------------------------------------------

  /// eBraille: print text (translated back from braille) or the braille itself; opens the book again.
  Future<void> _toggleBraillePrint() async {
    final settings = await AppSettings.load();
    settings.brailleAsPrint = !(_book?.brailleAsPrint ?? true);
    if (!mounted) return;
    await Navigator.of(context).pushReplacement(MaterialPageRoute<void>(
        builder: (_) => ReaderScreen(store: widget.store, server: widget.server, book: widget.book)));
  }

  void _showBookInfo() {
    final book = _book;
    if (book == null) return;
    Navigator.of(context).push(MaterialPageRoute<void>(
        builder: (_) => InfoScreen(title: t('Book information'), top: InfoBookTop(store: widget.store, book: widget.book), sections: bookInfoSections(book))));
  }

  /// Your place in the book, how reading is set up, and how long this book has been read.
  /// As on Windows (renderer.ts, whereAmISections).
  // ---- Skip by seconds, go to a time, step out, read selection, sleep timer ----------------

  void _skipBySeconds(int direction) {
    final recorded = _recorded;
    if (!_usesClips || recorded == null || recorded.duration <= 0) {
      return _announce(t('Skip back and forward move through recorded audio. Use next and previous phrase to move through the text.'));
    }
    final now = recorded.time;
    if (direction > 0 && now + _skipSeconds >= recorded.duration) return _announce(t('End of book'));
    final to = math.max(0.0, now + direction * _skipSeconds);
    recorded.seekTime(to);
    if (!_isPlaying) {
      _announce(direction > 0
          ? t('Forward {seconds} seconds, at {time}', {'seconds': _skipSeconds, 'time': spokenTime(to)})
          : t('Back {seconds} seconds, at {time}', {'seconds': _skipSeconds, 'time': spokenTime(to)}));
    }
  }

  Future<void> _goToTimePrompt() async {
    final recorded = _recorded;
    final byTime = _usesClips && recorded != null && recorded.duration > 0;
    final controller = TextEditingController();
    final input = await showDialog<String>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(t('Go to time or percentage')),
        content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(byTime
              ? t('Now at {time}. Type a percentage, such as 50 for halfway, or a time, such as 1:30:00.', {'time': spokenTime(recorded.time)})
              : t('Type a percentage of the book, such as 50 for halfway.')),
          TextField(
            controller: controller,
            autofocus: true,
            decoration: InputDecoration(label: FieldLabel(t('Time or percentage'), controller: controller)),
            onSubmitted: (v) => Navigator.pop(context, v),
          ),
        ]),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: Text(t('Cancel'))),
          TextButton(onPressed: () => Navigator.pop(context, controller.text), child: Text(t('Go'))),
        ],
      ),
    );
    if (input == null || input.trim().isEmpty) return;
    final place = parseGoTo(input);
    if (place == null) {
      return _announce(t('{input} is not a percentage or a time. Type 50 for halfway, or 1:30:00 for one and a half hours in.', {'input': input}));
    }
    _rememberSpot();
    if (byTime) {
      final seconds = place.seconds ?? place.percent! / 100 * recorded.duration;
      if (seconds >= recorded.duration) return _announce(t('The book is {duration} long.', {'duration': spokenDuration(recorded.duration)}));
      recorded.seekTime(seconds);
      await _updateLocation();
      if (!_isPlaying) _announce([t('At {time}', {'time': spokenTime(seconds)}), _heading].where((s) => s.isNotEmpty).join(', '));
      return;
    }
    if (place.percent == null) return _announce(t('This book or mode has no recorded audio. Type a percentage, such as 50.'));
    await _goToFraction(place.percent! / 100, typed: true);
  }

  /// Goes to a part of the text, 0 to 1. [typed]: a percentage the reader typed, said back as typed (12.5).
  Future<void> _goToFraction(double fraction, {bool typed = false}) async {
    final wasPlaying = _speech.playing;
    final json = await _bridge.call<Map<String, dynamic>>('textAtFraction', [fraction]);
    if (json == null) return;
    await _loadDoc(json);
    if (wasPlaying) {
      _speech.play();
    } else {
      _onBlock(_doc!.index);
      _announce(t('{percent} percent', {'percent': (fraction * 100).toStringAsFixed(!typed || (fraction * 100 - (fraction * 100).round()).abs() < 0.05 ? 0 : 1)}));
    }
  }

  /// Step out: goes to what follows the table, list or note being read (DAISY's "escape").
  Future<void> _stepOut() async {
    final r = await _bridge.call<Map<String, dynamic>>('stepOut', [_usesClips, _doc?.index ?? 0]);
    if (r == null) return _announce(t('Not in a table, list or note.'));
    final name = r['name'] as String;
    final index = r['index'] as int;
    if (index < 0) return _announce(t('The {name} goes on to the end of this section.', {'name': name}));
    if (_usesClips) {
      final clip = r['clip'] as int?;
      if (clip == null) return _announce(t('The {name} goes on to the end of this section.', {'name': name}));
      _recorded?.seek(clip);
    } else {
      _speech.jump(index);
    }
    if (!_isPlaying) _announce(t('Out of {name}', {'name': name}));
  }

  Future<void> _readSelection() async {
    final selected = await _bridge.call<Map<String, dynamic>>('selectedText', []);
    final text = (selected?['text'] as String?) ?? '';
    if (text.isEmpty) return _announce(t('No text selected. Select text on the page first.'));
    await _recorded?.pause();
    await _speech.speakText(text, (selected?['lang'] as String?) ?? '');
  }

  Timer? _sleepTimer;
  DateTime _sleepEnds = DateTime.now();

  /// "12 minutes left" on the sleep timer, or null when it is off.
  String? get _sleepTimerLeft {
    if (_sleepTimer == null) return null;
    final minutes = math.max(1, (_sleepEnds.difference(DateTime.now()).inSeconds / 60).round());
    return tp('{count} minute left', '{count} minutes left', minutes);
  }

  static const _sleepMinutes = [5, 10, 15, 20, 30, 45, 60, 90, 120];

  Future<void> _sleepTimerPrompt() async {
    final left = _sleepTimerLeft;
    final minutes = await showDialog<int>(
      context: context,
      builder: (context) => SimpleDialog(
        title: Text(left == null ? t('Sleep timer: stop reading after') : t('Sleep timer: {left}', {'left': left})),
        children: [
          SimpleDialogOption(onPressed: () => Navigator.pop(context, 0), child: Text(left == null ? t('Off (current)') : t('Off'))),
          for (final m in _sleepMinutes)
            SimpleDialogOption(onPressed: () => Navigator.pop(context, m), child: Text(m < 60 ? tp('{count} minute', '{count} minutes', m) : spokenTime(m * 60.0))),
        ],
      ),
    );
    if (minutes == null) return;
    _sleepTimer?.cancel();
    _sleepTimer = null;
    if (minutes == 0) {
      setState(() {});
      return _announce(t('Sleep timer off'));
    }
    _sleepEnds = DateTime.now().add(Duration(minutes: minutes));
    _sleepTimer = Timer(Duration(minutes: minutes), () async {
      _sleepTimer = null;
      if (_isPlaying) {
        await _pauseAll();
        _announce(t('Sleep timer: reading stopped'));
      }
      if (mounted) setState(() {});
    });
    setState(() {});
    _announce(t('Sleep timer: reading stops in {time}', {'time': spokenTime(minutes * 60.0)}));
  }

  Future<void> _showWhereAmI() async {
    final book = _book;
    if (book == null) return;
    await _updateLocation();
    final bookmarks = (await _bookmarks.load()).length;
    final highlights = await _highlights.load();
    final hereId = await _bridge.call<String>('highlightHere', []);
    final here = highlights.where((h) => h.id == hereId).firstOrNull;
    if (!mounted) return;
    final order = book.readingOrder.map((r) => r.toLowerCase()).toList();
    final path = _usesClips
        ? (_clipIndex < book.narration.length ? book.narration[_clipIndex].text?.path : null)
        : _doc?.path;
    final section = path == null ? -1 : order.indexOf(path.toLowerCase());
    final percent = _percentThrough();
    final elapsed = _usesClips && book.duration > 0 && _clipIndex < book.clipStarts.length ? book.clipStarts[_clipIndex] : null;
    final left = elapsed == null ? null : book.duration - elapsed;
    final months = [
      t('January'), t('February'), t('March'), t('April'), t('May'), t('June'), //
      t('July'), t('August'), t('September'), t('October'), t('November'), t('December'),
    ];
    String day(DateTime d) => t('{day} {month} {year}', {'day': d.day, 'month': months[d.month - 1], 'year': d.year});
    final speed = _rate == _rate.roundToDouble() ? _rate.toInt().toString() : _rate.toString();
    final page = _page.replaceFirst(RegExp(r'^Page '), '');
    final sections = [
      InfoSection(t('Your place'), [
        (t('Book'), book.title),
        (t('Heading'), _heading),
        (t('Section'), section >= 0 ? t('{number} of {total}', {'number': section + 1, 'total': order.length}) : null),
        (
          t('Page'),
          page.isEmpty
              ? null
              : book.pageLabels.isEmpty
                  ? page
                  : t('{page} of {last}', {'page': page, 'last': book.pageLabels.last})
        ),
        (t('Through the book'), percent == null ? null : t('{percent} percent', {'percent': percent.round()})),
        (t('Time'), _time),
        (
          t('Time left'),
          left == null
              ? null
              : _rate != 1
                  ? t('{duration}, {atSpeed} at speed {speed}',
                      {'duration': spokenDuration(left), 'atSpeed': spokenDuration(left / _rate), 'speed': speed})
                  : spokenDuration(left)
        ),
      ]),
      InfoSection(t('Reading'), [
        (t('Mode'), _textOnly && _mode != ReadingMode.audio ? t('{mode}, screen reader mode', {'mode': _kind}) : _kind),
        (t('Speed'), speed),
        (t('Now'), _isPlaying ? t('Playing') : t('Paused')),
        (t('Sleep timer'), _sleepTimerLeft),
        (
          t('Highlight here'),
          here == null
              ? null
              : here.note.isEmpty
                  ? colourName(here.colour)
                  : t('{colour}, note: {note}', {'colour': colourName(here.colour), 'note': here.note})
        ),
        (t('Bookmarks in this book'), '$bookmarks'),
        (t('Highlights in this book'), '${highlights.length}'),
      ]),
      InfoSection(t('Reading time'), [
        (t('This time'), spokenDuration(_stats.session)),
        (t('In all'), spokenDuration(_stats.seconds)),
        (t('Times opened'), '${_stats.opens}'),
        (t('First opened'), day(_stats.first)),
      ]),
    ];
    await Navigator.of(context)
        .push(MaterialPageRoute<void>(builder: (_) => InfoScreen(title: t('Where am I?'), top: InfoBookTop(store: widget.store, book: widget.book, progress: true), sections: sections)));
  }

  // ---- location -----------------------------------------------------------------------

  Future<void> _updateLocation() async {
    final book = _book;
    if (book == null) return;
    String heading = '', page = '', time = '', timeAt = '';
    if (_usesClips) {
      final loc = await _bridge.call<Map<String, dynamic>>('location', [_clipIndex]);
      heading = (loc?['heading'] as String?) ?? '';
      page = (loc?['page'] as String?) ?? '';
      if (book.duration > 0 && _clipIndex < book.clipStarts.length) {
        timeAt = _formatTime(book.clipStarts[_clipIndex]);
        time = t('{time} of {duration}', {'time': timeAt, 'duration': _formatTime(book.duration)});
      }
    } else if (_doc != null) {
      // A page may have no text at all (e.g. a cover picture), so stay within the blocks there are.
      final blocks = _doc!.blocks;
      for (var i = math.min(_doc!.index, blocks.length - 1); i >= 0; i--) {
        if (blocks[i].heading != null) {
          heading = blocks[i].text;
          break;
        }
      }
    }
    if (!mounted) return;
    setState(() {
      // Headings can hold line breaks, which TalkBack would read out.
      _heading = heading.replaceAll(RegExp(r'\s+'), ' ').trim();
      _page = page;
      _time = time;
      _timeAt = timeAt;
    });
    _showPlayback();
  }

  // ---- Lock screen, notification, headphones (playback_service.dart) ------------------

  bool get _recordedWithTime => _usesClips && (_recorded?.duration ?? 0) > 0;

  /// Tells the lock screen and the notification what is being read.
  void _showPlayback() {
    final book = _book;
    if (book == null) return;
    final recorded = _recordedWithTime;
    playback?.show(NowReading(
      bookId: widget.book.id,
      bookTitle: book.title.isEmpty ? widget.book.title : book.title,
      authors: widget.book.authors.join(', '),
      heading: _heading,
      playing: _isPlaying,
      recorded: recorded,
      skipSeconds: _skipSeconds,
      position: recorded ? Duration(milliseconds: (_recorded!.time * 1000).round()) : null,
      duration: recorded ? Duration(milliseconds: (_recorded!.duration * 1000).round()) : null,
      speed: _rate,
    ));
  }

  @override
  Future<void> play() async {
    if (!_isPlaying) await _play();
  }

  @override
  Future<void> pause() => _pauseAll();

  @override
  Future<void> step(int direction) async {
    if (_recordedWithTime) {
      _skipBySeconds(direction);
    } else {
      await _stepPhrase(direction);
    }
    _showPlayback();
  }

  @override
  Future<void> seekTo(Duration position) async {
    _recorded?.seekTime(position.inMilliseconds / 1000);
    _showPlayback();
  }

  // ---- UI -----------------------------------------------------------------------------

  /// More reading options: the less used commands, in groups with headings (TalkBack can move
  /// by heading), on a sheet from the bottom of the screen.
  Future<void> _showMoreOptions() async {
    final book = _book;
    if (book == null) return;
    final groups = <(String, List<(String, String)>)>[
      (t('Bookmarks and notes'), [
        ('add-bookmark', t('Add bookmark')),
        ('bookmarks', t('Bookmarks')),
        ('add-highlight', t('Add highlight or note')),
        ('highlights', t('Highlights and notes')),
      ]),
      (t('Go to'), [
        ('page', t('Go to page')),
        ('next-page', t('Next page')),
        ('prev-page', t('Previous page')),
        ('next-section', t('Next section')),
        ('prev-section', t('Previous section')),
        ('goto-time', t('Go to time or percentage')),
        ('step-out', t('Step out of table, list or note')),
        if (_backStack.isNotEmpty) ('back', t('Go back')),
        if (_forwardStack.isNotEmpty) ('forward', t('Go forward')),
      ]),
      (t('Reading aloud'), [
        if (_usesClips && book.duration > 0) ...[
          ('skip-back', t('Skip back {seconds} seconds', {'seconds': _skipSeconds})),
          ('skip-forward', t('Skip forward {seconds} seconds', {'seconds': _skipSeconds})),
        ],
        ('phone-voice', t("Phone's voice instead of narration")),
        if (_mode != ReadingMode.audio) ('read-selection', t('Read selected text')),
        ('sleep', _sleepTimer == null ? t('Sleep timer') : t('Sleep timer: {left}', {'left': _sleepTimerLeft})),
      ]),
      (t('This book'), [
        ('screen-reader', t('Screen reader mode')),
        ('where', t('Where am I?')),
        ('info', t('Book information')),
        if (book.format == 'ebraille') ('braille', book.brailleAsPrint ? t('Show braille') : t('Show print text')),
        ('close', t('Close book')),
      ]),
      (t('App'), [
        ('settings', t('Settings')),
        ('guide', t('User guide')),
        ('help', t('Help: reading commands')),
      ]),
    ];
    // Checkboxes: on or off, and whether this book has the choice.
    final checks = {
      'phone-voice': (on: book.narratedMode != null && _mode == ReadingMode.text, enabled: book.narratedMode != null),
      'screen-reader': (on: _inScreenReaderMode, enabled: book.hasText),
    };
    final choice = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (context) => DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.7,
        maxChildSize: 0.95,
        builder: (context, scroll) => ScrollingPage(
          controller: scroll,
          children: [
            for (final (title, items) in groups) ...[
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
                child: Semantics(header: true, child: Text(title, style: Theme.of(context).textTheme.titleSmall)),
              ),
              for (final (value, label) in items)
                if (checks[value] case final check?)
                  CheckboxListTile(
                      title: Text(label), value: check.on, enabled: check.enabled, onChanged: (_) => Navigator.pop(context, value))
                else
                  ListTile(title: Text(label), onTap: () => Navigator.pop(context, value)),
            ],
          ],
        ),
      ),
    );
    if (choice == null || !mounted) return;
    switch (_logged(choice)) {
      case 'where':
        _showWhereAmI();
      case 'braille':
        _toggleBraillePrint();
      case 'info':
        _showBookInfo();
      case 'page':
        _goToPage();
      case 'back':
        _stepHistory(-1);
      case 'forward':
        _stepHistory(1);
      case 'add-bookmark':
        _addBookmark();
      case 'bookmarks':
        _showBookmarks();
      case 'add-highlight':
        _addHighlight();
      case 'highlights':
        _showHighlights();
      case 'next-page':
        _stepPage(1);
      case 'prev-page':
        _stepPage(-1);
      case 'next-section':
        _stepSection(1);
      case 'prev-section':
        _stepSection(-1);
      case 'skip-back':
        _skipBySeconds(-1);
      case 'skip-forward':
        _skipBySeconds(1);
      case 'goto-time':
        _goToTimePrompt();
      case 'step-out':
        _stepOut();
      case 'phone-voice':
        _setPhoneVoice(_mode != ReadingMode.text);
      case 'screen-reader':
        _toggleScreenReaderMode();
      case 'read-selection':
        _readSelection();
      case 'sleep':
        _sleepTimerPrompt();
      case 'settings':
        _openSettings();
      case 'close':
        Navigator.of(context).maybePop();
      case 'guide':
        _openUserGuide();
      case 'help':
        Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const HelpScreen()));
    }
  }

  /// A table is open over the text (screen reader mode): Back closes it, not the book.
  bool _tableOpen = false;

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: !_tableOpen,
      onPopInvokedWithResult: (popped, _) {
        // Back in My books: the app starts there next time. (The user guide opens over other screens.)
        if (popped && widget.book.id != userGuideId) unawaited(AppSettings.load().then((s) => s.inBook = false));
        if (!popped && _tableOpen) unawaited(_bridge.call('closeTable'));
      },
      child: _buildScreen(context),
    );
  }

  Widget _buildScreen(BuildContext context) {
    final book = _book;
    // Swipes on or off as the book opens and as TalkBack is turned on or off.
    MediaQuery.of(context).accessibleNavigation;
    // The page follows the app's theme, which may not be the phone's.
    final dark = Theme.of(context).brightness == Brightness.dark;
    if (book != null && dark != _pageDark) unawaited(_bridge.call('theme', [_pageDark = dark]));
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _applyGestures();
    });
    return Scaffold(
      appBar: AppBar(
        // Sideways, the height goes to the book.
        toolbarHeight: isShortScreen(context) ? 48 : null,
        title: BookText(book?.title ?? widget.book.title, overflow: TextOverflow.ellipsis),
        actions: [
          if (_backStack.isNotEmpty)
            IconButton(
                tooltip: t('Go back to where you were'), icon: const Icon(Icons.undo), onPressed: () => _stepHistory(-1)),
          IconButton(tooltip: t('Contents'), icon: const Icon(Icons.toc), onPressed: book == null ? null : _showContents),
          IconButton(
            tooltip: t('Add bookmark'),
            icon: const Icon(Icons.bookmark_add_outlined),
            onPressed: book == null ? null : _addBookmark,
          ),
          IconButton(
            tooltip: t('More reading options'),
            icon: const Icon(Icons.more_vert),
            onPressed: book == null ? null : _showMoreOptions,
          ),
        ],
      ),
      body: Listener(onPointerDown: (_) => _stats.active(), child: _error != null
          ? ErrorPanel(message: _error!)
          : Column(
              children: [
                if (book != null) _locationBar(),
                AnnouncementRegion(announcer: _announcer),
                Expanded(
                  child: Stack(
                    children: [
                      // Kept alive for a book with audio only, but hidden from the screen and the screen reader.
                      Visibility(
                        visible: _mode != ReadingMode.audio,
                        maintainState: true,
                        child: WebViewWidget(controller: _bridge.controller),
                      ),
                      if (book == null) _opening(),
                      if (book != null && _mode == ReadingMode.audio)
                        _nowPlaying(book),
                    ],
                  ),
                ),
                if (book != null) _controls(book),
              ],
            )),
    );
  }

  /// A book with text and narration: read by the phone's voice instead, or by its narration again.
  Future<void> _setPhoneVoice(bool on) async {
    final narrated = _book?.narratedMode;
    if (narrated == null) return;
    await _setMode(on ? ReadingMode.text : narrated);
    if (mounted) _announce(on ? t("Reading with the phone's voice.") : t("Reading with the book's narration."));
  }

  /// Screen reader mode, from the More reading options menu.
  Future<void> _toggleScreenReaderMode() async {
    final on = !_inScreenReaderMode;
    // The text is hidden while narration that isn't linked to it plays, so read the text.
    if (on && _mode == ReadingMode.audio) await _setMode(ReadingMode.text);
    await _setTextOnly(on);
  }

  bool get _inScreenReaderMode => _textOnly && _mode != ReadingMode.audio;

  /// What the book has, and whose voice reads it.
  String get _kind => _mode == ReadingMode.text && _book?.narratedMode != null ? t("Text and audio, read by the phone's voice") : _mode.label;

  Future<void> _pickSpeed() async {
    final rate = await chooseSpeed(context, _rate);
    if (rate == null || rate == _rate || !mounted) return;
    setState(() => _rate = rate);
    await _recorded?.setRate(rate);
    await _speech.setRate(rate);
    (await AppSettings.load()).rate = rate;
    _showPlayback();
  }

  /// While the book opens: its cover, so it is plain that the right one was chosen. TalkBack has the
  /// title at the top, and "Opening book".
  Widget _opening() => Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: Column(children: [
            BookCover(store: widget.store, book: widget.book, width: isShortScreen(context) ? 78 : 170, height: isShortScreen(context) ? 110 : 240),
            const SizedBox(height: 24),
            CircularProgressIndicator(semanticsLabel: t('Opening book')),
            const SizedBox(height: 12),
            ExcludeSemantics(child: Text(t('Opening book'), textAlign: TextAlign.center)),
          ]),
        ),
      );

  /// A book with audio only: its cover and title, large, as on a player.
  Widget _nowPlaying(OpenedBook book) => Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: Column(children: [
            BookCover(store: widget.store, book: widget.book, width: isShortScreen(context) ? 78 : 170, height: isShortScreen(context) ? 110 : 240),
            const SizedBox(height: 16),
            BookText(book.title.isEmpty ? widget.book.title : book.title, style: Theme.of(context).textTheme.titleLarge),
            if (book.authors.isNotEmpty) ...[
              const SizedBox(height: 4),
              BookText(book.authors.join(', ')),
            ],
            const SizedBox(height: 12),
            Text(t('The narration plays without text.'), textAlign: TextAlign.center, style: Theme.of(context).textTheme.bodySmall),
          ]),
        ),
      );

  Widget _locationBar() {
    final text = [_heading, _page].where((s) => s.isNotEmpty).join(' · ');
    // Nothing to show: no empty item for TalkBack to stop on (it said nothing there).
    if (text.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: EdgeInsets.symmetric(horizontal: 16, vertical: isShortScreen(context) ? 0 : 4),
      child: Text(text, maxLines: isShortScreen(context) ? 1 : 2, overflow: TextOverflow.ellipsis, style: Theme.of(context).textTheme.bodySmall),
    );
  }

  /// The place in words, for the slider: "38 percent, Page 38 of 101".
  String get _placeWords {
    final percent = t('{percent} percent', {'percent': (_percentThrough() ?? 0).round()});
    if (_page.isEmpty) return percent;
    final last = _book?.pageLabels.lastOrNull;
    return '$percent, ${last == null ? _page : t('{page} of {last}', {'page': _page, 'last': last})}';
  }

  Future<void> _stepPlace(int direction) async {
    if (_usesClips && (_book?.hasPages ?? false)) return _stepPage(direction);
    await _seekFraction(((_percentThrough() ?? 0) / 100 + direction * 0.05).clamp(0.0, 1.0));
  }

  /// The slider was moved to a part of the book, 0 to 1.
  Future<void> _seekFraction(double fraction) async {
    _rememberSpot();
    // Just short of the end, so there is something to read.
    final to = math.min(fraction, 0.9999);
    if (_recordedWithTime) {
      _recorded!.seekTime(to * _recorded!.duration);
      await _updateLocation();
      if (!_isPlaying) _announce([_placeWords, _heading].where((s) => s.isNotEmpty).join(', '));
    } else {
      await _goToFraction(to);
    }
  }

  Widget _controls(OpenedBook book) => PlayerBar(
            place: (_percentThrough() ?? 0) / 100,
            placeWords: _placeWords,
            start: _recordedWithTime ? _timeAt : '${(_percentThrough() ?? 0).round()}%',
            end: _recordedWithTime ? _formatTime(book.duration) : '',
            onSeek: _seekFraction,
            onStep: _stepPlace,
            phoneVoice: book.narratedMode != null && _mode == ReadingMode.text,
            onPhoneVoice: book.narratedMode == null ? null : _setPhoneVoice,
            speed: _rate,
            onSpeed: _pickSpeed,
            buttons: [
              IconButton(
                  tooltip: t('Previous heading'), icon: const Icon(Icons.keyboard_double_arrow_up), onPressed: () => _stepHeading(-1)),
              IconButton(tooltip: t('Previous phrase'), icon: const Icon(Icons.skip_previous), onPressed: () => _stepPhrase(-1)),
              // One node, so TalkBack offers the actions on the button itself.
              MergeSemantics(
                child: Semantics(
                  customSemanticsActions: _readingActions,
                  child: IconButton.filled(
                    tooltip: _playing ? t('Pause') : t('Play'),
                    iconSize: 40,
                    // Amber, as on Windows: the main thing to press.
                    style: IconButton.styleFrom(
                        backgroundColor: Theme.of(context).colorScheme.secondary, foregroundColor: Theme.of(context).colorScheme.onSecondary),
                    icon: Icon(_playing ? Icons.pause : Icons.play_arrow),
                    onPressed: _togglePlay,
                  ),
                ),
              ),
              IconButton(tooltip: t('Next phrase'), icon: const Icon(Icons.skip_next), onPressed: () => _stepPhrase(1)),
              IconButton(
                  tooltip: t('Next heading'), icon: const Icon(Icons.keyboard_double_arrow_down), onPressed: () => _stepHeading(1)),
            ],
      );
}
