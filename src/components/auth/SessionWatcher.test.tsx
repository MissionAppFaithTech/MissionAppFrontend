import { act, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { announceSessionEnd, clearLocalSession, pageContextId } from '@/lib/session/pageSession';
import { clearUserStores, purgeLegacyProfileCache } from '@/stores/sessionStore';
import { SessionWatcher, isProtectedPath } from './SessionWatcher';

const replace = vi.fn();
const refresh = vi.fn();
const router = { replace, push: vi.fn(), refresh, prefetch: vi.fn() };
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => window.location.pathname,
}));

vi.mock('@/stores/sessionStore', () => ({
  clearUserStores: vi.fn(),
  purgeLegacyProfileCache: vi.fn(),
}));

vi.mock('@/lib/session/pageSession', async (original) => ({
  ...(await original<typeof import('@/lib/session/pageSession')>()),
  pageContextId: vi.fn(async () => 'context-1'),
  clearLocalSession: vi.fn(async () => true),
}));

describe('SessionWatcher', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const endSession = (reason: 'expired' | 'security', times = 1) =>
    act(async () => {
      for (let count = 0; count < times; count++) announceSessionEnd(reason);
    });

  it('cleans the browser and sends the user to login from a protected page', async () => {
    window.history.pushState({}, '', '/profile/about/edit?x=1');
    render(<SessionWatcher />);

    await endSession('expired');

    expect(clearLocalSession).toHaveBeenCalledExactlyOnceWith('context-1');
    expect(clearUserStores).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith(
      `/login?reason=expired&next=${encodeURIComponent('/profile/about/edit?x=1')}`
    );
  });

  it('says when it was for safety', async () => {
    window.history.pushState({}, '', '/profile');
    render(<SessionWatcher />);

    await endSession('security');

    expect(replace).toHaveBeenCalledWith('/login?reason=security&next=%2Fprofile');
  });

  it('leaves once when several requests learn it together', async () => {
    window.history.pushState({}, '', '/profile');
    render(<SessionWatcher />);

    await endSession('expired', 3);

    expect(clearLocalSession).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it('can leave again later, and never cleans the browser without knowing what to clean', async () => {
    window.history.pushState({}, '', '/profile');
    render(<SessionWatcher />);
    await endSession('expired');
    // `null` would otherwise mean "remove every session of this browser".
    vi.mocked(pageContextId).mockResolvedValueOnce(null);

    await endSession('expired');

    expect(replace).toHaveBeenCalledTimes(2);
    expect(clearLocalSession).toHaveBeenCalledExactlyOnceWith('context-1');
  });

  it('only wipes data on public pages', async () => {
    window.history.pushState({}, '', '/campaign/1');
    render(<SessionWatcher />);

    await endSession('expired');

    expect(clearUserStores).toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    // The server re-reads the session so the header shows the visitor view.
    expect(refresh).toHaveBeenCalled();
  });

  it('drops the old profile caches on mount', () => {
    render(<SessionWatcher />);
    expect(purgeLegacyProfileCache).toHaveBeenCalled();
  });

  it('treats the public missionary view as unprotected', () => {
    expect(isProtectedPath('/profile')).toBe(true);
    expect(isProtectedPath('/profile/supporter')).toBe(true);
    expect(isProtectedPath('/admin')).toBe(true);
    expect(isProtectedPath('/profiles')).toBe(true);
    expect(isProtectedPath('/user/samuel')).toBe(false);
    expect(isProtectedPath('/explore')).toBe(false);
    expect(isProtectedPath('/')).toBe(false);
  });
});
