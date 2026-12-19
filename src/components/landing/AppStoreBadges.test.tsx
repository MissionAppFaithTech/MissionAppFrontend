import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import AppStoreBadges from './AppStoreBadges';

describe('AppStoreBadges', () => {
  it('offers both store badges as named links', () => {
    render(<AppStoreBadges />);

    expect(screen.getByRole('link', { name: 'Baixar na App Store' })).toContainElement(
      screen.getByRole('img', { name: 'Disponível na App Store' })
    );
    expect(screen.getByRole('link', { name: 'Baixar no Google Play' })).toContainElement(
      screen.getByRole('img', { name: 'Disponível no Google Play' })
    );
  });
});
