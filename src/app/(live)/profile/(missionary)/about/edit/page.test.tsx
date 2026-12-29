import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithQuery } from '@/test/query';
import { OwnerProfileProvider } from '@/components/profile/OwnerProfileProvider';
import { emptyProfile } from '@/services/profile.service';
import ProfileAboutEditPage, { metadata } from './page';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/profile/about/edit',
}));
vi.mock('@/services/catalog.service', () => ({
  searchCatalog: vi.fn(async () => ({ items: [], hasMore: false })),
}));

describe('about edit route (/profile/about/edit)', () => {
  it('opens the "Sobre" editor with the owner profile', () => {
    renderWithQuery(
      <OwnerProfileProvider
        profile={{ ...emptyProfile, about: { ...emptyProfile.about, lifeVerse: 'João 3:16' } }}
      >
        <ProfileAboutEditPage />
      </OwnerProfileProvider>
    );

    expect(screen.getByLabelText(/versículo para a vida/i)).toHaveValue('João 3:16');
    expect(screen.getByRole('link', { name: 'Voltar para o perfil' })).toHaveAttribute(
      'href',
      '/profile/about'
    );
  });

  it('is kept out of search engines', () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });
});
