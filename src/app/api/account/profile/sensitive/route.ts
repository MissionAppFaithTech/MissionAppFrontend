import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { BackendApiError, backendFetch } from '@/lib/api/backend';
import { SESSION_EXPIRED_MESSAGE, callWithSession } from '@/lib/api/bff';
import { toBffError } from '@/lib/api/errors';
import { expireAuthCookies, setAuthCookies } from '@/lib/auth/cookies';

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store, private' };

/**
 * Proxy opaco (`no-store`) para leitura de PII confidencial do titular: repassa
 * a chave pública efêmera do browser (`x-client-encryption-key`) ao backend e
 * devolve apenas `encryptedPii` (JWE) — o BFF nunca acessa texto plano (ADR-0045).
 */
export async function GET(request: Request) {
  const clientEncryptionKey = request.headers.get('x-client-encryption-key');
  if (!clientEncryptionKey) {
    return NextResponse.json(
      { message: 'Header x-client-encryption-key é obrigatório.' },
      { status: 422, headers: NO_STORE_HEADERS }
    );
  }

  const store = await cookies();
  try {
    const result = await callWithSession(
      'api/account/profile/sensitive',
      (accessToken) =>
        backendFetch<{ data: { encryptedPii: string } }>('/account/profile', {
          accessToken,
          headers: { 'x-client-encryption-key': clientEncryptionKey },
        }),
      (tokens) => setAuthCookies(store, tokens)
    );

    if (!result.ok) {
      expireAuthCookies(store);
      return NextResponse.json(
        { message: SESSION_EXPIRED_MESSAGE },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { data: { encryptedPii: result.value.data.encryptedPii } },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    if (error instanceof BackendApiError) {
      return NextResponse.json(
        toBffError(error.status, error.body, 'Não foi possível carregar os dados confidenciais.'),
        { status: error.status, headers: NO_STORE_HEADERS }
      );
    }
    console.error('[api/account/profile/sensitive] failed', error);
    return NextResponse.json(
      { message: 'Não foi possível carregar os dados confidenciais.' },
      { status: 502, headers: NO_STORE_HEADERS }
    );
  }
}
