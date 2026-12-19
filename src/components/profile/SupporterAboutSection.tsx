'use client';

import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import PillButton from '@/components/common/PillButton';
import type { ProfileAboutData } from '@/types/profile';
import AboutDivider from '@/components/profile/AboutDivider';

type SupporterAboutSectionProps = {
  data: ProfileAboutData;
  onEditAction?: () => void;
};

type DetailRowProps = {
  label: string;
  value: string;
};

function DetailRow({ label, value }: DetailRowProps) {
  return (
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={{ xs: 0.25, sm: 1 }}>
      <Typography variant="body2" sx={{ fontWeight: 700, flexShrink: 0 }}>
        {label}:
      </Typography>
      <Typography variant="body2">{value}</Typography>
    </Stack>
  );
}

export default function SupporterAboutSection({ data, onEditAction }: SupporterAboutSectionProps) {
  return (
    <Card
      component="section"
      elevation={0}
      sx={{
        borderRadius: { xs: 2, sm: 3 },
        border: '1px solid',
        borderColor: 'divider',
        boxShadow: 'var(--app-shadow-md)',
      }}
    >
      <CardContent
        sx={{
          p: { xs: 2, sm: 3, md: 4 },
          '&:last-child': { pb: { xs: 2, sm: 3, md: 4 } },
        }}
      >
        <Stack spacing={{ xs: 2, sm: 2.5 }}>
          <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
            <Typography component="h2" variant="h6" sx={{ fontWeight: 700, color: 'text.primary' }}>
              Sobre
            </Typography>
            {onEditAction ? (
              <PillButton
                tone="primarySoftOutline"
                size="small"
                aria-label="Editar sobre"
                onClick={onEditAction}
                sx={{
                  minWidth: { xs: 32, sm: 'auto' },
                  width: { xs: 32, sm: 'auto' },
                  height: { xs: 32, sm: 'auto' },
                  px: { xs: 0, sm: 1.75 },
                  py: { xs: 0, sm: 0.5 },
                  gap: 0.5,
                  '&&': {
                    border: { xs: 'none', sm: '1.5px solid' },
                    borderColor: {
                      xs: 'transparent',
                      sm: (theme) =>
                        theme.palette.mode === 'dark'
                          ? 'var(--mui-palette-action2-borderStrong)'
                          : 'primary.main',
                    },
                    bgcolor: {
                      xs: 'transparent',
                      sm: (theme) =>
                        theme.palette.mode === 'dark'
                          ? 'var(--mui-palette-action2-fieldBg)'
                          : 'common.white',
                    },
                    color: (theme) =>
                      theme.palette.mode === 'dark' ? 'common.white' : 'primary.main',
                    boxShadow: 'none',
                  },
                  '&:hover': {
                    bgcolor: {
                      xs: 'transparent',
                      sm: (theme) =>
                        theme.palette.mode === 'dark'
                          ? 'var(--mui-palette-action2-borderSubtle)'
                          : 'rgba(13, 43, 92, 0.04)',
                    },
                    borderColor: {
                      xs: 'transparent',
                      sm: (theme) =>
                        theme.palette.mode === 'dark' ? 'connection.main' : 'primary.main',
                    },
                  },
                }}
              >
                <EditOutlinedIcon
                  sx={{
                    fontSize: { xs: 20, sm: 16 },
                    color: (theme) =>
                      theme.palette.mode === 'dark' ? 'common.white' : 'primary.main',
                  }}
                />
                <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
                  Editar
                </Box>
              </PillButton>
            ) : null}
          </Stack>

          <Typography variant="body2">{data.introduction}</Typography>

          <AboutDivider />

          <Stack spacing={1.25}>
            <DetailRow label="Local de origem" value={data.originLocation} />
            <DetailRow label="Localização atual" value={data.currentLocation} />
            <DetailRow label="Comunidade de fé" value={data.faithCommunity} />
          </Stack>

          <AboutDivider />

          <Box>
            <DetailRow label="Versículo para a vida" value={data.lifeVerse} />
          </Box>
        </Stack>
      </CardContent>
    </Card>
  );
}
