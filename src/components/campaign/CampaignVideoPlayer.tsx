'use client';

import PlayCircleOutlinedIcon from '@mui/icons-material/PlayCircleOutlined';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { getVideoEmbedUrl, getYouTubeEmbedUrl } from '@/lib/youtube';
import { byScheme } from '@/theme/byScheme';

type CampaignVideoPlayerProps = {
  videoUrl?: string;
  title?: string;
};

export { getYouTubeEmbedUrl };

export default function CampaignVideoPlayer({
  videoUrl,
  title = 'Vídeo da Campanha',
}: CampaignVideoPlayerProps) {
  // YouTube or Vimeo, both with Portuguese captions requested (WCAG 1.2.2).
  const embedUrl = getVideoEmbedUrl(videoUrl);

  if (!embedUrl) {
    return null;
  }

  return (
    <Stack spacing={1.5}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
        <PlayCircleOutlinedIcon
          aria-hidden
          sx={{
            color: byScheme('mission.main', 'accent.light'),
            fontSize: 20,
          }}
        />
        <Typography
          component="h3"
          variant="subtitle2"
          color="text.primary"
          sx={{ fontWeight: 700, fontSize: '0.875rem' }}
        >
          Vídeo Oficial da Campanha
        </Typography>
      </Stack>

      <Box
        sx={{
          position: 'relative',
          width: '100%',
          aspectRatio: '16 / 9',
          borderRadius: 2.5,
          overflow: 'hidden',
          bgcolor: 'common.black',
          boxShadow: 'var(--app-shadow-lg)',
        }}
      >
        <Box
          component="iframe"
          src={embedUrl}
          // Says it is a video, not only whose (WCAG 4.1.2).
          title={`Vídeo: ${title}`}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          sx={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            border: 0,
          }}
        />
      </Box>
      {/* Hearing access (WCAG 1.2.2, 3.3.5): where the captions are. */}
      <Typography variant="caption" color="text.secondary">
        Legendas em português ativadas quando o vídeo as tiver; use o botão CC do player para ligar
        ou desligar.
      </Typography>
    </Stack>
  );
}
