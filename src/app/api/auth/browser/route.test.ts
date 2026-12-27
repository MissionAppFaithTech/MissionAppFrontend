import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BackendApiError, backendFetch } from '@/lib/api/backend';
import { BROWSER_COOKIE, newBrowserId } from '@/lib/auth/browserId';
import { POST } from './route';

const store = new Map<string, string>();
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (store.has(name) ? { value: store.get(name) } : undefined),
  }),
}));
vi.mock('@/lib/api/backend', async (original) => ({
  ...(await original<typeof import('@/lib/api/backend')>()),
  backendFetch: vi.fn(),
}));

function prepare(body: unknown, headers: Record<string, string> = {}) {
  return POST(
    new Request('https://missionapp.test/api/auth/browser', {
      method: 'POST',
      headers: {
        host: 'missionapp.test',
        origin: 'https://missionapp.test',
        'content-type': 'application/json',
        ...headers,
      },
      body: JSON.stringify(body),
    })
  );
}

const cookieOf = (response: Response) => response.headers.get('set-cookie') ?? '';

describe('POST /api/auth/browser', () => {
  beforeEach(() => {
    store.clear();
    vi.mocked(backendFetch).mockReset();
    vi.mocked(backendFetch).mockResolvedValue('');
  });

  it.each(['login', 'signup'])('asks the API and creates the cookie (%s)', async (intent) => {
    const response = await prepare({ intent });

    expect(response.status).toBe(204);
    expect(backendFetch).toHaveBeenCalledExactlyOnceWith('/internal/auth/browser-admission', {
      method: 'POST',
    });
    const cookie = cookieOf(response);
    expect(cookie).toMatch(new RegExp(`^${BROWSER_COOKIE}=[\\w-]{43};`));
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Path=/');
    expect(cookie).toContain('Max-Age=604800');
    expect(cookie.toLowerCase()).toContain('samesite=lax');
    expect(cookie).not.toContain('Domain');
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('keeps a valid cookie without asking the API again', async () => {
    store.set(BROWSER_COOKIE, newBrowserId());

    const response = await prepare({ intent: 'login' });

    expect(response.status).toBe(204);
    expect(backendFetch).not.toHaveBeenCalled();
    expect(cookieOf(response)).toBe('');
  });

  it.each([
    ['another site', { origin: 'https://evil.test' }],
    ['an opaque origin', { origin: 'null' }],
    ['a malformed origin', { origin: 'missionapp.test' }],
    ['no origin', { origin: '' }],
    ['a cross-site fetch', { 'sec-fetch-site': 'cross-site' }],
  ])('refuses %s', async (_case, headers) => {
    const response = await prepare({ intent: 'login' }, headers);

    expect(response.status).toBe(403);
    expect(backendFetch).not.toHaveBeenCalled();
    expect(cookieOf(response)).toBe('');
  });

  it('uses the public host set by the proxy', async () => {
    const headers = { host: '10.0.0.4:3000', 'x-forwarded-host': 'missionapp.test' };

    expect((await prepare({ intent: 'login' }, headers)).status).toBe(204);
  });

  it.each([{}, { intent: 'admin' }, null, 'login'])('refuses the body %j', async (body) => {
    const response = await prepare(body);

    expect(response.status).toBe(422);
    expect(backendFetch).not.toHaveBeenCalled();
  });

  it.each([429, 503])('passes the wait on and creates no cookie (%d)', async (status) => {
    vi.mocked(backendFetch).mockRejectedValue(
      new BackendApiError('espera', status, {
        message: 'Aguarde',
        code: status === 429 ? 'E_TOO_MANY_REQUESTS' : 'E_AUTH_UNAVAILABLE',
        meta: { retryAfterSeconds: 7 },
      })
    );

    const response = await prepare({ intent: 'signup' });

    expect(response.status).toBe(status);
    expect(response.headers.get('retry-after')).toBe('7');
    await expect(response.json()).resolves.toMatchObject({ retryAfterSeconds: 7 });
    expect(cookieOf(response)).toBe('');
  });
});
