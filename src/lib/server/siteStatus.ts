import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { getBackendOrigin } from '@/lib/api/config';
import { apiFetch } from '@/lib/server/apiChannel';
import { replayStore } from '@/lib/server/replayStore';

type Working = 'up' | 'down';

/** What works now. Says nothing about who asks, nor why something does not work. */
export type SiteStatus = {
  /** Everything the browser signs: signing in, renewing, publishing, changing the account. */
  signedOperations: Working;
  signIn: Working;
  /** When what is signed opens again, if already known. */
  retryAfterSeconds?: number;
};

/** The same answer serves everyone who asks within this time. */
const SHARED_FOR_MS = 2_000;
const TIMEOUT_MS = 2_000;

const readiness = z.object({ functions: z.object({ signIn: z.enum(['up', 'down']) }) });

async function apiSignIn(): Promise<Working> {
  try {
    const response = await apiFetch(`${getBackendOrigin()}/health/ready`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return 'down';
    return readiness.parse(await response.json()).functions.signIn;
  } catch {
    return 'down';
  }
}

async function look(): Promise<SiteStatus> {
  const random = randomBytes(16).toString('base64url');
  const answer = await replayStore().reserve('status', random);
  if (answer === 'reserved') return { signedOperations: 'up', signIn: await apiSignIn() };
  const wait = typeof answer === 'object' ? answer : {};
  return { signedOperations: 'down', signIn: 'down', ...wait };
}

let last: { at: number; status: Promise<SiteStatus> } | undefined;

/** Asks the services once for all who wait, so that a return does not overload them. */
export function siteStatus(): Promise<SiteStatus> {
  const now = performance.now();
  if (!last || now - last.at >= SHARED_FOR_MS) last = { at: now, status: look() };
  return last.status;
}
