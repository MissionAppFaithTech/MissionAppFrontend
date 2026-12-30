import { ApiError } from '@/lib/api/client';
import { callSigned } from '@/lib/api/signedCall';
import type { MediaUploadTicket } from '@/types/backend';

type UploadPurpose = 'POST_IMAGE' | 'PROFILE_PICTURE' | 'IMPACT_PROJECT_COVER';

/** Reserves an upload: returns where the browser sends the file, straight to the storage. */
export function requestMediaUpload(
  purpose: UploadPurpose,
  file: { mimeType: string; fileSizeBytes: number },
  fallbackMessage = 'Não foi possível preparar o envio da imagem'
): Promise<MediaUploadTicket> {
  return callSigned('/api/media-assets/uploads', { purpose, ...file }, fallbackMessage);
}

/** Tells the API that the file arrived, so it validates and compresses the image. */
export async function completeMediaUpload(
  id: string,
  fallbackMessage = 'Não foi possível confirmar o envio da imagem'
): Promise<void> {
  await callSigned(`/api/media-assets/${id}/completion`, {}, fallbackMessage);
}

/** Shared direct-to-storage transport. Only metadata passes through the BFF. */
export async function uploadMediaFile(file: File, ticket: MediaUploadTicket): Promise<void> {
  const headers = Object.fromEntries(
    Object.entries(ticket.upload.headers ?? {}).filter(
      ([name]) => name.toLowerCase() !== 'content-length'
    )
  );
  let response: Response;
  try {
    response = await fetch(ticket.upload.url, {
      method: ticket.upload.method ?? 'PUT',
      headers: { 'Content-Type': file.type, ...headers },
      body: file,
      credentials: 'omit',
    });
  } catch {
    throw new ApiError(
      'Não foi possível enviar a foto. Verifique sua conexão e tente novamente.',
      0
    );
  }
  if (!response.ok)
    throw new ApiError(
      'Não foi possível enviar a foto. Verifique sua conexão e tente novamente.',
      response.status
    );
}
