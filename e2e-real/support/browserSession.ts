import { createHmac } from 'node:crypto';
import type { BrowserContext, Cookie, Page } from '@playwright/test';
import { Redis } from 'ioredis';
import {
  openSession,
  sealSession,
  sessionKeys,
  type SealedSession,
} from '../../src/lib/session/sealedSession';
import { backendEnvFile, writerAddress } from './stack.mjs';

/** `next start` runs in production, where the session cookies have this prefix. */
const SESSION_COOKIE = /^__Host-ma-(proof|tokens)-/;

export const isSessionCookie = (name: string) => SESSION_COOKIE.test(name);

export const sessionCookies = async (context: BrowserContext) =>
  (await context.cookies()).filter(({ name }) => isSessionCookie(name));

async function tokensCookie(context: BrowserContext): Promise<Cookie> {
  const found = (await sessionCookies(context)).filter(({ name }) => name.includes('tokens'));
  if (found.length !== 1) throw new Error(`expected one package, found ${found.length}`);
  return found[0];
}

/** What the site's server knows about this browser's session. Only the tests can look. */
export async function currentSession(context: BrowserContext) {
  const session = await openSession((await tokensCookie(context)).value, sessionKeys());
  if (!session || session === 'outdated') throw new Error('the package does not open');
  return session;
}

const ACCESS_SECONDS = 5_400;

/** Moves a session of the real writer to the past, with all of its deadlines. */
async function ageInWriter({ sub, fid, writerEpoch }: SealedSession, seconds: number) {
  const { REFRESH_ROUTING_KEY = '', REFRESH_WRITER_PASSWORD } = backendEnvFile();
  const redis = new Redis({ ...writerAddress(), password: REFRESH_WRITER_PASSWORD });
  try {
    const tag = createHmac('sha256', REFRESH_ROUTING_KEY).update(sub).digest('hex');
    const [key] = await redis.keys(`rt:*:${writerEpoch}:{${tag}}:${fid}`);
    // As the API writes it: `changedMs` and `recoverUntilMs`, then `start` and `cap` in seconds.
    const fields = (await redis.get(key))!.split(':');
    for (const field of [3, 13]) {
      fields[field] = String(Math.max(0, Number(fields[field]) - seconds * 1000));
    }
    for (const field of [4, 5]) fields[field] = String(Number(fields[field]) - seconds);
    await redis.set(key, fields.join(':'));
  } finally {
    redis.disconnect();
  }
}

/** Lets time pass for this browser's session, in the site's cookies and in the real writer. */
export async function letTimePass(context: BrowserContext, seconds: number) {
  const cookie = await tokensCookie(context);
  const { v: _v, aud: _aud, ...session } = await currentSession(context);
  await ageInWriter(await currentSession(context), seconds);
  const aged = {
    ...session,
    loginAt: session.loginAt - seconds,
    accessExpiresAt: session.accessExpiresAt - seconds,
    idleExpiresAt: session.idleExpiresAt - seconds,
    exp: session.exp - seconds,
  };
  await context.addCookies([{ ...cookie, value: await sealSession(aged, sessionKeys()) }]);
  return aged;
}

/** Lets the 90 minutes of the access pass. */
export const endAccess = (context: BrowserContext) => letTimePass(context, ACCESS_SECONDS);

/** The steps of a renewal that leave this browser: `refresh`, `refresh/check`, `refresh/resume`. */
export function countRenewals(target: Page | BrowserContext) {
  const renewals: string[] = [];
  const onRequest = (request: { url(): string }) => {
    const [, step] = /\/api\/auth\/(refresh(?:\/\w+)?)$/.exec(request.url()) ?? [];
    if (step) renewals.push(step);
  };
  // Both emit `request`; the union only confuses the overloads.
  (target as BrowserContext).on('request', onRequest);
  return renewals;
}

/** Headers of a request to the site's own API, as its pages send them. */
export const pageHeaders = async (context: BrowserContext) => ({
  'x-missionapp-context': (await currentSession(context)).contextId,
});
