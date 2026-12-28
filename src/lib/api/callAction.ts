import type { ActionResult } from '@/lib/api/actionResult';
import { ApiError, reportSessionEnd } from '@/lib/api/client';
import { ensureSession } from '@/lib/session/pageSession';

const CONNECTION_ERROR = 'Não foi possível conectar. Verifique sua internet e tente novamente.';

/**
 * Calls a Server Action that needs no session (sign-in, sign-up, password reset) and
 * returns its data, or throws {@link ApiError} with the message and field errors for
 * the form, like `bffRequest`.
 */
export async function callPublicAction<T>(run: () => Promise<ActionResult<T>>): Promise<T> {
  let result: ActionResult<T>;
  try {
    result = await run();
  } catch (error) {
    // The request itself failed (offline, or a deploy replaced the action).
    console.error('[action]', error);
    throw new ApiError(CONNECTION_ERROR, 0);
  }

  if (result.ok) return result.data;

  reportSessionEnd(result.status, result.code);
  throw new ApiError(
    result.message,
    result.status,
    result.fieldErrors ?? {},
    result.code,
    result.retryAfterSeconds
  );
}

/**
 * Calls a private Server Action. An access that is ending is renewed first; then the
 * action runs once, with the session this page was opened with, and is never repeated.
 */
export async function callAction<T>(
  run: (contextId: string | null) => Promise<ActionResult<T>>
): Promise<T> {
  const contextId = await ensureSession();
  return callPublicAction(() => run(contextId));
}

/**
 * {@link callAction} for a form that reads the failure itself instead of catching it.
 * Errors that are not an answer still throw.
 */
export async function tryAction<T>(
  run: (contextId: string | null) => Promise<ActionResult<T>>
): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await callAction(run) };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    const { status, message, fieldErrors, code, retryAfterSeconds } = error;
    return { ok: false, status, message, fieldErrors, code, retryAfterSeconds };
  }
}
