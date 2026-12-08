import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import ProfileSummaryCard from './ProfileSummaryCard';
import { mockProfile, mockSupporterProfile } from '@/mocks/profile';
import { ThemeProvider } from '@mui/material/styles';
import { useFeedbackStore } from '@/stores/feedbackStore';
import { createAppTheme } from '@/theme/theme';

const session = vi.hoisted(() => ({ status: 'authenticated' }));
vi.mock('@/components/auth/SessionProvider', () => ({ useSession: () => session }));

beforeEach(() => {
  session.status = 'authenticated';
  useFeedbackStore.setState({ current: null });
});

describe('ProfileSummaryCard component', () => {
  it('renders the missionary owner header with navy edit', () => {
    render(<ProfileSummaryCard profile={mockProfile} isOwnProfile />);

    expect(screen.getByText(mockProfile.displayName)).toBeInTheDocument();
    expect(screen.getByText(`@${mockProfile.username}`)).toBeInTheDocument();
    // The photo is changed only in "Editar perfil".
    expect(screen.queryByLabelText(/foto de perfil/i)).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /remover foto de perfil/i })
    ).not.toBeInTheDocument();
    expect(screen.getByText('apoiadores')).toBeInTheDocument();
    expect(screen.getByText('seguindo')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /editar perfil/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^contato$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /compartilhar perfil/i })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /configurar doações/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /ofertar/i })).not.toBeInTheDocument();
  });

  it('shows zero counters and hides the example badge on a new profile', () => {
    render(
      <ProfileSummaryCard
        profile={{
          ...mockProfile,
          projectsCount: 0,
          postsCount: 0,
          campaignsCount: 0,
          supportersCount: 0,
          followingCount: 0,
          statsAreExample: false,
        }}
        isOwnProfile
      />
    );

    expect(screen.queryByText(/dados de exemplo/i)).not.toBeInTheDocument();
    expect(screen.queryByText('1.2k')).not.toBeInTheDocument();
    expect(screen.queryByText('25')).not.toBeInTheDocument();
    for (const label of ['projetos', 'postagens', 'campanhas', 'apoiadores', 'seguindo']) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    expect(screen.getAllByText('0')).toHaveLength(5);
  });

  it('renders a compact own supporter header without stats or share', () => {
    render(<ProfileSummaryCard profile={mockSupporterProfile} isOwnProfile />);

    expect(screen.getByText(mockSupporterProfile.displayName)).toBeInTheDocument();
    expect(screen.getByText(/apoiador de missões/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/foto de perfil/i)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /editar perfil/i })).toHaveAttribute(
      'href',
      '/profile/supporter/edit-profile'
    );
    expect(screen.queryByText('projetos')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /compartilhar perfil/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /ofertar/i })).not.toBeInTheDocument();
  });

  it('renders follow, offer, contact and icon-only share when a supporter views a missionary', () => {
    render(
      <ProfileSummaryCard profile={mockProfile} isOwnProfile={false} viewerRole="supporter" />
    );

    expect(screen.getByRole('button', { name: /^seguir$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /ofertar/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /entrar em contato/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /compartilhar perfil/i })).toBeInTheDocument();
    expect(screen.queryByText('apoiadores')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /adicionar foto de perfil/i })
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /editar perfil/i })).not.toBeInTheDocument();
  });

  it('shows Seguindo when the viewer already follows the missionary', () => {
    render(
      <ProfileSummaryCard
        profile={mockProfile}
        isOwnProfile={false}
        viewerRole="supporter"
        isFollowingInitial
      />
    );

    expect(screen.getByRole('button', { name: /^seguindo$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /ofertar/i })).toBeInTheDocument();
  });

  it.each([
    ['Seguir', 'seguir missionários'],
    ['Ofertar', 'doar para este missionário'],
  ])('alerts guests attempting %s without callbacks', async (label, context) => {
    session.status = 'anonymous';
    const user = userEvent.setup();
    const onFollowToggle = vi.fn();
    const onDonate = vi.fn();
    render(
      <ProfileSummaryCard
        profile={mockProfile}
        isOwnProfile={false}
        viewerRole="supporter"
        onFollowToggle={onFollowToggle}
        onDonate={onDonate}
      />
    );
    const trigger = screen.getByRole('button', { name: new RegExp(`^${label}$`) });
    await user.click(trigger);
    expect(screen.getByRole('dialog', { name: 'Entre para participar' })).toHaveTextContent(
      context
    );
    expect(screen.getByRole('link', { name: 'Criar conta' })).toHaveAttribute(
      'href',
      '/select-role'
    );
    expect(screen.getByRole('link', { name: 'Entrar' })).toHaveAttribute('href', '/login');
    expect(onFollowToggle).not.toHaveBeenCalled();
    expect(onDonate).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
  });

  it('preserves authenticated follow toggles', async () => {
    const user = userEvent.setup();
    const onFollowToggle = vi.fn();
    render(
      <ProfileSummaryCard
        profile={mockProfile}
        isOwnProfile={false}
        viewerRole="supporter"
        onFollowToggle={onFollowToggle}
      />
    );
    await user.click(screen.getByRole('button', { name: /^Seguir$/ }));
    expect(onFollowToggle).toHaveBeenCalledWith(true);
    expect(screen.getByRole('button', { name: 'Seguindo' })).toBeInTheDocument();
  });

  it('links Ofertar for visitors and keeps the modal for signed-in supporters', () => {
    const { rerender } = render(
      <ProfileSummaryCard
        profile={mockProfile}
        isOwnProfile={false}
        supportHref="/select-role"
        viewerRole="visitor"
      />
    );
    expect(screen.getByRole('link', { name: /ofertar/i })).toHaveAttribute('href', '/select-role');

    rerender(
      <ProfileSummaryCard
        profile={mockProfile}
        isOwnProfile={false}
        supportHref="/select-role"
        viewerRole="supporter"
      />
    );
    expect(screen.getByRole('button', { name: /ofertar/i })).not.toHaveAttribute('href');
  });

  it('opens DonationModal when clicking Ofertar', async () => {
    const user = userEvent.setup();
    render(
      <ProfileSummaryCard profile={mockProfile} isOwnProfile={false} viewerRole="supporter" />
    );

    await user.click(screen.getByRole('button', { name: /ofertar/i }));
    expect(screen.getByRole('heading', { name: /ofertar na missão/i })).toBeInTheDocument();
  });

  it('opens the photo in the full-screen viewer from the avatar', async () => {
    const user = userEvent.setup();
    render(
      <ProfileSummaryCard
        profile={{ ...mockProfile, avatarUrl: 'https://cdn.test/p.webp' }}
        isOwnProfile={false}
      />
    );

    const trigger = screen.getByRole('button', {
      name: 'Ampliar foto de perfil de Samuel Mendonça',
    });
    expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
    expect(document.querySelector('.yarl__container')).not.toBeInTheDocument();

    await user.click(trigger);

    expect(document.querySelector('.yarl__container')).toBeInTheDocument();
    expect(
      document.querySelector('.yarl__container img[src="https://cdn.test/p.webp"]')
    ).not.toBeNull();

    await user.click(screen.getByRole('button', { name: 'Fechar' }));
    await waitFor(() => expect(document.querySelector('.yarl__container')).not.toBeInTheDocument());
  });

  it('has nothing to enlarge without a photo', () => {
    render(<ProfileSummaryCard profile={mockProfile} isOwnProfile />);

    expect(
      screen.queryByRole('button', { name: /ampliar foto de perfil/i })
    ).not.toBeInTheDocument();
  });

  it('shows the saved photo to its owner without photo controls', () => {
    render(
      <ProfileSummaryCard
        profile={{ ...mockProfile, avatarUrl: 'https://cdn.test/p.webp' }}
        isOwnProfile
      />
    );

    expect(screen.getByRole('img', { name: /foto de perfil de samuel mendonça/i })).toHaveAttribute(
      'src',
      'https://cdn.test/p.webp'
    );
    expect(screen.queryByLabelText(/editar foto de perfil/i)).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /remover foto de perfil/i })
    ).not.toBeInTheDocument();
  });

  it('shows the saved photo to visitors without an upload control', () => {
    render(
      <ProfileSummaryCard
        profile={{ ...mockProfile, avatarUrl: 'https://cdn.test/p.webp' }}
        isOwnProfile={false}
      />
    );

    expect(screen.getByRole('img', { name: /foto de perfil de samuel mendonça/i })).toHaveAttribute(
      'src',
      'https://cdn.test/p.webp'
    );
    expect(screen.queryByLabelText(/foto de perfil$/i)).not.toBeInTheDocument();
  });

  it('opens ContactModal from the owner Contato action', async () => {
    const user = userEvent.setup();
    render(<ProfileSummaryCard profile={mockProfile} isOwnProfile />);

    await user.click(screen.getByRole('button', { name: /^contato$/i }));
    expect(screen.getByRole('heading', { name: /^contato$/i })).toBeInTheDocument();
  });

  it('copies the profile URL from the icon-only share action', async () => {
    const user = userEvent.setup();
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
      writable: true,
    });

    render(<ProfileSummaryCard profile={mockProfile} isOwnProfile={false} />);
    await user.click(screen.getByRole('button', { name: /compartilhar perfil/i }));
    expect(writeTextMock).toHaveBeenCalled();
  });

  it('renders "Adicione sua biografia" prompt when bio is empty for owner', () => {
    const profileWithoutBio = {
      ...mockProfile,
      roleDescription: '',
      location: '',
    };

    render(<ProfileSummaryCard profile={profileWithoutBio} isOwnProfile />);

    const addBioLink = screen.getByRole('link', { name: /adicione sua biografia/i });
    expect(addBioLink).toBeInTheDocument();
    expect(addBioLink).toHaveAttribute('href', '/profile/edit-profile');
    expect(screen.queryByText(/cidade do cabo/i)).not.toBeInTheDocument();
  });

  it('renders real location when present and omits location pin when empty', () => {
    const profileWithLocation = {
      ...mockProfile,
      location: 'Curitiba/PR',
    };

    const { rerender } = render(<ProfileSummaryCard profile={profileWithLocation} isOwnProfile />);
    expect(screen.getByText('Curitiba/PR')).toBeInTheDocument();

    const profileNoLocation = {
      ...mockProfile,
      location: '',
    };
    rerender(<ProfileSummaryCard profile={profileNoLocation} isOwnProfile />);
    expect(screen.queryByText('Curitiba/PR')).not.toBeInTheDocument();
  });

  it('offers no remove action without a photo or to visitors', () => {
    const { unmount } = render(
      <ProfileSummaryCard profile={{ ...mockProfile, avatarUrl: undefined }} isOwnProfile />
    );
    expect(
      screen.queryByRole('button', { name: /remover foto de perfil/i })
    ).not.toBeInTheDocument();
    unmount();

    render(
      <ProfileSummaryCard
        profile={{ ...mockProfile, avatarUrl: 'https://cdn.test/p.webp' }}
        isOwnProfile={false}
      />
    );
    expect(
      screen.queryByRole('button', { name: /remover foto de perfil/i })
    ).not.toBeInTheDocument();
  });
  it('toggles Seguir and Seguindo and reports each choice', async () => {
    const user = userEvent.setup();
    const onFollowToggle = vi.fn();
    render(
      <ProfileSummaryCard
        profile={mockProfile}
        isOwnProfile={false}
        viewerRole="supporter"
        onFollowToggle={onFollowToggle}
      />
    );

    await user.click(screen.getByRole('button', { name: /^seguir$/i }));
    expect(onFollowToggle).toHaveBeenLastCalledWith(true);

    await user.click(screen.getByRole('button', { name: /^seguindo$/i }));
    expect(onFollowToggle).toHaveBeenLastCalledWith(false);
    expect(screen.getByRole('button', { name: /^seguir$/i })).toBeInTheDocument();
  });

  it('opens and closes the contact modal from "Entrar em contato"', async () => {
    const user = userEvent.setup();
    render(<ProfileSummaryCard profile={mockProfile} isOwnProfile={false} />);

    await user.click(screen.getByRole('button', { name: /entrar em contato/i }));
    await user.click(screen.getByRole('button', { name: 'Fechar modal de contato' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('closes the donation modal and reports the offer', async () => {
    const user = userEvent.setup();
    const onDonate = vi.fn();
    render(
      <ProfileSummaryCard
        profile={mockProfile}
        isOwnProfile={false}
        viewerRole="supporter"
        onDonate={onDonate}
      />
    );

    await user.click(screen.getByRole('button', { name: /ofertar/i }));
    expect(onDonate).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Fechar modal de doação' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('tells how to copy the link by hand when the clipboard fails', async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValueOnce(new Error('denied'));
    render(<ProfileSummaryCard profile={mockProfile} isOwnProfile={false} />);

    await user.click(screen.getByRole('button', { name: /compartilhar perfil/i }));

    expect(useFeedbackStore.getState().current).toMatchObject({
      message: 'Não foi possível copiar o link. Copie o endereço da página manualmente.',
      severity: 'error',
    });
  });

  it('shows no biography prompt to visitors of a profile without one', () => {
    render(
      <ProfileSummaryCard profile={{ ...mockProfile, roleDescription: '' }} isOwnProfile={false} />
    );

    expect(screen.queryByRole('link', { name: /adicione sua biografia/i })).not.toBeInTheDocument();
  });

  it('flags example statistics with a badge', () => {
    render(<ProfileSummaryCard profile={{ ...mockProfile, statsAreExample: true }} />);

    expect(screen.getByText('Dados de exemplo')).toBeInTheDocument();
  });

  it.each([
    ['light', 'var(--mui-palette-primary-main)', 'var(--mui-palette-primary-main)'],
    ['dark', 'var(--mui-palette-connection-main)', 'var(--mui-palette-text-primary)'],
  ] as const)('colors the role and location for the %s scheme', (mode, role, place) => {
    render(
      <ThemeProvider
        theme={createAppTheme()}
        defaultMode={mode}
        storageManager={null}
        colorSchemeNode={null}
        forceThemeRerender
      >
        <ProfileSummaryCard
          profile={{ ...mockProfile, roleDescription: 'Missionário', location: 'Curitiba/PR' }}
        />
      </ThemeProvider>
    );

    expect(getComputedStyle(screen.getByText('Missionário')).color).toBe(role);
    // The pin and the text inherit the color of the location row.
    expect(getComputedStyle(screen.getByText('Curitiba/PR').parentElement!).color).toBe(place);
  });
});
