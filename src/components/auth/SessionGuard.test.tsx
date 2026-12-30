import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SESSION_EXPIRED_EVENT, SESSION_TEXT } from '@/lib/session/pageSession';
import { checkPageSession, type TabCheck } from '@/lib/session/tabCheck';
import { clearPageStores } from '@/stores/sessionStore';
import { authenticatedSession } from '@/test/session';
import { SessionGuard } from './SessionGuard';
import { SessionProvider } from './SessionProvider';

const router = { replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('@/lib/session/tabCheck', () => ({ checkPageSession: vi.fn() }));
vi.mock('@/lib/session/serviceReturn', () => ({ waitForServices: () => () => {} }));
vi.mock('@/stores/sessionStore', () => ({ clearPageStores: vi.fn() }));

const ended = vi.fn();
const onEnd = (event: Event) => ended((event as CustomEvent).detail);

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState(null, '', '/profile/settings');
  window.addEventListener(SESSION_EXPIRED_EVENT, onEnd);
});
afterEach(() => {
  window.removeEventListener(SESSION_EXPIRED_EVENT, onEnd);
  document.documentElement.removeAttribute('data-session-check');
});

const tree = () => (
  <SessionProvider session={Promise.resolve(authenticatedSession('MISSIONARY', 'ana'))}>
    <SessionGuard>
      <p>private data</p>
    </SessionGuard>
  </SessionProvider>
);
const finds = (...results: TabCheck[]) => {
  for (const result of results) vi.mocked(checkPageSession).mockResolvedValueOnce(result);
};
const hidden = () => document.documentElement.hasAttribute('data-session-check');
const transition = (type: 'pagehide' | 'pageshow', persisted: boolean) =>
  act(async () => void window.dispatchEvent(Object.assign(new Event(type), { persisted })));
/** Another tab, with a channel of its own. */
async function otherTabChanges() {
  const other = new BroadcastChannel('ma:session');
  await act(async () => {
    other.postMessage('changed');
    await vi.waitFor(() => expect(checkPageSession).toHaveBeenCalled());
  });
  other.close();
}

describe('SessionGuard', () => {
  it('changes nothing while the session is the same', async () => {
    finds('same');
    render(tree());
    await otherTabChanges();
    expect(screen.getByText('private data')).toBeInTheDocument();
    expect(ended).not.toHaveBeenCalled();
  });

  it('leaves at once when another tab signed out', async () => {
    finds('gone');
    render(tree());
    await otherTabChanges();
    expect(screen.queryByText('private data')).not.toBeInTheDocument();
    expect(ended).toHaveBeenCalledExactlyOnceWith('expired');
    expect(screen.queryByText(SESSION_TEXT.changed)).not.toBeInTheDocument();
    expect(clearPageStores).not.toHaveBeenCalled();
  });

  it('drops the page when another account signed in, and never adopts it by itself', async () => {
    finds('changed');
    const { rerender } = render(tree());
    await otherTabChanges();
    expect(screen.getByRole('alert')).toHaveTextContent(SESSION_TEXT.changed);
    expect(screen.queryByText('private data')).not.toBeInTheDocument();
    expect(clearPageStores).toHaveBeenCalledTimes(1);
    expect(ended).not.toHaveBeenCalled();
    expect(router.refresh).not.toHaveBeenCalled();

    // Drawn again by the server, the page belongs to whoever is here now.
    await act(async () => rerender(tree()));
    expect(screen.getByText('private data')).toBeInTheDocument();
  });

  it('on a public page just draws it again for whoever is here now', async () => {
    window.history.replaceState(null, '', '/explore');
    finds('changed');
    render(tree());
    await otherTabChanges();
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(screen.getByText('private data')).toBeInTheDocument();
  });

  it.each<[TabCheck, number]>([
    ['same', 0],
    ['unknown', 0],
    ['gone', 1],
  ])('on a public page, "%s" does not draw it again', async (result, ends) => {
    window.history.replaceState(null, '', '/explore');
    finds(result);
    render(tree());
    await otherTabChanges();
    expect(screen.getByText('private data')).toBeInTheDocument();
    expect(router.refresh).not.toHaveBeenCalled();
    expect(clearPageStores).not.toHaveBeenCalled();
    expect(ended).toHaveBeenCalledTimes(ends);
    if (ends) expect(ended).toHaveBeenCalledWith('expired');
  });

  it('checks when the person comes back to the tab, not when they leave it', async () => {
    render(tree());
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
    expect(checkPageSession).not.toHaveBeenCalled();
    finds('gone');
    visibility.mockReturnValue('visible');
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
    expect(ended).toHaveBeenCalledTimes(1);
    visibility.mockRestore();
  });

  it('hides a page kept for the Back button until it is checked', async () => {
    let answer = (_result: TabCheck) => {};
    render(tree());
    await transition('pagehide', false);
    await transition('pageshow', false);
    expect(hidden()).toBe(false);
    expect(checkPageSession).not.toHaveBeenCalled();
    await transition('pagehide', true);
    expect(hidden()).toBe(true);

    vi.mocked(checkPageSession).mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    await transition('pageshow', true);
    expect(hidden()).toBe(true);
    await act(async () => answer('same'));
    expect(hidden()).toBe(false);
    expect(screen.getByText('private data')).toBeInTheDocument();
  });

  it('keeps it hidden while nobody can tell, and tries again when asked', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    finds('unknown', 'same');
    render(tree());
    await transition('pagehide', true);
    await transition('pageshow', true);
    expect(screen.queryByText('private data')).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(SESSION_TEXT.paused);
    expect(hidden()).toBe(false);

    await act(async () => vi.advanceTimersByTime(6_000));
    await userEvent
      .setup({ advanceTimers: vi.advanceTimersByTime })
      .click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(screen.getByText('private data')).toBeInTheDocument();
    vi.useRealTimers();
  });

  it('an outage does not hide a page that was never stored', async () => {
    finds('unknown');
    render(tree());
    await otherTabChanges();
    expect(screen.getByText('private data')).toBeInTheDocument();
  });
});
