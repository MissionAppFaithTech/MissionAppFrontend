import { revalidateTag } from 'next/cache';
import { backendFetch, type SessionCredentials } from '@/lib/api/backend';
import { catalogTag, profileTag } from '@/lib/cache/tags';
import type { CatalogKind } from '@/lib/query/keys';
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
 * After the owner changes something shown on their public profile: the next visitor reads it
 * fresh. `expire: 0` never serves the stale copy.
 */
export async function expirePublicProfile(session: SessionCredentials): Promise<void> {
  expireProfileOf(await ownerUsername(session));
}

/** {@link expirePublicProfile} for an account that may no longer answer. */
export function expireProfileOf(username: string | undefined): void {
  if (username) revalidateTag(profileTag(username), { expire: 0 });
}

/** The next search must find what was just registered (cached search, backend ADR-0041). */
export function expireCatalog(kind: CatalogKind): void {
  revalidateTag(catalogTag(kind), { expire: 0 });
}
