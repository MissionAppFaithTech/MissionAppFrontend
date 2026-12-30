'use client';

import { useState, type SyntheticEvent } from 'react';
import { useRouter } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import EmailOutlinedIcon from '@mui/icons-material/EmailOutlined';
import PasswordField from '@/components/common/PasswordField';
import PasswordStrengthIndicator from '@/components/common/PasswordStrengthIndicator';
import PillButton from '@/components/common/PillButton';
import RetryWaitStatus from '@/components/common/RetryWaitStatus';
import SiteForm from '@/components/common/SiteForm';
import { useRetryWait } from '@/hooks/useRetryWait';
import { firstErrors, passwordChangeSchema } from '@/schemas/accountSettings.schema';
import { requestPasswordReset } from '@/services/auth.service';
import { changeAccountPassword } from '@/services/profile.service';
import { useFeedbackStore } from '@/stores/feedbackStore';
import { clearUserStores } from '@/stores/sessionStore';
import { errorsFromApi, focusFirstError, type FieldErrors } from './formErrors';
import SavedEmail from './SavedEmail';
import { SETTINGS_ACTIONS_SX } from './settingsStyles';

type Field = 'currentPassword' | 'newPassword' | 'newPasswordConfirmation';

const FIELD_IDS = [
  ['currentPassword', 'account-current-password'],
  ['newPassword', 'account-new-password'],
  ['newPasswordConfirmation', 'account-confirm-password'],
] as const;

const REQUIREMENTS_ID = 'account-new-password-requirements';
const RESET_UNAVAILABLE_ID = 'account-reset-link-unavailable';

const EMPTY = { currentPassword: '', newPassword: '', newPasswordConfirmation: '' };

type PasswordChangeFormProps = {
  /** Where the reset link goes; `undefined` when the profile could not be loaded. */
  currentEmail: string | undefined;
  /** It is still on its way: nothing failed yet. */
  loadingEmail?: boolean;
};

/**
 * RF 15.2.2: changes the password with the current one, or e-mails a reset
 * link. The backend ends every session and e-mails a security notice (RF 15.4),
 * so the user logs in again.
 */
export default function PasswordChangeForm({
  currentEmail,
  loadingEmail = false,
}: PasswordChangeFormProps) {
  const emailFailed = !currentEmail && !loadingEmail;
  const router = useRouter();
  const notify = useFeedbackStore((s) => s.notify);
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState<FieldErrors<Field>>({});
  const [saving, setSaving] = useState(false);
  const [sendingLink, setSendingLink] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const wait = useRetryWait(() => setErrors({}));
  const linkWait = useRetryWait();

  const dirty = Object.values(values).some(Boolean);
  const set = (field: Field) => (value: string) => setValues((v) => ({ ...v, [field]: value }));

  const reset = () => {
    setValues(EMPTY);
    setErrors({});
    setResetKey((key) => key + 1);
  };

  const handleSubmit = async (event: SyntheticEvent) => {
    event.preventDefault();
    const parsed = passwordChangeSchema.safeParse(values);
    if (!parsed.success) {
      const found = firstErrors(parsed) as FieldErrors<Field>;
      setErrors(found);
      focusFirstError(found, FIELD_IDS);
      return;
    }

    setErrors({});
    setSaving(true);
    try {
      await changeAccountPassword(parsed.data);
      reset();
      clearUserStores();
      notify(
        'Senha alterada. Enviamos um aviso de segurança para o seu e-mail. Entre novamente com a nova senha.',
        'success'
      );
      router.replace('/login');
    } catch (error) {
      const found = errorsFromApi<Field>(
        error,
        {
          currentPassword: 'currentPassword',
          newPassword: 'newPassword',
          newPasswordConfirmation: 'newPasswordConfirmation',
        },
        'Não foi possível alterar a senha.'
      );
      setErrors(found);
      wait.start(error);
      if (found.form) notify(found.form, 'error');
      else focusFirstError(found, FIELD_IDS);
    } finally {
      setSaving(false);
    }
  };

  const handleSendResetLink = async () => {
    if (!currentEmail) return;
    setSendingLink(true);
    try {
      await requestPasswordReset({ login: currentEmail });
      notify(
        `Link seguro de redefinição de senha enviado para ${currentEmail}. Verifique sua caixa de entrada e spam.`,
        'info'
      );
    } catch (error) {
      notify(
        error instanceof Error && error.message
          ? error.message
          : 'Não foi possível enviar o link de redefinição de senha.',
        'error'
      );
      linkWait.start(error);
    } finally {
      setSendingLink(false);
    }
  };

  return (
    <Stack spacing={3}>
      <Box
        component={SiteForm}
        aria-labelledby="password-change-heading"
        onSubmit={handleSubmit}
        noValidate
        aria-busy={saving || undefined}
      >
        <Typography
          id="password-change-heading"
          variant="subtitle1"
          component="h3"
          sx={{ fontWeight: 700, mb: 1 }}
        >
          Redefinição de Senha
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5 }}>
          Altere sua senha informando a senha atual, ou solicite abaixo um link seguro de
          redefinição para o seu e-mail cadastrado. Depois da alteração, todas as sessões são
          encerradas e você entra novamente.
        </Typography>

        <Stack spacing={2.5}>
          {errors.form ? (
            <Alert severity="error" role="alert">
              {errors.form}
            </Alert>
          ) : null}

          <PasswordField
            key={`current-${resetKey}`}
            id="account-current-password"
            label="Senha Atual"
            toggleName="senha atual"
            value={values.currentPassword}
            onChange={set('currentPassword')}
            autoComplete="current-password"
            error={errors.currentPassword}
            required
          />
          <PasswordField
            key={`new-${resetKey}`}
            id="account-new-password"
            label="Nova Senha"
            toggleName="nova senha"
            value={values.newPassword}
            onChange={set('newPassword')}
            autoComplete="new-password"
            error={errors.newPassword}
            describedBy={REQUIREMENTS_ID}
            required
          />
          <PasswordStrengthIndicator id={REQUIREMENTS_ID} password={values.newPassword} />
          <PasswordField
            key={`confirm-${resetKey}`}
            id="account-confirm-password"
            label="Confirmar Nova Senha"
            toggleName="confirmação da nova senha"
            value={values.newPasswordConfirmation}
            onChange={set('newPasswordConfirmation')}
            autoComplete="new-password"
            error={errors.newPasswordConfirmation}
            required
          />

          <Stack
            direction={{ xs: 'column-reverse', sm: 'row' }}
            spacing={1.5}
            useFlexGap
            sx={SETTINGS_ACTIONS_SX}
          >
            <PillButton
              type="button"
              tone="primarySoftOutline"
              size="small"
              onClick={reset}
              disabled={!dirty || saving}
              aria-label="Cancelar alteração de senha"
            >
              Cancelar
            </PillButton>
            <PillButton
              type="submit"
              tone="primaryFilled"
              size="small"
              loading={saving}
              disabled={wait.waiting}
            >
              {wait.label ?? 'Alterar Senha'}
            </PillButton>
          </Stack>
          <RetryWaitStatus wait={wait} />
        </Stack>
      </Box>

      <Box>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          Prefere redefinir via e-mail seguro?
          {emailFailed ? null : (
            <>
              {' '}
              O link vai para <SavedEmail email={currentEmail} />
            </>
          )}
        </Typography>
        {emailFailed ? (
          <Typography id={RESET_UNAVAILABLE_ID} variant="body2" sx={{ mb: 1.5 }}>
            Não foi possível carregar o seu e-mail para enviar o link. Atualize a página e tente
            novamente.
          </Typography>
        ) : null}
        <PillButton
          type="button"
          tone="primarySoftOutline"
          size="small"
          startIcon={<EmailOutlinedIcon aria-hidden />}
          onClick={handleSendResetLink}
          loading={sendingLink}
          disabled={!currentEmail || linkWait.waiting}
          aria-describedby={emailFailed ? RESET_UNAVAILABLE_ID : undefined}
          sx={{ width: { xs: '100%', sm: 'auto' }, minHeight: 44, justifyContent: 'center' }}
        >
          {linkWait.label ?? 'Enviar link de redefinição para meu e-mail'}
        </PillButton>
        <RetryWaitStatus wait={linkWait} />
      </Box>
    </Stack>
  );
}
