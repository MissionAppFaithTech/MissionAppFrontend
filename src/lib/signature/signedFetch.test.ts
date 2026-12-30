import { afterEach, describe, expect, it, vi } from 'vitest';
import { learnClock, serverNow } from '@/lib/session/clock';
import type { BrowserKey } from '@/lib/signature/browserKeys';
import { signedFetch } from './signedFetch';

const signRequest = vi.hoisted(() => vi.fn());
vi.mock('@/lib/signature/signRequest', () => ({ signRequest }));

afterEach(() => {
  learnClock(new Response(null, { headers: { date: new Date().toUTCString() } }));
  vi.unstubAllGlobals();
});

describe('signedFetch', () => {
  it('sends exactly what was signed, only to this site, and learns the time', async () => {
    const key = { thumbprint: 'k' } as BrowserKey;
    const url = `${location.origin}/api/x`;
    signRequest.mockResolvedValue({ body: '{"a":1}', headers: { signature: 's' } });
    const date = new Date(Date.now() + 600_000).toUTCString();
    const fetchMock = vi.fn(async () => new Response(null, { headers: { date } }));
    vi.stubGlobal('fetch', fetchMock);

    await signedFetch('/api/x', { key, contextId: 'c', data: { a: 1 } });

    const signed = { method: 'POST', url, contextId: 'c', data: { a: 1 } };
    expect(signRequest).toHaveBeenCalledExactlyOnceWith(key, signed);
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(url, {
      method: 'POST',
      headers: { signature: 's' },
      body: '{"a":1}',
      cache: 'no-store',
      credentials: 'same-origin',
      redirect: 'error',
      signal: expect.any(AbortSignal),
    });
    expect(serverNow() - Date.now() / 1000).toBeGreaterThan(590);
  });

  it('signs the method it uses, so an edit cannot become a removal', async () => {
    const key = { thumbprint: 'k' } as BrowserKey;
    signRequest.mockResolvedValue({ body: '{}', headers: {} });
    const fetchMock = vi.fn(async () => new Response());
    vi.stubGlobal('fetch', fetchMock);

    await signedFetch('/api/x/1', { key, contextId: 'c', data: {}, method: 'DELETE' });

    expect(signRequest.mock.lastCall![1]).toMatchObject({ method: 'DELETE' });
    expect(fetchMock.mock.lastCall).toMatchObject([
      `${location.origin}/api/x/1`,
      { method: 'DELETE' },
    ]);
  });
});
