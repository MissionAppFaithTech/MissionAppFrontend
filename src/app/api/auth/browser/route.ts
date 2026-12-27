import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { backendFetch } from '@/lib/api/backend';
import { bffErrorResponse, readJsonBody } from '@/lib/api/bff';
import {
  BROWSER_COOKIE,
  browserCookieOptions,
  newBrowserId,
  readBrowserId,
} from '@/lib/auth/browserId';
import { isSameOrigin } from '@/lib/server/sameOrigin';

const inputSchema = z.object({ intent: z.enum(['login', 'signup']) });

const NO_STORE = { 'Cache-Control': 'no-store' };

/**
 * Prepares the browser before a sign-in or sign-up form (backend ADR-0047): asks
 * the API for admission, then stores the anonymous id used by the per-browser
 * limits. A browser that already has one is left as it is.
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request.headers)) {
    return NextResponse.json(
      { message: 'Não foi possível processar o pedido.' },
      { status: 403, headers: NO_STORE }
    );
  }

  const body = await readJsonBody(request, inputSchema, 'Pedido inválido');
  if (!body.ok) return body.response;

  if (readBrowserId(await cookies())) {
    return new NextResponse(null, { status: 204, headers: NO_STORE });
  }

  try {
    await backendFetch('/internal/auth/browser-admission', { method: 'POST' });
  } catch (error) {
    return bffErrorResponse(error, 'Não foi possível preparar o acesso', 'api/auth/browser');
  }

  const response = new NextResponse(null, { status: 204, headers: NO_STORE });
  response.cookies.set(BROWSER_COOKIE, newBrowserId(), browserCookieOptions);
  return response;
}
