'use server';

import { backendFetch } from '@/lib/api/backend';
import { parseInput, runWithSession } from '@/lib/server/action';
import { likeResponseSchema, postIdSchema } from '@/schemas/post.schema';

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
