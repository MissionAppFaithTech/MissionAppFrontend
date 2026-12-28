import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { emptyProfile } from '@/services/profile.service';
import { SESSION_EXPIRED_EVENT } from '@/lib/session/pageSession';
import { loadMyProfile } from '@/lib/server/profile';
import type { ProfileData } from '@/types/profile';
import ProfileLayout from './layout';

const mockRedirect = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT ${url}`);
});
vi.mock('next/navigation', () => ({
  useRouter: vi.fn(),
  redirect: (url: string) => mockRedirect(url),
}));

vi.mock('@/lib/server/profile', () => ({ loadMyProfile: vi.fn() }));

// The guard has its own tests; here it only has to protect the page for this role.
vi.mock('@/components/auth/PrivateArea', () => ({
  default: ({ role, children }: { role: string; children: ReactNode }) => (
    <div data-testid="private-area" data-role={role}>
      {children}
    </div>
  ),
}));

// The client layout has its own tests; here only what the server hands it matters.
vi.mock('@/components/profile/MissionaryProfileLayout', () => ({
  MissionaryProfileLoading: () => <p role="status">Carregando seu perfil…</p>,
  default: ({
    profile,
    error,
    children,
  }: {
    profile?: ProfileData;
    error?: string;
    children: ReactNode;
  }) => (
    <div>
      {profile ? <h1>{profile.displayName}</h1> : null}
      {error ? <p role="alert">{error}</p> : null}
      {children}
    </div>
  ),
}));

type Owner = { type: (p: unknown) => Promise<ReactNode>; props: unknown };

/**
 * React DOM cannot render an async Server Component, so this awaits the
 * layout's server part as Next.js would and renders what it returns.
 */
async function renderLayout() {
  const tree = ProfileLayout({ children: <p>Conteúdo da aba</p> });
  const guard = (tree.props as { children: { props: { role: string; children: Owner } } }).children;
  expect(guard.props.role).toBe('MISSIONARY');
  const owner = guard.props.children;
  return render(await owner.type(owner.props));
}

describe('missionary profile layout', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows the profile loading state while the server reads the profile', () => {
    vi.mocked(loadMyProfile).mockReturnValue(new Promise(() => {}));

    render(ProfileLayout({ children: <p>Conteúdo da aba</p> }));

    expect(screen.getByRole('status')).toHaveTextContent('Carregando seu perfil…');
  });

  it.each([
    { ...emptyProfile, userId: 'user-1', username: 'ana', displayName: 'Ana Souza' },
    { ...emptyProfile, userId: undefined, username: 'ana', displayName: 'Ana Souza' },
  ])('renders the area with the loaded profile', async (profile) => {
    vi.mocked(loadMyProfile).mockResolvedValue({ kind: 'ok', profile });

    await renderLayout();

    expect(screen.getByRole('heading', { name: 'Ana Souza' })).toBeInTheDocument();
    expect(screen.getByText('Conteúdo da aba')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('passes the load error to the area instead of a profile', async () => {
    vi.mocked(loadMyProfile).mockResolvedValue({
      kind: 'error',
      message: 'Não foi possível carregar o seu perfil.',
    });

    await renderLayout();

    expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível carregar o seu perfil.');
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });

  it('sends a visitor without a session to the login page', async () => {
    vi.mocked(loadMyProfile).mockResolvedValue({ kind: 'anonymous' });

    await expect(renderLayout()).rejects.toThrow('NEXT_REDIRECT /login');
    expect(mockRedirect).toHaveBeenCalledWith('/login');
  });

  it('ends the session in the browser when the API says it is over', async () => {
    vi.mocked(loadMyProfile).mockResolvedValue({ kind: 'expired' });
    const onEnd = vi.fn();
    window.addEventListener(SESSION_EXPIRED_EVENT, onEnd);

    await renderLayout();

    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Conteúdo da aba')).not.toBeInTheDocument();
    window.removeEventListener(SESSION_EXPIRED_EVENT, onEnd);
  });
});
