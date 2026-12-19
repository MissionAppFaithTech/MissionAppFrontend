import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import DonationModal from '@/components/profile/DonationModal';
import { useFeedbackStore } from '@/stores/feedbackStore';
import type { PixKeyType } from '@/types/profile';

describe('DonationModal Component', () => {
  beforeEach(() => {
    useFeedbackStore.setState({ current: null });
  });

  it('renders modal title, message, and defaults to Pix tab', () => {
    render(
      <DonationModal
        open={true}
        onClose={vi.fn()}
        missionaryName="Samuel Mendonça"
        isOwnProfile={false}
      />
    );

    expect(screen.getByRole('heading', { name: /ofertar na missão/i })).toBeInTheDocument();
    expect(screen.getByText(/mensagem aos apoiadores/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /copiar chave pix/i })).toBeInTheDocument();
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

  it('switches to bank transfer tab and allows copying bank data', async () => {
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
        missionaryName="Samuel Mendonça"
        isOwnProfile={false}
      />
    );

    const bankTab = screen.getByRole('tab', { name: /transferência bancária/i });
    await user.click(bankTab);

    expect(screen.getByText(/dados da conta para transferência/i)).toBeInTheDocument();
    expect(screen.getByText(/banco santander/i)).toBeInTheDocument();

    const copyAllBtn = screen.getByRole('button', { name: /copiar todos os dados bancários/i });
    await user.click(copyAllBtn);
    expect(writeTextSpy).toHaveBeenCalledWith(
      expect.stringContaining('Dados Bancários de Samuel Mendonça')
    );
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
      <DonationModal open onClose={vi.fn()} missionaryName="Samuel Mendonça" isOwnProfile={false} />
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

  it('renders custom financialConfig supporter message and pix details', () => {
    render(
      <DonationModal
        open={true}
        onClose={vi.fn()}
        missionaryName="Samuel Mendonça"
        financialConfig={{
          supporterMessage: 'Mensagem customizada de gratidão aos irmãos!',
          pix: {
            enabled: true,
            key: 'custom-pix@test.com',
            keyType: 'email',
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
        }}
      />
    );

    expect(screen.getByText(/mensagem customizada de gratidão aos irmãos!/i)).toBeInTheDocument();
    expect(screen.getByText('custom-pix@test.com')).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /transferência bancária/i })).not.toBeInTheDocument();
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
            bankNumber: '',
            agency: '1234',
            account: '5678-9',
            accountType,
            holderName: '',
            holderDocument: '123.456.789-00',
          },
        }}
      />
    );

    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    expect(screen.getByText(`5678-9 (${label})`, { exact: false })).toBeInTheDocument();
    expect(screen.getByText('Banco do Brasil', { exact: false })).toBeInTheDocument();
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
    render(<DonationModal open onClose={vi.fn()} missionaryName="Samuel Mendonça" />);

    await user.click(screen.getByRole('button', { name: /copiar chave pix/i }));

    const message = 'Não foi possível copiar. Selecione e copie o texto.';
    expect(within(screen.getByRole('dialog')).getByRole('status')).toHaveTextContent(message);
    expect(useFeedbackStore.getState().current).toMatchObject({ message, severity: 'error' });
  });
});
