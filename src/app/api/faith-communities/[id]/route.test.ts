import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from './route';
import {
  backendMock,
  mockBackend,
  pageRequest,
  resetActionHarness,
  signOut,
} from '@/test/actionHarness';

vi.mock('next/headers', async () => (await import('@/test/actionHarness')).headersMock);
vi.mock('@/lib/api/backend', async () => (await import('@/test/actionHarness')).backendMock);

const COMMUNITY_ID = '019a0000-0000-7000-9000-00000000c001';

beforeEach(() => {
  resetActionHarness();
});

describe('GET /api/faith-communities/[id]', () => {
  it('returns the faith community details from the backend', async () => {
    const community = {
      id: COMMUNITY_ID,
      name: 'Igreja Batista Central',
      phoneNumber: '+552134567890',
      addressLine1: 'Rua Central, 10',
      addressLine2: null,
      city: 'Niterói',
      state: 'RJ',
      country: 'Brasil',
      postalCode: '24020000',
      website: 'https://ibc.org.br',
      pastorName: 'Pr. João',
      pastorPhone: '+5521987654321',
    };
    mockBackend({
      [`GET /faith-communities/${COMMUNITY_ID}`]: () => ({
        data: { faithCommunity: community },
      }),
    });

    const response = await GET(pageRequest(), {
      params: Promise.resolve({ id: COMMUNITY_ID }),
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ data: { faithCommunity: community } });
  });

  it('rejects an invalid UUID and unauthenticated requests', async () => {
    const invalid = await GET(pageRequest(), {
      params: Promise.resolve({ id: 'invalid-id' }),
    });
    expect(invalid.status).toBe(422);

    signOut();
    const unauthorized = await GET(pageRequest(), {
      params: Promise.resolve({ id: COMMUNITY_ID }),
    });
    expect(unauthorized.status).toBe(401);
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });
});
