import { followUserAction, unfollowUserAction } from '@/app/actions/follows';
import { callAction } from '@/lib/api/callAction';
import { bffRequest } from '@/lib/api/client';
import { followResponseSchema, userIdSchema, type FollowState } from '@/schemas/follow.schema';

export async function getFollowState(userId: string): Promise<FollowState> {
  return followResponseSchema.parse(
    await bffRequest(`/api/users/${userIdSchema.parse(userId)}/follow`, {
      fallbackMessage: 'Não foi possível carregar se você segue este perfil',
    })
  ).data.follow;
}

/** Follows (`true`) or unfollows (`false`); resolves to the new state. */
export function setFollowing(userId: string, follow: boolean): Promise<FollowState> {
  const id = userIdSchema.parse(userId);
  return callAction((contextId) =>
    follow ? followUserAction(contextId, id) : unfollowUserAction(contextId, id)
  );
}
