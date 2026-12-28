import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, it, expect } from 'vitest';
import { useMissionaryRegisterStore } from '@/stores/missionaryRegisterStore';
import MissionariesStep1 from './MissionariesStep1';
import { MissionaryRegisterWizardProvider } from '@/components/register/missionaries/MissionaryRegisterWizardContext';

function renderStep() {
  return render(
    <MissionaryRegisterWizardProvider>
      <MissionariesStep1 />
    </MissionaryRegisterWizardProvider>
  );
}

const setStepErrors = (stepErrors: Record<string, string>) =>
  useMissionaryRegisterStore.setState({ stepErrors });

describe('MissionariesStep1 component', () => {
  afterEach(() => useMissionaryRegisterStore.getState().reset());

  it('renders all personal fields including email and submit button', () => {
    renderStep();

    expect(screen.getByText('Dados pessoais')).toBeInTheDocument();
    expect(screen.getByLabelText(/nome completo/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^e-mail/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/confirmar e-mail/i)).toBeRequired();
    expect(screen.getByLabelText(/data de nascimento/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/cpf ou passaporte/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /continuar/i })).toBeInTheDocument();
  });

  it('lists every error in a focused summary when continuing with empty fields', async () => {
    const user = userEvent.setup();
    renderStep();

    await user.click(screen.getByRole('button', { name: /continuar/i }));

    const summary = await screen.findByRole('alert');
    expect(summary).toHaveFocus();
    expect(summary).toHaveTextContent('Corrija 7 campos para continuar');
    expect(
      within(summary).getByText(/nome completo: informe seu nome completo/i)
    ).toBeInTheDocument();
    expect(within(summary).getByText(/^e-mail: informe seu e-mail/i)).toBeInTheDocument();
    expect(
      within(summary).getByText(/cpf ou passaporte: informe cpf ou passaporte/i)
    ).toBeInTheDocument();
    // The message also stays next to its field.
    expect(screen.getAllByText(/informe seu nome completo/i)).toHaveLength(2);
  });

  it('describes a birth date error next to the field and lets the browser fill it', async () => {
    const user = userEvent.setup();
    renderStep();

    await user.click(screen.getByRole('button', { name: /continuar/i }));

    const birthDate = screen.getByRole('textbox', { name: /data de nascimento/i });
    expect(birthDate).toHaveAttribute('autocomplete', 'bday');
    expect(birthDate).toHaveAttribute('aria-invalid', 'true');
    expect(birthDate).toHaveAccessibleDescription(/informe sua data de nascimento/i);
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
      'Etapa 1 de 3: Dados pessoais'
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

  it('shows a taken CPF on the document field and leaves the step 2 errors for later', async () => {
    setStepErrors({
      document: 'Este CPF já está cadastrado.',
      missionaryAgency: 'Agência missionária informada não existe',
    });
    renderStep();

    const summary = await screen.findByRole('alert');
    expect(summary).toHaveFocus();
    expect(summary).toHaveTextContent('CPF ou passaporte: Este CPF já está cadastrado.');
    expect(summary).not.toHaveTextContent(/agência/i);
    const document = screen.getByRole('textbox', { name: /cpf ou passaporte/i });
    expect(document).toHaveAttribute('aria-invalid', 'true');
    expect(document).toHaveAccessibleDescription(/Este CPF já está cadastrado\./);
  });

  it('masks the birth date and document and moves on with valid personal data', async () => {
    const user = userEvent.setup();
    renderStep();

    await user.type(screen.getByRole('textbox', { name: /nome completo/i }), 'Ana Souza');
    await user.type(screen.getByRole('textbox', { name: /^e-mail/i }), 'ana@missao.org');
    await user.type(screen.getByRole('textbox', { name: /confirmar e-mail/i }), 'ana@missao.org');
    const birthDate = screen.getByRole('textbox', { name: /data de nascimento/i });
    await user.type(birthDate, '15031990');
    expect(birthDate).toHaveValue('15/03/1990');
    await user.click(screen.getByRole('radio', { name: /feminino/i }));
    const document = screen.getByRole('textbox', { name: /cpf ou passaporte/i });
    await user.type(document, 'ab1234567');
    expect(document).toHaveValue('AB1234567');
    await user.type(screen.getByLabelText(/^telefone/i), '11987654321');

    await user.click(screen.getByRole('button', { name: /continuar/i }));

    await waitFor(() => expect(useMissionaryRegisterStore.getState().step).toBe(2));
    // The confirmation only guards against typos: never kept, in memory or storage.
    expect(useMissionaryRegisterStore.getState().formData).not.toHaveProperty('confirmEmail');
    expect(useMissionaryRegisterStore.getState().formData).toMatchObject({
      fullName: 'Ana Souza',
      email: 'ana@missao.org',
      birthDate: '15/03/1990',
      gender: 'feminino',
      document: 'AB1234567',
    });
  });
});
