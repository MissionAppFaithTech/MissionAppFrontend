import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CONTEXT,
  ON_SESSION,
  backendError,
  backendMock,
  cacheMock,
  mockBackend,
  resetActionHarness,
  signOut,
} from '@/test/actionHarness';
import { POST_ID, IMAGE_ID, postFixture } from '@/test/posts';
import {
  createPostAction,
  updatePostAction,
  deletePostAction,
  likePostAction,
  unlikePostAction,
} from './posts';
import { requestPostImageUploadAction } from './media';
vi.mock('next/headers', async () => (await import('@/test/actionHarness')).headersMock);
vi.mock('@/lib/api/backend', async () => (await import('@/test/actionHarness')).backendMock);
vi.mock('next/cache', async () => (await import('@/test/actionHarness')).cacheMock);
beforeEach(() => {
  resetActionHarness();
  cacheMock.updateTag.mockClear();
});
const OWNER = { 'GET /account/profile': () => ({ data: { user: { username: 'samuel_m' } } }) };
/** The calls to the posts API, without the owner lookups that expire the public profile. */
const postCalls = () =>
  backendMock.backendFetch.mock.calls.filter(([path]) => String(path).startsWith('/posts'));
describe('post Server Actions', () => {
  it('sends authenticated CRUD to the exact endpoints and parses the real envelope', async () => {
    mockBackend({
      ...OWNER,
      'POST /posts': () => ({ data: { post: postFixture } }),
      [`PATCH /posts/${POST_ID}`]: () => ({ data: { post: postFixture } }),
      [`DELETE /posts/${POST_ID}`]: () => ({ message: 'ok' }),
    });
    expect(
      (await createPostAction(CONTEXT, { content: 'caption', imageAssetIds: [IMAGE_ID] })).ok
    ).toBe(true);
    await updatePostAction(CONTEXT, POST_ID, {
      content: 'edited',
      imageAssetIds: [],
      highlightLink: null,
    });
    await deletePostAction(CONTEXT, POST_ID);
    expect(postCalls()).toEqual([
      [
        '/posts',
        {
          method: 'POST',
          session: ON_SESSION,
          body: { content: 'caption', imageAssetIds: [IMAGE_ID] },
        },
      ],
      [
        `/posts/${POST_ID}`,
        {
          method: 'PATCH',
          session: ON_SESSION,
          body: { content: 'edited', imageAssetIds: [], highlightLink: null },
        },
      ],
      [`/posts/${POST_ID}`, { method: 'DELETE', session: ON_SESSION }],
    ]);
  });
  it("expires the owner's public profile after every change, so visitors see it", async () => {
    mockBackend({
      ...OWNER,
      'POST /posts': () => ({ data: { post: postFixture } }),
      [`PATCH /posts/${POST_ID}`]: () => ({ data: { post: postFixture } }),
      [`DELETE /posts/${POST_ID}`]: () => ({ message: 'ok' }),
    });
    await createPostAction(CONTEXT, { content: 'caption' });
    await updatePostAction(CONTEXT, POST_ID, { content: 'edited' });
    await deletePostAction(CONTEXT, POST_ID);
    expect(cacheMock.updateTag.mock.calls).toEqual([
      ['profile:samuel_m'],
      ['profile:samuel_m'],
      ['profile:samuel_m'],
    ]);
  });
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
  it.each([403, 409, 422])(
    'preserves backend status/code %i without automatic retry',
    async (status) => {
      mockBackend({
        'POST /posts': () => {
          throw backendError(status, {
            code: 'E_POST_IMAGE_LIMIT_REACHED',
            message: 'Limite atingido',
          });
        },
      });
      expect(await createPostAction(CONTEXT, { content: 'caption' })).toMatchObject({
        ok: false,
        status,
        code: 'E_POST_IMAGE_LIMIT_REACHED',
      });
      expect(backendMock.backendFetch).toHaveBeenCalledTimes(1);
    }
  );
  it('validates client-forged data server-side before any backend call', async () => {
    for (const input of [
      { content: '' },
      { content: 'x'.repeat(5001) },
      { content: 'ok', imageAssetIds: [IMAGE_ID, IMAGE_ID] },
      { content: 'ok', imageAssetIds: ['019a0000-0000-4000-8000-000000000003'] },
      { content: 'ok', missionaryId: IMAGE_ID },
    ])
      expect(await createPostAction(CONTEXT, input)).toMatchObject({ ok: false, status: 422 });
    expect(await updatePostAction(CONTEXT, 'invalid', { content: 'ok' })).toMatchObject({
      ok: false,
      status: 422,
    });
    expect(
      await updatePostAction(CONTEXT, POST_ID, { content: 'ok', unknown: true })
    ).toMatchObject({
      ok: false,
      status: 422,
    });
    expect(await deletePostAction(CONTEXT, 'invalid')).toMatchObject({ ok: false, status: 422 });
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });
  it('requires a session for all mutations', async () => {
    signOut();
    for (const result of [
      await createPostAction(CONTEXT, { content: 'ok' }),
      await updatePostAction(CONTEXT, POST_ID, { content: 'ok' }),
      await deletePostAction(CONTEXT, POST_ID),
    ])
      expect(result).toMatchObject({ ok: false, status: 401 });
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });
  it('reserves POST_IMAGE with its own 10 MB validation', async () => {
    mockBackend({
      'POST /media-assets/uploads': () => ({
        data: {
          mediaAsset: { id: IMAGE_ID },
          upload: { method: 'PUT', url: 'https://storage.test/file', headers: {} },
        },
      }),
    });
    expect(
      await requestPostImageUploadAction(CONTEXT, {
        mimeType: 'image/webp',
        fileSizeBytes: 10485760,
      })
    ).toMatchObject({ ok: true });
    expect(backendMock.backendFetch).toHaveBeenCalledWith(
      '/media-assets/uploads',
      expect.objectContaining({
        body: { purpose: 'POST_IMAGE', mimeType: 'image/webp', fileSizeBytes: 10485760 },
      })
    );
    expect(
      await requestPostImageUploadAction(CONTEXT, {
        mimeType: 'image/webp',
        fileSizeBytes: 10485761,
      })
    ).toMatchObject({ ok: false, status: 422 });
  });
});
