import { render, screen, within } from '@testing-library/react';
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
});
