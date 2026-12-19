import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import FinancialSettingsForm from './FinancialSettingsForm';
import type { FinancialConfigData } from '@/types/profile';
import { useFeedbackStore } from '@/stores/feedbackStore';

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
    holderDocument: '123.456.789-00',
  },
};

describe('FinancialSettingsForm Component', () => {
  beforeEach(() => {
    useFeedbackStore.setState({ current: null });
    // Mock URL.createObjectURL for file uploads
    globalThis.URL.createObjectURL = vi.fn(() => 'blob:mock-url');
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
    expect(screen.queryByRole('button', { name: /desfazer alteração/i })).not.toBeInTheDocument();
    expect(screen.getByDisplayValue('missionario@email.com')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Banco do Brasil')).toBeInTheDocument();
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

  it('shows pending status when all donation methods are disabled', async () => {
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
    await user.click(screen.getAllByRole('button', { name: /salvar/i })[0]);

    await waitFor(() => expect(pixKey).toHaveFocus());
  });

  it('opens and closes supporter preview modal', async () => {
    const user = userEvent.setup();
    render(<FinancialSettingsForm initialData={mockFinancialData} />);

    const previewButtons = screen.getAllByRole('button', { name: /visualizar prévia/i });
    await user.click(previewButtons[0]);

    // Modal opens
    expect(screen.getByRole('heading', { name: /ofertar na missão/i })).toBeInTheDocument();
    expect(
      screen.getByText(
        /você está visualizando a experiência de oferta exatamente como seus apoiadores verão/i
      )
    ).toBeInTheDocument();

    // Close modal
    const closeBtn = screen.getByRole('button', { name: /fechar/i });
    await user.click(closeBtn);

    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: /ofertar na missão/i })).not.toBeInTheDocument();
    });
  });

  it('configures PIX by key only: no QR Code upload or preview (ADR-0008)', () => {
    const { container } = render(<FinancialSettingsForm initialData={mockFinancialData} />);

    expect(screen.queryByText(/qr code/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/upload/i)).not.toBeInTheDocument();
    expect(container.querySelector('input[type="file"]')).toBeNull();
    expect(screen.getByText('Transferência instantânea pela chave Pix.')).toBeInTheDocument();
  });

  it('saves the PIX key without any QR Code field', async () => {
    const user = userEvent.setup();
    const handleSave = vi.fn();

    render(<FinancialSettingsForm initialData={mockFinancialData} onSave={handleSave} />);

    // Submit form
    const saveBtn = screen.getByRole('button', { name: /salvar configurações/i });
    await user.click(saveBtn);

    expect(handleSave).toHaveBeenCalledTimes(1);
    expect(handleSave).toHaveBeenCalledWith(
      expect.objectContaining({
        pix: { enabled: true, key: 'missionario@email.com', keyType: 'email' },
      })
    );

    expect(useFeedbackStore.getState().current).toMatchObject({
      message: 'Configurações financeiras salvas com sucesso!',
      severity: 'success',
    });
  });
  it('starts from the defaults with the bank transfer off and saves an empty bank number', async () => {
    const user = userEvent.setup();
    const handleSave = vi.fn();
    render(<FinancialSettingsForm onSave={handleSave} />);

    expect(
      screen.getByRole('switch', {
        name: 'Transferência Bancária (TED / DOC / Mesma Instituição) Desativado',
      })
    ).not.toBeChecked();
    expect(screen.getByLabelText('Chave Pix')).toHaveValue('');

    await user.type(screen.getByLabelText('Chave Pix'), 'eu@email.com');
    await user.click(screen.getByRole('button', { name: /salvar configurações/i }));

    expect(handleSave).toHaveBeenCalledWith(
      expect.objectContaining({
        pix: { enabled: true, key: 'eu@email.com', keyType: 'email' },
        bankTransfer: expect.objectContaining({ enabled: false, bankNumber: '' }),
      })
    );
  });

  it('marks the bank transfer as incomplete until its data is filled, and off when disabled', async () => {
    const user = userEvent.setup();
    render(
      <FinancialSettingsForm
        initialData={{
          ...mockFinancialData,
          bankTransfer: { ...mockFinancialData.bankTransfer, bankNumber: '', holderName: '' },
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
    expect(
      screen.getByRole('switch', {
        name: 'Transferência Bancária (TED / DOC / Mesma Instituição) Desativado',
      })
    ).toBe(bankSwitch);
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

  it('opens the supporter preview from the button next to the save action', async () => {
    const user = userEvent.setup();
    render(<FinancialSettingsForm initialData={mockFinancialData} />);

    await user.click(screen.getByRole('button', { name: 'Visualizar Prévia' }));

    expect(screen.getByRole('heading', { name: /ofertar na missão/i })).toBeInTheDocument();
  });
});
