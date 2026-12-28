'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { accessAreaFor } from '@/lib/auth/rbac';
import {
  SESSION_EXPIRED_EVENT,
  clearLocalSession,
  pageContextId,
  type SessionEnd,
} from '@/lib/session/pageSession';
import { clearUserStores, purgeLegacyProfileCache } from '@/stores/sessionStore';

/** Pages that need a session: everything the RBAC table does not make public. */
export function isProtectedPath(pathname: string) {
  return accessAreaFor(pathname) !== 'public';
}

/**
 * Leaves when the page's session is over: removes that session (and only that one) from
 * the browser, wipes user data from memory and Web Storage, sends the user to login from
 * a protected page and refreshes the route so the server reads the cookies again
 * (ADR-0005, ADR-0010). The current path is read from `window.location` when the event
 * fires, so the root layout does not depend on `usePathname()` (it would suspend dynamic
 * routes under Cache Components).
 */
export function SessionWatcher() {
  const router = useRouter();

  useEffect(() => {
    purgeLegacyProfileCache();
  }, []);

  useEffect(() => {
    let leaving = false;
    const leave = async (reason: SessionEnd) => {
      const contextId = await pageContextId();
      if (contextId) await clearLocalSession(contextId);
      clearUserStores();
      if (isProtectedPath(window.location.pathname)) {
        const next = `${window.location.pathname}${window.location.search}`;
        router.replace(`/login?reason=${reason}&next=${encodeURIComponent(next)}`);
      }
      router.refresh();
    };
    // Several requests may learn it at once: leaving once is enough.
    const onExpired = (event: Event) => {
      if (leaving) return;
      leaving = true;
      const { detail } = event as CustomEvent<SessionEnd>;
      void leave(detail).finally(() => (leaving = false));
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, [router]);

  return null;
}
