import { bffRequest } from '@/lib/api/client';
import { callSealed } from '@/lib/api/signedCall';
import { pendingMissionariesResponseSchema } from '@/schemas/admin.schema';

/** One page of the missionaries waiting for approval, the newest first. */
export async function listPendingMissionaries(cursor?: string) {
  const query = cursor ? `?${new URLSearchParams({ cursor })}` : '';
  return pendingMissionariesResponseSchema.parse(
    await bffRequest(`/api/admin/missionaries${query}`, {
      fallbackMessage: 'Não foi possível carregar os cadastros',
    })
  );
}

/**
 * Approves one missionary with the administrator's current password. The registration goes
 * sealed next to the password, so this confirmation is worth nothing for another one.
 */
export const approveMissionary = (missionaryId: string, currentPassword: string) =>
  callSealed<{ id: string }>(
    `/api/admin/missionaries/${missionaryId}/approval`,
    { purpose: 'admin.missionary_approval', confidential: { missionaryId, currentPassword } },
    'Não foi possível aprovar o cadastro'
  );
