import { beforeEach, describe, expect, it, vi } from 'vitest';
import { followUserAction, unfollowUserAction } from '@/app/actions/follows';
import { bffRequest } from '@/lib/api/client';
import { getFollowState, setFollowing } from './follow.service';

vi.mock('@/app/actions/follows', () => ({
  followUserAction: vi.fn(),
  unfollowUserAction: vi.fn(),
}));
vi.mock('@/lib/api/client', async (original) => ({
  ...(await original<typeof import('@/lib/api/client')>()),
  bffRequest: vi.fn(),
}));

const USER_ID = '01936f3e-1c2a-7b4d-8e5f-6a7b8c9d0e1f';
const STATE = { following: true, followersCount: 2 };

beforeEach(() => vi.clearAllMocks());

describe('follow.service', () => {
  it('reads the follow state through the BFF', async () => {
    vi.mocked(bffRequest).mockResolvedValue({ data: { follow: STATE } });
    expect(await getFollowState(USER_ID)).toEqual(STATE);
    expect(bffRequest).toHaveBeenCalledWith(`/api/users/${USER_ID}/follow`, {
      fallbackMessage: 'Não foi possível carregar se você segue este perfil',
    });
  });

  it('follows and unfollows through the Server Actions', async () => {
    vi.mocked(followUserAction).mockResolvedValue({ ok: true, data: STATE });
    vi.mocked(unfollowUserAction).mockResolvedValue({
      ok: true,
      data: { following: false, followersCount: 1 },
    });
    expect(await setFollowing(USER_ID, true)).toEqual(STATE);
    expect(await setFollowing(USER_ID, false)).toEqual({ following: false, followersCount: 1 });
    expect(followUserAction).toHaveBeenCalledWith(null, USER_ID);
    expect(unfollowUserAction).toHaveBeenCalledWith(null, USER_ID);
  });

  it('refuses an id that is not a uuid', () => {
    expect(() => setFollowing('../x', true)).toThrow();
  });
});
