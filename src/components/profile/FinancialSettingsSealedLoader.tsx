'use client';

import { useState } from 'react';
import RefreshIcon from '@mui/icons-material/Refresh';
import Alert from '@mui/material/Alert';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import PillButton from '@/components/common/PillButton';
import FinancialSettingsForm from '@/components/profile/FinancialSettingsForm';
import { useDonationSettingsSensitive } from '@/hooks/useDonationSettingsSensitive';
import { FORM_ACTION_BUTTON_SX } from '@/theme/theme';

/**
 * Carrega no browser as configurações financeiras do missionário com chave
 * RSA-OAEP-256 efêmera (`GET /api/missionaries/donation-settings/sensitive`),
 * garantindo que o SSR/BFF Next.js nunca leia chave PIX nem dados bancários
 * privados do titular (ADR-0046).
 */
export default function FinancialSettingsSealedLoader() {
  const { settings, loading, error, reload } = useDonationSettingsSensitive(true);
  /** Set when another tab or device saved first: the form reloads for review. */
  const [staleNotice, setStaleNotice] = useState<string | null>(null);

  if (loading) {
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
            <Typography variant="h5" component="h1" color="primary.main" sx={{ fontWeight: 700 }}>
              Configurações Financeiras
            </Typography>
            <Skeleton variant="rounded" sx={{ height: 72 }} />
            <Skeleton variant="rounded" sx={{ height: 140 }} />
            <Skeleton variant="rounded" sx={{ height: 160 }} />
          </Stack>
        </CardContent>
      </Card>
    );
  }

  if (error || !settings) {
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
            <Typography variant="h5" component="h1" color="primary.main" sx={{ fontWeight: 700 }}>
              Configurações Financeiras
            </Typography>
            <Alert severity="error" role="alert" sx={{ borderRadius: 2 }}>
              {error ?? 'Não foi possível carregar suas configurações financeiras.'}
            </Alert>
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              spacing={1.5}
              useFlexGap
              sx={{ alignItems: { xs: 'stretch', sm: 'center' } }}
            >
              <PillButton
                type="button"
                tone="primarySoftOutline"
                size="medium"
                onClick={reload}
                sx={{ ...FORM_ACTION_BUTTON_SX, width: { xs: '100%', sm: 'auto' } }}
              >
                <RefreshIcon sx={{ fontSize: 18, mr: 0.75 }} />
                Tentar novamente
              </PillButton>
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

  return (
    <FinancialSettingsForm
      initialData={settings.financial}
      revision={settings.revision}
      notice={staleNotice}
      onStale={(message) => {
        setStaleNotice(message);
        reload();
      }}
    />
  );
}
