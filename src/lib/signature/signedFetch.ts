import { learnClock } from '@/lib/session/clock';
import type { BrowserKey } from '@/lib/signature/browserKeys';

const TIMEOUT_MS = 15_000;

/** The signing code is only downloaded by who is about to sign. */
export const loadSigner = () => import('@/lib/signature/signRequest');

/** Changes only: a page is read without a signature. */
export type SignedMethod = 'POST' | 'PATCH' | 'DELETE';

export type SignedSend = {
  key: BrowserKey;
  /** Session the page belongs to, or `bootstrap` before there is one. */
  contextId: string;
  data: Record<string, unknown>;
  method?: SignedMethod;
  timeoutMs?: number;
};

/**
 * Signs and sends a request to this site, once (ADR-0012). Sending again always means
 * calling it again, with another signature.
 */
export async function signedFetch(
  path: string,
  { key, contextId, data, method = 'POST', timeoutMs = TIMEOUT_MS }: SignedSend
): Promise<Response> {
  const { signRequest } = await loadSigner();
  const url = `${location.origin}${path}`;
  const { body, headers } = await signRequest(key, { method, url, contextId, data });
  const response = await fetch(url, {
    method,
    headers,
    body,
    cache: 'no-store',
    credentials: 'same-origin',
    redirect: 'error',
    signal: AbortSignal.timeout(timeoutMs),
  });
  learnClock(response);
  return response;
}
