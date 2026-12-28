import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useDonationSettingsSensitive } from '@/hooks/useDonationSettingsSensitive';
import { SESSION_EXPIRED_EVENT } from '@/lib/session/pageSession';
import { loadMyDonationSettings } from '@/lib/server/donation';
import type { FinancialConfigData } from '@/types/profile';
import { MissionaryFinancialSettingsContent } from './page';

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

vi.mock('@/hooks/useDonationSettingsSensitive', () => ({
  useDonationSettingsSensitive: vi.fn(),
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
    vi.mocked(useDonationSettingsSensitive).mockReturnValue({
      settings: { nonce: 0, status: 'ready', financial: loadedFinancial, revision: 2 },
      loading: false,
      error: null,
      reload: vi.fn(),
    });
  });

  it('renders FinancialSettingsForm hydrated in browser RAM via FinancialSettingsSealedLoader (Zero-Trust BFF)', async () => {
    vi.mocked(loadMyDonationSettings).mockResolvedValue({
      kind: 'ok',
      financial: {
        ...loadedFinancial,
        pix: { enabled: true, keyType: 'email', key: '' },
      },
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

  it('shows accessible loading state while decrypting sealed donation settings in browser RAM', async () => {
    vi.mocked(loadMyDonationSettings).mockResolvedValue({
      kind: 'ok',
      financial: loadedFinancial,
    });
    vi.mocked(useDonationSettingsSensitive).mockReturnValue({
      settings: null,
      loading: true,
      error: null,
      reload: vi.fn(),
    });

    const element = await MissionaryFinancialSettingsContent();
    render(element);

    expect(
      screen.getByRole('region', { name: /carregando configurações financeiras/i })
    ).toHaveAttribute('aria-busy', 'true');
  });

  it('offers accessible retry button when sealed client decryption fails', async () => {
    const user = userEvent.setup();
    const reload = vi.fn();
    vi.mocked(loadMyDonationSettings).mockResolvedValue({
      kind: 'ok',
      financial: loadedFinancial,
    });
    vi.mocked(useDonationSettingsSensitive).mockReturnValue({
      settings: null,
      loading: false,
      error: 'Falha ao decifrar configurações financeiras.',
      reload,
    });

    const element = await MissionaryFinancialSettingsContent();
    render(element);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Falha ao decifrar configurações financeiras.'
    );
    await user.click(screen.getByRole('button', { name: /tentar novamente/i }));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('redirects anonymous users to /login', async () => {
    vi.mocked(loadMyDonationSettings).mockResolvedValue({ kind: 'anonymous' });

    await expect(MissionaryFinancialSettingsContent()).rejects.toThrow('NEXT_REDIRECT:/login');
  });

  it('ends the session in the browser when the API says it is over', async () => {
    vi.mocked(loadMyDonationSettings).mockResolvedValue({ kind: 'expired' });
    const onEnd = vi.fn();
    window.addEventListener(SESSION_EXPIRED_EVENT, onEnd);

    render(await MissionaryFinancialSettingsContent());

    expect(onEnd).toHaveBeenCalledTimes(1);
    window.removeEventListener(SESSION_EXPIRED_EVENT, onEnd);
  });

  it('redirects non-missionary roles (403) back to /profile', async () => {
    vi.mocked(loadMyDonationSettings).mockResolvedValue({ kind: 'forbidden' });

    await expect(MissionaryFinancialSettingsContent()).rejects.toThrow('NEXT_REDIRECT:/profile');
  });

  it('renders an accessible error alert when SSR loading fails', async () => {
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
