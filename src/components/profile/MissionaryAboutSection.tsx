'use client';

import { useId } from 'react';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import AboutDivider from '@/components/profile/AboutDivider';
import type { ProfileAboutData } from '@/types/profile';

type DetailRowProps = {
  label: string;
  value: string;
};

function DetailRow({ label, value }: DetailRowProps) {
  return (
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={{ xs: 0.25, sm: 1 }}>
      <Typography variant="body2" sx={{ fontWeight: 700, flexShrink: 0, color: 'primary.main' }}>
        {label}:
      </Typography>
      <Typography variant="body2" color="text.primary">
        {value}
      </Typography>
    </Stack>
  );
}

/** A missionary's "Sobre" as others see it (RF 10.7): read-only, public. */
export default function MissionaryAboutSection({ data }: { data: ProfileAboutData }) {
  const headingId = useId();
  const hasDetails = Boolean(
    data.originLocation || data.currentLocation || data.missionaryAgency || data.faithCommunity
  );
  const parts = [
    data.introduction && {
      key: 'bio',
      node: (
        <Typography variant="body2" sx={{ lineHeight: 1.6, color: 'text.primary' }}>
          {data.introduction}
        </Typography>
      ),
    },
    data.missionHistory && {
      key: 'story',
      node: (
        <Box>
          <Typography variant="body2" sx={{ fontWeight: 700, mb: 1, color: 'primary.main' }}>
            Resumo da história em missões:
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.6 }}>
            {data.missionHistory}
          </Typography>
        </Box>
      ),
    },
    hasDetails && {
      key: 'details',
      node: (
        <Stack spacing={1.25}>
          {data.originLocation && <DetailRow label="Local de origem" value={data.originLocation} />}
          {data.currentLocation && (
            <DetailRow label="Local de atuação atual" value={data.currentLocation} />
          )}
          {data.missionaryAgency && (
            <DetailRow label="Agência Missionária" value={data.missionaryAgency} />
          )}
          {data.faithCommunity ? (
            <DetailRow label="Comunidade de fé" value={data.faithCommunity} />
          ) : null}
        </Stack>
      ),
    },
    data.prayerRequests && {
      key: 'prayer',
      node: (
        <Box>
          <Typography variant="body2" sx={{ fontWeight: 700, mb: 1, color: 'primary.main' }}>
            Pedidos de oração:
          </Typography>
          <Typography variant="body2" sx={{ fontStyle: 'italic', color: 'text.secondary' }}>
            {data.prayerRequests}
          </Typography>
        </Box>
      ),
    },
    data.lifeVerse && {
      key: 'verse',
      node: <DetailRow label="Versículo para a vida" value={data.lifeVerse} />,
    },
  ].filter((part): part is { key: string; node: React.JSX.Element } => Boolean(part));

  return (
    <Card
      component="section"
      aria-labelledby={headingId}
      elevation={0}
      sx={{
        borderRadius: { xs: 2, sm: 3 },
        border: '1px solid',
        borderColor: 'divider',
        boxShadow: 'var(--app-shadow-sm)',
        bgcolor: 'background.paper',
      }}
    >
      <CardContent
        sx={{
          p: { xs: 2.5, sm: 3.5, md: 4 },
          '&:last-child': { pb: { xs: 2.5, sm: 3.5, md: 4 } },
        }}
      >
        <Stack spacing={{ xs: 2, sm: 2.5 }}>
          <Typography
            id={headingId}
            component="h2"
            variant="h6"
            color="primary.main"
            sx={{ fontWeight: 700 }}
          >
            Sobre
          </Typography>

          {/* NOTE: a divider between every part that has content, never a stray one */}
          {parts.map((part, index) => (
            <Stack key={part.key} spacing={{ xs: 2, sm: 2.5 }}>
              {index > 0 ? <AboutDivider /> : null}
              {part.node}
            </Stack>
          ))}
        </Stack>
      </CardContent>
    </Card>
  );
}
