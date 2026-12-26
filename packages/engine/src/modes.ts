import type { PublicationData } from './model.js';

/**
 * How a book is read. The book decides, not the reader (see readingModes):
 * - text: the text on screen, read aloud by the device voice
 * - audio: recorded narration, navigating by heading/page/phrase, with no text shown
 * - textAudio: recorded narration, with the current phrase highlighted in the text
 */
export type ReadingMode = 'text' | 'audio' | 'textAudio';

/** Where the voice comes from: the book's recorded narration, or the device's text-to-speech. */
export type AudioSource = 'recorded' | 'tts' | 'none';

export interface ModeOption {
  mode: ReadingMode;
  available: boolean;
  audioSource: AudioSource;
}

export interface BookContent {
  /** The book has readable text beyond headings (a full-text book). */
  hasFullText: boolean;
  /** The book has recorded narration. */
  hasRecordedAudio: boolean;
  /** Recorded narration is synchronised with the full text. */
  hasSyncedAudio: boolean;
}

export function bookContent(pub: PublicationData): BookContent {
  const textPaths = new Set(pub.readingOrder.map((r) => r.path.toLowerCase()));
  const hasRecordedAudio = pub.narration.some((c) => c.audio);
  return {
    hasFullText: pub.readingOrder.length > 0,
    hasRecordedAudio,
    hasSyncedAudio: pub.narration.some((c) => c.audio && c.text && textPaths.has(c.text.path.toLowerCase())),
  };
}

/**
 * What a book has, as the reader is told it in My books and Book information: all its text and audio,
 * one of them only in part, or just one of them.
 */
export type BookKind = 'text' | 'audio' | 'textAudio' | 'partText' | 'partAudio';

export function bookKind(pub: PublicationData): BookKind {
  if (defaultReadingMode(pub) === 'audio') return 'audio';
  const { hasRecordedAudio, hasSyncedAudio } = bookContent(pub);
  if (!hasRecordedAudio) return 'text';
  const type = multimediaType(pub);
  if (type === 'audioparttext') return 'partText';
  if (type === 'textpartaudio') return 'partAudio';
  if (!hasSyncedAudio || type === 'audiofulltext') return 'textAudio';
  // Not said by the book (an EPUB never does): most of its documents are narrated, or only some (a cover or notes often aren't).
  const narrated = new Set(pub.narration.filter((c) => c.audio && c.text).map((c) => c.text!.path.toLowerCase()));
  return pub.readingOrder.filter((r) => narrated.has(r.path.toLowerCase())).length * 2 < pub.readingOrder.length ? 'partAudio' : 'textAudio';
}

/** The DAISY multimedia type the book declares, in one spelling. */
function multimediaType(pub: PublicationData): string {
  return pub.metadata.multimediaType?.toLowerCase().replace(/[\s_-]/g, '') ?? '';
}

/** Why an eBraille book without recorded narration can't be read aloud: the device voice would read braille cells by their dot numbers. */
export const BRAILLE_NOT_SPOKEN =
  "This is a braille book (eBraille): its text is braille cells, which the device voice can't read aloud. Read it on screen or on a braille display.";

/** How a book is shown: `brailleAsPrint` when an eBraille book's braille is translated to print text. */
export interface ModeContext {
  brailleAsPrint?: boolean;
}

/**
 * The modes this book has. A text book has only text and an audio book only audio. A book with both
 * has its narration (with the text, when they are linked) and, as the reader's one choice, the text
 * read by the device voice instead: see voiceChoice.
 */
export function readingModes(pub: PublicationData, context: ModeContext = {}): ModeOption[] {
  const { hasFullText, hasRecordedAudio, hasSyncedAudio } = bookContent(pub);
  // The device voice can't read braille cells. Shown as print text, eBraille is read like any other book.
  const spoken = pub.format !== 'ebraille' || !!context.brailleAsPrint;
  const option = (mode: ReadingMode, available: boolean, source: AudioSource): ModeOption => ({ mode, available, audioSource: available ? source : 'none' });
  return [
    option('text', hasFullText && (spoken || !hasSyncedAudio), spoken ? 'tts' : 'none'),
    option('audio', hasRecordedAudio && !hasSyncedAudio, 'recorded'),
    option('textAudio', hasSyncedAudio, 'recorded'),
  ];
}

/** The mode with the book's own narration, when the reader can have the device voice (mode text) instead of it. */
export function voiceChoice(modes: ModeOption[]): ReadingMode | undefined {
  if (!modes.some((m) => m.mode === 'text' && m.audioSource === 'tts')) return undefined;
  return modes.find((m) => m.audioSource === 'recorded')?.mode;
}

/** The mode a book first opens in: with its narration, unless that would hide text it says it is made of. */
export function defaultReadingMode(pub: PublicationData): ReadingMode {
  const { hasFullText, hasRecordedAudio, hasSyncedAudio } = bookContent(pub);
  if (hasSyncedAudio) return 'textAudio';
  if (!hasFullText || (hasRecordedAudio && ['audioonly', 'audioncc', 'audioncx'].includes(multimediaType(pub)))) return 'audio';
  return 'text';
}
