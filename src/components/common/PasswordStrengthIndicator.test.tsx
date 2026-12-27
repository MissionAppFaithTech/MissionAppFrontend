import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { renderInColorScheme } from '@/test/colorScheme';
import { resolvedStyle } from '@/test/resolvedStyle';
import { colors } from '@/theme/theme';
import AuthCard from './AuthCard';
import PasswordStrengthIndicator from './PasswordStrengthIndicator';

describe('PasswordStrengthIndicator', () => {
  it('lists every password rule for assistive tech', () => {
    render(<PasswordStrengthIndicator password="" />);

    expect(screen.getByRole('region', { name: /requisitos da senha/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/pelo menos 8 caracteres: faltando/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/uma letra minúscula: faltando/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/uma letra maiúscula: faltando/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/um número: faltando/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/caractere especial/i)).toBeInTheDocument();
  });

  it('announces the strength politely from a region that is always there', () => {
    const { rerender } = render(<PasswordStrengthIndicator password="" />);
    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(status).toBeEmptyDOMElement();

    rerender(<PasswordStrengthIndicator password="Senha@Forte1" />);

    expect(screen.getByRole('status')).toBe(status);
    expect(status).not.toBeEmptyDOMElement();
  });

  it('marks met rules without relying on color alone', () => {
    renderInColorScheme(<PasswordStrengthIndicator password="Aa1!" />, 'light');

    expect(screen.getByLabelText(/uma letra maiúscula: atendido/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/uma letra minúscula: atendido/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/um número: atendido/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/caractere especial.*atendido/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/pelo menos 8 caracteres: faltando/i)).toBeInTheDocument();
    expect(getComputedStyle(screen.getByLabelText(/uma letra maiúscula: atendido/i)).color).toBe(
      hexToRgb(colors.success)
    );
    expect(
      getComputedStyle(screen.getByLabelText(/pelo menos 8 caracteres: faltando/i)).color
    ).toBe(hexToRgb(colors.textSecondary));
  });

  it('announces overall strength when the password is not empty', () => {
    render(<PasswordStrengthIndicator password="SenhaForte@123" />);

    expect(screen.getByText(/senha forte/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/pelo menos 8 caracteres: atendido/i)).toBeInTheDocument();
  });
});

function hexToRgb(hex: string) {
  const value = hex.replace('#', '');
  const n = Number.parseInt(value, 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
}

describe('PasswordStrengthIndicator – dark mode', () => {
  const met = () => screen.getByLabelText(/uma letra maiúscula: atendido/i);
  const missing = () => screen.getByLabelText(/pelo menos 8 caracteres: faltando/i);

  it('uses the theme colors for met and missing rules', () => {
    renderInColorScheme(<PasswordStrengthIndicator password="Aa1!" />, 'dark');

    expect(getComputedStyle(met()).color).toBe(
      resolvedStyle('color', 'var(--mui-palette-success-main)', met())
    );
    expect(getComputedStyle(missing()).color).toBe(
      resolvedStyle('color', 'var(--mui-palette-text-secondary)', missing())
    );
  });

  it('stays dark on the auth card, which is white in dark mode too (WCAG 1.4.3)', () => {
    renderInColorScheme(
      <AuthCard>
        <PasswordStrengthIndicator password="Aa1!" />
      </AuthCard>,
      'dark'
    );

    expect(getComputedStyle(met()).color).toBe(hexToRgb(colors.success));
    expect(getComputedStyle(missing()).color).toBe(hexToRgb(colors.textSecondary));
  });
});
