import { describe, expect, it, jest } from '@jest/globals';

import {
  MIN_INTERVAL_MS,
  RETRY_DELAYS_MS,
  createStatusPublisher,
} from '@/features/share/services/status-publisher';
import type { NumberedStatus, StatusUpdate } from '@/features/share/types';
import { ApiError, NetworkError } from '@/shared/api/client';

jest.mock('@/shared/config/env', () => ({ getApiBaseUrl: () => 'https://api.test' }));

/** A manual clock and timer queue, so every timing rule is checked exactly. */
function fakeTime() {
  let nowMs = 1_000_000;
  let nextId = 1;
  const timers = new Map<number, { at: number; fn: () => void }>();
  return {
    now: () => nowMs,
    setTimer: (fn: () => void, ms: number) => {
      const id = nextId++;
      timers.set(id, { at: nowMs + ms, fn });
      return id;
    },
    clearTimer: (h: unknown) => {
      timers.delete(h as number);
    },
    /** Move time forward, firing due timers in order. */
    async advance(ms: number) {
      const end = nowMs + ms;
      for (;;) {
        const due = [...timers.entries()]
          .filter(([, t]) => t.at <= end)
          .sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]);
        nowMs = due[1].at;
        due[1].fn();
        await flush();
      }
      nowMs = end;
    },
  };
}

async function flush(): Promise<void> {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
}

function at(stationIndex: number, state: StatusUpdate['state'] = 'riding'): StatusUpdate {
  return { stationIndex, state, confidence: 90, atMs: 0 };
}

function setup(send: (s: NumberedStatus) => Promise<void>) {
  const time = fakeTime();
  const onGone = jest.fn<() => void>();
  let onlineListener: ((online: boolean) => void) | null = null;
  const publisher = createStatusPublisher({
    send,
    onGone,
    now: time.now,
    setTimer: time.setTimer,
    clearTimer: time.clearTimer,
    subscribeOnline: (l) => {
      onlineListener = l;
      return () => {
        onlineListener = null;
      };
    },
  });
  return { publisher, time, onGone, goOnline: () => onlineListener?.(true) };
}

describe('status publisher', () => {
  it('numbers updates and sends the first one at once', async () => {
    const sent: NumberedStatus[] = [];
    const { publisher } = setup(async (s) => {
      sent.push(s);
    });
    publisher.publish(at(0));
    await flush();
    expect(sent.map((s) => [s.seq, s.stationIndex])).toEqual([[1, 0]]);
  });

  it('spaces updates out and keeps only the newest while waiting', async () => {
    const sent: NumberedStatus[] = [];
    const { publisher, time } = setup(async (s) => {
      sent.push(s);
    });
    publisher.publish(at(0));
    await flush();
    publisher.publish(at(1));
    publisher.publish(at(2));
    await flush();
    expect(sent).toHaveLength(1);
    await time.advance(MIN_INTERVAL_MS);
    expect(sent.map((s) => [s.seq, s.stationIndex])).toEqual([
      [1, 0],
      [3, 2],
    ]);
  });

  it('underground: retries with backoff and sends only the newest station', async () => {
    let online = false;
    const sent: NumberedStatus[] = [];
    const { publisher, time } = setup(async (s) => {
      if (!online) throw new NetworkError('offline');
      sent.push(s);
    });
    publisher.publish(at(4));
    await flush();
    publisher.publish(at(5));
    publisher.publish(at(6));
    await time.advance(RETRY_DELAYS_MS[0] + RETRY_DELAYS_MS[1] - 1);
    expect(sent).toHaveLength(0);
    online = true;
    await time.advance(60_000);
    expect(sent.map((s) => [s.seq, s.stationIndex])).toEqual([[3, 6]]);
  });

  it('sends at once when the network comes back', async () => {
    let online = false;
    const sent: NumberedStatus[] = [];
    const { publisher, time, goOnline } = setup(async (s) => {
      if (!online) throw new NetworkError('offline');
      sent.push(s);
    });
    publisher.publish(at(4));
    await flush();
    await time.advance(MIN_INTERVAL_MS);
    online = true;
    goOnline();
    await time.advance(0);
    expect(sent.map((s) => s.stationIndex)).toEqual([4]);
  });

  it('drops an update the server already has a newer one for (409)', async () => {
    const send = jest.fn(async (s: NumberedStatus) => {
      if (s.seq === 1) throw new ApiError(409, 'stale_seq', 'newer exists');
    });
    const { publisher, time } = setup(send);
    publisher.publish(at(0));
    await time.advance(30_000);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('stops for good when the link expired or was ended (404)', async () => {
    const send = jest.fn(async () => {
      throw new ApiError(404, 'not_found', 'gone');
    });
    const { publisher, time, onGone } = setup(send);
    publisher.publish(at(0));
    await flush();
    expect(onGone).toHaveBeenCalledTimes(1);
    publisher.publish(at(1));
    await time.advance(60_000);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('finish sends the pending "arrived" and then ignores anything else', async () => {
    const sent: NumberedStatus[] = [];
    const { publisher, time } = setup(async (s) => {
      sent.push(s);
    });
    publisher.publish(at(12));
    await flush();
    publisher.publish(at(13, 'arrived'));
    publisher.finish();
    publisher.publish(at(0));
    await time.advance(10_000);
    expect(sent.map((s) => s.state)).toEqual(['riding', 'arrived']);
  });

  it('stop drops anything unsent', async () => {
    const send = jest.fn(async () => undefined);
    const { publisher, time } = setup(send);
    publisher.publish(at(0));
    await flush();
    publisher.publish(at(1));
    publisher.stop();
    await time.advance(10_000);
    expect(send).toHaveBeenCalledTimes(1);
  });
});
