import { forwardedClientHeaders } from '@/lib/api/clientIp';
import { getBackendApiBase } from '@/lib/api/config';
import { apiFetch } from '@/lib/server/apiChannel';
import type { SealedSession } from '@/lib/session/sealedSession';
import type { VerifiedBrowserRequest } from '@/lib/signature/verifyRequest';

export class BackendApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public body?: unknown
  ) {
    super(message);
    this.name = 'BackendApiError';
  }
}

/** What the API asks for on a private route (backend ADR-0049). */
export type SessionCredentials = Pick<SealedSession, 'accessToken' | 'proofDigest' | 'contextId'>;

function sessionHeaders(session: SessionCredentials): Record<string, string> {
  return {
    Authorization: `Bearer ${session.accessToken}`,
    'x-missionapp-browser-binding': session.proofDigest,
    'x-missionapp-context': session.contextId,
  };
}

/** Must match the backend (`app/utils/browser_binding.ts`). */
const BROWSER_KEY_HEADER = 'x-missionapp-browser-key';

type BackendFetchOptions = {
  method?: string;
  body?: unknown;
  /** Session making the request: its access token, browser proof and context. */
  session?: SessionCredentials;
  /** Request of the page, once its signature was verified: the API then knows which key signed. */
  signed?: VerifiedBrowserRequest;
  headers?: HeadersInit;
  /** Gives up waiting. The API may still finish what was asked. */
  signal?: AbortSignal;
};

/**
 * Chamada server-to-server para a API Adonis (BFF → backend).
 */
export async function backendFetch<T>(path: string, options: BackendFetchOptions = {}): Promise<T> {
  const { method = 'GET', body, session, signed, headers, signal } = options;
  const url = `${getBackendApiBase()}${path.startsWith('/') ? path : `/${path}`}`;

  const response = await apiFetch(url, {
    method,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'x-client-type': 'web',
      ...(await forwardedClientHeaders()),
      ...(session ? sessionHeaders(session) : {}),
      ...(signed ? { [BROWSER_KEY_HEADER]: signed.browserKey } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
    signal,
  });

  const contentType = response.headers.get('content-type') ?? '';
  const payload = contentType.includes('application/json')
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    const message =
      typeof payload === 'object' &&
      payload !== null &&
      'message' in payload &&
      typeof (payload as { message: unknown }).message === 'string'
        ? (payload as { message: string }).message
        : `Erro na API (${response.status})`;

    throw new BackendApiError(message, response.status, payload);
  }

  return payload as T;
}
