import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionProvider } from '@/components/auth/SessionProvider';
import { ApiError } from '@/lib/api/client';
import { ANONYMOUS_SESSION, type SessionSnapshot } from '@/lib/auth/session';
import { getFollowState, setFollowing } from '@/services/follow.service';
import { useFeedbackStore } from '@/stores/feedbackStore';
import { createTestQueryClient } from '@/test/query';
import { authenticatedSession } from '@/test/session';
import FollowButton from './FollowButton';

vi.mock('@/services/follow.service', () => ({
  getFollowState: vi.fn(),
  setFollowing: vi.fn(),
}));

const MISSIONARY = '01936f3e-1c2a-7b4d-8e5f-6a7b8c9d0e1f';

async function renderAs(session: SessionSnapshot) {
  const client = createTestQueryClient();
  const sessionPromise = Promise.resolve(session);
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <SessionProvider session={sessionPromise}>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </SessionProvider>
  );
  await act(async () => {
    render(<FollowButton userId={MISSIONARY} missionaryName="Samuel" />, { wrapper: Wrapper });
  });
}

beforeEach(() => {
  vi.mocked(getFollowState).mockReset();
  vi.mocked(setFollowing).mockReset();
  useFeedbackStore.setState({ current: null });
});

describe('FollowButton', () => {
  it('asks a visitor to log in and never calls the API', async () => {
    const user = userEvent.setup();
    await renderAs(ANONYMOUS_SESSION);

    await user.click(screen.getByRole('button', { name: 'Seguir' }));

    expect(await screen.findByRole('dialog', { name: 'Entre para continuar' })).toHaveTextContent(
      'Para seguir este missionário'
    );
    expect(getFollowState).not.toHaveBeenCalled();
    expect(setFollowing).not.toHaveBeenCalled();
  });

  it('shows "Seguindo" to a member who already follows', async () => {
    vi.mocked(getFollowState).mockResolvedValue({ following: true, followersCount: 4 });
    await renderAs(authenticatedSession('SUPPORTER'));

    const button = await screen.findByRole('button', { name: 'Seguindo' });
    expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(getFollowState).toHaveBeenCalledWith(MISSIONARY);
  });

  it('follows at once on click and confirms with a toast', async () => {
    vi.mocked(getFollowState).mockResolvedValue({ following: false, followersCount: 4 });
    let confirm!: (value: { following: boolean; followersCount: number }) => void;
    vi.mocked(setFollowing).mockReturnValue(
      new Promise((resolve) => {
        confirm = resolve;
      })
    );
    const user = userEvent.setup();
    await renderAs(authenticatedSession('MISSIONARY'));
    const button = await screen.findByRole('button', { name: 'Seguir' });
    await waitFor(() => expect(button).toHaveAttribute('aria-pressed', 'false'));

    await user.click(button);

    // Optimistic: the button flips before the API answers (NF 3.1).
    expect(screen.getByRole('button', { name: 'Seguindo' })).toHaveAttribute('aria-busy', 'true');
    expect(setFollowing).toHaveBeenCalledWith(MISSIONARY, true);
    // A second click while the first is in flight does nothing.
    await user.click(screen.getByRole('button', { name: 'Seguindo' }));
    expect(setFollowing).toHaveBeenCalledTimes(1);

    await act(async () => confirm({ following: true, followersCount: 5 }));
    expect(useFeedbackStore.getState().current?.message).toBe('Você agora segue Samuel.');
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Seguindo' })).not.toHaveAttribute('aria-busy')
    );
  });

  it('unfollows and says so', async () => {
    vi.mocked(getFollowState).mockResolvedValue({ following: true, followersCount: 4 });
    vi.mocked(setFollowing).mockResolvedValue({ following: false, followersCount: 3 });
    const user = userEvent.setup();
    await renderAs(authenticatedSession('SUPPORTER'));

    await user.click(await screen.findByRole('button', { name: 'Seguindo' }));

    expect(await screen.findByRole('button', { name: 'Seguir' })).toBeInTheDocument();
    expect(setFollowing).toHaveBeenCalledWith(MISSIONARY, false);
    await waitFor(() =>
      expect(useFeedbackStore.getState().current?.message).toBe('Você deixou de seguir Samuel.')
    );
  });

  it.each([
    [
      new ApiError('Muitas ações seguidas. Aguarde um pouco.', 429),
      'Muitas ações seguidas. Aguarde um pouco.',
    ],
    [new Error('boom'), 'Não foi possível atualizar. Tente novamente.'],
  ])('puts the button back and shows the error when the API fails (%#)', async (error, message) => {
    vi.mocked(getFollowState).mockResolvedValue({ following: false, followersCount: 0 });
    vi.mocked(setFollowing).mockRejectedValue(error);
    const user = userEvent.setup();
    await renderAs(authenticatedSession('SUPPORTER'));

    await user.click(await screen.findByRole('button', { name: 'Seguir' }));

    await waitFor(() =>
      expect(useFeedbackStore.getState().current).toEqual(
        expect.objectContaining({ message, severity: 'error' })
      )
    );
    expect(screen.getByRole('button', { name: 'Seguir' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('is hidden from an admin, who cannot follow', async () => {
    await renderAs(authenticatedSession('ADMIN'));
    expect(screen.queryByRole('button', { name: /seguir/i })).not.toBeInTheDocument();
    expect(getFollowState).not.toHaveBeenCalled();
  });

  it('is hidden from the profile owner', async () => {
    await renderAs(authenticatedSession('MISSIONARY', MISSIONARY));
    expect(screen.queryByRole('button', { name: /seguir/i })).not.toBeInTheDocument();
    expect(getFollowState).not.toHaveBeenCalled();
  });
});
