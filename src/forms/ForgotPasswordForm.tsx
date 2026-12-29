'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Stack, TextField, Typography } from '@mui/material';
import SendIcon from '@mui/icons-material/Send';
import EmailOutlinedIcon from '@mui/icons-material/EmailOutlined';
import CircularProgress from '@mui/material/CircularProgress';
import InputAdornment from '@mui/material/InputAdornment';
import PillButton from '@/components/common/PillButton';
import RetryWaitStatus from '@/components/common/RetryWaitStatus';
import SiteForm from '@/components/common/SiteForm';
import { useBrowserPreparation } from '@/hooks/useBrowserPreparation';
import { useRetryWait } from '@/hooks/useRetryWait';
import { normalizeEmail } from '@/lib/masks';
import { forgotPasswordSchema, type ForgotPasswordFormData } from '@/schemas/auth.schema';
import { requestPasswordReset, RESET_PASSWORD_TOKEN_TTL_MINUTES } from '@/services/auth.service';
import { FORM_ACTION_BUTTON_SX } from '@/theme/theme';

type SubmitState = { status: 'idle' } | { status: 'sent'; email: string; message: string };

export default function ForgotPasswordForm() {
  const [submitState, setSubmitState] = useState<SubmitState>({ status: 'idle' });
  const [formError, setFormError] = useState<string | null>(null);
  const wait = useRetryWait(() => setFormError(null));
  useBrowserPreparation('login');

  const {
    control,
    handleSubmit,
    reset,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordFormData>({
    resolver: zodResolver(forgotPasswordSchema),
    mode: 'onTouched',
    defaultValues: { login: '' },
  });

  /** Back to an empty form, ready to ask for another link. */
  const startOver = useCallback(() => {
    setSubmitState({ status: 'idle' });
    setFormError(null);
    reset({ login: '' });
  }, [reset]);

  // Next.js keeps visited pages alive (Activity), so returning here after a
  // request would show the stale result with no way back to the form. Reset it
  // when the page is hidden. A half-typed e-mail is kept.
  const showsResult = submitState.status !== 'idle';
  useLayoutEffect(() => {
    if (!showsResult) return;
    return startOver;
  }, [showsResult, startOver]);

  // The form and its result replace each other, which would drop focus to <body>.
  // Focus the result heading, and the e-mail field again after "outro e-mail" (WCAG 2.4.3).
  const resultHeadingRef = useRef<HTMLHeadingElement>(null);
  const focusFieldOnReturn = useRef(false);
  useEffect(() => {
    if (showsResult) {
      resultHeadingRef.current?.focus();
    } else if (focusFieldOnReturn.current) {
      focusFieldOnReturn.current = false;
      setFocus('login');
    }
  }, [showsResult, setFocus]);

  const tryAnotherEmail = () => {
    focusFieldOnReturn.current = true;
    startOver();
  };

  const onSubmit = async (values: ForgotPasswordFormData) => {
    setFormError(null);

    try {
      const { message } = await requestPasswordReset({ login: values.login });

      setSubmitState({ status: 'sent', email: values.login, message });
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : 'Não foi possível enviar o link de redefinição'
      );
      wait.start(error);
    }
  };

  if (submitState.status === 'sent') {
    return (
      <Stack spacing={2.5} sx={{ width: '100%' }}>
        <Typography
          ref={resultHeadingRef}
          component="h2"
          tabIndex={-1}
          variant="body1"
          sx={{ fontWeight: 600, outline: 'none' }}
        >
          Confira seu e-mail
        </Typography>

        <Alert severity="info">{submitState.message}</Alert>

        <Typography variant="body2" color="text.secondary">
          E-mail informado: <strong>{submitState.email}</strong>. O link vale por{' '}
          {RESET_PASSWORD_TOKEN_TTL_MINUTES} minutos. Se não encontrar a mensagem na caixa de
          entrada, verifique a pasta de spam ou lixo eletrônico.
        </Typography>

        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} useFlexGap>
          <PillButton
            href="/login"
            tone="primarySoftOutline"
            fullWidth
            sx={{ ...FORM_ACTION_BUTTON_SX, fontWeight: 600 }}
          >
            Voltar
          </PillButton>
          <PillButton
            onClick={tryAnotherEmail}
            tone="primaryOutline"
            fullWidth
            sx={{ ...FORM_ACTION_BUTTON_SX, fontWeight: 600 }}
            startIcon={<EmailOutlinedIcon />}
          >
            Enviar para outro e-mail
          </PillButton>
        </Stack>
      </Stack>
    );
  }

  return (
    <Stack
      component={SiteForm}
      spacing={2.5}
      onSubmit={handleSubmit(onSubmit)}
      sx={{ width: '100%' }}
      noValidate
    >
      <Typography variant="body2" color="text.secondary">
        Informe o e-mail da sua conta. Enviaremos um link para você criar uma nova senha.
      </Typography>

      {formError ? <Alert severity="error">{formError}</Alert> : null}

      <Controller
        name="login"
        control={control}
        render={({ field: { ref, ...field } }) => (
          <TextField
            {...field}
            // On the <input>, so a validation error can focus the field.
            inputRef={ref}
            label="E-mail"
            type="email"
            fullWidth
            placeholder="seu@email.com"
            autoComplete="email"
            error={Boolean(errors.login)}
            helperText={errors.login?.message}
            onChange={(event) => field.onChange(normalizeEmail(event.target.value))}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <EmailOutlinedIcon color="action" />
                  </InputAdornment>
                ),
              },
            }}
          />
        )}
      />

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} useFlexGap>
        <PillButton
          href="/login"
          tone="primarySoftOutline"
          fullWidth
          sx={{ ...FORM_ACTION_BUTTON_SX, fontWeight: 600 }}
        >
          Voltar
        </PillButton>
        <PillButton
          type="submit"
          tone="cta"
          fullWidth
          disabled={isSubmitting || wait.waiting}
          sx={{ ...FORM_ACTION_BUTTON_SX, fontWeight: 600 }}
          startIcon={isSubmitting ? <CircularProgress size={20} color="inherit" /> : <SendIcon />}
        >
          {isSubmitting ? 'Verificando…' : (wait.label ?? 'Enviar link')}
        </PillButton>
      </Stack>
      <RetryWaitStatus wait={wait} />
    </Stack>
  );
}
