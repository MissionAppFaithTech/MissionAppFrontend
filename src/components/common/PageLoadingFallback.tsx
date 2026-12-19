import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import { visuallyHiddenSx } from '@/lib/a11y';

type PageLoadingFallbackProps = {
  /** What is loading, e.g. "Carregando página de login". */
  label: string;
};

/**
 * Full-page spinner for a route's `<Suspense>` boundary. It is the page's single
 * `<main id="main-content">` while it shows, so the skip link always has a
 * target (WCAG 2.4.1), and it announces the wait politely (WCAG 4.1.3).
 */
export default function PageLoadingFallback({ label }: PageLoadingFallbackProps) {
  return (
    <Box
      component="main"
      id="main-content"
      tabIndex={-1}
      sx={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        bgcolor: 'background.default',
        outline: 'none',
      }}
    >
      <Box role="status" aria-live="polite" aria-busy="true">
        <CircularProgress color="inherit" aria-hidden />
        <Box component="span" sx={visuallyHiddenSx}>
          {label}…
        </Box>
      </Box>
    </Box>
  );
}
