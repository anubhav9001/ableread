export { BookPageView } from './book-page-view.js';
export { DocumentView, pageMarkerLabel } from './document-view.js';
export { blockAt, buildPlainBook, documentAt, findItem, itemAt, type PlainBlock, type PlainBook, type PlainItem, type PlainKind } from './plain-text.js';
export { configureMath, isDisplayMath, langOf, mathDescription, mathSpeech, prepareMath, speakableText } from './math.js';
export { headingLevelOf, markContentsHeadings, setBookContents } from './contents-headings.js';
export { DEFAULT_DISPLAY, DISPLAY_CHOICES, HIGHLIGHT_BACKGROUNDS, displayColours, displayCss, normalizeDisplay, type DisplaySettings } from './display.js';
export { brailleTable, brailleToPrint, clearBrailleToPrint, prepareBrailleToPrint, printLanguage, showingBrailleAsPrint, translateNavLabels } from './braille.js';
export {
  DEFAULT_READ_ALOUD,
  blockLanguage,
  isSkippedBlock,
  readAloudOptions,
  setReadAloudOptions,
  showReading,
  skippableKind,
  spokenRange,
  spokenSpan,
  spokenText,
  type ReadAloudOptions,
  type SpokenText,
} from './speech-text.js';
export {
  ANSWER_FIELDS,
  KIND_NAMES,
  answerKind,
  answerValue,
  answerWords,
  fillAnswers,
  watchAnswers,
  type AnswerKind,
  type Answers,
} from './answers.js';
export {
  HIGHLIGHT_COLOURS,
  anchorFromRange,
  clearMarks,
  colourName,
  exportHighlights,
  highlightMarks,
  highlightSnippet,
  markRange,
  plainAnchor,
  plainRangeOf,
  rangeOfAnchor,
  showHighlights,
  sortHighlights,
  type Highlight,
  type HighlightColour,
  type TextAnchor,
} from './highlights.js';
export { classify, watchGestures, type Gesture, type Stroke } from './gestures.js';
export { ReadingWindow } from './reading-window.js';
