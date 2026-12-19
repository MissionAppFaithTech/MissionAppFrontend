import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import ResetPasswordPage from './page';

describe('ResetPasswordPage route (/reset-password)', () => {
  it('renders new password heading and form fields', () => {
    render(<ResetPasswordPage />);

    expect(screen.getByRole('heading', { name: /nova senha/i })).toBeInTheDocument();
  });

  it('announces a loading state while the page content suspends', async () => {
    vi.resetModules();
    vi.doMock('./ResetPasswordPageContent', async () => {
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

    expect(screen.getByRole('status')).toHaveTextContent('Carregando redefinição de senha…');
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content');
    vi.doUnmock('./ResetPasswordPageContent');
  });
});
