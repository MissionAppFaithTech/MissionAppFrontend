'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/query/keys';
import type { FollowState } from '@/schemas/follow.schema';
import { getFollowState, setFollowing } from '@/services/follow.service';

/** Whether the logged-in viewer follows `userId`; off for visitors. */
export function useFollowState(userId: string, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.followState(userId),
    queryFn: () => getFollowState(userId),
    enabled,
  });
}

/**
 * Follow/unfollow with the button flipping at once (NF 3.1); a failure puts the
 * previous state back. Resolves to the state the backend confirmed.
 */
export function useSetFollowing(userId: string) {
  const queryClient = useQueryClient();
  const key = queryKeys.followState(userId);

  return useMutation({
    mutationFn: (follow: boolean) => setFollowing(userId, follow),
    onMutate: async (follow) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<FollowState>(key);
      queryClient.setQueryData<FollowState>(key, {
        following: follow,
        followersCount: Math.max(0, (previous?.followersCount ?? 0) + (follow ? 1 : -1)),
      });
      return { previous };
    },
    onError: (_error, _follow, context) => {
      queryClient.setQueryData(key, context?.previous);
    },
    onSuccess: (state) => {
      queryClient.setQueryData(key, state);
    },
  });
}
