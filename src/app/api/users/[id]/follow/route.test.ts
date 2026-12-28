import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from './route';
import {
  backendMock,
  mockBackend,
  pageRequest,
  resetActionHarness,
  signOut,
} from '@/test/actionHarness';
vi.mock('next/headers', async () => (await import('@/test/actionHarness')).headersMock);
vi.mock('@/lib/api/backend', async () => (await import('@/test/actionHarness')).backendMock);

const USER_ID = '01936f3e-1c2a-7b4d-8e5f-6a7b8c9d0e1f';
const params = (id: string) => ({ params: Promise.resolve({ id }) });

beforeEach(() => {
  resetActionHarness();
});

describe('GET /api/users/:id/follow', () => {
  it('returns whether the viewer follows the missionary', async () => {
    const envelope = { data: { follow: { following: true, followersCount: 3 } } };
    mockBackend({ [`GET /users/${USER_ID}/follow`]: () => envelope });
    const res = await GET(pageRequest(), params(USER_ID));
    expect(await res.json()).toEqual(envelope);
  });

  it('rejects a bad id and a missing session without calling the backend', async () => {
    expect((await GET(pageRequest(), params('x'))).status).toBe(422);
    signOut();
    expect((await GET(pageRequest(), params(USER_ID))).status).toBe(401);
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });
});
