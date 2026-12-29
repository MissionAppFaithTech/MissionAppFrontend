'use server';

import { backendFetch } from '@/lib/api/backend';
import { parseInput, runWithSession, type ActionResult } from '@/lib/server/action';
import { mediaAssetIdSchema } from '@/schemas/actions.schema';
import type { MediaAssetState } from '@/types/backend';

/**
 * Reads the asset's processing state. `url` stays `null` until the backend
 * worker finishes compressing the image (`status: 'READY'`).
 */
export async function getMediaAssetAction(
  contextId: string | null,
  mediaAssetId: string
): Promise<ActionResult<MediaAssetState>> {
  const parsed = parseInput(mediaAssetIdSchema, mediaAssetId, 'Arquivo inválido');
  if (!parsed.ok) return parsed;

  return runWithSession(
    contextId,
    'actions/media-asset',
    'Não foi possível verificar o processamento da foto',
    async (session) => {
      const result = await backendFetch<{ data: { mediaAsset: MediaAssetState } }>(
        `/media-assets/${encodeURIComponent(parsed.data)}`,
        { session }
      );
      const { id, status, url } = result.data.mediaAsset;
      return { id, status, url: url ?? null };
    }
  );
}
