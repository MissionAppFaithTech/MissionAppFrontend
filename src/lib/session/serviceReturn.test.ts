import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sharedLocks } from '@/test/sharedLocks';

const realTimeout = globalThis.setTimeout;

type Status = { signIn: 'up' | 'down'; retryAfterSeconds?: number };

const site = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
const answers = (...statuses: Status[]) => {
  for (const status of statuses) site.mockImplementationOnce(async () => Response.json(status));
};
let visibility: DocumentVisibilityState;
const show = async (state: DocumentVisibilityState) => {
  visibility = state;
  document.dispatchEvent(new Event('visibilitychange'));
  await vi.advanceTimersByTimeAsync(0);
};
/** A tab: its own copy of the code, and of the last time it came back by itself. */
async function openTab() {
  vi.resetModules();
  return (await import('./serviceReturn')).waitForServices;
}
const seconds = (amount: number) => vi.advanceTimersByTimeAsync(amount * 1_000);

const stops: (() => void)[] = [];
const down: Status = { signIn: 'down' };
const up: Status = { signIn: 'up' };

beforeEach(() => {
  vi.useFakeTimers();
  visibility = 'visible';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
  vi.spyOn(Math, 'random').mockReturnValue(1);
  site.mockReset().mockImplementation(async () => Response.json(down));
  vi.stubGlobal('fetch', site);
});
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function waiting(retryAfterSeconds?: number) {
  const back = vi.fn();
  const waitForServices = await openTab();
  const stop = waitForServices(back, retryAfterSeconds);
  stops.push(stop);
  await seconds(0);
  return { back, stop };
}

describe('waiting for the services to come back', () => {
  it('asks the public status, without cookies, at waits that double up to a minute', async () => {
    await waiting();
    const asked: number[] = [];
    const start = Date.now();
    site.mockImplementation(async () => {
      asked.push((Date.now() - start) / 1_000);
      return Response.json(down);
    });
    await seconds(250);
    expect(asked).toEqual([2, 6, 14, 30, 62, 122, 182, 242]);
    expect(site).toHaveBeenCalledWith(
      '/api/status',
      expect.objectContaining({ credentials: 'omit', cache: 'no-store' })
    );
  });

  it('chooses each wait at random, so that people do not ask together', async () => {
    vi.mocked(Math.random).mockReturnValue(0.25);
    await waiting();
    await seconds(0.4);
    expect(site).not.toHaveBeenCalled();
    await seconds(0.2);
    expect(site).toHaveBeenCalledTimes(1);
  });

  it('never asks before the server said', async () => {
    answers({ ...down, retryAfterSeconds: 40 });
    await waiting(9);
    await seconds(8);
    expect(site).not.toHaveBeenCalled();
    await seconds(2);
    expect(site).toHaveBeenCalledTimes(1);
    await seconds(38);
    expect(site).toHaveBeenCalledTimes(1);
    await seconds(3);
    expect(site).toHaveBeenCalledTimes(2);
  });

  it('continues once, spread over the 30 seconds after the return', async () => {
    vi.mocked(Math.random).mockReturnValue(0.5);
    answers(down, up);
    const { back } = await waiting();
    await seconds(1 + 2 + 14);
    expect(back).not.toHaveBeenCalled();
    await seconds(2);
    expect(back).toHaveBeenCalledTimes(1);
    await seconds(300);
    expect(back).toHaveBeenCalledTimes(1);
    expect(site).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['the network fails', () => Promise.reject(new TypeError('network'))],
    ['the site is out', async () => new Response('<html>', { status: 502 })],
    ['the answer makes no sense', async () => Response.json(null)],
  ])('keeps waiting when %s', async (_what, answer) => {
    site.mockImplementationOnce(answer);
    const { back } = await waiting();
    await seconds(40);
    expect(back).not.toHaveBeenCalled();
    // At 2, 6, 14 and 30 seconds: an error does not make it ask faster.
    expect(site).toHaveBeenCalledTimes(4);
  });

  it('comes back by itself at most once a minute, when the services say one thing and do another', async () => {
    vi.mocked(Math.random).mockReturnValue(0);
    site.mockImplementation(async () => Response.json(up));
    const waitForServices = await openTab();
    const back = vi.fn(() => void stops.push(waitForServices(back)));
    stops.push(waitForServices(back));
    await seconds(1);
    expect(back).toHaveBeenCalledTimes(1);
    await seconds(58);
    expect(back).toHaveBeenCalledTimes(1);
    await seconds(2);
    expect(back).toHaveBeenCalledTimes(2);
  });

  it('asks nothing from a tab nobody sees, and continues only when it is seen', async () => {
    await show('hidden');
    const { back } = await waiting();
    await seconds(120);
    expect(site).not.toHaveBeenCalled();

    answers(up);
    await show('visible');
    await seconds(2);
    expect(site).toHaveBeenCalledTimes(1);
    await show('hidden');
    await seconds(60);
    expect(back).not.toHaveBeenCalled();
    await show('visible');
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('asks from one tab only, which tells the others', async () => {
    vi.stubGlobal('navigator', { locks: sharedLocks() });
    vi.mocked(Math.random).mockReturnValue(0.5);
    answers(down, down, up);
    const tabs = [await waiting(), await waiting()];
    await seconds(1.5);
    expect(site).toHaveBeenCalledTimes(1);
    await seconds(5.5);
    // The channel between the tabs is real: its messages do not follow the fake clock.
    await new Promise((resolve) => realTimeout(resolve, 50));
    await seconds(16);
    for (const { back } of tabs) expect(back).toHaveBeenCalledTimes(1);
    expect(site).toHaveBeenCalledTimes(3);
  });

  it('a thousand people come back spread over half a minute, asking less and less', async () => {
    vi.mocked(Math.random).mockRestore();
    vi.stubGlobal('BroadcastChannel', undefined);
    const start = Date.now();
    const second = () => Math.floor((Date.now() - start) / 1_000);
    const asked: number[] = [];
    const returned: number[] = [];
    site.mockImplementation(async () => {
      asked.push(second());
      return Response.json(second() < 120 ? down : up);
    });
    for (let person = 0; person < 1_000; person++) {
      const waitForServices = await openTab();
      stops.push(waitForServices(() => void returned.push(second())));
    }
    await seconds(120 + 60 + 31);

    expect(returned).toHaveLength(1_000);
    const busiest = (moments: number[]) =>
      Math.max(
        ...Map.groupBy(moments, (moment) => moment)
          .values()
          .map(({ length }) => length)
      );
    // All at once would be a thousand in the same second.
    expect(busiest(returned)).toBeLessThan(100);
    expect(busiest(asked.filter((moment) => moment >= 60))).toBeLessThan(100);
  });

  it('stops when the screen goes away', async () => {
    answers(up);
    const { back, stop } = await waiting();
    await seconds(2);
    stop();
    await seconds(120);
    expect(back).not.toHaveBeenCalled();
    expect(site).toHaveBeenCalledTimes(1);
  });
});
