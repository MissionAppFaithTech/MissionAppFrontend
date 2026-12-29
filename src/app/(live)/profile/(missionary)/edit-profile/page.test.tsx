import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithQuery } from '@/test/query';
import { OwnerProfileProvider } from '@/components/profile/OwnerProfileProvider';
import { emptyProfile } from '@/services/profile.service';
import EditProfilePage, { metadata } from './page';

vi.mock('next/navigation', () => ({
  usePathname: () => '/profile/edit-profile',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}));

describe('edit profile route (/profile/edit-profile)', () => {
  it('opens the profile editor with the owner profile', () => {
    renderWithQuery(
      <OwnerProfileProvider profile={{ ...emptyProfile, displayName: 'Pastor Samuel Teste' }}>
        <EditProfilePage />
      </OwnerProfileProvider>
    );

    expect(screen.getByRole('heading', { name: /editar perfil/i })).toBeInTheDocument();
    expect(screen.getByDisplayValue('Pastor Samuel Teste')).toBeInTheDocument();
  });

  it('is kept out of search engines', () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });
});
