import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bffRequest } from '@/lib/api/client';
import { callSealed } from '@/lib/api/signedCall';
import { approveMissionary, listPendingMissionaries } from './admin.service';

vi.mock('@/lib/api/client', () => ({ bffRequest: vi.fn() }));
vi.mock('@/lib/api/signedCall', () => ({ callSealed: vi.fn() }));

const page = { data: { missionaries: [] }, meta: { nextCursor: null, hasMore: false } };

beforeEach(() => {
  vi.mocked(bffRequest).mockReset().mockResolvedValue(page);
  vi.mocked(callSealed).mockReset().mockResolvedValue({ id: 'm1' });
});

describe('listPendingMissionaries', () => {
  it('asks for the first page, then for the one after a cursor', async () => {
    await expect(listPendingMissionaries()).resolves.toEqual(page);
    await listPendingMissionaries('a+b/c=');
    expect(vi.mocked(bffRequest).mock.calls.map(([path]) => path)).toEqual([
      '/api/admin/missionaries',
      '/api/admin/missionaries?cursor=a%2Bb%2Fc%3D',
    ]);
  });

  it('gives the words for a failure that has none', async () => {
    await listPendingMissionaries();
    expect(vi.mocked(bffRequest).mock.calls[0][1]).toEqual({
      fallbackMessage: 'Não foi possível carregar os cadastros',
    });
  });

  it('refuses an answer in another shape', async () => {
    vi.mocked(bffRequest).mockResolvedValue({ data: {} });
    await expect(listPendingMissionaries()).rejects.toThrow();
  });
});

describe('approveMissionary', () => {
  it('seals the password together with the registration it is for', async () => {
    await expect(approveMissionary('m1', 'my password')).resolves.toEqual({ id: 'm1' });
    expect(callSealed).toHaveBeenCalledExactlyOnceWith(
      '/api/admin/missionaries/m1/approval',
      {
        purpose: 'admin.missionary_approval',
        confidential: { missionaryId: 'm1', currentPassword: 'my password' },
      },
      'Não foi possível aprovar o cadastro'
    );
  });
});
