import { randomUUID } from 'node:crypto';
import { CompactEncrypt } from 'jose';
import { describe, expect, it, vi } from 'vitest';
import { proofCookie, tokensCookie } from './names';
import { newProof, proofDigest } from './proof';
import { readSession } from './readSession';
import {
  openSession,
  parseSessionKeys,
  sealSession,
  sessionKeys,
  type SessionContents,
  type SessionKeys,
} from './sealedSession';
import {
  cookiesForRenewal,
  cookiesForSignIn,
  cookiesForSignOut,
  cookiesToRemove,
  type CookieToSet,
} from './sessionCookies';
import { nowInSeconds, randomKey, renewed, testKeys, testSession } from '@/test/sealedSession';

const keys = testKeys();
const read = (header: string | null, now?: number, using: SessionKeys = keys) =>
  readSession(header, () => using, now);

/** A browser: applies what the server sets and sends back what it holds. */
class Browser {
  readonly jar = new Map<string, string>();

  apply(cookies: CookieToSet[]) {
    for (const { name, value, options } of cookies) {
      if (options.expires.getTime() <= Date.now()) this.jar.delete(name);
      else this.jar.set(name, value);
    }
    return this;
  }

  get header() {
    return [...this.jar].map(([name, value]) => `${name}=${value}`).join('; ');
  }
}

async function signedIn(overrides: Partial<SessionContents> = {}, browser = new Browser()) {
  const { contents, proof } = testSession(overrides);
  browser.apply(await cookiesForSignIn(contents, proof, keys));
  return { contents, proof, browser };
}

const opened = (contents: SessionContents) => ({ v: 8, aud: 'missionapp-bff', ...contents });

describe('session cookies', () => {
  it('a sign-in creates one proof and one package that only this server can read', async () => {
    const { contents, browser } = await signedIn();

    expect([...browser.jar.keys()]).toEqual([
      proofCookie(contents.contextId),
      tokensCookie(contents.contextId, 0),
    ]);
    expect(browser.header).not.toContain(contents.accessToken);
    expect(browser.header).not.toContain(contents.refreshToken);
    expect(await read(browser.header)).toEqual({
      kind: 'session',
      session: opened(contents),
      leftovers: [],
    });
  });

  it('are HttpOnly, for the whole site, and end with the session', async () => {
    const { contents, proof } = testSession();
    const [proofToSet, tokens] = await cookiesForSignIn(contents, proof, keys);

    for (const { options } of [proofToSet, tokens]) {
      expect(options).toMatchObject({ httpOnly: true, sameSite: 'lax', path: '/' });
      expect(options).not.toHaveProperty('domain');
    }
    expect(proofToSet.options.expires.getTime()).toBe(contents.exp * 1000);
    expect(tokens.options.expires.getTime()).toBe(contents.idleExpiresAt * 1000);
  });

  it('a renewal alternates the slot, ends the used package and never touches the proof', async () => {
    const { contents, proof, browser } = await signedIn();
    let current = contents;

    for (let generation = 1; generation <= 4; generation++) {
      const reading = await read(browser.header);
      if (reading.kind !== 'session') throw new Error('expected a session');
      current = renewed(current);
      const cookies = await cookiesForRenewal(reading.session, current, keys);

      expect(cookies.map(({ name }) => name)).not.toContain(proofCookie(contents.contextId));
      browser.apply(cookies);
      expect(browser.jar.size).toBe(2);
      expect(browser.jar.get(proofCookie(contents.contextId))).toBe(proof);
      expect(await read(browser.header)).toMatchObject({ session: { generation } });
    }
  });

  it.each<[string, Partial<SessionContents>]>([
    ['another person', { sub: randomUUID() }],
    ['another session', { fid: randomUUID() }],
    ['another start', { loginAt: 1 }],
    ['another role', { role: 'ADMIN' }],
    ['another end', { exp: nowInSeconds() + 9_000_000 }],
    ['another epoch', { writerEpoch: 'dev-2' }],
    ['a skipped generation', { generation: 2 }],
    ['the same generation', { generation: 0 }],
  ])('refuses a renewal that brings %s', async (_, change) => {
    const { contents, browser } = await signedIn();
    const reading = await read(browser.header);
    if (reading.kind !== 'session') throw new Error('expected a session');

    await expect(
      cookiesForRenewal(reading.session, { ...renewed(contents), ...change }, keys)
    ).rejects.toThrow('does not follow');
  });

  it('refuses a package that would not fit in the request', async () => {
    const { contents, proof } = testSession({ accessToken: 'x'.repeat(3000) });
    await expect(cookiesForSignIn(contents, proof, keys)).rejects.toThrow('too large');
  });

  it('signing out ends the three cookies of that session only', async () => {
    const { contents, browser } = await signedIn();
    const other = await signedIn({}, browser);

    browser.apply(cookiesForSignOut(contents.contextId));

    expect(cookiesForSignOut(contents.contextId).map(({ value }) => value)).toEqual(['', '', '']);
    expect(await read(browser.header)).toMatchObject({ session: { fid: other.contents.fid } });
  });
});

describe('reading the session of a request', () => {
  it('has none without session cookies', async () => {
    for (const header of [null, '', 'theme=dark; ma-device=x']) {
      expect(await read(header)).toEqual({ kind: 'none', leftovers: [] });
    }
  });

  it('uses the newest of two packages that follow each other, in any order', async () => {
    const { contents, proof } = testSession();
    const next = renewed(contents);
    const pairs = [
      `${proofCookie(contents.contextId)}=${proof}`,
      `${tokensCookie(contents.contextId, 0)}=${await sealSession(contents, keys)}`,
      `${tokensCookie(contents.contextId, 1)}=${await sealSession(next, keys)}`,
    ];

    for (const header of [pairs.join('; '), pairs.toReversed().join('; ')]) {
      expect(await read(header)).toMatchObject({ kind: 'session', session: { generation: 1 } });
    }
  });

  it('never falls back to the older package when the newer one is damaged', async () => {
    const { contents, proof } = testSession();
    const sealed = await sealSession(renewed(contents), keys);
    const header = [
      `${proofCookie(contents.contextId)}=${proof}`,
      `${tokensCookie(contents.contextId, 0)}=${await sealSession(contents, keys)}`,
      `${tokensCookie(contents.contextId, 1)}=${sealed.slice(0, -4)}AAAA`,
    ].join('; ');

    expect(await read(header)).toMatchObject({ kind: 'conflict' });
  });

  it.each<[string, (contents: SessionContents) => SessionContents]>([
    ['a gap between generations', (c) => ({ ...renewed(c), generation: 3 })],
    ['another person', (c) => ({ ...renewed(c), sub: randomUUID() })],
    ['another sign-in time', (c) => ({ ...renewed(c), loginAt: c.loginAt - 1 })],
  ])('refuses two packages with %s', async (_, change) => {
    const { contents, proof } = testSession({ loginAt: nowInSeconds() - 60 });
    const header = [
      `${proofCookie(contents.contextId)}=${proof}`,
      `${tokensCookie(contents.contextId, 0)}=${await sealSession(contents, keys)}`,
      `${tokensCookie(contents.contextId, 1)}=${await sealSession(change(contents), keys)}`,
    ].join('; ');

    expect(await read(header)).toMatchObject({ kind: 'conflict' });
  });

  it('refuses a package under another session, slot or browser', async () => {
    const { contents, proof } = testSession();
    const sealed = await sealSession(contents, keys);
    const other = randomUUID();
    const headers = [
      `${proofCookie(other)}=${proof}; ${tokensCookie(other, 0)}=${sealed}`,
      `${proofCookie(contents.contextId)}=${proof}; ${tokensCookie(contents.contextId, 1)}=${sealed}`,
      `${proofCookie(contents.contextId)}=${newProof()}; ${tokensCookie(contents.contextId, 0)}=${sealed}`,
      `${proofCookie(contents.contextId)}=short; ${tokensCookie(contents.contextId, 0)}=${sealed}`,
    ];

    for (const header of headers) expect(await read(header)).toMatchObject({ kind: 'conflict' });
  });

  it('never chooses between two sessions, repeated names or too many cookies', async () => {
    const { browser } = await signedIn();
    const alone = browser.header;
    await signedIn({}, browser);
    const tooMany = Array.from({ length: 13 }, () => `${proofCookie(randomUUID())}=${newProof()}`);

    expect(await read(browser.header)).toMatchObject({ kind: 'conflict' });
    expect(await read(`${alone}; ${alone.split('; ')[0]}`)).toMatchObject({ kind: 'conflict' });
    expect(await read(tooMany.join('; '))).toMatchObject({ kind: 'conflict' });
    expect(await read(`${proofCookie('not-a-uuid')}=${newProof()}`)).toMatchObject({
      kind: 'conflict',
      names: [proofCookie('not-a-uuid')],
    });
    expect(await read(`${tokensCookie(randomUUID(), 0).slice(0, -1)}7=x`)).toMatchObject({
      kind: 'conflict',
    });
  });

  it('ignores what is left of ended sessions and says which cookies they are', async () => {
    const { contents, browser } = await signedIn();
    const [loneProof, lonePackage] = [randomUUID(), testSession().contents];
    browser.jar.set(proofCookie(loneProof), newProof());
    browser.jar.set(tokensCookie(lonePackage.contextId, 0), await sealSession(lonePackage, keys));
    const leftovers = [proofCookie(loneProof), tokensCookie(lonePackage.contextId, 0)];

    expect(await read(browser.header)).toEqual({
      kind: 'session',
      session: opened(contents),
      leftovers,
    });

    browser.apply(cookiesToRemove(leftovers));
    expect(await read(browser.header)).toMatchObject({ kind: 'session', leftovers: [] });
  });

  it('an expired access is still a session, until the exact second it ends', async () => {
    const { contents, browser } = await signedIn();

    expect(await read(browser.header, contents.accessExpiresAt + 1)).toMatchObject({
      kind: 'session',
    });
    expect(await read(browser.header, contents.idleExpiresAt - 1)).toMatchObject({
      kind: 'session',
    });
    expect(await read(browser.header, contents.idleExpiresAt)).toEqual({
      kind: 'none',
      leftovers: [...browser.jar.keys()],
    });
  });

  it.each<[string, (now: number) => Partial<SessionContents>]>([
    ['starts in the future', (now) => ({ loginAt: now + 60 })],
    ['has an access that ends before it starts', (now) => ({ accessExpiresAt: now })],
    ['has an access longer than the session', (now) => ({ idleExpiresAt: now + 5_399 })],
    ['outlives its own limit', (now) => ({ exp: now + 604_799 })],
  ])('refuses a session that %s', async (_, change) => {
    const now = nowInSeconds();
    const { contents, proof } = testSession({ loginAt: now });
    const sealed = await sealSession({ ...contents, ...change(now) }, keys);
    const header = `${proofCookie(contents.contextId)}=${proof}; ${tokensCookie(contents.contextId, 0)}=${sealed}`;

    expect(await read(header, now)).toMatchObject({ kind: 'conflict' });
  });

  it('accepts limits that coincide, near the end of the 90 days', async () => {
    const end = nowInSeconds() + 60;
    const { browser } = await signedIn({
      loginAt: end - 7_776_000,
      accessExpiresAt: end,
      idleExpiresAt: end,
      exp: end,
    });
    expect(await read(browser.header)).toMatchObject({ kind: 'session' });
  });

  it('reads up to 12 session cookies, and tolerates spaces between them', async () => {
    const { contents, browser } = await signedIn();
    for (let index = 0; index < 10; index++) browser.jar.set(proofCookie(randomUUID()), newProof());

    expect(browser.jar.size).toBe(12);
    expect(await read(browser.header.replaceAll('; ', '  ;  '))).toMatchObject({
      kind: 'session',
      session: { fid: contents.fid },
    });
  });

  it('refuses a proof that is not exactly the one it created', async () => {
    const { contents, proof } = testSession();
    const sealed = `${tokensCookie(contents.contextId, 0)}=${await sealSession(contents, keys)}`;

    for (const altered of [`${proof}=`, `${proof}A`, `A${proof}`]) {
      expect(proofDigest(altered)).toBeNull();
      expect(await read(`${proofCookie(contents.contextId)}=${altered}; ${sealed}`)).toMatchObject({
        kind: 'conflict',
      });
    }
  });

  it('does not hide an unexpected failure as a missing key', async () => {
    const { browser } = await signedIn();
    const failure = new Error('unexpected');
    await expect(
      readSession(browser.header, () => {
        throw failure;
      })
    ).rejects.toBe(failure);
  });

  it('accepts a sign-in up to 5 seconds ahead of this clock', async () => {
    const now = nowInSeconds();
    const { browser } = await signedIn({ loginAt: now + 5 });
    expect(await read(browser.header, now)).toMatchObject({ kind: 'session' });
  });
});

describe('cookie keys', () => {
  it('a missing key is a problem of the server, never of the cookie', async () => {
    const { browser } = await signedIn();

    expect(await read(browser.header, undefined, testKeys('k2'))).toEqual({ kind: 'unavailable' });
    expect(await readSession(browser.header, () => parseSessionKeys(undefined, undefined))).toEqual(
      { kind: 'unavailable' }
    );
  });

  it('replacing the key signs nobody out', async () => {
    const [oldKey, newKey] = [randomKey(), randomKey()];
    const before = parseSessionKeys(JSON.stringify({ k1: oldKey }), 'k1');
    const after = parseSessionKeys(JSON.stringify({ k1: oldKey, k2: newKey }), 'k2');
    const { contents } = testSession();

    expect(await openSession(await sealSession(contents, before), after)).toEqual(opened(contents));
    await expect(openSession(await sealSession(contents, after), before)).rejects.toThrow(
      'key unavailable'
    );
  });

  it.each(['ADMIN', 'MISSIONARY', 'SUPPORTER'] as const)(
    'seals a session of a %s',
    async (role) => {
      const { contents } = testSession({ role });
      expect(await openSession(await sealSession(contents, keys), keys)).toEqual(opened(contents));
    }
  );

  it('come from the settings of this server', async () => {
    vi.stubEnv('SESSION_COOKIE_KEYS_JSON', JSON.stringify({ k9: randomKey() }));
    vi.stubEnv('SESSION_COOKIE_ACTIVE_KID', 'k9');
    expect(sessionKeys().active).toBe('k9');
    vi.unstubAllEnvs();
  });

  it('opens only what was sealed with the one algorithm it uses', async () => {
    const { contents } = testSession();
    const other = await new CompactEncrypt(
      new Uint8Array(Buffer.from(JSON.stringify(opened(contents))))
    )
      .setProtectedHeader({ alg: 'dir', enc: 'A128CBC-HS256', kid: keys.active })
      .encrypt(keys.keys.get(keys.active)!);
    expect(await openSession(other, keys)).toBeNull();
  });

  it('a package from before the browser keys counts as an ended session, not as a conflict', async () => {
    const { contents, browser } = await signedIn();
    const { browserJwk: _jwk, browserKey: _key, ...older } = contents;
    const sealed = await new CompactEncrypt(
      new Uint8Array(Buffer.from(JSON.stringify({ ...older, v: 7, aud: 'missionapp-bff' })))
    )
      .setProtectedHeader({ alg: 'dir', enc: 'A256GCM', kid: keys.active })
      .encrypt(keys.keys.get(keys.active)!);
    browser.jar.set(tokensCookie(contents.contextId, 0), sealed);

    const reading = await read(browser.header);

    expect(reading).toEqual({ kind: 'none', leftovers: [...browser.jar.keys()] });
  });

  it('a renewal never changes the key of the session', async () => {
    const { contents, browser } = await signedIn();
    const { browserJwk, browserKey } = testSession().contents;
    const next = { ...renewed(contents), browserJwk, browserKey };
    const [session] = [await openSession([...browser.jar.values()][1], keys)];
    await expect(cookiesForRenewal(session as never, next, keys)).rejects.toThrow(
      'does not follow'
    );
  });

  it('another key with the same name opens nothing', async () => {
    const sealed = await sealSession(testSession().contents, testKeys());
    expect(await openSession(sealed, keys)).toBeNull();
  });

  it('only seals contents that it would accept back', async () => {
    const { contents } = testSession();
    await expect(sealSession({ ...contents, sub: 'x' }, keys)).rejects.toThrow();
    await expect(
      sealSession({ ...contents, browserJwk: { ...contents.browserJwk, d: 'x' } as never }, keys)
    ).rejects.toThrow();
    for (const refreshToken of ['', `${contents.refreshToken}A`]) {
      await expect(sealSession({ ...contents, refreshToken }, keys)).rejects.toThrow();
    }
  });

  it.each([
    ['no keys', undefined, 'k1'],
    ['a text', 'secret', 'k1'],
    ['a short key', JSON.stringify({ k1: 'YWJj' }), 'k1'],
    ['one short key among good ones', JSON.stringify({ k1: randomKey(), k0: 'YWJj' }), 'k1'],
    ['an unknown active key', JSON.stringify({ k1: randomKey() }), 'k2'],
    ['no active key', JSON.stringify({ k1: randomKey() }), undefined],
  ])('refuses %s, without showing it', (_, json, active) => {
    expect(() => parseSessionKeys(json, active)).toThrow(/^Session cookie key unavailable$/);
  });
});

describe('several sessions in one browser', () => {
  /** Every order of a list. */
  const ordersOf = <T>(items: T[]): T[][] =>
    items.length < 2
      ? [items]
      : items.flatMap((item, at) =>
          ordersOf(items.toSpliced(at, 1)).map((rest) => [item, ...rest])
        );

  /** Cookies of each session, so that they can be sent in any order. */
  async function sessionsOf(sub: string, starts: number[]) {
    const sessions = [];
    for (const loginAt of starts) {
      const { contents, browser } = await signedIn({ sub, loginAt });
      sessions.push({ contextId: contents.contextId, header: browser.header });
    }
    return sessions;
  }
  const headerOf = (sessions: { header: string }[]) =>
    sessions.map(({ header }) => header).join('; ');

  it('of one person: the latest sign-in is chosen', async () => {
    const now = nowInSeconds();
    const sessions = await sessionsOf(randomUUID(), [now - 30, now - 10, now - 20]);
    const reading = await read(headerOf(sessions));

    expect(reading).toMatchObject({
      kind: 'several',
      latest: { contextId: sessions[1].contextId },
    });
    if (reading.kind !== 'several') throw new Error('expected several sessions');
    expect(reading.older.map(({ contextId }) => contextId).sort()).toEqual(
      [sessions[0].contextId, sessions[2].contextId].sort()
    );
  });

  it('started together: every one of the 24 orders chooses the same', async () => {
    const start = nowInSeconds() - 10;
    const sessions = await sessionsOf(randomUUID(), [start, start, start, start]);
    const highest = sessions
      .map(({ contextId }) => contextId)
      .sort()
      .at(-1);

    const orders = ordersOf(sessions);
    expect(orders).toHaveLength(24);
    for (const order of orders) {
      expect(await read(headerOf(order))).toMatchObject({
        kind: 'several',
        latest: { contextId: highest },
      });
    }
  });

  it('of different people: nobody is chosen', async () => {
    const [mine] = await sessionsOf(randomUUID(), [nowInSeconds() - 10]);
    const [theirs] = await sessionsOf(randomUUID(), [nowInSeconds() - 5]);
    const reading = await read(headerOf([mine, theirs]));
    expect(reading.kind).toBe('conflict');
  });
});
