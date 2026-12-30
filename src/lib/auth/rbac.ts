import type { BackendRole } from '@/types/backend';

/**
 * Role-based access for the frontend routes. The backend still authorizes every
 * API call; this keeps people out of screens their role cannot use.
 *
 * Deny by default: a path is public only when {@link PUBLIC_ROUTES} lists it
 * (RF 1.4: read-only pages open to visitors). Everything else needs an account:
 *
 * - MISSIONARY: the missionary area (`/profile/**`);
 * - SUPPORTER: the supporter area (`/profile/supporter/**`);
 * - ADMIN: the admin area (`/admin/**`, RF 17.2);
 * - any logged-in role: every other path (`member`), so a new page is never
 *   public by accident and a visitor cannot tell a private page from a missing one.
 */
export type AccessArea = 'public' | 'member' | 'missionary' | 'supporter' | 'admin';

export type AccessDecision = { allow: true } | { allow: false; redirectTo: string };

const AREA_ROLE: Record<'missionary' | 'supporter' | 'admin', BackendRole> = {
  missionary: 'MISSIONARY',
  supporter: 'SUPPORTER',
  admin: 'ADMIN',
};

const HOME_BY_ROLE: Record<BackendRole, string> = {
  MISSIONARY: '/profile',
  SUPPORTER: '/profile/supporter',
  ADMIN: '/admin',
};

/** Where a browser with sessions that cannot be told apart is cleaned (ADR-0010). */
export const SESSION_CONFLICT_PATH = '/auth/session-conflict';

/**
 * Pages anyone may read (RF 1.4). `/*` opens everything under a prefix; any
 * other entry is that exact path. Adding a page here is a product decision:
 * it makes the page public.
 */
export const PUBLIC_ROUTES = [
  '/',
  '/login',
  '/forgot-password',
  '/reset-password',
  '/select-role',
  '/register/*',
  '/explore',
  '/user/*',
  '/campaign/*',
  '/bring-mission-app-to-your-church',
  '/missionary-council',
  SESSION_CONFLICT_PATH,
] as const;

/**
 * Folders of `public/`. The proxy matcher skips most files by extension, but
 * not every spelling (`logo_light.PNG`), so the folders are public as well.
 */
const STATIC_FOLDERS = ['/logos/*', '/icons/*', '/images/*', '/landing-page/*'] as const;

const isUnder = (pathname: string, prefix: string) =>
  pathname === prefix || pathname.startsWith(`${prefix}/`);

function matches(pathname: string, route: string): boolean {
  return route.endsWith('/*') ? isUnder(pathname, route.slice(0, -2)) : pathname === route;
}

function isPublic(pathname: string): boolean {
  return [...PUBLIC_ROUTES, ...STATIC_FOLDERS].some((route) => matches(pathname, route));
}

/** Home of a logged-in role; the landing page for visitors or an unknown role. */
export function homePathForRole(role: BackendRole | null | undefined): string {
  return role ? HOME_BY_ROLE[role] : '/';
}

/** Which area a path belongs to: public only when listed, `member` when unknown. */
export function accessAreaFor(pathname: string): AccessArea {
  if (isUnder(pathname, '/admin')) return 'admin';
  if (isUnder(pathname, '/profile/supporter')) return 'supporter';
  if (isUnder(pathname, '/profile')) return 'missionary';
  return isPublic(pathname) ? 'public' : 'member';
}

export function canAccess(role: BackendRole | null | undefined, area: AccessArea): boolean {
  if (area === 'public') return true;
  if (area === 'member') return Boolean(role);
  return role === AREA_ROLE[area];
}

/** The admin UI can be previewed without logging in, only in local development. */
export function isAdminPreview(): boolean {
  return (
    process.env.NODE_ENV === 'development' && process.env.NEXT_PUBLIC_ADMIN_UI_PREVIEW === 'true'
  );
}

/**
 * Decides whether a role may open a path. Visitors are sent to login (keeping
 * the path in `next`); a logged-in role outside its area goes to its own home.
 */
export function accessDecision(
  role: BackendRole | null | undefined,
  pathname: string,
  search = ''
): AccessDecision {
  const area = accessAreaFor(pathname);

  if (area === 'admin' && isAdminPreview()) {
    return { allow: true };
  }

  if (canAccess(role, area)) return { allow: true };

  if (!role) {
    return {
      allow: false,
      redirectTo: `/login?next=${encodeURIComponent(pathname + search)}`,
    };
  }

  return { allow: false, redirectTo: homePathForRole(role) };
}
