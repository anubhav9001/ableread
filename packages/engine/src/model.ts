import type { Container } from './container.js';

/** The source format a publication was opened from. */
/** 'ebraille': DAISY eBraille 1.0, an EPUB 3 file set of braille already formatted in Unicode braille cells. */
export type BookFormat = 'epub' | 'daisy3' | 'daisy202' | 'ebraille';

export interface Metadata {
  title: string;
  authors: string[];
  narrators: string[];
  language?: string;
  /** The direction the book reads in, as its spine says (EPUB page-progression-direction); undefined when it doesn't. */
  direction?: 'ltr' | 'rtl';
  identifier?: string;
  publisher?: string;
  /** Total narration length in seconds, as declared by the book. */
  duration?: number;
  /** DAISY multimedia type as declared (e.g. audioFullText, audioNcc, textNcx). */
  multimediaType?: string;
  /** The book's cover picture: a path inside the book (EPUB cover-image, or the EPUB 2 "cover" meta). */
  cover?: string;
  /** Everything the book declares about itself, in its own order and names (dc:subject, schema:accessMode…), for Book information. */
  entries?: MetadataEntry[];
}

export interface MetadataEntry {
  /** The name as the book gives it, for example "dc:creator", "dc:subject" or "ncc:narrator". */
  name: string;
  value: string;
}

/** A file inside the book container. Paths are relative to the container root. */
export interface Resource {
  path: string;
  mediaType: string;
  /** The file's size in bytes, when the container knows it: how long the document is, for progress. */
  size?: number;
}

/** A point in a text document: file path plus optional element id. */
export interface TextRef {
  path: string;
  fragment?: string;
}

/** A slice of an audio file, in seconds. `end` is undefined when the clip runs to the end of the file. */
export interface AudioRef {
  path: string;
  begin: number;
  end?: number;
}

/**
 * One synchronised unit of the book: a phrase of text, a slice of recorded audio, or both.
 * The narration list is the book's spine for audio playback and for text/audio sync.
 */
/**
 * Parts of a book a reader may choose to skip while it is read aloud (DAISY's skippable
 * structures): page numbers, notes and references to them, sidebars, producer's notes and line numbers.
 */
export type SkippableKind = 'page' | 'note' | 'noteref' | 'sidebar' | 'prodnote' | 'linenum';

/** Which skippable parts are read aloud (Settings, Reading aloud). All are read by default. */
export interface SkipOptions {
  /** Page numbers, and line numbers. */
  pageNumbers: boolean;
  /** Footnotes, endnotes and annotations, and the references to them. */
  notes: boolean;
  /** Sidebars and producer's notes. */
  sidebars: boolean;
}

export const READ_EVERYTHING: SkipOptions = { pageNumbers: true, notes: true, sidebars: true };

/** Whether a part of this kind is skipped with these options. */
export function isSkipped(kind: SkippableKind | undefined, options: SkipOptions): boolean {
  switch (kind) {
    case 'page':
    case 'linenum':
      return !options.pageNumbers;
    case 'note':
    case 'noteref':
      return !options.notes;
    case 'sidebar':
    case 'prodnote':
      return !options.sidebars;
    default:
      return false;
  }
}

export interface NarrationClip {
  index: number;
  /** What the clip is, when the book marks it as a skippable part (a page number, a note...). */
  kind?: SkippableKind;
  text?: TextRef;
  audio?: AudioRef;
  /** Where this clip came from, used to resolve DAISY navigation targets (which point into SMIL). */
  smil?: { path: string; ids: string[] };
}

export interface NavItem {
  label: string;
  /** The raw navigation target. For DAISY this usually points into a SMIL file. */
  target: TextRef;
  /** Heading level, 1-based. */
  level: number;
  children: NavItem[];
  /** Index into `Publication.narration`, when the target could be matched to a clip. */
  clipIndex?: number;
}

export type PageKind = 'front' | 'normal' | 'special';

export interface PageTarget {
  label: string;
  target: TextRef;
  kind: PageKind;
  clipIndex?: number;
}

/** Everything about a book except access to its files; safe to send between processes. */
export interface PublicationData {
  format: BookFormat;
  metadata: Metadata;
  /** Text documents in reading order (XHTML for EPUB and DAISY 2.02, DTBook XML for DAISY 3). */
  readingOrder: Resource[];
  toc: NavItem[];
  pageList: PageTarget[];
  narration: NarrationClip[];
}

export interface Publication extends PublicationData {
  container: Container;
}

/** A saved reading position that works in every reading mode. */
export interface Locator {
  clipIndex?: number;
  /** Seconds into the clip's audio. */
  audioOffset?: number;
  text?: TextRef;
}
