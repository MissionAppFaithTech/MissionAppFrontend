import { unstable_rethrow } from 'next/navigation';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { BackendApiError } from '@/lib/api/backend';
import { toBffError } from '@/lib/api/errors';
import { CONTEXT_HEADER, requireSession } from '@/lib/server/requestSession';
import { isSameOrigin } from '@/lib/server/sameOrigin';
import type { SealedSession } from '@/lib/session/sealedSession';

// BFF validation messages reach the UI as `fieldErrors`: keep them in Portuguese.
z.config(z.locales.pt());

/** Maps any thrown error to a JSON response; non-backend failures become 502. */
export function bffErrorResponse(error: unknown, fallbackMessage: string, tag: string) {
  if (error instanceof BackendApiError) {
    const body = toBffError(error.status, error.body, fallbackMessage);
    return NextResponse.json(body, {
      status: error.status,
      headers: body.retryAfterSeconds
        ? { 'Retry-After': String(body.retryAfterSeconds), 'Cache-Control': 'no-store' }
        : undefined,
    });
  }

  console.error(`[${tag}]`, error);
  return NextResponse.json({ message: fallbackMessage }, { status: 502 });
}

type ParsedBody<T> = { ok: true; data: T } | { ok: false; response: NextResponse };

/** Reads and validates a JSON body, answering 400/422 with a pt-BR message. */
export async function readJsonBody<S extends z.ZodType>(
  request: Request,
  schema: S,
  invalidMessage: string
): Promise<ParsedBody<z.output<S>>> {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return {
      ok: false,
      response: NextResponse.json({ message: 'JSON inválido' }, { status: 400 }),
    };
  }

  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0];
      if (typeof field === 'string' && !fieldErrors[field]) fieldErrors[field] = issue.message;
    }
    return {
      ok: false,
      response: NextResponse.json({ message: invalidMessage, fieldErrors }, { status: 422 }),
    };
  }

  return { ok: true, data: parsed.data };
}

const PRIVATE = 'private, no-store';

/**
 * Route-handler wrapper for a private operation: finds the session the page was opened
 * with ({@link requireSession}) and maps any failure to a JSON error. A request that
 * changes something must come from a page of this site. Never writes a session cookie.
 */
export async function withSession(
  request: Request,
  tag: string,
  fallbackMessage: string,
  handler: (session: SealedSession) => Promise<NextResponse>
): Promise<NextResponse> {
  let response: NextResponse;
  try {
    if (request.method !== 'GET' && !isSameOrigin(request.headers)) {
      throw new BackendApiError('Cross-site request', 403, { code: 'E_FORBIDDEN' });
    }
    response = await handler(await requireSession(request.headers.get(CONTEXT_HEADER)));
  } catch (error) {
    // Next.js aborts request-time work (e.g. `cookies()`) when a prerender completes;
    // let Next handle its own control-flow rejection instead of logging a 502.
    unstable_rethrow(error);
    response = bffErrorResponse(error, fallbackMessage, tag);
  }
  response.headers.set('Cache-Control', PRIVATE);
  return response;
}
