import { createHash, generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto';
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

/** A key like the one a browser makes, but that the test can use anywhere. */
export function testBrowserKey() {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const { x, y } = publicKey.export({ format: 'jwk' });
  const members = JSON.stringify({ crv: 'P-256', kty: 'EC', x, y });
  return {
    browserJwk: { kty: 'EC' as const, crv: 'P-256' as const, x: x!, y: y! },
    browserKey: createHash('sha256').update(members).digest('base64url'),
    privateJwk: privateKey.export({ format: 'jwk' }),
  };
}

/** A session that has just started, with the proof and the key its browser holds. */
export function testSession(overrides: Partial<SessionContents> = {}) {
  const proof = newProof();
  const { privateJwk, browserJwk, browserKey } = testBrowserKey();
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
    browserJwk,
    browserKey,
    accessToken: `header.${'a'.repeat(560)}.signature`,
    refreshToken: randomKey(),
    accessExpiresAt: loginAt + ACCESS_SECONDS,
    idleExpiresAt: loginAt + IDLE_SECONDS,
    exp: loginAt + ABSOLUTE_SECONDS,
    ...overrides,
  };
  return { contents, proof, privateJwk };
}

/** What the API answers to a renewal of `contents`. */
export const renewed = (contents: SessionContents): SessionContents => ({
  ...contents,
  generation: contents.generation + 1,
  refreshToken: randomKey(),
});
