import { BackendApiError } from '@/lib/api/backend';
import { ANONYMOUS_SESSION, type SessionSnapshot } from '@/lib/auth/session';
import { accessExpired, readRequestSession } from '@/lib/server/requestSession';
import type { SealedSession } from '@/lib/session/sealedSession';

/**
 * Who this browser belongs to, only to pick the screen: the API authorizes every
 * request. A session whose access expired still counts, because it can be renewed; a
 * conflict counts as a visitor.
 *
 * Not `use cache: private`: that entry would live in the browser router cache and keep
 * showing the previous session right after login or logout.
 */
export async function getCurrentUser(): Promise<SessionSnapshot> {
  const reading = await readRequestSession();
  if (reading.kind !== 'session') return ANONYMOUS_SESSION;
  const { sub, role, contextId, browserKey, accessExpiresAt } = reading.session;
  return { status: 'authenticated', userId: sub, role, contextId, browserKey, accessExpiresAt };
}

/** Whether a private page can be rendered now, and why not. */
export type PageAccess =
  | { kind: 'open'; session: SealedSession }
  | { kind: 'anonymous' }
  /** The browser has to renew the access first: a render cannot write cookies. */
  | { kind: 'renew'; contextId: string }
  /** Two tabs signed the same person in at once: the browser settles which stays. */
  | { kind: 'several' }
  | { kind: 'conflict' }
  | { kind: 'unavailable' };

export async function readPageAccess(): Promise<PageAccess> {
  const reading = await readRequestSession();
  if (reading.kind === 'none') return { kind: 'anonymous' };
  if (reading.kind !== 'session') return { kind: reading.kind };
  const { session } = reading;
  return accessExpired(session)
    ? { kind: 'renew', contextId: session.contextId }
    : { kind: 'open', session };
}

/**
 * Whether an API refusal means that the session is over. An access that ended on the way
 * is also a 401, but it only has to be renewed.
 */
export function sessionEnded(error: unknown): boolean {
  if (!(error instanceof BackendApiError) || error.status !== 401) return false;
  return (error.body as { code?: string } | undefined)?.code !== 'E_ACCESS_EXPIRED';
}
