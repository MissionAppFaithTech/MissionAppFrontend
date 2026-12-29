import { likePostAction, unlikePostAction } from '@/app/actions/posts';
import { callAction } from '@/lib/api/callAction';
import { bffRequest } from '@/lib/api/client';
import { callSigned } from '@/lib/api/signedCall';
import {
  completeMediaUpload,
  requestMediaUpload,
  uploadMediaFile,
} from '@/services/mediaUpload.service';
import {
  createPostSchema,
  updatePostSchema,
  postIdSchema,
  postListSchema,
  postsResponseSchema,
  postResponseSchema,
  postUploadSchema,
  type CreatePostInput,
  type UpdatePostInput,
  type Post,
  type PostListInput,
} from '@/schemas/post.schema';

export async function listPosts(input: PostListInput = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(postListSchema.parse(input)))
    if (value !== undefined) params.set(key, String(value));
  return postsResponseSchema.parse(
    await bffRequest(`/api/posts?${params}`, {
      fallbackMessage: 'Não foi possível carregar as postagens',
    })
  );
}
export async function getPost(id: string) {
  return postResponseSchema.parse(
    await bffRequest(`/api/posts/${postIdSchema.parse(id)}`, {
      fallbackMessage: 'Não foi possível carregar a postagem',
    })
  ).data.post;
}
export const createPost = (input: CreatePostInput) =>
  callSigned<Post>('/api/posts', createPostSchema.parse(input), 'Não foi possível publicar');
export const updatePost = (id: string, input: UpdatePostInput) =>
  callSigned<Post>(
    `/api/posts/${postIdSchema.parse(id)}`,
    updatePostSchema.parse(input),
    'Não foi possível salvar a postagem',
    { method: 'PATCH' }
  );
/** Likes (`true`) or unlikes a post; resolves to the new state. */
export const setPostLike = (id: string, like: boolean) => {
  const postId = postIdSchema.parse(id);
  return callAction((contextId) =>
    like ? likePostAction(contextId, postId) : unlikePostAction(contextId, postId)
  );
};
export const deletePost = (id: string) =>
  callSigned<{ id: string }>(
    `/api/posts/${postIdSchema.parse(id)}`,
    {},
    'Não foi possível excluir a postagem',
    { method: 'DELETE' }
  );

/** Keep this progress on retry: a confirmed asset must never be uploaded again. */
export type PostUploadProgress = { assetId?: string; uploaded?: boolean; confirmed?: boolean };
export async function uploadPostImage(file: File, progress: PostUploadProgress) {
  const input = postUploadSchema.parse({ mimeType: file.type, fileSizeBytes: file.size });
  if (!progress.uploaded) {
    const ticket = await requestMediaUpload('POST_IMAGE', input);
    await uploadMediaFile(file, ticket);
    progress.assetId = ticket.mediaAsset.id;
    progress.uploaded = true;
  }
  if (!progress.confirmed) {
    await completeMediaUpload(progress.assetId!);
    progress.confirmed = true;
  }
  return progress.assetId!;
}
