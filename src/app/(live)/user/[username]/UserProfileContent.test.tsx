import { screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { renderWithQuery } from '@/test/query';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { notFound } from 'next/navigation';
import userEvent from '@testing-library/user-event';
import { getPublicImpactProject } from '@/lib/server/publicImpactProject';
import { getPublicPosts } from '@/lib/server/publicPosts';
import { getPublicProfile } from '@/lib/server/publicProfile';
import { publicProfileFixture } from '@/test/publicProfile';
import { UserProfileBody, UserProfileContent } from './UserProfileContent';

vi.mock('@/lib/server/publicProfile', () => ({ getPublicProfile: vi.fn() }));
vi.mock('@/lib/server/publicImpactProject', () => ({ getPublicImpactProject: vi.fn() }));
vi.mock('@/lib/server/publicPosts', () => ({ getPublicPosts: vi.fn() }));

const project = {
  id: '019a0000-0000-7000-8000-0000000000a1',
  title: 'Escola na comunidade',
  description: 'Construir uma escola para as crianças.',
  imageUrl: 'https://storage.test/cover.webp',
};

vi.mock('next/navigation', async () => ({
  ...(await vi.importActual('next/navigation')),
  // The header's photo hook asks for the router even on a visitor's view.
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
}));

const render = (ui: ReactElement) => renderWithQuery(ui);

describe('UserProfileContent', () => {
  beforeEach(() => {
    vi.mocked(getPublicProfile).mockReset();
    vi.mocked(getPublicImpactProject).mockReset().mockResolvedValue(null);
    vi.mocked(getPublicPosts)
      .mockReset()
      .mockResolvedValue({ data: { posts: [] }, meta: { nextCursor: null, hasMore: false } });
  });

  it("shows the missionary's real impact project in its tab (RF 9.3)", async () => {
    vi.mocked(getPublicProfile).mockResolvedValue(publicProfileFixture);
    vi.mocked(getPublicImpactProject).mockResolvedValue(project);
    const user = userEvent.setup();

    render(await UserProfileContent({ username: 'Samuel_Missionary' }));
    await user.click(screen.getByRole('tab', { name: /projetos/i }));

    expect(getPublicImpactProject).toHaveBeenCalledWith('Samuel_Missionary');
    expect(screen.getByRole('heading', { name: 'Escola na comunidade' })).toBeInTheDocument();
    expect(screen.queryByText(/Dados de exemplo/)).not.toBeInTheDocument();
  });

  it('renders the backend profile in the main landmark with the guest notices', async () => {
    vi.mocked(getPublicProfile).mockResolvedValue(publicProfileFixture);

    const { container } = render(await UserProfileContent({ username: 'Samuel_Missionary' }));

    expect(getPublicProfile).toHaveBeenCalledWith('Samuel_Missionary');
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content');
    expect(screen.getByRole('heading', { level: 1, name: /samuel mendonça/i })).toBeInTheDocument();
    expect(await screen.findByText(/crie sua conta para acompanhar/i)).toBeInTheDocument();
    const jsonLd = container.querySelector('script[type="application/ld+json"]')?.textContent;
    expect(jsonLd).toContain('Samuel Mendonça');
    expect(jsonLd).toContain('/user/samuel_missionary');
    // The example project shown in its tab never reaches the structured data.
    expect(jsonLd).not.toContain('Favela do Lixão');
  });

  it('answers 404 when there is no visible profile', async () => {
    vi.mocked(getPublicProfile).mockResolvedValue(null);

    await expect(UserProfileContent({ username: 'pendente' })).rejects.toThrow('NEXT_NOT_FOUND');
    expect(notFound).toHaveBeenCalled();
  });

  it('passes the username from the params promise to the content', async () => {
    const element = await UserProfileBody({ params: Promise.resolve({ username: 'ana' }) });
    expect(element.props).toEqual({ username: 'ana' });
  });
});
