import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cacheLife, cacheTag } from 'next/cache';
import { publicBackendFetch } from '@/lib/api/public';
import { postFixture } from '@/test/posts';
import { getPublicPosts } from './publicPosts';

vi.mock('next/cache', () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));
vi.mock('@/lib/api/public', () => ({ publicBackendFetch: vi.fn() }));

const page = {
  data: { posts: [{ ...postFixture, likesCount: 4, isLiked: false }] },
  meta: { nextCursor: 'next', hasMore: true },
};

describe('getPublicPosts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('reads the first page anonymously by lowercase username', async () => {
    vi.mocked(publicBackendFetch).mockResolvedValue(page);

    await expect(getPublicPosts(' Samuel_M ')).resolves.toEqual(page);
    expect(publicBackendFetch).toHaveBeenCalledWith('/posts?username=samuel_m&limit=20');
  });

  it('caches with the public profile, so the owner changing a post expires it', async () => {
    vi.mocked(publicBackendFetch).mockResolvedValue(page);
    await getPublicPosts('Samuel_M');
    expect(cacheTag).toHaveBeenCalledWith('profile:samuel_m');
    expect(cacheLife).toHaveBeenCalledWith('public');
  });

  it('answers an empty page for a username the backend could never have', async () => {
    await expect(getPublicPosts('../admin')).resolves.toEqual({
      data: { posts: [] },
      meta: { nextCursor: null, hasMore: false },
    });
    expect(publicBackendFetch).not.toHaveBeenCalled();
  });

  it('answers null when the read fails, so the rest of the profile still renders', async () => {
    vi.mocked(publicBackendFetch).mockRejectedValue(new Error('down'));
    await expect(getPublicPosts('samuel_m')).resolves.toBeNull();
  });
});
