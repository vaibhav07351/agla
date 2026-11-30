import { describe, expect, it } from '@jest/globals';

import { formatClockTime, formatDuration, minutesLeft } from '@/shared/utils/datetime';

describe('formatClockTime', () => {
  it('shows hours and minutes in local time', () => {
    const local = new Date(2026, 11, 1, 9, 28, 45).toISOString();
    expect(formatClockTime(local)).toBe('9:28');
  });

  it('pads minutes and is empty when unreadable', () => {
    expect(formatClockTime(new Date(2026, 11, 1, 21, 5).toISOString())).toBe('21:05');
    expect(formatClockTime('not a date')).toBe('');
    expect(formatClockTime(null)).toBe('');
  });
});

describe('minutesLeft', () => {
  it('rounds up and never goes negative', () => {
    expect(minutesLeft(61)).toBe(2);
    expect(minutesLeft(60)).toBe(1);
    expect(minutesLeft(0)).toBe(0);
    expect(minutesLeft(-30)).toBe(0);
    expect(minutesLeft(Number.NaN)).toBe(0);
  });
});

describe('formatDuration', () => {
  it('uses m:ss under an hour and h:mm:ss above', () => {
    expect(formatDuration(1560)).toBe('26:00');
    expect(formatDuration(3725)).toBe('1:02:05');
  });
});
