import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import AuthRequiredDialog from './AuthRequiredDialog';

function renderDialog(onClose = vi.fn()) {
  render(
    <AuthRequiredDialog
      open
      action="ofertar para este projeto"
      returnTo="/user/samuel_m?tab=projetos"
      onClose={onClose}
    />
  );
  return onClose;
}

describe('AuthRequiredDialog', () => {
  it('is a labelled and described dialog that names the action', () => {
    renderDialog();

    const dialog = screen.getByRole('dialog', { name: 'Entre para continuar' });
    expect(dialog).toHaveAccessibleDescription(
      'Para ofertar para este projeto, entre na sua conta ou crie uma. É rápido e gratuito.'
    );
  });

  it('sends to login coming back to the same profile, or to sign-up', () => {
    renderDialog();

    expect(screen.getByRole('link', { name: 'Entrar' })).toHaveAttribute(
      'href',
      '/login?next=%2Fuser%2Fsamuel_m%3Ftab%3Dprojetos'
    );
    expect(screen.getByRole('link', { name: 'Criar conta' })).toHaveAttribute(
      'href',
      '/select-role'
    );
  });

  it('"Agora não" and Escape close it', async () => {
    const user = userEvent.setup();
    const onClose = renderDialog();

    await user.click(screen.getByRole('button', { name: 'Agora não' }));
    await user.keyboard('{Escape}');

    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('puts the focus on "Entrar" when it opens', () => {
    renderDialog();
    expect(screen.getByRole('link', { name: 'Entrar' })).toHaveFocus();
  });
});
