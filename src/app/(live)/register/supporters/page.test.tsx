import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect } from 'vitest';
import { renderWithQuery } from '@/test/query';
import { useSupporterRegisterStore } from '@/stores/supporterRegisterStore';
import RegisterSupportersPage from './page';

describe('RegisterSupportersPage route (/register/supporters)', () => {
  it('renders supporters registration wizard step 1', () => {
    renderWithQuery(<RegisterSupportersPage />);

    expect(screen.getByRole('heading', { name: /cadastro/i })).toBeInTheDocument();
    expect(screen.getAllByText(/dados pessoais/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByLabelText(/nome completo/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /continuar/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Trocar perfil' })).toHaveAttribute(
      'href',
      '/select-role'
    );
  });
});

describe('supporter sign-up access step and completion', () => {
  it('asks for the access data on step 2 and goes back to the personal data', async () => {
    const user = userEvent.setup();
    useSupporterRegisterStore.setState({ step: 2, formData: { email: 'maria@igreja.org' } });

    renderWithQuery(<RegisterSupportersPage />);

    expect(screen.getByRole('button', { name: 'Finalizar cadastro' })).toBeInTheDocument();
    expect(screen.getByLabelText(/nome de usuário/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Voltar' }));

    expect(useSupporterRegisterStore.getState().step).toBe(1);
    expect(screen.getByLabelText(/nome completo/i)).toBeInTheDocument();
  });

  it('leads to the new profile once the sign-up finishes', () => {
    useSupporterRegisterStore.setState({ step: 2, formData: { email: 'maria@igreja.org' } });
    renderWithQuery(<RegisterSupportersPage />);

    // completeStep2 succeeded.
    act(() => useSupporterRegisterStore.setState({ step: 3 }));

    expect(screen.getByRole('heading', { name: 'Cadastro realizado!' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir para meu perfil' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Trocar perfil' })).not.toBeInTheDocument();
    expect(screen.queryByText('Já tem uma conta?')).not.toBeInTheDocument();
  });
});
