import type { UseFormRegisterReturn } from 'react-hook-form';
import TextField from '@mui/material/TextField';

const emailInputProps = {
  autoComplete: 'email',
  inputMode: 'email',
  enterKeyHint: 'next',
  autoCapitalize: 'none',
  autoCorrect: 'off',
  spellCheck: false,
} as const;

type EmailFieldsProps = {
  email: UseFormRegisterReturn;
  confirmEmail: UseFormRegisterReturn;
  errors: { email?: { message?: string }; confirmEmail?: { message?: string } };
};

/**
 * Sign-up e-mail, typed twice: no message confirms the address, so a typo would
 * leave the person without the approval notice and the password reset.
 */
export default function EmailFields({ email, confirmEmail, errors }: EmailFieldsProps) {
  return (
    <>
      <TextField
        {...email}
        label="E-mail"
        type="email"
        required
        fullWidth
        placeholder="seu@email.com"
        slotProps={{ htmlInput: emailInputProps }}
        error={Boolean(errors.email)}
        helperText={errors.email?.message}
      />
      <TextField
        {...confirmEmail}
        label="Confirmar e-mail"
        type="email"
        required
        fullWidth
        placeholder="Repita o e-mail"
        slotProps={{ htmlInput: emailInputProps }}
        error={Boolean(errors.confirmEmail)}
        helperText={errors.confirmEmail?.message}
      />
    </>
  );
}
