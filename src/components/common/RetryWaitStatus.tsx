import Box from '@mui/material/Box';
import { visuallyHiddenSx } from '@/lib/a11y';

/**
 * Tells screen readers that the wait of `useRetryWait` is over. The seconds are
 * only on the button: announcing each one would talk over the person (WCAG 4.1.3).
 * The region appears empty when the wait starts, so its text is announced later.
 */
export default function RetryWaitStatus({ wait }: { wait: { waiting: boolean; done: boolean } }) {
  if (!wait.waiting && !wait.done) return null;
  return (
    <Box component="span" role="status" sx={visuallyHiddenSx}>
      {wait.done ? 'Você já pode tentar novamente.' : ''}
    </Box>
  );
}
