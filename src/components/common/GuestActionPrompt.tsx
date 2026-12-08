'use client';

import { useId, useState } from 'react';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogActions from '@mui/material/DialogActions';
import Stack from '@mui/material/Stack';
import PillButton from '@/components/common/PillButton';
import { useSession } from '@/components/auth/SessionProvider';

/** UI feedback only: authorization remains on the server. */
export function useGuestAction() {
  const session = useSession();
  const [action, setAction] = useState<string | null>(null);
  const isGuest = session.status !== 'authenticated';

  function blockGuestAction(context: string) {
    if (!isGuest) return false;
    setAction(context);
    return true;
  }

  return {
    isGuest,
    blockGuestAction,
    prompt: <GuestActionPrompt action={action} onClose={() => setAction(null)} />,
  };
}

function GuestActionPrompt({ action, onClose }: { action: string | null; onClose: () => void }) {
  const titleId = useId();
  const descriptionId = useId();
  const actionSx = { width: { xs: '100%', sm: 'auto' }, minHeight: 44, justifyContent: 'center' };

  return (
    <Dialog
      open={action !== null}
      onClose={onClose}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      fullWidth
      maxWidth="sm"
    >
      <DialogTitle id={titleId}>Entre para participar</DialogTitle>
      <DialogContent>
        <DialogContentText id={descriptionId}>
          Para {action}, crie uma conta ou entre. Você pode continuar navegando sem se cadastrar.
        </DialogContentText>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 3 }}>
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={1}
          useFlexGap
          sx={{ width: '100%' }}
        >
          <PillButton href="/select-role" tone="primaryFilled" sx={actionSx}>
            Criar conta
          </PillButton>
          <PillButton href="/login" tone="primarySoftOutline" sx={actionSx}>
            Entrar
          </PillButton>
          <PillButton onClick={onClose} tone="primarySoftOutline" autoFocus sx={actionSx}>
            Continuar navegando
          </PillButton>
        </Stack>
      </DialogActions>
    </Dialog>
  );
}
