'use client';

import { useState } from 'react';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import TextField from '@mui/material/TextField';
import Visibility from '@mui/icons-material/Visibility';
import VisibilityOff from '@mui/icons-material/VisibilityOff';

type PasswordFieldProps = {
  id: string;
  label: string;
  /** What the toggle names, lower case: "senha atual" → "Exibir senha atual". */
  toggleName: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: 'current-password' | 'new-password';
  /** Error message: marks the input invalid and is read as its description. */
  error?: string;
  /** Help shown under the field while there is no error. */
  helperText?: string;
  /** Id of more help to read with the field (e.g. the password requirements). */
  describedBy?: string;
  required?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
};

/**
 * Password input with a show/hide toggle (WCAG 3.3.8: pasting and password
 * managers keep working; the toggle states its pressed state and keeps a 44px
 * touch target). The error is linked through `aria-describedby`.
 */
export default function PasswordField({
  id,
  label,
  toggleName,
  value,
  onChange,
  autoComplete,
  error,
  helperText,
  describedBy,
  required,
  disabled,
  autoFocus,
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  const helper = error || helperText;
  const helperId = helper ? `${id}-helper-text` : undefined;
  const description = [helperId, describedBy].filter(Boolean).join(' ') || undefined;

  return (
    <TextField
      id={id}
      label={label}
      type={visible ? 'text' : 'password'}
      size="small"
      fullWidth
      value={value}
      onChange={(event) => onChange(event.target.value)}
      error={Boolean(error)}
      helperText={helper}
      autoComplete={autoComplete}
      required={required}
      disabled={disabled}
      autoFocus={autoFocus}
      slotProps={{
        htmlInput: {
          spellCheck: false,
          autoCapitalize: 'none',
          autoCorrect: 'off',
          'aria-describedby': description,
        },
        input: {
          endAdornment: (
            <InputAdornment position="end">
              <IconButton
                aria-label={`${visible ? 'Ocultar' : 'Exibir'} ${toggleName}`}
                aria-pressed={visible}
                aria-controls={id}
                onClick={() => setVisible((shown) => !shown)}
                edge="end"
                size="small"
                disabled={disabled}
                sx={{ minWidth: 44, minHeight: 44 }}
              >
                {visible ? (
                  <VisibilityOff fontSize="small" aria-hidden />
                ) : (
                  <Visibility fontSize="small" aria-hidden />
                )}
              </IconButton>
            </InputAdornment>
          ),
        },
      }}
    />
  );
}
