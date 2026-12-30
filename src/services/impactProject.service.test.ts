import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { ApiError } from '@/lib/api/client';
import { callSigned } from '@/lib/api/signedCall';
import {
  createImpactProject,
  deleteImpactProject,
  getMissionaryImpactProject,
  toImpactProjectData,
  updateImpactProject,
  uploadCoverImage,
  validateCoverFile,
} from './impactProject.service';

vi.mock('@/lib/api/signedCall', () => ({ callSigned: vi.fn() }));

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const backendProject = {
  id: 'p-1',
  title: 'Escola',
  description: 'Desc',
  missionaryId: 'm-1',
  coverImageAssetId: 'a-1',
  videoUrl: 'https://www.youtube.com/embed/abc',
  coverImage: { id: 'a-1', status: 'READY', url: 'https://cdn.test/c.webp' },
};

let fetchMock: MockInstance;
beforeEach(() => {
  fetchMock = vi.spyOn(globalThis, 'fetch');
  vi.mocked(callSigned).mockReset();
});
afterEach(() => vi.restoreAllMocks());

describe('toImpactProjectData', () => {
  it('maps the cover url and video, leaving an empty cover while processing', () => {
    expect(toImpactProjectData(backendProject as never)).toMatchObject({
      id: 'p-1',
      missionaryId: 'm-1',
      imageUrl: 'https://cdn.test/c.webp',
      videoUrl: 'https://www.youtube.com/embed/abc',
      coverStatus: 'READY',
    });

    const processing = toImpactProjectData({
      ...backendProject,
      videoUrl: null,
      coverImage: { id: 'a-1', status: 'PROCESSING', url: null },
    } as never);
    expect(processing.imageUrl).toBe('');
    expect(processing.bannerUrl).toBeUndefined();
    expect(processing.videoUrl).toBeUndefined();
  });
});

describe('validateCoverFile', () => {
  it('accepts jpeg/png/webp up to 10 MB only', () => {
    const file = (type: string, size: number) => {
      const f = new File(['x'], 'f', { type });
      Object.defineProperty(f, 'size', { value: size });
      return f;
    };
    expect(validateCoverFile(file('image/webp', 100))).toBeNull();
    expect(validateCoverFile(file('image/gif', 100))).toMatch(/JPG, PNG ou WebP/);
    expect(validateCoverFile(file('image/png', 10 * 1024 * 1024 + 1))).toMatch(/10 MB/);
  });
});

describe('getMissionaryImpactProject', () => {
  it('queries by missionary with limit 1 and returns the first project', async () => {
    fetchMock.mockResolvedValue(json({ data: [backendProject], meta: { hasMore: false } }));

    const project = await getMissionaryImpactProject('m-1');

    expect(fetchMock.mock.calls[0][0]).toBe('/api/impact-projects?missionaryId=m-1&limit=1');
    expect(project?.title).toBe('Escola');
  });

  it('returns null when the missionary has no project', async () => {
    fetchMock.mockResolvedValue(json({ data: [], meta: { hasMore: false } }));
    expect(await getMissionaryImpactProject('m-1')).toBeNull();
  });
});

describe('uploadCoverImage', () => {
  const file = new File(['abc'], 'capa.jpg', { type: 'image/jpeg' });
  const reserved = {
    mediaAsset: { id: 'asset-1' },
    upload: {
      url: 'https://storage.test/put?sig=1',
      method: 'PUT',
      headers: { 'Content-Type': 'image/jpeg', 'Content-Length': '3' },
    },
  };
  beforeEach(() => {
    vi.mocked(callSigned).mockResolvedValue(reserved);
    fetchMock.mockResolvedValue(new Response(null, { status: 200 }));
  });

  it('reserves, PUTs to storage without Content-Length, then confirms', async () => {
    await expect(uploadCoverImage(file)).resolves.toBe('asset-1');

    expect(vi.mocked(callSigned).mock.calls.map(([path, data]) => [path, data])).toEqual([
      [
        '/api/media-assets/uploads',
        { purpose: 'IMPACT_PROJECT_COVER', mimeType: 'image/jpeg', fileSizeBytes: 3 },
      ],
      ['/api/media-assets/asset-1/completion', {}],
    ]);
    const [url, put] = fetchMock.mock.calls[0];
    expect(url).toBe('https://storage.test/put?sig=1');
    expect(put).toMatchObject({ method: 'PUT', body: file });
    expect((put.headers as Headers).get('content-type')).toBe('image/jpeg');
    expect((put.headers as Headers).has('content-length')).toBe(false);
  });

  it('sends only the Content-Type when the upload ticket has no headers', async () => {
    const upload = { ...reserved.upload, headers: undefined };
    vi.mocked(callSigned).mockResolvedValue({ ...reserved, upload });
    await uploadCoverImage(file);
    const headers = fetchMock.mock.calls[0][1].headers as Headers;
    expect([...headers.keys()]).toEqual(['content-type']);
  });

  it('does not confirm when the storage rejects the file', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 403 }));
    await expect(uploadCoverImage(file)).rejects.toMatchObject({ status: 403 });
    expect(callSigned).toHaveBeenCalledTimes(1);
  });

  it('reports a network failure while sending to storage', async () => {
    fetchMock.mockRejectedValue(new TypeError('net'));
    await expect(uploadCoverImage(file)).rejects.toBeInstanceOf(ApiError);
  });
});

describe('create / update / delete', () => {
  beforeEach(() => void vi.mocked(callSigned).mockResolvedValue({ impactProject: backendProject }));

  it('creates with the asset id and returns the mapped project', async () => {
    const input = { title: 'Escola', description: 'Desc', coverImageAssetId: 'a-1' };
    await expect(createImpactProject(input)).resolves.toMatchObject({ id: 'p-1' });
    expect(callSigned).toHaveBeenCalledExactlyOnceWith(
      '/api/impact-projects',
      input,
      'Não foi possível criar o projeto de impacto'
    );
  });

  it('patches only the given fields, allowing a null video', async () => {
    await expect(updateImpactProject('p-1', { videoUrl: null })).resolves.toMatchObject({
      id: 'p-1',
    });
    expect(callSigned).toHaveBeenCalledExactlyOnceWith(
      '/api/impact-projects/p-1',
      { videoUrl: null },
      'Não foi possível salvar o projeto de impacto',
      { method: 'PATCH' }
    );
  });

  it('deletes by id', async () => {
    await deleteImpactProject('p-1');
    expect(callSigned).toHaveBeenCalledExactlyOnceWith(
      '/api/impact-projects/p-1',
      {},
      'Não foi possível excluir o projeto de impacto',
      { method: 'DELETE' }
    );
  });
});
