import type { SxProps, Theme } from '@mui/material/styles';

/**
 * Shared look of the account settings sections. Colors come from the theme's
 * CSS variables, so light, dark and high contrast all follow the palette.
 */

/** Form actions: stacked full width on phones (44px), side by side from `sm`. */
export const SETTINGS_ACTIONS_SX = {
  pt: 0.5,
  '& .MuiButton-root': {
    width: { xs: '100%', sm: 'auto' },
    minHeight: 44,
    justifyContent: 'center',
  },
} as const;

/** One settings card; leaves room for the sticky navbar when jumped to. */
export const SECTION_CARD_SX = { borderRadius: 3, scrollMarginTop: 80 } as const;

export const SECTION_CONTENT_SX = { p: { xs: 2.5, sm: 3.5 } } as const;

/** `CardHeader` slots: the title is the section's `h2`. */
export function sectionHeaderSlots(titleId: string) {
  return {
    title: {
      id: titleId,
      component: 'h2',
      sx: { fontWeight: 700, fontSize: { xs: '1.125rem', sm: '1.25rem' } },
    },
    subheader: { sx: { fontSize: '0.875rem' } },
  } as const;
}

/**
 * Inputs keep the field surface after browser autofill, instead of the
 * browser's yellow or blue, so the typed text keeps its contrast.
 */
export const SETTINGS_FIELDS_SX: SxProps<Theme> = {
  '& .MuiOutlinedInput-root': {
    bgcolor: 'background.paper',
    // CSS picks the theme, so the color is right before the page starts.
    '.dark &': { bgcolor: 'action2.fieldBg' },
    '& input:-webkit-autofill, & input:-webkit-autofill:hover, & input:-webkit-autofill:focus, & input:-webkit-autofill:active':
      {
        WebkitBoxShadow: '0 0 0 1000px var(--mui-palette-background-paper) inset !important',
        boxShadow: '0 0 0 1000px var(--mui-palette-background-paper) inset !important',
        WebkitTextFillColor: 'var(--mui-palette-text-primary) !important',
        caretColor: 'var(--mui-palette-text-primary) !important',
        transition: 'background-color 5000s ease-in-out 0s',
      },
  },
};
