import { randomBytes, randomUUID } from 'node:crypto';
import { newProof, proofDigest } from '@/lib/session/proof';
import { parseSessionKeys, type SessionContents } from '@/lib/session/sealedSession';

const ACCESS_SECONDS = 5_400;
const IDLE_SECONDS = 604_800;
const ABSOLUTE_SECONDS = 7_776_000;

export const nowInSeconds = () => Math.floor(Date.now() / 1000);
export const randomKey = () => randomBytes(32).toString('base64url');

export function testKeys(kid = 'k1', key = randomKey()) {
  return parseSessionKeys(JSON.stringify({ [kid]: key }), kid);
}

/** A session that has just started, with the proof its browser holds. */
export function testSession(overrides: Partial<SessionContents> = {}) {
  const proof = newProof();
  const loginAt = overrides.loginAt ?? nowInSeconds();
  const contents: SessionContents = {
    writerEpoch: 'dev-1',
    sub: randomUUID(),
    fid: randomUUID(),
    contextId: randomUUID(),
    role: 'SUPPORTER',
    generation: 0,
    loginAt,
    proofDigest: proofDigest(proof)!,
    accessToken: `header.${'a'.repeat(560)}.signature`,
    refreshToken: randomKey(),
    accessExpiresAt: loginAt + ACCESS_SECONDS,
    idleExpiresAt: loginAt + IDLE_SECONDS,
    exp: loginAt + ABSOLUTE_SECONDS,
    ...overrides,
  };
  return { contents, proof };
}

/** What the API answers to a renewal of `contents`. */
export const renewed = (contents: SessionContents): SessionContents => ({
  ...contents,
  generation: contents.generation + 1,
  refreshToken: randomKey(),
});
