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

export async function createPostAction(contextId: string | null, input: unknown) {
  const parsed = parseInput(createPostSchema, input, 'Revise os campos da postagem');
  if (!parsed.ok) return parsed;
  return runWithSession(
    contextId,
    'actions/posts/create',
    'Não foi possível publicar',
    async (session) => {
      const result = await backendFetch('/posts', {
        method: 'POST',
        body: parsed.data,
        session,
      });
      const post = postResponseSchema.parse(result).data.post;
      await expireOwnPublicProfile(session);
      return post;
    }
  );
}
export async function updatePostAction(contextId: string | null, id: string, input: unknown) {
  const postId = parseInput(postIdSchema, id, 'Postagem inválida');
  if (!postId.ok) return postId;
  const parsed = parseInput(updatePostSchema, input, 'Revise os campos da postagem');
  if (!parsed.ok) return parsed;
  return runWithSession(
    contextId,
    'actions/posts/update',
    'Não foi possível salvar a postagem',
    async (session) => {
      const result = await backendFetch(`/posts/${postId.data}`, {
        method: 'PATCH',
        body: parsed.data,
        session,
      });
      const post = postResponseSchema.parse(result).data.post;
      await expireOwnPublicProfile(session);
      return post;
    }
  );
}
export async function deletePostAction(contextId: string | null, id: string) {
  const parsed = parseInput(postIdSchema, id, 'Postagem inválida');
  if (!parsed.ok) return parsed;
  return runWithSession(
    contextId,
    'actions/posts/delete',
    'Não foi possível excluir a postagem',
    async (session) => {
      await backendFetch(`/posts/${parsed.data}`, { method: 'DELETE', session });
      await expireOwnPublicProfile(session);
      return { id: parsed.data };
    }
  );
}

/** Likes (`true`) or unlikes a post (RF 1.4.1: members only); resolves to the new state. */
async function setPostLike(contextId: string | null, id: string, like: boolean) {
  const parsed = parseInput(postIdSchema, id, 'Postagem inválida');
  if (!parsed.ok) return parsed;
  return runWithSession(
    contextId,
    like ? 'actions/posts/like' : 'actions/posts/unlike',
    like ? 'Não foi possível curtir' : 'Não foi possível descurtir',
    async (session) => {
      const result = await backendFetch(`/posts/${parsed.data}/like`, {
        method: like ? 'POST' : 'DELETE',
        session,
      });
      return likeResponseSchema.parse(result).data.like;
    }
  );
}

export async function likePostAction(contextId: string | null, id: string) {
  return setPostLike(contextId, id, true);
}

export async function unlikePostAction(contextId: string | null, id: string) {
  return setPostLike(contextId, id, false);
}
