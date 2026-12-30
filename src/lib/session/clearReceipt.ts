import { createHash } from 'node:crypto';
import { EncryptJWT, jwtDecrypt } from 'jose';
import { sessionCookiesIn } from '@/lib/session/readSession';
import {
  SessionKeyUnavailableError,
  parseSessionKeys,
  sessionKeys,
  type SessionKeys,
} from '@/lib/session/sealedSession';

/** Two minutes to read the screen and press the button. */
export const CLEAR_RECEIPT_SECONDS = 120;
const PURPOSE = { typ: 'ma-clear-conflict+jwe', audience: 'missionapp-clear-conflict' };

let configured: SessionKeys | undefined;

/** Keys of the receipts (`SESSION_ACTION_KEYS_JSON`, `SESSION_ACTION_ACTIVE_KID`). */
export function actionKeys(): SessionKeys {
  configured ??= ownKeys(
    parseSessionKeys(process.env.SESSION_ACTION_KEYS_JSON, process.env.SESSION_ACTION_ACTIVE_KID)
  );
  return configured;
}

/** A receipt never shares a key with the session cookies. */
function ownKeys(receipts: SessionKeys): SessionKeys {
  const text = (key: Uint8Array) => Buffer.from(key).toString('base64');
  const cookies = new Set([...sessionKeys().keys.values()].map(text));
  if ([...receipts.keys.values()].some((key) => cookies.has(text(key)))) {
    throw new SessionKeyUnavailableError('Receipts and session cookies share a key');
  }
  return receipts;
}

/** The same order on every server: by code unit, never by the language of the machine. */
const byCodeUnit = (a: string, b: string) => (a < b ? -1 : Number(a > b));

/** Names and values of the session cookies, whatever order they arrive in. */
function digestOf(header: string): string {
  const cookies = sessionCookiesIn(header).map(({ name, value }) => `${name}=${value}`);
  return createHash('sha256').update(cookies.sort(byCodeUnit).join('; ')).digest('base64url');
}

/**
 * What the conflict screen shows it saw. Without a signed request, it is the only thing
 * that lets the browser be cleaned, and an old screen must not clean a newer session.
 */
export function issueClearReceipt(
  header: string,
  { active, keys }: SessionKeys,
  now = Math.floor(Date.now() / 1000)
): Promise<string> {
  return new EncryptJWT({ seen: digestOf(header) })
    .setProtectedHeader({ alg: 'dir', enc: 'A256GCM', kid: active, typ: PURPOSE.typ })
    .setAudience(PURPOSE.audience)
    .setExpirationTime(now + CLEAR_RECEIPT_SECONDS)
    .encrypt(keys.get(active)!);
}

/** Whether the browser still holds exactly what the screen saw, in time. */
export async function matchesClearReceipt(
  receipt: string,
  header: string,
  { keys }: SessionKeys,
  now = Math.floor(Date.now() / 1000)
): Promise<boolean> {
  try {
    const { payload } = await jwtDecrypt(
      receipt,
      ({ kid }) => {
        const key = keys.get(String(kid));
        if (!key) throw new SessionKeyUnavailableError();
        return key;
      },
      {
        ...PURPOSE,
        currentDate: new Date(now * 1000),
        requiredClaims: ['exp'],
        keyManagementAlgorithms: ['dir'],
        contentEncryptionAlgorithms: ['A256GCM'],
      }
    );
    return payload.seen === digestOf(header);
  } catch {
    // Whatever is wrong with it, the screen asks for another one.
    return false;
  }
}
