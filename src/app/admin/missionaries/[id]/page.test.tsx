import type { ReactNode } from 'react';
import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { authenticatedSession, renderWithSession } from '@/test/session';
import AdminLayout from '../../layout';
import RegistrationReviewPage, { metadata } from './page';

vi.mock('next/navigation', () => ({
  useParams: () => ({ id: '1' }),
  usePathname: () => '/admin/missionaries/1',
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}));

// The guard has its own tests; here it only has to protect the page for this role.
vi.mock('@/components/auth/PrivateArea', () => ({
  default: ({ role, children }: { role: string; children: ReactNode }) => (
    <div data-testid="private-area" data-role={role}>
      {children}
    </div>
  ),
}));

describe('registration review route (/admin/missionaries/[id])', () => {
  it('shows the selected registration to an administrator', async () => {
    await renderWithSession(
      <AdminLayout>
        <RegistrationReviewPage />
      </AdminLayout>,
      authenticatedSession('ADMIN')
    );

    expect(screen.getByTestId('private-area')).toHaveAttribute('data-role', 'ADMIN');
    const main = screen.getByRole('main');
    expect(
      within(main).getByRole('heading', { level: 1, name: 'Análise de cadastro' })
    ).toBeInTheDocument();
    expect(within(main).getByRole('button', { name: 'Aprovar cadastro' })).toBeInTheDocument();
  });

  it('is kept out of search engines', () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });
});
