import { render, screen } from '@testing-library/react';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { getPublicImpactProject } from '@/lib/server/publicImpactProject';
import { getPublicProfile } from '@/lib/server/publicProfile';
import { publicProfileFixture } from '@/test/publicProfile';
import { MissionaryProfileBody, MissionaryProfileContent } from './MissionaryProfileContent';

vi.mock('@/lib/server/publicProfile', () => ({ getPublicProfile: vi.fn() }));
vi.mock('@/lib/server/publicImpactProject', () => ({ getPublicImpactProject: vi.fn() }));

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

describe('MissionaryProfileContent', () => {
  beforeEach(() => {
    vi.mocked(getPublicProfile).mockReset();
    vi.mocked(getPublicImpactProject).mockReset().mockResolvedValue(null);
  });

  it("shows the missionary's real impact project in its tab (RF 9.3)", async () => {
    vi.mocked(getPublicProfile).mockResolvedValue(publicProfileFixture);
    vi.mocked(getPublicImpactProject).mockResolvedValue(project);
    const user = userEvent.setup();

    render(await MissionaryProfileContent({ username: 'samuel_missionary' }));
    await user.click(screen.getByRole('tab', { name: /projetos/i }));

    expect(getPublicImpactProject).toHaveBeenCalledWith('samuel_missionary');
    expect(screen.getByRole('heading', { name: 'Escola na comunidade' })).toBeInTheDocument();
    expect(screen.queryByText(/Dados de exemplo/)).not.toBeInTheDocument();
  });

  it('renders the backend profile without the owner edit button', async () => {
    vi.mocked(getPublicProfile).mockResolvedValue(publicProfileFixture);

    render(await MissionaryProfileContent({ username: 'samuel_missionary' }));

    expect(screen.getByRole('heading', { level: 1, name: /samuel mendonça/i })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /editar perfil/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /ofertar/i })).toBeInTheDocument();
  });

  it('answers 404 when there is no visible profile', async () => {
    vi.mocked(getPublicProfile).mockResolvedValue(null);

    await expect(MissionaryProfileContent({ username: 'x_y_z' })).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('passes the username from the params promise to the content', async () => {
    const element = await MissionaryProfileBody({ params: Promise.resolve({ username: 'ana' }) });
    expect(element.props).toEqual({ username: 'ana' });
  });
});
