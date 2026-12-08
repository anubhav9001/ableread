// Finding a passage again in a book's text: a highlight's words, matched without regard to
// white space (the normal view and screen reader mode lay lines out differently).

const WS = /\s/;

/**
 * Finds `needle` in `hay` ignoring white space, preferring the place nearest `near`; for a long
 * passage whose middle has changed (an app's list bullet in screen reader mode), its first and
 * last words are enough. Start and end positions are in `hay`.
 */
export function findText(hay: string, needle: string, near: number): { start: number; end: number } | undefined {
  const strip = (s: string) => {
    const index: number[] = [];
    let out = '';
    for (let i = 0; i < s.length; i++) {
      if (!WS.test(s[i]!)) {
        out += s[i];
        index.push(i);
      }
    }
    return { out, index };
  };
  const h = strip(hay);
  const n = strip(needle).out;
  if (!n) return undefined;
  const nearest = (what: string, from = 0, until = h.out.length) => {
    let best: number | undefined;
    for (let i = h.out.indexOf(what, from); i >= 0 && i + what.length <= until; i = h.out.indexOf(what, i + 1)) {
      if (best === undefined || Math.abs(h.index[i]! - near) < Math.abs(h.index[best]! - near)) best = i;
    }
    return best;
  };
  const at = nearest(n);
  if (at !== undefined) return { start: h.index[at]!, end: h.index[at + n.length - 1]! + 1 };
  if (n.length < 40) return undefined;
  const head = n.slice(0, 20);
  const tail = n.slice(-20);
  const first = nearest(head);
  if (first === undefined) return undefined;
  const last = h.out.indexOf(tail, first + head.length);
  if (last < 0 || last - first > n.length * 1.5 + 40) return undefined;
  return { start: h.index[first]!, end: h.index[last + tail.length - 1]! + 1 };
}

