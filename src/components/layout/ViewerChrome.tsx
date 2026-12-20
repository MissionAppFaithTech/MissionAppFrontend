import { Suspense } from 'react';
import AppTopNavbar from '@/components/layout/AppTopNavbar';
import MobileNavigationBar from '@/components/layout/MobileNavigationBar';
import VisitorBottomNav from '@/components/layout/VisitorBottomNav';
import VisitorNavbar from '@/components/layout/VisitorNavbar';
import { loadMyProfile } from '@/lib/server/profile';
import { getCurrentUser } from '@/lib/server/session';
import type { BackendRole } from '@/types/backend';

const NAV_ROLE = { MISSIONARY: 'missionary', SUPPORTER: 'supporter', ADMIN: 'admin' } as const;

/** The logged-in role, or `null` for a visitor (or a session whose role cannot be read). */
async function viewerRole(): Promise<BackendRole | null> {
  const session = await getCurrentUser();
  return session.status === 'authenticated' ? session.role : null;
}

export async function SessionNavbar() {
  const role = await viewerRole();
  if (!role) return <VisitorNavbar maxWidth="lg" />;
  const me = await loadMyProfile();
  const profile =
    me.kind === 'ok'
      ? { username: me.profile.username, displayName: me.profile.displayName }
      : undefined;
  return <AppTopNavbar isLoggedIn role={NAV_ROLE[role]} profile={profile} maxWidth="lg" />;
}

export async function SessionBottomNav() {
  const role = await viewerRole();
  if (!role) return <VisitorBottomNav />;
  // The admin works from the desktop panel: no member shortcuts for that role.
  if (role === 'ADMIN') return null;
  return (
    <MobileNavigationBar
      isLoggedIn
      role={role === 'SUPPORTER' ? 'supporter' : 'missionary'}
      searchLabel="Pesquisar"
    />
  );
}

/**
 * Top bar of a public page that follows the session: "Entrar"/"Cadastre-se" for
 * a visitor (RF 6.3), search and the account menu for a member. The visitor bar
 * is the prerendered fallback (ADR-0005), so crawlers and visitors get it at once.
 */
export function ViewerNavbar() {
  return (
    <Suspense fallback={<VisitorNavbar maxWidth="lg" />}>
      <SessionNavbar />
    </Suspense>
  );
}

/** Bottom bar (phones) of a public page that follows the session, like {@link ViewerNavbar}. */
export function ViewerBottomNav() {
  return (
    <Suspense fallback={<VisitorBottomNav />}>
      <SessionBottomNav />
    </Suspense>
  );
}
