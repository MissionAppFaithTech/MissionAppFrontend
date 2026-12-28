'use client';

import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import { queryKeys } from '@/lib/query/keys';
import type { Post, PostsPage } from '@/schemas/post.schema';
import { listPosts, setPostLike } from '@/services/post.service';

type PostsData = InfiniteData<PostsPage, string | undefined>;

/**
 * A missionary's posts on their public profile (RF 1.4). The visitor starts
 * from the page the server rendered; a member reads again with their session,
 * so each post says whether they liked it. `viewer` is `null` while the
 * session streams in: the server page shows meanwhile.
 */
export function usePublicPosts(
  username: string,
  initialPage: PostsPage | null,
  viewer: string | null
) {
  // A visitor, or anyone while the session streams in, starts from the server page.
  const fromServer = viewer === null || viewer === 'anonymous';
  return useInfiniteQuery({
    queryKey: queryKeys.publicPosts(username, viewer ?? 'anonymous'),
    queryFn: ({ pageParam }) => listPosts({ username, cursor: pageParam, limit: 20 }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) =>
      last.meta.hasMore ? (last.meta.nextCursor ?? undefined) : undefined,
    initialData:
      fromServer && initialPage ? { pages: [initialPage], pageParams: [undefined] } : undefined,
    enabled: viewer !== null,
    // The server page is fresh enough: a visitor's view is not read twice on load.
    staleTime: 60_000,
  });
}

function withPost(data: PostsData | undefined, id: string, change: (post: Post) => Post) {
  if (!data) return data;
  return {
    ...data,
    pages: data.pages.map((page) => ({
      ...page,
      data: { posts: page.data.posts.map((post) => (post.id === id ? change(post) : post)) },
    })),
  };
}

/**
 * Like/unlike with the heart and count changing at once (NF 3.1); a failure
 * puts them back, a success applies the backend's count.
 */
export function useSetPostLike(username: string, viewer: string) {
  const queryClient = useQueryClient();
  const key = queryKeys.publicPosts(username, viewer);

  return useMutation({
    mutationFn: ({ id, like }: { id: string; like: boolean }) => setPostLike(id, like),
    onMutate: async ({ id, like }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<PostsData>(key);
      queryClient.setQueryData<PostsData>(key, (data) =>
        withPost(data, id, (post) => ({
          ...post,
          isLiked: like,
          likesCount: Math.max(0, post.likesCount + (like ? 1 : -1)),
        }))
      );
      return { previous };
    },
    onError: (_error, _vars, context) => {
      queryClient.setQueryData(key, context?.previous);
    },
    onSuccess: (state, { id }) => {
      queryClient.setQueryData<PostsData>(key, (data) =>
        withPost(data, id, (post) => ({
          ...post,
          isLiked: state.liked,
          likesCount: state.likesCount,
        }))
      );
    },
    onSettled: () => {
      // `onMutate` cancelled the member's first read: without it there is nothing to update.
      if (!queryClient.getQueryData(key)) return queryClient.invalidateQueries({ queryKey: key });
    },
  });
}
