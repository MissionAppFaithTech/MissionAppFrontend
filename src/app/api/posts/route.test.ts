import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from './route';
import { GET as show } from './[id]/route';
import {
  ON_SESSION,
  backendError,
  backendMock,
  mockBackend,
  pageRequest,
  resetActionHarness,
  signOut,
} from '@/test/actionHarness';
import { POST_ID, MISSIONARY_ID, postFixture } from '@/test/posts';
vi.mock('next/headers', async () => (await import('@/test/actionHarness')).headersMock);
vi.mock('@/lib/api/backend', async () => (await import('@/test/actionHarness')).backendMock);
beforeEach(() => {
  resetActionHarness();
});
describe('post BFF reads', () => {
  it('forwards owner filter/cursor/limit and serializes the real response', async () => {
    const envelope = {
      data: { posts: [postFixture] },
      meta: { nextCursor: 'next', hasMore: true },
    };
    mockBackend({
      [`GET /viewer/posts?missionaryId=${MISSIONARY_ID}&cursor=opaque&limit=20`]: () => envelope,
      [`GET /viewer/posts/${POST_ID}`]: () => ({ data: { post: postFixture } }),
    });
    expect(
      await (
        await GET(pageRequest(`/api/posts?missionaryId=${MISSIONARY_ID}&cursor=opaque&limit=20`))
      ).json()
    ).toEqual(envelope);
    expect(
      await (await show(pageRequest(), { params: Promise.resolve({ id: POST_ID }) })).json()
    ).toEqual({ data: { post: postFixture } });
  });
  it('asks the backend for the first page of the feed when no filter is given', async () => {
    const envelope = { data: { posts: [] }, meta: { nextCursor: null, hasMore: false } };
    mockBackend({ 'GET /viewer/posts?limit=20': () => envelope });
    expect(await (await GET(pageRequest('/api/posts'))).json()).toEqual(envelope);
  });
  it('rejects a post id that is not a uuid without calling the backend', async () => {
    const res = await show(pageRequest(), {
      params: Promise.resolve({ id: '../admin' }),
    });
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ message: 'Postagem inválida' });
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });
  it('rejects invalid pagination and usernames without calling the backend', async () => {
    expect((await GET(pageRequest('/api/posts?limit=21'))).status).toBe(422);
    expect((await GET(pageRequest('/api/posts?username=Bad-Name'))).status).toBe(422);
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });

  it("reads a missionary's public posts anonymously for a visitor without auth cookies", async () => {
    signOut();
    const envelope = {
      data: { posts: [{ ...postFixture, likesCount: 3, isLiked: false }] },
      meta: { nextCursor: null, hasMore: false },
    };
    mockBackend({ 'GET /posts?username=samuel_missionary&limit=20': () => envelope });

    const res = await GET(pageRequest('/api/posts?username=samuel_missionary', {}, null));

    expect(await res.json()).toEqual(envelope);
    expect(backendMock.backendFetch).toHaveBeenCalledWith(
      '/posts?username=samuel_missionary&limit=20'
    );
  });

  it('answers a backend failure on an anonymous read as a JSON error', async () => {
    signOut();
    mockBackend({
      'GET /posts?username=samuel_missionary&limit=20': () => {
        throw backendError(429, { message: 'Muitas requisições' });
      },
    });
    const res = await GET(pageRequest('/api/posts?username=samuel_missionary', {}, null));
    expect(res.status).toBe(429);
  });

  it("sends a member's session along, so the backend says which posts they liked", async () => {
    const envelope = { data: { posts: [] }, meta: { nextCursor: null, hasMore: false } };
    mockBackend({ 'GET /viewer/posts?username=samuel_missionary&limit=20': () => envelope });
    await GET(pageRequest('/api/posts?username=samuel_missionary'));
    expect(backendMock.backendFetch).toHaveBeenCalledWith(
      '/viewer/posts?username=samuel_missionary&limit=20',
      { session: ON_SESSION }
    );
  });

  it('reads the public posts for a page a visitor opened, even after a sign-in', async () => {
    const envelope = { data: { posts: [] }, meta: { nextCursor: null, hasMore: false } };
    mockBackend({ 'GET /posts?limit=20': () => envelope });
    expect((await GET(pageRequest('/api/posts', {}, null))).status).toBe(200);
  });
});
