import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { BackendApiError, backendFetch } from '@/lib/api/backend';
import { SESSION_EXPIRED_MESSAGE, callWithSession } from '@/lib/api/bff';
import { toBffError } from '@/lib/api/errors';
import { expireAuthCookies, setAuthCookies } from '@/lib/auth/cookies';

export const NO_STORE_PRIVATE_HEADERS = { 'Cache-Control': 'no-store, private' } as const;

export const sealedEnvelopeField = z.string().min(20, 'Envelope criptografado inválido.');

export const opaqueEnvelopeSchema = z.strictObject({
  encryptedEnvelope: sealedEnvelopeField,
});

/**
 * Adapter BFF reutilizável para leituras confidenciais opacas (`no-store`):
 * exige `x-client-encryption-key` do browser, autentica a sessão httpOnly no
 * BFF e devolve o payload já redigido + `encryptedPii` do backend sem jamais
 * ter acesso a texto plano (ADR-0045).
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

  const store = await cookies();
  try {
    const result = await callWithSession(
      options.logTag,
      (accessToken) =>
        backendFetch<{ data: TBackendData }>(options.backendPath, {
          accessToken,
          headers: { 'x-client-encryption-key': clientEncryptionKey },
        }),
      (tokens) => setAuthCookies(store, tokens)
    );

    if (!result.ok) {
      expireAuthCookies(store);
      return NextResponse.json(
        { message: SESSION_EXPIRED_MESSAGE },
        { status: 401, headers: NO_STORE_PRIVATE_HEADERS }
      );
    }

    const data = options.pickData
      ? options.pickData(result.value.data)
      : { encryptedPii: result.value.data.encryptedPii };

    return NextResponse.json({ data }, { status: 200, headers: NO_STORE_PRIVATE_HEADERS });
  } catch (error) {
    if (error instanceof BackendApiError) {
      return NextResponse.json(toBffError(error.status, error.body, options.fallbackMessage), {
        status: error.status,
        headers: NO_STORE_PRIVATE_HEADERS,
      });
    }
    console.error(`[${options.logTag}] failed`, error);
    return NextResponse.json(
      { message: options.fallbackMessage },
      { status: 502, headers: NO_STORE_PRIVATE_HEADERS }
    );
  }
}
