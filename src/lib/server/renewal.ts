import { NextResponse } from 'next/server';
import { z } from 'zod';
import { BackendApiError, backendFetch } from '@/lib/api/backend';
import { refusal, writeCookies } from '@/lib/server/requestSession';
import { sessionContents } from '@/lib/server/sessionTokens';
import { withSignedSession, type SignedCall } from '@/lib/server/signedRoute';
import { sessionKeys, type SessionContents } from '@/lib/session/sealedSession';
import { cookiesForRenewal } from '@/lib/session/sessionCookies';

const route = {
  /** Generation the page saw: if another tab renewed meanwhile, its token is not spent. */
  schema: z.strictObject({ generation: z.number().int().nonnegative() }),
  tag: 'api/auth/refresh',
  fallback: 'Estamos restabelecendo o acesso. Tente novamente em instantes.',
};
type Renewal = SignedCall<{ generation: number }>;

/** The API renews in the last seconds of the access, or after it (backend ADR-0050). */
const RENEWAL_WINDOW_SECONDS = 45;

/** Failures to open the connection: nothing was sent, so nothing was renewed. */
const NOT_CONNECTED = new Set([
  'EAI_AGAIN',
  'ECONNREFUSED',
  'ENOTFOUND',
  'UND_ERR_CONNECT_TIMEOUT',
]);

const neverSent = (error: unknown) =>
  error instanceof TypeError &&
  NOT_CONNECTED.has(String((error.cause as { code?: string } | undefined)?.code));

/**
 * Asks the API with the token of the cookie, never repeated from here. Once it was sent,
 * any failure that is not an answer of the API is uncertain.
 */
async function ask<T>(
  path: string,
  { session, signed }: Pick<Renewal, 'session' | 'signed'>,
  read: (data: unknown) => T | Promise<T>
): Promise<T> {
  const { sub, fid, writerEpoch, generation, refreshToken, proofDigest, contextId } = session;
  try {
    const { data } = await backendFetch<{ data: unknown }>(path, {
      method: 'POST',
      body: { sub, fid, writerEpoch, generation, refreshToken },
      signed,
      headers: {
        'x-missionapp-browser-binding': proofDigest,
        'x-missionapp-context': contextId,
      },
    });
    return await read(data);
  } catch (error) {
    if (error instanceof BackendApiError) throw error;
    if (neverSent(error)) throw refusal(503, 'E_AUTH_UNAVAILABLE');
    console.error('[api/auth/refresh] uncertain renewal', error);
    throw refusal(502, 'E_REFRESH_UNCERTAIN');
  }
}

function sameGeneration({ session, input }: Renewal) {
  if (session.generation !== input.generation) throw refusal(409, 'E_GENERATION_CHANGED');
}

/** Only what the page may know: never a token. */
const renewed = ({ contextId, generation, accessExpiresAt }: SessionContents) =>
  NextResponse.json({ data: { contextId, generation, accessExpiresAt } });

/**
 * Exchanges the refresh token; the used one leaves in the same response that brings the
 * new one. `resume` repeats an exchange whose answer was lost and brings the same token.
 */
export function renew(request: Request, path: '/auth/refresh' | '/auth/refresh/resume') {
  return withSignedSession(
    request,
    route,
    async (call) => {
      const { session } = call;
      sameGeneration(call);
      if (session.accessExpiresAt - Date.now() / 1000 > RENEWAL_WINDOW_SECONDS) {
        return renewed(session);
      }
      const keys = sessionKeys();
      return ask(path, call, async (data) => {
        const next = sessionContents(data, session);
        const toSet = await cookiesForRenewal(session, next, keys);
        const response = renewed(next);
        writeCookies(response.cookies, toSet);
        return response;
      });
    },
    { expiredAccess: true }
  );
}

const statusSchema = z.object({ state: z.enum(['current', 'recoverable', 'old']) });

/** What the API knows of this session's token. Changes nothing, and needs no valid access. */
export const statusOf = (call: Pick<Renewal, 'session' | 'signed'>) =>
  ask('/auth/refresh/check', call, (data) => statusSchema.parse(data));

/** Whether an exchange whose answer was lost took place. Changes nothing. */
export function checkRenewal(request: Request) {
  return withSignedSession(
    request,
    route,
    async (call) => {
      sameGeneration(call);
      return NextResponse.json({ data: await statusOf(call) });
    },
    { expiredAccess: true }
  );
}
