import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { settleAll } from '@/lib/settleAll';

describe('prepareBrowser', () => {
  let fetchSpy: MockInstance<typeof fetch>;
  let prepareBrowser: typeof import('./prepareBrowser').prepareBrowser;

  beforeEach(async () => {
    vi.resetModules();
    ({ prepareBrowser } = await import('./prepareBrowser'));
    fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 204 }));
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('asks once per page load, whatever the form', async () => {
    await settleAll([prepareBrowser('login'), prepareBrowser('login')]);
    await prepareBrowser('signup');

    expect(fetchSpy).toHaveBeenCalledExactlyOnceWith('/api/auth/browser', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"intent":"login"}',
      credentials: 'same-origin',
      cache: 'no-store',
    });
  });

  it.each([
    ['refused', () => Promise.resolve(new Response('{}', { status: 429 }))],
    ['offline', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('never throws when %s, and the next form tries again', async (_case, answer) => {
    fetchSpy.mockImplementationOnce(answer);

    await expect(prepareBrowser('login')).resolves.toBeUndefined();
    await prepareBrowser('login');

    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});
