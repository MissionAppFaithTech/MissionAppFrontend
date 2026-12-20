import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from './route';
import { clearRefreshCache } from '@/lib/api/bff';
import { backendMock, mockBackend, resetActionHarness, setSession } from '@/test/actionHarness';
vi.mock('next/headers', async () => (await import('@/test/actionHarness')).headersMock);
vi.mock('@/lib/api/backend', async () => (await import('@/test/actionHarness')).backendMock);

const USER_ID = '01936f3e-1c2a-7b4d-8e5f-6a7b8c9d0e1f';
const params = (id: string) => ({ params: Promise.resolve({ id }) });

beforeEach(() => {
  resetActionHarness();
  clearRefreshCache();
});

describe('GET /api/users/:id/follow', () => {
  it('returns whether the viewer follows the missionary', async () => {
    const envelope = { data: { follow: { following: true, followersCount: 3 } } };
    mockBackend({ [`GET /users/${USER_ID}/follow`]: () => envelope });
    const res = await GET(new Request('http://localhost'), params(USER_ID));
    expect(await res.json()).toEqual(envelope);
  });

  it('rejects a bad id and a missing session without calling the backend', async () => {
    expect((await GET(new Request('http://localhost'), params('x'))).status).toBe(422);
    setSession();
    expect((await GET(new Request('http://localhost'), params(USER_ID))).status).toBe(401);
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });
});
