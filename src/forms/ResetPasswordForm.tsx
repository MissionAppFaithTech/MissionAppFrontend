'use client';

import { useEffect, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Stack, TextField, Typography, CircularProgress } from '@mui/material';
import SaveIcon from '@mui/icons-material/Save';
import EmailOutlinedIcon from '@mui/icons-material/EmailOutlined';
import LoginIcon from '@mui/icons-material/Login';
import PasswordStrengthIndicator from '@/components/common/PasswordStrengthIndicator';
import PillButton from '@/components/common/PillButton';
import RetryWaitStatus from '@/components/common/RetryWaitStatus';
import { useBrowserPreparation } from '@/hooks/useBrowserPreparation';
import { useRetryWait } from '@/hooks/useRetryWait';
import { resetPasswordSchema, type ResetPasswordFormData } from '@/schemas/auth.schema';
import {
  getResetTokenStatus,
  RESET_PASSWORD_TOKEN_TTL_MINUTES,
  resetPassword,
} from '@/services/auth.service';
import { FORM_ACTION_BUTTON_SX } from '@/theme/theme';

type ResetPasswordFormProps = {
  token: string | null;
};

const PASSWORD_FIELD_ID = 'reset-password-new';
const PASSWORD_RULES_ID = 'reset-password-rules';

export default function ResetPasswordForm({ token }: ResetPasswordFormProps) {
  const [done, setDone] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const wait = useRetryWait(() => setFormError(null));
  useBrowserPreparation('login');
  // The form is replaced by the confirmation; focus follows it (WCAG 2.4.3).
  const doneHeadingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (done) doneHeadingRef.current?.focus();
  }, [done]);
  const tokenStatus = getResetTokenStatus(token);

  const {
    control,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordFormData>({
    resolver: zodResolver(resetPasswordSchema),
    mode: 'onTouched',
    defaultValues: { password: '', confirmPassword: '' },
  });

  const password = watch('password');

  // `getResetTokenStatus` already calls a missing token invalid; `!token` narrows it for TS.
  if (tokenStatus === 'invalid' || !token) {
    return (
      <Stack spacing={2.5} sx={{ width: '100%' }}>
        <Typography component="h2" variant="body1" sx={{ fontWeight: 600 }}>
          Link inválido
        </Typography>

        <Alert severity="error" role="alert" aria-live="assertive">
          O link de redefinição informado não é válido. Solicite um novo link para continuar.
        </Alert>

        <PillButton
          href="/forgot-password"
          tone="cta"
          fullWidth
          sx={FORM_ACTION_BUTTON_SX}
          startIcon={<EmailOutlinedIcon />}
        >
          Solicitar novo link
        </PillButton>
      </Stack>
    );
  }

  if (tokenStatus === 'expired') {
    return (
      <Stack spacing={2.5} sx={{ width: '100%' }}>
        <Typography variant="body1" sx={{ fontWeight: 600 }}>
          Link expirado
        </Typography>

        <Alert severity="warning" role="alert" aria-live="assertive">
          Este link de redefinição expirou (validade máxima de {RESET_PASSWORD_TOKEN_TTL_MINUTES}{' '}
          minutos). Por motivos de segurança, solicite um novo link.
        </Alert>

        <PillButton
          href="/forgot-password"
          tone="cta"
          fullWidth
          sx={FORM_ACTION_BUTTON_SX}
          startIcon={<EmailOutlinedIcon />}
        >
          Solicitar novo link
        </PillButton>
      </Stack>
    );
  }

  if (done) {
    return (
      <Stack spacing={2.5} sx={{ width: '100%' }}>
        <Typography
          ref={doneHeadingRef}
          component="h2"
          tabIndex={-1}
          variant="body1"
          sx={{ fontWeight: 600, outline: 'none' }}
        >
          Senha alterada com sucesso!
        </Typography>

        <Alert severity="success" role="alert" aria-live="assertive">
          Sua nova senha foi salva. Você já pode acessar sua conta com as novas credenciais.
        </Alert>

        <PillButton
          href="/login"
          tone="cta"
          fullWidth
          sx={FORM_ACTION_BUTTON_SX}
          startIcon={<LoginIcon />}
        >
          Entrar com a nova senha
        </PillButton>
      </Stack>
    );
  }

  const onSubmit = async (values: ResetPasswordFormData) => {
    setFormError(null);

    try {
      await resetPassword({
        token,
        password: values.password,
        passwordConfirmation: values.confirmPassword,
      });
      setDone(true);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Não foi possível redefinir a senha');
      wait.start(error);
    }
  };

  return (
    <Stack
      component="form"
      spacing={2.5}
      onSubmit={handleSubmit(onSubmit)}
      sx={{ width: '100%' }}
      noValidate
    >
      <Typography variant="body2" color="text.secondary">
        Escolha uma nova senha forte para a sua conta. Este link expira em{' '}
        {RESET_PASSWORD_TOKEN_TTL_MINUTES} minutos após o envio do e-mail.
      </Typography>

      {formError ? <Alert severity="error">{formError}</Alert> : null}

      <Controller
        name="password"
        control={control}
        render={({ field: { ref, ...field } }) => (
          <TextField
            {...field}
            inputRef={ref}
            // The rules are the visible list below, read with the field; a tooltip on an
            // icon could not be reached by keyboard or touch (WCAG 1.4.13, 3.3.2).
            label="Nova senha"
            type="password"
            fullWidth
            required
            autoComplete="new-password"
            placeholder="Crie uma senha forte"
            error={Boolean(errors.password)}
            helperText={errors.password?.message}
            slotProps={{
              htmlInput: {
                'aria-describedby': [
                  errors.password ? `${PASSWORD_FIELD_ID}-helper-text` : null,
                  PASSWORD_RULES_ID,
                ]
                  .filter(Boolean)
                  .join(' '),
              },
            }}
            id={PASSWORD_FIELD_ID}
          />
        )}
      />

      <PasswordStrengthIndicator password={password} id={PASSWORD_RULES_ID} />

      <Controller
        name="confirmPassword"
        control={control}
        render={({ field: { ref, ...field } }) => (
          <TextField
            {...field}
            inputRef={ref}
            required
            label="Confirmar nova senha"
            type="password"
            fullWidth
            autoComplete="new-password"
            placeholder="Repita a nova senha"
            error={Boolean(errors.confirmPassword)}
            helperText={errors.confirmPassword?.message}
          />
        )}
      />

      <PillButton
        type="submit"
        tone="cta"
        fullWidth
        disabled={isSubmitting || wait.waiting}
        sx={{ ...FORM_ACTION_BUTTON_SX, fontWeight: 600 }}
        startIcon={isSubmitting ? <CircularProgress size={20} color="inherit" /> : <SaveIcon />}
      >
        {isSubmitting ? 'Salvando…' : (wait.label ?? 'Salvar nova senha')}
      </PillButton>
      <RetryWaitStatus wait={wait} />
    </Stack>
  );
}
