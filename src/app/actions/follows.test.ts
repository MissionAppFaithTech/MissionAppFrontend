import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ACCESS,
  backendError,
  backendMock,
  mockBackend,
  resetActionHarness,
  setSession,
} from '@/test/actionHarness';
import { clearRefreshCache } from '@/lib/api/bff';
import { followUserAction, unfollowUserAction } from './follows';
vi.mock('next/headers', async () => (await import('@/test/actionHarness')).headersMock);
vi.mock('@/lib/api/backend', async () => (await import('@/test/actionHarness')).backendMock);

const USER_ID = '01936f3e-1c2a-7b4d-8e5f-6a7b8c9d0e1f';

beforeEach(() => {
  resetActionHarness();
  clearRefreshCache();
});

describe('follow Server Actions', () => {
  it('follows and unfollows on the exact endpoints and returns the new state', async () => {
    mockBackend({
      [`POST /users/${USER_ID}/follow`]: () => ({
        data: { follow: { following: true, followersCount: 8 } },
      }),
      [`DELETE /users/${USER_ID}/follow`]: () => ({
        data: { follow: { following: false, followersCount: 7 } },
      }),
    });

    expect(await followUserAction(USER_ID)).toEqual({
      ok: true,
      data: { following: true, followersCount: 8 },
    });
    expect(await unfollowUserAction(USER_ID)).toEqual({
      ok: true,
      data: { following: false, followersCount: 7 },
    });
    expect(backendMock.backendFetch).toHaveBeenNthCalledWith(1, `/users/${USER_ID}/follow`, {
      method: 'POST',
      accessToken: ACCESS,
    });
    expect(backendMock.backendFetch).toHaveBeenNthCalledWith(2, `/users/${USER_ID}/follow`, {
      method: 'DELETE',
      accessToken: ACCESS,
    });
  });

  it('rejects an id that is not a uuid without calling the backend', async () => {
    const result = await followUserAction('../admin');
    expect(result).toMatchObject({ ok: false, status: 422, message: 'Usuário inválido' });
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });

  it('refuses without a session', async () => {
    setSession();
    expect(await followUserAction(USER_ID)).toMatchObject({ ok: false, status: 401 });
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });

  it('passes on the backend refusal (an admin cannot follow)', async () => {
    mockBackend({
      [`POST /users/${USER_ID}/follow`]: () => {
        throw backendError(403, {
          message: 'Somente apoiadores e missionários podem seguir perfis',
        });
      },
    });
    expect(await followUserAction(USER_ID)).toMatchObject({
      ok: false,
      status: 403,
      message: 'Somente apoiadores e missionários podem seguir perfis',
    });
  });
});
