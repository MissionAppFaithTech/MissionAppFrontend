import { NextResponse } from 'next/server';
import { z } from 'zod';
import { BackendApiError, backendFetch } from '@/lib/api/backend';
import { bffErrorResponse, readJsonBody } from '@/lib/api/bff';
import { readRequestSession, writeCookies } from '@/lib/server/requestSession';
import { isSameOrigin } from '@/lib/server/sameOrigin';
import { sessionContents } from '@/lib/server/sessionTokens';
import { sessionKeys, type SealedSession, type SessionContents } from '@/lib/session/sealedSession';
import { cookiesForRenewal } from '@/lib/session/sessionCookies';

const inputSchema = z.strictObject({ expectedContextId: z.uuid() });

const FALLBACK = 'Estamos restabelecendo o acesso. Tente novamente em instantes.';
/** Above this the access was just renewed by another tab: spending the token again is useless. */
const FRESH_SECONDS = 60;

/** Failures to open the connection: nothing was sent, so the token is still good. */
const NOT_CONNECTED = new Set([
  'EAI_AGAIN',
  'ECONNREFUSED',
  'ENOTFOUND',
  'UND_ERR_CONNECT_TIMEOUT',
]);

const neverSent = (error: unknown) =>
  error instanceof TypeError &&
  NOT_CONNECTED.has(String((error.cause as { code?: string } | undefined)?.code));

const refuse = (status: number, code: string) =>
  bffErrorResponse(new BackendApiError(code, status, { code }), FALLBACK, 'api/auth/refresh');

/** Only what the page may know: never a token. */
function renewed({ contextId, generation, accessExpiresAt }: SessionContents) {
  return NextResponse.json({ data: { contextId, generation, accessExpiresAt } });
}

/** Exchanges the refresh token. Once sent, any unexpected failure is uncertain. */
async function renew(session: SealedSession): Promise<NextResponse> {
  const { sub, fid, writerEpoch, generation, refreshToken, proofDigest, contextId } = session;
  const keys = sessionKeys();
  try {
    const { data } = await backendFetch<{ data: unknown }>('/auth/refresh', {
      method: 'POST',
      body: { sub, fid, writerEpoch, generation, refreshToken },
      headers: {
        'x-missionapp-browser-binding': proofDigest,
        'x-missionapp-context': contextId,
      },
    });
    const next = sessionContents(data, proofDigest);
    const toSet = await cookiesForRenewal(session, next, keys);
    const response = renewed(next);
    writeCookies(response.cookies, toSet);
    return response;
  } catch (error) {
    if (error instanceof BackendApiError) return bffErrorResponse(error, FALLBACK, 'refresh');
    if (neverSent(error)) return refuse(503, 'E_AUTH_UNAVAILABLE');
    console.error('[api/auth/refresh] uncertain renewal', error);
    return refuse(502, 'E_REFRESH_UNCERTAIN');
  }
}

/**
 * The only place that renews a session (ADR-0010). The browser calls it under a lock
 * shared by its tabs; the used token leaves in the same response that brings the new one.
 */
export async function POST(request: Request) {
  const response = await answer(request);
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

async function answer(request: Request): Promise<NextResponse> {
  if (!isSameOrigin(request.headers)) return refuse(403, 'E_FORBIDDEN');
  const body = await readJsonBody(request, inputSchema, 'Pedido inválido');
  if (!body.ok) return body.response;

  const reading = await readRequestSession();
  if (reading.kind === 'conflict') return refuse(409, 'E_SESSION_CONFLICT');
  if (reading.kind === 'unavailable') return refuse(503, 'E_COOKIE_KEY_UNAVAILABLE');
  if (reading.kind === 'none') return refuse(401, 'E_SESSION_ENDED');
  const { session } = reading;
  if (session.contextId !== body.data.expectedContextId) return refuse(409, 'E_CONTEXT_CHANGED');
  if (session.accessExpiresAt - Date.now() / 1000 > FRESH_SECONDS) return renewed(session);

  return renew(session);
}
