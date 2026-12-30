import { NextResponse } from 'next/server';
import { readRequestSession } from '@/lib/server/requestSession';
import type { LocalState } from '@/lib/session/localState';
import type { SessionReading } from '@/lib/session/readSession';
import type { SealedSession } from '@/lib/session/sealedSession';

const keyOf = ({ contextId, browserKey }: SealedSession) => ({ contextId, browserKey });

function stateOf(reading: SessionReading): LocalState {
  switch (reading.kind) {
    case 'session': {
      const { generation, accessExpiresAt } = reading.session;
      return { state: 'active', ...keyOf(reading.session), generation, accessExpiresAt };
    }
    case 'several':
      return {
        state: 'several',
        latest: keyOf(reading.latest),
        older: reading.older.map(keyOf),
      };
    case 'none':
      return { state: 'absent' };
    default:
      return { state: reading.kind };
  }
}

/**
 * What this browser's cookies hold, for the tab about to renew (ADR-0010). Never calls
 * the API, authorizes nothing and shows neither tokens nor who the person is.
 */
export async function GET() {
  return NextResponse.json(stateOf(await readRequestSession()), {
    headers: { 'Cache-Control': 'private, no-store' },
  });
}
