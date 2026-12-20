import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { BUTTON_BORDER_RADIUS, FORM_ACTION_BUTTON_SX } from '@/theme/theme';
import { renderInColorScheme } from '@/test/colorScheme';
import PillButton, { type PillButtonTone } from './PillButton';

const ALL_TONES: PillButtonTone[] = [
  'cta',
  'mission',
  'missionFlat',
  'missionOutline',
  'primaryOutline',
  'outline',
  'ghost',
  'primarySoftOutline',
  'softBlue',
  'primaryFilled',
  'missionFilled',
  'danger',
  'dangerOutline',
];

describe('PillButton component', () => {
  it('renders button with label', () => {
    render(<PillButton tone="cta">Clique Aqui</PillButton>);
    expect(screen.getByRole('button', { name: /clique aqui/i })).toBeInTheDocument();
  });

  it('renders link when href is passed', () => {
    render(
      <PillButton href="/login" tone="missionFilled">
        Entrar
      </PillButton>
    );
    const link = screen.getByRole('link', { name: /entrar/i });
    expect(link).toHaveAttribute('href', '/login');
  });

  it('handles click events', async () => {
    const handleClick = vi.fn();
    const user = userEvent.setup();

    render(<PillButton onClick={handleClick}>Ação</PillButton>);
    await user.click(screen.getByRole('button', { name: /ação/i }));

    expect(handleClick).toHaveBeenCalledTimes(1);
  });

  it('keeps the same rounded-rectangle radius for outline and filled actions', () => {
    render(
      <>
        <PillButton tone="primarySoftOutline">Voltar</PillButton>
        <PillButton tone="cta">Continuar</PillButton>
      </>
    );

    const back = screen.getByRole('button', { name: /voltar/i });
    const next = screen.getByRole('button', { name: /continuar/i });
    const backRadius = getComputedStyle(back).borderRadius;
    const nextRadius = getComputedStyle(next).borderRadius;

    expect(backRadius).toBe(nextRadius);
    expect(nextRadius).toBe(BUTTON_BORDER_RADIUS);
  });

  it('keeps the CTA fill tokens while loading instead of a blank disabled wash', () => {
    // Under the app theme, which defines the palette CSS variables the fill resolves from.
    renderInColorScheme(
      <>
        <PillButton tone="cta">Continuar</PillButton>
        <PillButton tone="cta" loading>
          Continuando
        </PillButton>
      </>,
      'light'
    );

    const enabled = screen.getByRole('button', { name: /continuar/i });
    const loading = screen.getByRole('button', { name: /continuando/i });
    const fill = getComputedStyle(enabled).getPropertyValue('--pill-bg').trim();

    expect(loading).toHaveClass('MuiButton-loading');
    expect(fill).not.toBe('');
    expect(getComputedStyle(loading).getPropertyValue('--pill-bg').trim()).toBe(fill);
    expect(getComputedStyle(loading).backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
  });

  it('keeps a 44px target on phones and the compact height from sm up', () => {
    expect(FORM_ACTION_BUTTON_SX.minHeight).toEqual({ xs: 44, sm: 34 });
    expect(FORM_ACTION_BUTTON_SX.minWidth).toEqual({ xs: 0, sm: 108 });

    render(
      <>
        <PillButton tone="primarySoftOutline">Voltar</PillButton>
        <PillButton tone="primaryFilled">Salvar</PillButton>
      </>
    );

    expect(screen.getByRole('button', { name: /voltar/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /salvar/i })).toBeInTheDocument();
  });
});

describe('PillButton tones', () => {
  it.each(ALL_TONES)('the %s tone is a rounded rectangle with the shared radius', (tone) => {
    render(<PillButton tone={tone}>Ação</PillButton>);

    expect(getComputedStyle(screen.getByRole('button', { name: 'Ação' })).borderRadius).toBe(
      BUTTON_BORDER_RADIUS
    );
  });
});

/**
 * The value a property ends up with from `sm` (600px) up: jsdom does not apply
 * media queries, so read the last declaration emotion emitted for that breakpoint.
 */
function valueFromSmUp(element: Element, property: string) {
  const emotionClass = [...element.classList].find((name) => name.startsWith('css-'))!;
  const css = [...document.querySelectorAll('style')].map((s) => s.textContent ?? '').join('');
  const blocks = css.split('@media (min-width:600px){').slice(1);
  const values = blocks
    .filter((block) => block.startsWith(`.${emotionClass}{`))
    .map((block) => block.slice(0, block.indexOf('}')))
    .flatMap((rule) => [...rule.matchAll(new RegExp(`(?:^|[{;])${property}:([^;]+)`, 'g'))])
    .map((match) => match[1]);
  return values.at(-1);
}

describe('PillButton caller sizes', () => {
  it('lets a scalar minHeight and minWidth from the call site beat the responsive tone sizes', () => {
    render(
      <PillButton tone="primaryFilled" sx={{ minHeight: 48, minWidth: '160px' }}>
        Salvar
      </PillButton>
    );

    const button = screen.getByRole('button', { name: 'Salvar' });
    expect(valueFromSmUp(button, 'min-height')).toBe('48px');
    expect(valueFromSmUp(button, 'min-width')).toBe('160px');
  });

  it('keeps the tone size from sm up when the caller sets none', () => {
    render(<PillButton tone="primaryFilled">Salvar</PillButton>);

    expect(valueFromSmUp(screen.getByRole('button', { name: 'Salvar' }), 'min-height')).toBe(
      '34px'
    );
  });

  it('passes responsive and theme-function sx from the call site through unchanged', () => {
    render(
      <>
        <PillButton tone="cta" sx={{ minHeight: { sm: 52 }, mt: 1 }}>
          Responsivo
        </PillButton>
        <PillButton tone="cta" sx={(theme) => ({ mt: theme.spacing(2) })}>
          Função
        </PillButton>
      </>
    );

    const responsive = screen.getByRole('button', { name: 'Responsivo' });
    expect(valueFromSmUp(responsive, 'min-height')).toBe('52px');
    expect(responsive).toHaveStyle({ marginTop: '8px' });
    expect(screen.getByRole('button', { name: 'Função' })).toHaveStyle({ marginTop: '16px' });
  });
});
