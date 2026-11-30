/**
 * Small time formatters for trip screens. Pure functions: pass `now` in tests.
 * Text that needs words ("min", "Today") comes from i18n, not from here.
 */

function parseIso(iso: string | null | undefined): Date | null {
  if (!iso) {
    return null;
  }
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Local clock time without seconds, e.g. "9:28" (24-hour) for arrival and alarm times.
 * '' when the time is unreadable.
 */
export function formatClockTime(iso: string | null | undefined): string {
  const d = parseIso(iso);
  if (!d) {
    return '';
  }
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Whole minutes, rounded up, never negative: 61 s -> 2, so "2 min left" never undersells. */
export function minutesLeft(totalSeconds: number): number {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) {
    return 0;
  }
  return Math.ceil(totalSeconds / 60);
}

/** Format seconds as m:ss or h:mm:ss (timers, debug views). */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  }
  return `${m}:${String(sec).padStart(2, '0')}`;
}
