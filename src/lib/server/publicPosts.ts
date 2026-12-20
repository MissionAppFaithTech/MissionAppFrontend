import { cacheLife, cacheTag } from 'next/cache';
import { publicBackendFetch } from '@/lib/api/public';
import { profileTag } from '@/lib/cache/tags';
import { postsResponseSchema, usernameFilterSchema, type PostsPage } from '@/schemas/post.schema';

const EMPTY_PAGE: PostsPage = { data: { posts: [] }, meta: { nextCursor: null, hasMore: false } };

/**
 * The first page of a missionary's posts as every visitor sees it (RF 1.4),
 * read anonymously. Cached with the public profile (`profile:<username>`,
 * ADR-0004): the owner's post changes expire it. `null` when the read fails, so
 * the rest of the profile still renders and the tab offers a retry.
 */
export async function getPublicPosts(username: string): Promise<PostsPage | null> {
  'use cache';
  const normalized = username.trim().toLowerCase();
  cacheTag(profileTag(normalized));
  cacheLife('public');

  if (!usernameFilterSchema.safeParse(normalized).success) return EMPTY_PAGE;

  try {
    const query = new URLSearchParams({ username: normalized, limit: '20' });
    return postsResponseSchema.parse(await publicBackendFetch(`/posts?${query}`));
  } catch (error) {
    console.error('[public posts] read failed', error);
    return null;
  }
}
