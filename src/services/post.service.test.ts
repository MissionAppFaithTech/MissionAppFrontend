import { beforeEach, describe, expect, it, vi } from 'vitest';
import { completeMediaUploadAction, requestPostImageUploadAction } from '@/app/actions/media';
import { createPostAction, deletePostAction, updatePostAction } from '@/app/actions/posts';
import {
  createPost,
  deletePost,
  getPost,
  listPosts,
  updatePost,
  uploadPostImage,
  type PostUploadProgress,
} from './post.service';
import { IMAGE_ID, MISSIONARY_ID, POST_ID, postFixture } from '@/test/posts';
vi.mock('@/app/actions/media', () => ({
  completeMediaUploadAction: vi.fn(),
  requestPostImageUploadAction: vi.fn(),
}));
vi.mock('@/app/actions/posts', () => ({
  createPostAction: vi.fn(),
  updatePostAction: vi.fn(),
  deletePostAction: vi.fn(),
}));
const file = new File(['png'], 'foto.png', { type: 'image/png' });
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }));
  vi.mocked(requestPostImageUploadAction).mockResolvedValue({
    ok: true,
    data: {
      mediaAsset: { id: IMAGE_ID },
      upload: {
        method: 'PUT',
        url: 'https://storage.test/signed',
        headers: { 'Content-Type': 'image/png', 'Content-Length': '3' },
      },
    },
  });
  vi.mocked(completeMediaUploadAction).mockResolvedValue({ ok: true, data: { id: IMAGE_ID } });
});
describe('post image upload', () => {
  it('sends bytes directly, then confirms, and never resends a confirmed asset', async () => {
    const progress: PostUploadProgress = {};
    expect(await uploadPostImage(file, progress)).toBe(IMAGE_ID);
    expect(fetch).toHaveBeenCalledWith('https://storage.test/signed', {
      method: 'PUT',
      headers: { 'Content-Type': 'image/png' },
      body: file,
      credentials: 'omit',
    });
    expect(completeMediaUploadAction).toHaveBeenCalledWith(null, IMAGE_ID);
    await uploadPostImage(file, progress);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(completeMediaUploadAction).toHaveBeenCalledTimes(1);
  });
  it('does not confirm a failed PUT', async () => {
    vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 503 }));
    await expect(uploadPostImage(file, {})).rejects.toMatchObject({ status: 503 });
    expect(completeMediaUploadAction).not.toHaveBeenCalled();
  });
  it('retries completion without re-uploading bytes', async () => {
    const progress = {};
    vi.mocked(completeMediaUploadAction).mockResolvedValueOnce({
      ok: false,
      status: 503,
      message: 'Tente novamente',
    });
    await expect(uploadPostImage(file, progress)).rejects.toThrow('Tente novamente');
    await uploadPostImage(file, progress);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(completeMediaUploadAction).toHaveBeenCalledTimes(2);
  });
});
function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}
describe('post reads', () => {
  it('lists the posts of a missionary with the cursor and the default page size', async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse({ data: { posts: [postFixture] }, meta: { nextCursor: 'c2', hasMore: true } })
    );
    await expect(listPosts({ missionaryId: MISSIONARY_ID, cursor: 'c1' })).resolves.toEqual({
      data: { posts: [postFixture] },
      meta: { nextCursor: 'c2', hasMore: true },
    });
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe(
      `/api/posts?missionaryId=${MISSIONARY_ID}&cursor=c1&limit=20`
    );
  });
  it('lists the feed with only the page size when no filter is given', async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse({ data: { posts: [] }, meta: { nextCursor: null, hasMore: false } })
    );
    await listPosts({ missionaryId: undefined, cursor: undefined });
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe('/api/posts?limit=20');
  });
  it('rejects a list answer that does not match the contract', async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse({ data: {} }));
    await expect(listPosts()).rejects.toThrow();
  });
  it('loads a single post by id', async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse({ data: { post: postFixture } }));
    await expect(getPost(POST_ID)).resolves.toEqual(postFixture);
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe(`/api/posts/${POST_ID}`);
  });
  it('passes on the fallback message when the post cannot be loaded', async () => {
    vi.mocked(fetch).mockResolvedValue(new Response('down', { status: 500 }));
    await expect(getPost(POST_ID)).rejects.toThrow('Não foi possível carregar a postagem');
  });
  it('refuses an invalid id before calling the BFF', async () => {
    await expect(getPost('not-a-uuid')).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });
});
describe('post mutations', () => {
  it('creates a post with the trimmed caption', async () => {
    vi.mocked(createPostAction).mockResolvedValue({ ok: true, data: postFixture });
    await expect(createPost({ content: '  Notícias do campo  ' })).resolves.toEqual(postFixture);
    expect(createPostAction).toHaveBeenCalledWith(null, { content: 'Notícias do campo' });
  });
  it('updates a post and may clear its highlight link', async () => {
    vi.mocked(updatePostAction).mockResolvedValue({ ok: true, data: postFixture });
    await updatePost(POST_ID, { highlightLink: null });
    expect(updatePostAction).toHaveBeenCalledWith(null, POST_ID, { highlightLink: null });
  });
  it('deletes a post by id and passes on a failure message', async () => {
    vi.mocked(deletePostAction).mockResolvedValue({
      ok: false,
      status: 403,
      message: 'Você não pode excluir esta postagem.',
    });
    await expect(deletePost(POST_ID)).rejects.toMatchObject({
      status: 403,
      message: 'Você não pode excluir esta postagem.',
    });
    expect(deletePostAction).toHaveBeenCalledWith(null, POST_ID);
  });
});
