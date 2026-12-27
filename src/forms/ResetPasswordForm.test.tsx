import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { expectWaitThenRetry, limitedFor1s } from '@/test/retryWait';
import ResetPasswordForm from './ResetPasswordForm';
import { ApiError } from '@/lib/api/client';
import { resetPassword } from '@/services/auth.service';

vi.mock('@/services/auth.service', () => ({
  RESET_PASSWORD_TOKEN_TTL_MINUTES: 60,
  resetPassword: vi.fn(),
}));

const STRONG = 'Senha@Forte1';

describe('ResetPasswordForm', () => {
  beforeEach(() => vi.mocked(resetPassword).mockReset());

  it('reads the password rules with the field instead of hiding them in a tooltip', () => {
    render(<ResetPasswordForm token="t" />);

    const field = screen.getByLabelText(/^nova senha/i);
    expect(field).toBeRequired();
    const rules = screen.getByRole('region', { name: 'Requisitos da senha' });
    expect(field.getAttribute('aria-describedby')).toContain(rules.id);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('focuses the first invalid field on submit', async () => {
    const user = userEvent.setup();
    render(<ResetPasswordForm token="t" />);

    await user.click(screen.getByRole('button', { name: /salvar|redefinir/i }));

    const field = screen.getByLabelText(/^nova senha/i);
    await waitFor(() => expect(field).toHaveFocus());
    expect(field).toHaveAttribute('aria-invalid', 'true');
  });

  it('moves focus to the confirmation once the password is saved', async () => {
    const user = userEvent.setup();
    vi.mocked(resetPassword).mockResolvedValue(undefined as never);
    render(<ResetPasswordForm token="t" />);

    await user.type(screen.getByLabelText(/^nova senha/i), STRONG);
    await user.type(screen.getByLabelText(/^confirmar nova senha/i), STRONG);
    await user.click(screen.getByRole('button', { name: /salvar|redefinir/i }));

    await waitFor(() =>
      expect(
        screen.getByRole('heading', { level: 2, name: 'Senha alterada com sucesso!' })
      ).toHaveFocus()
    );
  });

  it('names an invalid link with a heading', () => {
    render(<ResetPasswordForm token={null} />);

    expect(screen.getByRole('heading', { level: 2, name: 'Link inválido' })).toBeInTheDocument();
  });

  it('offers a new link when the API refuses this one', async () => {
    const user = userEvent.setup();
    vi.mocked(resetPassword).mockRejectedValueOnce(
      new ApiError('Token inválido', 401, {}, 'E_INVALID_PASSWORD_RESET_TOKEN')
    );
    render(<ResetPasswordForm token="old" />);

    await user.type(screen.getByLabelText(/^nova senha/i), STRONG);
    await user.type(screen.getByLabelText(/^confirmar nova senha/i), STRONG);
    await user.click(screen.getByRole('button', { name: /salvar nova senha/i }));

    await waitFor(() =>
      expect(
        screen.getByRole('heading', { level: 2, name: 'Link inválido ou expirado' })
      ).toHaveFocus()
    );
    expect(screen.getByRole('alert')).toHaveTextContent(/já foi usado, expirou.*60 minutos/);
    expect(screen.getByRole('link', { name: 'Solicitar novo link' })).toHaveAttribute(
      'href',
      '/forgot-password'
    );
    expect(screen.queryByLabelText(/^nova senha/i)).not.toBeInTheDocument();
  });

  it.each([
    [new Error('Este link já foi utilizado'), 'Este link já foi utilizado'],
    ['offline', 'Não foi possível redefinir a senha'],
  ])('keeps the form with the reason when saving fails (%s)', async (failure, message) => {
    const user = userEvent.setup();
    vi.mocked(resetPassword).mockRejectedValueOnce(failure);
    render(<ResetPasswordForm token="t" />);

    await user.type(screen.getByLabelText(/^nova senha/i), STRONG);
    await user.type(screen.getByLabelText(/^confirmar nova senha/i), STRONG);
    await user.click(screen.getByRole('button', { name: /salvar|redefinir/i }));

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(resetPassword).toHaveBeenCalledWith({
      token: 't',
      password: STRONG,
      passwordConfirmation: STRONG,
    });
    expect(screen.getByLabelText(/^nova senha/i)).toBeInTheDocument();
  });

  it('shows the wait on the button when the API limits the attempts', async () => {
    vi.mocked(resetPassword).mockRejectedValueOnce(limitedFor1s());
    const user = userEvent.setup();
    render(<ResetPasswordForm token="t" />);

    await user.type(screen.getByLabelText(/^nova senha/i), STRONG);
    await user.type(screen.getByLabelText(/^confirmar nova senha/i), STRONG);
    await user.click(screen.getByRole('button', { name: /salvar nova senha/i }));

    await expectWaitThenRetry(/salvar nova senha/i, vi.mocked(resetPassword));
  });
});
