'use client';

import type { ComponentProps, ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import HomeIcon from '@mui/icons-material/Home';
import PersonIcon from '@mui/icons-material/Person';
import PillButton from '@/components/common/PillButton';
import { REGISTER_STEP_HEADING_ID } from '@/forms/register/shared/RegisterStepForm';
import { homePathForRole } from '@/lib/auth/redirect';
import { SUPPORT_EMAIL } from '@/lib/support';
import { clearUserStores } from '@/stores/sessionStore';
import { FORM_ACTION_BUTTON_SX } from '@/theme/theme';

const actionButtonSx = {
  ...FORM_ACTION_BUTTON_SX,
  fontWeight: 600,
  gap: 1,
} as const;

/**
 * Last screen of both sign-ups.
 *
 * NOTE: nothing resets on unmount (StrictMode remounts would wipe this screen);
 * the wizard starts over when opened again (`useRestartFinishedRegistration`).
 */
function RegistrationDone({ children, actions }: { children: ReactNode; actions: ReactNode }) {
  return (
    <Stack spacing={2.5} sx={{ width: '100%' }}>
      {/* The wizard's step focus lands here after "Finalizar cadastro" (WCAG 2.4.3). */}
      <Typography
        id={REGISTER_STEP_HEADING_ID}
        component="h2"
        variant="h6"
        tabIndex={-1}
        sx={{ fontWeight: 700, fontSize: { xs: '1.125rem', sm: '1.25rem' }, outline: 'none' }}
      >
        Cadastro realizado!
      </Typography>
      {children}
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
        {actions}
      </Stack>
    </Stack>
  );
}

function HomeAction({
  tone,
  onNavigate,
}: Pick<ComponentProps<typeof PillButton>, 'tone' | 'onNavigate'>) {
  return (
    <PillButton
      href="/"
      tone={tone}
      fullWidth
      sx={actionButtonSx}
      startIcon={<HomeIcon />}
      onClick={clearUserStores}
      onNavigate={onNavigate}
    >
      Ir para início
    </PillButton>
  );
}

/** Supporters are signed in by the sign-up itself. */
export function SupporterRegistrationDone() {
  const router = useRouter();
  // Last, and not before: Next.js throws away a refresh that a navigation interrupts, and
  // the next page would still take this person for a visitor.
  const enter = (href: string) => (event: { preventDefault: () => void }) => {
    event.preventDefault();
    router.push(href);
    router.refresh();
  };

  return (
    <RegistrationDone
      actions={
        <>
          <HomeAction tone="primarySoftOutline" onNavigate={enter('/')} />
          <PillButton
            href={homePathForRole('SUPPORTER')}
            tone="cta"
            fullWidth
            sx={actionButtonSx}
            startIcon={<PersonIcon />}
            onClick={clearUserStores}
            onNavigate={enter(homePathForRole('SUPPORTER'))}
          >
            Ir para meu perfil
          </PillButton>
        </>
      }
    >
      <Typography variant="body1">Sua conta está pronta e você já está conectado.</Typography>
    </RegistrationDone>
  );
}

/** Missionaries wait for the team's approval before they can sign in (RF 1.3). */
export function MissionaryRegistrationDone({ email }: { email?: string }) {
  return (
    <RegistrationDone actions={<HomeAction tone="cta" />}>
      <Typography component="p" variant="body1" sx={{ fontWeight: 600, color: 'primary.main' }}>
        Aguardando aprovação
      </Typography>
      <Typography variant="body1" sx={{ overflowWrap: 'anywhere' }}>
        Nossa equipe vai analisar suas informações. Quando o acesso for liberado, avisaremos em{' '}
        <strong>{email ?? 'seu e-mail'}</strong>. Até lá, não é possível entrar.
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
        Dúvidas? Escreva para <Link href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</Link>.
      </Typography>
    </RegistrationDone>
  );
}
