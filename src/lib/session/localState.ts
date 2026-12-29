import { learnClock } from '@/lib/session/clock';

/** What `GET /api/auth/local-state` tells about this browser's cookies. */
export type ActiveState = {
  state: 'active';
  contextId: string;
  generation: number;
  accessExpiresAt: number;
  /** Thumbprint of the key that signs this session's requests. */
  browserKey: string;
};
export type LocalState = { state: 'absent' | 'conflict' | 'unavailable' } | ActiveState;

/** A request that hangs must not hold the lock of every tab. */
const TIMEOUT_MS = 5_000;

/** Reads the cookies through the server, the only one that can open them. */
export async function readLocalState(): Promise<LocalState> {
  try {
    const response = await fetch('/api/auth/local-state', {
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    learnClock(response);
    return response.ok ? ((await response.json()) as LocalState) : { state: 'unavailable' };
  } catch {
    return { state: 'unavailable' };
  }
}
