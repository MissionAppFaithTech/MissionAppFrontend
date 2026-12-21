import { NextResponse } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { proxySealedRead } from '@/lib/server/sealedBff';
import { GET } from './route';

vi.mock('@/lib/server/sealedBff', () => ({
  proxySealedRead: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe('GET /api/account/profile/sensitive', () => {
  it('delegates to proxySealedRead on /account/profile and picks only encryptedPii', async () => {
    const mockRes = NextResponse.json({ data: { encryptedPii: 'jwe.token' } });
    vi.mocked(proxySealedRead).mockResolvedValue(mockRes);

    const request = new Request('http://localhost/api/account/profile/sensitive');
    const res = await GET(request);

    expect(res).toBe(mockRes);
    expect(proxySealedRead).toHaveBeenCalledTimes(1);
    const [reqArg, options] = vi.mocked(proxySealedRead).mock.calls[0];
    expect(reqArg).toBe(request);
    expect(options.backendPath).toBe('/account/profile');
    expect(options.pickData?.({ encryptedPii: 'jwe.token', extra: 'ignored' } as never)).toEqual({
      encryptedPii: 'jwe.token',
    });
  });
});
