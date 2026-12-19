'use client';

import Box from '@mui/material/Box';
import LinearProgress from '@mui/material/LinearProgress';
import Typography from '@mui/material/Typography';
import CheckIcon from '@mui/icons-material/Check';
import CloseIcon from '@mui/icons-material/Close';
import { colors, darkTokens } from '@/theme/theme';
import { getPasswordStrength, passwordRequirements } from '@/lib/passwordStrength';

const strengthColor = {
  inherit: colors.textSecondary,
  error: colors.error,
  warning: colors.warning,
  success: colors.success,
} as const;

type PasswordStrengthIndicatorProps = {
  password: string;
  /** Lets the password input point at the requirements (`aria-describedby`). */
  id?: string;
};

export default function PasswordStrengthIndicator({
  password,
  id,
}: PasswordStrengthIndicatorProps) {
  const strength = getPasswordStrength(password);
  const showMeter = strength.level !== 'empty';

  return (
    <Box
      component="section"
      id={id}
      aria-label="Requisitos da senha"
      sx={{ mt: -0.5, minWidth: 0 }}
    >
      {showMeter ? (
        <>
          <LinearProgress
            variant="determinate"
            value={strength.score}
            aria-hidden
            sx={{
              height: 4,
              borderRadius: 1,
              mb: 0.5,
              bgcolor: 'divider',
              '& .MuiLinearProgress-bar': {
                bgcolor: strengthColor[strength.color],
              },
            }}
          />
        </>
      ) : null}
      {/* Always mounted, so a change of strength is announced while typing (WCAG 4.1.3). */}
      <Typography
        variant="caption"
        role="status"
        aria-live="polite"
        sx={{
          display: 'block',
          mb: showMeter ? 0.5 : 0,
          color: strengthColor[strength.color],
        }}
      >
        {showMeter ? strength.label : ''}
      </Typography>

      <Box
        component="ul"
        sx={{
          m: 0,
          pl: 0,
          listStyle: 'none',
          display: 'grid',
          gap: 0.25,
          minWidth: 0,
        }}
      >
        {passwordRequirements.map((rule) => {
          const met = rule.test(password);
          return (
            <Box
              key={rule.id}
              component="li"
              aria-label={`${rule.label}: ${met ? 'atendido' : 'faltando'}`}
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.75,
                minWidth: 0,
                color: (t) =>
                  met
                    ? t.palette.mode === 'dark'
                      ? '#4ADE80'
                      : colors.success
                    : t.palette.mode === 'dark'
                      ? darkTokens.textSecondary
                      : colors.textSecondary,
              }}
            >
              {met ? (
                <CheckIcon aria-hidden fontSize="inherit" sx={{ fontSize: 14, flexShrink: 0 }} />
              ) : (
                <CloseIcon aria-hidden fontSize="inherit" sx={{ fontSize: 14, flexShrink: 0 }} />
              )}
              <Typography
                variant="caption"
                component="span"
                sx={{ fontSize: '0.75rem', lineHeight: 1.3, minWidth: 0 }}
              >
                {rule.label}
              </Typography>
            </Box>
          );
        })}
      </Box>
    </Box>
  );
}
