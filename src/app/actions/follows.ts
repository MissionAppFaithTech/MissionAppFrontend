'use server';

import { backendFetch } from '@/lib/api/backend';
import { parseInput, runWithSession } from '@/lib/server/action';
import { followResponseSchema, userIdSchema } from '@/schemas/follow.schema';

/** Follows or unfollows a missionary (RF 5.2.1, RF 4.4.1); the backend checks who may. */
async function setFollowing(id: string, follow: boolean) {
  const userId = parseInput(userIdSchema, id, 'Usuário inválido');
  if (!userId.ok) return userId;
  return runWithSession(
    follow ? 'actions/follows/follow' : 'actions/follows/unfollow',
    follow ? 'Não foi possível seguir' : 'Não foi possível deixar de seguir',
    async (accessToken) => {
      const result = await backendFetch(`/users/${userId.data}/follow`, {
        method: follow ? 'POST' : 'DELETE',
        accessToken,
      });
      return followResponseSchema.parse(result).data.follow;
    }
  );
}

export async function followUserAction(id: string) {
  return setFollowing(id, true);
}

export async function unfollowUserAction(id: string) {
  return setFollowing(id, false);
}
