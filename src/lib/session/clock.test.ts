import { beforeEach, describe, expect, it, vi } from 'vitest';
import { learnClock, serverNow } from './clock';

const NOW = Date.UTC(2026, 11, 29, 12, 0, 0);
const answeredAt = (ms: number) =>
  learnClock(new Response(null, { headers: { date: new Date(ms).toUTCString() } }));

describe('server clock', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    answeredAt(NOW);
    return () => vi.useRealTimers();
  });

  it.each([
    ['late', 3_600_000],
    ['ahead', -90_000],
  ])('corrects a browser whose clock is %s', (_case, difference) => {
    answeredAt(NOW + difference);
    expect(serverNow()).toBe((NOW + difference) / 1000);
  });

  it('ignores the delay of the answer and an answer without a date', () => {
    answeredAt(NOW - 2_000);
    expect(serverNow()).toBe(NOW / 1000);
    answeredAt(NOW + 60_000);
    learnClock(new Response(null));
    expect(serverNow()).toBe(NOW / 1000 + 60);
  });

  it('forgets the difference once the browser is on time', () => {
    answeredAt(NOW + 60_000);
    answeredAt(NOW);
    expect(serverNow()).toBe(NOW / 1000);
  });
});
