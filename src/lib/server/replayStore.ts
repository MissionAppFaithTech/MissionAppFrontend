import { Redis } from 'ioredis';
import type { ReplayStore } from '@/lib/signature/verifyRequest';

/** Longer than a signature lives plus the difference accepted between clocks. */
const REMEMBER_SECONDS = 60;
/**
 * A store that restarted forgot the numbers used before. After this long, no request signed
 * back then is still valid. The API waits the same (its ADR-0051).
 */
const WAIT_AFTER_START_SECONDS = 65;
const TIMEOUT_MS = 500;
const RECONNECT_MS = 1_000;
const LOG_INTERVAL_MS = 60_000;

const NAMES = 'ma:replay:';

/** Seconds since the store's process started. */
async function uptimeOf(redis: Redis): Promise<number> {
  const uptime = /^uptime_in_seconds:(\d+)/m.exec(await redis.info('server'))?.[1];
  if (uptime === undefined) throw new Error('The store did not say when it started');
  return Number(uptime);
}

/**
 * One-time numbers of the signed requests (ADR-0012), shared by every server of the site.
 * Kept in the API's main Dragonfly, under a user that reaches nothing but `ma:replay:*`.
 *
 * It never waits for the connection to come back: without an answer nobody can tell
 * whether a request is repeated, so the caller refuses it. The same goes for a store that
 * has just started, until it can be trusted again (ADR-0014).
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
  let lastLog = Number.NEGATIVE_INFINITY;
  const report = (error: unknown) => {
    if (Date.now() - lastLog < LOG_INTERVAL_MS) return;
    lastLog = Date.now();
    console.error('[replay store] unavailable', error);
  };
  redis.on('error', report);

  /** Moment from which the process behind this connection remembers enough. */
  let opensAt: Promise<number> | undefined;
  // The next connection may reach another process.
  redis.on('close', () => (opensAt = undefined));

  async function secondsToOpen(): Promise<number> {
    const asked = (opensAt ??= uptimeOf(redis).then(
      (uptime) => performance.now() + (WAIT_AFTER_START_SECONDS - uptime) * 1_000
    ));
    try {
      return Math.max(0, Math.ceil(((await asked) - performance.now()) / 1_000));
    } catch (error) {
      if (opensAt === asked) opensAt = undefined;
      throw error;
    }
  }

  async function write(name: string): Promise<'reserved' | 'repeated' | 'unknown' | Wait> {
    try {
      const retryAfterSeconds = await secondsToOpen();
      if (retryAfterSeconds > 0) return { retryAfterSeconds };
      const answer = await redis.set(`${NAMES}${name}`, '1', 'EX', REMEMBER_SECONDS, 'NX');
      return answer === 'OK' ? 'reserved' : 'repeated';
    } catch (error) {
      // Out of reach, the connection has already said why.
      if (redis.status === 'ready') report(error);
      return 'unknown';
    }
  }

  return {
    reserve: (browserKey, nonce) => write(`v1:${browserKey}:${nonce}`),
    close: () => redis.disconnect(),
  };
}

type Wait = { retryAfterSeconds: number };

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
