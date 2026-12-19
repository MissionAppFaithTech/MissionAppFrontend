import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithQuery } from '@/test/query';
import MissionarySettingsPage from './page';

vi.mock('next/navigation', async () => ({
  ...(await vi.importActual('next/navigation')),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}));

describe('MissionarySettingsPage (/profile/settings)', () => {
  it('shows the missionary settings, with the agency and the soft delete closure', () => {
    renderWithQuery(<MissionarySettingsPage />);

    expect(screen.getByRole('region', { name: 'Agência Missionária' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Desativar Conta de Missionário' })
    ).toBeInTheDocument();
  });
});
