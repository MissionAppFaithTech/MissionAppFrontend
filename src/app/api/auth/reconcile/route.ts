import { NextResponse } from 'next/server';
import { BackendApiError, backendFetch } from '@/lib/api/backend';
import { statusOf } from '@/lib/server/renewal';
import {
  accessExpired,
  pageSessionOf,
  readRequestSession,
  refusal,
  writeCookies,
} from '@/lib/server/requestSession';
import { takeLeave } from '@/lib/server/sessionTokens';
import { withSignedSession, type SignedCall } from '@/lib/server/signedRoute';
import type { SealedSession } from '@/lib/session/sealedSession';
import { cookiesForSignOut } from '@/lib/session/sessionCookies';
import { reconcileInputSchema } from '@/schemas/actions.schema';

const route = {
  schema: reconcileInputSchema,
  tag: 'api/auth/reconcile',
  fallback: 'Estamos restabelecendo o acesso. Tente novamente em instantes.',
};

/** Several sessions of one person: the latest one, when the page chose the same. */
async function latestSessionOf(expectedContextId: string | null): Promise<SealedSession> {
  const reading = await readRequestSession();
  if (reading.kind !== 'several') {
    await pageSessionOf(expectedContextId);
    throw refusal(409, 'E_CONTEXT_CHANGED');
  }
  if (reading.latest.contextId !== expectedContextId) throw refusal(409, 'E_CONTEXT_CHANGED');
  return reading.latest;
}

/** The older sessions, only if they are exactly the ones the page saw. */
async function olderSessions(seen: string[]): Promise<SealedSession[]> {
  const reading = await readRequestSession();
  const older = reading.kind === 'several' ? reading.older : [];
  const same = older.length === seen.length && older.every((s) => seen.includes(s.contextId));
  if (!same) throw refusal(409, 'E_CONTEXT_CHANGED');
  return older;
}

/**
 * The API still accepts the latest session. If it ended, no other takes its place: which
 * one the person meant is unknown, and the conflict screen asks for a new sign-in.
 */
async function confirm(call: Pick<SignedCall<unknown>, 'session' | 'signed'>): Promise<void> {
  try {
    if (!accessExpired(call.session)) {
      await backendFetch('/auth/session', { session: call.session });
      return;
    }
    const { state } = await statusOf(call);
    if (state !== 'old') return;
  } catch (error) {
    if (!(error instanceof BackendApiError) || error.status !== 401) throw error;
  }
  throw refusal(409, 'E_SESSION_CONFLICT');
}

/**
 * Two tabs signed the same person in at once: keeps the latest session and removes the
 * older ones from this browser. Nothing is removed unless the API confirms the latest and
 * the browser still holds exactly what the page saw.
 */
export function POST(request: Request) {
  return withSignedSession(
    request,
    route,
    async (call) => {
      const { session, input } = call;
      const older = await olderSessions(input.older.map(({ contextId }) => contextId));
      await confirm(call);

      const { contextId, accessExpiresAt } = session;
      const response = NextResponse.json({ data: { contextId, accessExpiresAt } });
      for (const ended of older) {
        writeCookies(response.cookies, cookiesForSignOut(ended.contextId));
        const asked = input.older.find((seen) => seen.contextId === ended.contextId);
        if (asked?.farewell) await takeLeave(ended, asked.farewell);
      }
      return response;
    },
    { expiredAccess: true, find: latestSessionOf }
  );
}
