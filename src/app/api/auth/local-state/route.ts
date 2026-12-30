import { NextResponse } from 'next/server';
import { readRequestSession } from '@/lib/server/requestSession';
import type { LocalState } from '@/lib/session/localState';

const WITHOUT_SESSION = {
  none: 'absent',
  several: 'conflict',
  conflict: 'conflict',
  unavailable: 'unavailable',
} as const;

/**
 * What this browser's cookies hold, for the tab about to renew (ADR-0010). Never calls
 * the API, authorizes nothing and shows neither tokens nor who the person is.
 */
export async function GET() {
  const reading = await readRequestSession();
  const state: LocalState =
    reading.kind === 'session'
      ? {
          state: 'active',
          contextId: reading.session.contextId,
          generation: reading.session.generation,
          accessExpiresAt: reading.session.accessExpiresAt,
          browserKey: reading.session.browserKey,
        }
      : { state: WITHOUT_SESSION[reading.kind] };
  return NextResponse.json(state, { headers: { 'Cache-Control': 'private, no-store' } });
}
