import { cookies, headers } from 'next/headers';
import { z } from 'zod';
import { backendFetch } from '@/lib/api/backend';
import { browserHeaders } from '@/lib/auth/browserId';
import { replayStore } from '@/lib/server/replayStore';
import { readRequestSession, writeCookies } from '@/lib/server/requestSession';
import { isSessionCookie, cookiesOf } from '@/lib/session/names';
import { newProof, proofDigest } from '@/lib/session/proof';
import { sessionKeys, type SealedSession, type SessionContents } from '@/lib/session/sealedSession';
import { cookiesForSignIn, cookiesToRemove } from '@/lib/session/sessionCookies';
import { verifyRequest, type VerifiedBrowserRequest } from '@/lib/signature/verifyRequest';
import { publicOrigin } from '@/lib/site';
import type { Farewell } from '@/schemas/actions.schema';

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
export function sessionContents(
  issued: unknown,
  browser: Pick<SessionContents, 'proofDigest' | 'browserJwk' | 'browserKey'>
): SessionContents {
  const { accessToken, refreshToken, session } = issuedSessionSchema.parse(issued);
  const { absoluteExpiresAt, ...rest } = session;
  const { proofDigest: digest, browserJwk, browserKey } = browser;
  return {
    ...rest,
    exp: absoluteExpiresAt,
    proofDigest: digest,
    browserJwk,
    browserKey,
    accessToken,
    refreshToken,
  };
}

const SIGN_OUT_PATH = '/api/auth/logout';

/**
 * Signs in or signs up: creates this browser's proof, asks the API for a session bound
 * to it and to the key that signed, and stores both, only after a complete answer.
 *
 * The new session takes the place of whatever the browser had: two would be a conflict.
 * A refused password changes nothing.
 *
 * @param signed The entry request, already verified.
 * @param call.path API route that opens a session.
 * @param call.body Sealed credentials.
 * @param call.farewell Ends the previous session on the API too.
 * @returns The rest of the API's answer and the new session's context.
 */
export async function openSessionWith<T>(
  signed: VerifiedBrowserRequest,
  {
    path,
    body,
    farewell,
  }: { path: '/auth/login' | '/accounts'; body: unknown; farewell?: Farewell }
): Promise<{ data: T; contextId: string; accessExpiresAt: number }> {
  const previous = await readRequestSession();
  const store = await cookies();
  const keys = sessionKeys();
  const proof = newProof();
  const digest = proofDigest(proof)!;

  const { data } = await backendFetch<{ data: T }>(path, {
    method: 'POST',
    body,
    signed,
    headers: { ...browserHeaders(store), 'x-missionapp-browser-binding': digest },
  });
  const contents = sessionContents(data, {
    proofDigest: digest,
    browserJwk: signed.publicJwk,
    browserKey: signed.browserKey,
  });
  const installed = await cookiesForSignIn(contents, proof, keys);

  const stale = store.getAll().flatMap(({ name }) => (isSessionCookie(name) ? [name] : []));
  writeCookies(store, cookiesToRemove(stale));
  writeCookies(store, installed);

  if (previous.kind === 'session' && farewell) await takeLeave(previous.session, farewell);
  const { contextId, accessExpiresAt } = contents;
  return { data, contextId, accessExpiresAt };
}

/**
 * Ends another session of this browser only when its own key asked for it: someone with
 * cookies copied from another person must not sign that person out.
 */
export async function takeLeave(session: SealedSession, { body, headers: sent }: Farewell) {
  const url = `${publicOrigin()}${SIGN_OUT_PATH}`;
  try {
    const signed = await verifyRequest(new Request(url, { method: 'POST', headers: sent, body }), {
      url,
      publicJwk: session.browserJwk,
      contextId: session.contextId,
      store: replayStore(),
    });
    await endRemotely(session, signed);
  } catch (error) {
    console.error('[session] previous session not ended', error);
  }
}

/**
 * Ends a session on the API with the browser's proof; works with an expired access.
 *
 * @returns Whether the API confirmed: this browser leaves either way.
 */
export async function endRemotely(
  session: SealedSession,
  signed: VerifiedBrowserRequest
): Promise<boolean> {
  try {
    await backendFetch('/auth/logout', {
      method: 'DELETE',
      body: { fid: session.fid },
      signed,
      headers: {
        'x-missionapp-browser-binding': session.proofDigest,
        'x-missionapp-context': session.contextId,
      },
    });
    return true;
  } catch (error) {
    console.error('[session] logout not confirmed', error);
    return false;
  }
}

/** Removes one session from this browser, in a Server Action or route. */
export async function forgetSession(contextId: string): Promise<void> {
  writeCookies(await cookies(), cookiesToRemove(cookiesOf(contextId)));
}

/** Every session cookie the browser sent, whatever it holds. */
export async function sentSessionCookies(): Promise<string[]> {
  const raw = (await headers()).get('cookie') ?? '';
  const names = raw.split(';').map((pair) => pair.split('=')[0].trim());
  return [...new Set(names.filter(isSessionCookie))];
}
