import { canonicalLanguage, passageLanguage, primaryLanguage } from '@ableread/engine';
import { blockLanguage, isSkippedBlock, spokenText, type SpokenText } from '@ableread/web-view';

const sameLanguage = (a: string, b: string) => canonicalLanguage(a).toLowerCase() === canonicalLanguage(b).toLowerCase();

/**
 * The Windows voice for a passage in `lang`: the chosen voice (`name`) if it speaks that language
 * or no other voice does; else a voice for the exact language (en-IN), else for the language
 * (en), installed ones first. Undefined leaves the choice to Windows.
 */
export function voiceFor(lang: string, name: string, voices: readonly SpeechSynthesisVoice[]): SpeechSynthesisVoice | undefined {
  const chosen = name ? voices.find((v) => v.name === name) : undefined;
  if (!lang) return chosen;
  if (chosen && primaryLanguage(chosen.lang) === primaryLanguage(lang)) return chosen;
  const local = [...voices].sort((a, b) => Number(b.localService) - Number(a.localService));
  return (
    local.find((v) => sameLanguage(v.lang, lang)) ??
    local.find((v) => primaryLanguage(v.lang) === primaryLanguage(lang)) ??
    chosen
  );
}
export interface SpeechEvents {
  block(index: number, element: HTMLElement): void;
  state(playing: boolean): void;
  /** Reached the end of the loaded blocks while playing; the caller loads the next document or stops. */
  finished(): void;
  /** The voice reached a word: its place in the block's spoken text (for highlighting it or its sentence). */
  word?(element: HTMLElement, spoken: SpokenText, at: number, length: number): void;
  /** No Windows voice speaks `lang`, the language of the passage being read (told once per language). */
  missingVoice?(lang: string): void;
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
    this.setLanguage(u, passageLanguage(lang, text, this.lang || lang));
    speechSynthesis.speak(u);
  }

  /** The language of block `index` as it is read aloud (Where am I). */
  languageOf(index = this.index): string {
    const el = this.blocks[index];
    return el ? blockLanguage(el, this.lang) : this.lang;
  }

  /** Languages already reported as having no voice. */
  private readonly missing = new Set<string>();

  private setLanguage(u: SpeechSynthesisUtterance, lang: string): void {
    if (lang) u.lang = lang;
    const voices = speechSynthesis.getVoices();
    const voice = voiceFor(lang, this.voice, voices);
    if (voice) u.voice = voice;
    const primary = primaryLanguage(lang);
    if (primary && voices.length && !voices.some((v) => primaryLanguage(v.lang) === primary) && !this.missing.has(primary)) {
      this.missing.add(primary);
      this.events.missingVoice?.(lang);
    }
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
    // Each passage in its own language (a Hindi quotation in an English book), with a voice for it.
    this.setLanguage(u, blockLanguage(el, this.lang));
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
