// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReplayStore } from '@/lib/signature/verifyRequest';

const { reserve } = vi.hoisted(() => ({ reserve: vi.fn<ReplayStore['reserve']>() }));
vi.mock('@/lib/server/replayStore', () => ({ replayStore: () => ({ reserve }) }));

const api = vi.fn<(url: string) => Promise<Response>>();
const functions = (signIn: 'up' | 'down', status = 200) =>
  Response.json({ functions: { signedOperations: 'up', signIn } }, { status });

/** A server that has asked nobody yet. */
async function freshStatus() {
  vi.resetModules();
  const { GET } = await import('./route');
  return GET;
}
const bodyOf = async (response: Response) => (await response.json()) as unknown;

beforeEach(() => {
  reserve.mockReset().mockResolvedValue('reserved');
  api.mockReset().mockImplementation(async () => functions('up'));
  vi.stubGlobal('fetch', api);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('GET /api/status', () => {
  it('says that everything works, and may never be stored', async () => {
    const response = await (await freshStatus())();
    expect(response.headers.get('cache-control')).toBe('no-store');
    await expect(bodyOf(response)).resolves.toEqual({ signedOperations: 'up', signIn: 'up' });
    expect(api.mock.calls[0][0]).toMatch(/\/health\/ready$/);
  });

  it.each([
    ['without the store of the numbers', 'unknown', { signedOperations: 'down', signIn: 'down' }],
    [
      'while that store is too new',
      { retryAfterSeconds: 40 },
      { signedOperations: 'down', signIn: 'down', retryAfterSeconds: 40 },
    ],
  ] as const)('%s nothing signed works', async (_what, answer, expected) => {
    reserve.mockResolvedValue(answer);
    await expect(bodyOf(await (await freshStatus())())).resolves.toEqual(expected);
  });

  it.each([
    ['says so', async () => functions('down')],
    ['is out of service', async () => functions('up', 503)],
    ['does not answer', () => Promise.reject(new TypeError('network'))],
    ['answers something else', async () => new Response('<html>')],
  ])('nobody signs in when the API %s', async (_what, answer) => {
    api.mockImplementation(answer);
    await expect(bodyOf(await (await freshStatus())())).resolves.toEqual({
      signedOperations: 'up',
      signIn: 'down',
    });
  });

  it('asks the services once for everyone who waits, and again two seconds later', async () => {
    let clock = 10_000;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    const GET = await freshStatus();
    const answers = [GET(), GET()];
    for (const answer of answers) await answer;
    clock += 1_999;
    await GET();
    expect(api).toHaveBeenCalledTimes(1);
    expect(reserve).toHaveBeenCalledTimes(1);

    clock += 1;
    api.mockImplementation(async () => functions('down'));
    await expect(bodyOf(await GET())).resolves.toMatchObject({ signIn: 'down' });
    expect(api).toHaveBeenCalledTimes(2);
  });
});
