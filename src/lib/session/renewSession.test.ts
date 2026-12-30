import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BrowserKey } from '@/lib/signature/browserKeys';
import type { ActiveState, LocalState } from './localState';

vi.mock('@/lib/signature/signRequest', () => ({
  signRequest: async (
    key: BrowserKey,
    { contextId, data }: { contextId: string; data: unknown }
  ) => ({ body: JSON.stringify(data), headers: { by: key.thumbprint, context: contextId } }),
}));

const CONTEXT = '0190a1b2-0000-7000-8000-000000000001';
const OTHER = '0190a1b2-0000-7000-8000-000000000002';
const REFRESH = '/api/auth/refresh';
const CHECK = '/api/auth/refresh/check';
const RESUME = '/api/auth/refresh/resume';
const inSeconds = (seconds: number) => Math.floor(Date.now() / 1000) + seconds;

const FRESH = { kind: 'fresh', accessExpiresAt: expect.any(Number) };
const EXPIRED = { kind: 'ended', reason: 'expired' };
const WAITING = { kind: 'waiting' };

/** Exclusive lock shared by the tabs, like the browser's. */
function sharedLocks() {
  let last: Promise<unknown> = Promise.resolve();
  const requested: unknown[] = [];
  return {
    requested,
    request: <T>(name: string, options: unknown, task: () => Promise<T>) => {
      requested.push([name, options]);
      const run = last.then(task, task);
      last = run.catch(() => undefined);
      return run;
    },
  };
}

type Outcome = {
  status?: number;
  body?: object;
  /** The new package reaches the cookies. */
  arrives?: boolean;
  /** The connection drops before the answer. */
  lost?: boolean;
};
const DONE: Outcome = { arrives: true };
const LOST: Outcome = { lost: true };
const state = (name: string): Outcome => ({ body: { data: { state: name } } });

/** The site of one browser: every tab sees the same cookies. Answers follow the scripts. */
function fakeSite(start: LocalState, scripts: Record<string, Outcome[]> = {}) {
  let cookies = start;
  const sent: { path: string; init: RequestInit }[] = [];
  const next = { [REFRESH]: [DONE], [CHECK]: [], [RESUME]: [], ...scripts } as Record<
    string,
    Outcome[]
  >;
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const path = url.replace(location.origin, '');
    if (path === '/api/auth/local-state') return Response.json(cookies);
    sent.push({ path, init: init! });
    const { status = 200, body = {}, arrives, lost } = next[path].shift() ?? DONE;
    if (arrives && cookies.state === 'active') {
      const generation = cookies.generation + 1;
      cookies = { ...cookies, generation, accessExpiresAt: inSeconds(5400) };
    }
    if (lost) throw new TypeError('network error');
    return Response.json(body, { status });
  });
  vi.stubGlobal('fetch', fetchMock);
  return {
    fetchMock,
    sent,
    paths: () => sent.map(({ path }) => path),
    then: (path: string, ...outcomes: Outcome[]) => (next[path] = outcomes),
    set: (value: LocalState) => (cookies = value),
  };
}

let browserKey: string;
const active = (changes: Partial<ActiveState> = {}): ActiveState => ({
  state: 'active',
  contextId: CONTEXT,
  generation: 0,
  accessExpiresAt: inSeconds(-1),
  browserKey,
  ...changes,
});

/** A tab has its own copy of the module and shares locks, storage, keys and cookies. */
async function openTab() {
  vi.resetModules();
  return import('./renewSession');
}

const mark = () => JSON.parse(localStorage.getItem('ma:renewal-attempt') ?? 'null');

beforeEach(async () => {
  localStorage.clear();
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('navigator', { locks: sharedLocks() });
  const { createBrowserKey } = await import('@/lib/signature/browserKeys');
  browserKey = (await createBrowserKey()).thumbprint;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('renewing the session', () => {
  it('five tabs opened together renew once and all of them continue', async () => {
    const site = fakeSite(active());
    const tabs = [];
    for (let index = 0; index < 5; index++) tabs.push(await openTab());

    const results = [];
    const running = tabs.map((tab) => tab.renewSession(CONTEXT));
    for (const renewal of running) results.push(await renewal);

    expect(results).toEqual(Array(5).fill(FRESH));
    expect(site.paths()).toEqual([REFRESH]);
  });

  it('several requests of one tab share the same renewal', async () => {
    const site = fakeSite(active());
    const { renewSession } = await openTab();

    expect(renewSession(CONTEXT)).toBe(renewSession(CONTEXT));
    await renewSession(CONTEXT);
    expect(site.paths()).toEqual([REFRESH]);
  });

  it('signs with the key of the session and says which generation it saw', async () => {
    const locks = sharedLocks();
    vi.stubGlobal('navigator', { locks });
    const site = fakeSite(active({ generation: 4 }));
    const { renewSession } = await openTab();

    await renewSession(CONTEXT);

    expect(locks.requested).toEqual([['ma:auth', { mode: 'exclusive' }]]);
    expect(site.sent[0].init).toMatchObject({
      method: 'POST',
      body: '{"generation":4}',
      headers: { by: browserKey, context: CONTEXT },
      cache: 'no-store',
      redirect: 'error',
      signal: expect.any(AbortSignal),
    });
    expect(site.fetchMock.mock.calls[0]).toEqual([
      '/api/auth/local-state',
      { cache: 'no-store', signal: expect.any(AbortSignal) },
    ]);
  });

  it('does nothing while the access is valid, and renews a little before it ends', async () => {
    const site = fakeSite(active({ accessExpiresAt: inSeconds(47) }));
    const { renewSession } = await openTab();

    expect(await renewSession(CONTEXT)).toEqual(FRESH);
    expect(site.sent).toEqual([]);

    site.set(active({ accessExpiresAt: inSeconds(13) }));
    expect(await renewSession(CONTEXT)).toEqual(FRESH);
    expect(site.paths()).toEqual([REFRESH]);
  });

  it('chooses the moment once per generation, between 15 and 45 seconds before the end', async () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const site = fakeSite(active({ accessExpiresAt: inSeconds(33) }));
    const { renewSession } = await openTab();

    await renewSession(CONTEXT);
    // Checking again must not draw a new moment
    random.mockReturnValue(0.99);
    await renewSession(CONTEXT);
    expect(site.sent).toEqual([]);

    site.set(active({ accessExpiresAt: inSeconds(28) }));
    await renewSession(CONTEXT);
    expect(site.paths()).toEqual([REFRESH]);
  });

  it('trusts the clock of the server when the phone is wrong', async () => {
    const site = fakeSite(active({ accessExpiresAt: inSeconds(600) }));
    const { renewSession } = await openTab();
    vi.useFakeTimers({ now: Date.now() + 3_600_000, toFake: ['Date'] });
    const answer = site.fetchMock.getMockImplementation()!;
    const serverDate = new Date(Date.now() - 3_600_000).toUTCString();
    site.fetchMock.mockImplementation(async (...call) => {
      const response = await answer(...call);
      response.headers.set('date', serverDate);
      return response;
    });

    expect(await renewSession(CONTEXT)).toEqual(FRESH);
    expect(site.sent).toEqual([]);
  });

  it('without the key only a new sign-in works, and nothing is sent', async () => {
    const site = fakeSite(active({ browserKey: 'A'.repeat(43) }));
    const { renewSession } = await openTab();
    expect(await renewSession(CONTEXT)).toEqual(EXPIRED);
    expect(site.sent).toEqual([]);
  });

  it.each([
    [503, { code: 'E_AUTH_UNAVAILABLE', retryAfterSeconds: 7 }, 7],
    [429, { code: 'E_TOO_MANY_REQUESTS', retryAfterSeconds: 12 }, 12],
    [503, { code: 'E_REVOCATION_PENDING' }, 5],
    [503, { code: 'E_COOKIE_KEY_UNAVAILABLE' }, 5],
    [403, { code: 'E_INVALID_SIGNATURE' }, 5],
    [409, { code: 'E_REFRESH_NOT_DUE' }, 5],
  ])(
    'a refusal before the token is used (%s %o) can be tried again',
    async (status, body, wait) => {
      const site = fakeSite(active(), { [REFRESH]: [{ status, body }, DONE] });
      const { renewSession } = await openTab();

      const waiting = { kind: 'unavailable', retryAfterSeconds: wait };
      expect(await renewSession(CONTEXT)).toEqual(waiting);
      expect(mark()).toBeNull();
      expect(await renewSession(CONTEXT)).toEqual(FRESH);
      expect(site.paths()).toEqual([REFRESH, REFRESH]);
    }
  );

  it.each([
    [401, { code: 'E_SESSION_ENDED' }, EXPIRED],
    [401, { code: 'E_REFRESH_REUSED' }, { kind: 'ended', reason: 'security' }],
    [409, { code: 'E_SESSION_CONFLICT' }, { kind: 'conflict' }],
    [409, { code: 'E_CONTEXT_CHANGED' }, { kind: 'changed' }],
  ])('a %s %o is final', async (status, body, result) => {
    fakeSite(active(), { [REFRESH]: [{ status, body }] });
    const { renewSession } = await openTab();
    expect(await renewSession(CONTEXT)).toEqual(result);
    expect(mark()).toBeNull();
  });

  it.each<[LocalState, object]>([
    [{ state: 'absent' }, EXPIRED],
    [{ state: 'conflict' }, { kind: 'conflict' }],
    [{ state: 'several' } as LocalState, { kind: 'changed' }],
    [{ state: 'unavailable' }, { kind: 'unavailable', retryAfterSeconds: 5 }],
  ])('with cookies %o there is nothing to send', async (cookies, result) => {
    const site = fakeSite(cookies);
    const { renewSession } = await openTab();
    expect(await renewSession(CONTEXT)).toEqual(result);
    expect(site.sent).toEqual([]);
  });

  it('never renews the session of another account that signed in meanwhile', async () => {
    const site = fakeSite(active({ contextId: OTHER }));
    const { renewSession } = await openTab();
    expect(await renewSession(CONTEXT)).toEqual({ kind: 'changed' });
    expect(site.sent).toEqual([]);
  });

  it('waits when this server does not answer', async () => {
    const waiting = { kind: 'unavailable', retryAfterSeconds: 5 };
    const { renewSession } = await openTab();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    expect(await renewSession(CONTEXT)).toEqual(waiting);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 500 })));
    expect(await renewSession(CONTEXT)).toEqual(waiting);
  });

  it('without Web Locks nothing is sent', async () => {
    vi.stubGlobal('navigator', {});
    const site = fakeSite(active());
    const { renewSession } = await openTab();
    expect(await renewSession(CONTEXT)).toEqual({ kind: 'unsupported' });
    expect(site.sent).toEqual([]);
  });
});

describe('a renewal without an answer', () => {
  it('uses the new package when only the answer was lost', async () => {
    const site = fakeSite(active(), { [REFRESH]: [{ arrives: true, lost: true }] });
    const { renewSession } = await openTab();
    expect(await renewSession(CONTEXT)).toEqual(FRESH);
    expect(site.paths()).toEqual([REFRESH]);
    expect(mark()).toBeNull();
  });

  it.each([
    ['current', LOST],
    ['recoverable', LOST],
    ['recoverable', { status: 503, body: { code: 'E_REFRESH_UNCERTAIN' } }],
    ['recoverable', { status: 502 }],
    ['recoverable', { status: 500, body: { code: 'E_INTERNAL_SERVER_ERROR' } }],
    ['recoverable', { status: 409, body: { code: 'E_GENERATION_CHANGED' } }],
  ])('asks what happened (%s, %o) and then recovers by itself, once', async (found, first) => {
    const site = fakeSite(active(), {
      [REFRESH]: [first],
      [CHECK]: [state(found)],
      [RESUME]: [DONE],
    });
    const { renewSession } = await openTab();

    expect(await renewSession(CONTEXT)).toEqual(FRESH);

    expect(site.paths()).toEqual([REFRESH, CHECK, RESUME]);
    expect(mark()).toBeNull();
  });

  it('signs in again, only here, when the token was used long ago', async () => {
    const site = fakeSite(active(), { [REFRESH]: [LOST], [CHECK]: [state('old')] });
    const { renewSession } = await openTab();
    expect(await renewSession(CONTEXT)).toEqual(EXPIRED);
    expect(site.paths()).toEqual([REFRESH, CHECK]);
    expect(mark()).toBeNull();
  });

  it.each([
    ['check', { [CHECK]: [{ status: 401, body: { code: 'E_SESSION_ENDED' } }] }],
    [
      'resume',
      {
        [CHECK]: [state('recoverable')],
        [RESUME]: [{ status: 409, body: { code: 'E_REFRESH_RECOVERY_EXPIRED' } }],
      },
    ],
  ])('ends when the %s says that the session is over', async (_step, scripts) => {
    fakeSite(active(), { [REFRESH]: [LOST], ...scripts });
    const { renewSession } = await openTab();
    expect(await renewSession(CONTEXT)).toEqual(EXPIRED);
    expect(mark()).toBeNull();
  });

  it('retries by itself only once, whatever the tab and after a reload', async () => {
    const site = fakeSite(active(), {
      [REFRESH]: [LOST],
      [CHECK]: Array(4).fill(state('current')),
      [RESUME]: [LOST],
    });
    const first = await openTab();
    expect(await first.renewSession(CONTEXT)).toEqual(WAITING);
    expect(mark()).toEqual({
      contextId: CONTEXT,
      generation: 0,
      start: expect.any(Number),
      pending: true,
      retryUsed: true,
    });

    const reloaded = await openTab();
    expect(await reloaded.renewSession(CONTEXT)).toEqual(WAITING);
    expect(await reloaded.renewSession(CONTEXT)).toEqual(WAITING);
    expect(site.paths()).toEqual([REFRESH, CHECK, RESUME, CHECK]);

    site.then(RESUME, DONE);
    expect(await reloaded.renewSession(CONTEXT, { byPerson: true })).toEqual(FRESH);
    expect(mark()).toBeNull();
    // The dangerous route was used exactly once.
    expect(site.paths().filter((path) => path === REFRESH)).toHaveLength(1);
  });

  it('asks again when the retry itself got no answer', async () => {
    const site = fakeSite(active(), {
      [REFRESH]: [LOST],
      [CHECK]: [state('current'), state('old')],
      [RESUME]: [LOST],
    });
    const { renewSession } = await openTab();
    expect(await renewSession(CONTEXT)).toEqual(WAITING);
    expect(await renewSession(CONTEXT, { byPerson: true })).toEqual(EXPIRED);
    expect(site.paths()).toEqual([REFRESH, CHECK, RESUME, CHECK]);
  });

  it('an old note does not hold back the renewal of a later generation', async () => {
    const old = { contextId: CONTEXT, generation: 0, start: 1, pending: true, retryUsed: true };
    localStorage.setItem('ma:renewal-attempt', JSON.stringify(old));
    const site = fakeSite(active({ generation: 1 }));
    const { renewSession } = await openTab();
    expect(await renewSession(CONTEXT)).toEqual(FRESH);
    expect(site.paths()).toEqual([REFRESH]);
  });

  it('a refused retry waits what the API asks, and the next one does not ask twice', async () => {
    const limited = { status: 429, body: { code: 'E_TOO_MANY_REQUESTS', retryAfterSeconds: 6 } };
    const site = fakeSite(active(), {
      [REFRESH]: [LOST],
      [CHECK]: Array(3).fill(state('current')),
      [RESUME]: [limited, limited, DONE],
    });
    const { renewSession } = await openTab();
    const waiting = { kind: 'waiting', retryAfterSeconds: 6 };
    expect(await renewSession(CONTEXT)).toEqual(waiting);
    expect(await renewSession(CONTEXT, { byPerson: true })).toEqual(waiting);
    // Half a minute later the answer is old: it asks again before repeating.
    vi.useFakeTimers({ now: Date.now() + 31_000, toFake: ['Date'] });
    expect(await renewSession(CONTEXT, { byPerson: true })).toEqual(FRESH);
    expect(site.paths()).toEqual([REFRESH, CHECK, RESUME, RESUME, CHECK, RESUME]);
  });

  it.each([LOST, { status: 429, body: { code: 'E_TOO_MANY_REQUESTS' } }, { status: 503 }])(
    'keeps the doubt when nobody can tell (%o)',
    async (answer) => {
      const site = fakeSite(active(), { [REFRESH]: [LOST], [CHECK]: [answer] });
      const { renewSession } = await openTab();
      expect(await renewSession(CONTEXT)).toEqual(WAITING);
      expect(site.paths()).toEqual([REFRESH, CHECK]);
      expect(mark()).toMatchObject({ retryUsed: false });
    }
  );

  it('ends when the cookies are gone, and waits when they cannot be read', async () => {
    const site = fakeSite(active(), { [REFRESH]: [LOST] });
    const answer = site.fetchMock.getMockImplementation()!;
    const cookiesAfter = async (cookies: LocalState) => {
      site.set(active());
      site.then(REFRESH, LOST);
      localStorage.clear();
      site.fetchMock.mockImplementation(async (...call) => {
        if (call[0].endsWith(REFRESH)) site.set(cookies);
        return answer(...call);
      });
      return (await openTab()).renewSession(CONTEXT);
    };
    expect(await cookiesAfter({ state: 'absent' })).toEqual(EXPIRED);
    expect(await cookiesAfter({ state: 'unavailable' })).toEqual(WAITING);
    expect(await cookiesAfter(active({ contextId: OTHER }))).toEqual({ kind: 'changed' });
  });

  it('asks first when the cookies went back to a generation it had left', async () => {
    const site = fakeSite(active({ generation: 1 }), { [CHECK]: [state('old')] });
    const { renewSession } = await openTab();
    expect(await renewSession(CONTEXT)).toEqual(FRESH);

    site.set(active({ generation: 1 }));
    // A confirmed renewal is written to the key; the old cookies must not reach `refresh`.
    expect(await renewSession(CONTEXT)).toEqual(EXPIRED);
    expect(site.paths()).toEqual([REFRESH, CHECK]);
  });

  it('with blocked storage a tab still uses the dangerous route once', async () => {
    const blocked = () => {
      throw new DOMException('blocked', 'SecurityError');
    };
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked, removeItem: blocked });
    const site = fakeSite(active(), { [REFRESH]: [LOST], [CHECK]: [LOST, LOST] });
    const { renewSession } = await openTab();

    await renewSession(CONTEXT);
    await renewSession(CONTEXT);
    expect(site.paths()).toEqual([REFRESH, CHECK, CHECK]);
  });

  it('ignores a note from an older version or another session', async () => {
    const notes = [`${CONTEXT}:0`, JSON.stringify({ contextId: OTHER, pending: true })];
    for (const [generation, left] of notes.entries()) {
      localStorage.setItem('ma:renewal-attempt', left);
      const site = fakeSite(active({ generation }));
      const { renewSession } = await openTab();
      expect(await renewSession(CONTEXT)).toEqual(FRESH);
      expect(site.paths()).toEqual([REFRESH]);
    }
  });
});
