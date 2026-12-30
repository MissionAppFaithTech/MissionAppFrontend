import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CONTEXT,
  ON_SESSION,
  backendMock,
  mockBackend,
  resetActionHarness,
  signOut,
} from '@/test/actionHarness';
import { POST_ID } from '@/test/posts';
import { likePostAction, unlikePostAction } from './posts';
vi.mock('next/headers', async () => (await import('@/test/actionHarness')).headersMock);
vi.mock('@/lib/api/backend', async () => (await import('@/test/actionHarness')).backendMock);
vi.mock('next/cache', async () => (await import('@/test/actionHarness')).cacheMock);
beforeEach(() => {
  resetActionHarness();
});
/** The calls to the posts API. */
const postCalls = () =>
  backendMock.backendFetch.mock.calls.filter(([path]) => String(path).startsWith('/posts'));
describe('post likes', () => {
  it('likes and unlikes a post and returns the new count', async () => {
    mockBackend({
      [`POST /posts/${POST_ID}/like`]: () => ({ data: { like: { liked: true, likesCount: 5 } } }),
      [`DELETE /posts/${POST_ID}/like`]: () => ({
        data: { like: { liked: false, likesCount: 4 } },
      }),
    });
    expect(await likePostAction(CONTEXT, POST_ID)).toEqual({
      ok: true,
      data: { liked: true, likesCount: 5 },
    });
    expect(await unlikePostAction(CONTEXT, POST_ID)).toEqual({
      ok: true,
      data: { liked: false, likesCount: 4 },
    });
    expect(postCalls()).toEqual([
      [`/posts/${POST_ID}/like`, { method: 'POST', session: ON_SESSION }],
      [`/posts/${POST_ID}/like`, { method: 'DELETE', session: ON_SESSION }],
    ]);
  });
  it('refuses to like without a session or with a bad id, without calling the backend', async () => {
    expect(await likePostAction(CONTEXT, 'nope')).toMatchObject({ ok: false, status: 422 });
    signOut();
    expect(await likePostAction(CONTEXT, POST_ID)).toMatchObject({ ok: false, status: 401 });
    expect(await unlikePostAction(CONTEXT, POST_ID)).toMatchObject({ ok: false, status: 401 });
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });
});
