import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { expectWaitThenRetry, limitedFor1s } from '@/test/retryWait';
import AccountClosureSection from './AccountClosureSection';
import { ApiError } from '@/lib/api/client';
import { closeAccount } from '@/services/profile.service';
import { useFeedbackStore } from '@/stores/feedbackStore';
import { clearUserStores } from '@/stores/sessionStore';

const mockReplace = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), replace: mockReplace, push: vi.fn() }),
}));
vi.mock('@/services/profile.service', () => ({ closeAccount: vi.fn() }));
vi.mock('@/stores/sessionStore', () => ({ clearUserStores: vi.fn() }));

beforeEach(() => {
  vi.mocked(closeAccount).mockReset();
  vi.mocked(clearUserStores).mockReset();
  mockReplace.mockReset();
  useFeedbackStore.setState({ current: null });
});

const dialog = () => screen.getByRole('dialog');
const password = () => within(dialog()).getByLabelText(/^Senha atual/i);

describe('AccountClosureSection — missionary (soft delete)', () => {
  const open = async (user: ReturnType<typeof userEvent.setup>) => {
    render(<AccountClosureSection role="missionary" />);
    await user.click(screen.getByRole('button', { name: 'Desativar Conta de Missionário' }));
  };

  it('is a landmark section that explains the soft delete in words, not only in red', () => {
    render(<AccountClosureSection role="missionary" />);

    const section = screen.getByRole('region', { name: 'Zona de Perigo' });
    expect(within(section).getByText(/exclusão lógica/i)).toBeInTheDocument();
    expect(within(section).getByText(/ocultos e inacessíveis ao público/i)).toBeInTheDocument();
  });

  it('opens a labelled, described dialog that asks for the current password', async () => {
    const user = userEvent.setup();
    await open(user);

    expect(dialog()).toHaveAccessibleName('Confirmar Desativação de Conta');
    expect(dialog()).toHaveAccessibleDescription(/perfil público, projetos e postagens/i);
    expect(password()).toBeRequired();
    expect(password()).toHaveFocus();
    expect(within(dialog()).queryByLabelText(/Digite EXCLUIR/i)).not.toBeInTheDocument();
  });

  it('asks for the password before calling the API', async () => {
    const user = userEvent.setup();
    await open(user);

    await user.click(within(dialog()).getByRole('button', { name: 'Desativar conta' }));

    expect(password()).toHaveAccessibleDescription('Informe a senha atual para confirmar.');
    expect(closeAccount).not.toHaveBeenCalled();
  });

  it('deactivates, ends the local session and leaves for the home page with a notice', async () => {
    vi.mocked(closeAccount).mockResolvedValue('DEACTIVATED');
    const user = userEvent.setup();
    await open(user);

    await user.type(password(), 'Senha@123');
    await user.click(within(dialog()).getByRole('button', { name: 'Desativar conta' }));

    await waitFor(() =>
      expect(closeAccount).toHaveBeenCalledWith({
        role: 'missionary',
        currentPassword: 'Senha@123',
        confirmation: '',
      })
    );
    expect(clearUserStores).toHaveBeenCalledTimes(1);
    expect(mockReplace).toHaveBeenCalledWith('/');
    expect(useFeedbackStore.getState().current).toMatchObject({
      severity: 'info',
      message:
        'Sua conta de missionário foi desativada e seu perfil não aparece mais para o público. Para reativá-la, fale com o suporte.',
    });
  });

  it('keeps the dialog open with the error on the password when the API refuses it', async () => {
    vi.mocked(closeAccount).mockRejectedValue(
      new ApiError('Revise', 422, { currentPassword: 'A senha atual está incorreta.' })
    );
    const user = userEvent.setup();
    await open(user);

    await user.type(password(), 'errada');
    await user.click(within(dialog()).getByRole('button', { name: 'Desativar conta' }));

    await waitFor(() =>
      expect(password()).toHaveAccessibleDescription('A senha atual está incorreta.')
    );
    expect(password()).toHaveFocus();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('shows any other failure inside the dialog', async () => {
    vi.mocked(closeAccount).mockRejectedValue(new ApiError('Servidor indisponível.', 502));
    const user = userEvent.setup();
    await open(user);

    await user.type(password(), 'Senha@123');
    await user.click(within(dialog()).getByRole('button', { name: 'Desativar conta' }));

    expect(await within(dialog()).findByRole('alert')).toHaveTextContent('Servidor indisponível.');
  });

  it('"Cancelar" and Escape close the dialog, forget the password and return focus', async () => {
    const user = userEvent.setup();
    render(<AccountClosureSection role="missionary" />);
    // The page behind an open modal is hidden from assistive tech: find it first.
    const trigger = screen.getByRole('button', { name: 'Desativar Conta de Missionário' });
    await user.click(trigger);

    await user.type(password(), 'Senha@123');
    await user.click(within(dialog()).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());

    await user.click(trigger);
    expect(password()).toHaveValue('');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
  it('keeps the dialog open on Escape while the account is being closed', async () => {
    let finish: (value: 'DEACTIVATED') => void = () => undefined;
    vi.mocked(closeAccount).mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    const user = userEvent.setup();
    await open(user);

    await user.type(password(), 'Senha@123');
    await user.click(within(dialog()).getByRole('button', { name: 'Desativar conta' }));
    fireEvent.keyDown(dialog(), { key: 'Escape' });

    expect(dialog()).toBeInTheDocument();
    expect(password()).toHaveValue('Senha@123');

    finish('DEACTIVATED');
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
  });
});

describe('AccountClosureSection — supporter (hard delete)', () => {
  const open = async (user: ReturnType<typeof userEvent.setup>) => {
    render(<AccountClosureSection role="supporter" />);
    await user.click(screen.getByRole('button', { name: 'Excluir Conta Definitivamente' }));
  };
  const word = () => within(dialog()).getByLabelText(/Digite EXCLUIR para confirmar/i);
  const confirmButton = () =>
    within(dialog()).getByRole('button', { name: 'Excluir conta definitivamente' });

  it('explains that the deletion cannot be undone', () => {
    render(<AccountClosureSection role="supporter" />);
    expect(screen.getByText(/não poderá ser desfeita/i)).toBeInTheDocument();
  });

  it('requires the password and the exact confirmation word', async () => {
    const user = userEvent.setup();
    await open(user);

    expect(word()).toBeRequired();
    await user.type(password(), 'Senha@123');
    await user.type(word(), 'excluir');
    await user.click(confirmButton());

    expect(word()).toHaveAccessibleDescription('Digite EXCLUIR para confirmar.');
    expect(word()).toHaveFocus();
    expect(closeAccount).not.toHaveBeenCalled();
  });

  it('deletes the account and leaves for the home page', async () => {
    vi.mocked(closeAccount).mockResolvedValue('DELETED');
    const user = userEvent.setup();
    await open(user);

    await user.type(password(), 'Senha@123');
    await user.type(word(), 'EXCLUIR');
    await user.click(confirmButton());

    await waitFor(() =>
      expect(closeAccount).toHaveBeenCalledWith({
        role: 'supporter',
        currentPassword: 'Senha@123',
        confirmation: 'EXCLUIR',
      })
    );
    expect(mockReplace).toHaveBeenCalledWith('/');
    expect(useFeedbackStore.getState().current).toMatchObject({
      severity: 'info',
      message: 'Sua conta de apoiador foi excluída definitivamente.',
    });
  });

  it('shows the wait on the confirm button when the API limits the confirmations', async () => {
    vi.mocked(closeAccount).mockRejectedValue(limitedFor1s());
    const user = userEvent.setup();
    render(<AccountClosureSection role="missionary" />);

    await user.click(screen.getByRole('button', { name: 'Desativar Conta de Missionário' }));
    await user.type(password(), 'Senha@123');
    await user.click(within(dialog()).getByRole('button', { name: 'Desativar conta' }));

    await expectWaitThenRetry(/^Desativar conta$/, vi.mocked(closeAccount));
  });
});
