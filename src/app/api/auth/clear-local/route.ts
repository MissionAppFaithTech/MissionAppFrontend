import { headers } from 'next/headers';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { readJsonBody } from '@/lib/api/bff';
import { writeCookies } from '@/lib/server/requestSession';
import { isSameOrigin } from '@/lib/server/sameOrigin';
import { actionKeys, matchesClearReceipt } from '@/lib/session/clearReceipt';
import { sessionCookiesIn } from '@/lib/session/readSession';
import { cookiesForSignOut, cookiesToRemove, type CookieToSet } from '@/lib/session/sessionCookies';

const inputSchema = z.union([
  /** Only that ended session. */
  z.strictObject({ contextId: z.uuid() }),
  /** Everything the conflict screen saw. */
  z.strictObject({ receipt: z.string().min(1).max(1024) }),
]);

const answer = (status: number, body?: { message: string; code?: string }) =>
  new NextResponse(body ? JSON.stringify(body) : null, {
    status,
    headers: {
      'Cache-Control': 'private, no-store',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
  });

/** `null` when the browser no longer holds what the receipt was given for. */
async function cookiesOfConflict(receipt: string): Promise<CookieToSet[] | null> {
  const header = (await headers()).get('cookie') ?? '';
  if (!(await matchesClearReceipt(receipt, header, actionKeys()))) return null;
  return cookiesToRemove([...new Set(sessionCookiesIn(header).map(({ name }) => name))]);
}

/**
 * Removes session cookies from this browser, when the person asks or when the API said
 * that the session is over. Errors never remove a cookie by themselves (ADR-0010). It is
 * the only cleaning without a signature: a conflict has no session whose key could sign.
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request.headers)) {
    return answer(403, { message: 'Não foi possível processar o pedido.' });
  }
  const body = await readJsonBody(request, inputSchema, 'Pedido inválido');
  if (!body.ok) return body.response;

  const toRemove =
    'receipt' in body.data
      ? await cookiesOfConflict(body.data.receipt)
      : cookiesForSignOut(body.data.contextId);
  if (!toRemove) {
    return answer(409, {
      message: 'Não foi possível processar o pedido.',
      code: 'E_CONTEXT_CHANGED',
    });
  }
  const response = answer(204);
  writeCookies(response.cookies, toRemove);
  return response;
}
