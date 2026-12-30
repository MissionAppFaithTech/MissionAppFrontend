import type { ReactNode } from 'react';
import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { authenticatedSession, renderWithSession } from '@/test/session';
import { createQueryWrapper } from '@/test/query';
import AdminLayout from './layout';
import AdminPage, { metadata } from './page';

vi.mock('@/services/admin.service', () => ({
  listPendingMissionaries: vi.fn(async () => ({
    data: { missionaries: [] },
    meta: { nextCursor: null, hasMore: false },
  })),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/admin',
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

const QueryWrapper = createQueryWrapper();

describe('admin home route (/admin)', () => {
  it('lists the registrations inside the admin shell for an administrator', async () => {
    await renderWithSession(
      <QueryWrapper>
        <AdminLayout>
          <AdminPage />
        </AdminLayout>
      </QueryWrapper>,
      authenticatedSession('ADMIN')
    );

    expect(screen.getByTestId('private-area')).toHaveAttribute('data-role', 'ADMIN');
    const main = screen.getByRole('main');
    expect(
      within(main).getByRole('heading', { level: 1, name: 'Missionários cadastrados' })
    ).toBeInTheDocument();
    expect(await within(main).findByText('Nenhum cadastro aguarda aprovação')).toBeInTheDocument();
  });

  it('is kept out of search engines', () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });
});
