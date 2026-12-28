import { NextResponse } from 'next/server';
import { z } from 'zod';
import { readJsonBody } from '@/lib/api/bff';
import { writeCookies } from '@/lib/server/requestSession';
import { isSameOrigin } from '@/lib/server/sameOrigin';
import { sentSessionCookies } from '@/lib/server/sessionTokens';
import { cookiesForSignOut, cookiesToRemove } from '@/lib/session/sessionCookies';

/** With a context, only that ended session; without one, everything (a conflict). */
const inputSchema = z.strictObject({ contextId: z.uuid().optional() });

/**
 * Removes session cookies from this browser, when the person asks or when the API said
 * that the session is over. Errors never remove a cookie by themselves (ADR-0010).
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request.headers)) {
    return NextResponse.json(
      { message: 'Não foi possível processar o pedido.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }
  const body = await readJsonBody(request, inputSchema, 'Pedido inválido');
  if (!body.ok) return body.response;

  const { contextId } = body.data;
  const response = new NextResponse(null, {
    status: 204,
    headers: { 'Cache-Control': 'private, no-store' },
  });
  writeCookies(
    response.cookies,
    contextId ? cookiesForSignOut(contextId) : cookiesToRemove(await sentSessionCookies())
  );
  return response;
}
