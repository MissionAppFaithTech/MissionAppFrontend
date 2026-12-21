import { connection, NextResponse } from 'next/server';
import { BackendApiError, backendFetch } from '@/lib/api/backend';
import { toBffError } from '@/lib/api/errors';
import type { BackendSecurityEnvelopeKey } from '@/types/backend';

/**
 * Repassa a chave pública RSA-OAEP-256 e o fingerprint `spkiSha256` do backend
 * para o browser validar o pinning anti-MITM e selar PII confidencial em JWE.
 */
export async function GET() {
  await connection();
  try {
    const response = await backendFetch<{ data: { envelopeKey: BackendSecurityEnvelopeKey } }>(
      '/security/envelope-key'
    );
    return NextResponse.json(response, {
      status: 200,
      headers: { 'Cache-Control': 'public, max-age=300' },
    });
  } catch (error) {
    if (error instanceof BackendApiError) {
      return NextResponse.json(
        toBffError(error.status, error.body, 'Não foi possível obter a chave de criptografia.'),
        { status: error.status, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    console.error('[api/security/envelope-key] fetch failed', error);
    return NextResponse.json(
      { message: 'Não foi possível obter a chave de criptografia.' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
