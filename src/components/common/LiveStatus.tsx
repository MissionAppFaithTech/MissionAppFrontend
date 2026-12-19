import Box from '@mui/material/Box';
import { visuallyHiddenSx } from '@/lib/a11y';

type LiveStatusProps = {
  /** Text to announce; empty or undefined keeps the region quiet. */
  message?: string | null;
};

/**
 * Screen-reader-only polite status (WCAG 4.1.3). It stays mounted and only its
 * text changes: a live region inserted together with its message is often not
 * announced. Use it for results that arrive later (availability checks, counts).
 */
export default function LiveStatus({ message }: LiveStatusProps) {
  return (
    <Box role="status" aria-live="polite" aria-atomic="true" sx={visuallyHiddenSx}>
      {message ?? ''}
    </Box>
  );
}
