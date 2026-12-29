'use client';

import { useState, type SyntheticEvent } from 'react';
import { useRouter } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import CardHeader from '@mui/material/CardHeader';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import WarningAmberOutlinedIcon from '@mui/icons-material/WarningAmberOutlined';
import PasswordField from '@/components/common/PasswordField';
import PillButton from '@/components/common/PillButton';
import RetryWaitStatus from '@/components/common/RetryWaitStatus';
import SiteForm from '@/components/common/SiteForm';
import { useRetryWait } from '@/hooks/useRetryWait';
import {
  ACCOUNT_DELETION_CONFIRMATION_WORD,
  accountClosureSchema,
  firstErrors,
} from '@/schemas/accountSettings.schema';
import { closeAccount } from '@/services/profile.service';
import { useFeedbackStore } from '@/stores/feedbackStore';
import { clearUserStores } from '@/stores/sessionStore';
import { errorsFromApi, focusFirstError, type FieldErrors } from './formErrors';
import { SECTION_CARD_SX, SECTION_CONTENT_SX, sectionHeaderSlots } from './settingsStyles';

type Role = 'missionary' | 'supporter';
type Field = 'currentPassword' | 'confirmation';

const FIELD_IDS = [
  ['currentPassword', 'account-closure-password'],
  ['confirmation', 'account-closure-confirmation'],
] as const;

/** Copy per role (RF 15.5): missionaries are deactivated, supporters deleted. */
const COPY = {
  missionary: {
    subheader: 'Regra de desativação lógica (Soft Delete)',
    heading: 'Desativação de Conta Missionária',
    chip: 'Soft Delete',
    trigger: 'Desativar Conta de Missionário',
    dialogTitle: 'Confirmar Desativação de Conta',
    dialogText:
      'Tem certeza de que deseja desativar sua conta de missionário? Seu perfil público, projetos e postagens ficarão ocultos imediatamente e todas as sessões serão encerradas. Seus dados serão preservados e a conta só poderá ser reativada pelo suporte.',
    confirm: 'Desativar conta',
    done: 'Sua conta de missionário foi desativada e seu perfil não aparece mais para o público. Para reativá-la, fale com o suporte.',
  },
  supporter: {
    subheader: 'Regra de exclusão definitiva (Hard Delete)',
    heading: 'Exclusão Definitiva de Conta de Apoiador',
    chip: 'Hard Delete',
    trigger: 'Excluir Conta Definitivamente',
    dialogTitle: 'Confirmar Exclusão Definitiva',
    dialogText:
      'Esta ação é irreversível. Todos os seus dados pessoais e histórico de apoiador serão apagados permanentemente dos servidores.',
    confirm: 'Excluir conta definitivamente',
    done: 'Sua conta de apoiador foi excluída definitivamente.',
  },
} as const;

/**
 * RF 15.5 "Zona de Perigo": closes the account after the current password
 * (and, for the irreversible deletion, typing EXCLUIR). Danger is told in
 * words and an icon, never by the red color alone (WCAG 1.4.1).
 */
export default function AccountClosureSection({ role }: { role: Role }) {
  const router = useRouter();
  const notify = useFeedbackStore((s) => s.notify);
  const copy = COPY[role];
  const [open, setOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [errors, setErrors] = useState<FieldErrors<Field>>({});
  const [closing, setClosing] = useState(false);
  const wait = useRetryWait(() => setErrors({}));

  const close = () => {
    if (closing) return;
    setOpen(false);
    setCurrentPassword('');
    setConfirmation('');
    setErrors({});
  };

  const handleSubmit = async (event: SyntheticEvent) => {
    event.preventDefault();
    const input = { currentPassword, confirmation };
    const parsed = accountClosureSchema(role).safeParse(input);
    if (!parsed.success) {
      const found = firstErrors(parsed) as FieldErrors<Field>;
      setErrors(found);
      focusFirstError(found, FIELD_IDS);
      return;
    }

    setErrors({});
    setClosing(true);
    try {
      await closeAccount({ role, ...input });
      clearUserStores();
      notify(copy.done, 'info');
      router.replace('/');
    } catch (error) {
      const found = errorsFromApi<Field>(
        error,
        { currentPassword: 'currentPassword', confirmation: 'confirmation' },
        'Não foi possível encerrar a conta.'
      );
      setErrors(found);
      wait.start(error);
      if (!found.form) focusFirstError(found, FIELD_IDS);
      setClosing(false);
    }
  };

  return (
    <Card
      id="danger-section"
      component="section"
      aria-labelledby="danger-title"
      variant="outlined"
      sx={{ ...SECTION_CARD_SX, borderColor: 'error.main', borderWidth: 2 }}
    >
      <CardHeader
        avatar={<WarningAmberOutlinedIcon color="error" aria-hidden />}
        title="Zona de Perigo"
        subheader={copy.subheader}
        slotProps={sectionHeaderSlots('danger-title')}
      />
      <Divider />
      <CardContent sx={SECTION_CONTENT_SX}>
        <Stack spacing={2}>
          <Stack
            direction="row"
            spacing={1}
            useFlexGap
            sx={{ flexWrap: 'wrap', alignItems: 'center' }}
          >
            <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 700 }}>
              {copy.heading}
            </Typography>
            <Chip
              label={copy.chip}
              size="small"
              color={role === 'missionary' ? 'warning' : 'error'}
              sx={{ fontWeight: 700 }}
            />
          </Stack>
          {role === 'missionary' ? (
            <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.6 }}>
              Conforme a política de integridade da plataforma, os missionários que optarem por
              encerrar suas contas sempre farão um <strong>soft delete (exclusão lógica)</strong>,
              sem tempo de expiração. Seus dados cadastrais e histórico são preservados internamente
              para integridade eclesiástica, mas seu perfil, projetos e postagens ficam ocultos e
              inacessíveis ao público. A conta poderá ser reativada futuramente por administradores
              ou avaliadores.
            </Typography>
          ) : (
            <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.6 }}>
              Caso você opte por excluir voluntariamente sua conta de apoiador, seus dados pessoais,
              histórico de apoio e preferências serão{' '}
              <strong>deletados de forma definitiva (hard delete)</strong>. Esta ação não poderá ser
              desfeita e todos os seus registros serão permanentemente expurgados de nossos
              servidores.
            </Typography>
          )}
          <Box sx={{ pt: 1 }}>
            <PillButton
              tone="dangerOutline"
              onClick={() => setOpen(true)}
              sx={{ minHeight: 44, px: 2.5, width: { xs: '100%', sm: 'auto' } }}
            >
              {copy.trigger}
            </PillButton>
          </Box>
        </Stack>
      </CardContent>

      <Dialog
        open={open}
        onClose={close}
        aria-labelledby="account-closure-title"
        aria-describedby="account-closure-description"
        slotProps={{ paper: { sx: { borderRadius: 3, p: 1, maxWidth: 500, mx: 2 } } }}
      >
        <Box
          component={SiteForm}
          onSubmit={handleSubmit}
          noValidate
          aria-busy={closing || undefined}
        >
          <DialogTitle id="account-closure-title" sx={{ fontWeight: 700 }}>
            {copy.dialogTitle}
          </DialogTitle>
          <DialogContent>
            <DialogContentText
              id="account-closure-description"
              sx={{ color: 'text.primary', mb: 2 }}
            >
              {copy.dialogText}
            </DialogContentText>
            <Stack spacing={2.5} sx={{ pt: 1 }}>
              {errors.form ? (
                <Alert severity="error" role="alert">
                  {errors.form}
                </Alert>
              ) : null}
              <PasswordField
                id="account-closure-password"
                label="Senha atual"
                toggleName="senha atual"
                value={currentPassword}
                onChange={setCurrentPassword}
                autoComplete="current-password"
                error={errors.currentPassword}
                required
                autoFocus
              />
              {role === 'supporter' ? (
                <TextField
                  id="account-closure-confirmation"
                  label={`Digite ${ACCOUNT_DELETION_CONFIRMATION_WORD} para confirmar`}
                  size="small"
                  fullWidth
                  required
                  value={confirmation}
                  onChange={(event) => setConfirmation(event.target.value)}
                  error={Boolean(errors.confirmation)}
                  helperText={errors.confirmation}
                  autoComplete="off"
                  slotProps={{
                    htmlInput: {
                      autoCapitalize: 'characters',
                      autoCorrect: 'off',
                      spellCheck: false,
                    },
                  }}
                />
              ) : null}
            </Stack>
          </DialogContent>
          <RetryWaitStatus wait={wait} />
          <DialogActions
            sx={{
              px: 3,
              pb: 2,
              gap: 1.5,
              // Stacked full width on phones, side by side from `sm` (AGENTS.md).
              flexDirection: { xs: 'column-reverse', sm: 'row' },
              '& > *': { width: { xs: '100%', sm: 'auto' }, m: '0 !important' },
            }}
          >
            <PillButton
              type="button"
              onClick={close}
              disabled={closing}
              tone="primaryOutline"
              sx={{ minHeight: 44, px: 2.5 }}
            >
              Cancelar
            </PillButton>
            <PillButton
              type="submit"
              tone="danger"
              loading={closing}
              disabled={wait.waiting}
              sx={{ minHeight: 44, px: 2.5, fontWeight: 700 }}
            >
              {wait.label ?? copy.confirm}
            </PillButton>
          </DialogActions>
        </Box>
      </Dialog>
    </Card>
  );
}
