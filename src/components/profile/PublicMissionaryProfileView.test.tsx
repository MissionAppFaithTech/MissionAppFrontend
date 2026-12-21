import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockCampaign } from '@/mocks/campaign';
import type { PostsPage } from '@/schemas/post.schema';
import { listPosts } from '@/services/post.service';
import { postFixture } from '@/test/posts';
import { publicProfileFixture } from '@/test/publicProfile';
import { authenticatedSession, renderAsViewer } from '@/test/session';
import PublicMissionaryProfileView from './PublicMissionaryProfileView';

vi.mock('@/services/post.service', () => ({ listPosts: vi.fn(), setPostLike: vi.fn() }));
vi.mock('@/services/follow.service', () => ({
  getFollowState: vi.fn().mockResolvedValue({ following: false, followersCount: 12 }),
  setFollowing: vi.fn(),
}));
vi.mock('@/services/report.service', () => ({ submitReport: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/user/samuel_missionary',
}));

const posts: PostsPage = {
  data: { posts: [{ ...postFixture, content: 'Notícias do campo', likesCount: 2 }] },
  meta: { nextCursor: null, hasMore: false },
};
const project = {
  id: '019a0000-0000-7000-8000-0000000000a1',
  title: 'Escola na comunidade',
  description: 'Construir uma escola.',
  imageUrl: 'https://storage.test/cover.webp',
};

function renderProfile(session = authenticatedSession('SUPPORTER'), campaign?: null) {
  return renderAsViewer(
    <PublicMissionaryProfileView
      profile={publicProfileFixture}
      impactProject={project}
      initialPosts={posts}
      campaign={campaign}
    />,
    session
  );
}

beforeEach(() => {
  vi.mocked(listPosts).mockResolvedValue(posts);
});

describe('PublicMissionaryProfileView', () => {
  it('shows the real header and "Sobre" first, with Seguir, Ofertar and contact', async () => {
    await renderProfile();

    expect(
      screen.getByRole('heading', { level: 1, name: publicProfileFixture.displayName })
    ).toBeVisible();
    expect(screen.getByRole('region', { name: 'Sobre' })).toHaveTextContent(
      'Sirvo comunidades rurais há dez anos.'
    );
    expect(await screen.findByRole('button', { name: 'Seguir' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Ofertar' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Entrar em contato' })).toBeVisible();
    expect(screen.queryByRole('link', { name: /editar perfil/i })).not.toBeInTheDocument();
  });

  it('invites only a visitor to sign up', async () => {
    await renderProfile(authenticatedSession('SUPPORTER'));
    expect(screen.queryByText(/crie sua conta para acompanhar/i)).not.toBeInTheDocument();
  });

  it('shows a visitor the sign-up invitation', async () => {
    await renderAsViewer(
      <PublicMissionaryProfileView
        profile={publicProfileFixture}
        impactProject={null}
        initialPosts={posts}
      />
    );
    const banner = await screen.findByText(/crie sua conta para acompanhar/i);
    expect(banner).toBeVisible();
    expect(screen.getByRole('link', { name: 'Criar conta' })).toHaveAttribute(
      'href',
      '/select-role'
    );
  });

  it('opens the real project, the real posts and the example campaign in their tabs', async () => {
    const user = userEvent.setup();
    await renderProfile();
    const tabs = screen.getByRole('tablist', { name: 'Abas do perfil do missionário' });

    await user.click(within(tabs).getByRole('tab', { name: /projetos/i }));
    expect(screen.getByRole('heading', { name: 'Escola na comunidade' })).toBeVisible();
    expect(screen.queryByText(/dados de exemplo/i)).not.toBeInTheDocument();

    await user.click(within(tabs).getByRole('tab', { name: /postagens/i }));
    expect(await screen.findByText('Notícias do campo')).toBeVisible();
    expect(screen.queryByText(/dados de exemplo/i)).not.toBeInTheDocument();

    await user.click(within(tabs).getByRole('tab', { name: /campanha/i }));
    expect(screen.getByText(/dados de exemplo/i)).toBeVisible();
    expect(screen.getByRole('heading', { name: mockCampaign.title })).toBeVisible();
  });

  it('opens DonationModal directly for anonymous visitors when clicking Ofertar (RF 1.4 / RF 12.2)', async () => {
    const user = userEvent.setup();
    await renderAsViewer(
      <PublicMissionaryProfileView
        profile={publicProfileFixture}
        impactProject={project}
        initialPosts={posts}
      />
    );

    const offerBtn = screen.getByRole('button', { name: /^ofertar$/i });
    expect(offerBtn).not.toHaveAttribute('href');

    await user.click(offerBtn);
    expect(await screen.findByRole('heading', { name: /ofertar na missão/i })).toBeInTheDocument();
  });

  it('shows the empty campaign state, without the example badge, when given no campaign', async () => {
    const user = userEvent.setup();
    await renderProfile(authenticatedSession('SUPPORTER'), null);

    await user.click(screen.getByRole('tab', { name: /campanha/i }));

    expect(screen.getByText(/nenhuma campanha ativa no momento/i)).toBeVisible();
    expect(screen.queryByText(/dados de exemplo/i)).not.toBeInTheDocument();
  });
});
