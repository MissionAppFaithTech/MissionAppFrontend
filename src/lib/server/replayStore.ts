import { Redis } from 'ioredis';
import type { ReplayStore } from '@/lib/signature/verifyRequest';

/** Longer than a signature lives plus the difference accepted between clocks. */
const REMEMBER_SECONDS = 60;
const TIMEOUT_MS = 500;
const RECONNECT_MS = 1_000;
const LOG_INTERVAL_MS = 60_000;

/**
 * One-time numbers of the signed requests (ADR-0012), shared by every server of the site.
 * Kept in the API's main Dragonfly, under a user that reaches nothing but `ma:replay:*`.
 *
 * It never waits for the connection to come back: without an answer nobody can tell
 * whether a request is repeated, so the caller refuses it.
 */
export function createReplayStore(url: string): ReplayStore & { close(): void } {
  const redis = new Redis(url, {
    lazyConnect: true,
    connectTimeout: TIMEOUT_MS,
    commandTimeout: TIMEOUT_MS,
    maxRetriesPerRequest: 0,
    enableReadyCheck: false,
    retryStrategy: () => RECONNECT_MS,
  });
  let lastLog = 0;
  redis.on('error', (error) => {
    if (Date.now() - lastLog < LOG_INTERVAL_MS) return;
    lastLog = Date.now();
    console.error('[replay store] unavailable', error);
  });

  return {
    async reserve(browserKey, nonce) {
      try {
        const name = `ma:replay:v1:${browserKey}:${nonce}`;
        const answer = await redis.set(name, '1', 'EX', REMEMBER_SECONDS, 'NX');
        return answer === 'OK' ? 'reserved' : 'repeated';
      } catch {
        return 'unknown';
      }
    },
    close: () => redis.disconnect(),
  };
}

let shared: ReplayStore | undefined;

/** Store of this server (`REPLAY_STORE_URL`). */
export function replayStore(): ReplayStore {
  if (!shared) {
    const url = process.env.REPLAY_STORE_URL;
    if (!url)
      throw new Error('REPLAY_STORE_URL is missing (see .env.example): nobody could sign in.');
    shared = createReplayStore(url);
  }
  return shared;
}
