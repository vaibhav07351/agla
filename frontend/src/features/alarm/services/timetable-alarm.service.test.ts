import { describe, expect, it, jest } from '@jest/globals';

import { scheduleTimetableAlarm } from '@/features/alarm/services/timetable-alarm.service';

describe('timetable-alarm.service', () => {
  it('fires when the scheduled timestamp is reached', () => {
    jest.useFakeTimers();
    let clock = 1_000;
    const onTrigger = jest.fn();

    scheduleTimetableAlarm(5_000, onTrigger, () => clock);
    expect(onTrigger).not.toHaveBeenCalled();

    clock = 5_000;
    jest.advanceTimersByTime(4_000);
    expect(onTrigger).toHaveBeenCalledTimes(1);

    jest.useRealTimers();
  });

  it('does not fire after cancellation', () => {
    jest.useFakeTimers();
    let clock = 1_000;
    const onTrigger = jest.fn();

    const scheduled = scheduleTimetableAlarm(5_000, onTrigger, () => clock);
    scheduled.cancel();

    clock = 10_000;
    jest.advanceTimersByTime(10_000);
    expect(onTrigger).not.toHaveBeenCalled();

    jest.useRealTimers();
  });

  it('triggers immediately if the alarm timestamp is already in the past', () => {
    let triggered = 0;
    scheduleTimetableAlarm(
      1_000,
      () => {
        triggered += 1;
      },
      () => 2_000,
    );
    expect(triggered).toBe(1);
  });
});
