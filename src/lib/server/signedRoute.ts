import { NextResponse } from 'next/server';
import { unstable_rethrow } from 'next/navigation';
import type { z } from 'zod';
import { bffErrorResponse } from '@/lib/api/bff';
import { parseInput } from '@/lib/server/action';
import { replayStore } from '@/lib/server/replayStore';
import { pageSessionOf, refusal, requireAccess } from '@/lib/server/requestSession';
import { isSameOrigin } from '@/lib/server/sameOrigin';
import type { SealedSession } from '@/lib/session/sealedSession';
import { BOOTSTRAP, SIGNED_CONTEXT_HEADER } from '@/lib/signature/profile';
import {
  SignatureRefusal,
  verifyRequest,
  type VerifiedBrowserRequest,
} from '@/lib/signature/verifyRequest';
import { publicOrigin } from '@/lib/site';

type SignedRoute<S extends z.ZodType> = {
  schema: S;
  /** Names the route in the log. */
  tag: string;
  /** Said when the API cannot be reached. */
  fallback: string;
  /** Said when the body does not match the schema. */
  invalidMessage?: string;
};

/** Address the page signed: the public origin, never what the request says it is. */
export function signedUrl(request: Request): string {
  const { pathname, search } = new URL(request.url);
  return `${publicOrigin()}${pathname}${search}`;
}

function refused(error: unknown, fallback: string, tag: string): NextResponse {
  if (error instanceof InvalidInputError) return NextResponse.json(error.refusal, { status: 422 });
  if (error instanceof SignatureRefusal) {
    return bffErrorResponse(refusal(error.status, error.code), fallback, tag);
  }
  return bffErrorResponse(error, fallback, tag);
}

/** Turns any refusal into JSON and never lets the answer be stored. */
async function answer(
  request: Request,
  { tag, fallback }: { tag: string; fallback: string },
  handle: () => Promise<NextResponse>
): Promise<NextResponse> {
  let response: NextResponse;
  try {
    if (!isSameOrigin(request.headers)) throw refusal(403, 'E_FORBIDDEN');
    response = await handle();
  } catch (error) {
    unstable_rethrow(error);
    response = refused(error, fallback, tag);
  }
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

function inputOf<S extends z.ZodType>(
  { schema, invalidMessage = 'Pedido inválido' }: SignedRoute<S>,
  signed: VerifiedBrowserRequest
): z.output<S> {
  const parsed = parseInput(schema, signed.data, invalidMessage);
  if (parsed.ok) return parsed.data;
  const { message, fieldErrors } = parsed;
  throw new InvalidInputError({ message, fieldErrors });
}

/** The signature is right, but the body is not what the route expects. */
class InvalidInputError extends Error {
  constructor(readonly refusal: { message: string; fieldErrors?: Record<string, string> }) {
    super(refusal.message);
  }
}

/**
 * Route that opens a session (ADR-0012): the body carries the new public key, and the
 * signature proves that this browser has its private half.
 */
export function withSignedEntry<S extends z.ZodType<{ publicKey: unknown }>>(
  request: Request,
  route: SignedRoute<S>,
  handler: (signed: VerifiedBrowserRequest, input: z.output<S>) => Promise<NextResponse>
): Promise<NextResponse> {
  return answer(request, route, async () => {
    const signed = await verifyRequest(request, {
      url: signedUrl(request),
      presentedKey: ({ publicKey }) => publicKey,
      contextId: BOOTSTRAP,
      store: replayStore(),
    });
    return handler(signed, inputOf(route, signed));
  });
}

export type SignedCall<Input> = {
  session: SealedSession;
  signed: VerifiedBrowserRequest;
  input: Input;
};

/**
 * Route that only the browser of the session may call (ADR-0012): cookies copied to
 * another one are refused here, before the API hears of it.
 *
 * @param options.expiredAccess The route also serves a session whose access ended.
 */
export function withSignedSession<S extends z.ZodType>(
  request: Request,
  route: SignedRoute<S>,
  handler: (call: SignedCall<z.output<S>>) => Promise<NextResponse>,
  { expiredAccess = false }: { expiredAccess?: boolean } = {}
): Promise<NextResponse> {
  return answer(request, route, async () => {
    const session = await pageSessionOf(request.headers.get(SIGNED_CONTEXT_HEADER));
    const signed = await verifyRequest(request, {
      url: signedUrl(request),
      publicJwk: session.browserJwk,
      contextId: session.contextId,
      store: replayStore(),
    });
    if (!expiredAccess) requireAccess(session);
    return handler({ session, signed, input: inputOf(route, signed) });
  });
}
