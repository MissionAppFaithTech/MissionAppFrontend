import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithQuery } from '@/test/query';
import { mockSupporterProfile } from '@/mocks/profile';
import SupporterEditProfilePage, { metadata } from './page';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/profile/supporter/edit-profile',
  useSearchParams: () => new URLSearchParams(),
}));

describe('supporter edit profile route (/profile/supporter/edit-profile)', () => {
  it('opens the supporter editor with the supporter profile', () => {
    renderWithQuery(<SupporterEditProfilePage />);

    expect(
      screen.getByRole('heading', { level: 1, name: 'Editar perfil de apoiador' })
    ).toBeInTheDocument();
    expect(screen.getByDisplayValue(mockSupporterProfile.displayName)).toBeInTheDocument();
  });

  it('is kept out of search engines', () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });
});
