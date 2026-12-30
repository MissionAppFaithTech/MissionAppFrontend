'use client';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/query/keys';
import { approveMissionary, listPendingMissionaries } from '@/services/admin.service';

export function usePendingMissionaries() {
  return useInfiniteQuery({
    queryKey: queryKeys.pendingMissionaries(),
    queryFn: ({ pageParam }) => listPendingMissionaries(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) =>
      last.meta.hasMore ? (last.meta.nextCursor ?? undefined) : undefined,
  });
}

/** Approves one missionary, and then reads again who still waits. */
export function useApproveMissionary() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { missionaryId: string; currentPassword: string }) =>
      approveMissionary(input.missionaryId, input.currentPassword),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.pendingMissionaries() }),
  });
}
