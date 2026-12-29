import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ANONYMOUS_SESSION } from '@/lib/auth/session';
import {
  LAPSED,
  ON_SESSION,
  SESSION,
  backendError,
  headersMock,
  resetActionHarness,
  signInLapsed,
  signInTwice,
  signInWithUnknownKey,
  signOut,
} from '@/test/actionHarness';
import { getCurrentUser, readPageAccess, sessionEnded } from './session';

vi.mock('next/headers', async () => (await import('@/test/actionHarness')).headersMock);
vi.mock('@/lib/api/backend', async () => (await import('@/test/actionHarness')).backendMock);

beforeEach(() => {
  resetActionHarness();
});

const memberOf = ({ sub, role, contextId, browserKey, accessExpiresAt }: typeof SESSION) => ({
  status: 'authenticated',
  userId: sub,
  role,
  contextId,
  browserKey,
  accessExpiresAt,
});

describe('getCurrentUser', () => {
  it('tells who is signed in, without any credential', async () => {
    await expect(getCurrentUser()).resolves.toEqual(memberOf(SESSION));
  });

  it('still knows the person after the access ended', async () => {
    signInLapsed();
    await expect(getCurrentUser()).resolves.toEqual(memberOf(LAPSED));
  });

  it.each([
    ['no cookies', signOut],
    ['two sessions at once', signInTwice],
    ['cookies this server cannot open', signInWithUnknownKey],
  ])('shows a visitor with %s', async (_what, prepare) => {
    prepare();
    await expect(getCurrentUser()).resolves.toEqual(ANONYMOUS_SESSION);
  });
});

describe('readPageAccess', () => {
  it('opens the page only with one valid session', async () => {
    await expect(readPageAccess()).resolves.toEqual({ kind: 'open', session: ON_SESSION });
  });

  it('says what the page needs otherwise', async () => {
    signOut();
    await expect(readPageAccess()).resolves.toEqual({ kind: 'anonymous' });
    signInLapsed();
    await expect(readPageAccess()).resolves.toEqual({ kind: 'renew', contextId: LAPSED.contextId });
    signInTwice();
    await expect(readPageAccess()).resolves.toEqual({ kind: 'conflict' });
    signInWithUnknownKey();
    await expect(readPageAccess()).resolves.toEqual({ kind: 'unavailable' });
  });
});

describe('the clock', () => {
  it('ends the access exactly in its last second', async () => {
    vi.useFakeTimers({ now: SESSION.accessExpiresAt * 1000 - 1 });
    await expect(readPageAccess()).resolves.toMatchObject({ kind: 'open' });
    vi.setSystemTime(SESSION.accessExpiresAt * 1000);
    await expect(readPageAccess()).resolves.toMatchObject({ kind: 'renew' });
    vi.useRealTimers();
  });
});

describe('a Server Action', () => {
  it('sees the session it has just stored, which the request did not bring', async () => {
    headersMock.headers.mockResolvedValueOnce(new Headers());
    await expect(readPageAccess()).resolves.toMatchObject({ kind: 'open' });
  });
});

describe('requests that repeat a cookie name', () => {
  it('are a conflict, although the cookie jar shows a single value', async () => {
    const sent = (await headersMock.headers()).get('cookie') ?? '';
    headersMock.headers.mockResolvedValueOnce(new Headers({ cookie: `${sent}; ${sent}` }));
    await expect(readPageAccess()).resolves.toEqual({ kind: 'conflict' });
  });
});

describe('sessionEnded', () => {
  it.each([
    [backendError(401, { code: 'E_SESSION_ENDED' }), true],
    [backendError(401, 'Unauthorized access'), true],
    [backendError(401, { code: 'E_ACCESS_EXPIRED' }), false],
    [backendError(403, { code: 'E_FORBIDDEN' }), false],
    [new TypeError('fetch failed'), false],
  ])('%o: %s', (error, ended) => {
    expect(sessionEnded(error)).toBe(ended);
  });
});
