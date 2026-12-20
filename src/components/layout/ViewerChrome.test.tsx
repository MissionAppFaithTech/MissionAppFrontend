import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadMyProfile } from '@/lib/server/profile';
import { getCurrentUser } from '@/lib/server/session';
import { ANONYMOUS_SESSION } from '@/lib/auth/session';
import { mockProfile } from '@/mocks/profile';
import { authenticatedSession } from '@/test/session';
import { SessionBottomNav, SessionNavbar, ViewerBottomNav, ViewerNavbar } from './ViewerChrome';

// The mobile bottom bar is `display: none` at jsdom's fixed 1024px-wide screen (`md` up): it is
// found by its label (a hidden element has no accessible name) and its links with `hidden: true`.

vi.mock('@/lib/server/session', () => ({ getCurrentUser: vi.fn() }));
vi.mock('@/lib/server/profile', () => ({ loadMyProfile: vi.fn() }));
vi.mock('next/navigation', () => ({
  usePathname: () => '/user/samuel',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

beforeEach(() => {
  vi.mocked(getCurrentUser).mockReset();
  vi.mocked(loadMyProfile).mockReset();
});

describe('SessionNavbar', () => {
  it('gives a visitor "Entrar" and "Cadastre-se" (RF 6.3)', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(ANONYMOUS_SESSION);
    render(await SessionNavbar());
    expect(screen.getByRole('link', { name: /^entrar$/i })).toHaveAttribute('href', '/login');
    expect(screen.getByRole('link', { name: /cadastre-se/i })).toHaveAttribute(
      'href',
      '/select-role'
    );
    expect(loadMyProfile).not.toHaveBeenCalled();
  });

  it('gives a member their own account menu, from their real profile', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(authenticatedSession('SUPPORTER'));
    vi.mocked(loadMyProfile).mockResolvedValue({
      kind: 'ok',
      profile: { ...mockProfile, username: 'ana_apoia', displayName: 'Ana Apoiadora' },
    });
    render(await SessionNavbar());
    expect(screen.queryByRole('link', { name: /^entrar$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /cadastre-se/i })).not.toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Abrir menu do perfil' }));
    expect(await screen.findByText('Ana Apoiadora')).toBeInTheDocument();
  });

  it('keeps a member logged in even when their profile cannot be read', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(authenticatedSession('MISSIONARY'));
    vi.mocked(loadMyProfile).mockResolvedValue({ kind: 'error', message: 'falhou' });
    render(await SessionNavbar());
    expect(screen.queryByRole('link', { name: /^entrar$/i })).not.toBeInTheDocument();
  });

  it('treats a session without a readable role as a visitor', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(authenticatedSession(null));
    render(await SessionNavbar());
    expect(screen.getByRole('link', { name: /^entrar$/i })).toBeInTheDocument();
  });
});

describe('SessionBottomNav', () => {
  it('gives a visitor the visitor shortcuts', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(ANONYMOUS_SESSION);
    render(await SessionBottomNav());
    expect(
      screen.getByLabelText(/navegação móvel do visitante/i, { selector: 'nav' })
    ).toBeInTheDocument();
  });

  it.each([
    ['SUPPORTER', 'apoiador'],
    ['MISSIONARY', 'missionário'],
  ] as const)('gives a %s their own shortcuts', async (role, label) => {
    vi.mocked(getCurrentUser).mockResolvedValue(authenticatedSession(role));
    render(await SessionBottomNav());
    expect(
      screen.getByLabelText(`Navegação móvel do ${label}`, { selector: 'nav' })
    ).toBeInTheDocument();
  });

  it('shows no member shortcuts to an admin', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(authenticatedSession('ADMIN'));
    expect(await SessionBottomNav()).toBeNull();
  });
});

describe('ViewerNavbar / ViewerBottomNav', () => {
  it('prerender the visitor bars while the session streams in', () => {
    vi.mocked(getCurrentUser).mockReturnValue(new Promise(() => {}));
    render(
      <>
        <ViewerNavbar />
        <ViewerBottomNav />
      </>
    );
    expect(screen.getAllByRole('link', { name: /^entrar$/i }).length).toBeGreaterThanOrEqual(1);
  });
});
