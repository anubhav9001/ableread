// Touch gestures on the book text (issue #33), shared by the Windows window and the Android
// WebView:
//
//   one-finger swipe left / right   next / previous (phrase, page or heading: the app's setting)
//   two-finger swipe left / right   next / previous heading
//   two-finger tap                  play or pause
//
// Only sideways swipes, so scrolling up and down stays as it is. Screen readers (TalkBack,
// Narrator with touch, VoiceOver) take touches before the page sees them, so these never get in
// their way; the apps also turn them off while one is running.

export type Gesture = 'swipe-left' | 'swipe-right' | 'two-swipe-left' | 'two-swipe-right' | 'two-tap';

export interface Stroke {
  /** Most fingers down at once. */
  fingers: number;
  /** Movement from start to end, in CSS pixels (average of the fingers). */
  dx: number;
  dy: number;
  /** Milliseconds from the first finger down to the last up. */
  ms: number;
}

/** Shortest swipe, in CSS pixels. */
const MIN_SWIPE = 60;
/** Longest a swipe or tap may take; slower is reading, dragging or selecting. */
const MAX_SWIPE_MS = 700;
const MAX_TAP_MS = 350;
/** Most a tap may move. */
const TAP_SLOP = 12;

/** True when [target] is inside something that scrolls sideways (a wide table): swipes there scroll it. */
function inSidewaysScroller(target: EventTarget | null, stop: HTMLElement): boolean {
  for (let el = target instanceof Element ? target : null; el && el !== stop.parentElement; el = el.parentElement) {
    const overflow = getComputedStyle(el).overflowX;
    if ((overflow === 'auto' || overflow === 'scroll') && el.scrollWidth > el.clientWidth + 1) return true;
  }
  return false;
}

/** Which gesture a finished stroke was, if any. */
export function classify({ fingers, dx, dy, ms }: Stroke): Gesture | undefined {
  if (fingers < 1 || fingers > 2) return undefined;
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (fingers === 2 && ms <= MAX_TAP_MS && ax <= TAP_SLOP && ay <= TAP_SLOP) return 'two-tap';
  // Clearly sideways: at least twice as far across as up or down.
  if (ms > MAX_SWIPE_MS || ax < MIN_SWIPE || ax < ay * 2) return undefined;
  const left = dx < 0;
  if (fingers === 2) return left ? 'two-swipe-left' : 'two-swipe-right';
  return left ? 'swipe-left' : 'swipe-right';
}

/**
 * Watches touches on [element] and calls [onGesture] for each gesture, while [enabled] says so.
 * Returns a function that stops watching.
 */
export function watchGestures(element: HTMLElement, onGesture: (gesture: Gesture) => void, enabled: () => boolean): () => void {
  let start: Map<number, { x: number; y: number }> | undefined;
  let last = new Map<number, { x: number; y: number }>();
  let fingers = 0;
  let began = 0;
  let cancelled = false;

  const points = (list: TouchList) => {
    const map = new Map<number, { x: number; y: number }>();
    for (const t of Array.from(list)) map.set(t.identifier, { x: t.clientX, y: t.clientY });
    return map;
  };

  const onStart = (e: TouchEvent) => {
    if (!enabled()) return;
    if (!start || e.touches.length === e.changedTouches.length) {
      // First finger(s) down: a new stroke.
      start = new Map();
      last = new Map();
      fingers = 0;
      began = e.timeStamp;
      cancelled = inSidewaysScroller(e.target, element);
    }
    for (const [id, p] of points(e.changedTouches)) {
      start.set(id, p);
      last.set(id, p);
    }
    fingers = Math.max(fingers, e.touches.length);
  };

  const onMove = (e: TouchEvent) => {
    if (!start) return;
    for (const [id, p] of points(e.changedTouches)) last.set(id, p);
    // Text being selected, or more than two fingers: not a gesture.
    if (fingers > 2 || !(document.getSelection()?.isCollapsed ?? true)) cancelled = true;
  };

  const onEnd = (e: TouchEvent) => {
    if (!start) return;
    for (const [id, p] of points(e.changedTouches)) last.set(id, p);
    if (e.touches.length > 0) return; // Wait for the last finger.
    const ids = [...start.keys()];
    const stroke: Stroke = {
      fingers,
      dx: ids.reduce((sum, id) => sum + (last.get(id)!.x - start!.get(id)!.x), 0) / ids.length,
      dy: ids.reduce((sum, id) => sum + (last.get(id)!.y - start!.get(id)!.y), 0) / ids.length,
      ms: e.timeStamp - began,
    };
    start = undefined;
    if (cancelled || e.type === 'touchcancel' || !enabled()) return;
    const gesture = classify(stroke);
    if (!gesture) return;
    // A two-finger tap must not also count as a click on a link under the fingers.
    if (gesture === 'two-tap' && e.cancelable) e.preventDefault();
    onGesture(gesture);
  };

  element.addEventListener('touchstart', onStart, { passive: true });
  element.addEventListener('touchmove', onMove, { passive: true });
  element.addEventListener('touchend', onEnd);
  element.addEventListener('touchcancel', onEnd);
  return () => {
    element.removeEventListener('touchstart', onStart);
    element.removeEventListener('touchmove', onMove);
    element.removeEventListener('touchend', onEnd);
    element.removeEventListener('touchcancel', onEnd);
  };
}
