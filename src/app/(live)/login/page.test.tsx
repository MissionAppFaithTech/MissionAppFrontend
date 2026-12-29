import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import LoginPage from './page';

describe('LoginPage route (/login)', () => {
  it('renders login form inputs, submit button, and navigation links', () => {
    render(<LoginPage />);

    // Inputs (Email and Password)
    expect(screen.getByLabelText(/^e-mail$/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^senha$/i)).toBeInTheDocument();

    // Submit button
    expect(screen.getByRole('button', { name: /^entrar$/i })).toBeInTheDocument();

    // Links: Forgot password & register
    expect(screen.getByRole('link', { name: /esqueceu sua senha/i })).toHaveAttribute(
      'href',
      '/forgot-password'
    );
    expect(screen.getByRole('link', { name: /registre-se/i })).toHaveAttribute(
      'href',
      '/select-role'
    );

    // The login page has no shortcut back to the landing page
    expect(
      screen.queryByRole('link', { name: /voltar para a página inicial/i })
    ).not.toBeInTheDocument();
  });

  it('announces a loading state while the page content suspends', async () => {
    vi.resetModules();
    vi.doMock('./LoginPageContent', async () => {
      const { use } = await import('react');
      const pending = new Promise<never>(() => {});
      return {
        default: function SuspendedContent() {
          return use(pending);
        },
      };
    });
    const { default: SuspendedPage } = await import('./page');

    render(<SuspendedPage />);

    expect(screen.getByRole('status')).toHaveTextContent('Carregando página de login…');
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content');
    vi.doUnmock('./LoginPageContent');
  });
});
