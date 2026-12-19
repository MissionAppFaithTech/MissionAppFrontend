import { render, screen, within } from '@testing-library/react';
import Link from 'next/link';
import { describe, expect, it } from 'vitest';
import AuthLayout from './AuthLayout';

describe('AuthLayout', () => {
  it('has one main with the page h1 and keeps the site navigation outside it', () => {
    render(
      <AuthLayout title="Acesse sua conta">
        <p>Formulário</p>
      </AuthLayout>
    );

    const main = screen.getByRole('main');
    expect(main).toHaveAttribute('id', 'main-content');
    expect(within(main).getByRole('heading', { level: 1, name: 'Acesse sua conta' })).toBeVisible();
    const navs = screen.getAllByRole('navigation', { hidden: true });
    expect(navs.length).toBeGreaterThan(0);
    for (const nav of navs) {
      expect(main).not.toContainElement(nav);
    }
  });

  it('puts the title action next to the heading and links the footer prompt', () => {
    render(
      <AuthLayout
        title="Cadastro de missionário"
        titleAction={<button type="button">Trocar perfil</button>}
        footerPrompt="Já tem uma conta?"
        footerActionLabel="Entrar"
        footerActionHref="/login"
        subFooter={<Link href="/">Voltar ao início</Link>}
      >
        <p>Formulário</p>
      </AuthLayout>
    );

    const main = screen.getByRole('main');
    const heading = within(main).getByRole('heading', {
      level: 1,
      name: 'Cadastro de missionário',
    });
    expect(heading.parentElement).toContainElement(
      within(main).getByRole('button', { name: 'Trocar perfil' })
    );
    expect(heading).toHaveStyle({ textAlign: 'left' });
    expect(within(main).getByText('Já tem uma conta?')).toBeInTheDocument();
    expect(within(main).getByRole('link', { name: 'Entrar' })).toHaveAttribute('href', '/login');
    expect(within(main).getByRole('link', { name: 'Voltar ao início' })).toBeInTheDocument();
  });

  it('leaves out the heading and the footer card when they are not fully given', () => {
    render(
      <AuthLayout header={<p>Passo 1 de 3</p>} footerPrompt="Já tem uma conta?">
        <p>Formulário</p>
      </AuthLayout>
    );

    const main = screen.getByRole('main');
    expect(within(main).queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
    expect(within(main).getByText('Passo 1 de 3')).toBeInTheDocument();
    expect(within(main).queryByText('Já tem uma conta?')).not.toBeInTheDocument();
  });

  it('hides the footer card when the prompt has a label but no destination', () => {
    render(
      <AuthLayout title="Entrar" footerPrompt="Novo por aqui?" footerActionLabel="Criar conta">
        <p>Formulário</p>
      </AuthLayout>
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Entrar' })).toHaveStyle({
      textAlign: 'center',
    });
    expect(screen.queryByText('Novo por aqui?')).not.toBeInTheDocument();
  });
});
