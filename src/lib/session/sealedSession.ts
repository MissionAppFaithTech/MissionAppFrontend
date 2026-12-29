import { CompactEncrypt, compactDecrypt, errors } from 'jose';
import { z } from 'zod';
import { CANONICAL_UUID } from '@/lib/session/names';
import { publicKeySchema, thirtyTwoBytes } from '@/lib/signature/publicKey';

/** 8: tied to a browser key. An older package opens nothing: the person signs in again. */
const VERSION = 8;
const AUDIENCE = 'missionapp-bff';
const KEY_BYTES = 32;

const uuid = z.string().regex(CANONICAL_UUID);
const seconds = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);

/**
 * Contents of a token cookie. Everything the server knows about the session without
 * asking the API; the browser only ever sees it encrypted. Times are UTC seconds.
 */
const sealedSessionSchema = z.strictObject({
  v: z.literal(VERSION),
  aud: z.literal(AUDIENCE),
  writerEpoch: z.string().min(1).max(32),
  sub: uuid,
  fid: uuid,
  contextId: uuid,
  role: z.enum(['ADMIN', 'MISSIONARY', 'SUPPORTER']),
  generation: z.number().int().nonnegative().max(2_147_483_646),
  /** Second of the sign-in; no renewal changes it. */
  loginAt: seconds,
  proofDigest: thirtyTwoBytes,
  /** Key that signs this session's requests, fixed at the sign-in, and its thumbprint. */
  browserJwk: publicKeySchema,
  browserKey: thirtyTwoBytes,
  accessToken: z.string().min(1),
  refreshToken: thirtyTwoBytes,
  accessExpiresAt: seconds,
  idleExpiresAt: seconds,
  /** Absolute end of the session, 90 days after the sign-in. */
  exp: seconds,
});

const outdatedSchema = z.looseObject({ v: z.number().lt(VERSION), aud: z.literal(AUDIENCE) });

export type SealedSession = z.output<typeof sealedSessionSchema>;

/** A session without the fields this module fixes. */
export type SessionContents = Omit<SealedSession, 'v' | 'aud'>;

/** The key that sealed a cookie is not here: a setup or rollout problem, never a bad cookie. */
export class SessionKeyUnavailableError extends Error {
  constructor(message = 'Session cookie key unavailable') {
    super(message);
    this.name = 'SessionKeyUnavailableError';
  }
}

export type SessionKeys = { active: string; keys: ReadonlyMap<string, Uint8Array> };

/**
 * Reads the cookie keys. Every key opens and only the active one seals, so a key can
 * be replaced without signing anyone out.
 */
export function parseSessionKeys(
  json: string | undefined,
  active: string | undefined
): SessionKeys {
  let entries: [string, unknown][] = [];
  try {
    entries = Object.entries(JSON.parse(json ?? '') as object);
  } catch {
    // The original error would carry a piece of the keys into the log.
  }
  const keys = new Map(
    entries.map(([kid, value]) => [kid, new Uint8Array(Buffer.from(String(value), 'base64url'))])
  );
  const wellFormed = [...keys.values()].every((key) => key.length === KEY_BYTES);
  if (!active || !keys.has(active) || !wellFormed) throw new SessionKeyUnavailableError();
  return { active, keys };
}

let configured: SessionKeys | undefined;

/** Keys of this server (`SESSION_COOKIE_KEYS_JSON`, `SESSION_COOKIE_ACTIVE_KID`). */
export function sessionKeys(): SessionKeys {
  configured ??= parseSessionKeys(
    process.env.SESSION_COOKIE_KEYS_JSON,
    process.env.SESSION_COOKIE_ACTIVE_KID
  );
  return configured;
}

export async function sealSession(contents: SessionContents, keys: SessionKeys): Promise<string> {
  const session = sealedSessionSchema.parse({ ...contents, v: VERSION, aud: AUDIENCE });
  return new CompactEncrypt(new Uint8Array(Buffer.from(JSON.stringify(session))))
    .setProtectedHeader({ alg: 'dir', enc: 'A256GCM', kid: keys.active })
    .encrypt(keys.keys.get(keys.active)!);
}

/**
 * Opens a token cookie. `null` when this server did not seal it or its contents are
 * malformed, and `outdated` when an older version of the site sealed it. It says nothing
 * about the deadlines.
 *
 * @throws {SessionKeyUnavailableError} Sealed with a key this server does not have.
 */
export async function openSession(
  value: string,
  keys: SessionKeys
): Promise<SealedSession | 'outdated' | null> {
  try {
    const { plaintext } = await compactDecrypt(
      value,
      ({ kid }) => {
        const key = keys.keys.get(String(kid));
        if (!key) throw new SessionKeyUnavailableError();
        return key;
      },
      { keyManagementAlgorithms: ['dir'], contentEncryptionAlgorithms: ['A256GCM'] }
    );
    const contents: unknown = JSON.parse(new TextDecoder().decode(plaintext));
    if (outdatedSchema.safeParse(contents).success) return 'outdated';
    const parsed = sealedSessionSchema.safeParse(contents);
    return parsed.success ? parsed.data : null;
  } catch (error) {
    if (error instanceof errors.JOSEError || error instanceof SyntaxError) return null;
    throw error;
  }
}
