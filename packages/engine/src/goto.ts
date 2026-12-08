// "Go to a time or percentage": what the reader typed, read as a place in the book.

export type GoToPlace = { percent: number } | { seconds: number };

/**
 * Reads what was typed in Go to time or percentage: "50", "50%" or "50 percent" is a percentage
 * of the book; "12:30" is minutes and seconds, "1:12:30" hours, minutes and seconds into it.
 * Undefined for anything else, or a percentage over 100.
 */
export function parseGoTo(input: string): GoToPlace | undefined {
  const text = input.trim().toLowerCase().replace(/\s+/g, ' ');
  const percent = /^(\d+(?:[.,]\d+)?) ?(?:%|percent|per cent)?$/.exec(text);
  if (percent) {
    const value = Number(percent[1]!.replace(',', '.'));
    return value <= 100 ? { percent: value } : undefined;
  }
  const time = /^(?:(\d+)[:.])?(\d{1,3})[:.](\d{1,2})$/.exec(text);
  if (time) {
    const [, h, m, s] = time;
    if (Number(s) >= 60 || (h !== undefined && Number(m) >= 60)) return undefined;
    return { seconds: Number(h ?? 0) * 3600 + Number(m) * 60 + Number(s) };
  }
  return undefined;
}

/** Minutes a sleep timer can be set to (Playback, Sleep timer). */
export const SLEEP_TIMER_MINUTES = [5, 10, 15, 20, 30, 45, 60, 90, 120] as const;

/** Seconds that Skip back and Skip forward can move recorded audio by (Settings). */
export const SKIP_SECONDS = [5, 10, 15, 30, 60] as const;

/** A place in recorded audio as spoken: "1 hour 2 minutes 5 seconds", "45 seconds". */
export function spokenTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const part = (n: number, unit: string) => (n ? `${n} ${unit}${n === 1 ? '' : 's'}` : '');
  return [part(h, 'hour'), part(m, 'minute'), part(s, 'second')].filter(Boolean).join(' ') || '0 seconds';
}
