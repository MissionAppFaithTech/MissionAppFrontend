import { proxySealedRead } from '@/lib/server/sealedBff';
import type { BackendDonationSettings } from '@/types/backend';

/**
 * Proxy opaco (`no-store`) para leitura das configurações financeiras privadas
 * do missionário: devolve os metadados redigidos + `encryptedPii` (JWE) selado
 * para a chave pública efêmera do browser (ADR-0046).
 */
export async function GET(request: Request) {
  return proxySealedRead<{
    donationSettings: BackendDonationSettings;
    encryptedPii?: string;
  }>(request, {
    backendPath: '/missionaries/donation-settings',
    logTag: 'api/missionaries/donation-settings/sensitive',
    fallbackMessage: 'Não foi possível carregar suas configurações de doação.',
    pickData: (data) => ({
      donationSettings: data.donationSettings,
      encryptedPii: data.encryptedPii,
    }),
  });
}
