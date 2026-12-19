import { describe, expect, it, vi } from 'vitest';
import SupporterProfilePage from './page';

const mockRedirect = vi.fn();
vi.mock('next/navigation', () => ({
  redirect: (url: string) => mockRedirect(url),
}));

describe('supporter profile root (/profile/supporter)', () => {
  it('opens the followed missionaries tab', () => {
    SupporterProfilePage();

    expect(mockRedirect).toHaveBeenCalledWith('/profile/supporter/missionaries');
  });
});
