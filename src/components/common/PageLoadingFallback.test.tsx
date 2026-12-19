import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import PageLoadingFallback from './PageLoadingFallback';

describe('PageLoadingFallback', () => {
  it('is the main landmark the skip link points to', () => {
    render(<PageLoadingFallback label="Carregando página de login" />);

    const main = screen.getByRole('main');
    expect(main).toHaveAttribute('id', 'main-content');
    expect(main).toHaveAttribute('tabindex', '-1');
  });

  it('announces the wait as a polite status with text', () => {
    render(<PageLoadingFallback label="Carregando página de login" />);

    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(status).toHaveTextContent('Carregando página de login…');
  });
});
