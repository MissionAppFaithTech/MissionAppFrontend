import { refresh, revalidateTag, updateTag } from 'next/cache';
import { backendFetch, type SessionCredentials } from '@/lib/api/backend';
import { profileTag } from '@/lib/cache/tags';
import type { BackendUser } from '@/types/backend';

/** The logged-in user's username, to find their public profile cache entry. */
export async function ownerUsername(session: SessionCredentials): Promise<string | undefined> {
  try {
    const result = await backendFetch<{ data: { user: Pick<BackendUser, 'username'> } }>(
      '/account/profile',
      { session }
    );
    return result.data.user.username;
  } catch (error) {
    // The save already happened: a stale public page for a few minutes is the worst case.
    console.error('[profile cache] username lookup failed', error);
    return undefined;
  }
}

/**
 * After the owner saves public profile data: expires the public profile cache
 * (ADR-0004) and re-renders the current page with the saved data, in the same
 * response (ADR-0006). Server Actions only.
 */
export function showSavedProfile(...usernames: Array<string | undefined>) {
  for (const username of new Set(usernames)) {
    if (username) updateTag(profileTag(username));
  }
  refresh();
}

/**
 * After the owner changes something shown on their public profile from a Route
 * Handler (the impact project editor): expires the public profile cache so the
 * next visitor reads it fresh. `updateTag` only works in Server Actions, hence
 * `revalidateTag` with `expire: 0`, which never serves the stale copy.
 */
export async function expirePublicProfile(session: SessionCredentials): Promise<void> {
  expireProfileOf(await ownerUsername(session));
}

/** {@link expirePublicProfile} for an account that may no longer answer. */
export function expireProfileOf(username: string | undefined): void {
  if (username) revalidateTag(profileTag(username), { expire: 0 });
}

/**
 * After the owner changes something shown on their public profile from a
 * Server Action (a post): expires the public profile cache so the next visitor
 * reads it fresh. Unlike {@link showSavedProfile}, the current page is not
 * re-rendered: the caller's client cache already shows the change.
 */
export async function expireOwnPublicProfile(session: SessionCredentials): Promise<void> {
  const username = await ownerUsername(session);
  if (username) updateTag(profileTag(username));
}
