'use client';

import { createContext, use, useContext, useLayoutEffect, type ReactNode } from 'react';
import { ANONYMOUS_SESSION, type SessionSnapshot } from '@/lib/auth/session';
import { bindPageSession } from '@/lib/session/pageSession';

const SessionContext = createContext<Promise<SessionSnapshot> | null>(null);

/**
 * Shares the server-read session as a promise (ADR-0005). The root layout never
 * awaits it, so pages stay prerendered; each consumer unwraps it with `use()`
 * inside its own `<Suspense>` boundary.
 */
export function SessionProvider({
  session,
  children,
}: {
  session: Promise<SessionSnapshot>;
  children: ReactNode;
}) {
  // Before any effect of the page, whose first request already needs the context.
  useLayoutEffect(() => bindPageSession(session), [session]);
  return <SessionContext value={session}>{children}</SessionContext>;
}

const NO_SESSION: Promise<SessionSnapshot> = Promise.resolve(ANONYMOUS_SESSION);

/**
 * The session promise itself, for code that must not suspend (an event handler
 * deciding on a click). Anonymous when there is no provider.
 */
export function useSessionPromise(): Promise<SessionSnapshot> {
  return useContext(SessionContext) ?? NO_SESSION;
}

/** The current session. Suspends until the server sends it; wrap callers in `<Suspense>`. */
export function useSession(): SessionSnapshot {
  const session = useContext(SessionContext);
  return session ? use(session) : ANONYMOUS_SESSION;
}
