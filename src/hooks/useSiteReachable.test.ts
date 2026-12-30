import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as availability } from '@/app/api/auth/availability/route';
import { useSiteReachable } from './useSiteReachable';

let online = true;
const probe = vi.fn<() => Promise<Response>>();
const goes = async (to: 'online' | 'offline') => {
  online = to === 'online';
  await act(async () => void window.dispatchEvent(new Event(to)));
};
const watch = async (watching = true) => {
  let hook!: ReturnType<typeof renderHook<boolean, unknown>>;
  await act(async () => {
    hook = renderHook(() => useSiteReachable(watching));
  });
  return hook.result;
};

beforeEach(() => {
  online = true;
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
  probe.mockReset().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', probe);
});
afterEach(() => vi.unstubAllGlobals());

describe('GET /api/auth/availability', () => {
  it('says nothing but that the site answers, and is never stored', async () => {
    const response = availability();
    expect(response.status).toBe(204);
    expect(response.headers.get('cache-control')).toBe('no-store');
  });
});

describe('useSiteReachable', () => {
  it('asks the site only while it is needed', async () => {
    expect((await watch(false)).current).toBe(true);
    expect(probe).not.toHaveBeenCalled();
    expect((await watch()).current).toBe(true);
    expect(probe).toHaveBeenCalledExactlyOnceWith(
      '/api/auth/availability',
      expect.objectContaining({ cache: 'no-store' })
    );
  });

  it('is false without a network, without asking, and comes back by itself', async () => {
    const reachable = await watch();
    await goes('offline');
    expect(reachable.current).toBe(false);
    expect(probe).toHaveBeenCalledTimes(1);
    await goes('online');
    expect(reachable.current).toBe(true);
    expect(probe).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['does not answer', () => Promise.reject(new TypeError('network'))],
    ['is out', async () => new Response(null, { status: 502 })],
  ])('is false when there is a network but the site %s', async (_what, answer) => {
    probe.mockImplementation(answer);
    expect((await watch()).current).toBe(false);
  });
});
