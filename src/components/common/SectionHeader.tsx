'use client';

import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

type SectionHeaderProps = {
  eyebrow: string;
  title: string;
  subtitle?: string;
  align?: 'center' | 'left';
  maxWidth?: number;
  /** Id of the `<h2>`, for the section's `aria-labelledby`. */
  titleId?: string;
};

export default function SectionHeader({
  eyebrow,
  title,
  subtitle,
  align = 'center',
  maxWidth = 700,
  titleId,
}: SectionHeaderProps) {
  const isCenter = align === 'center';

  return (
    <Stack
      spacing={2}
      sx={{
        textAlign: align,
        maxWidth: isCenter ? maxWidth : undefined,
        mx: isCenter ? 'auto' : undefined,
      }}
    >
      <Typography
        variant="overline"
        sx={{
          color: 'accent.main',
          fontWeight: 700,
          letterSpacing: '0.12em',
          textTransform: 'uppercase',
        }}
      >
        {eyebrow}
      </Typography>

      <Typography variant="h2" id={titleId}>
        {title}
      </Typography>

      {subtitle ? (
        <Typography variant="body1" color="text.secondary">
          {subtitle}
        </Typography>
      ) : null}
    </Stack>
  );
}
