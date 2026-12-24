import { isSkipped, READ_EVERYTHING, type NarrationClip, type NarrationTimeline, type SkipOptions } from '@ableread/engine';

export interface PlayerEvents {
  clip(index: number): void;
  state(playing: boolean): void;
  ended(): void;
}

/**
 * Plays the book's recorded narration clip by clip. Back-to-back clips in the same file
 * play without seeking, so DAISY narration flows without gaps between phrases.
 */
export class RecordedPlayer {
  private readonly audio = new Audio();
  private src = '';
  private index = 0;
  private playing = false;
  private loading = false;
  private timer: ReturnType<typeof setInterval> | undefined;
  private token = 0;
  private rate = 1;
  /** Page numbers, notes... the reader chose not to hear (Settings, Reading aloud). */
  skip: SkipOptions = READ_EVERYTHING;

  constructor(
    private readonly clips: readonly NarrationClip[],
    private readonly timeline: NarrationTimeline,
    private readonly url: (path: string) => string,
    private readonly events: PlayerEvents,
  ) {
    this.audio.preservesPitch = true;
    // Clips without an end run to the end of their file.
    this.audio.addEventListener('ended', () => {
      if (this.playing && !this.loading) this.advance();
    });
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  async play(from = this.index, offset = 0): Promise<void> {
    const clip = this.clips[from];
    const start = clip?.audio && (offset > 0 || !isSkipped(clip.kind, this.skip)) ? from : this.timeline.nextAudible(from, 1, this.skip);
    if (start === undefined) {
      this.events.ended();
      return;
    }
    this.playing = true;
    this.events.state(true);
    this.timer ??= setInterval(this.tick, 40);
    await this.startClip(start, start === from ? offset : 0);
  }

  /** Seconds into the book: the clip's start on the book's clock, and how far into the clip. */
  get time(): number {
    // Paused after a seekTime(): where Play will start.
    if (!this.playing && this.pendingOffset) return this.timeline.startOf(this.index) + this.pendingOffset;
    const audio = this.clips[this.index]?.audio;
    const into = audio && this.src && !this.loading ? Math.max(0, this.audio.currentTime - audio.begin) : 0;
    return this.timeline.startOf(this.index) + Math.min(into, this.timeline.durationOf(this.index) || into);
  }

  /** Moves to a time in the book (seconds); keeps playing if playing. Returns the clip there. */
  seekTime(seconds: number): number | undefined {
    const at = this.timeline.positionAt(seconds);
    if (!at) return undefined;
    this.index = at.index;
    if (this.playing) void this.startClip(at.index, at.offset);
    else {
      this.pendingOffset = at.offset;
      this.events.clip(at.index);
    }
    return at.index;
  }

  /** Where in its clip a paused seekTime() left off, so Play starts there. */
  private pendingOffset = 0;

  pause(): void {
    if (!this.playing) return;
    // Play carries on from here, not from the start of the recording: in an audio-only DAISY
    // book one recording can be a long passage (issue 43). Moving elsewhere (seek) forgets it.
    const audio = this.clips[this.index]?.audio;
    if (audio && this.src && !this.loading) this.pendingOffset = Math.max(0, this.audio.currentTime - audio.begin);
    this.playing = false;
    this.token++;
    this.audio.pause();
    clearInterval(this.timer);
    this.timer = undefined;
    this.events.state(false);
  }

  stop(): void {
    this.pause();
    this.pendingOffset = 0;
    this.audio.removeAttribute('src');
    this.audio.load();
    this.src = '';
  }

  /** Moves to a clip; keeps playing if playing. */
  seek(index: number): void {
    this.index = index;
    this.pendingOffset = 0;
    if (this.playing) void this.startClip(index);
    else this.events.clip(index);
  }

  /** The reader moved to another clip in the text: Play and the time start there. No event. */
  moveTo(index: number): void {
    if (this.playing || index === this.index) return;
    this.index = index;
    this.pendingOffset = 0;
  }

  setRate(rate: number): void {
    this.rate = rate;
    this.audio.playbackRate = rate;
  }

  private async startClip(index: number, offset = 0): Promise<void> {
    const audio = this.clips[index]?.audio;
    if (!audio) return;
    if (index === this.index && this.pendingOffset && !offset) offset = this.pendingOffset;
    this.pendingOffset = 0;
    const token = ++this.token;
    this.index = index;
    this.loading = true;
    this.events.clip(index);
    try {
      const src = this.url(audio.path);
      if (src !== this.src) {
        this.src = src;
        this.audio.src = src;
        await new Promise<void>((resolve, reject) => {
          this.audio.addEventListener('loadedmetadata', () => resolve(), { once: true });
          this.audio.addEventListener('error', () => reject(new Error(`Cannot play ${audio.path}`)), { once: true });
        });
      }
      if (token !== this.token) return;
      this.audio.currentTime = audio.begin + offset;
      this.audio.playbackRate = this.rate;
      await this.audio.play();
    } catch (err) {
      if (token === this.token) {
        console.error(err);
        this.pause();
      }
    } finally {
      if (token === this.token) this.loading = false;
    }
  }

  private readonly tick = () => {
    if (!this.playing || this.loading) return;
    const end = this.clips[this.index]?.audio?.end;
    if (end !== undefined && this.audio.currentTime >= end - 0.02) this.advance();
  };

  private advance(): void {
    const current = this.clips[this.index]?.audio;
    const next = this.timeline.nextAudible(this.index, 1, this.skip);
    if (next === undefined) {
      this.pause();
      // At the end of the book Play starts the last recording again, not its last moment.
      this.pendingOffset = 0;
      this.events.ended();
      return;
    }
    const upcoming = this.clips[next]!.audio!;
    const continuous =
      current?.end !== undefined &&
      upcoming.path === current.path &&
      Math.abs(upcoming.begin - current.end) < 0.05 &&
      !this.audio.ended;
    if (continuous) {
      this.index = next;
      this.events.clip(next);
    } else {
      void this.startClip(next);
    }
  }
}
