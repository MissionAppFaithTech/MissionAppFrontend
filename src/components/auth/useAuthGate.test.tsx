import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SessionProvider } from '@/components/auth/SessionProvider';
import { useAuthGate, useViewerSession } from '@/components/auth/useAuthGate';
import type { SessionSnapshot } from '@/lib/auth/session';

const MEMBER: SessionSnapshot = { status: 'authenticated', userId: 'u1', role: 'SUPPORTER' };
const VISITOR: SessionSnapshot = { status: 'anonymous', userId: null, role: null };

function Follow({ onFollow }: { onFollow: () => void }) {
  const { guard, authDialog } = useAuthGate();
  return (
    <>
      <button type="button" onClick={() => guard('seguir este missionário', onFollow)}>
        Seguir
      </button>
      {authDialog}
    </>
  );
}

function Viewer() {
  const viewer = useViewerSession();
  return <p>{viewer ? viewer.status : 'pending'}</p>;
}

function renderWith(session: Promise<SessionSnapshot> | null, ui: React.ReactNode) {
  return render(session ? <SessionProvider session={session}>{ui}</SessionProvider> : ui);
}

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

describe('useAuthGate', () => {
  it('runs the action for a logged-in member, without asking to log in', async () => {
    const onFollow = vi.fn();
    const user = userEvent.setup();
    renderWith(Promise.resolve(MEMBER), <Follow onFollow={onFollow} />);

    await user.click(screen.getByRole('button', { name: 'Seguir' }));

    await waitFor(() => expect(onFollow).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('asks a visitor to log in, coming back to the same page, and never runs the action', async () => {
    window.history.replaceState(null, '', '/user/samuel?tab=postagens');
    const onFollow = vi.fn();
    const user = userEvent.setup();
    renderWith(Promise.resolve(VISITOR), <Follow onFollow={onFollow} />);

    const trigger = screen.getByRole('button', { name: 'Seguir' });
    await user.click(trigger);

    const dialog = await screen.findByRole('dialog', { name: 'Entre para continuar' });
    expect(dialog).toHaveTextContent('Para seguir este missionário, entre na sua conta');
    expect(screen.getByRole('link', { name: 'Entrar' })).toHaveAttribute(
      'href',
      `/login?next=${encodeURIComponent('/user/samuel?tab=postagens')}`
    );
    expect(screen.getByRole('link', { name: 'Criar conta' })).toHaveAttribute(
      'href',
      '/select-role'
    );
    expect(onFollow).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Agora não' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
  });

  it('treats a page without a session provider as a visitor', async () => {
    const onFollow = vi.fn();
    const user = userEvent.setup();
    renderWith(null, <Follow onFollow={onFollow} />);

    await user.click(screen.getByRole('button', { name: 'Seguir' }));

    expect(await screen.findByRole('dialog', { name: 'Entre para continuar' })).toBeVisible();
    expect(onFollow).not.toHaveBeenCalled();
  });

  it('waits for a session still streaming in and then decides', async () => {
    let resolve!: (session: SessionSnapshot) => void;
    const pending = new Promise<SessionSnapshot>((done) => {
      resolve = done;
    });
    const onFollow = vi.fn();
    const user = userEvent.setup();
    renderWith(pending, <Follow onFollow={onFollow} />);

    await user.click(screen.getByRole('button', { name: 'Seguir' }));
    expect(onFollow).not.toHaveBeenCalled();

    await act(async () => resolve(MEMBER));
    expect(onFollow).toHaveBeenCalledTimes(1);
  });

  it('treats a session that failed to load as a visitor', async () => {
    const onFollow = vi.fn();
    const user = userEvent.setup();
    renderWith(Promise.reject(new Error('offline')), <Follow onFollow={onFollow} />);

    await user.click(screen.getByRole('button', { name: 'Seguir' }));

    expect(await screen.findByRole('dialog', { name: 'Entre para continuar' })).toBeVisible();
    expect(onFollow).not.toHaveBeenCalled();
  });

  it('adopts the server session React hands the browser, whose then() returns nothing', async () => {
    // Like React's RSC chunk: calls back, but returns undefined instead of a promise.
    const thenable = {
      then(onFulfilled: (session: SessionSnapshot) => void) {
        setTimeout(() => onFulfilled(MEMBER), 0);
      },
    } as unknown as Promise<SessionSnapshot>;
    const onFollow = vi.fn();
    const user = userEvent.setup();
    renderWith(
      thenable,
      <>
        <Viewer />
        <Follow onFollow={onFollow} />
      </>
    );

    expect(await screen.findByText('authenticated')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Seguir' }));
    await waitFor(() => expect(onFollow).toHaveBeenCalledTimes(1));
  });

  it('renders without suspending, so the page keeps its static HTML', () => {
    renderWith(new Promise<SessionSnapshot>(() => {}), <Follow onFollow={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Seguir' })).toBeInTheDocument();
  });
});

describe('useViewerSession', () => {
  it('is null while the session streams in, then the session', async () => {
    let resolve!: (session: SessionSnapshot) => void;
    const pending = new Promise<SessionSnapshot>((done) => {
      resolve = done;
    });
    renderWith(pending, <Viewer />);
    expect(screen.getByText('pending')).toBeInTheDocument();

    await act(async () => resolve(MEMBER));
    expect(screen.getByText('authenticated')).toBeInTheDocument();
  });

  it('is the session right away once it has arrived', async () => {
    const ready = Promise.resolve(VISITOR);
    await ready;
    renderWith(ready, <Viewer />);
    expect(await screen.findByText('anonymous')).toBeInTheDocument();
  });

  it('is anonymous without a session provider', () => {
    renderWith(null, <Viewer />);
    expect(screen.getByText('anonymous')).toBeInTheDocument();
  });
});
