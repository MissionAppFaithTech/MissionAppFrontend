import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import SupporterMissionaryProfileView, {
  MissionaryAboutSection,
} from './SupporterMissionaryProfileView';
import { mockCampaign } from '@/mocks/campaign';
import { mockProfile, mockSavedPosts } from '@/mocks/profile';
import { useFeedbackStore } from '@/stores/feedbackStore';
import type { SavedPost } from '@/types/profile';

const session = vi.hoisted(() => ({ status: 'authenticated' }));
vi.mock('@/components/auth/SessionProvider', () => ({ useSession: () => session }));

describe('SupporterMissionaryProfileView Component', () => {
  beforeEach(() => {
    session.status = 'authenticated';
    useFeedbackStore.setState({ current: null });
  });

  it.each([/Curtir postagem/, /Salvar postagem/, /Orar ·/])(
    'blocks anonymous interaction through the alternative public profile: %s',
    async (label) => {
      session.status = 'anonymous';
      const user = userEvent.setup();
      render(<SupporterMissionaryProfileView profile={mockProfile} posts={mockSavedPosts} />);
      await user.click(screen.getByRole('tab', { name: /postagens/i }));
      await user.click(screen.getAllByRole('button', { name: label })[0]);
      expect(screen.getByRole('dialog', { name: 'Entre para participar' })).toBeInTheDocument();
      expect(useFeedbackStore.getState().current).toBeNull();
    }
  );

  it('renders missionary header without "Editar perfil" and with "Ofertar" button', () => {
    render(<SupporterMissionaryProfileView profile={mockProfile} posts={mockSavedPosts} />);

    // Name and info
    expect(screen.getByText(mockProfile.displayName)).toBeInTheDocument();
    expect(screen.getByText(`@${mockProfile.username}`)).toBeInTheDocument();

    // No "Editar perfil" button
    expect(screen.queryByRole('link', { name: /editar perfil/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /editar perfil/i })).not.toBeInTheDocument();

    // Has "Ofertar" button
    const ofertarBtn = screen.getByRole('button', { name: /ofertar/i });
    expect(ofertarBtn).toBeInTheDocument();
  });

  it('opens DonationModal when clicking "Ofertar" button in the summary header', async () => {
    const user = userEvent.setup();
    render(<SupporterMissionaryProfileView profile={mockProfile} posts={mockSavedPosts} />);

    const ofertarBtn = screen.getByRole('button', { name: /ofertar/i });
    await user.click(ofertarBtn);

    expect(screen.getByRole('heading', { name: /ofertar na missão/i })).toBeInTheDocument();
    expect(
      screen.getByText(new RegExp(`apoie o ministério de ${mockProfile.displayName}`, 'i'))
    ).toBeInTheDocument();
  });

  it('displays only that missionary posts when accessing Postagens tab', async () => {
    const user = userEvent.setup();
    render(<SupporterMissionaryProfileView profile={mockProfile} posts={mockSavedPosts} />);

    const postagensTab = screen.getByRole('tab', { name: /postagens/i });
    await user.click(postagensTab);

    // No "+ Postar" button
    expect(screen.queryByRole('button', { name: /^\+?\s*postar$/i })).not.toBeInTheDocument();

    // No "Meu feed / Geral" tab switches
    expect(screen.queryByRole('tab', { name: /meu feed/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /^geral$/i })).not.toBeInTheDocument();

    // Displays Samuel Mendonça's posts
    expect(screen.getByText(/orem pela liberação dos materiais da escola/i)).toBeInTheDocument();

    // Does NOT display Maria Silva's post or Lucas Moreira's post when viewing Samuel's profile
    expect(
      screen.queryByText(
        /distribuímos cestas básicas e kits escolares para 50 famílias em moçambique/i
      )
    ).not.toBeInTheDocument();
  });

  it('confirms saving and unsaving a post through the global toast', async () => {
    const user = userEvent.setup();
    render(<SupporterMissionaryProfileView profile={mockProfile} posts={mockSavedPosts} />);

    await user.click(screen.getByRole('tab', { name: /postagens/i }));
    await user.click(screen.getAllByRole('button', { name: /^salvar postagem$/i })[0]);

    expect(useFeedbackStore.getState().current).toMatchObject({
      message: 'Postagem salva aos seus favoritos!',
      severity: 'success',
    });

    await user.click(screen.getByRole('button', { name: /remover dos salvos/i }));

    expect(useFeedbackStore.getState().current?.message).toBe('Postagem removida dos salvos.');
  });

  it('displays only Maria Silva posts when viewing Maria Silva profile', async () => {
    const user = userEvent.setup();
    const mariaProfile = {
      ...mockProfile,
      username: 'MariaSilva',
      displayName: 'Maria Silva',
    };

    render(<SupporterMissionaryProfileView profile={mariaProfile} posts={mockSavedPosts} />);

    const postagensTab = screen.getByRole('tab', { name: /postagens/i });
    await user.click(postagensTab);

    // Displays Maria Silva's post
    expect(
      screen.getByText(
        /distribuímos cestas básicas e kits escolares para 50 famílias em moçambique/i
      )
    ).toBeInTheDocument();

    // Does NOT display Samuel Mendonça's prayer request
    expect(
      screen.queryByText(/orem pela liberação dos materiais da escola/i)
    ).not.toBeInTheDocument();
  });

  it('switches to Sobre, Projetos, and Campanha tabs correctly', async () => {
    const user = userEvent.setup();
    render(<SupporterMissionaryProfileView profile={mockProfile} posts={mockSavedPosts} />);

    // Default is Sobre
    expect(screen.getByRole('heading', { name: /^sobre$/i })).toBeInTheDocument();
    expect(screen.getAllByText(mockProfile.about.introduction).length).toBeGreaterThanOrEqual(1);

    // Switch to Projetos
    const projetosTab = screen.getByRole('tab', { name: /projetos/i });
    await user.click(projetosTab);
    expect(screen.getByText(mockProfile.impactProject!.title)).toBeInTheDocument();

    // Switch to Campanha
    const campanhaTab = screen.getByRole('tab', { name: /campanha/i });
    await user.click(campanhaTab);
    expect(screen.getByRole('heading', { name: mockCampaign.title })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /ofertar na campanha/i })).toBeInTheDocument();
  });

  it('separates every filled part of the "Sobre" with a line, never a stray one', () => {
    const about = {
      introduction: 'Bio',
      missionHistory: 'História',
      originLocation: 'Rio de Janeiro - Brasil',
      currentLocation: '',
      missionaryAgency: 'JOCUM',
      faithCommunity: '',
      prayerRequests: 'Pela equipe',
      lifeVerse: 'Salmos 23:1',
    };
    const { rerender } = render(<MissionaryAboutSection data={about} />);
    expect(screen.getAllByRole('separator')).toHaveLength(4);

    rerender(<MissionaryAboutSection data={{ ...about, prayerRequests: '' }} />);
    expect(screen.getAllByRole('separator')).toHaveLength(3);
  });
  it('lists the missionary details even when only the faith community is filled', () => {
    render(
      <MissionaryAboutSection
        data={{
          introduction: '',
          originLocation: '',
          currentLocation: '',
          missionaryAgency: '',
          faithCommunity: 'Igreja Batista Central',
          prayerRequests: '',
          lifeVerse: '',
        }}
      />
    );

    expect(screen.getByText('Comunidade de fé:')).toBeInTheDocument();
    expect(screen.getByText('Igreja Batista Central')).toBeInTheDocument();
    expect(screen.queryByText('Local de origem:')).not.toBeInTheDocument();
    expect(screen.queryByRole('separator')).not.toBeInTheDocument();
  });

  it('shows the empty campaign state when the missionary has no campaign', async () => {
    const user = userEvent.setup();
    render(
      <SupporterMissionaryProfileView
        profile={mockProfile}
        posts={mockSavedPosts}
        campaign={null}
      />
    );

    await user.click(screen.getByRole('tab', { name: /campanha/i }));

    expect(screen.getByText(/nenhuma campanha ativa no momento/i)).toBeInTheDocument();
  });

  it('says so when the missionary has not published any post', async () => {
    const user = userEvent.setup();
    render(<SupporterMissionaryProfileView profile={mockProfile} posts={[]} />);

    await user.click(screen.getByRole('tab', { name: /postagens/i }));

    expect(
      screen.getByText('Nenhuma postagem publicada por este missionário ainda.')
    ).toBeInTheDocument();
  });

  it('labels every post type and counts likes and prayers toggled by the supporter', async () => {
    const user = userEvent.setup();
    const author = { authorName: mockProfile.displayName, authorUsername: mockProfile.username };
    const posts: SavedPost[] = [
      { ...author, id: 'p1', createdAt: 'Hoje', type: 'campaign', content: 'Campanha nova' },
      { ...author, id: 'p2', createdAt: 'Ontem', type: 'post', content: 'Atualização da semana' },
      {
        ...author,
        id: 'p3',
        createdAt: 'Ontem',
        type: 'prayer',
        content: 'Orem por nós',
        likesCount: 3,
        prayersCount: 5,
        hasPrayed: true,
      },
    ];
    render(<SupporterMissionaryProfileView profile={mockProfile} posts={posts} />);

    await user.click(screen.getByRole('tab', { name: /postagens/i }));

    expect(screen.getByText('CAMPANHA')).toBeInTheDocument();
    expect(screen.getByText('ATUALIZAÇÃO')).toBeInTheDocument();
    expect(screen.getByText('ORAÇÃO')).toBeInTheDocument();

    const [campaignPost] = screen.getAllByRole('article');
    const likeButton = within(campaignPost).getByRole('button', { name: 'Curtir postagem' });
    await user.click(likeButton);
    expect(
      within(campaignPost).getByRole('button', { name: 'Descurtir postagem' })
    ).toBeInTheDocument();
    expect(within(campaignPost).getByText('1')).toBeInTheDocument();

    await user.click(within(campaignPost).getByRole('button', { name: 'Descurtir postagem' }));
    expect(within(campaignPost).getByText('0')).toBeInTheDocument();

    const prayed = screen.getByRole('button', { name: 'Orar · 5' });
    expect(prayed).toHaveAttribute('aria-pressed', 'true');
    await user.click(prayed);
    expect(screen.getByRole('button', { name: 'Orar · 4' })).toHaveAttribute(
      'aria-pressed',
      'false'
    );

    await user.click(within(campaignPost).getByRole('button', { name: 'Orar · 0' }));
    expect(within(campaignPost).getByRole('button', { name: 'Orar · 1' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  it('starts the prayer count at zero for posts that arrive after the first render', async () => {
    const user = userEvent.setup();
    const author = { authorName: mockProfile.displayName, authorUsername: mockProfile.username };
    const { rerender } = render(
      <SupporterMissionaryProfileView profile={mockProfile} posts={[]} />
    );

    rerender(
      <SupporterMissionaryProfileView
        profile={mockProfile}
        posts={[
          {
            ...author,
            id: 'late',
            createdAt: 'Agora',
            type: 'prayer',
            content: 'Chegou depois',
            prayersCount: 7,
            hasPrayed: true,
          },
          {
            ...author,
            id: 'late-empty',
            createdAt: 'Agora',
            type: 'post',
            content: 'Sem contagem',
          },
        ]}
      />
    );
    await user.click(screen.getByRole('tab', { name: /postagens/i }));

    expect(screen.getByRole('button', { name: 'Orar · 0' })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
    const prayer = screen.getByRole('button', { name: 'Orar · 7' });
    expect(prayer).toHaveAttribute('aria-pressed', 'true');

    await user.click(prayer);
    expect(screen.getByRole('button', { name: 'Orar · 1' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  it('announces whether the post link was copied when sharing', async () => {
    const user = userEvent.setup();
    render(<SupporterMissionaryProfileView profile={mockProfile} posts={mockSavedPosts} />);
    await user.click(screen.getByRole('tab', { name: /postagens/i }));

    const writeText = vi.spyOn(navigator.clipboard, 'writeText');
    await user.click(screen.getAllByRole('button', { name: 'Compartilhar postagem' })[0]);

    expect(writeText).toHaveBeenCalledWith(window.location.href);
    expect(useFeedbackStore.getState().current).toMatchObject({
      message: 'Link copiado para a área de transferência!',
      severity: 'success',
    });

    writeText.mockRejectedValueOnce(new Error('denied'));
    await user.click(screen.getAllByRole('button', { name: 'Compartilhar postagem' })[0]);

    expect(useFeedbackStore.getState().current).toMatchObject({
      message: 'Não foi possível copiar o link. Copie o endereço da barra do navegador.',
      severity: 'error',
    });
  });
});
