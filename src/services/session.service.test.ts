import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api/client';
import { sendSigned } from '@/lib/api/signedCall';
import { bindPageSession, clearLocalSession } from '@/lib/session/pageSession';
import { browserKeyOf, forgetBrowserKey, type BrowserKey } from '@/lib/signature/browserKeys';
import { useSupporterRegisterStore } from '@/stores/supporterRegisterStore';
import { authenticatedSession } from '@/test/session';
import { ANONYMOUS_SESSION } from '@/lib/auth/session';
import { logout } from './session.service';

vi.mock('@/lib/api/signedCall', () => ({ sendSigned: vi.fn() }));
vi.mock('@/lib/signature/browserKeys', () => ({
  browserKeyOf: vi.fn(),
  forgetBrowserKey: vi.fn(),
}));
vi.mock('@/lib/session/pageSession', async (original) => ({
  ...(await original<typeof import('@/lib/session/pageSession')>()),
  clearLocalSession: vi.fn(),
}));

const key = { thumbprint: 'key-of-ana' } as BrowserKey;
const step = () => useSupporterRegisterStore.getState().step;

describe('logout', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(browserKeyOf).mockResolvedValue(key);
    vi.mocked(clearLocalSession).mockResolvedValue(true);
    bindPageSession(Promise.resolve(authenticatedSession('MISSIONARY', 'ana')));
    useSupporterRegisterStore.setState({ step: 2, formData: { fullName: 'Bia' } });
  });

  it('ends the session on the server and forgets the key and the person', async () => {
    vi.mocked(sendSigned).mockResolvedValue({ confirmed: true });

    await expect(logout()).resolves.toEqual({ confirmed: true });

    expect(browserKeyOf).toHaveBeenCalledWith('key-of-ana');
    expect(sendSigned).toHaveBeenCalledExactlyOnceWith(
      '/api/auth/logout',
      { key, contextId: 'context-of-ana', data: {} },
      expect.any(String)
    );
    expect(clearLocalSession).not.toHaveBeenCalled();
    expect(forgetBrowserKey).toHaveBeenCalledWith('key-of-ana');
    expect(useSupporterRegisterStore.getState()).toMatchObject({ step: 1, formData: {} });
  });

  it('tells when the server did not confirm', async () => {
    vi.mocked(sendSigned).mockResolvedValue({ confirmed: false });
    await expect(logout()).resolves.toEqual({ confirmed: false });
    expect(step()).toBe(1);
  });

  it.each([
    ['the signature could not be checked', () => new ApiError('x', 503)],
    ['the connection dropped', () => new ApiError('x', 0)],
  ])('leaves this browser even when %s', async (_when, failure) => {
    vi.mocked(sendSigned).mockRejectedValue(failure());
    await expect(logout()).resolves.toEqual({ confirmed: false });
    expect(clearLocalSession).toHaveBeenCalledWith('context-of-ana');
    expect(forgetBrowserKey).toHaveBeenCalledTimes(1);
  });

  it('leaves this browser without a key to sign with', async () => {
    vi.mocked(browserKeyOf).mockResolvedValue(null);
    await expect(logout()).resolves.toEqual({ confirmed: false });
    expect(sendSigned).not.toHaveBeenCalled();
    expect(clearLocalSession).toHaveBeenCalledWith('context-of-ana');
  });

  it('keeps everything while the site is unreachable, since the cookies are still set', async () => {
    vi.mocked(sendSigned).mockRejectedValue(new ApiError('x', 0));
    vi.mocked(clearLocalSession).mockResolvedValue(false);
    await expect(logout()).rejects.toMatchObject({ status: 0 });
    expect(step()).toBe(2);
    expect(forgetBrowserKey).not.toHaveBeenCalled();
  });

  it('never ends the session of another account that signed in meanwhile', async () => {
    vi.mocked(sendSigned).mockRejectedValue(new ApiError('changed', 409, {}, 'E_CONTEXT_CHANGED'));
    await expect(logout()).rejects.toMatchObject({ code: 'E_CONTEXT_CHANGED' });
    expect(clearLocalSession).not.toHaveBeenCalled();
    expect(step()).toBe(2);
  });

  it('has nothing to ask for a visitor', async () => {
    bindPageSession(Promise.resolve(ANONYMOUS_SESSION));
    await expect(logout()).resolves.toEqual({ confirmed: true });
    expect(sendSigned).not.toHaveBeenCalled();
    expect(step()).toBe(1);
  });
});
