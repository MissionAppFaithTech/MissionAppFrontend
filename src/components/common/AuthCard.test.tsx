import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import TextField from '@mui/material/TextField';
import { colors, lightTokens } from '@/theme/theme';
import AuthCard from './AuthCard';

describe('AuthCard', () => {
  it('keeps light success and error tokens so status colors do not flip in dark mode', () => {
    render(
      <AuthCard>
        <span>conteúdo</span>
      </AuthCard>
    );

    const card = document.querySelector('[data-auth-card]') as HTMLElement | null;
    expect(card).toBeTruthy();
    const styles = getComputedStyle(card as HTMLElement);
    const normalizeColor = (value: string) => value.replace(/\s+/g, '');
    expect(styles.getPropertyValue('--mui-palette-success-main').trim()).toBe(colors.success);
    expect(styles.getPropertyValue('--mui-palette-error-main').trim()).toBe(colors.error);
    expect(styles.getPropertyValue('--mui-palette-warning-main').trim()).toBe(colors.warning);
    expect(normalizeColor(styles.getPropertyValue('--auth-placeholder-color'))).toBe(
      normalizeColor(lightTokens.textDisabled)
    );
    expect(normalizeColor(styles.getPropertyValue('--mui-palette-action2-disabledFill'))).toBe(
      normalizeColor(lightTokens.disabledFill)
    );
    expect(normalizeColor(styles.getPropertyValue('--mui-palette-action-disabledBackground'))).toBe(
      normalizeColor(lightTokens.disabledFill)
    );
  });

  it('keeps example placeholders muted so they do not look like filled values', () => {
    render(
      <AuthCard>
        <input className="MuiOutlinedInput-input" placeholder="Maria da Silva" />
      </AuthCard>
    );

    const input = document.querySelector('.MuiOutlinedInput-input') as HTMLInputElement | null;
    expect(input).toBeTruthy();
    expect(getComputedStyle(input as HTMLInputElement).webkitTextFillColor).not.toBe(
      lightTokens.textPrimary
    );
  });

  it('keeps the outlined label transparent so the notch matches the register fields', () => {
    render(
      <AuthCard>
        <TextField label="E-mail" placeholder="seu@email.com" />
      </AuthCard>
    );

    const input = screen.getByRole('textbox', { name: 'E-mail' });
    const label = document.getElementById(`${input.id}-label`);
    expect(label).toBeTruthy();
    expect(getComputedStyle(label as HTMLElement).backgroundColor).not.toBe('rgb(255, 255, 255)');
  });
});

describe('AuthCard – variants and caller styles', () => {
  const card = () => document.querySelector('[data-auth-card]') as HTMLElement;

  it('uses a lighter shadow for the muted footer card', () => {
    const { unmount } = render(<AuthCard>principal</AuthCard>);
    const mainShadow = getComputedStyle(card()).boxShadow;
    unmount();

    render(<AuthCard muted>rodapé</AuthCard>);

    expect(getComputedStyle(card()).boxShadow).not.toBe(mainShadow);
    expect(getComputedStyle(card()).boxShadow).toContain('8px');
  });

  it('applies a single sx object from the caller', () => {
    render(<AuthCard sx={{ mt: 2 }}>conteúdo</AuthCard>);

    expect(card()).toHaveStyle({ marginTop: '16px' });
  });

  it('applies every entry of an sx array from the caller', () => {
    render(<AuthCard sx={[{ mt: 2 }, { mb: 1 }]}>conteúdo</AuthCard>);

    expect(card()).toHaveStyle({ marginTop: '16px', marginBottom: '8px' });
  });
});
