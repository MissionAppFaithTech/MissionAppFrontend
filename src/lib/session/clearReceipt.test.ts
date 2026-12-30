// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { issueClearReceipt, matchesClearReceipt } from './clearReceipt';
import { cookiesForSignIn } from './sessionCookies';
import { nowInSeconds, testKeys, testSession } from '@/test/sealedSession';

const keys = testKeys();
const now = nowInSeconds();

async function sessionHeader() {
  const { contents, proof } = testSession();
  const cookies = await cookiesForSignIn(contents, proof, keys);
  return cookies.map(({ name, value }) => `${name}=${value}`).join('; ');
}

describe('receipt for cleaning a conflict', () => {
  it('is worth two minutes, for the cookies that the screen saw', async () => {
    const seen = `${await sessionHeader()}; ${await sessionHeader()}`;
    const receipt = await issueClearReceipt(seen, keys, now);

    await expect(matchesClearReceipt(receipt, seen, keys, now + 119)).resolves.toBe(true);
    await expect(matchesClearReceipt(receipt, seen, keys, now + 120)).resolves.toBe(false);
  });

  it('does not depend on the order, nor on cookies that are not of a session', async () => {
    const [one, other] = [await sessionHeader(), await sessionHeader()];
    const receipt = await issueClearReceipt(`theme=dark; ${one}; ${other}`, keys, now);
    const again = `${other}; ${one}; theme=light`;
    await expect(matchesClearReceipt(receipt, again, keys, now)).resolves.toBe(true);
  });

  it('clears nothing once the browser has another session', async () => {
    const seen = `${await sessionHeader()}; ${await sessionHeader()}`;
    const receipt = await issueClearReceipt(seen, keys, now);
    const signedInAgain = await sessionHeader();

    for (const header of [signedInAgain, `${seen}; ${signedInAgain}`, '']) {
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
