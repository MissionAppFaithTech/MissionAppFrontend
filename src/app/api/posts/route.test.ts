import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from './route';
import { GET as show } from './[id]/route';
import { clearRefreshCache } from '@/lib/api/bff';
import {
  ACCESS,
  backendError,
  backendMock,
  mockBackend,
  resetActionHarness,
  setSession,
} from '@/test/actionHarness';
import { POST_ID, MISSIONARY_ID, postFixture } from '@/test/posts';
vi.mock('next/headers', async () => (await import('@/test/actionHarness')).headersMock);
vi.mock('@/lib/api/backend', async () => (await import('@/test/actionHarness')).backendMock);
beforeEach(() => {
  resetActionHarness();
  clearRefreshCache();
});
describe('post BFF reads', () => {
  it('forwards owner filter/cursor/limit and serializes the real response', async () => {
    const envelope = {
      data: { posts: [postFixture] },
      meta: { nextCursor: 'next', hasMore: true },
    };
    mockBackend({
      [`GET /posts?missionaryId=${MISSIONARY_ID}&cursor=opaque&limit=20`]: () => envelope,
      [`GET /posts/${POST_ID}`]: () => ({ data: { post: postFixture } }),
    });
    expect(
      await (
        await GET(
          new Request(
            `http://localhost/api/posts?missionaryId=${MISSIONARY_ID}&cursor=opaque&limit=20`
          )
        )
      ).json()
    ).toEqual(envelope);
    expect(
      await (
        await show(new Request('http://localhost'), { params: Promise.resolve({ id: POST_ID }) })
      ).json()
    ).toEqual({ data: { post: postFixture } });
  });
  it('asks the backend for the first page of the feed when no filter is given', async () => {
    const envelope = { data: { posts: [] }, meta: { nextCursor: null, hasMore: false } };
    mockBackend({ 'GET /posts?limit=20': () => envelope });
    expect(await (await GET(new Request('http://localhost/api/posts'))).json()).toEqual(envelope);
  });
  it('rejects a post id that is not a uuid without calling the backend', async () => {
    const res = await show(new Request('http://localhost'), {
      params: Promise.resolve({ id: '../admin' }),
    });
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ message: 'Postagem inválida' });
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });
  it('rejects invalid pagination and usernames without calling the backend', async () => {
    expect((await GET(new Request('http://localhost/api/posts?limit=21'))).status).toBe(422);
    expect((await GET(new Request('http://localhost/api/posts?username=Bad-Name'))).status).toBe(
      422
    );
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });

  it("reads a missionary's public posts anonymously for a visitor without auth cookies", async () => {
    setSession();
    const envelope = {
      data: { posts: [{ ...postFixture, likesCount: 3, isLiked: false }] },
      meta: { nextCursor: null, hasMore: false },
    };
    mockBackend({ 'GET /posts?username=samuel_missionary&limit=20': () => envelope });

    const res = await GET(new Request('http://localhost/api/posts?username=samuel_missionary'));

    expect(await res.json()).toEqual(envelope);
    expect(backendMock.backendFetch).toHaveBeenCalledWith(
      '/posts?username=samuel_missionary&limit=20',
      { accessToken: undefined }
    );
  });

  it('answers a backend failure on an anonymous read as a JSON error', async () => {
    setSession();
    mockBackend({
      'GET /posts?username=samuel_missionary&limit=20': () => {
        throw backendError(429, { message: 'Muitas requisições' });
      },
    });
    const res = await GET(new Request('http://localhost/api/posts?username=samuel_missionary'));
    expect(res.status).toBe(429);
  });

  it("sends a member's session along, so the backend says which posts they liked", async () => {
    const envelope = { data: { posts: [] }, meta: { nextCursor: null, hasMore: false } };
    mockBackend({ 'GET /posts?username=samuel_missionary&limit=20': () => envelope });
    await GET(new Request('http://localhost/api/posts?username=samuel_missionary'));
    expect(backendMock.backendFetch).toHaveBeenCalledWith(
      '/posts?username=samuel_missionary&limit=20',
      { accessToken: ACCESS }
    );
  });
});
