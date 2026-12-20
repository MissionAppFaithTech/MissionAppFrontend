import { Suspense } from 'react';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import PillButton from '@/components/common/PillButton';
import FinancialSettingsForm from '@/components/profile/FinancialSettingsForm';
import { loadMyDonationSettings } from '@/lib/server/donation';
import { FORM_ACTION_BUTTON_SX } from '@/theme/theme';

export const metadata: Metadata = {
  title: 'Configurações Financeiras | Meu perfil',
  description:
    'Gerencie suas informações financeiras para recebimento de ofertas e doações voluntárias.',
  robots: { index: false, follow: false },
};

function FinancialSettingsLoading() {
  return (
    <Card
      component="section"
      aria-label="Carregando configurações financeiras"
      aria-busy="true"
      elevation={0}
      sx={{
        borderRadius: { xs: 2, sm: 3 },
        border: '1px solid',
        borderColor: 'divider',
        bgcolor: 'background.paper',
      }}
    >
      <CardContent sx={{ p: { xs: 2, sm: 3, md: 4 } }}>
        <Stack spacing={2.5}>
          <Skeleton variant="text" width="55%" height={36} />
          <Skeleton variant="rounded" height={72} />
          <Skeleton variant="rounded" height={140} />
          <Skeleton variant="rounded" height={160} />
        </Stack>
      </CardContent>
    </Card>
  );
}

export async function MissionaryFinancialSettingsContent() {
  const result = await loadMyDonationSettings();

  if (result.kind === 'anonymous') redirect('/login');
  if (result.kind === 'expired') {
    redirect('/login?reason=expired&next=/profile/financial-settings');
  }
  if (result.kind === 'forbidden') redirect('/profile');

  if (result.kind === 'error') {
    return (
      <Card
        component="section"
        elevation={0}
        sx={{
          borderRadius: { xs: 2, sm: 3 },
          border: '1px solid',
          borderColor: 'divider',
          bgcolor: 'background.paper',
        }}
      >
        <CardContent sx={{ p: { xs: 2, sm: 3, md: 4 } }}>
          <Stack spacing={2}>
            <Alert severity="error" role="alert" sx={{ borderRadius: 2 }}>
              {result.message}
            </Alert>
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              spacing={1.5}
              useFlexGap
              sx={{ alignItems: { xs: 'stretch', sm: 'center' } }}
            >
              <PillButton
                href="/profile/about"
                tone="primarySoftOutline"
                size="medium"
                sx={{ ...FORM_ACTION_BUTTON_SX, width: { xs: '100%', sm: 'auto' } }}
              >
                Voltar para o perfil
              </PillButton>
            </Stack>
          </Stack>
        </CardContent>
      </Card>
    );
  }

  return <FinancialSettingsForm initialData={result.financial} />;
}

export default function FinancialSettingsPage() {
  return (
    <Suspense fallback={<FinancialSettingsLoading />}>
      <MissionaryFinancialSettingsContent />
    </Suspense>
  );
}
