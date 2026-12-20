'use server';

import { backendFetch } from '@/lib/api/backend';
import { parseInput, runWithSession } from '@/lib/server/action';
import { expireOwnPublicProfile } from '@/lib/server/profileCache';
import {
  createPostSchema,
  likeResponseSchema,
  updatePostSchema,
  postIdSchema,
  postResponseSchema,
} from '@/schemas/post.schema';

export async function createPostAction(input: unknown) {
  const parsed = parseInput(createPostSchema, input, 'Revise os campos da postagem');
  if (!parsed.ok) return parsed;
  return runWithSession(
    'actions/posts/create',
    'Não foi possível publicar',
    async (accessToken) => {
      const result = await backendFetch('/posts', {
        method: 'POST',
        body: parsed.data,
        accessToken,
      });
      const post = postResponseSchema.parse(result).data.post;
      await expireOwnPublicProfile(accessToken);
      return post;
    }
  );
}
export async function updatePostAction(id: string, input: unknown) {
  const postId = parseInput(postIdSchema, id, 'Postagem inválida');
  if (!postId.ok) return postId;
  const parsed = parseInput(updatePostSchema, input, 'Revise os campos da postagem');
  if (!parsed.ok) return parsed;
  return runWithSession(
    'actions/posts/update',
    'Não foi possível salvar a postagem',
    async (accessToken) => {
      const result = await backendFetch(`/posts/${postId.data}`, {
        method: 'PATCH',
        body: parsed.data,
        accessToken,
      });
      const post = postResponseSchema.parse(result).data.post;
      await expireOwnPublicProfile(accessToken);
      return post;
    }
  );
}
export async function deletePostAction(id: string) {
  const parsed = parseInput(postIdSchema, id, 'Postagem inválida');
  if (!parsed.ok) return parsed;
  return runWithSession(
    'actions/posts/delete',
    'Não foi possível excluir a postagem',
    async (accessToken) => {
      await backendFetch(`/posts/${parsed.data}`, { method: 'DELETE', accessToken });
      await expireOwnPublicProfile(accessToken);
      return { id: parsed.data };
    }
  );
}

/** Likes (`true`) or unlikes a post (RF 1.4.1: members only); resolves to the new state. */
async function setPostLike(id: string, like: boolean) {
  const parsed = parseInput(postIdSchema, id, 'Postagem inválida');
  if (!parsed.ok) return parsed;
  return runWithSession(
    like ? 'actions/posts/like' : 'actions/posts/unlike',
    like ? 'Não foi possível curtir' : 'Não foi possível descurtir',
    async (accessToken) => {
      const result = await backendFetch(`/posts/${parsed.data}/like`, {
        method: like ? 'POST' : 'DELETE',
        accessToken,
      });
      return likeResponseSchema.parse(result).data.like;
    }
  );
}

export async function likePostAction(id: string) {
  return setPostLike(id, true);
}

export async function unlikePostAction(id: string) {
  return setPostLike(id, false);
}
