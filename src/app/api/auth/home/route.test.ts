import { describe, expect, it, vi } from 'vitest';
import { ANONYMOUS_SESSION } from '@/lib/auth/session';
import { getCurrentUser } from '@/lib/server/session';
import { GET } from './route';

vi.mock('@/lib/server/session', () => ({ getCurrentUser: vi.fn() }));

describe('the logo of the pages built in advance', () => {
  it.each([
    ['a missionary', 'MISSIONARY', '/profile'],
    ['a supporter', 'SUPPORTER', '/profile/supporter'],
    ['an administrator', 'ADMIN', '/admin'],
    ['a visitor', null, '/'],
  ] as const)('takes %s to their own start page', async (_who, role, address) => {
    vi.mocked(getCurrentUser).mockResolvedValue(
      role ? { ...ANONYMOUS_SESSION, status: 'authenticated', role } : ANONYMOUS_SESSION
    );
    const response = await GET();
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(address);
    // It depends on who asks: no cache may give one person's answer to another.
    expect(response.headers.get('cache-control')).toBe('private, no-store');
  });
});
