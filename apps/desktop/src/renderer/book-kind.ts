import type { BookKind } from '@ableread/engine';
import type { BookInfo } from '../shared/api';
import { t } from '../shared/i18n';

/** Names of formats: not translated. */
export const FORMAT_LABELS: Record<BookInfo['format'], string> = { epub: 'EPUB', daisy3: 'DAISY 3', daisy202: 'DAISY 2.02', ebraille: 'eBraille' };

/** What a book has, in words (a function: the words are in the app's language, set after this module loads). */
export function kindLabel(kind: BookKind): string {
  switch (kind) {
    case 'text':
      return t('Text only');
    case 'audio':
      return t('Audio only');
    case 'textAudio':
      return t('Full text and full audio');
    case 'partText':
      return t('Full audio and part of the text');
    case 'partAudio':
      return t('Full text and part of the audio');
  }
}

/** "DAISY 2.02, Full text and full audio"; the format alone while the rest isn't known. */
export function formatAndKind(book: { format: BookInfo['format']; kind?: BookKind }): string {
  return [FORMAT_LABELS[book.format], book.kind && kindLabel(book.kind)].filter(Boolean).join(', ');
}
