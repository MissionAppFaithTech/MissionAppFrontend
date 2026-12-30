import { NextResponse } from 'next/server';
import { z } from 'zod';
import { backendFetch } from '@/lib/api/backend';
import { withSignedSession } from '@/lib/server/signedRoute';
import { profilePictureUploadInputSchema } from '@/schemas/actions.schema';
import { postUploadSchema } from '@/schemas/post.schema';
import type { MediaUploadTicket } from '@/types/backend';

const MAX_COVER_BYTES = 10 * 1024 * 1024;

const route = {
  /** Each kind of image has its own size limit. */
  schema: z.discriminatedUnion('purpose', [
    z.object({
      purpose: z.literal('IMPACT_PROJECT_COVER'),
      mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
      fileSizeBytes: z.number().int().positive().max(MAX_COVER_BYTES),
    }),
    postUploadSchema.extend({ purpose: z.literal('POST_IMAGE') }),
    profilePictureUploadInputSchema.extend({ purpose: z.literal('PROFILE_PICTURE') }),
  ]),
  tag: 'api/media-assets/uploads',
  fallback: 'Não foi possível preparar o envio da imagem',
  invalidMessage: 'Arquivo inválido',
};

/** Reserves an upload and returns the presigned PUT URL (the file never passes through the BFF). */
export function POST(request: Request) {
  return withSignedSession(request, route, async ({ session, signed, input }) => {
    const { data } = await backendFetch<{ data: MediaUploadTicket }>('/media-assets/uploads', {
      method: 'POST',
      body: input,
      session,
      signed,
    });
    return NextResponse.json({ data });
  });
}
