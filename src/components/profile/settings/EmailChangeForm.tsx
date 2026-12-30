'use client';

import { useState, type SyntheticEvent } from 'react';
import { useRouter } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import PasswordField from '@/components/common/PasswordField';
import PillButton from '@/components/common/PillButton';
import RetryWaitStatus from '@/components/common/RetryWaitStatus';
import SiteForm from '@/components/common/SiteForm';
import { useRetryWait } from '@/hooks/useRetryWait';
import { emailChangeSchema, firstErrors } from '@/schemas/accountSettings.schema';
import { changeAccountEmail } from '@/services/profile.service';
import { useFeedbackStore } from '@/stores/feedbackStore';
import { clearUserStores } from '@/stores/sessionStore';
import { errorsFromApi, focusFirstError, type FieldErrors } from './formErrors';
import SavedEmail from './SavedEmail';
import { SETTINGS_ACTIONS_SX } from './settingsStyles';

type Field = 'email' | 'currentPassword';

const FIELD_IDS = [
  ['email', 'account-new-email'],
  ['currentPassword', 'account-current-password-email'],
] as const;

type EmailChangeFormProps = {
  /** The saved login e-mail; `undefined` when the profile could not be loaded. */
  currentEmail: string | undefined;
  /** It is still on its way: nothing failed yet. */
  loadingEmail?: boolean;
};

/**
 * RF 15.2.1: changes the login e-mail, confirmed with the current password.
 * The backend warns the previous address (RF 15.4) and ends every session, so
 * the user signs in again with the new address.
 */
export default function EmailChangeForm({
  currentEmail,
  loadingEmail = false,
}: EmailChangeFormProps) {
  const router = useRouter();
  const notify = useFeedbackStore((s) => s.notify);
  const [email, setEmail] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors<Field>>({});
  const wait = useRetryWait(() => setErrors({}));
  const [saving, setSaving] = useState(false);
  // Remounts the password field, so a revealed password is hidden again.
  const [resetKey, setResetKey] = useState(0);

  const dirty = email !== '' || currentPassword !== '';

  const reset = () => {
    setEmail('');
    setCurrentPassword('');
    setErrors({});
    setResetKey((key) => key + 1);
  };

  const handleSubmit = async (event: SyntheticEvent) => {
    event.preventDefault();
    const parsed = emailChangeSchema(currentEmail).safeParse({ email, currentPassword });
    if (!parsed.success) {
      const found = firstErrors(parsed) as FieldErrors<Field>;
      setErrors(found);
      focusFirstError(found, FIELD_IDS);
      return;
    }

    setErrors({});
    setSaving(true);
    try {
      await changeAccountEmail(parsed.data);
      reset();
      clearUserStores();
      notify(
        `E-mail de login alterado para ${parsed.data.email}. Enviamos um aviso de segurança para o endereço anterior. Entre novamente com o novo e-mail.`,
        'success'
      );
      router.replace('/login');
    } catch (error) {
      const found = errorsFromApi<Field>(
        error,
        { email: 'email', currentPassword: 'currentPassword' },
        'Não foi possível atualizar o e-mail.'
      );
      setErrors(found);
      wait.start(error);
      if (found.form) notify(found.form, 'error');
      else focusFirstError(found, FIELD_IDS);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box
      component={SiteForm}
      aria-labelledby="email-change-heading"
      onSubmit={handleSubmit}
      noValidate
      aria-busy={saving || undefined}
    >
      <Typography
        id="email-change-heading"
        variant="subtitle1"
        component="h3"
        sx={{ fontWeight: 700, mb: 1 }}
      >
        Alteração de E-mail de Login
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5 }}>
        {currentEmail || loadingEmail ? (
          <>
            E-mail atual cadastrado: <SavedEmail email={currentEmail} />
          </>
        ) : (
          <>Não foi possível carregar o e-mail atual. </>
        )}
        Por segurança, a alteração exige a confirmação da sua senha atual.
      </Typography>

      <Stack spacing={2.5}>
        {errors.form ? (
          <Alert severity="error" role="alert">
            {errors.form}
          </Alert>
        ) : null}

        <TextField
          id="account-new-email"
          label="Novo E-mail"
          type="email"
          size="small"
          fullWidth
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          error={Boolean(errors.email)}
          helperText={errors.email || 'Você passará a entrar com este novo endereço.'}
          autoComplete="email"
          slotProps={{
            htmlInput: { autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false },
          }}
        />
        <PasswordField
          key={resetKey}
          id="account-current-password-email"
          label="Senha Atual (para confirmar)"
          toggleName="senha"
          value={currentPassword}
          onChange={setCurrentPassword}
          autoComplete="current-password"
          error={errors.currentPassword}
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
            aria-label="Cancelar alteração de e-mail"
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
            {wait.label ?? 'Atualizar E-mail'}
          </PillButton>
        </Stack>
        <RetryWaitStatus wait={wait} />
      </Stack>
    </Box>
  );
}
