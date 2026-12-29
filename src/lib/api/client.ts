import { ApiError } from '@/lib/api/apiError';
import type { BffErrorBody } from '@/lib/api/errors';
import { announceSessionEnd, ensureSession, type SessionEnd } from '@/lib/session/pageSession';

export { ApiError };

export const CONNECTION_ERROR =
  'Não foi possível conectar. Verifique sua internet e tente novamente.';

/** Codes that end the page's session; other 401s (an access that just ended) do not. */
const ENDED_CODES: Record<string, SessionEnd> = {
  E_SESSION_ENDED: 'expired',
  E_INVALID_TOKEN: 'expired',
  E_UNAUTHORIZED_ACCESS: 'expired',
  E_REFRESH_REUSED: 'security',
};

/** Announces the end of the session when that is what a refusal means. */
export function reportSessionEnd(status: number, code: string | undefined) {
  const reason = status === 401 && code ? ENDED_CODES[code] : undefined;
  if (reason) announceSessionEnd(reason);
}

type BffRequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  fallbackMessage: string;
};

/**
 * Calls a Next.js BFF route (`/api/...`) and returns the parsed JSON body.
 * A private one first makes sure the access is valid ({@link ensureSession}) and carries
 * the session the page was opened with.
 */
export async function bffRequest<T>(path: string, options: BffRequestOptions): Promise<T> {
  const { method = 'GET', body, fallbackMessage } = options;
  const contextId = await ensureSession({ byPerson: method !== 'GET' });

  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(contextId ? { 'x-missionapp-context': contextId } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
      credentials: 'same-origin',
    });
  } catch {
    throw new ApiError(CONNECTION_ERROR, 0);
  }
  return readAnswer<T>(response, fallbackMessage);
}

/** The JSON body of an answer, or the refusal as an {@link ApiError} for the form. */
export async function readAnswer<T>(response: Response, fallbackMessage: string): Promise<T> {
  const payload: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const error = (payload ?? {}) as Partial<BffErrorBody>;
    reportSessionEnd(response.status, error.code);
    throw new ApiError(
      typeof error.message === 'string' && error.message ? error.message : fallbackMessage,
      response.status,
      error.fieldErrors ?? {},
      typeof error.code === 'string' ? error.code : undefined,
      typeof error.retryAfterSeconds === 'number' ? error.retryAfterSeconds : undefined
    );
  }

  return payload as T;
}
