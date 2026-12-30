import Box from '@mui/material/Box';

/**
 * The login e-mail, on a line of its own that is there from the start: when the address
 * arrives nothing below it moves, not even under a finger that is pressing a button.
 */
export default function SavedEmail({ email }: { email: string | undefined }) {
  return (
    <Box component="strong" sx={{ display: 'block', overflowWrap: 'anywhere' }}>
      {email ?? 'Carregando…'}
    </Box>
  );
}
