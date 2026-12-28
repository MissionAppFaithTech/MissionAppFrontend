import { unstable_rethrow } from 'next/navigation';
import type { z } from 'zod';
import { BackendApiError } from '@/lib/api/backend';
import { toBffError } from '@/lib/api/errors';
import type { ActionFailure, ActionResult } from '@/lib/api/actionResult';
import { requireSession } from '@/lib/server/requestSession';
import type { SealedSession } from '@/lib/session/sealedSession';

export type { ActionFailure, ActionResult };

/** Turns any thrown error into a failure; non-backend errors become 502. */
export function actionFailure(error: unknown, fallbackMessage: string, tag: string): ActionFailure {
  if (error instanceof BackendApiError) {
    return {
      ok: false,
      status: error.status,
      ...toBffError(error.status, error.body, fallbackMessage),
    };
  }
  console.error(`[${tag}]`, error);
  return { ok: false, status: 502, message: fallbackMessage };
}

type Parsed<T> = { ok: true; data: T } | ActionFailure;

/**
 * Validates untrusted action input: Server Actions are public POST endpoints.
 * Invalid input answers 422 with the first message per field, in pt-BR.
 */
export function parseInput<S extends z.ZodType>(
  schema: S,
  input: unknown,
  invalidMessage: string,
  options?: { preserveNestedPaths?: boolean }
): Parsed<z.output<S>> {
  const parsed = schema.safeParse(input);
  if (parsed.success) return { ok: true, data: parsed.data };

  const fieldErrors: Record<string, string> = {};
  for (const issue of parsed.error.issues) {
    const field = options?.preserveNestedPaths ? issue.path.map(String).join('.') : issue.path[0];
    if (typeof field === 'string' && field && !fieldErrors[field])
      fieldErrors[field] = issue.message;
  }
  return { ok: false, status: 422, message: invalidMessage, fieldErrors };
}

/**
 * Runs `handler` with the session the page was opened with, inside a Server Action.
 * An action never renews the session and is never repeated: the browser renews first
 * (`callAction`).
 *
 * @param expectedContextId Sent by the page; another account's page answers 409.
 */
export async function runWithSession<T>(
  expectedContextId: string | null,
  tag: string,
  fallbackMessage: string,
  handler: (session: SealedSession) => Promise<T>
): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await handler(await requireSession(expectedContextId)) };
  } catch (error) {
    unstable_rethrow(error);
    return actionFailure(error, fallbackMessage, tag);
  }
}
