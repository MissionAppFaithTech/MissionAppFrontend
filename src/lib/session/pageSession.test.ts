import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ANONYMOUS_SESSION, type SessionSnapshot } from '@/lib/auth/session';
import { renewSession, type RenewalResult } from './renewSession';
import {
  SESSION_EXPIRED_EVENT,
  SESSION_TEXT,
  announceSessionEnd,
  bindPageSession,
  clearLocalSession,
  ensureSession,
  leaveOnPurpose,
  pageContextId,
} from './pageSession';

vi.mock('./renewSession', () => ({ renewSession: vi.fn() }));

const inSeconds = (seconds: number) => Math.floor(Date.now() / 1000) + seconds;
const session = (contextId: string, remaining: number): SessionSnapshot => ({
  status: 'authenticated',
  userId: 'u1',
  role: 'SUPPORTER',
  contextId,
  browserKey: `key-of-${contextId}`,
  accessExpiresAt: inSeconds(remaining),
});
const open = (snapshot: SessionSnapshot) => bindPageSession(Promise.resolve(snapshot));

const ended = vi.fn();
const onEnd = (event: Event) => ended((event as CustomEvent).detail);

beforeEach(() => {
  vi.mocked(renewSession).mockReset();
  ended.mockClear();
  open(ANONYMOUS_SESSION);
  window.addEventListener(SESSION_EXPIRED_EVENT, onEnd);
});
afterEach(() => {
  window.removeEventListener(SESSION_EXPIRED_EVENT, onEnd);
  vi.restoreAllMocks();
});

describe('ensureSession', () => {
  it('has nothing to send or renew for a visitor', async () => {
    await expect(ensureSession()).resolves.toBeNull();
    await expect(pageContextId()).resolves.toBeNull();
    expect(renewSession).not.toHaveBeenCalled();
  });

  it('answers at once while the access is valid', async () => {
    open(session('ana', 20));
    await expect(ensureSession()).resolves.toBe('ana');
    expect(renewSession).not.toHaveBeenCalled();
  });

  it('renews an access that is ending, once', async () => {
    open(session('ana', 10));
    vi.mocked(renewSession).mockResolvedValue({ kind: 'fresh', accessExpiresAt: inSeconds(5400) });

    await expect(ensureSession()).resolves.toBe('ana');
    await expect(ensureSession()).resolves.toBe('ana');

    expect(renewSession).toHaveBeenCalledExactlyOnceWith('ana', undefined);
  });

  it.each<[RenewalResult, number, string, string]>([
    [{ kind: 'changed' }, 409, 'E_CONTEXT_CHANGED', SESSION_TEXT.changed],
    [{ kind: 'conflict' }, 409, 'E_SESSION_CONFLICT', SESSION_TEXT.conflict],
  ])('refuses on %o and keeps the page', async (result, status, code, message) => {
    open(session('ana', 0));
    vi.mocked(renewSession).mockResolvedValue(result);
    await expect(ensureSession()).rejects.toMatchObject({ status, code, message });
    expect(ended).not.toHaveBeenCalled();
  });

  it('refuses even while the access has some seconds left', async () => {
    open(session('ana', 5));
    vi.mocked(renewSession).mockResolvedValue({ kind: 'changed' });
    await expect(ensureSession()).rejects.toMatchObject({ code: 'E_CONTEXT_CHANGED' });
  });

  it('keeps the session while the result of a renewal is unknown', async () => {
    open(session('ana', 0));
    vi.mocked(renewSession).mockResolvedValue({ kind: 'waiting' });
    await expect(ensureSession({ byPerson: true })).rejects.toMatchObject({
      status: 503,
      code: 'E_REFRESH_UNCERTAIN',
      message: SESSION_TEXT.unavailable,
    });
    expect(renewSession).toHaveBeenCalledExactlyOnceWith('ana', { byPerson: true });
    expect(ended).not.toHaveBeenCalled();
  });

  it('tells how long to wait when the renewal is out', async () => {
    open(session('ana', 0));
    vi.mocked(renewSession).mockResolvedValue({ kind: 'unavailable', retryAfterSeconds: 9 });
    await expect(ensureSession()).rejects.toMatchObject({
      status: 503,
      code: 'E_AUTH_UNAVAILABLE',
      message: SESSION_TEXT.unavailable,
      retryAfterSeconds: 9,
    });
    expect(ended).not.toHaveBeenCalled();
  });

  it.each<[RenewalResult, 'expired' | 'security']>([
    [{ kind: 'ended', reason: 'expired' }, 'expired'],
    [{ kind: 'ended', reason: 'security' }, 'security'],
    [{ kind: 'unsupported' }, 'expired'],
  ])('announces the end on %o', async (result, reason) => {
    open(session('ana', 0));
    vi.mocked(renewSession).mockResolvedValue(result);
    await expect(ensureSession()).rejects.toMatchObject({
      status: 401,
      code: 'E_SESSION_ENDED',
      message: SESSION_TEXT[reason],
    });
    expect(ended).toHaveBeenCalledExactlyOnceWith(reason);
  });

  it('without tab coordination uses the access until its last second', async () => {
    open(session('ana', 5));
    vi.mocked(renewSession).mockResolvedValue({ kind: 'unsupported' });
    await expect(ensureSession()).resolves.toBe('ana');
    expect(ended).not.toHaveBeenCalled();
  });
});

describe('bindPageSession', () => {
  it('keeps the newest deadline when the server renders with an older snapshot', async () => {
    open(session('ana', 5000));
    open(session('ana', -10));
    await expect(ensureSession()).resolves.toBe('ana');
    expect(renewSession).not.toHaveBeenCalled();
  });

  it('starts over for another account', async () => {
    open(session('ana', 5000));
    open(session('bruno', -10));
    vi.mocked(renewSession).mockResolvedValue({ kind: 'conflict' });
    await expect(ensureSession()).rejects.toMatchObject({ code: 'E_SESSION_CONFLICT' });
    expect(renewSession).toHaveBeenCalledWith('bruno', undefined);
  });

  it('forgets the session after the sign-out, and when the snapshot fails', async () => {
    open(session('ana', 5000));
    open({ ...session('ana', 0), browserKey: null });
    await expect(ensureSession()).resolves.toBeNull();
    open(ANONYMOUS_SESSION);
    await expect(pageContextId()).resolves.toBeNull();

    open(session('ana', 5000));
    bindPageSession(Promise.reject(new Error('aborted')));
    await expect(pageContextId()).resolves.toBeNull();
  });

  it('is a visitor when the snapshot has no deadline', async () => {
    open({ ...session('ana', 1), accessExpiresAt: null });
    await expect(pageContextId()).resolves.toBeNull();
  });
});

describe('clearLocalSession', () => {
  it.each([
    ['one session', 'ana', { contextId: 'ana' }],
    ['everything', undefined, {}],
  ])('asks the server to remove %s', async (_what, contextId, body) => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(null, { status: 204 }));

    await expect(clearLocalSession(contextId)).resolves.toBe(true);
    expect(fetchSpy).toHaveBeenCalledWith('/api/auth/clear-local', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
    });
  });

  it('says so when it was not possible', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('offline'));
    await expect(clearLocalSession()).resolves.toBe(false);
    fetchSpy.mockResolvedValue(new Response(null, { status: 403 }));
    await expect(clearLocalSession()).resolves.toBe(false);
  });
});

describe('leaveOnPurpose', () => {
  it('is not an expired session: the page only follows whoever is leaving', async () => {
    open(session('ana', 100));
    await pageContextId();
    await expect(
      leaveOnPurpose(async () => {
        announceSessionEnd('expired');
        return 'saiu';
      })
    ).resolves.toBe('saiu');
    announceSessionEnd('expired');
    expect(ended).not.toHaveBeenCalled();
  });

  it('stays quiet when the page is drawn again with the session that is ending', async () => {
    open(session('ana', 100));
    await pageContextId();
    await leaveOnPurpose(async () => 'saiu');
    open(session('ana', 100));
    await pageContextId();
    announceSessionEnd('expired');
    expect(ended).not.toHaveBeenCalled();
  });

  it('announces the end again for the next session of this page', async () => {
    open(session('ana', 100));
    await pageContextId();
    await leaveOnPurpose(async () => 'saiu');
    open(ANONYMOUS_SESSION);
    open(session('bruno', 100));
    await pageContextId();
    announceSessionEnd('expired');
    expect(ended).toHaveBeenCalledExactlyOnceWith('expired');
  });

  it('says that the session ended when that is why it could not leave', async () => {
    open(session('ana', 100));
    await pageContextId();
    const refused = new Error('401');
    await expect(
      leaveOnPurpose(async () => {
        announceSessionEnd('security');
        throw refused;
      })
    ).rejects.toBe(refused);
    expect(ended).toHaveBeenCalledExactlyOnceWith('security');
  });

  it('keeps listening after an attempt that failed for another reason', async () => {
    open(session('ana', 100));
    await pageContextId();
    await expect(leaveOnPurpose(() => Promise.reject(new Error('422')))).rejects.toThrow('422');
    expect(ended).not.toHaveBeenCalled();
    announceSessionEnd('expired');
    expect(ended).toHaveBeenCalledOnce();
  });
});
