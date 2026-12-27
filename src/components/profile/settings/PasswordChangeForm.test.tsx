import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { expectWaitThenRetry, limitedFor1s } from '@/test/retryWait';
import PasswordChangeForm from './PasswordChangeForm';
import { ApiError } from '@/lib/api/client';
import { requestPasswordReset } from '@/services/auth.service';
import { changeAccountPassword } from '@/services/profile.service';
import { useFeedbackStore } from '@/stores/feedbackStore';
import { clearUserStores } from '@/stores/sessionStore';

const mockReplace = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), replace: mockReplace, push: vi.fn() }),
}));
vi.mock('@/services/profile.service', () => ({ changeAccountPassword: vi.fn() }));
vi.mock('@/services/auth.service', () => ({ requestPasswordReset: vi.fn() }));
vi.mock('@/stores/sessionStore', () => ({ clearUserStores: vi.fn() }));

const current = () => screen.getByLabelText(/^Senha Atual/);
const next = () => screen.getByLabelText(/^Nova Senha/);
const confirm = () => screen.getByLabelText(/^Confirmar Nova Senha/);
const submit = () => screen.getByRole('button', { name: /^Alterar senha$/i });
const resetLink = () =>
  screen.getByRole('button', { name: /Enviar link de redefinição para meu e-mail/i });

async function fill(user: ReturnType<typeof userEvent.setup>, values: [string, string, string]) {
  await user.type(current(), values[0]);
  await user.type(next(), values[1]);
  await user.type(confirm(), values[2]);
}

beforeEach(() => {
  vi.mocked(changeAccountPassword).mockReset();
  vi.mocked(requestPasswordReset).mockReset();
  vi.mocked(clearUserStores).mockReset();
  mockReplace.mockReset();
  useFeedbackStore.setState({ current: null });
});

describe('PasswordChangeForm', () => {
  it('names the form, requires every field and reads the requirements with the new password', () => {
    render(<PasswordChangeForm currentEmail="ana@missao.org" />);

    expect(screen.getByRole('form', { name: /^Redefinição de senha$/i })).toBeInTheDocument();
    for (const field of [current(), next(), confirm()]) expect(field).toBeRequired();
    expect(current()).toHaveAttribute('autocomplete', 'current-password');
    expect(next()).toHaveAttribute('autocomplete', 'new-password');
    expect(next()).toHaveAccessibleDescription(/Pelo menos 8 caracteres/);
  });

  it('marks every empty field and focuses the first, without calling the API', async () => {
    const user = userEvent.setup();
    render(<PasswordChangeForm currentEmail="ana@missao.org" />);

    await user.click(submit());

    expect(current()).toHaveAccessibleDescription('Informe a senha atual.');
    expect(next()).toHaveAccessibleDescription(/^Informe a nova senha\./);
    expect(confirm()).toHaveAccessibleDescription('Confirme a nova senha.');
    expect(current()).toHaveFocus();
    expect(changeAccountPassword).not.toHaveBeenCalled();
  });

  it('refuses a weak or mismatched new password and focuses it', async () => {
    const user = userEvent.setup();
    render(<PasswordChangeForm currentEmail="ana@missao.org" />);

    await fill(user, ['Antiga@123', 'fraca', 'outra']);
    await user.click(submit());

    expect(next()).toHaveAccessibleDescription(/^Senha fraca: inclua/);
    expect(confirm()).toHaveAccessibleDescription('As senhas não coincidem.');
    expect(next()).toHaveFocus();
  });

  it('changes the password, ends the local session and sends the user to log in', async () => {
    vi.mocked(changeAccountPassword).mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(<PasswordChangeForm currentEmail="ana@missao.org" />);

    await fill(user, ['Antiga@123', 'Nova@Senha1', 'Nova@Senha1']);
    await user.click(submit());

    await waitFor(() =>
      expect(changeAccountPassword).toHaveBeenCalledWith({
        currentPassword: 'Antiga@123',
        newPassword: 'Nova@Senha1',
        newPasswordConfirmation: 'Nova@Senha1',
      })
    );
    expect(clearUserStores).toHaveBeenCalledTimes(1);
    expect(mockReplace).toHaveBeenCalledWith('/login');
    expect(useFeedbackStore.getState().current).toMatchObject({
      severity: 'success',
      message:
        'Senha alterada. Enviamos um aviso de segurança para o seu e-mail. Entre novamente com a nova senha.',
    });
  });

  it('points at the current password when the API refuses it, and stays logged in', async () => {
    vi.mocked(changeAccountPassword).mockRejectedValue(
      new ApiError('A senha atual está incorreta.', 400, {
        currentPassword: 'A senha atual está incorreta.',
      })
    );
    const user = userEvent.setup();
    render(<PasswordChangeForm currentEmail="ana@missao.org" />);

    await fill(user, ['Errada@123', 'Nova@Senha1', 'Nova@Senha1']);
    await user.click(submit());

    await waitFor(() =>
      expect(current()).toHaveAccessibleDescription('A senha atual está incorreta.')
    );
    expect(current()).toHaveFocus();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(clearUserStores).not.toHaveBeenCalled();
  });

  it('shows any other failure in an alert', async () => {
    vi.mocked(changeAccountPassword).mockRejectedValue(new ApiError('Servidor indisponível.', 502));
    const user = userEvent.setup();
    render(<PasswordChangeForm currentEmail="ana@missao.org" />);

    await fill(user, ['Antiga@123', 'Nova@Senha1', 'Nova@Senha1']);
    await user.click(submit());

    expect(await screen.findByRole('alert')).toHaveTextContent('Servidor indisponível.');
  });

  it('"Cancelar" clears the three fields and their errors', async () => {
    const user = userEvent.setup();
    render(<PasswordChangeForm currentEmail="ana@missao.org" />);
    const cancel = screen.getByRole('button', { name: 'Cancelar alteração de senha' });

    expect(cancel).toBeDisabled();
    await user.type(next(), 'x');
    await user.click(submit());
    await user.click(cancel);

    for (const field of [current(), next(), confirm()]) {
      expect(field).toHaveValue('');
      expect(field).not.toHaveAttribute('aria-invalid', 'true');
    }
  });

  it('sends the reset link to the saved e-mail and announces where it went', async () => {
    vi.mocked(requestPasswordReset).mockResolvedValue({ found: true, message: 'ok' } as never);
    const user = userEvent.setup();
    render(<PasswordChangeForm currentEmail="ana@missao.org" />);

    await user.click(resetLink());

    await waitFor(() =>
      expect(requestPasswordReset).toHaveBeenCalledWith({ login: 'ana@missao.org' })
    );
    expect(useFeedbackStore.getState().current).toMatchObject({
      severity: 'info',
      message: expect.stringContaining('ana@missao.org'),
    });
  });

  it('reports a failed reset link request', async () => {
    vi.mocked(requestPasswordReset).mockRejectedValue(new Error('Falhou o envio.'));
    const user = userEvent.setup();
    render(<PasswordChangeForm currentEmail="ana@missao.org" />);

    await user.click(resetLink());

    await waitFor(() =>
      expect(useFeedbackStore.getState().current).toMatchObject({
        severity: 'error',
        message: 'Falhou o envio.',
      })
    );
  });

  it('never sends a reset link while the saved e-mail is unknown', () => {
    render(<PasswordChangeForm currentEmail={undefined} />);

    expect(resetLink()).toBeDisabled();
    expect(resetLink()).toHaveAccessibleDescription(
      /Não foi possível carregar o seu e-mail para enviar o link/
    );
  });
  it.each([
    ['an error without a message', new Error('')],
    ['a value that is not an error', 'offline'],
  ])('uses a generic message when the reset link fails with %s', async (_, failure) => {
    vi.mocked(requestPasswordReset).mockRejectedValue(failure);
    const user = userEvent.setup();
    render(<PasswordChangeForm currentEmail="ana@missao.org" />);

    await user.click(resetLink());

    await waitFor(() =>
      expect(useFeedbackStore.getState().current).toMatchObject({
        severity: 'error',
        message: 'Não foi possível enviar o link de redefinição de senha.',
      })
    );
  });

  it('shows the wait on the button when the API limits the confirmations', async () => {
    vi.mocked(changeAccountPassword).mockRejectedValue(limitedFor1s());
    const user = userEvent.setup();
    render(<PasswordChangeForm currentEmail="ana@missao.org" />);

    await fill(user, ['Senha@123', 'Nova@Senha1', 'Nova@Senha1']);
    await user.click(submit());

    await expectWaitThenRetry(/^Alterar senha$/i, vi.mocked(changeAccountPassword));
  });

  it('shows the wait on the reset link button only', async () => {
    vi.mocked(requestPasswordReset).mockRejectedValue(limitedFor1s());
    const user = userEvent.setup();
    render(<PasswordChangeForm currentEmail="ana@missao.org" />);

    await user.click(resetLink());

    expect(await screen.findByRole('button', { name: 'Aguarde 1 s' })).toBeDisabled();
    expect(submit()).toBeEnabled();
    await waitFor(() => expect(resetLink()).toBeEnabled(), { timeout: 4000 });
    expect(requestPasswordReset).toHaveBeenCalledTimes(1);
  });
});
