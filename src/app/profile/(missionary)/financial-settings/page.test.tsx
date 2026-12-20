import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MissionaryFinancialSettingsContent } from './page';
import { loadMyDonationSettings } from '@/lib/server/donation';
import type { FinancialConfigData } from '@/types/profile';

const redirectMock = vi.fn((target: string) => {
  throw new Error(`NEXT_REDIRECT:${target}`);
});

vi.mock('next/navigation', () => ({
  redirect: (target: string) => redirectMock(target),
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}));

vi.mock('@/lib/server/donation', () => ({
  loadMyDonationSettings: vi.fn(),
}));

const loadedFinancial: FinancialConfigData = {
  supporterMessage: 'Sua oferta sustenta a igreja local no sertão.',
  pix: {
    enabled: true,
    keyType: 'email',
    key: 'ofertas@sertanejo.org',
  },
  bankTransfer: {
    enabled: false,
    bankName: '',
    bankNumber: '',
    agency: '',
    account: '',
    accountType: 'corrente',
    holderName: '',
    holderDocument: '',
  },
};

describe('FinancialSettingsPage (/profile/financial-settings)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders FinancialSettingsForm with server-loaded donation settings', async () => {
    vi.mocked(loadMyDonationSettings).mockResolvedValue({
      kind: 'ok',
      financial: loadedFinancial,
    });

    const element = await MissionaryFinancialSettingsContent();
    render(element);

    expect(screen.getByRole('heading', { name: /configurações financeiras/i })).toBeInTheDocument();
    expect(screen.getByText(/status: ativo/i)).toBeInTheDocument();
    expect(screen.getByDisplayValue('ofertas@sertanejo.org')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /visualizar prévia do apoiador/i })
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /salvar configurações/i })).toBeInTheDocument();
  });

  it('redirects anonymous users to /login', async () => {
    vi.mocked(loadMyDonationSettings).mockResolvedValue({ kind: 'anonymous' });

    await expect(MissionaryFinancialSettingsContent()).rejects.toThrow('NEXT_REDIRECT:/login');
  });

  it('redirects expired sessions to /login with reason and next', async () => {
    vi.mocked(loadMyDonationSettings).mockResolvedValue({ kind: 'expired' });

    await expect(MissionaryFinancialSettingsContent()).rejects.toThrow(
      'NEXT_REDIRECT:/login?reason=expired&next=/profile/financial-settings'
    );
  });

  it('redirects non-missionary roles (403) back to /profile', async () => {
    vi.mocked(loadMyDonationSettings).mockResolvedValue({ kind: 'forbidden' });

    await expect(MissionaryFinancialSettingsContent()).rejects.toThrow('NEXT_REDIRECT:/profile');
  });

  it('renders an accessible error alert when loading fails', async () => {
    vi.mocked(loadMyDonationSettings).mockResolvedValue({
      kind: 'error',
      message: 'Serviço financeiro indisponível no momento.',
    });

    const element = await MissionaryFinancialSettingsContent();
    render(element);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Serviço financeiro indisponível no momento.'
    );
    expect(screen.getByRole('link', { name: /voltar para o perfil/i })).toHaveAttribute(
      'href',
      '/profile/about'
    );
  });
});
