'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Box, Stack, TextField, Typography } from '@mui/material';
import Link from 'next/link';
import SendIcon from '@mui/icons-material/Send';
import EmailOutlinedIcon from '@mui/icons-material/EmailOutlined';
import PersonAddIcon from '@mui/icons-material/PersonAdd';
import CircularProgress from '@mui/material/CircularProgress';
import InputAdornment from '@mui/material/InputAdornment';
import PillButton from '@/components/common/PillButton';
import RetryWaitStatus from '@/components/common/RetryWaitStatus';
import { useBrowserPreparation } from '@/hooks/useBrowserPreparation';
import { useRetryWait } from '@/hooks/useRetryWait';
import { normalizeEmail } from '@/lib/masks';
import { forgotPasswordSchema, type ForgotPasswordFormData } from '@/schemas/auth.schema';
import { requestPasswordReset, RESET_PASSWORD_TOKEN_TTL_MINUTES } from '@/services/auth.service';
import { FORM_ACTION_BUTTON_SX } from '@/theme/theme';

type SubmitState =
  | { status: 'idle' }
  | { status: 'success'; email: string; resetPath?: string }
  | { status: 'not_found'; email: string };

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
      const result = await requestPasswordReset({ login: values.login });

      setSubmitState(
        result.found
          ? {
              status: 'success',
              email: values.login,
              resetPath: result.resetPath,
            }
          : { status: 'not_found', email: values.login }
      );
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : 'Não foi possível enviar o link de redefinição'
      );
      wait.start(error);
    }
  };

  if (submitState.status === 'success') {
    return (
      <Stack spacing={2.5} sx={{ width: '100%' }}>
        <Typography
          ref={resultHeadingRef}
          component="h2"
          tabIndex={-1}
          variant="body1"
          sx={{ fontWeight: 600, outline: 'none' }}
        >
          Conta encontrada
        </Typography>

        <Alert severity="success">
          Enviamos um link com validade de {RESET_PASSWORD_TOKEN_TTL_MINUTES} minutos para{' '}
          <strong>{submitState.email}</strong>.
        </Alert>

        <Typography variant="body2" color="text.secondary">
          Abra seu aplicativo de e-mail e clique no botão para escolher uma nova senha. Se não
          encontrar na caixa de entrada, verifique a pasta de spam ou lixo eletrônico.
        </Typography>

        {submitState.resetPath ? (
          <Box sx={{ p: 1.5, bgcolor: 'action.hover', borderRadius: 2 }}>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.5 }}>
              Ambiente de desenvolvimento (mock de e-mail):
            </Typography>
            <Typography
              component={Link}
              href={submitState.resetPath}
              variant="body2"
              sx={{ wordBreak: 'break-all', color: 'primary.main', fontWeight: 600 }}
            >
              Clique aqui para simular o link do e-mail
            </Typography>
          </Box>
        ) : null}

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

  if (submitState.status === 'not_found') {
    return (
      <Stack spacing={2.5} sx={{ width: '100%' }}>
        <Typography
          ref={resultHeadingRef}
          component="h2"
          tabIndex={-1}
          variant="body1"
          sx={{ fontWeight: 600, outline: 'none' }}
        >
          Não encontramos essa conta
        </Typography>

        <Alert severity="warning">
          Nenhuma conta com o e-mail <strong>{submitState.email}</strong> foi localizada em nossa
          base.
        </Alert>

        <Typography variant="body2" color="text.secondary">
          Confira se digitou o endereço correto ou cadastre-se como apoiador ou missionário.
        </Typography>

        <PillButton
          onClick={tryAnotherEmail}
          tone="primaryOutline"
          fullWidth
          sx={FORM_ACTION_BUTTON_SX}
          startIcon={<EmailOutlinedIcon />}
        >
          Tentar outro e-mail
        </PillButton>

        <PillButton
          href="/select-role"
          tone="cta"
          fullWidth
          sx={FORM_ACTION_BUTTON_SX}
          startIcon={<PersonAddIcon />}
        >
          Criar uma conta
        </PillButton>

        <PillButton
          href="/login"
          tone="primarySoftOutline"
          fullWidth
          sx={{ ...FORM_ACTION_BUTTON_SX, fontWeight: 600 }}
        >
          Voltar
        </PillButton>
      </Stack>
    );
  }

  return (
    <Stack
      component="form"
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
