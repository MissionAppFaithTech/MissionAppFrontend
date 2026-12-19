import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, it, expect, vi } from 'vitest';
import PhoneField, { isValidInternationalPhone, withDialCode } from './PhoneField';

/** Lets a test hold the interactive field in its loading state (prerendered shell). */
const phoneLib = vi.hoisted(() => ({ suspend: false }));

vi.mock('react-international-phone', async () => {
  const actual = await vi.importActual<typeof import('react-international-phone')>(
    'react-international-phone'
  );
  return {
    ...actual,
    usePhoneInput: (...args: Parameters<typeof actual.usePhoneInput>) => {
      if (phoneLib.suspend) throw new Promise<never>(() => {});
      return actual.usePhoneInput(...args);
    },
  };
});

afterEach(() => {
  phoneLib.suspend = false;
});

describe('PhoneField', () => {
  it('shows an asterisk when the phone is required', () => {
    render(<PhoneField required value="" onChange={vi.fn()} />);

    const input = screen.getByRole('textbox', { name: /^telefone/i });
    expect(input).toHaveAttribute('aria-required', 'true');
    expect((input as HTMLInputElement).labels?.[0]).toHaveTextContent('*');
  });

  it('associates the visible label with the phone input', () => {
    render(<PhoneField value="" onChange={vi.fn()} />);

    expect(screen.getByLabelText(/^telefone$/i)).toBeInTheDocument();
  });

  it('links the validation message to the input without relying on color alone', () => {
    render(<PhoneField value="" onChange={vi.fn()} error helperText="Informe seu telefone" />);

    const input = screen.getByLabelText(/^telefone$/i);
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription(/informe seu telefone/i);
    expect(screen.getByText(/informe seu telefone/i)).toBeInTheDocument();
  });

  it("fills the user's own number by default and can opt out for someone else's", () => {
    const { rerender } = render(<PhoneField value="" onChange={() => {}} label="Telefone" />);
    expect(screen.getByLabelText('Telefone')).toHaveAttribute('autocomplete', 'tel');

    rerender(
      <PhoneField value="" onChange={() => {}} label="Telefone da igreja" autoComplete="off" />
    );
    expect(screen.getByLabelText('Telefone da igreja')).toHaveAttribute('autocomplete', 'off');
  });

  it('names the country selector for assistive tech', () => {
    render(<PhoneField value="" onChange={vi.fn()} />);

    expect(screen.getByRole('combobox', { name: /país do telefone/i })).toBeInTheDocument();
  });

  it('associates an external Typography label when hideLabel is set', () => {
    render(
      <>
        <label htmlFor="publicPhone">Telefone:</label>
        <PhoneField id="publicPhone" hideLabel size="small" value="" onChange={vi.fn()} />
      </>
    );

    expect(screen.getByLabelText(/^telefone:$/i)).toBeInTheDocument();
    expect(screen.queryByText(/^telefone$/i)).not.toBeInTheDocument();
  });

  it('notifies the parent when the number is typed', async () => {
    const user = userEvent.setup();
    const handleChange = vi.fn();

    render(<PhoneField value="" onChange={handleChange} />);
    await user.type(screen.getByLabelText(/^telefone$/i), '11987654321');

    expect(handleChange).toHaveBeenCalled();
  });

  it('treats a pasted or autofilled number without "+" as national (not +21…)', () => {
    const onChange = vi.fn();
    render(<PhoneField value="" onChange={onChange} />);

    fireEvent.change(screen.getByLabelText(/^telefone$/i), { target: { value: '21987654321' } });

    expect(onChange).toHaveBeenLastCalledWith('+5521987654321');
  });
});

describe('PhoneField values and country', () => {
  it('shows a saved number formatted for its country', () => {
    render(<PhoneField value="+5521987654321" onChange={vi.fn()} />);

    expect(screen.getByLabelText(/^telefone$/i)).toHaveValue('+55 (21) 98765-4321');
  });

  it('shows the placeholder when the value is only the country code', () => {
    render(<PhoneField value="+55" onChange={vi.fn()} />);

    const input = screen.getByLabelText(/^telefone$/i);
    expect(input).toHaveAttribute('placeholder', '(11) 98765-4321');
    expect(input).not.toHaveValue('+55');
  });

  it('switches the country from the selector and reports the new dial code', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<PhoneField value="" onChange={onChange} />);

    await user.click(screen.getByRole('combobox', { name: /país do telefone: brazil/i }));
    const list = screen.getByRole('listbox');
    await user.click(within(list).getByRole('option', { name: /portugal/i }));

    expect(
      screen.getByRole('combobox', { name: /país do telefone: portugal/i })
    ).toBeInTheDocument();
    expect(onChange).toHaveBeenLastCalledWith('+351');
  });
});

describe('PhoneField loading placeholder', () => {
  it('renders a disabled field with the same label while the input loads', () => {
    phoneLib.suspend = true;
    render(<PhoneField required value="" onChange={vi.fn()} />);

    const input = screen.getByRole('textbox', { name: /^telefone/i });
    expect(input).toBeDisabled();
    expect(input).toHaveAttribute('placeholder', '(11) 98765-4321');
  });

  it('keeps an external label and custom placeholder in the loading state', () => {
    phoneLib.suspend = true;
    render(
      <>
        <label htmlFor="churchPhone">Telefone da igreja:</label>
        <PhoneField
          id="churchPhone"
          hideLabel
          size="small"
          placeholder="(21) 3333-4444"
          value=""
          onChange={vi.fn()}
        />
      </>
    );

    const input = screen.getByLabelText(/^telefone da igreja:$/i);
    expect(input).toBeDisabled();
    expect(input).toHaveAttribute('placeholder', '(21) 3333-4444');
    expect(screen.queryByText(/^telefone$/i)).not.toBeInTheDocument();
  });
});

describe('isValidInternationalPhone', () => {
  it.each([
    ['+55 (21) 98765-4321', true],
    ['+1 415 555 0100', true],
    ['+55 21 9876', false],
    ['', false],
  ])('%s → %s', (value, expected) => {
    expect(isValidInternationalPhone(value)).toBe(expected);
  });
});

describe('withDialCode', () => {
  it.each([
    ['21987654321', '+5521987654321'],
    ['(21) 98765-4321', '+5521987654321'],
    ['5521987654321', '+5521987654321'],
    ['+5521987654321', '+5521987654321'],
    ['+1 415 555 0100', '+1 415 555 0100'],
    ['2', '+552'],
    // DDD 55 (RS): 11 national digits that happen to start with the country code
    ['(55) 98765-4321', '+5555987654321'],
    ['55123', '+5555123'],
    [' +5521987654321', ' +5521987654321'],
    ['abc', 'abc'],
    ['', ''],
  ])('%s → %s', (raw, expected) => {
    expect(withDialCode(raw, '55')).toBe(expected);
  });
});
