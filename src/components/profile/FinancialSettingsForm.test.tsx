import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { updateDonationSettingsAction } from '@/app/actions/donation';
import { useFeedbackStore } from '@/stores/feedbackStore';
import { mockEnvelopeKeyFetch } from '@/test/envelopeCryptoHelper';
import { expectWaitThenRetry } from '@/test/retryWait';
import type { FinancialConfigData } from '@/types/profile';
import FinancialSettingsForm from './FinancialSettingsForm';

const refreshMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: refreshMock, push: vi.fn(), replace: vi.fn() }),
}));

vi.mock('@/app/actions/donation', () => ({
  updateDonationSettingsAction: vi.fn(),
}));

const VALID_CPF = '529.982.247-25';

const mockFinancialData: FinancialConfigData = {
  supporterMessage: 'Obrigado por apoiar nosso ministério na África!',
  pix: {
    enabled: true,
    key: 'missionario@email.com',
    keyType: 'email',
  },
  bankTransfer: {
    enabled: true,
    bankName: 'Banco do Brasil',
    bankNumber: '001',
    agency: '1234-5',
    account: '98765-4',
    accountType: 'corrente',
    holderName: 'Samuel Mendonça',
    holderDocument: VALID_CPF,
  },
};

describe('FinancialSettingsForm Component', () => {
  let envelopeHelper: Awaited<ReturnType<typeof mockEnvelopeKeyFetch>> | null = null;

  beforeEach(async () => {
    vi.clearAllMocks();
    useFeedbackStore.setState({ current: null });
    envelopeHelper = await mockEnvelopeKeyFetch();
    vi.mocked(updateDonationSettingsAction).mockResolvedValue({
      ok: true,
      data: { financial: mockFinancialData, revision: 6 },
    });
  });

  afterEach(() => {
    envelopeHelper?.restore();
    envelopeHelper = null;
  });

  it('renders correctly with initial data, global status Ativo and all sections', () => {
    render(
      <FinancialSettingsForm initialData={mockFinancialData} missionaryName="Samuel Mendonça" />
    );

    expect(screen.getByRole('heading', { name: /configurações financeiras/i })).toBeInTheDocument();
    expect(screen.getByText(/status: ativo/i)).toBeInTheDocument();
    expect(screen.getByText(/ambiente seguro/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/mensagem de gratidão e direcionamento/i)).toHaveValue(
      mockFinancialData.supporterMessage
    );
    expect(screen.getByDisplayValue('missionario@email.com')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Banco do Brasil')).toBeInTheDocument();
    expect(screen.getByDisplayValue('001')).toBeInTheDocument();
    expect(screen.getByDisplayValue('1234-5')).toBeInTheDocument();

    const backButtons = screen.getAllByRole('link', { name: /voltar/i });
    expect(backButtons.length).toBeGreaterThanOrEqual(1);
    expect(backButtons[0]).toHaveAttribute('href', '/profile/about');
  });

  it('updates supporter message and character counter dynamically', async () => {
    const user = userEvent.setup();
    render(<FinancialSettingsForm initialData={mockFinancialData} />);

    const messageInput = screen.getByLabelText(/mensagem de gratidão e direcionamento/i);
    await user.clear(messageInput);
    await user.type(messageInput, 'Paz do Senhor a todos os mantenedores!');

    expect(messageInput).toHaveValue('Paz do Senhor a todos os mantenedores!');
    expect(screen.getByText(/38\/500 caracteres/i)).toBeInTheDocument();
  });

  it('shows pending status when all donation methods are disabled', () => {
    render(
      <FinancialSettingsForm
        initialData={{
          ...mockFinancialData,
          pix: { ...mockFinancialData.pix, enabled: false },
          bankTransfer: { ...mockFinancialData.bankTransfer, enabled: false },
        }}
      />
    );

    expect(screen.getByText(/status: pendente/i)).toBeInTheDocument();
    expect(
      screen.getByText(/seus métodos de doação ainda constam como pendentes/i)
    ).toBeInTheDocument();
  });

  it('names each switch with its section and the visible state (WCAG 2.5.3)', async () => {
    const user = userEvent.setup();
    render(<FinancialSettingsForm initialData={mockFinancialData} />);

    const pix = screen.getByRole('switch', { name: 'Doação via Pix Simples Ativado' });
    expect(pix).toBeChecked();
    expect(
      screen.getByRole('switch', {
        name: 'Transferência Bancária (TED / DOC / Mesma Instituição) Ativado',
      })
    ).toBeChecked();

    await user.click(pix);

    expect(
      screen.getByRole('switch', { name: 'Doação via Pix Simples Desativado' })
    ).not.toBeChecked();
  });

  it('focuses the first invalid field when saving (WCAG 3.3.1)', async () => {
    const user = userEvent.setup();
    render(<FinancialSettingsForm initialData={mockFinancialData} />);

    const pixKey = screen.getByDisplayValue('missionario@email.com');
    await user.clear(pixKey);
    await user.click(screen.getByRole('button', { name: /salvar configurações/i }));

    await waitFor(() => expect(pixKey).toHaveFocus());
    expect(updateDonationSettingsAction).not.toHaveBeenCalled();
  });

  it('requires a 3-digit COMPE bank number when bank transfer is enabled', async () => {
    const user = userEvent.setup();
    render(<FinancialSettingsForm initialData={mockFinancialData} />);

    const bankNumberInput = screen.getByLabelText(/código do banco/i);
    await user.clear(bankNumberInput);
    await user.click(screen.getByRole('button', { name: /salvar configurações/i }));

    expect(await screen.findByText(/3 dígitos/i)).toBeInTheDocument();
    expect(updateDonationSettingsAction).not.toHaveBeenCalled();
  });

  it('opens supporter preview modal with masked CPF matching public view', async () => {
    const user = userEvent.setup();
    render(
      <FinancialSettingsForm initialData={mockFinancialData} missionaryName="Samuel Mendonça" />
    );

    await user.click(screen.getAllByRole('button', { name: /visualizar prévia/i })[0]);

    expect(screen.getByRole('heading', { name: /ofertar na missão/i })).toBeInTheDocument();
    expect(
      screen.getByText(
        /você está visualizando a experiência de oferta exatamente como seus apoiadores verão/i
      )
    ).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /transferência bancária/i }));
    expect(screen.getByText(/\*\*\*\.982\.247-\*\*/)).toBeInTheDocument();
    expect(screen.queryByText(VALID_CPF)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /fechar/i }));
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: /ofertar na missão/i })).not.toBeInTheDocument();
    });
  });

  it('configures PIX by key only: no QR Code upload or preview (ADR-0008)', () => {
    const { container } = render(<FinancialSettingsForm initialData={mockFinancialData} />);

    expect(screen.queryByText(/qr code/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/upload/i)).not.toBeInTheDocument();
    expect(container.querySelector('input[type="file"]')).toBeNull();
  });

  it('saves supporter message edits directly without prompting for password or envelope', async () => {
    const user = userEvent.setup();
    const handleSave = vi.fn();
    const updatedFinancial: FinancialConfigData = {
      ...mockFinancialData,
      supporterMessage: 'Nova mensagem de gratidão.',
    };
    vi.mocked(updateDonationSettingsAction).mockResolvedValueOnce({
      ok: true,
      data: { financial: updatedFinancial, revision: 6 },
    });

    render(
      <FinancialSettingsForm initialData={mockFinancialData} revision={5} onSave={handleSave} />
    );

    const messageInput = screen.getByLabelText(/mensagem de gratidão e direcionamento/i);
    await user.clear(messageInput);
    await user.type(messageInput, 'Nova mensagem de gratidão.');
    await user.click(screen.getByRole('button', { name: /salvar configurações/i }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => {
      expect(updateDonationSettingsAction).toHaveBeenCalledWith(null, {
        revision: 5,
        donationMessage: 'Nova mensagem de gratidão.',
      });
    });

    expect(handleSave).toHaveBeenCalledWith(updatedFinancial);
    expect(refreshMock).toHaveBeenCalled();
    expect(useFeedbackStore.getState().current).toMatchObject({
      message: 'Configurações financeiras salvas com sucesso!',
      severity: 'success',
    });

    // The next save carries the version this one produced.
    await user.type(messageInput, ' Amém.');
    await user.click(screen.getByRole('button', { name: /salvar configurações/i }));
    await waitFor(() =>
      expect(updateDonationSettingsAction).toHaveBeenLastCalledWith(null, {
        revision: 6,
        donationMessage: 'Nova mensagem de gratidão. Amém.',
      })
    );
  });

  it('prompts for currentPassword when PIX or bank transfer changes and seals secrets into encryptedEnvelope', async () => {
    const user = userEvent.setup();
    const updatedFinancial: FinancialConfigData = {
      ...mockFinancialData,
      pix: { enabled: true, keyType: 'email', key: '' },
    };
    vi.mocked(updateDonationSettingsAction).mockResolvedValueOnce({
      ok: true,
      data: { financial: updatedFinancial, revision: 6 },
    });

    render(<FinancialSettingsForm initialData={mockFinancialData} />);

    const pixKeyInput = screen.getByLabelText('Chave Pix');
    await user.clear(pixKeyInput);
    await user.type(pixKeyInput, 'nova@missao.org');
    await user.click(screen.getByRole('button', { name: /salvar configurações/i }));

    // Confirmation dialog opens
    const dialog = await screen.findByRole('dialog', { name: /confirmar alteração financeira/i });
    expect(updateDonationSettingsAction).not.toHaveBeenCalled();

    // Empty password shows inline validation
    await user.click(within(dialog).getByRole('button', { name: /confirmar e salvar/i }));
    expect(within(dialog).getByText(/informe sua senha atual para confirmar/i)).toBeInTheDocument();

    // Enter password and confirm
    await user.type(within(dialog).getByLabelText(/senha atual/i), 'MinhaSenha@123');
    await user.click(within(dialog).getByRole('button', { name: /confirmar e salvar/i }));

    await waitFor(() => {
      expect(updateDonationSettingsAction).toHaveBeenCalledTimes(1);
    });

    const sent = vi.mocked(updateDonationSettingsAction).mock.calls[0][1] as Record<
      string,
      unknown
    >;
    expect(sent.currentPassword).toBeUndefined();
    expect(sent.pix).toBeUndefined();
    expect(sent.bankTransfer).toBeUndefined();
    expect(typeof sent.encryptedEnvelope).toBe('string');

    const unsealed = await envelopeHelper!.unseal(
      String(sent.encryptedEnvelope),
      'missionary.donation_settings.update'
    );
    // Only what changed: the bank transfer and the message stay out.
    expect(sent).not.toHaveProperty('donationMessage');
    expect(unsealed).toEqual({
      currentPassword: 'MinhaSenha@123',
      pix: { keyType: 'EMAIL', key: 'nova@missao.org' },
    });

    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: /confirmar alteração financeira/i })
      ).not.toBeInTheDocument();
    });
  });

  it('keeps the dialog open on a wrong password, with the field empty and focused', async () => {
    const user = userEvent.setup();
    vi.mocked(updateDonationSettingsAction).mockResolvedValueOnce({
      ok: false,
      status: 400,
      message: 'Senha atual incorreta.',
      fieldErrors: { currentPassword: 'Senha atual incorreta.' },
    });

    render(<FinancialSettingsForm initialData={mockFinancialData} />);

    const pixKeyInput = screen.getByLabelText('Chave Pix');
    await user.clear(pixKeyInput);
    await user.type(pixKeyInput, 'outra@missao.org');
    await user.click(screen.getByRole('button', { name: /salvar configurações/i }));

    const dialog = await screen.findByRole('dialog', { name: /confirmar alteração financeira/i });
    await user.type(within(dialog).getByLabelText(/senha atual/i), 'SenhaErrada');
    await user.click(within(dialog).getByRole('button', { name: /confirmar e salvar/i }));

    expect(await within(dialog).findByText('Senha atual incorreta.')).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/senha atual/i)).toHaveValue('');
    expect(within(dialog).getByLabelText(/senha atual/i)).toHaveFocus();
  });

  it('on a stale screen, saves nothing, forgets the password and asks to load again', async () => {
    const message =
      'Os dados de doação mudaram desde que você abriu esta tela. Revise os dados atuais e salve de novo.';
    vi.mocked(updateDonationSettingsAction).mockResolvedValueOnce({
      ok: false,
      status: 409,
      code: 'E_DONATION_SETTINGS_STALE',
      message,
    });
    const onStale = vi.fn();
    const user = userEvent.setup();
    render(<FinancialSettingsForm initialData={mockFinancialData} onStale={onStale} />);

    await user.type(screen.getByLabelText('Chave Pix'), '.br');
    await user.click(screen.getByRole('button', { name: /salvar configurações/i }));
    const dialog = await screen.findByRole('dialog', { name: /confirmar alteração financeira/i });
    await user.type(within(dialog).getByLabelText(/senha atual/i), 'MinhaSenha@123');
    await user.click(within(dialog).getByRole('button', { name: /confirmar e salvar/i }));

    await waitFor(() => expect(onStale).toHaveBeenCalledWith(message));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(updateDonationSettingsAction).toHaveBeenCalledTimes(1);
  });

  it('opens focused on the reason when it was loaded again', () => {
    render(<FinancialSettingsForm initialData={mockFinancialData} notice="Revise os dados." />);

    expect(screen.getByText('Revise os dados.').closest('[role="alert"]')).toHaveFocus();
  });

  it('maps backend 422 field errors onto the matching form input and closes the password dialog', async () => {
    const user = userEvent.setup();
    vi.mocked(updateDonationSettingsAction).mockResolvedValueOnce({
      ok: false,
      status: 422,
      message: 'Dados inválidos.',
      fieldErrors: { pixKey: 'Chave Pix rejeitada pelo servidor.' },
    });

    render(<FinancialSettingsForm initialData={mockFinancialData} />);

    const pixKeyInput = screen.getByLabelText('Chave Pix');
    await user.clear(pixKeyInput);
    await user.type(pixKeyInput, 'outra@missao.org');
    await user.click(screen.getByRole('button', { name: /salvar configurações/i }));

    const dialog = await screen.findByRole('dialog', { name: /confirmar alteração financeira/i });
    await user.type(within(dialog).getByLabelText(/senha atual/i), 'MinhaSenha@123');
    await user.click(within(dialog).getByRole('button', { name: /confirmar e salvar/i }));

    expect(await screen.findByText('Chave Pix rejeitada pelo servidor.')).toBeInTheDocument();
    await waitFor(() => expect(pixKeyInput).toHaveFocus());
  });

  it('marks the bank transfer as incomplete until all required fields (including bankNumber) are filled', async () => {
    const user = userEvent.setup();
    render(
      <FinancialSettingsForm
        initialData={{
          ...mockFinancialData,
          bankTransfer: { ...mockFinancialData.bankTransfer, bankNumber: '' },
        }}
      />
    );

    expect(screen.getByText('Incompleto')).toBeInTheDocument();

    const bankSwitch = screen.getByRole('switch', {
      name: 'Transferência Bancária (TED / DOC / Mesma Instituição) Ativado',
    });
    await user.click(bankSwitch);

    expect(bankSwitch).not.toBeChecked();
    expect(screen.queryByText('Incompleto')).not.toBeInTheDocument();
  });

  it.each([
    ['CPF', '000.000.000-00'],
    ['CNPJ', '00.000.000/0001-00'],
    ['Telefone / Celular', '+55 (11) 99999-9999'],
    ['Chave Aleatória', 'Chave aleatória EVP'],
    ['E-mail', 'exemplo@email.com'],
  ])('suggests the format of a %s Pix key', async (keyType, placeholder) => {
    const user = userEvent.setup();
    render(<FinancialSettingsForm initialData={mockFinancialData} />);

    await user.click(screen.getByRole('combobox', { name: 'Tipo de Chave Pix' }));
    await user.click(within(screen.getByRole('listbox')).getByRole('option', { name: keyType }));

    expect(screen.getByLabelText('Chave Pix')).toHaveAttribute('placeholder', placeholder);
  });

  it('shows the wait on the save button when the API is limited, without resending', async () => {
    vi.mocked(updateDonationSettingsAction).mockResolvedValueOnce({
      ok: false,
      status: 503,
      message: 'Serviço temporariamente indisponível.',
      code: 'E_AUTH_UNAVAILABLE',
      retryAfterSeconds: 1,
    });
    const user = userEvent.setup();
    render(
      <FinancialSettingsForm initialData={mockFinancialData} missionaryName="Samuel Mendonça" />
    );

    const message = screen.getByLabelText(/mensagem/i);
    await user.clear(message);
    await user.type(message, 'Nova mensagem.');
    await user.click(screen.getByRole('button', { name: /salvar configurações/i }));

    await expectWaitThenRetry(/salvar configurações/i, vi.mocked(updateDonationSettingsAction));
  });
});
