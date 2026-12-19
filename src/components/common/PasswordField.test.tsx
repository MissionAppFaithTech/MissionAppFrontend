import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import PasswordField from './PasswordField';

function Harness(props: Partial<React.ComponentProps<typeof PasswordField>>) {
  const [value, setValue] = useState('');
  return (
    <PasswordField
      id="current"
      label="Senha Atual"
      toggleName="senha atual"
      value={value}
      onChange={setValue}
      autoComplete="current-password"
      {...props}
    />
  );
}

describe('PasswordField', () => {
  it('is a labelled, required password input that hides what is typed', async () => {
    render(<Harness required />);
    const input = screen.getByLabelText(/Senha Atual/);

    expect(input).toHaveAttribute('type', 'password');
    expect(input).toHaveAttribute('autocomplete', 'current-password');
    expect(input).toBeRequired();
    await userEvent.type(input, 'segredo');
    expect(input).toHaveValue('segredo');
  });

  it('shows and hides the password with a named, pressed-state toggle', async () => {
    render(<Harness />);
    const input = screen.getByLabelText('Senha Atual');
    const toggle = screen.getByRole('button', { name: 'Exibir senha atual' });

    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(toggle);
    expect(input).toHaveAttribute('type', 'text');
    const hide = screen.getByRole('button', { name: 'Ocultar senha atual' });
    expect(hide).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(hide);
    expect(input).toHaveAttribute('type', 'password');
  });

  it('marks the error on the input and links its message', () => {
    render(<Harness error="Informe a senha atual." />);
    const input = screen.getByLabelText('Senha Atual');

    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Informe a senha atual.');
  });

  it('links extra help, such as the password requirements, to the input', () => {
    render(
      <>
        <Harness describedBy="reqs" />
        <p id="reqs">Pelo menos 8 caracteres</p>
      </>
    );
    expect(screen.getByLabelText('Senha Atual')).toHaveAccessibleDescription(
      'Pelo menos 8 caracteres'
    );
  });

  it('keeps a 44px touch target on the toggle', () => {
    render(<Harness />);
    const toggle = screen.getByRole('button', { name: 'Exibir senha atual' });
    expect(getComputedStyle(toggle).minWidth).toBe('44px');
    expect(getComputedStyle(toggle).minHeight).toBe('44px');
  });
});
