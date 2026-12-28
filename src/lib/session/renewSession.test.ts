import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LocalState } from './renewSession';

const CONTEXT = '0190a1b2-0000-7000-8000-000000000001';
const OTHER = '0190a1b2-0000-7000-8000-000000000002';
const inSeconds = (seconds: number) => Math.floor(Date.now() / 1000) + seconds;

const fresh = { kind: 'fresh', accessExpiresAt: expect.any(Number) };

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

type Answer = { status?: number; body?: object } | 'lost' | 'arrives late' | 'signed out';

/** The BFF of one browser: every tab sees the same cookies. */
function fakeServer(start: LocalState, answer: Answer = {}) {
  let state = start;
  const renewals: unknown[] = [];
  const advance = () => {
    if (state.state !== 'active') return;
    state = { ...state, generation: state.generation + 1, accessExpiresAt: inSeconds(5400) };
  };
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/auth/local-state') return Response.json(state);
    renewals.push(JSON.parse(String(init?.body)));
    if (answer === 'arrives late') advance();
    if (answer === 'signed out') state = { state: 'absent' };
    if (typeof answer === 'string') throw new TypeError('network error');
    if ((answer.status ?? 200) === 200) advance();
    return Response.json(answer.body ?? {}, { status: answer.status ?? 200 });
  });
  vi.stubGlobal('fetch', fetchMock);
  return { fetchMock, renewals, set: (next: LocalState) => (state = next) };
}

const expired = (generation = 0): LocalState => ({
  state: 'active',
  contextId: CONTEXT,
  generation,
  accessExpiresAt: inSeconds(-1),
});

/** A tab has its own copy of the module and shares locks, storage and cookies. */
async function openTab() {
  vi.resetModules();
  return import('./renewSession');
}

describe('renewing the session', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('navigator', { locks: sharedLocks() });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('five tabs opened together renew once and all of them continue', async () => {
    const server = fakeServer(expired());
    const tabs = [];
    for (let index = 0; index < 5; index++) tabs.push(await openTab());

    const results = [];
    const running = tabs.map((tab) => tab.renewSession(CONTEXT));
    for (const renewal of running) results.push(await renewal);

    expect(results).toEqual(Array(5).fill(fresh));
    expect(server.renewals).toEqual([{ expectedContextId: CONTEXT }]);
  });

  it('several requests of one tab share the same renewal', async () => {
    const server = fakeServer(expired());
    const { renewSession } = await openTab();

    expect(renewSession(CONTEXT)).toBe(renewSession(CONTEXT));
    await renewSession(CONTEXT);
    expect(server.renewals).toHaveLength(1);
  });

  it('does nothing while the access is valid, and renews a little before it ends', async () => {
    const server = fakeServer({ ...expired(), accessExpiresAt: inSeconds(47) } as LocalState);
    const { renewSession } = await openTab();

    expect(await renewSession(CONTEXT)).toEqual(fresh);
    expect(server.renewals).toHaveLength(0);

    server.set({ ...expired(), accessExpiresAt: inSeconds(13) } as LocalState);
    expect(await renewSession(CONTEXT)).toEqual(fresh);
    expect(server.renewals).toHaveLength(1);
  });

  it('never sends the same token twice after a lost answer, in any tab', async () => {
    const server = fakeServer(expired(), 'lost');
    const ended = { kind: 'ended', reason: 'expired' };

    const first = await openTab();
    expect(await first.renewSession(CONTEXT)).toEqual(ended);
    expect(await first.renewSession(CONTEXT)).toEqual(ended);
    const second = await openTab();
    expect(await second.renewSession(CONTEXT)).toEqual(ended);

    expect(server.renewals).toHaveLength(1);
  });

  it('uses the new package when only the answer was lost', async () => {
    const server = fakeServer(expired(), 'arrives late');
    const { renewSession } = await openTab();

    expect(await renewSession(CONTEXT)).toEqual(fresh);
    server.set(expired(1));
    expect(await renewSession(CONTEXT)).toEqual(fresh);
    expect(server.renewals).toHaveLength(2);
  });

  it('ends when the answer was lost and the cookies are gone', async () => {
    fakeServer(expired(), 'signed out');
    const { renewSession } = await openTab();
    expect(await renewSession(CONTEXT)).toEqual({ kind: 'ended', reason: 'expired' });
  });

  it('holds one lock for the whole site and never waits forever for an answer', async () => {
    const locks = sharedLocks();
    vi.stubGlobal('navigator', { locks });
    const { fetchMock } = fakeServer(expired());
    const { renewSession } = await openTab();

    await renewSession(CONTEXT);

    expect(locks.requested).toEqual([['ma:auth', { mode: 'exclusive' }]]);
    const [read, renewal, confirmation] = fetchMock.mock.calls;
    for (const reading of [read, confirmation]) {
      expect(reading).toEqual([
        '/api/auth/local-state',
        { cache: 'no-store', signal: expect.any(AbortSignal) },
      ]);
    }
    expect(renewal).toEqual([
      '/api/auth/refresh',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expectedContextId: CONTEXT }),
        cache: 'no-store',
        signal: expect.any(AbortSignal),
      },
    ]);
  });

  it('leaves no mark behind once the result is known', async () => {
    fakeServer(expired());
    const known = await openTab();
    await known.renewSession(CONTEXT);
    expect(localStorage).toHaveLength(0);

    fakeServer(expired(), 'arrives late');
    const recovered = await openTab();
    await recovered.renewSession(CONTEXT);
    expect(localStorage).toHaveLength(0);

    fakeServer(expired(), 'lost');
    const uncertain = await openTab();
    await uncertain.renewSession(CONTEXT);
    expect(localStorage.getItem('ma:renewal-attempt')).toBe(`${CONTEXT}:0`);
  });

  it('chooses the moment once per generation, between 15 and 45 seconds before the end', async () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const server = fakeServer({ ...expired(), accessExpiresAt: inSeconds(33) } as LocalState);
    const { renewSession } = await openTab();

    await renewSession(CONTEXT);
    expect(server.renewals).toHaveLength(0);
    // Checking again must not draw a new moment
    random.mockReturnValue(0.99);
    await renewSession(CONTEXT);
    expect(server.renewals).toHaveLength(0);

    server.set({ ...expired(), accessExpiresAt: inSeconds(28) } as LocalState);
    await renewSession(CONTEXT);
    expect(server.renewals).toHaveLength(1);
  });

  it.each([
    [503, { code: 'E_AUTH_UNAVAILABLE', retryAfterSeconds: 7 }, 7],
    [429, { code: 'E_TOO_MANY_REQUESTS', retryAfterSeconds: 12 }, 12],
    [503, { code: 'E_REVOCATION_PENDING' }, 5],
    [503, { code: 'E_COOKIE_KEY_UNAVAILABLE' }, 5],
  ])(
    'a refusal before the token is used (%s %o) can be tried again',
    async (status, body, wait) => {
      const server = fakeServer(expired(), { status, body });
      const { renewSession } = await openTab();

      const waiting = { kind: 'unavailable', retryAfterSeconds: wait };
      expect(await renewSession(CONTEXT)).toEqual(waiting);
      expect(await renewSession(CONTEXT)).toEqual(waiting);
      expect(server.renewals).toHaveLength(2);
    }
  );

  it.each([
    [401, { code: 'E_SESSION_ENDED' }, { kind: 'ended', reason: 'expired' }],
    [401, { code: 'E_REFRESH_REUSED' }, { kind: 'ended', reason: 'security' }],
    [409, { code: 'E_SESSION_CONFLICT' }, { kind: 'conflict' }],
    [409, { code: 'E_CONTEXT_CHANGED' }, { kind: 'changed' }],
  ])('a %s %o is final', async (status, body, result) => {
    fakeServer(expired(), { status, body });
    const { renewSession } = await openTab();
    expect(await renewSession(CONTEXT)).toEqual(result);
  });

  it.each([
    [503, { code: 'E_REFRESH_UNCERTAIN' }],
    [502, {}],
    [500, { code: 'E_INTERNAL_SERVER_ERROR' }],
  ])('a %s %o may have used the token, so it is not sent again', async (status, body) => {
    const server = fakeServer(expired(), { status, body });
    const { renewSession } = await openTab();

    await renewSession(CONTEXT);
    expect(await renewSession(CONTEXT)).toEqual({ kind: 'ended', reason: 'expired' });
    expect(server.renewals).toHaveLength(1);
  });

  it.each<[LocalState, object]>([
    [{ state: 'absent' }, { kind: 'ended', reason: 'expired' }],
    [{ state: 'conflict' }, { kind: 'conflict' }],
    [{ state: 'unavailable' }, { kind: 'unavailable', retryAfterSeconds: 5 }],
  ])('with cookies %o there is nothing to send', async (state, result) => {
    const server = fakeServer(state);
    const { renewSession } = await openTab();
    expect(await renewSession(CONTEXT)).toEqual(result);
    expect(server.renewals).toHaveLength(0);
  });

  it('never renews the session of another account that signed in meanwhile', async () => {
    const server = fakeServer({ ...expired(), contextId: OTHER } as LocalState);
    const { renewSession } = await openTab();
    expect(await renewSession(CONTEXT)).toEqual({ kind: 'changed' });
    expect(server.renewals).toHaveLength(0);
  });

  it('tells until when the new access is valid', async () => {
    fakeServer(expired());
    const { renewSession } = await openTab();
    const result = await renewSession(CONTEXT);
    expect(result.kind === 'fresh' && result.accessExpiresAt).toBeGreaterThan(inSeconds(5000));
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
    const server = fakeServer(expired());
    const { renewSession } = await openTab();
    expect(await renewSession(CONTEXT)).toEqual({ kind: 'unsupported' });
    expect(server.renewals).toHaveLength(0);
  });

  it('with blocked storage a tab still sends each token once', async () => {
    const blocked = () => {
      throw new DOMException('blocked', 'SecurityError');
    };
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked, removeItem: blocked });
    const server = fakeServer(expired(), 'lost');
    const { renewSession } = await openTab();

    await renewSession(CONTEXT);
    await renewSession(CONTEXT);
    expect(server.renewals).toHaveLength(1);
  });
});
