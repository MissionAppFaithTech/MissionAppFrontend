// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { issueClearReceipt, matchesClearReceipt } from './clearReceipt';
import { cookiesForSignIn } from './sessionCookies';
import { nowInSeconds, randomKey, testKeys, testSession } from '@/test/sealedSession';

const keys = testKeys();
const now = nowInSeconds();

async function sessionHeader() {
  const { contents, proof } = testSession();
  const cookies = await cookiesForSignIn(contents, proof, keys);
  return cookies.map(({ name, value }) => `${name}=${value}`).join('; ');
}

afterEach(() => vi.unstubAllEnvs());

/** Keys as a server that has just started reads them. */
async function keysOfServer(receipts: Record<string, string>, cookies: Record<string, string>) {
  vi.resetModules();
  vi.stubEnv('SESSION_COOKIE_KEYS_JSON', JSON.stringify(cookies));
  vi.stubEnv('SESSION_COOKIE_ACTIVE_KID', Object.keys(cookies)[0]);
  vi.stubEnv('SESSION_ACTION_KEYS_JSON', JSON.stringify(receipts));
  vi.stubEnv('SESSION_ACTION_ACTIVE_KID', Object.keys(receipts)[0]);
  const { actionKeys } = await import('./clearReceipt');
  return actionKeys();
}

describe('keys of the receipts', () => {
  it('are never one of the session cookies, not even an old one', async () => {
    const shared = randomKey();
    const cookies = { k2: randomKey(), k1: shared };
    await expect(keysOfServer({ a2: randomKey(), a1: shared }, cookies)).rejects.toThrow(
      /share a key/
    );
    await expect(keysOfServer({ a1: randomKey() }, cookies)).resolves.toMatchObject({
      active: 'a1',
    });
  });
});

describe('receipt for cleaning a conflict', () => {
  it('is worth two minutes, for the cookies that the screen saw', async () => {
    const seen = `${await sessionHeader()}; ${await sessionHeader()}`;
    const receipt = await issueClearReceipt(seen, keys, now);

    await expect(matchesClearReceipt(receipt, seen, keys, now + 119)).resolves.toBe(true);
    await expect(matchesClearReceipt(receipt, seen, keys, now + 120)).resolves.toBe(false);
  });

  it('counts the two minutes on the clock of the server', async () => {
    const seen = await sessionHeader();
    const receipt = await issueClearReceipt(seen, keys);
    await expect(matchesClearReceipt(receipt, seen, keys)).resolves.toBe(true);
    const later = nowInSeconds() + 121;
    await expect(matchesClearReceipt(receipt, seen, keys, later)).resolves.toBe(false);
  });

  it('does not depend on the order, nor on cookies that are not of a session', async () => {
    const [one, other] = [await sessionHeader(), await sessionHeader()];
    const receipt = await issueClearReceipt(`theme=dark; ${one}; ${other}`, keys, now);
    const again = `${other}; ${one}; theme=light`;
    await expect(matchesClearReceipt(receipt, again, keys, now)).resolves.toBe(true);
  });

  it('clears nothing once the browser has another session', async () => {
    const [kept, replaced] = [await sessionHeader(), await sessionHeader()];
    const seen = `${kept}; ${replaced}`;
    const receipt = await issueClearReceipt(seen, keys, now);
    const signedInAgain = await sessionHeader();

    for (const header of [
      signedInAgain,
      `${seen}; ${signedInAgain}`,
      `${kept}; ${signedInAgain}`,
      '',
    ]) {
      await expect(matchesClearReceipt(receipt, header, keys, now)).resolves.toBe(false);
    }
  });

  it('is only what this server sealed, and says nothing about the sessions', async () => {
    const seen = await sessionHeader();
    const receipt = await issueClearReceipt(seen, keys, now);
    const [name] = seen.split('=');
    expect(Buffer.from(receipt, 'base64url').toString()).not.toContain(name);

    const elsewhere = await issueClearReceipt(seen, testKeys('other'), now);
    const aSession = seen.split('; ').at(-1)!.split('=')[1];
    for (const forged of ['', 'x', `${receipt}x`, elsewhere, aSession]) {
      await expect(matchesClearReceipt(forged, seen, keys, now)).resolves.toBe(false);
    }
  });
});
