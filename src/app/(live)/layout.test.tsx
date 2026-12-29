import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ANONYMOUS_SESSION } from '@/lib/auth/session';
import { getCurrentUser } from '@/lib/server/session';
import RootLayout, { metadata, viewport } from './layout';

vi.mock('next/font/google', () => ({
  DM_Sans: () => ({ variable: 'font-dm-sans', className: 'dm-sans' }),
  Atkinson_Hyperlegible: () => ({ variable: 'font-readable', className: 'atkinson' }),
}));
vi.mock('next/headers', () => ({ headers: async () => new Headers({ 'x-nonce': 'abc123' }) }));
vi.mock('@/lib/server/session', () => ({ getCurrentUser: vi.fn() }));
vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}));

describe('root layout', () => {
  it('renders the page in Portuguese with the skip link, the fonts and the app providers', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(ANONYMOUS_SESSION);

    const layout = await RootLayout({
      children: (
        <main id="main-content" tabIndex={-1}>
          <h1>Início</h1>
        </main>
      ),
    });
    await act(async () => {
      render(layout, { container: document });
    });

    expect(document.documentElement).toHaveAttribute('lang', 'pt-BR');
    expect(document.documentElement).toHaveClass('font-dm-sans', 'font-readable');
    expect(document.body).toHaveClass('dm-sans');
    expect(screen.getByRole('link', { name: 'Pular para o conteúdo principal' })).toHaveAttribute(
      'href',
      '#main-content'
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Início' })).toBeInTheDocument();
    expect(document.head.querySelector('script[type="application/ld+json"]')).toBeInTheDocument();
    expect(getCurrentUser).toHaveBeenCalledTimes(1);
    // The visit's one-time code goes in every script that runs (ADR-0011).
    const scripts = [...document.head.querySelectorAll<HTMLScriptElement>('script:not([type])')];
    expect(scripts.length).toBeGreaterThan(0);
    expect(scripts.map((script) => script.nonce)).toEqual(scripts.map(() => 'abc123'));
  });

  it('declares the site metadata and a theme color for each color scheme', () => {
    expect(metadata.alternates?.canonical).toBe('/');
    expect(metadata.robots).toMatchObject({ index: true, follow: true });
    expect(viewport.themeColor).toHaveLength(2);
  });
});
