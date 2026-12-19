import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from './route';
import { GET as show } from './[id]/route';
import { clearRefreshCache } from '@/lib/api/bff';
import { backendMock, mockBackend, resetActionHarness, setSession } from '@/test/actionHarness';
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
  it('rejects invalid pagination and unauthenticated reads', async () => {
    expect((await GET(new Request('http://localhost/api/posts?limit=21'))).status).toBe(422);
    setSession();
    expect((await GET(new Request('http://localhost/api/posts'))).status).toBe(401);
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });
});
