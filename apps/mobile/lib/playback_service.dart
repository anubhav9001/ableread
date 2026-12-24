import 'dart:async';

import 'package:audio_service/audio_service.dart';
import 'package:audio_session/audio_session.dart';

import 'app_log.dart';
import 'i18n.dart';

/// What the open book does when reading is controlled from outside the app: the lock screen,
/// the notification, headphones, a Bluetooth device or a car.
abstract class PlaybackControls {
  Future<void> play();
  Future<void> pause();

  /// Previous (-1) or next (1): skip back or forward by seconds in recorded narration,
  /// or the previous or next phrase with the phone's voice.
  Future<void> step(int direction);

  /// Moves recorded narration to a time in the book.
  Future<void> seekTo(Duration position);
}

/// The open book as Android's media session sees it.
class NowReading {
  const NowReading({
    required this.bookId,
    required this.bookTitle,
    required this.authors,
    required this.heading,
    required this.playing,
    required this.recorded,
    required this.skipSeconds,
    this.position,
    this.duration,
    this.speed = 1,
  });

  final String bookId;
  final String bookTitle;
  final String authors;

  /// The chapter or section being read, shown as the title.
  final String heading;
  final bool playing;

  /// Recorded narration (skip by seconds, with a position) rather than the phone's voice (by phrase).
  final bool recorded;
  final int skipSeconds;
  final Duration? position;
  final Duration? duration;
  final double speed;
}

/// Keeps reading aloud going with the screen off or in another app (a media playback service),
/// shows its controls on the lock screen and in the notification, and takes play, pause, next and
/// previous from headphones and Bluetooth. Pauses for phone calls and when headphones are unplugged.
class ReaderAudioHandler extends BaseAudioHandler {
  ReaderAudioHandler() {
    unawaited(_setUpSession());
  }

  /// The open books, the one on top last: the user guide opens over the book being read.
  final _open = <PlaybackControls>[];
  PlaybackControls? get _controls => _open.lastOrNull;
  AudioSession? _session;
  bool _active = false;

  /// Reading was paused by a call or another app taking the sound, so it resumes after.
  bool _pausedByInterruption = false;

  Future<void> _setUpSession() async {
    try {
      final session = await AudioSession.instance;
      await session.configure(const AudioSessionConfiguration.speech());
      _session = session;
      session.interruptionEventStream.listen((event) {
        final controls = _controls;
        if (controls == null) return;
        if (event.begin) {
          // A short sound (a notification) only lowers the volume, which Android does by itself.
          if (event.type == AudioInterruptionType.duck) return;
          if (playbackState.value.playing) {
            _pausedByInterruption = true;
            controls.pause();
          }
        } else {
          if (_pausedByInterruption && event.type == AudioInterruptionType.pause) controls.play();
          _pausedByInterruption = false;
        }
      });
      // Headphones unplugged or Bluetooth disconnected: stop rather than read out loud to the room.
      session.becomingNoisyEventStream.listen((_) {
        if (playbackState.value.playing) _controls?.pause();
      });
    } catch (e, stack) {
      AppLog.error('playback', 'Could not set up the audio session: $e', stack);
    }
  }

  /// The open book takes over the controls.
  void attach(PlaybackControls controls) {
    _open
      ..remove(controls)
      ..add(controls);
    _pausedByInterruption = false;
  }

  /// The book is closed: the notification and lock-screen controls go. A book under it takes them
  /// over when it is played again.
  Future<void> detach(PlaybackControls controls) async {
    final shown = _controls == controls;
    _open.remove(controls);
    if (!shown) return;
    playbackState.add(PlaybackState(processingState: AudioProcessingState.idle, playing: false));
    mediaItem.add(null);
    await _deactivate();
  }

  /// What the book is doing now, for the lock screen and the notification.
  Future<void> show(NowReading now) async {
    final item = MediaItem(
      id: now.bookId,
      title: now.heading.isEmpty ? now.bookTitle : now.heading,
      album: now.bookTitle,
      artist: now.authors.isEmpty ? null : now.authors,
      duration: now.recorded ? now.duration : null,
    );
    final current = mediaItem.value;
    if (current == null ||
        current.id != item.id ||
        current.title != item.title ||
        current.album != item.album ||
        current.duration != item.duration) {
      mediaItem.add(item);
    }
    final back = now.recorded ? t('Skip back {seconds} seconds', {'seconds': now.skipSeconds}) : t('Previous phrase');
    final forward = now.recorded ? t('Skip forward {seconds} seconds', {'seconds': now.skipSeconds}) : t('Next phrase');
    playbackState.add(PlaybackState(
      controls: [
        MediaControl(androidIcon: 'drawable/audio_service_skip_previous', label: back, action: MediaAction.skipToPrevious),
        // As MediaControl.pause and .play, with their words in the reader's language.
        now.playing
            ? MediaControl(androidIcon: 'drawable/audio_service_pause', label: t('Pause'), action: MediaAction.pause)
            : MediaControl(androidIcon: 'drawable/audio_service_play_arrow', label: t('Play'), action: MediaAction.play),
        MediaControl(androidIcon: 'drawable/audio_service_skip_next', label: forward, action: MediaAction.skipToNext),
      ],
      systemActions: {
        MediaAction.playPause,
        MediaAction.skipToPrevious,
        MediaAction.skipToNext,
        MediaAction.rewind,
        MediaAction.fastForward,
        if (now.recorded && now.duration != null) MediaAction.seek,
      },
      androidCompactActionIndices: const [0, 1, 2],
      processingState: AudioProcessingState.ready,
      playing: now.playing,
      updatePosition: now.position ?? Duration.zero,
      speed: now.playing && now.recorded ? now.speed : 0,
    ));
    if (now.playing) await _activate();
  }

  Future<void> _activate() async {
    if (_active) return;
    try {
      _active = await _session?.setActive(true) ?? false;
    } catch (_) {
      // Another app holds the sound; reading still goes on.
    }
  }

  Future<void> _deactivate() async {
    if (!_active) return;
    _active = false;
    try {
      await _session?.setActive(false);
    } catch (_) {}
  }

  @override
  Future<void> play() async => _controls?.play();

  @override
  Future<void> pause() async => _controls?.pause();

  @override
  Future<void> stop() async {
    await _controls?.pause();
    await _deactivate();
  }

  @override
  Future<void> skipToNext() async => _controls?.step(1);

  @override
  Future<void> skipToPrevious() async => _controls?.step(-1);

  @override
  Future<void> fastForward() async => _controls?.step(1);

  @override
  Future<void> rewind() async => _controls?.step(-1);

  @override
  Future<void> seek(Duration position) async => _controls?.seekTo(position);
}

/// The app's one media session; null where it could not be started (and in tests).
ReaderAudioHandler? playback;

Future<void> startPlaybackService() async {
  try {
    playback = await AudioService.init(
      builder: ReaderAudioHandler.new,
      config: AudioServiceConfig(
        androidNotificationChannelId: 'org.saksham.ableread.reading',
        androidNotificationChannelName: t('Reading aloud'),
        androidNotificationChannelDescription: t('Controls for the book being read aloud'),
        androidNotificationIcon: 'drawable/ic_notification',
        androidStopForegroundOnPause: true,
      ),
    );
  } catch (e, stack) {
    AppLog.error('playback', 'Could not start the playback service: $e', stack);
  }
}
