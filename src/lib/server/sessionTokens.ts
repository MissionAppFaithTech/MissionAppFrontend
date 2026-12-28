import { cookies, headers } from 'next/headers';
import { z } from 'zod';
import { backendFetch } from '@/lib/api/backend';
import { readRequestSession, writeCookies } from '@/lib/server/requestSession';
import { isSessionCookie, cookiesOf } from '@/lib/session/names';
import { newProof, proofDigest } from '@/lib/session/proof';
import { sessionKeys, type SealedSession, type SessionContents } from '@/lib/session/sealedSession';
import { cookiesForSignIn, cookiesToRemove } from '@/lib/session/sessionCookies';

/** A session as the API delivers it (backend ADR-0049). The seal checks every field again. */
const issuedSessionSchema = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  session: z.object({
    writerEpoch: z.string(),
    sub: z.string(),
    fid: z.string(),
    contextId: z.string(),
    role: z.enum(['ADMIN', 'MISSIONARY', 'SUPPORTER']),
    generation: z.number(),
    loginAt: z.number(),
    accessExpiresAt: z.number(),
    idleExpiresAt: z.number(),
    absoluteExpiresAt: z.number(),
  }),
});

/** The API's answer as this server stores it; an incomplete one throws and stores nothing. */
export function sessionContents(issued: unknown, digest: string): SessionContents {
  const { accessToken, refreshToken, session } = issuedSessionSchema.parse(issued);
  const { absoluteExpiresAt, ...rest } = session;
  return { ...rest, exp: absoluteExpiresAt, proofDigest: digest, accessToken, refreshToken };
}

/**
 * Signs in or signs up: creates this browser's proof, asks the API for a session bound
 * to it and stores both, only after a complete answer.
 *
 * The new session takes the place of whatever the browser had: two would be a conflict.
 * A refused password changes nothing.
 *
 * @param path API route that opens a session.
 * @param body Sealed credentials.
 * @param extraHeaders Headers for the API's limits.
 * @returns The rest of the API's answer.
 */
export async function openSessionWith<T>(
  path: '/auth/login' | '/accounts',
  body: unknown,
  extraHeaders: Record<string, string>
): Promise<T> {
  const previous = await readRequestSession();
  const keys = sessionKeys();
  const proof = newProof();
  const digest = proofDigest(proof)!;

  const { data } = await backendFetch<{ data: T }>(path, {
    method: 'POST',
    body,
    headers: { ...extraHeaders, 'x-missionapp-browser-binding': digest },
  });
  const installed = await cookiesForSignIn(sessionContents(data, digest), proof, keys);

  const store = await cookies();
  const stale = store.getAll().flatMap(({ name }) => (isSessionCookie(name) ? [name] : []));
  writeCookies(store, cookiesToRemove(stale));
  writeCookies(store, installed);

  if (previous.kind === 'session') await endRemotely(previous.session);
  return data;
}

/**
 * Ends a session on the API with the browser's proof; works with an expired access.
 * Best effort: this browser leaves either way.
 */
export async function endRemotely(session: SealedSession): Promise<void> {
  try {
    await backendFetch('/auth/logout', {
      method: 'DELETE',
      body: { fid: session.fid },
      headers: {
        'x-missionapp-browser-binding': session.proofDigest,
        'x-missionapp-context': session.contextId,
      },
    });
  } catch (error) {
    console.error('[session] logout not confirmed', error);
  }
}

/** Removes one session from this browser, in a Server Action. */
export async function forgetSession(contextId: string): Promise<void> {
  writeCookies(await cookies(), cookiesToRemove(cookiesOf(contextId)));
}

/** Every session cookie the browser sent, whatever it holds. */
export async function sentSessionCookies(): Promise<string[]> {
  const raw = (await headers()).get('cookie') ?? '';
  const names = raw.split(';').map((pair) => pair.split('=')[0].trim());
  return [...new Set(names.filter(isSessionCookie))];
}
