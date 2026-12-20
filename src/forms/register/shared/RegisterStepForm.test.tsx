import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { renderInColorScheme } from '@/test/colorScheme';
import RegisterStepForm from './RegisterStepForm';

describe('RegisterStepForm', () => {
  it('renders section title and continue action', () => {
    render(
      <RegisterStepForm onSubmit={(event) => event.preventDefault()} sectionTitle="Dados pessoais">
        <input aria-label="Campo de teste" />
      </RegisterStepForm>
    );

    expect(screen.getByText('Dados pessoais')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /continuar/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /voltar/i })).not.toBeInTheDocument();
  });

  it('calls onBack when Voltar is clicked', async () => {
    const user = userEvent.setup();
    const handleBack = vi.fn();

    render(
      <RegisterStepForm
        onSubmit={(event) => event.preventDefault()}
        onBack={handleBack}
        submitLabel="Finalizar cadastro"
      >
        <input aria-label="Campo de teste" />
      </RegisterStepForm>
    );

    await user.click(screen.getByRole('button', { name: /voltar/i }));
    expect(handleBack).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: /finalizar cadastro/i })).toBeInTheDocument();
  });

  it('uses the same border radius for Voltar and the submit action', () => {
    render(
      <RegisterStepForm onSubmit={(event) => event.preventDefault()} onBack={() => undefined}>
        <input aria-label="Campo de teste" />
      </RegisterStepForm>
    );

    const back = screen.getByRole('button', { name: /voltar/i });
    const next = screen.getByRole('button', { name: /continuar/i });

    expect(getComputedStyle(back).borderRadius).toBe(getComputedStyle(next).borderRadius);
  });

  it('keeps the submit action as a loading CTA instead of a blank disabled button', () => {
    // Under the app theme, which defines the palette CSS variables the fill resolves from.
    renderInColorScheme(
      <RegisterStepForm
        onSubmit={(event) => event.preventDefault()}
        onBack={() => undefined}
        submitLabel="Finalizar cadastro"
        submittingLabel="Finalizando..."
        isSubmitting
      >
        <input aria-label="Campo de teste" />
      </RegisterStepForm>,
      'light'
    );

    const submit = screen.getByRole('button', { name: /finalizando/i });
    expect(submit).toHaveClass('MuiButton-loading');
    expect(submit).not.toHaveTextContent(/^$/);
    expect(getComputedStyle(submit).getPropertyValue('--pill-bg').trim()).not.toBe('');
  });

  it('lists only errors with a message and names unknown fields by their key', async () => {
    const user = userEvent.setup();
    render(
      <RegisterStepForm
        onSubmit={(event) => event.preventDefault()}
        submitCount={1}
        errors={{
          email: { message: 'Informe seu e-mail' },
          gender: { message: '' },
          extraField: { message: 'Valor inválido' },
        }}
      >
        <input name="extraField" aria-label="Campo extra" />
      </RegisterStepForm>
    );

    const summary = screen.getByRole('alert');
    expect(summary).toHaveTextContent('Corrija 2 campos para continuar');
    expect(summary).not.toHaveTextContent(/gênero/i);

    await user.click(screen.getByRole('button', { name: 'extraField: Valor inválido' }));
    expect(screen.getByRole('textbox', { name: 'Campo extra' })).toHaveFocus();
  });
});
