import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { browserKeyOf, createBrowserKey } from '@/lib/signature/browserKeys';
import { clearConflict } from './clearConflict';

let answer: () => Promise<Response>;
const sent: [string, RequestInit][] = [];
let thumbprint: string;

beforeEach(async () => {
  sent.length = 0;
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    sent.push([url, init]);
    return answer();
  });
  ({ thumbprint } = await createBrowserKey());
});
afterEach(() => vi.unstubAllGlobals());

describe('clearConflict', () => {
  it('sends the receipt and forgets the keys of the sessions that left', async () => {
    answer = async () => new Response(null, { status: 204 });
    await expect(clearConflict('receipt-1')).resolves.toBe('cleared');
    expect(sent).toHaveLength(1);
    expect(sent[0][0]).toBe('/api/auth/clear-local');
    expect(sent[0][1]).toMatchObject({ method: 'POST', body: '{"receipt":"receipt-1"}' });
    expect(await browserKeyOf(thumbprint)).toBeNull();
  });

  it.each([
    ['changed', async () => new Response('{}', { status: 409 })],
    ['offline', async () => new Response('{}', { status: 503 })],
    ['offline', () => Promise.reject(new TypeError('network'))],
  ] as const)('keeps every key when the answer is: %s', async (expected, response) => {
    answer = response;
    await expect(clearConflict('receipt-1')).resolves.toBe(expected);
    expect(await browserKeyOf(thumbprint)).not.toBeNull();
  });
});
