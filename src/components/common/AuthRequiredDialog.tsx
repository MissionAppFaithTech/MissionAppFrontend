'use client';

import { useId } from 'react';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import Stack from '@mui/material/Stack';
import PillButton from '@/components/common/PillButton';

type AuthRequiredDialogProps = {
  open: boolean;
  /** What the visitor tried to do, lower case: "ofertar para este projeto". */
  action: string;
  /** Where login brings the visitor back to (a same-site path). */
  returnTo: string;
  onClose: () => void;
};

const ACTION_SX = { width: { xs: '100%', sm: 'auto' }, justifyContent: 'center' } as const;

/** `autoFocus` does nothing on a link: the main action is focused by hand. */
const focusOnMount = (node: HTMLElement | null) => {
  node?.focus();
};

/**
 * Asks an anonymous visitor to log in or sign up before an action that needs
 * an account (RF 9.3). Login comes back to the same page. Labelled and
 * described dialog: focus trapped, Escape closes, focus returns to the trigger.
 */
export default function AuthRequiredDialog({
  open,
  action,
  returnTo,
  onClose,
}: AuthRequiredDialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const loginHref = `/login?next=${encodeURIComponent(returnTo)}`;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      slotProps={{ paper: { sx: { borderRadius: 3, p: 1, maxWidth: 480, mx: 2 } } }}
    >
      <DialogTitle id={titleId} sx={{ fontWeight: 700 }}>
        Entre para continuar
      </DialogTitle>
      <DialogContent>
        <DialogContentText id={descriptionId} sx={{ color: 'text.primary' }}>
          {`Para ${action}, entre na sua conta ou crie uma. É rápido e gratuito.`}
        </DialogContentText>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        {/* Stacked full width on phones, the main action on top (AGENTS.md). */}
        <Stack
          direction={{ xs: 'column-reverse', sm: 'row' }}
          spacing={1}
          useFlexGap
          sx={{ width: { xs: '100%', sm: 'auto' } }}
        >
          <PillButton tone="primarySoftOutline" size="medium" onClick={onClose} sx={ACTION_SX}>
            Agora não
          </PillButton>
          <PillButton href="/select-role" tone="primaryOutline" size="medium" sx={ACTION_SX}>
            Criar conta
          </PillButton>
          <PillButton
            href={loginHref}
            tone="primaryFilled"
            size="medium"
            ref={focusOnMount}
            sx={ACTION_SX}
          >
            Entrar
          </PillButton>
        </Stack>
      </DialogActions>
    </Dialog>
  );
}
