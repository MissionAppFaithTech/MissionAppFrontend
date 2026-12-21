import { cookies } from 'next/headers';
import { unstable_rethrow } from 'next/navigation';
import { BackendApiError, backendFetch } from '@/lib/api/backend';
import { toBffError } from '@/lib/api/errors';
import { AUTH_COOKIE } from '@/lib/auth/cookies';
import { mapDonationSettings } from '@/services/donation.service';
import type { BackendDonationSettings } from '@/types/backend';
import type { FinancialConfigData } from '@/types/profile';

export type OwnerDonationSettingsResult =
  | { kind: 'ok'; financial: FinancialConfigData }
  | { kind: 'anonymous' }
  | { kind: 'expired' }
  | { kind: 'forbidden' }
  | { kind: 'error'; message: string };

const LOAD_ERROR = 'Não foi possível carregar suas configurações de doação.';

/**
 * Carrega no servidor (`no-store`) as configurações financeiras do missionário
 * autenticado (`GET /api/v1/missionaries/donation-settings`).
 */
export async function loadMyDonationSettings(): Promise<OwnerDonationSettingsResult> {
  const accessToken = (await cookies()).get(AUTH_COOKIE.accessToken)?.value;
  if (!accessToken) return { kind: 'anonymous' };

  try {
    const response = await backendFetch<{ data: { donationSettings: BackendDonationSettings } }>(
      '/missionaries/donation-settings',
      { accessToken }
    );
    return { kind: 'ok', financial: mapDonationSettings(response.data.donationSettings) };
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof BackendApiError) {
      if (error.status === 401) return { kind: 'expired' };
      if (error.status === 403) return { kind: 'forbidden' };
      return { kind: 'error', message: toBffError(error.status, error.body, LOAD_ERROR).message };
    }
    console.error('[donation-settings] load failed', error);
    return { kind: 'error', message: LOAD_ERROR };
  }
}
