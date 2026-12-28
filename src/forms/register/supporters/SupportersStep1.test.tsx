import { screen, waitFor, within } from '@testing-library/react';
import { renderWithQuery } from '@/test/query';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { useSupporterRegisterStore } from '@/stores/supporterRegisterStore';
import SupportersStep1 from './SupportersStep1';
import { SupporterRegisterWizardProvider } from '@/components/register/supporters/SupporterRegisterWizardContext';

vi.mock('@/services/catalog.service', () => ({
  searchCatalog: vi
    .fn()
    .mockResolvedValue({ items: [{ id: 'church-1', name: 'Igreja Batista' }], hasMore: false }),
}));

function renderStep() {
  return renderWithQuery(
    <SupporterRegisterWizardProvider>
      <SupportersStep1 />
    </SupporterRegisterWizardProvider>
  );
}

const setStepErrors = (stepErrors: Record<string, string>) =>
  useSupporterRegisterStore.setState({ stepErrors });

describe('SupportersStep1 component', () => {
  afterEach(() => useSupporterRegisterStore.getState().reset());

  it('describes a birth date error next to the field and lets the browser fill it', async () => {
    const user = userEvent.setup();
    renderStep();

    await user.click(screen.getByRole('button', { name: /continuar/i }));

    const birthDate = screen.getByRole('textbox', { name: /data de nascimento/i });
    expect(birthDate).toHaveAttribute('autocomplete', 'bday');
    expect(birthDate).toHaveAttribute('aria-invalid', 'true');
    expect(birthDate).toHaveAccessibleDescription(/informe sua data de nascimento/i);
  });

  it('renders all personal fields including email and submit button', () => {
    renderWithQuery(
      <SupporterRegisterWizardProvider>
        <SupportersStep1 />
      </SupporterRegisterWizardProvider>
    );

    expect(screen.getByText('Dados pessoais')).toBeInTheDocument();
    expect(screen.getByLabelText(/nome completo/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^e-mail/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/confirmar e-mail/i)).toBeRequired();
    expect(screen.getByLabelText(/data de nascimento/i)).toBeInTheDocument();
    expect(screen.getByText('Gênero')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /continuar/i })).toBeInTheDocument();
  });

  it('lists every error in a focused summary when continuing with empty fields', async () => {
    const user = userEvent.setup();
    renderStep();

    await user.click(screen.getByRole('button', { name: /continuar/i }));

    const summary = await screen.findByRole('alert');
    expect(summary).toHaveFocus();
    expect(summary).toHaveTextContent('Corrija 6 campos para continuar');
    expect(
      within(summary).getByText(/nome completo: informe seu nome completo/i)
    ).toBeInTheDocument();
    expect(within(summary).getByText(/^e-mail: informe seu e-mail/i)).toBeInTheDocument();
    // The message also stays next to its field.
    expect(screen.getAllByText(/informe seu nome completo/i)).toHaveLength(2);
  });

  it('a summary item takes the user to its field', async () => {
    const user = userEvent.setup();
    renderStep();

    await user.click(screen.getByRole('button', { name: /continuar/i }));
    await user.click(
      within(await screen.findByRole('alert')).getByRole('button', { name: /^e-mail:/i })
    );

    expect(screen.getByRole('textbox', { name: /^e-mail/i })).toHaveFocus();
  });

  it('checks a field when the user leaves it, before the end of the step', async () => {
    const user = userEvent.setup();
    renderStep();

    await user.click(screen.getByRole('textbox', { name: /nome completo/i }));
    await user.tab();

    expect(await screen.findByText(/informe seu nome completo/i)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /nome completo/i })).toHaveAttribute(
      'aria-invalid',
      'true'
    );
    // Fields never visited stay quiet, and there is no summary before continuing.
    expect(screen.queryByText(/informe seu e-mail/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('waits for the user to leave the e-mail field before checking its format', async () => {
    const user = userEvent.setup();
    renderStep();

    const email = screen.getByRole('textbox', { name: /^e-mail/i });
    await user.type(email, 'email-sem-arroba');
    expect(screen.queryByText(/inclua um @ no e-mail/i)).not.toBeInTheDocument();

    await user.tab();
    expect(await screen.findByText(/inclua um @ no e-mail/i)).toBeInTheDocument();

    // Once shown, the error clears as soon as the value is fixed.
    await user.clear(email);
    await user.type(email, 'ana@example.com');
    await waitFor(() =>
      expect(screen.queryByText(/inclua um @ no e-mail/i)).not.toBeInTheDocument()
    );
  });

  it('compares the two e-mails when the person leaves them, and again when the first is fixed', async () => {
    const user = userEvent.setup();
    renderStep();
    const email = screen.getByRole('textbox', { name: /^e-mail/i });
    const confirmation = screen.getByRole('textbox', { name: /confirmar e-mail/i });

    await user.type(email, 'ana@missao.og');
    await user.type(confirmation, 'Ana@Missao.org');
    expect(screen.queryByText('Os e-mails precisam ser iguais')).not.toBeInTheDocument();
    await user.tab();
    await waitFor(() =>
      expect(confirmation).toHaveAccessibleDescription('Os e-mails precisam ser iguais')
    );

    // The typo was in the first field: fixing it there is enough, whatever the capitals.
    await user.clear(email);
    await user.type(email, 'ana@missao.org');
    await user.tab();
    await waitFor(() => expect(confirmation).not.toHaveAttribute('aria-invalid', 'true'));
  });

  it('marks the required fields and announces the step position', () => {
    renderStep();

    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(
      'Etapa 1 de 2: Dados pessoais'
    );
    expect(screen.getByText(/são obrigatórios/i)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /nome completo/i })).toBeRequired();
    expect(screen.getByRole('textbox', { name: /^e-mail/i })).toBeRequired();
    expect(screen.getByRole('textbox', { name: /^e-mail/i })).toHaveAttribute(
      'autocomplete',
      'email'
    );
    expect(screen.getByRole('radiogroup', { name: /gênero/i })).toHaveAttribute(
      'aria-required',
      'true'
    );
  });

  it('shows the errors the API sent back for this step and focuses them', async () => {
    setStepErrors({ email: 'Este e-mail já está em uso' });
    renderStep();

    const summary = await screen.findByRole('alert');
    expect(summary).toHaveFocus();
    expect(summary).toHaveTextContent('E-mail: Este e-mail já está em uso');
    expect(screen.getByRole('textbox', { name: /^e-mail/i })).toHaveAccessibleDescription(
      'Este e-mail já está em uso'
    );
  });

  it('searches the faith community on the server and picks it', async () => {
    const user = userEvent.setup();
    renderStep();

    const field = screen.getByRole('combobox', { name: /comunidade de fé/i });
    await user.type(field, 'igreja');
    // The search is debounced: allow for a busy machine (coverage, parallel workers).
    await user.click(
      await screen.findByRole('option', { name: 'Igreja Batista' }, { timeout: 5000 })
    );

    expect(field).toHaveValue('Igreja Batista');
  });

  it('opens the church modal from "+ Adicionar" with the typed name', async () => {
    const user = userEvent.setup();
    renderWithQuery(
      <SupporterRegisterWizardProvider>
        <SupportersStep1 />
      </SupporterRegisterWizardProvider>
    );

    await user.type(screen.getByRole('combobox', { name: /comunidade de fé/i }), 'Igreja Nova');
    await user.click(await screen.findByRole('option', { name: /adicionar comunidade de fé/i }));

    expect(
      await screen.findByRole('heading', { name: /cadastrar comunidade de fé/i })
    ).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /^nome$/i })).toHaveValue('Igreja Nova');
    expect(screen.getByRole('textbox', { name: /nome do pastor/i })).toBeInTheDocument();
  });

  it('masks the birth date and moves on with valid personal data and a picked church', async () => {
    const user = userEvent.setup();
    renderStep();

    await user.type(screen.getByRole('textbox', { name: /nome completo/i }), 'Maria da Silva');
    await user.type(screen.getByRole('textbox', { name: /^e-mail/i }), 'maria@igreja.org');
    await user.type(screen.getByRole('textbox', { name: /confirmar e-mail/i }), 'maria@igreja.org');
    const birthDate = screen.getByRole('textbox', { name: /data de nascimento/i });
    await user.type(birthDate, '01021985');
    expect(birthDate).toHaveValue('01/02/1985');
    await user.click(screen.getByRole('radio', { name: /feminino/i }));
    await user.type(screen.getByLabelText(/^telefone/i), '11987654321');
    await user.type(screen.getByRole('combobox', { name: /comunidade de fé/i }), 'igreja');
    await user.click(
      await screen.findByRole('option', { name: 'Igreja Batista' }, { timeout: 5000 })
    );

    await user.click(screen.getByRole('button', { name: /continuar/i }));

    await waitFor(() => expect(useSupporterRegisterStore.getState().step).toBe(2));
    // The confirmation only guards against typos: never kept, in memory or storage.
    expect(useSupporterRegisterStore.getState().formData).not.toHaveProperty('confirmEmail');
    expect(useSupporterRegisterStore.getState().formData).toMatchObject({
      fullName: 'Maria da Silva',
      email: 'maria@igreja.org',
      birthDate: '01/02/1985',
      gender: 'feminino',
      faithCommunity: 'church-1',
      faithCommunityName: 'Igreja Batista',
    });
  });

  it('clears a picked church', async () => {
    const user = userEvent.setup();
    renderStep();

    const field = screen.getByRole('combobox', { name: /comunidade de fé/i });
    await user.type(field, 'igreja');
    await user.click(
      await screen.findByRole('option', { name: 'Igreja Batista' }, { timeout: 5000 })
    );
    await user.click(screen.getByRole('button', { name: 'Limpar' }));

    expect(field).toHaveValue('');
    await user.tab();
    expect(field).not.toHaveAttribute('aria-invalid', 'true');
  });

  it('keeps a church registered in the modal and drops an empty one on cancel', async () => {
    const user = userEvent.setup();
    renderStep();
    const field = screen.getByRole('combobox', { name: /comunidade de fé/i });

    // Without a typed name the modal opens empty; cancelling it keeps nothing.
    await user.click(field);
    await user.click(await screen.findByRole('option', { name: /adicionar comunidade de fé/i }));
    let dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('textbox', { name: /^nome$/i })).toHaveValue('');
    await user.click(within(dialog).getByRole('button', { name: /cancelar/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(field).toHaveValue('');

    await user.type(field, 'Igreja Nova');
    await user.click(await screen.findByRole('option', { name: /adicionar comunidade de fé/i }));
    dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByRole('textbox', { name: /^país/i }), 'Brasil');
    await user.type(within(dialog).getByRole('textbox', { name: /^estado/i }), 'RJ');
    await user.type(within(dialog).getByRole('textbox', { name: /^cidade/i }), 'Niterói');
    await user.type(within(dialog).getByRole('textbox', { name: /nome do pastor/i }), 'Pr. Ana');
    await user.type(
      within(dialog).getByRole('textbox', { name: /telefone da igreja/i }),
      '2134567890'
    );
    await user.type(
      within(dialog).getByRole('textbox', { name: /telefone do pastor/i }),
      '21987654321'
    );
    await user.click(within(dialog).getByRole('button', { name: /^salvar$/i }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(field).toHaveValue('Igreja Nova');
    expect(
      screen.getByRole('button', { name: 'Editar cadastro de Igreja Nova' })
    ).toBeInTheDocument();
  });
});
