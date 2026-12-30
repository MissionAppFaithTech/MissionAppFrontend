import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import VerifiedUserOutlinedIcon from '@mui/icons-material/VerifiedUserOutlined';

export default function AdminPageHeading() {
  return (
    <Box sx={{ mb: 3 }}>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={1}
        useFlexGap
        sx={{ justifyContent: 'space-between', mb: 1.5 }}
      >
        <Typography variant="caption" color="text.secondary">
          Administração / Missionários
        </Typography>
        <Stack
          direction="row"
          spacing={0.75}
          useFlexGap
          sx={{ alignItems: 'center', color: 'text.secondary' }}
        >
          <VerifiedUserOutlinedIcon aria-hidden sx={{ fontSize: 14 }} />
          <Typography variant="caption">Área do administrador</Typography>
        </Stack>
      </Stack>
      <Typography
        component="h1"
        sx={{ fontSize: { xs: '1.75rem', md: '2.25rem' }, fontWeight: 700, lineHeight: 1.2, mb: 1 }}
      >
        Missionários cadastrados
      </Typography>
      <Typography variant="body2" color="text.secondary">
        Aprove quem se cadastrou como missionário. Só depois disso a pessoa entra e o perfil aparece
        para o público.
      </Typography>
    </Box>
  );
}
