import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mockProfile } from '@/mocks/profile';
import DonationModal from '@/components/profile/DonationModal';
import { useFeedbackStore } from '@/stores/feedbackStore';
import type { PixKeyType } from '@/types/profile';

describe('DonationModal Component', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    useFeedbackStore.setState({ current: null });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('fetches public donation data on demand with no-store when username is provided', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: {
            donation: {
              supporterMessage: 'Obrigado por caminhar conosco no campo!',
              pix: { enabled: true, keyType: 'email', key: 'campo@missao.org' },
              bankTransfer: {
                enabled: true,
                bankName: 'Banco do Brasil',
                bankNumber: '001',
                agency: '1234-5',
                account: '98765-4',
                accountType: 'corrente',
                holderName: 'Samuel Mendonça',
                holderDocument: '***.982.247-**',
              },
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    globalThis.fetch = fetchMock;

    const user = userEvent.setup();
    render(
      <DonationModal
        open={true}
        onClose={vi.fn()}
        missionaryName="Samuel Mendonça"
        username="samuel_field"
      />
    );

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/public/missionaries/samuel_field/donation',
      expect.objectContaining({ cache: 'no-store' })
    );

    expect(await screen.findByText('campo@missao.org')).toBeInTheDocument();
    expect(screen.getByText(/obrigado por caminhar conosco no campo!/i)).toBeInTheDocument();
    expect(screen.queryByText(/dados de exemplo/i)).not.toBeInTheDocument();

    // Switch to bank tab and verify masked CPF label + individual copy button
    await user.click(screen.getByRole('tab', { name: /transferência bancária/i }));
    expect(screen.getByText(/\*\*\*\.982\.247-\*\*/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copiar Agência' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copiar CPF' })).toBeInTheDocument();
  });

  it('shows error alert with retry button when on-demand fetch fails', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: 'Serviço temporariamente indisponível.' }), {
          status: 503,
        })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              donation: {
                supporterMessage: '',
                pix: { enabled: true, keyType: 'email', key: 'retry@missao.org' },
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
              },
            },
          }),
          { status: 200 }
        )
      );
    globalThis.fetch = fetchMock;

    const user = userEvent.setup();
    render(
      <DonationModal
        open={true}
        onClose={vi.fn()}
        missionaryName="Samuel Mendonça"
        username="samuel_field"
      />
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Serviço temporariamente indisponível.'
    );
    expect(screen.queryByText(/santander/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /tentar novamente/i }));

    expect(await screen.findByText('retry@missao.org')).toBeInTheDocument();
    expect(screen.queryByText(/mensagem aos apoiadores/i)).not.toBeInTheDocument();
  });

  it('shows empty-methods warning when remote missionary has neither PIX nor bank configured', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: {
            donation: {
              supporterMessage: '',
              pix: { enabled: false, keyType: 'email', key: '' },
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
            },
          },
        }),
        { status: 200 }
      )
    );

    render(
      <DonationModal
        open={true}
        onClose={vi.fn()}
        missionaryName="Samuel Mendonça"
        username="sem_metodos"
      />
    );

    expect(
      await screen.findByText(/ainda não concluiu a configuração de métodos de doação/i)
    ).toBeInTheDocument();
    expect(screen.queryByText(/mensagem aos apoiadores/i)).not.toBeInTheDocument();
  });

  it('shows no key at all without real data, only that donations are not set up', () => {
    render(<DonationModal open onClose={vi.fn()} missionaryName="Samuel Mendonça" />);

    const dialog = screen.getByRole('dialog', { name: /ofertar na missão/i });
    expect(
      within(dialog).getByText(/ainda não concluiu a configuração de métodos de doação/i)
    ).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /copiar/i })).not.toBeInTheDocument();
    expect(dialog).not.toHaveTextContent(/@|agência/i);
  });

  it('shows the PIX key only, without a QR Code (ADR-0008)', () => {
    render(
      <DonationModal
        open={true}
        onClose={vi.fn()}
        missionaryName="Samuel Mendonça"
        isOwnProfile={false}
        financialConfig={{
          supporterMessage: 'Obrigado!',
          pix: { enabled: true, key: 'samuel@missao.org', keyType: 'email' },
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
        }}
      />
    );

    const dialog = screen.getByRole('dialog');
    expect(screen.getByText('samuel@missao.org')).toBeInTheDocument();
    expect(screen.getByText('Chave Pix (E-mail):')).toBeInTheDocument();
    expect(screen.queryByText(/qr code/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/escaneie/i)).not.toBeInTheDocument();
    expect(dialog.querySelector('img, svg[data-testid="QrCode2Icon"]')).toBeNull();
  });

  it('supports copying individual bank fields (RF 12.1.2) and copying all bank details with CNPJ label', async () => {
    const user = userEvent.setup();
    const writeTextSpy = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextSpy },
      configurable: true,
    });

    render(
      <DonationModal
        open={true}
        onClose={vi.fn()}
        missionaryName="Missão Esperança"
        isOwnProfile={false}
        financialConfig={{
          supporterMessage: 'Apoie nossa obra social.',
          pix: { enabled: false, key: '', keyType: 'email' },
          bankTransfer: {
            enabled: true,
            bankName: 'Banco do Brasil',
            bankNumber: '001',
            agency: '4321-0',
            account: '112233-4',
            accountType: 'corrente',
            holderName: 'Associação Missão Esperança',
            holderDocument: '11.222.333/0001-81',
          },
        }}
      />
    );

    expect(screen.getByText(/CNPJ:/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Copiar Agência' }));
    expect(writeTextSpy).toHaveBeenCalledWith('4321-0');

    await user.click(screen.getByRole('button', { name: 'Copiar CNPJ' }));
    expect(writeTextSpy).toHaveBeenCalledWith('11.222.333/0001-81');

    const copyAllBtn = screen.getByRole('button', { name: /copiar todos os dados bancários/i });
    await user.click(copyAllBtn);
    expect(writeTextSpy).toHaveBeenCalledWith(expect.stringContaining('CNPJ: 11.222.333/0001-81'));
    expect(useFeedbackStore.getState().current).toMatchObject({
      message: 'Dados bancários completos copiado com sucesso!',
      severity: 'success',
    });
  });

  it('wires the payment method tabs to their panels and announces copies in the dialog', async () => {
    const user = userEvent.setup();
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
      configurable: true,
    });
    render(
      <DonationModal
        open
        onClose={vi.fn()}
        missionaryName="Samuel Mendonça"
        financialConfig={mockProfile.financial}
      />
    );

    expect(screen.getByRole('tablist', { name: 'Forma de doação' })).toBeInTheDocument();
    const pixTab = screen.getByRole('tab', { name: /pix simples/i });
    const panel = screen.getByRole('tabpanel');
    expect(pixTab).toHaveAttribute('aria-controls', panel.id);
    expect(panel).toHaveAccessibleName(/pix simples/i);

    await user.click(screen.getByRole('button', { name: /copiar chave pix/i }));

    expect(within(screen.getByRole('dialog')).getByRole('status')).toHaveTextContent(
      /copiado com sucesso/i
    );
  });

  it('shows owner preview indicator when isOwnProfile is true', () => {
    render(
      <DonationModal
        open={true}
        onClose={vi.fn()}
        missionaryName="Samuel Mendonça"
        isOwnProfile={true}
      />
    );

    expect(
      screen.getByText(
        /você está visualizando a experiência de oferta exatamente como seus apoiadores verão/i
      )
    ).toBeInTheDocument();
  });

  it('hides supporter message section when supporterMessage is empty', () => {
    render(
      <DonationModal
        open
        onClose={vi.fn()}
        missionaryName="Samuel Mendonça"
        financialConfig={{
          supporterMessage: '   ',
          pix: { enabled: true, key: 'chave@missao.org', keyType: 'email' },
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
        }}
      />
    );

    expect(screen.queryByText(/mensagem aos apoiadores/i)).not.toBeInTheDocument();
  });

  it.each([
    ['poupanca', 'Conta Poupança'],
    ['pagamento', 'Conta de Pagamento'],
  ] as const)('shows a bank-only config with a %s account and no tabs', (accountType, label) => {
    render(
      <DonationModal
        open
        onClose={vi.fn()}
        missionaryName="Samuel Mendonça"
        financialConfig={{
          supporterMessage: '',
          pix: { enabled: false, key: '', keyType: 'email' },
          bankTransfer: {
            enabled: true,
            bankName: 'Banco do Brasil',
            bankNumber: '001',
            agency: '1234',
            account: '5678-9',
            accountType,
            holderName: '',
            holderDocument: '***.456.789-**',
          },
        }}
      />
    );

    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    expect(screen.getByText(`5678-9 (${label})`, { exact: false })).toBeInTheDocument();
    expect(screen.getByText('001 - Banco do Brasil', { exact: false })).toBeInTheDocument();
  });

  it('labels an unknown Pix key type as an e-mail key', () => {
    render(
      <DonationModal
        open
        onClose={vi.fn()}
        financialConfig={{
          supporterMessage: '',
          pix: { enabled: true, key: 'chave-123', keyType: 'evp' as PixKeyType },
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
        }}
      />
    );

    expect(screen.getByText('Chave Pix (E-mail):')).toBeInTheDocument();
  });

  it('announces in the dialog and in the toast when the copy fails', async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValueOnce(new Error('denied'));
    render(
      <DonationModal
        open
        onClose={vi.fn()}
        missionaryName="Samuel Mendonça"
        financialConfig={mockProfile.financial}
      />
    );

    await user.click(screen.getByRole('button', { name: /copiar chave pix/i }));

    const message = 'Não foi possível copiar. Selecione e copie o texto.';
    await waitFor(() => {
      expect(within(screen.getByRole('dialog')).getByRole('status')).toHaveTextContent(message);
    });
    expect(useFeedbackStore.getState().current).toMatchObject({ message, severity: 'error' });
  });
});
