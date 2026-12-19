import { render, screen } from '@testing-library/react';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { getPublicProfile } from '@/lib/server/publicProfile';
import { publicProfileFixture } from '@/test/publicProfile';
import SupporterMissionaryPage, { generateMetadata } from './page';

vi.mock('@/lib/server/publicProfile', () => ({ getPublicProfile: vi.fn() }));

let suspendBody = false;
vi.mock('./MissionaryProfileContent', async () => {
  const { use } = await import('react');
  const pending = new Promise<never>(() => {});
  return {
    MissionaryProfileBody: function MissionaryProfileBody() {
      if (suspendBody) use(pending);
      return <div data-testid="missionary-profile-body" />;
    },
  };
});

describe('Supporter Missionary Route (/profile/missionary/[username])', () => {
  beforeEach(() => {
    suspendBody = false;
  });

  it('generates proper title metadata for missionary', async () => {
    vi.mocked(getPublicProfile).mockResolvedValue(publicProfileFixture);
    const meta = await generateMetadata({
      params: Promise.resolve({ username: '_SamiMendonca' }),
    });

    expect(meta.title).toContain('Samuel Mendonça');
  });

  it('renders the supporter navbar and the main landmark around the streamed profile', () => {
    render(SupporterMissionaryPage({ params: Promise.resolve({ username: '_SamiMendonca' }) }));

    expect(
      screen.getByRole('link', { name: /buscar missionários, projetos, campanhas/i })
    ).toHaveAttribute('href', '/explore');
    const main = screen.getByRole('main');
    expect(main).toHaveAttribute('id', 'main-content');
    expect(screen.getByTestId('missionary-profile-body')).toBeInTheDocument();
  });

  it('marks an unknown missionary as not found and keeps it out of search engines', async () => {
    vi.mocked(getPublicProfile).mockResolvedValue(null);

    const meta = await generateMetadata({ params: Promise.resolve({ username: 'ninguem' }) });

    expect(meta).toEqual({ title: 'Perfil não encontrado', robots: { index: false } });
  });

  it('announces the profile loading while it streams in', () => {
    suspendBody = true;

    render(SupporterMissionaryPage({ params: Promise.resolve({ username: '_SamiMendonca' }) }));

    expect(
      screen.getByRole('status', { name: 'Carregando perfil do missionário' })
    ).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByTestId('missionary-profile-body')).not.toBeInTheDocument();
  });
});
