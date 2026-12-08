import { parseClock } from './clock.js';
import type { AudioRef, NarrationClip, SkippableKind, TextRef } from './model.js';
import { resolveHref, resolvePath } from './paths.js';
import { attr, children, descendants, localName } from './xml.js';

/**
 * Flattens a SMIL document into narration clips. One parser covers EPUB 3 media overlays,
 * DAISY 3 and DAISY 2.02: all three are seq/par trees of <text> and <audio>, differing
 * mainly in attribute names (clipBegin vs clip-begin) and clock syntax.
 */
export function parseSmil(doc: Document, smilPath: string, firstIndex: number): NarrationClip[] {
  const clips: NarrationClip[] = [];
  // Ids of enclosing <seq> elements not yet attached to a clip; navigation may target them.
  const pendingIds: string[] = [];

  // A par with several separate audio clips becomes several clips sharing the same text.
  const emit = (text: TextRef | undefined, audios: AudioRef[], ids: string[], kind: SkippableKind | undefined) => {
    const k = kind ? { kind } : {};
    if (audios.length === 0) {
      clips.push({ index: firstIndex + clips.length, text, smil: { path: smilPath, ids }, ...k });
      return;
    }
    audios.forEach((audio, i) => {
      clips.push({ index: firstIndex + clips.length, text, audio, smil: { path: smilPath, ids: i === 0 ? ids : [] }, ...k });
    });
  };

  const takeIds = (...own: (string | undefined)[]) =>
    pendingIds.splice(0).concat(own.filter((id): id is string => !!id));

  const handlePar = (par: Element, kind: SkippableKind | undefined) => {
    const textEl = descendants(par, 'text')[0];
    const src = textEl && attr(textEl, 'src');
    const text = src ? resolveHref(smilPath, src) : undefined;
    const audios = mergeContiguous(descendants(par, 'audio').flatMap((a) => audioRef(a, smilPath)));
    emit(text, audios, takeIds(attr(par, 'id'), textEl && attr(textEl, 'id')), kindOf(par) ?? kind);
  };

  // `kind`: what an enclosing seq is marked as (a DAISY 3 note is a seq of phrases).
  const walk = (parent: Element, kind: SkippableKind | undefined) => {
    for (const el of children(parent)) {
      switch (localName(el)) {
        case 'seq':
        case 'body': {
          const id = attr(el, 'id');
          if (id) pendingIds.push(id);
          walk(el, kindOf(el) ?? kind);
          break;
        }
        case 'par':
          handlePar(el, kind);
          break;
        case 'text': {
          const src = attr(el, 'src');
          emit(src ? resolveHref(smilPath, src) : undefined, [], takeIds(attr(el, 'id')), kindOf(el) ?? kind);
          break;
        }
        case 'audio':
          emit(undefined, audioRef(el, smilPath), takeIds(attr(el, 'id')), kindOf(el) ?? kind);
          break;
      }
    }
  };

  const body = descendants(doc, 'body')[0];
  if (body) {
    const id = attr(body, 'id');
    if (id) pendingIds.push(id);
    walk(body, kindOf(body));
  }
  return clips;
}

/**
 * What a SMIL element is marked as: DAISY 3's customTest ("pagenum", "note", "sidebar"...), DAISY
 * 2.02's system-required ("pagenumber-on", "footnote-on", "sidebar-on", "prodnote-on"), EPUB's
 * epub:type ("pagebreak", "footnote", "noteref"...), or a class of those names.
 */
export function kindOf(el: Element): SkippableKind | undefined {
  const marks = ['customTest', 'system-required', 'systemRequired', 'epub:type', 'class']
    .map((name) => attr(el, name) ?? '')
    .join(' ')
    .toLowerCase();
  if (!marks.trim()) return undefined;
  if (/noteref|annoref/.test(marks)) return 'noteref';
  if (/page/.test(marks)) return 'page';
  if (/prodnote|producer/.test(marks)) return 'prodnote';
  if (/sidebar/.test(marks)) return 'sidebar';
  if (/linenum/.test(marks)) return 'linenum';
  if (/note|annotation/.test(marks)) return 'note';
  return undefined;
}

function audioRef(el: Element, smilPath: string): AudioRef[] {
  const src = attr(el, 'src');
  if (!src) return [];
  return [
    {
      path: resolvePath(smilPath, src.split('#')[0]!),
      begin: parseClock(attr(el, 'clipBegin') ?? attr(el, 'clip-begin')) ?? 0,
      end: parseClock(attr(el, 'clipEnd') ?? attr(el, 'clip-end')),
    },
  ];
}

/** DAISY 2.02 often splits one phrase into back-to-back clips of the same file; join them. */
function mergeContiguous(audios: AudioRef[]): AudioRef[] {
  const out: AudioRef[] = [];
  for (const a of audios) {
    const prev = out[out.length - 1];
    if (prev && prev.path === a.path && prev.end !== undefined && Math.abs(prev.end - a.begin) < 0.001) {
      prev.end = a.end;
    } else {
      out.push({ ...a });
    }
  }
  return out;
}
