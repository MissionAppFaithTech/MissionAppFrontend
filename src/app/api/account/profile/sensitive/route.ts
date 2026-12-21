import { proxySealedRead } from '@/lib/server/sealedBff';

/**
 * Proxy opaco (`no-store`) para leitura de PII confidencial do titular: repassa
 * a chave pública efêmera do browser (`x-client-encryption-key`) ao backend e
 * devolve apenas `encryptedPii` (JWE) — o BFF nunca acessa texto plano (ADR-0045).
 */
export async function GET(request: Request) {
  return proxySealedRead<{ encryptedPii?: string }>(request, {
    backendPath: '/account/profile',
    logTag: 'api/account/profile/sensitive',
    fallbackMessage: 'Não foi possível carregar os dados confidenciais.',
    pickData: (data) => ({ encryptedPii: data.encryptedPii }),
  });
}
