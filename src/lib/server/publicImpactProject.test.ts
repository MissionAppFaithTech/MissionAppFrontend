import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cacheLife, cacheTag } from 'next/cache';
import { publicBackendFetch } from '@/lib/api/public';
import type { BackendImpactProject } from '@/types/backend';
import { getPublicImpactProject } from './publicImpactProject';

vi.mock('next/cache', () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));
vi.mock('@/lib/api/public', () => ({ publicBackendFetch: vi.fn() }));

const project = {
  id: '019a0000-0000-7000-8000-0000000000a1',
  missionaryId: '019a0000-0000-7000-8000-0000000000b1',
  title: 'Escola na comunidade',
  description: 'Construir uma escola.',
  videoUrl: 'https://youtu.be/Bll78RzRaaU',
  coverImage: { id: 'cover-1', url: 'https://storage.test/cover.webp', status: 'READY' },
} as unknown as BackendImpactProject;

describe('getPublicImpactProject', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("reads the missionary's project anonymously by lowercase username and maps it", async () => {
    vi.mocked(publicBackendFetch).mockResolvedValue({ data: { impactProjects: [project] } });

    await expect(getPublicImpactProject(' Samuel_M ')).resolves.toMatchObject({
      id: project.id,
      title: 'Escola na comunidade',
      description: 'Construir uma escola.',
      imageUrl: 'https://storage.test/cover.webp',
      videoUrl: 'https://youtu.be/Bll78RzRaaU',
    });
    expect(publicBackendFetch).toHaveBeenCalledWith('/impact-projects?username=samuel_m&limit=1');
  });

  it('caches with the public profile, so the owner saving the project expires it', async () => {
    vi.mocked(publicBackendFetch).mockResolvedValue({ data: { impactProjects: [] } });

    await getPublicImpactProject('Samuel_M');

    expect(cacheTag).toHaveBeenCalledWith('profile:samuel_m');
    expect(cacheLife).toHaveBeenCalledWith('public');
  });

  it('answers null when the missionary has no visible project', async () => {
    vi.mocked(publicBackendFetch).mockResolvedValue({ data: { impactProjects: [] } });

    await expect(getPublicImpactProject('samuel_m')).resolves.toBeNull();
  });

  it.each(['ab', 'Ana Souza', '../admin'])(
    'never asks the backend for an impossible username (%s)',
    async (username) => {
      await expect(getPublicImpactProject(username)).resolves.toBeNull();
      expect(publicBackendFetch).not.toHaveBeenCalled();
    }
  );

  it('lets other failures reach the error boundary', async () => {
    vi.mocked(publicBackendFetch).mockRejectedValue(new Error('down'));

    await expect(getPublicImpactProject('samuel_m')).rejects.toThrow('down');
  });
});
