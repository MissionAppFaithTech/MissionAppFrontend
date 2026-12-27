import { beforeEach, describe, it, expect, vi } from 'vitest';
import { GET } from './route';
import { BackendApiError, backendFetch } from '@/lib/api/backend';
import { BROWSER_COOKIE, newBrowserId } from '@/lib/auth/browserId';

vi.mock('@/lib/api/backend', () => ({
  backendFetch: vi.fn(),
  BackendApiError: class BackendApiError extends Error {
    constructor(
      message: string,
      public status: number,
      public body?: unknown
    ) {
      super(message);
      this.name = 'BackendApiError';
    }
  },
}));

const jar = vi.hoisted(() => new Map<string, string>());
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined),
  }),
}));

const mockedFetch = vi.mocked(backendFetch);

const get = (username: string) =>
  GET(
    new Request(
      `http://localhost:3000/api/accounts/username-availability?username=${encodeURIComponent(username)}`
    )
  );

describe('GET /api/accounts/username-availability', () => {
  beforeEach(() => {
    mockedFetch.mockReset();
    jar.clear();
  });

  it('returns 422 for invalid username with special characters or too short', async () => {
    const res = await get('ab');
    expect(res.status).toBe(422);
    expect((await res.json()).message).toContain('Nome de usuário inválido');
    expect(mockedFetch).not.toHaveBeenCalled();
  });

  it('tells the API which browser asks, for its per-browser limit', async () => {
    const id = newBrowserId();
    jar.set(BROWSER_COOKIE, id);
    mockedFetch.mockResolvedValue({ data: { available: true, username: 'ana', suggestions: [] } });

    await get('ana');

    expect(mockedFetch).toHaveBeenCalledWith('/accounts/username-availability?username=ana', {
      headers: { 'x-missionapp-browser-id': id },
    });
  });

  it('returns 422 when the username is missing or too long', async () => {
    const missing = await GET(
      new Request('http://localhost:3000/api/accounts/username-availability')
    );
    expect(missing.status).toBe(422);
    expect((await get('a'.repeat(33))).status).toBe(422);
    expect(mockedFetch).not.toHaveBeenCalled();
  });

  it('normalizes a valid username and returns the backend answer', async () => {
    const answer = { data: { available: true, username: 'valid_user_123', suggestions: [] } };
    mockedFetch.mockResolvedValue(answer);
    const res = await get('  Valid_User_123 ');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(answer);
    expect(mockedFetch).toHaveBeenCalledWith(
      '/accounts/username-availability?username=valid_user_123',
      { headers: {} }
    );
  });

  it('passes the rate limit through', async () => {
    mockedFetch.mockRejectedValue(new BackendApiError('Too many', 429, { message: 'Too many' }));
    const res = await get('valid_user_123');
    expect(res.status).toBe(429);
  });

  it('answers 502 when the backend is unreachable', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockedFetch.mockRejectedValue(new TypeError('fetch failed'));
    const res = await get('valid_user_123');
    expect(res.status).toBe(502);
    error.mockRestore();
  });
});
