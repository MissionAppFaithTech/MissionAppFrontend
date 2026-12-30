'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { useRouter } from 'next/navigation';
import {
  SessionChanged,
  SessionEnded,
  SessionUnavailable,
} from '@/components/auth/SessionRecovery';
import { useSessionPromise } from '@/components/auth/SessionProvider';
import { isProtectedPath } from '@/components/auth/SessionWatcher';
import { announceSessionEnd } from '@/lib/session/pageSession';
import { onSessionChange } from '@/lib/session/sessionChannel';
import { checkPageSession, type TabCheck } from '@/lib/session/tabCheck';
import { clearPageStores } from '@/stores/sessionStore';

/** Hides the whole page through `globals.css`, before React has a chance to run. */
const HIDDEN = 'data-session-check';
const root = () => document.documentElement;

/**
 * Keeps a page from showing data of a session that is not in this browser anymore: another
 * tab signed out or changed the account, or the browser brought the page back from memory
 * with the Back button. It never moves the page to another account by itself.
 */
export function SessionGuard({ children }: { children: ReactNode }) {
  const router = useRouter();
  const session = useSessionPromise();
  const [found, setFound] = useState<{ result: TabCheck; session: unknown } | null>(null);
  // A page drawn again by the server belongs to whoever is here now.
  const result = found?.session === session ? found.result : 'same';

  const look = useCallback(async () => {
    const now = await checkPageSession();
    const isPrivate = isProtectedPath(window.location.pathname);
    // An outage only matters for a page that would come out of hiding.
    const shown = now === 'unknown' && !root().hasAttribute(HIDDEN) ? 'same' : now;
    if (now === 'changed') clearPageStores();
    if (isPrivate) flushSync(() => setFound({ result: shown, session }));
    else if (now === 'changed') router.refresh();
    else if (now === 'gone') announceSessionEnd('expired');
    root().removeAttribute(HIDDEN);
  }, [router, session]);

  useEffect(() => {
    const stop = onSessionChange(() => void look());
    const onVisible = () => {
      if (document.visibilityState === 'visible') void look();
    };
    const onHide = ({ persisted }: PageTransitionEvent) => {
      if (persisted) root().setAttribute(HIDDEN, '');
    };
    const onShow = ({ persisted }: PageTransitionEvent) => {
      if (persisted) void look();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pagehide', onHide);
    window.addEventListener('pageshow', onShow);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('pageshow', onShow);
    };
  }, [look]);

  if (result === 'same') return children;
  return (
    <main id="main-content">
      {result === 'gone' ? <SessionEnded /> : null}
      {result === 'changed' ? <SessionChanged /> : null}
      {result === 'unknown' ? <SessionUnavailable onRetry={() => void look()} /> : null}
    </main>
  );
}
