'use client';

import { useEffect, useState } from 'react';
import NextLink from 'next/link';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import SearchIcon from '@mui/icons-material/Search';

type ProfileSearchFieldProps = {
  placeholder?: string;
  maxWidth?: { xs: number; sm: number; md: number } | number;
  href?: string;
};

/**
 * Looks like a search field but opens the search page (`/explore`), so it is a
 * link: screen readers announce "link, Pesquisar missionário" and Enter follows it.
 * A read-only input with `role="button"` was announced as an uneditable text box
 * (axe `aria-allowed-role`, WCAG 4.1.2).
 */
export default function ProfileSearchField({
  placeholder = 'Pesquisar missionário',
  maxWidth = { xs: 150, sm: 240, md: 280 },
  href = '/explore',
}: ProfileSearchFieldProps) {
  const [isNavigating, setIsNavigating] = useState(false);

  // Fallback: reset the spinner if the component stays mounted (same page, back).
  useEffect(() => {
    if (!isNavigating) return;
    const timer = setTimeout(() => setIsNavigating(false), 2500);
    return () => clearTimeout(timer);
  }, [isNavigating]);

  return (
    <Box
      component={NextLink}
      href={href}
      data-testid="profile-search-field"
      aria-busy={isNavigating || undefined}
      onClick={() => setIsNavigating(true)}
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: { xs: 0.25, sm: 1 },
        width: '100%',
        maxWidth,
        minWidth: 0,
        // 44px touch target (WCAG 2.5.5); the field shows from `md` up.
        minHeight: 44,
        px: { xs: 1, sm: 1.5, md: 2 },
        borderRadius: 2,
        border: '1px solid',
        // No modo claro, a navbar é azul escura: sem borda, o foco usa o outline laranja.
        borderColor: (t) =>
          t.palette.mode === 'dark' ? 'var(--mui-palette-action2-borderSubtle)' : 'transparent',
        bgcolor: (t) =>
          t.palette.mode === 'dark' ? 'var(--mui-palette-action2-fieldBg)' : 'background.paper',
        color: 'text.secondary',
        textDecoration: 'none',
        cursor: 'pointer',
        transition:
          'transform 0.2s cubic-bezier(0.4, 0, 0.2, 1), box-shadow 0.2s ease, border-color 0.2s ease',
        transform: isNavigating ? 'scale(0.98)' : 'none',
        '&:hover': {
          transform: isNavigating ? 'scale(0.98)' : 'scale(1.02)',
          boxShadow: 'var(--app-shadow-md)',
          borderColor: (t) => (t.palette.mode === 'dark' ? 'text.secondary' : 'rgba(0, 0, 0, 0.2)'),
          '& .MuiSvgIcon-root': {
            color: (t) => (t.palette.mode === 'dark' ? 'accent.light' : 'accent.main'),
          },
        },
        '&:active': { transform: 'scale(0.98)' },
        // Laranja contrasta com a navbar azul escura no modo claro e com o fundo escuro.
        '&:focus-visible': {
          outline: '3px solid',
          outlineColor: 'accent.main',
          outlineOffset: '2px',
          borderColor: 'accent.main',
        },
        '@media (prefers-reduced-motion: reduce)': { transition: 'none', transform: 'none' },
        '[data-a11y-reduce-motion="true"] &': { transition: 'none', transform: 'none' },
      }}
    >
      {isNavigating ? (
        <CircularProgress
          size={16}
          aria-hidden
          sx={{
            flexShrink: 0,
            color: (t) => (t.palette.mode === 'dark' ? 'accent.main' : 'primary.main'),
            ml: 0.5,
          }}
        />
      ) : (
        <SearchIcon
          aria-hidden
          sx={{
            flexShrink: 0,
            fontSize: 18,
            color: (t) => (t.palette.mode === 'dark' ? 'text.primary' : 'primary.main'),
            transition: 'color 0.2s ease',
          }}
        />
      )}
      <Box
        component="span"
        sx={{
          minWidth: 0,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          fontSize: { xs: '0.7rem', sm: '0.8rem', md: '0.875rem' },
          fontWeight: 500,
        }}
      >
        {placeholder}
      </Box>
    </Box>
  );
}
