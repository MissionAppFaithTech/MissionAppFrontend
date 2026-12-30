import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ProfileAccountMenu from './ProfileAccountMenu';
import { useFeedbackStore } from '@/stores/feedbackStore';
import { useSiteReachable } from '@/hooks/useSiteReachable';
import { logout } from '@/services/session.service';

const replace = vi.fn();
const refresh = vi.fn();
const router = { replace, push: vi.fn(), refresh, prefetch: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('@/services/session.service', () => ({ logout: vi.fn() }));
vi.mock('@/hooks/useSiteReachable', () => ({ useSiteReachable: vi.fn(() => true) }));

const profile = { username: 'samuel', displayName: 'Samuel' };

async function openMenu(role?: 'missionary' | 'supporter' | 'admin') {
  const user = userEvent.setup();
  render(<ProfileAccountMenu profile={profile} role={role} />);
  await user.click(screen.getByRole('button', { name: /abrir menu do perfil/i }));
  return user;
}

describe('ProfileAccountMenu', () => {
  beforeEach(() => {
    vi.mocked(logout).mockReset();
    refresh.mockClear();
    replace.mockClear();
    useFeedbackStore.setState({ current: null });
  });

  it('shows the account and a "Sair da conta" action', async () => {
    await openMenu();

    expect(screen.getByText('@samuel')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /editar perfil/i })).toHaveAttribute(
      'href',
      '/profile/edit-profile'
    );
    expect(screen.getByRole('button', { name: /sair da conta/i })).toBeInTheDocument();
  });

  it('exposes the panel as a named dialog and its button state (WCAG 4.1.2)', async () => {
    const user = userEvent.setup();
    render(<ProfileAccountMenu profile={profile} />);
    const button = screen.getByRole('button', { name: /abrir menu do perfil/i });
    expect(button).toHaveAttribute('aria-haspopup', 'dialog');
    expect(button).toHaveAttribute('aria-expanded', 'false');

    await user.click(button);

    expect(screen.getByRole('dialog', { name: 'Menu do perfil' })).toBeInTheDocument();
    expect(button).toHaveAttribute('aria-expanded', 'true');
  });

  it('offers a quick light/dark appearance switch', async () => {
    await openMenu();

    const appearance = screen.getByRole('group', { name: 'Aparência' });
    expect(appearance).toContainElement(screen.getByRole('button', { name: 'Claro' }));
    expect(appearance).toContainElement(screen.getByRole('button', { name: 'Escuro' }));
  });

  it('gives a missionary the edit link and financial settings', async () => {
    await openMenu('missionary');

    expect(screen.getByRole('link', { name: /editar perfil/i })).toHaveAttribute(
      'href',
      '/profile/edit-profile'
    );
    expect(screen.getByRole('link', { name: 'Configurações Financeiras' })).toHaveAttribute(
      'href',
      '/profile/financial-settings'
    );
    expect(screen.queryByRole('link', { name: 'Perfil Apoiador' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Perfil Missionário' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /configurações de conta/i })).toHaveAttribute(
      'href',
      '/profile/settings'
    );
  });

  it('gives a supporter the edit link without financial settings', async () => {
    await openMenu('supporter');

    expect(screen.queryByRole('link', { name: 'Perfil Apoiador' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Perfil Missionário' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /financeiras/i })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /editar perfil/i })).toHaveAttribute(
      'href',
      '/profile/supporter/edit-profile'
    );
    expect(screen.getByRole('link', { name: /configurações de conta/i })).toHaveAttribute(
      'href',
      '/profile/supporter/settings'
    );
  });

  it('keeps admin appearance and logout without links to another role', async () => {
    await openMenu('admin');
    expect(screen.getByRole('group', { name: 'Aparência' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sair da conta' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /editar perfil/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /configurações/i })).not.toBeInTheDocument();
  });

  it('logs out and goes to the login page', async () => {
    vi.mocked(logout).mockResolvedValue({ confirmed: true });
    const user = await openMenu();

    await user.click(screen.getByRole('button', { name: /sair da conta/i }));

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/login'));
    expect(logout).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalled();
  });

  it('says at the login page when the server did not confirm', async () => {
    vi.mocked(logout).mockResolvedValue({ confirmed: false });
    const user = await openMenu();
    await user.click(screen.getByRole('button', { name: /sair da conta/i }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/login?reason=unconfirmed'));
  });

  it('stays on the page and explains when logout fails', async () => {
    vi.mocked(logout).mockRejectedValue(new Error('offline'));
    const user = await openMenu();

    await user.click(screen.getByRole('button', { name: /sair da conta/i }));

    await waitFor(() => expect(useFeedbackStore.getState().current?.severity).toBe('error'));
    expect(replace).not.toHaveBeenCalled();
  });

  it('without connection, cannot sign out and says why', async () => {
    vi.mocked(useSiteReachable).mockReturnValue(false);
    await openMenu();
    const signOut = screen.getByRole('button', { name: /sair da conta/i });
    expect(signOut).toBeDisabled();
    expect(signOut).toHaveAccessibleDescription('Conecte-se para sair.');
    expect(screen.getByRole('status')).toHaveTextContent('Conecte-se para sair.');
    vi.mocked(useSiteReachable).mockReturnValue(true);
  });

  it('shows the profile photo in the navbar avatar and in the menu', async () => {
    const user = userEvent.setup();
    render(
      <ProfileAccountMenu profile={{ ...profile, avatarUrl: 'https://cdn.test/samuel.webp' }} />
    );

    const trigger = screen.getByRole('button', { name: /abrir menu do perfil/i });
    // The trigger is named by its label; its photo is decorative.
    expect(trigger.querySelector('img')).toHaveAttribute('src', 'https://cdn.test/samuel.webp');
    expect(trigger.querySelector('img')).toHaveAttribute('alt', '');

    await user.click(trigger);

    expect(screen.getByRole('img', { name: 'Foto de perfil de Samuel' })).toHaveAttribute(
      'src',
      'https://cdn.test/samuel.webp'
    );
  });

  it('falls back to the person icon without a photo', async () => {
    const user = userEvent.setup();
    render(<ProfileAccountMenu profile={profile} />);
    const trigger = screen.getByRole('button', { name: /abrir menu do perfil/i });
    expect(trigger.querySelector('img')).toBeNull();

    await user.click(trigger);

    expect(screen.queryByRole('img', { name: /foto de perfil/i })).not.toBeInTheDocument();
  });
  it('closes on Escape and when a link is followed', async () => {
    const user = userEvent.setup();
    render(<ProfileAccountMenu profile={profile} />);
    // The page behind the open panel is hidden from assistive tech: find it first.
    const button = screen.getByRole('button', { name: /abrir menu do perfil/i });
    await user.click(button);

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(button).toHaveAttribute('aria-expanded', 'false');

    await user.click(button);
    const edit = screen.getByRole('link', { name: /editar perfil/i });
    edit.addEventListener('click', (event) => event.preventDefault());
    await user.click(edit);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
