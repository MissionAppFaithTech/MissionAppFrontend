import type { AuthUser } from '@/lib/api/auth-response';
import { ApiError, CONNECTION_ERROR } from '@/lib/api/client';
import { sendSigned } from '@/lib/api/signedCall';
import { sealConfidentialFields } from '@/lib/crypto/piiEnvelope';
import { explainRefusedEnvelope } from '@/lib/crypto/sealedClient';
import { signedFarewell } from '@/lib/session/farewell';
import { readLocalState } from '@/lib/session/localState';
import { enterPageSession, pageContextId } from '@/lib/session/pageSession';
import { exclusively, supportsAuthLock } from '@/lib/session/renewSession';
import { announceSessionChange } from '@/lib/session/sessionChannel';
import { settleAll } from '@/lib/settleAll';
import {
  BrowserKeyUnavailableError,
  browserKeyOf,
  createBrowserKey,
  forgetBrowserKey,
  keepOnlyBrowserKey,
} from '@/lib/signature/browserKeys';
import { BOOTSTRAP } from '@/lib/signature/profile';

type Entry = {
  path: '/api/auth/login' | '/api/auth/signup';
  /** What the sealed fields are for, checked by the API. */
  purpose: string;
  confidential: Record<string, unknown>;
  publicFields?: Record<string, unknown>;
  fallbackMessage: string;
};

/** Held by a tab while it signs in, apart from renewals and sign-outs. */
const ENTRY_LOCK = 'ma:enter';

type Entered = { user: AuthUser; contextId: string; accessExpiresAt: number };

/** Signed sign-out of the session this browser has now, which the new one replaces. */
async function farewell() {
  const now = await readLocalState();
  return now.state === 'active' ? signedFarewell(now) : undefined;
}

/** Makes a key, seals the fields for it and signs. Nothing of this is ever repeated. */
async function enter({ path, purpose, confidential, publicFields, fallbackMessage }: Entry) {
  // First the clock and the previous session, then a key: without one nothing is sealed.
  const [leaving, key] = await settleAll([farewell(), createBrowserKey()]);
  const encryptedEnvelope = await sealConfidentialFields(purpose, confidential, key.thumbprint);
  const data = {
    ...publicFields,
    encryptedEnvelope,
    publicKey: key.publicJwk,
    ...(leaving ? { farewell: leaving } : {}),
  };
  try {
    const { user, ...session } = await sendSigned<Entered>(
      path,
      { key, contextId: BOOTSTRAP, data },
      fallbackMessage
    );
    await keepOnlyBrowserKey(key.thumbprint);
    enterPageSession({ ...session, browserKey: key.thumbprint });
    announceSessionChange();
    return { user };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    // Refused for certain: there is no session for this key.
    if (error.status >= 400 && error.status < 500) await forgetBrowserKey(key.thumbprint);
    throw explainRefusedEnvelope(error);
  }
}

/**
 * Runs `task` while no other tab signs in, telling whether it had to wait for one. Always
 * taken before the lock of {@link exclusively}, which a renewal also holds.
 */
async function oneAtATime<T>(
  task: (waited: boolean) => Promise<T>,
  onWait?: () => void
): Promise<T> {
  if (!supportsAuthLock()) return task(false);
  const { locks } = navigator;
  const first = await locks.request(ENTRY_LOCK, { ifAvailable: true }, async (lock) =>
    lock ? { result: await task(false) } : null
  );
  if (first) return first.result;
  onWait?.();
  return locks.request(ENTRY_LOCK, {}, () => task(true));
}

/**
 * The session that another tab opened while this one waited, once the API confirms it.
 *
 * @param before Session of this page when the person pressed the button.
 * @returns `null` when there is none to use: this tab signs in by itself.
 */
async function sessionOfAnotherTab(before: string | null) {
  const now = await readLocalState();
  if (now.state !== 'active' || now.contextId === before) return null;
  const { contextId, browserKey, accessExpiresAt } = now;
  if (!(await browserKeyOf(browserKey))) return null;
  const response = await fetch('/api/auth/session', {
    headers: { 'x-missionapp-context': contextId },
    cache: 'no-store',
  });
  if (!response.ok) return null;
  const { data } = (await response.json()) as { data: Pick<AuthUser, 'role'> };
  enterPageSession({ contextId, browserKey, accessExpiresAt });
  return { user: data };
}

/**
 * Opens a session tied to a new key of this browser (ADR-0012), while no other tab
 * enters, renews or leaves. A sign-in that waited for another tab uses the session that tab
 * has just opened, and its own password is not sent.
 *
 * @param options.onWait Another tab is signing in: tell the person.
 * @throws {BrowserKeyUnavailableError} This browser cannot keep a key; nothing was sent.
 * @throws {ApiError} The refusal, for the form.
 */
export async function enterSigned(
  entry: Entry,
  options?: { onWait: () => void }
): Promise<{ user: Pick<AuthUser, 'role'> }> {
  try {
    const before = await pageContextId();
    return await oneAtATime(async (waited) => {
      // Only a sign-in: what a sign-up form asks for is another account.
      const shared =
        waited && entry.path === '/api/auth/login' ? await sessionOfAnotherTab(before) : null;
      return shared ?? exclusively(() => enter(entry));
    }, options?.onWait);
  } catch (error) {
    if (error instanceof ApiError || error instanceof BrowserKeyUnavailableError) throw error;
    console.error('[enter]', error);
    throw new ApiError(CONNECTION_ERROR, 0);
  }
}
