import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { browserKeyOf, createBrowserKey, type BrowserKey } from '@/lib/signature/browserKeys';
import { keepLatestSession } from './keepLatest';

type Parts = { method: string; url: string; contextId: string; data: Record<string, unknown> };
vi.mock('@/lib/signature/signRequest', () => ({
  signRequest: async (key: BrowserKey, { method, url, contextId, data }: Parts) => ({
    body: JSON.stringify(data),
    headers: { by: key.thumbprint, method, url, context: contextId },
  }),
}));

const [LATEST, OLDER] = [
  '0190a1b2-0000-7000-8000-000000000002',
  '0190a1b2-0000-7000-8000-000000000001',
];
let localState: object;
let answer: () => Response | Promise<Response>;
const sent: { url: string; body: unknown; headers: Record<string, string> }[] = [];
let latest: BrowserKey;
let older: BrowserKey;

beforeEach(async () => {
  sent.length = 0;
  answer = () => Response.json({ data: { contextId: LATEST, accessExpiresAt: 9e9 } });
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url === '/api/auth/local-state') return Response.json(localState);
    const headers = init.headers as Record<string, string>;
    sent.push({ url, body: JSON.parse(String(init.body)), headers });
    return answer();
  });
  [latest, older] = [await createBrowserKey(), await createBrowserKey()];
  localState = {
    state: 'several',
    latest: { contextId: LATEST, browserKey: latest.thumbprint },
    older: [{ contextId: OLDER, browserKey: older.thumbprint }],
  };
});
afterEach(() => vi.unstubAllGlobals());

describe('keepLatestSession', () => {
  it('signs with the latest key, says goodbye with the older one and forgets it', async () => {
    await expect(keepLatestSession()).resolves.toBe('done');

    const url = `${location.origin}/api/auth/logout`;
    const farewell = {
      body: '{}',
      headers: { by: older.thumbprint, method: 'POST', url, context: OLDER },
    };
    expect(sent).toEqual([
      {
        url: `${location.origin}/api/auth/reconcile`,
        body: { older: [{ contextId: OLDER, farewell }] },
        headers: expect.objectContaining({ by: latest.thumbprint, context: LATEST }),
      },
    ]);
    expect(await browserKeyOf(older.thumbprint)).toBeNull();
    expect(await browserKeyOf(latest.thumbprint)).not.toBeNull();
  });

  it('works without the key of the older session', async () => {
    localState = { ...localState, older: [{ contextId: OLDER, browserKey: 'gone' }] };
    await expect(keepLatestSession()).resolves.toBe('done');
    expect(sent[0].body).toEqual({ older: [{ contextId: OLDER }] });
  });

  it('without the key of the latest, never picks the older one', async () => {
    localState = { ...localState, latest: { contextId: LATEST, browserKey: 'gone' } };
    await expect(keepLatestSession()).resolves.toBe('conflict');
    expect(sent).toEqual([]);
  });

  it.each([
    ['active', 'done'],
    ['absent', 'done'],
    ['conflict', 'conflict'],
    ['unavailable', 'unavailable'],
  ])('sends nothing when the cookies are already %s', async (state, expected) => {
    localState = { state };
    await expect(keepLatestSession()).resolves.toBe(expected);
    expect(sent).toEqual([]);
  });

  it.each([
    [409, { code: 'E_SESSION_CONFLICT' }, 'conflict'],
    [409, { code: 'E_CONTEXT_CHANGED' }, 'unavailable'],
    [503, { code: 'E_AUTHORITY_UNAVAILABLE' }, 'unavailable'],
  ])('keeps every key when the answer is %i %o', async (status, body, expected) => {
    answer = () => Response.json(body, { status });
    await expect(keepLatestSession()).resolves.toBe(expected);
    expect(await browserKeyOf(older.thumbprint)).not.toBeNull();
  });

  it('a lost answer is not repeated', async () => {
    answer = () => Promise.reject(new TypeError('network'));
    await expect(keepLatestSession()).resolves.toBe('unavailable');
    expect(sent).toHaveLength(1);
  });
});
