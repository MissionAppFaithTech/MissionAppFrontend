import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CONTEXT,
  ON_SESSION,
  backendError,
  backendMock,
  mockBackend,
  resetActionHarness,
  signOut,
} from '@/test/actionHarness';
import { getMediaAssetAction } from './media';

vi.mock('next/headers', async () => (await import('@/test/actionHarness')).headersMock);
vi.mock('@/lib/api/backend', async () => (await import('@/test/actionHarness')).backendMock);

const ASSET_ID = '019a0000-0000-7000-8000-0000000000f1';

beforeEach(() => {
  resetActionHarness();
});

describe('getMediaAssetAction', () => {
  it('returns the processing state and the public URL once READY', async () => {
    mockBackend({
      [`GET /media-assets/${ASSET_ID}`]: () => ({
        data: {
          mediaAsset: {
            id: ASSET_ID,
            status: 'READY',
            url: 'https://cdn.test/p.optimized.webp',
            fileKey: 'users/profile-pictures/x.optimized.webp',
          },
        },
      }),
    });

    await expect(getMediaAssetAction(CONTEXT, ASSET_ID)).resolves.toEqual({
      ok: true,
      data: { id: ASSET_ID, status: 'READY', url: 'https://cdn.test/p.optimized.webp' },
    });
    expect(backendMock.backendFetch).toHaveBeenCalledWith(`/media-assets/${ASSET_ID}`, {
      session: ON_SESSION,
    });
  });

  it('keeps url null while the worker still processes the image', async () => {
    mockBackend({
      [`GET /media-assets/${ASSET_ID}`]: () => ({
        data: { mediaAsset: { id: ASSET_ID, status: 'PROCESSING' } },
      }),
    });

    await expect(getMediaAssetAction(CONTEXT, ASSET_ID)).resolves.toEqual({
      ok: true,
      data: { id: ASSET_ID, status: 'PROCESSING', url: null },
    });
  });

  it('rejects an id that is not a UUID (no path injection)', async () => {
    await expect(getMediaAssetAction(CONTEXT, '../account/profile')).resolves.toMatchObject({
      ok: false,
      status: 422,
      message: 'Arquivo inválido',
    });
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });

  it('passes the backend error through (asset of another user)', async () => {
    mockBackend({
      [`GET /media-assets/${ASSET_ID}`]: () => {
        throw backendError(403, { message: 'Você não tem permissão para acessar este arquivo' });
      },
    });

    await expect(getMediaAssetAction(CONTEXT, ASSET_ID)).resolves.toMatchObject({
      ok: false,
      status: 403,
    });
  });

  it('answers a pt-BR message and logs the tag when the call fails unexpectedly', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockBackend({
      [`GET /media-assets/${ASSET_ID}`]: () => {
        throw new TypeError('fetch failed');
      },
    });

    await expect(getMediaAssetAction(CONTEXT, ASSET_ID)).resolves.toEqual({
      ok: false,
      status: 502,
      message: 'Não foi possível verificar o processamento da foto',
    });
    expect(consoleError).toHaveBeenCalledWith('[actions/media-asset]', expect.any(TypeError));
    consoleError.mockRestore();
  });

  it('needs a session', async () => {
    signOut();

    await expect(getMediaAssetAction(CONTEXT, ASSET_ID)).resolves.toMatchObject({
      ok: false,
      status: 401,
    });
  });
});
