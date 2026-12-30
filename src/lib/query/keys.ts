/**
 * Query keys by domain (ADR-0002). Components never write keys by hand: they
 * use the hooks in `src/services/queries/`.
 */
export type CatalogKind = 'missionaryAgencies' | 'faithCommunities';

export const queryKeys = {
  posts: () => ['posts'] as const,
  postFeed: (ownerId: string, missionaryId?: string) =>
    ['posts', ownerId, missionaryId ?? 'general'] as const,
  usernameAvailability: (username: string) => ['username-availability', username] as const,
  /** Every search of one catalog (to invalidate after creating an item). */
  catalogSearches: (kind: CatalogKind) => ['catalog-search', kind] as const,
  /** One page of a catalog search, by normalized term. */
  catalogSearch: (kind: CatalogKind, term: string) => ['catalog-search', kind, term] as const,
  /** A missionary's public posts, per viewer (a member also gets `isLiked`). */
  publicPosts: (username: string, viewer: string) => ['public-posts', username, viewer] as const,
  /** Whether the viewer follows one user (per account: cleared on logout). */
  followState: (userId: string) => ['follow-state', userId] as const,
  /** Missionaries waiting for approval (cleared when the administrator leaves). */
  pendingMissionaries: () => ['pending-missionaries'] as const,
};
