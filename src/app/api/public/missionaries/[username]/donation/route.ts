import { NextResponse } from 'next/server';
import { BackendApiError, backendFetch } from '@/lib/api/backend';
import { toBffError } from '@/lib/api/errors';
import { mapPublicDonation } from '@/services/donation.service';
import type { BackendPublicDonation } from '@/types/backend';

const USERNAME_PATTERN = /^[a-z0-9_]{3,32}$/;
const NO_STORE_HEADERS = { 'Cache-Control': 'no-store, private' };

/**
 * Rota BFF sob demanda (`no-store`) chamada ao abrir o `DonationModal` em
 * perfis públicos (apoiadores logados e visitantes anônimos — RF 1.4, RF 12.2).
 * Nunca cacheia chaves PIX ou dados bancários no Next.js nem no browser.
 */
export async function GET(_request: Request, context: { params: Promise<{ username: string }> }) {
  const { username } = await context.params;
  const normalized = username.trim().toLowerCase();

  if (!USERNAME_PATTERN.test(normalized)) {
    return NextResponse.json(
      { message: 'Missionário não encontrado.' },
      { status: 404, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const response = await backendFetch<{ data: { donation: BackendPublicDonation } }>(
      `/public/missionaries/${encodeURIComponent(normalized)}/donation`
    );

    return NextResponse.json(
      { data: { donation: mapPublicDonation(response.data.donation) } },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    if (error instanceof BackendApiError) {
      return NextResponse.json(
        toBffError(error.status, error.body, 'Não foi possível carregar os dados de doação.'),
        { status: error.status, headers: NO_STORE_HEADERS }
      );
    }
    console.error('[api/public/donation] fetch failed', error);
    return NextResponse.json(
      { message: 'Não foi possível carregar os dados de doação.' },
      { status: 502, headers: NO_STORE_HEADERS }
    );
  }
}
