import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SESSION_EXPIRED_EVENT, SESSION_TEXT } from '@/lib/session/pageSession';
import { clearConflict } from '@/lib/session/clearConflict';
import { keepLatestSession } from '@/lib/session/keepLatest';
import { renewSession, type RenewalResult } from '@/lib/session/renewSession';
import { waitForServices } from '@/lib/session/serviceReturn';
import { clearUserStores } from '@/stores/sessionStore';
import {
  SessionConflict,
  SessionEnded,
  SessionReconcile,
  SessionResume,
  SessionUnavailable,
} from './SessionRecovery';

const stopWaiting = vi.hoisted(() => vi.fn());
/** The services answer again, for the screen that waits now. */
const servicesReturn = () => act(async () => vi.mocked(waitForServices).mock.lastCall![0]());

const router = { replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('@/lib/session/renewSession', () => ({ renewSession: vi.fn() }));
vi.mock('@/lib/session/serviceReturn', () => ({ waitForServices: vi.fn(() => stopWaiting) }));
vi.mock('@/lib/session/keepLatest', () => ({ keepLatestSession: vi.fn() }));
vi.mock('@/stores/sessionStore', () => ({ clearUserStores: vi.fn() }));
vi.mock('@/lib/session/clearConflict', () => ({ clearConflict: vi.fn() }));

const ended = vi.fn();
const onEnd = (event: Event) => ended((event as CustomEvent).detail);

beforeEach(() => {
  vi.clearAllMocks();
  // Answers that a test left unused must not reach the next one.
  vi.mocked(renewSession).mockReset();
  window.addEventListener(SESSION_EXPIRED_EVENT, onEnd);
});
afterEach(() => {
  vi.useRealTimers();
  window.removeEventListener(SESSION_EXPIRED_EVENT, onEnd);
});

/** Lets the wait pass. The countdown starts a moment after the button shows it. */
const whenItMayTryAgain = () =>
  vi.waitFor(async () => {
    await act(async () => vi.advanceTimersByTime(1_000));
    return screen.getByRole('button', { name: 'Tentar novamente' });
  });

async function resume(...results: RenewalResult[]) {
  for (const result of results) vi.mocked(renewSession).mockResolvedValueOnce(result);
  await act(async () => {
    render(<SessionResume contextId="context-1" />);
  });
}

describe('SessionResume', () => {
  it('says it is resuming, and asks for the page again once renewed', async () => {
    let finish = (_result: RenewalResult) => {};
    vi.mocked(renewSession).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    render(<SessionResume contextId="context-1" />);
    expect(screen.getByRole('status')).toHaveTextContent('Retomando sua sessão…');
    expect(router.refresh).not.toHaveBeenCalled();

    await act(async () => finish({ kind: 'fresh', accessExpiresAt: 1 }));

    expect(renewSession).toHaveBeenCalledExactlyOnceWith('context-1');
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(ended).not.toHaveBeenCalled();
  });

  it.each<[RenewalResult, string]>([
    [{ kind: 'ended', reason: 'expired' }, 'expired'],
    [{ kind: 'ended', reason: 'security' }, 'security'],
    [{ kind: 'unsupported' }, 'expired'],
  ])('leaves on %o', async (result, reason) => {
    await resume(result);
    expect(ended).toHaveBeenCalledExactlyOnceWith(reason);
  });

  it('does nothing when the person has already left the page', async () => {
    let finish = (_result: RenewalResult) => {};
    vi.mocked(renewSession).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { unmount } = render(<SessionResume contextId="context-1" />);
    unmount();
    await act(async () => finish({ kind: 'fresh', accessExpiresAt: 1 }));
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it('asks to reopen the page when another account signed in', async () => {
    await resume({ kind: 'changed' });
    expect(screen.getByRole('alert')).toHaveTextContent(SESSION_TEXT.changed);
  });

  it('goes to the conflict screen when there is one', async () => {
    await resume({ kind: 'conflict' });
    expect(router.replace).toHaveBeenCalledExactlyOnceWith('/auth/session-conflict');
  });

  it('keeps the session while the renewal is out and tries again when asked', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await resume(
      { kind: 'unavailable', retryAfterSeconds: 7 },
      { kind: 'fresh', accessExpiresAt: 1 }
    );
    expect(screen.getAllByRole('alert')[0]).toHaveTextContent(
      'Estamos restabelecendo o acesso. Você pode continuar vendo campanhas e ofertas.'
    );
    expect(screen.getByRole('button')).toBeDisabled();

    await act(async () => vi.advanceTimersByTime(8_000));
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }));

    expect(renewSession).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(ended).not.toHaveBeenCalled();
  });
});

describe('when the services return', () => {
  const out: RenewalResult = { kind: 'unavailable', retryAfterSeconds: 40 };

  it('the renewal continues by itself, as the only operation that does', async () => {
    await resume(out, { ...out }, { kind: 'fresh', accessExpiresAt: 1 });
    expect(waitForServices).toHaveBeenLastCalledWith(expect.any(Function), 40);
    await servicesReturn();
    expect(renewSession).toHaveBeenLastCalledWith('context-1');
    expect(router.refresh).not.toHaveBeenCalled();
    // Still refused: it waits again.
    await servicesReturn();
    expect(renewSession).toHaveBeenCalledTimes(3);
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it('a renewal without an answer only asks what happened, without counting as the person', async () => {
    await resume({ kind: 'waiting' }, { kind: 'fresh', accessExpiresAt: 1 });
    await servicesReturn();
    expect(renewSession).toHaveBeenLastCalledWith('context-1', { byPerson: false });
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it('a page that only could not be read is read again, as often as it takes', async () => {
    render(<SessionUnavailable />);
    await servicesReturn();
    expect(waitForServices).toHaveBeenCalledTimes(2);
    await servicesReturn();
    expect(router.refresh).toHaveBeenCalledTimes(2);
  });

  it('nobody waits for a screen that is gone', async () => {
    const { unmount } = render(<SessionUnavailable />);
    expect(stopWaiting).not.toHaveBeenCalled();
    unmount();
    expect(stopWaiting).toHaveBeenCalledTimes(1);
  });
});

describe('a renewal without an answer', () => {
  const waiting: RenewalResult = { kind: 'waiting' };

  it('waits for the person to try again, and never shows the login form', async () => {
    const user = userEvent.setup();
    await resume(waiting, waiting, { kind: 'fresh', accessExpiresAt: 1 });
    expect(screen.getByText('Aguardando conexão')).toBeInTheDocument();
    expect(renewSession).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(screen.getByText('Aguardando conexão')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }));

    expect(renewSession).toHaveBeenLastCalledWith('context-1', { byPerson: true });
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(ended).not.toHaveBeenCalled();
  });

  it('waits what the API asks before each new try', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const limited: RenewalResult = { kind: 'waiting', retryAfterSeconds: 6 };
    await resume(limited, { ...limited }, { kind: 'fresh', accessExpiresAt: 1 });
    for (let attempt = 0; attempt < 2; attempt++) {
      expect(await screen.findByRole('button', { name: 'Aguarde 6 s' })).toBeDisabled();
      await user.click(await whenItMayTryAgain());
    }
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it('asks once what happened when the connection returns, without retrying', async () => {
    await resume(waiting, waiting);
    await act(async () => void window.dispatchEvent(new Event('online')));
    await act(async () => void window.dispatchEvent(new Event('online')));
    expect(vi.mocked(renewSession).mock.calls.slice(1)).toEqual([
      ['context-1', { byPerson: false }],
    ]);
  });
});

describe('SessionUnavailable', () => {
  it('loads the page again when there is nothing to renew', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<SessionUnavailable />);

    await user.click(await whenItMayTryAgain());

    expect(router.refresh).toHaveBeenCalledTimes(1);
  });
});

describe('SessionConflict', () => {
  const button = () => screen.getByRole('button', { name: 'Limpar sessão e entrar novamente' });

  it('explains itself first and then cleans what it saw', async () => {
    vi.mocked(clearConflict).mockResolvedValue('cleared');
    render(<SessionConflict receipt="receipt-1" />);
    expect(screen.getByText(SESSION_TEXT.conflict)).toHaveFocus();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    await userEvent.click(button());

    expect(clearConflict).toHaveBeenCalledExactlyOnceWith('receipt-1');
    expect(clearUserStores).toHaveBeenCalledTimes(1);
    expect(router.replace).toHaveBeenCalledWith('/login');
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it('stays, with a reason, when the browser could not be cleaned', async () => {
    vi.mocked(clearConflict).mockResolvedValue('offline');
    render(<SessionConflict receipt="receipt-1" />);

    await userEvent.click(button());

    expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível conectar.');
    expect(button()).toBeEnabled();
    expect(router.replace).not.toHaveBeenCalled();
    expect(clearUserStores).not.toHaveBeenCalled();

    let finish = (_result: 'cleared') => {};
    vi.mocked(clearConflict).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await userEvent.click(button());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('button')).toBeDisabled();
    await act(async () => finish('cleared'));
    expect(router.replace).toHaveBeenCalledWith('/login');
  });

  it('looks again, and cleans nothing, when the sessions changed meanwhile', async () => {
    vi.mocked(clearConflict).mockResolvedValue('changed');
    render(<SessionConflict receipt="old" />);

    await userEvent.click(button());

    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(router.replace).not.toHaveBeenCalled();
    expect(clearUserStores).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(button()).toBeEnabled();
  });

  it('asks for another receipt before the two minutes end, only while it is seen', async () => {
    vi.useFakeTimers();
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    const { rerender, unmount } = render(<SessionConflict receipt="receipt-1" />);
    act(() => void vi.advanceTimersByTime(119_000));
    expect(router.refresh).not.toHaveBeenCalled();

    visibility.mockReturnValue('visible');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(router.refresh).toHaveBeenCalledTimes(1);

    rerender(<SessionConflict receipt="receipt-2" />);
    act(() => void vi.advanceTimersByTime(119_000));
    expect(router.refresh).toHaveBeenCalledTimes(2);
    unmount();
    act(() => void vi.advanceTimersByTime(600_000));
    expect(router.refresh).toHaveBeenCalledTimes(2);
    visibility.mockRestore();
  });
});

it('SessionEnded leaves and says why', () => {
  render(<SessionEnded />);
  expect(ended).toHaveBeenCalledExactlyOnceWith('expired');
  expect(screen.getByRole('status')).toHaveTextContent(SESSION_TEXT.expired);
});

describe('SessionReconcile', () => {
  const settle = async (...results: Awaited<ReturnType<typeof keepLatestSession>>[]) => {
    for (const result of results) vi.mocked(keepLatestSession).mockResolvedValueOnce(result);
    await act(async () => {
      render(<SessionReconcile />);
    });
  };

  it('settles by itself and asks for the page again', async () => {
    await settle('done');
    expect(keepLatestSession).toHaveBeenCalledTimes(1);
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it('goes to the conflict screen when the latest session cannot be confirmed', async () => {
    await settle('conflict');
    expect(router.replace).toHaveBeenCalledExactlyOnceWith('/auth/session-conflict');
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it('while the server is out, waits for the person to try again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await settle('unavailable', 'done');
    expect(screen.getByRole('alert')).toHaveTextContent(SESSION_TEXT.paused);
    await act(async () => vi.advanceTimersByTime(6_000));
    await userEvent
      .setup({ advanceTimers: vi.advanceTimersByTime })
      .click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(keepLatestSession).toHaveBeenCalledTimes(2);
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });
});
