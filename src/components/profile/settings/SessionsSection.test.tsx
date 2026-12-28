import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api/client';
import { terminateAllSessions } from '@/services/auth.service';
import { useFeedbackStore } from '@/stores/feedbackStore';
import { clearUserStores } from '@/stores/sessionStore';
import SessionsSection from './SessionsSection';

const router = { replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('@/services/auth.service', () => ({ terminateAllSessions: vi.fn() }));
vi.mock('@/stores/sessionStore', () => ({ clearUserStores: vi.fn() }));

const endAll = () =>
  userEvent.click(screen.getByRole('button', { name: 'Encerrar todas as sessões' }));

describe('SessionsSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    render(<SessionsSection />);
  });

  it('ends every session and goes to login', async () => {
    vi.mocked(terminateAllSessions).mockResolvedValue({ message: 'ok' });

    await endAll();

    expect(clearUserStores).toHaveBeenCalledTimes(1);
    expect(router.replace).toHaveBeenCalledWith('/login');
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(useFeedbackStore.getState().current?.message).toBe(
      'Todas as sessões foram encerradas. Entre novamente.'
    );
  });

  it('stays signed in and says why when it fails', async () => {
    vi.mocked(terminateAllSessions).mockRejectedValueOnce(new ApiError('Sem conexão', 0));
    await endAll();
    expect(screen.getByRole('alert')).toHaveTextContent('Sem conexão');
    expect(clearUserStores).not.toHaveBeenCalled();

    vi.mocked(terminateAllSessions).mockRejectedValueOnce('boom');
    await endAll();
    expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível encerrar as sessões');
    expect(router.replace).not.toHaveBeenCalled();
  });
});
