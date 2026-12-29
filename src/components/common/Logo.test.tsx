import { act, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import Logo from './Logo';
import { SessionProvider as SessionProviderForTest } from '@/components/auth/SessionProvider';
import { UNKNOWN_SESSION } from '@/lib/auth/session';
import { authenticatedSession, renderWithSession } from '@/test/session';

const link = () => screen.getByRole('link', { name: 'Mission App' });
const expectHref = (href: string) => waitFor(() => expect(link()).toHaveAttribute('href', href));

describe('Logo', () => {
  it('sends visitors to the landing page', async () => {
    await renderWithSession(<Logo />);
    await expectHref('/');
  });

  it.each([
    ['MISSIONARY', '/profile'],
    ['SUPPORTER', '/profile/supporter'],
    ['ADMIN', '/admin'],
  ] as const)('sends a logged-in %s to its home', async (role, home) => {
    await renderWithSession(<Logo />, authenticatedSession(role));
    await expectHref(home);
  });

  it('keeps an explicit destination without waiting for the session', async () => {
    await renderWithSession(<Logo href="/explore" />, authenticatedSession('SUPPORTER'));
    expect(screen.getByRole('link', { name: 'Mission App' })).toHaveAttribute('href', '/explore');
  });

  it('links to the landing page while the session is still streaming', () => {
    const pending = new Promise<never>(() => {});
    render(
      <SessionProviderForTest session={pending}>
        <Logo />
      </SessionProviderForTest>
    );
    expect(screen.getByRole('link', { name: 'Mission App' })).toHaveAttribute('href', '/');
  });

  it('asks the server on a page built in advance, which cannot know who opened it', async () => {
    await renderWithSession(<Logo />, UNKNOWN_SESSION);
    await expectHref('/api/auth/home');
  });

  it('works without a session provider (visitor)', async () => {
    await act(async () => {
      render(<Logo />);
    });
    await expectHref('/');
  });
});

describe('Logo – variants', () => {
  it('shows both marks in auto mode so CSS picks the one for the current theme', () => {
    render(<Logo href="/" />);

    // the dark mark is display:none in the light theme, so it is out of the a11y tree
    expect(screen.getAllByRole('img', { name: 'Mission App' })).toHaveLength(1);
    const sources = screen
      .getAllByRole('img', { name: 'Mission App', hidden: true })
      .map((img) => decodeURIComponent(img.getAttribute('src') ?? ''));
    expect(sources).toHaveLength(2);
    expect(sources.some((src) => src.includes('logo_light'))).toBe(true);
    expect(sources.some((src) => src.includes('logo_dark'))).toBe(true);
  });

  it.each([
    ['dark', 'logo_dark'],
    ['light', 'logo_light'],
  ] as const)('shows only the %s mark when the variant is forced', (variant, file) => {
    render(<Logo href="/" variant={variant} size="sm" />);

    const image = screen.getByRole('img', { name: 'Mission App' });
    expect(decodeURIComponent(image.getAttribute('src') ?? '')).toContain(file);
  });
});
