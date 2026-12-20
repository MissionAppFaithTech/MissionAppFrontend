'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useSessionPromise } from '@/components/auth/SessionProvider';
import AuthRequiredDialog from '@/components/common/AuthRequiredDialog';
import { ANONYMOUS_SESSION, type SessionSnapshot } from '@/lib/auth/session';

/** Sessions already received, so a click after the stream decides synchronously. */
const settled = new WeakMap<Promise<SessionSnapshot>, SessionSnapshot>();

/**
 * The session once it arrives; a failed read counts as a visitor (the safe side).
 * The server's session reaches the browser as a React thenable whose `then`
 * returns nothing, so it is adopted into a real promise first.
 */
function sessionOf(promise: Promise<SessionSnapshot>): Promise<SessionSnapshot> {
  return Promise.resolve(promise).then(
    (session) => {
      settled.set(promise, session);
      return session;
    },
    () => {
      settled.set(promise, ANONYMOUS_SESSION);
      return ANONYMOUS_SESSION;
    }
  );
}

/**
 * The viewer's session without suspending: `null` while it streams in (ADR-0005).
 * For rendering that may wait (a member's follow state); decisions on a click
 * go through {@link useAuthGate}.
 */
export function useViewerSession(): SessionSnapshot | null {
  const promise = useSessionPromise();
  const [session, setSession] = useState<SessionSnapshot | null>(
    () => settled.get(promise) ?? null
  );

  useEffect(() => {
    let live = true;
    void sessionOf(promise).then((value) => {
      if (live) setSession(value);
    });
    return () => {
      live = false;
    };
  }, [promise]);

  return session;
}

type Prompt = { action: string; returnTo: string };

export type AuthGate = {
  /**
   * Runs `action` for a logged-in member; asks a visitor to log in or sign up
   * instead, and never runs it. `what` completes "Para …": "seguir este missionário".
   */
  guard: (what: string, action: () => void) => void;
  /** The login dialog: render it once next to the guarded controls. */
  authDialog: ReactNode;
};

/**
 * The one gate in front of actions that need an account (RF 1.4.1): follow,
 * like, save, pray, report. The session is read on the click, not on render, so
 * guarded components never suspend and stay in the prerendered HTML. Login
 * comes back to the same page. UI only: the backend authorizes every call.
 */
export function useAuthGate(): AuthGate {
  const promise = useSessionPromise();
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [open, setOpen] = useState(false);

  // Learn the session as soon as it arrives, so a later click decides at once.
  useEffect(() => {
    void sessionOf(promise);
  }, [promise]);

  const guard = useCallback(
    (what: string, action: () => void) => {
      const decide = (session: SessionSnapshot) => {
        if (session.status === 'authenticated') {
          action();
          return;
        }
        const { pathname, search } = window.location;
        setPrompt({ action: what, returnTo: `${pathname}${search}` });
        setOpen(true);
      };
      const known = settled.get(promise);
      if (known) decide(known);
      else void sessionOf(promise).then(decide);
    },
    [promise]
  );

  const authDialog = prompt ? (
    <AuthRequiredDialog
      open={open}
      action={prompt.action}
      returnTo={prompt.returnTo}
      onClose={() => setOpen(false)}
    />
  ) : null;

  return { guard, authDialog };
}
