import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import Box from '@mui/material/Box';
import Chip, { type ChipProps } from '@mui/material/Chip';
import { visuallyHiddenSx } from '@/lib/a11y';

type ExampleDataBadgeProps = Pick<ChipProps, 'sx'> & {
  /** Extra context read by screen readers, e.g. "estatísticas". */
  subject?: string;
};

/**
 * Marks placeholder data shown while the backend has no source for it.
 * Uses an icon + text, never color alone (WCAG 1.4.1).
 */
export default function ExampleDataBadge({ subject, sx }: ExampleDataBadgeProps) {
  return (
    <Chip
      icon={<InfoOutlinedIcon aria-hidden />}
      // An aria-label on a non-interactive chip (a plain div) is ignored by screen
      // readers; the subject is visually hidden text instead (WCAG 1.3.1, 4.1.2).
      label={
        <>
          Dados de exemplo
          {subject ? (
            <Box component="span" sx={visuallyHiddenSx}>
              : {subject} ainda não disponíveis
            </Box>
          ) : null}
        </>
      }
      size="small"
      variant="outlined"
      color="warning"
      sx={[{ fontWeight: 600, maxWidth: '100%' }, ...(Array.isArray(sx) ? sx : sx ? [sx] : [])]}
    />
  );
}
