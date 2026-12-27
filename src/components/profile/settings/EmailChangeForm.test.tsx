import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { expectWaitThenRetry, limitedFor1s } from '@/test/retryWait';
import EmailChangeForm from './EmailChangeForm';
import { ApiError } from '@/lib/api/client';
import { changeAccountEmail } from '@/services/profile.service';
import { useFeedbackStore } from '@/stores/feedbackStore';

const mockRefresh = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mockRefresh, replace: vi.fn(), push: vi.fn() }),
}));
vi.mock('@/services/profile.service', () => ({ changeAccountEmail: vi.fn() }));

const newEmail = () => screen.getByRole('textbox', { name: /Novo e-mail/i });
const password = () => screen.getByLabelText(/Senha atual \(para confirmar\)/i);
const submit = () => screen.getByRole('button', { name: /^Atualizar e-mail$/i });
const cancel = () => screen.getByRole('button', { name: 'Cancelar alteração de e-mail' });

beforeEach(() => {
  vi.mocked(changeAccountEmail).mockReset();
  mockRefresh.mockReset();
  useFeedbackStore.setState({ current: null });
});

describe('EmailChangeForm', () => {
  it('is a form named by its heading that shows the current e-mail', () => {
    render(<EmailChangeForm currentEmail="atual@missao.org" />);

    expect(
      screen.getByRole('form', { name: /^Alteração de e-mail de login$/i })
    ).toBeInTheDocument();
    expect(screen.getByText('atual@missao.org')).toBeInTheDocument();
    expect(newEmail()).toBeRequired();
    expect(newEmail()).toHaveAttribute('autocomplete', 'email');
    expect(password()).toBeRequired();
  });

  it('marks both empty fields and focuses the first one, without calling the API', async () => {
    const user = userEvent.setup();
    render(<EmailChangeForm currentEmail="atual@missao.org" />);

    await user.click(submit());

    expect(newEmail()).toHaveAttribute('aria-invalid', 'true');
    expect(newEmail()).toHaveAccessibleDescription('Informe o novo endereço de e-mail.');
    expect(password()).toHaveAccessibleDescription(
      'A senha atual é obrigatória para confirmar a alteração.'
    );
    expect(newEmail()).toHaveFocus();
    expect(changeAccountEmail).not.toHaveBeenCalled();
  });

  it('refuses the current e-mail in another case and focuses the e-mail field', async () => {
    const user = userEvent.setup();
    render(<EmailChangeForm currentEmail="atual@missao.org" />);

    await user.type(newEmail(), 'ATUAL@missao.org');
    await user.type(password(), 'Senha@123');
    await user.click(submit());

    expect(newEmail()).toHaveAccessibleDescription(
      'O novo e-mail deve ser diferente do e-mail atual.'
    );
    expect(newEmail()).toHaveFocus();
  });

  it('saves the trimmed e-mail, reports it, clears the form and announces the change', async () => {
    vi.mocked(changeAccountEmail).mockResolvedValue({ email: 'novo@missao.org' } as never);
    const onChanged = vi.fn();
    const user = userEvent.setup();
    render(<EmailChangeForm currentEmail="atual@missao.org" onChanged={onChanged} />);

    await user.type(newEmail(), '  novo@missao.org ');
    await user.type(password(), 'Senha@123');
    await user.click(submit());

    await waitFor(() =>
      expect(changeAccountEmail).toHaveBeenCalledWith({
        email: 'novo@missao.org',
        currentPassword: 'Senha@123',
      })
    );
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith('novo@missao.org'));
    expect(newEmail()).toHaveValue('');
    expect(password()).toHaveValue('');
    expect(useFeedbackStore.getState().current).toMatchObject({
      severity: 'success',
      message:
        'E-mail de login alterado para novo@missao.org. Enviamos um aviso de segurança para o endereço anterior.',
    });
    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });

  it('puts the API field errors on their fields', async () => {
    vi.mocked(changeAccountEmail).mockRejectedValue(
      new ApiError('Revise os campos', 422, { email: 'Este e-mail já está em uso.' })
    );
    const user = userEvent.setup();
    render(<EmailChangeForm currentEmail="atual@missao.org" />);

    await user.type(newEmail(), 'usado@missao.org');
    await user.type(password(), 'Senha@123');
    await user.click(submit());

    await waitFor(() =>
      expect(newEmail()).toHaveAccessibleDescription('Este e-mail já está em uso.')
    );
    expect(newEmail()).toHaveFocus();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows any other failure in an alert inside the form', async () => {
    vi.mocked(changeAccountEmail).mockRejectedValue(new ApiError('Servidor indisponível.', 502));
    const user = userEvent.setup();
    render(<EmailChangeForm currentEmail="atual@missao.org" />);

    await user.type(newEmail(), 'novo@missao.org');
    await user.type(password(), 'Senha@123');
    await user.click(submit());

    expect(await screen.findByRole('alert')).toHaveTextContent('Servidor indisponível.');
    expect(useFeedbackStore.getState().current).toMatchObject({ severity: 'error' });
  });

  it('enables "Cancelar" only after typing, and it clears values and errors', async () => {
    const user = userEvent.setup();
    render(<EmailChangeForm currentEmail="atual@missao.org" />);

    expect(cancel()).toBeDisabled();
    await user.type(newEmail(), 'x');
    await user.click(submit());
    expect(newEmail()).toHaveAttribute('aria-invalid', 'true');

    await user.click(cancel());
    expect(newEmail()).toHaveValue('');
    expect(newEmail()).not.toHaveAttribute('aria-invalid', 'true');
    expect(cancel()).toBeDisabled();
  });

  it('says so when the current e-mail could not be loaded, and still lets the user change it', async () => {
    vi.mocked(changeAccountEmail).mockResolvedValue({ email: 'novo@missao.org' } as never);
    const user = userEvent.setup();
    render(<EmailChangeForm currentEmail={undefined} />);

    expect(screen.getByText(/não foi possível carregar o e-mail atual/i)).toBeInTheDocument();
    await user.type(newEmail(), 'novo@missao.org');
    await user.type(password(), 'Senha@123');
    await user.click(submit());
    await waitFor(() => expect(changeAccountEmail).toHaveBeenCalled());
  });
  it('reports the typed e-mail when the API answers without one', async () => {
    vi.mocked(changeAccountEmail).mockResolvedValue(undefined as never);
    const onChanged = vi.fn();
    const user = userEvent.setup();
    render(<EmailChangeForm currentEmail="atual@missao.org" onChanged={onChanged} />);

    await user.type(newEmail(), 'novo@missao.org');
    await user.type(password(), 'Senha@123');
    await user.click(submit());

    await waitFor(() => expect(onChanged).toHaveBeenCalledWith('novo@missao.org'));
    expect(useFeedbackStore.getState().current?.message).toMatch(
      /^E-mail de login alterado para novo@missao\.org\./
    );
  });

  it('shows the wait on the button when the API limits the confirmations', async () => {
    vi.mocked(changeAccountEmail).mockRejectedValue(limitedFor1s());
    const user = userEvent.setup();
    render(<EmailChangeForm currentEmail="atual@missao.org" />);

    await user.type(newEmail(), 'novo@missao.org');
    await user.type(password(), 'Senha@123');
    await user.click(submit());

    await expectWaitThenRetry(/^Atualizar e-mail$/i, vi.mocked(changeAccountEmail));
  });
});
