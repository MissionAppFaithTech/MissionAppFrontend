import { ApiError } from '@/lib/api/apiError';
import type { SessionSnapshot } from '@/lib/auth/session';
import { serverNow } from '@/lib/session/clock';
import { renewSession, type RenewalResult } from '@/lib/session/renewSession';
import { announceSessionChange } from '@/lib/session/sessionChannel';

/** Texts of ADR-0010, shared by the forms and the screens. */
export const SESSION_TEXT = {
  resuming: 'Retomando sua sessão…',
  waiting: 'Aguardando conexão',
  unavailable: 'Estamos restabelecendo o acesso. Tente novamente em instantes.',
  /** Takes the place of the page: public pages do not need the session. */
  paused: 'Estamos restabelecendo o acesso. Você pode continuar vendo campanhas e ofertas.',
  changed: 'A conta mudou em outra aba. Reabra a página.',
  conflict:
    'Encontramos sessões que não conseguimos identificar com segurança neste navegador. Para continuar, limpe a sessão local e entre novamente.',
  security: 'Encerramos suas sessões por segurança. Entre novamente para continuar.',
  expired: 'Sua sessão expirou. Entre novamente para continuar.',
} as const;

export type SessionEnd = 'expired' | 'security';

/** Dispatched when the page's session is over; `SessionWatcher` cleans up and leaves. */
export const SESSION_EXPIRED_EVENT = 'missionapp:session-expired';

/** The person is leaving on purpose; `unsaid` is an end that was announced meanwhile. */
let leaving: { unsaid: SessionEnd | null } | null = null;

export function announceSessionEnd(reason: SessionEnd) {
  if (leaving) {
    leaving.unsaid ??= reason;
    return;
  }
  window.dispatchEvent(new CustomEvent<SessionEnd>(SESSION_EXPIRED_EVENT, { detail: reason }));
}

/**
 * Runs an action that ends the page's own session. The server may already redraw the page
 * without it before the action answers, and that is not an expired session: the caller
 * says what happened and where to go.
 */
export async function leaveOnPurpose<T>(action: () => Promise<T>): Promise<T> {
  leaving = { unsaid: null };
  try {
    const result = await action();
    announceSessionChange();
    return result;
  } catch (error) {
    const { unsaid } = leaving;
    leaving = null;
    if (unsaid) announceSessionEnd(unsaid);
    throw error;
  }
}

/** The person asked to leave from this page: it is already on its way out. */
export const isLeaving = () => leaving !== null;

type PageSession = { contextId: string; browserKey: string; accessExpiresAt: number };

/** Renews before the access ends, so that a request in flight does not outlive it. */
const EARLY_SECONDS = 15;

let page: Promise<PageSession | null> = Promise.resolve(null);

/**
 * Ties this page to the session the server rendered it with. A page never moves to
 * another account by itself: only a new render or a sign-in made in it changes it.
 */
export function bindPageSession(snapshot: Promise<SessionSnapshot>) {
  const previous = page;
  page = Promise.resolve(snapshot).then(
    async ({ contextId, browserKey, accessExpiresAt }) => {
      if (!contextId || !browserKey || accessExpiresAt === null) return null;
      const known = await previous;
      // The layout's snapshot may be older than a renewal made by this page.
      const sameSession = known?.contextId === contextId;
      if (!sameSession) leaving = null;
      const newest = sameSession
        ? Math.max(known.accessExpiresAt, accessExpiresAt)
        : accessExpiresAt;
      return { contextId, browserKey, accessExpiresAt: newest };
    },
    () => null
  );
}

/**
 * This page signed the person in itself, so its next request already belongs to the new
 * session: the server draws the page with it only after a refresh.
 */
export function enterPageSession(session: PageSession) {
  leaving = null;
  page = Promise.resolve(session);
}

/** The session this page belongs to; `null` for a visitor. */
export async function pageContextId(): Promise<string | null> {
  return (await page)?.contextId ?? null;
}

/** The page's session and the key that signs for it; `null` for a visitor. */
export async function pageSession(): Promise<Pick<PageSession, 'contextId' | 'browserKey'> | null> {
  return page;
}

/** What to tell the person; a session that is over is announced to the whole page. */
export function sessionFailure(result: Exclude<RenewalResult, { kind: 'fresh' }>): ApiError {
  switch (result.kind) {
    case 'changed':
      return new ApiError(SESSION_TEXT.changed, 409, {}, 'E_CONTEXT_CHANGED');
    case 'conflict':
      return new ApiError(SESSION_TEXT.conflict, 409, {}, 'E_SESSION_CONFLICT');
    case 'waiting':
      return new ApiError(SESSION_TEXT.unavailable, 503, {}, 'E_REFRESH_UNCERTAIN');
    case 'unavailable':
      return new ApiError(
        SESSION_TEXT.unavailable,
        503,
        {},
        'E_AUTH_UNAVAILABLE',
        result.retryAfterSeconds
      );
    case 'ended':
      announceSessionEnd(result.reason);
      return new ApiError(SESSION_TEXT[result.reason], 401, {}, 'E_SESSION_ENDED');
    case 'unsupported':
      announceSessionEnd('expired');
      return new ApiError(SESSION_TEXT.expired, 401, {}, 'E_SESSION_ENDED');
  }
}

/**
 * Call before a private request: renews an access that is ending, then answers with the
 * context to send. The request itself is then sent once and never repeated.
 *
 * @param options.byPerson The person pressed something, which allows one more retry of a
 *   renewal without an answer.
 * @returns The page's context, or `null` for a visitor.
 * @throws {ApiError} The session ended, changed or cannot be renewed now.
 */
export async function ensureSession(options?: { byPerson: boolean }): Promise<string | null> {
  const session = await page;
  if (!session) return null;
  const remaining = session.accessExpiresAt - serverNow();
  if (remaining > EARLY_SECONDS) return session.contextId;

  const result = await renewSession(session.contextId, options);
  if (result.kind === 'fresh') {
    session.accessExpiresAt = result.accessExpiresAt;
    return session.contextId;
  }
  // Without tab coordination the access just runs until it ends.
  if (result.kind === 'unsupported' && remaining > 0) return session.contextId;
  throw sessionFailure(result);
}

/** Removes the page's ended session from this browser. Best effort. */
export async function clearLocalSession(contextId: string): Promise<boolean> {
  try {
    const response = await fetch('/api/auth/clear-local', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contextId }),
      cache: 'no-store',
    });
    if (response.ok) announceSessionChange();
    return response.ok;
  } catch {
    return false;
  }
}
