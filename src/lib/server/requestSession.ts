import { cache } from 'react';
import { io } from 'next/cache';
import { cookies, headers } from 'next/headers';
import { BackendApiError } from '@/lib/api/backend';
import { isSessionCookie } from '@/lib/session/names';
import { readSession, type SessionReading } from '@/lib/session/readSession';
import { sessionKeys, type SealedSession } from '@/lib/session/sealedSession';
import type { CookieToSet } from '@/lib/session/sessionCookies';

/** Header with the session a page was opened with; the browser sends it on every private request. */
export const CONTEXT_HEADER = 'x-missionapp-context';

const nowInSeconds = () => Math.floor(Date.now() / 1000);

/** Names of the session cookies in a raw `Cookie` header, repeated ones included. */
function sessionCookieNames(header: string): string[] {
  return header
    .split(';')
    .map((pair) => pair.split('=')[0].trim())
    .filter(isSessionCookie);
}

/**
 * The session of this request (ADR-0010). Reads the cookie jar, which already has what
 * a Server Action wrote, unless the browser sent a name twice: the jar would hide it.
 */
export const readRequestSession = cache(async (): Promise<SessionReading> => {
  const raw = (await headers()).get('cookie') ?? '';
  const names = sessionCookieNames(raw);
  const repeated = new Set(names).size !== names.length;
  // The deadlines depend on the clock, so a prefetch never holds the result.
  await io();
  const jar = (await cookies()).getAll().map(({ name, value }) => `${name}=${value}`);
  return readSession(repeated ? raw : jar.join('; '), sessionKeys);
});

/** True once the access is over: the browser must renew before anything private runs. */
export const accessExpired = (session: SealedSession) => session.accessExpiresAt <= nowInSeconds();

/** Refusals of this server, in the API's envelope so that every caller maps them the same way. */
export const refusal = (status: number, code: string, retryAfterSeconds?: number) =>
  new BackendApiError(code, status, { code, meta: { retryAfterSeconds } });

/**
 * The session the page was opened with, whether or not its access ended.
 *
 * @param expectedContextId Sent by the page; `null` for a visitor's page.
 * @throws {BackendApiError} 401, 409 or 503, before the API is called.
 */
export async function pageSessionOf(expectedContextId: string | null): Promise<SealedSession> {
  const reading = await readRequestSession();
  if (reading.kind === 'conflict' || reading.kind === 'several') {
    throw refusal(409, 'E_SESSION_CONFLICT');
  }
  if (reading.kind === 'unavailable') throw refusal(503, 'E_COOKIE_KEY_UNAVAILABLE');
  if (reading.kind === 'none') throw refusal(401, 'E_SESSION_ENDED');
  if (reading.session.contextId !== expectedContextId) throw refusal(409, 'E_CONTEXT_CHANGED');
  return reading.session;
}

/** @throws {BackendApiError} 401 once the access is over: the browser renews it. */
export function requireAccess(session: SealedSession): SealedSession {
  if (accessExpired(session)) throw refusal(401, 'E_ACCESS_EXPIRED');
  return session;
}

/**
 * The session for a private operation, or the reason it cannot run. Nothing is renewed
 * and no cookie is written here: only the routes under `/api/auth/refresh` do that.
 *
 * @param expectedContextId See {@link pageSessionOf}.
 */
export const requireSession = async (expectedContextId: string | null) =>
  requireAccess(await pageSessionOf(expectedContextId));

type CookieJar = {
  set(name: string, value: string, options: CookieToSet['options']): unknown;
};

/** Writes session cookies to a response or, in a Server Action, to `cookies()`. */
export function writeCookies(jar: CookieJar, toSet: readonly CookieToSet[]): void {
  for (const { name, value, options } of toSet) jar.set(name, value, options);
}
