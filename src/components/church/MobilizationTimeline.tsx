'use client';

import React from 'react';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Typography from '@mui/material/Typography';
import Stack from '@mui/material/Stack';
import Chip from '@mui/material/Chip';
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth';
import AccessTimeIcon from '@mui/icons-material/AccessTime';
import CampaignIcon from '@mui/icons-material/Campaign';
import { CADENCE_ITEMS, type CadenceItem } from './churchGuideData';
import { byScheme } from '@/theme/byScheme';

export default function MobilizationTimeline() {
  return (
    <Box component="section" aria-labelledby="timeline-heading" sx={{ width: '100%' }}>
      <Box sx={{ mb: 3.5, textAlign: 'left' }}>
        <Typography
          id="timeline-heading"
          component="h2"
          sx={{
            fontSize: { xs: '1.25rem', md: '1.5rem' },
            fontWeight: 700,
            color: byScheme('primary.main', 'common.white'),
          }}
        >
          Plano Prático de Mobilização Anual da Igreja
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75, maxWidth: 800 }}>
          Cadência contínua e previsível para manter o coração da congregação batendo pelas nações
          durante as 52 semanas do ano.
        </Typography>
      </Box>

      <Stack spacing={3}>
        {CADENCE_ITEMS.map((item: CadenceItem, index: number) => {
          return (
            <Card
              key={item.id}
              elevation={0}
              sx={{
                p: { xs: 2.5, sm: 3.5 },
                borderRadius: 3,
                bgcolor: 'background.paper',
                border: byScheme(
                  '1px solid var(--mui-palette-divider)',
                  '1px solid var(--mui-palette-action2-borderSubtle)'
                ),
                boxShadow: byScheme('0 2px 12px rgba(13, 43, 92, 0.05)', 'none'),
                position: 'relative',
                overflow: 'hidden',
                '&::before': {
                  content: '""',
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  bottom: 0,
                  width: 5,
                  bgcolor: index % 2 === 0 ? 'accent.main' : 'primary.main',
                },
              }}
            >
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                spacing={2}
                sx={{
                  justifyContent: 'space-between',
                  alignItems: { xs: 'flex-start', sm: 'center' },
                  mb: 1.5,
                }}
              >
                <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
                  <Box
                    sx={{
                      width: 40,
                      height: 40,
                      borderRadius: 2,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      bgcolor: byScheme('rgba(13, 43, 92, 0.06)', 'rgba(255, 255, 255, 0.08)'),
                      color: 'primary.main',
                    }}
                  >
                    {index === 0 ? (
                      <AccessTimeIcon fontSize="small" />
                    ) : index === 3 ? (
                      <CampaignIcon fontSize="small" />
                    ) : (
                      <CalendarMonthIcon fontSize="small" />
                    )}
                  </Box>

                  <Box>
                    <Typography
                      variant="overline"
                      sx={{
                        fontWeight: 800,
                        letterSpacing: '0.08em',
                        color: 'accent.main',
                        display: 'block',
                        lineHeight: 1.2,
                      }}
                    >
                      {item.period}
                    </Typography>
                    <Typography
                      component="h3"
                      sx={{
                        fontSize: { xs: '1.1rem', sm: '1.25rem' },
                        fontWeight: 700,
                        color: byScheme('primary.main', 'common.white'),
                      }}
                    >
                      {item.title}
                    </Typography>
                  </Box>
                </Stack>

                <Chip
                  label={item.cadenceBadge}
                  size="small"
                  sx={{
                    fontWeight: 700,
                    bgcolor: byScheme('rgba(13, 43, 92, 0.08)', 'rgba(255, 255, 255, 0.12)'),
                    color: byScheme('primary.main', 'common.white'),
                  }}
                />
              </Stack>

              <Typography
                variant="body2"
                color="text.secondary"
                sx={{ mt: 1, mb: 2, lineHeight: 1.6 }}
              >
                {item.description}
              </Typography>

              <Box
                sx={{
                  p: 2,
                  borderRadius: 2.5,
                  bgcolor: byScheme('rgba(13, 43, 92, 0.03)', 'rgba(255, 255, 255, 0.03)'),
                  border: byScheme(
                    '1px dashed var(--mui-palette-divider)',
                    '1px dashed var(--mui-palette-action2-borderSubtle)'
                  ),
                }}
              >
                <Typography
                  variant="caption"
                  sx={{
                    display: 'block',
                    fontWeight: 700,
                    color: byScheme('accent.main', 'accent.light'),
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    mb: 0.5,
                  }}
                >
                  Ação Concreta para a Liderança
                </Typography>
                <Typography
                  variant="body2"
                  sx={{
                    fontWeight: 600,
                    color: byScheme('text.primary', 'common.white'),
                    lineHeight: 1.6,
                  }}
                >
                  {item.actionItem}
                </Typography>
              </Box>
            </Card>
          );
        })}
      </Stack>
    </Box>
  );
}
