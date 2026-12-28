'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import DevicesOutlinedIcon from '@mui/icons-material/DevicesOutlined';
import Alert from '@mui/material/Alert';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import CardHeader from '@mui/material/CardHeader';
import Divider from '@mui/material/Divider';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import PillButton from '@/components/common/PillButton';
import { terminateAllSessions } from '@/services/auth.service';
import { useFeedbackStore } from '@/stores/feedbackStore';
import { clearUserStores } from '@/stores/sessionStore';

/** Ends every session of the account, this one included (ADR-0010). */
export default function SessionsSection() {
  const router = useRouter();
  const notify = useFeedbackStore((s) => s.notify);
  const [error, setError] = useState<string | null>(null);
  const [ending, setEnding] = useState(false);

  const endAll = async () => {
    setEnding(true);
    setError(null);
    try {
      await terminateAllSessions();
      clearUserStores();
      notify('Todas as sessões foram encerradas. Entre novamente.');
      router.replace('/login');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível encerrar as sessões');
      setEnding(false);
    }
  };

  return (
    <Card
      id="sessions-section"
      component="section"
      aria-labelledby="sessions-section-title"
      variant="outlined"
      sx={{ borderRadius: 3, scrollMarginTop: 80 }}
    >
      <CardHeader
        avatar={<DevicesOutlinedIcon color="primary" aria-hidden />}
        title="Sessões"
        subheader="Aparelhos e navegadores conectados à sua conta"
        slotProps={{
          title: {
            id: 'sessions-section-title',
            component: 'h2',
            sx: { fontWeight: 700, fontSize: { xs: '1.125rem', sm: '1.25rem' } },
          },
          subheader: { sx: { fontSize: '0.875rem' } },
        }}
      />
      <Divider />
      <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
        <Stack spacing={2}>
          {error ? (
            <Alert severity="error" role="alert">
              {error}
            </Alert>
          ) : null}
          <Typography variant="body2" color="text.secondary">
            Encerrar todas as sessões desconecta todos os aparelhos, inclusive este. Você precisará
            entrar novamente.
          </Typography>
          <PillButton
            tone="dangerOutline"
            size="medium"
            onClick={endAll}
            loading={ending}
            sx={{ alignSelf: { xs: 'stretch', sm: 'flex-start' }, justifyContent: 'center' }}
          >
            Encerrar todas as sessões
          </PillButton>
        </Stack>
      </CardContent>
    </Card>
  );
}
