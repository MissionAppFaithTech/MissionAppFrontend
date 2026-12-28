import type { ReactNode } from 'react';
import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authenticatedSession, renderWithSession } from '@/test/session';
import { mockSupporterProfile } from '@/mocks/profile';
import SupporterProfileLayout from './layout';

const replace = vi.fn();
vi.mock('next/navigation', () => ({
  usePathname: () => '/profile/supporter/saved-posts',
  useRouter: () => ({ replace, push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}));

// The guard has its own tests; here it only has to protect the page for this role.
vi.mock('@/components/auth/PrivateArea', () => ({
  default: ({ role, children }: { role: string; children: ReactNode }) => (
    <div data-testid="private-area" data-role={role}>
      {children}
    </div>
  ),
}));

describe('supporter profile layout', () => {
  beforeEach(() => {
    replace.mockClear();
  });

  it('shows the tab inside the supporter profile shell for a supporter', async () => {
    await renderWithSession(
      <SupporterProfileLayout>
        <p>Postagens salvas</p>
      </SupporterProfileLayout>,
      authenticatedSession('SUPPORTER')
    );

    expect(screen.getAllByText(mockSupporterProfile.displayName).length).toBeGreaterThan(0);
    expect(screen.getByTestId('private-area')).toHaveAttribute('data-role', 'SUPPORTER');
    expect(screen.getByText('Postagens salvas')).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  it('keeps the tab hidden from a missionary and sends them away', async () => {
    await renderWithSession(
      <SupporterProfileLayout>
        <p>Postagens salvas</p>
      </SupporterProfileLayout>,
      authenticatedSession('MISSIONARY')
    );

    expect(screen.queryByText('Postagens salvas')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Verificando seu acesso…');
    expect(replace).toHaveBeenCalled();
  });
});
