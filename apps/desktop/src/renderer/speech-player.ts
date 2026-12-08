import { isSkippedBlock, spokenText, type SpokenText } from '@accessible-reader/web-view';
export interface SpeechEvents {
  block(index: number, element: HTMLElement): void;
  state(playing: boolean): void;
  /** Reached the end of the loaded blocks while playing; the caller loads the next document or stops. */
  finished(): void;
  /** The voice reached a word: its place in the block's spoken text (for highlighting it or its sentence). */
  word?(element: HTMLElement, spoken: SpokenText, at: number, length: number): void;
}

/** Reads text blocks aloud with the device's voices (Windows SAPI/OneCore voices in Electron). */
export class SpeechPlayer {
  private blocks: HTMLElement[] = [];
  private index = 0;
  private playing = false;
  private utterance: SpeechSynthesisUtterance | undefined;
  private rate = 1;
  private lang = '';
  /** A chosen Windows voice by name; empty picks one matching the book's language. */
  voice = '';
  /** The document the loaded blocks belong to. */
  docPath: string | undefined;

  constructor(private readonly events: SpeechEvents) {}

  get isPlaying(): boolean {
    return this.playing;
  }

  get position(): number {
    return this.index;
  }

  get elements(): readonly HTMLElement[] {
    return this.blocks;
  }

  load(docPath: string, blocks: HTMLElement[], index: number, lang: string): void {
    this.docPath = docPath;
    this.blocks = blocks;
    this.index = Math.min(Math.max(0, index), Math.max(0, blocks.length - 1));
    this.lang = lang;
  }

  play(): void {
    if (this.blocks.length === 0) {
      this.events.finished();
      return;
    }
    // Starting on a part the reader chose not to hear (a page number, a note): go on to the next.
    while (this.index < this.blocks.length && this.skipped(this.blocks[this.index]!)) this.index++;
    if (this.index >= this.blocks.length) {
      this.index = this.blocks.length - 1;
      this.events.finished();
      return;
    }
    this.playing = true;
    this.events.state(true);
    this.speak();
  }

  pause(): void {
    const was = this.playing;
    this.playing = false;
    this.utterance = undefined;
    speechSynthesis.cancel();
    if (was) this.events.state(false);
  }

  /** Moves to a block; keeps reading if reading. */
  jump(index: number): void {
    if (index < 0 || index >= this.blocks.length) return;
    this.index = index;
    if (this.playing) this.speak();
    else this.events.block(index, this.blocks[index]!);
  }

  /** Read aloud only this text (Read selected text); then stops. */
  speakText(text: string, lang = this.lang): void {
    this.pause();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = this.rate;
    if (lang) u.lang = lang;
    const voice = this.voice ? speechSynthesis.getVoices().find((v) => v.name === this.voice) : undefined;
    if (voice) u.voice = voice;
    speechSynthesis.speak(u);
  }

  /** A block left out while reading aloud: a part the reader chose not to hear, or one with nothing to say. */
  private skipped(el: HTMLElement): boolean {
    return isSkippedBlock(el) || spokenText(el).text === '';
  }

  setRate(rate: number): void {
    this.rate = rate;
    if (this.playing) this.speak();
  }

  private speak(): void {
    const el = this.blocks[this.index];
    if (!el) return;
    speechSynthesis.cancel();
    // The text as on screen, equations as words (data-speech, see math.ts), with where each
    // character came from, so the word being read can be highlighted (speech-text.ts).
    const spoken = spokenText(el);
    const u = new SpeechSynthesisUtterance(spoken.text || (el.innerText || el.textContent || '').trim());
    u.onboundary = (e) => {
      if (this.utterance === u && e.name === 'word') this.events.word?.(el, spoken, e.charIndex, e.charLength || 1);
    };
    u.rate = this.rate;
    if (this.lang) u.lang = this.lang;
    const voice = this.voice ? speechSynthesis.getVoices().find((v) => v.name === this.voice) : undefined;
    if (voice) u.voice = voice;
    // cancel() fires `end` on the old utterance too; only the current one may advance.
    u.onend = () => {
      if (this.utterance !== u || !this.playing) return;
      let next = this.index + 1;
      while (next < this.blocks.length && this.skipped(this.blocks[next]!)) next++;
      if (next < this.blocks.length) {
        this.index = next;
        this.speak();
      } else {
        this.utterance = undefined;
        this.events.finished();
      }
    };
    this.utterance = u;
    this.events.block(this.index, el);
    speechSynthesis.speak(u);
  }
}
