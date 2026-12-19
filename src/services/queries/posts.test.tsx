import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryWrapper, createTestQueryClient } from '@/test/query';
import { MISSIONARY_ID, IMAGE_ID, postFixture } from '@/test/posts';
import { queryKeys } from '@/lib/query/keys';
import { listPosts } from '@/services/post.service';
import { usePosts } from './posts';
vi.mock('@/services/post.service', () => ({ listPosts: vi.fn() }));

it('refreshes processing images even after many previous updates of the same feed', async () => {
  const client = createTestQueryClient();
  const page = { data: { posts: [postFixture] }, meta: { hasMore: false, nextCursor: null } };
  for (let i = 0; i < 21; i++)
    client.setQueryData(queryKeys.postFeed(MISSIONARY_ID, MISSIONARY_ID), {
      pages: [page],
      pageParams: [undefined],
    });
  const processing = {
    ...postFixture,
    images: [
      {
        id: IMAGE_ID,
        imageAssetId: IMAGE_ID,
        order: 0,
        createdAt: postFixture.createdAt,
        image: { id: IMAGE_ID, status: 'PROCESSING' as const, url: null },
      },
    ],
  };
  const ready = {
    ...processing,
    images: [
      {
        ...processing.images[0],
        image: { id: IMAGE_ID, status: 'READY' as const, url: 'https://storage.test/image.webp' },
      },
    ],
  };
  vi.mocked(listPosts)
    .mockResolvedValueOnce({ ...page, data: { posts: [processing] } })
    .mockResolvedValue({ ...page, data: { posts: [ready] } });
  const { result, unmount } = renderHook(() => usePosts(MISSIONARY_ID, MISSIONARY_ID), {
    wrapper: createQueryWrapper(client),
  });
  await waitFor(() =>
    expect(result.current.data?.pages[0].data.posts[0].images[0]?.image.status).toBe('PROCESSING')
  );
  await waitFor(
    () => expect(result.current.data?.pages[0].data.posts[0].images[0]?.image.status).toBe('READY'),
    { timeout: 5000 }
  );
  unmount();
});

const mockedList = vi.mocked(listPosts);

function page(nextCursor: string | null, hasMore: boolean) {
  return { data: { posts: [postFixture] }, meta: { nextCursor, hasMore } };
}

describe('usePosts', () => {
  beforeEach(() => {
    mockedList.mockReset();
  });

  it('loads the first page and follows the cursor to the next one', async () => {
    mockedList.mockResolvedValueOnce(page('c2', true)).mockResolvedValueOnce(page(null, false));
    const { result } = renderHook(() => usePosts('owner-1', MISSIONARY_ID), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => expect(result.current.hasNextPage).toBe(true));
    expect(mockedList).toHaveBeenCalledWith({
      missionaryId: MISSIONARY_ID,
      cursor: undefined,
      limit: 20,
    });

    await act(() => result.current.fetchNextPage());

    expect(mockedList).toHaveBeenLastCalledWith({
      missionaryId: MISSIONARY_ID,
      cursor: 'c2',
      limit: 20,
    });
    await waitFor(() => expect(result.current.data?.pages).toHaveLength(2));
    expect(result.current.hasNextPage).toBe(false);
  });

  it('stops paging when the backend has more but sends no cursor', async () => {
    mockedList.mockResolvedValue(page(null, true));
    const { result } = renderHook(() => usePosts('owner-1'), { wrapper: createQueryWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.hasNextPage).toBe(false);
  });

  it('waits for an owner before asking for posts', () => {
    const { result } = renderHook(() => usePosts(''), { wrapper: createQueryWrapper() });

    expect(result.current.fetchStatus).toBe('idle');
    expect(mockedList).not.toHaveBeenCalled();
  });
});
