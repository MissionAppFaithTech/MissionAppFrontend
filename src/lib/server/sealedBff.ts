import { NextResponse } from 'next/server';
import { z } from 'zod';
import { backendFetch } from '@/lib/api/backend';
import { withSession } from '@/lib/api/bff';

export const NO_STORE_PRIVATE_HEADERS = { 'Cache-Control': 'no-store, private' } as const;

export const sealedEnvelopeField = z.string().min(20, 'Envelope criptografado inválido.');

export const opaqueEnvelopeSchema = z.strictObject({
  encryptedEnvelope: sealedEnvelopeField,
});

/**
 * Adapter BFF reutilizável para leituras confidenciais opacas (`no-store`):
 * exige `x-client-encryption-key` do browser, autentica a sessão httpOnly no
 * BFF e devolve o payload já redigido + `encryptedPii` do backend sem jamais
 * ter acesso a texto plano (ADR-0046).
 */
export async function proxySealedRead<TBackendData extends { encryptedPii?: string }>(
  request: Request,
  options: {
    backendPath: string;
    logTag: string;
    fallbackMessage: string;
    pickData?: (data: TBackendData) => Record<string, unknown>;
  }
): Promise<NextResponse> {
  const clientEncryptionKey = request.headers.get('x-client-encryption-key');
  if (!clientEncryptionKey) {
    return NextResponse.json(
      { message: 'Header x-client-encryption-key é obrigatório.' },
      { status: 422, headers: NO_STORE_PRIVATE_HEADERS }
    );
  }

  const response = await withSession(
    request,
    options.logTag,
    options.fallbackMessage,
    async (session) => {
      const result = await backendFetch<{ data: TBackendData }>(options.backendPath, {
        session,
        headers: { 'x-client-encryption-key': clientEncryptionKey },
      });
      const data = options.pickData
        ? options.pickData(result.data)
        : { encryptedPii: result.data.encryptedPii };
      return NextResponse.json({ data });
    }
  );
  response.headers.set('Cache-Control', NO_STORE_PRIVATE_HEADERS['Cache-Control']);
  return response;
}
