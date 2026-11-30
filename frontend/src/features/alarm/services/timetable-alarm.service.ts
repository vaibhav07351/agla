/**
 * Timetable backup alarm scheduler (Step 1b).
 * Fires once when the scheduled alarm timestamp arrives; Step 2 pairs this with the
 * Kotlin station engine so whichever path detects the stop first wins.
 */
export interface ScheduledAlarm {
  readonly alarmAtMs: number;
  readonly cancel: () => void;
}

const MAX_TIMER_CHUNK_MS = 30_000;

/**
 * Schedule an exact-time callback using bounded timer chunks so long trips remain
 * accurate and clean up reliably when cancelled.
 */
export function scheduleTimetableAlarm(
  alarmAtMs: number,
  onTrigger: () => void,
  now: () => number = Date.now,
): ScheduledAlarm {
  let cancelled = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const arm = (): void => {
    if (cancelled) {
      return;
    }
    const remaining = alarmAtMs - now();
    if (remaining <= 0) {
      cancelled = true;
      onTrigger();
      return;
    }
    const waitMs = Math.min(remaining, MAX_TIMER_CHUNK_MS);
    timer = setTimeout(arm, waitMs);
  };

  arm();

  return {
    alarmAtMs,
    cancel: () => {
      cancelled = true;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    },
  };
}
