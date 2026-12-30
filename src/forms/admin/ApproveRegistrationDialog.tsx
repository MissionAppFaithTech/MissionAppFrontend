'use client';

import { useState, type SyntheticEvent } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import Stack from '@mui/material/Stack';
import PasswordField from '@/components/common/PasswordField';
import PillButton from '@/components/common/PillButton';
import RetryWaitStatus from '@/components/common/RetryWaitStatus';
import SiteForm from '@/components/common/SiteForm';
import {
  errorsFromApi,
  focusFirstError,
  type FieldErrors,
} from '@/components/profile/settings/formErrors';
import { useRetryWait } from '@/hooks/useRetryWait';
import type { PendingMissionary } from '@/schemas/admin.schema';

type Field = 'currentPassword';
const FIELD_IDS = [['currentPassword', 'approval-password']] as const;

type Props = {
  open: boolean;
  missionary: Pick<PendingMissionary, 'fullName'>;
  /** Rejects when the approval did not happen. */
  onApprove: (currentPassword: string) => Promise<void>;
  onClose: () => void;
  onExited: () => void;
};

/** The administrator confirms with the current password, once for each registration. */
export default function ApproveRegistrationDialog({
  open,
  missionary,
  onApprove,
  onClose,
  onExited,
}: Props) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors<Field>>({});
  const [approving, setApproving] = useState(false);
  const wait = useRetryWait(() => setErrors({}));

  const showErrors = (found: FieldErrors<Field>) => {
    setErrors(found);
    focusFirstError(found, FIELD_IDS);
  };

  const handleSubmit = async (event: SyntheticEvent) => {
    event.preventDefault();
    if (!currentPassword) return showErrors({ currentPassword: 'Informe a sua senha atual' });
    setErrors({});
    setApproving(true);
    try {
      await onApprove(currentPassword);
      onClose();
    } catch (error) {
      const found = errorsFromApi<Field>(
        error,
        { currentPassword: 'currentPassword' },
        'Não foi possível aprovar o cadastro.'
      );
      if (found.currentPassword) setCurrentPassword('');
      showErrors(found);
      wait.start(error);
    } finally {
      setApproving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={approving ? undefined : onClose}
      aria-labelledby="approval-title"
      aria-describedby="approval-description"
      slotProps={{
        paper: { sx: { borderRadius: 3, p: 1, maxWidth: 500, mx: 2 } },
        transition: { onExited },
      }}
    >
      <Box
        component={SiteForm}
        onSubmit={handleSubmit}
        noValidate
        aria-busy={approving || undefined}
      >
        <DialogTitle id="approval-title" sx={{ fontWeight: 700 }}>
          Aprovar cadastro
        </DialogTitle>
        <DialogContent>
          <DialogContentText id="approval-description" sx={{ color: 'text.primary', mb: 2 }}>
            <strong>{missionary.fullName}</strong> poderá entrar, e o perfil ficará visível para o
            público. Confirme com a sua senha.
          </DialogContentText>
          <Stack spacing={2.5} sx={{ pt: 1 }}>
            {errors.form ? (
              <Alert severity="error" role="alert">
                {errors.form}
              </Alert>
            ) : null}
            <PasswordField
              id="approval-password"
              label="Senha atual"
              toggleName="senha atual"
              value={currentPassword}
              onChange={setCurrentPassword}
              autoComplete="current-password"
              error={errors.currentPassword}
              required
              autoFocus
            />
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
            onClick={onClose}
            disabled={approving}
            tone="primaryOutline"
            sx={{ minHeight: 44, px: 2.5 }}
          >
            Cancelar
          </PillButton>
          <PillButton
            type="submit"
            tone="primaryFilled"
            loading={approving}
            disabled={wait.waiting}
            sx={{ minHeight: 44, px: 2.5, fontWeight: 700 }}
          >
            {wait.label ?? 'Aprovar cadastro'}
          </PillButton>
        </DialogActions>
      </Box>
    </Dialog>
  );
}
