'use client';

import { useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import CardHeader from '@mui/material/CardHeader';
import Chip from '@mui/material/Chip';
import Divider from '@mui/material/Divider';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import BusinessOutlinedIcon from '@mui/icons-material/BusinessOutlined';
import ChurchOutlinedIcon from '@mui/icons-material/ChurchOutlined';
import DevicesOutlinedIcon from '@mui/icons-material/DevicesOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import PaletteOutlinedIcon from '@mui/icons-material/PaletteOutlined';
import WarningAmberOutlinedIcon from '@mui/icons-material/WarningAmberOutlined';
import PillButton from '@/components/common/PillButton';
import ThemeModeSwitch from '@/components/common/ThemeModeSwitch';
import { useOwnerProfile } from '@/components/profile/OwnerProfileProvider';
import { useOwnerSensitivePii } from '@/hooks/useOwnerSensitivePii';
import AccountClosureSection from '@/components/profile/settings/AccountClosureSection';
import ActiveSessionsSection from '@/components/profile/settings/ActiveSessionsSection';
import CatalogLinkSection from '@/components/profile/settings/CatalogLinkSection';
import EmailChangeForm from '@/components/profile/settings/EmailChangeForm';
import PasswordChangeForm from '@/components/profile/settings/PasswordChangeForm';
import {
  SECTION_CARD_SX,
  SECTION_CONTENT_SX,
  SETTINGS_FIELDS_SX,
  sectionHeaderSlots,
} from '@/components/profile/settings/settingsStyles';
import { updateAbout, updateHeader } from '@/services/profile.service';
import { useFeedbackStore } from '@/stores/feedbackStore';
import { FORM_ACTION_BUTTON_SX } from '@/theme/theme';

export type AccountSettingsViewProps = {
  role: 'missionary' | 'supporter';
};

/** Where "Voltar" leads: the user's own profile home. */
const BACK_HREF: Record<AccountSettingsViewProps['role'], string> = {
  missionary: '/profile/about',
  supporter: '/profile/supporter/missionaries',
};

/** Quick-nav chips: a control edge of ≥3:1 in both themes (WCAG 1.4.11), 44px tall. */
const quickNavChipSx = {
  minHeight: 44,
  fontWeight: 600,
  borderWidth: '2px',
  borderColor: 'var(--mui-palette-action2-controlBorder)',
  color: 'text.primary',
  '& .MuiChip-icon': { color: 'inherit' },
} as const;

type QuickLink = { target: string; label: string; icon: ReactNode };

function quickLinks(role: AccountSettingsViewProps['role']): QuickLink[] {
  return [
    { target: 'appearance-section', label: 'Aparência', icon: <PaletteOutlinedIcon /> },
    { target: 'credentials-section', label: 'Credenciais', icon: <LockOutlinedIcon /> },
    {
      target: 'ecclesiastical-section',
      label: 'Dados Eclesiásticos',
      icon: <ChurchOutlinedIcon />,
    },
    ...(role === 'missionary'
      ? [{ target: 'agency-section', label: 'Agência Missionária', icon: <BusinessOutlinedIcon /> }]
      : []),
    { target: 'sessions-section', label: 'Sessões', icon: <DevicesOutlinedIcon /> },
    {
      target: 'danger-section',
      label: 'Zona de Perigo',
      icon: <WarningAmberOutlinedIcon color="error" />,
    },
  ];
}

/**
 * Same-page links (WCAG 2.4.1): the browser moves the focus point to the
 * section, so keyboard and screen reader users continue from there. Scrolling
 * is smooth only when the user did not ask to reduce motion.
 */
function QuickNav({ role }: { role: AccountSettingsViewProps['role'] }) {
  const jump = (event: React.MouseEvent<HTMLAnchorElement>, target: string) => {
    const section = document.getElementById(target);
    if (!section) return;
    event.preventDefault();
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    section.scrollIntoView?.({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    const heading = section.querySelector<HTMLElement>('h2') ?? section;
    if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
    heading.focus({ preventScroll: true });
    window.history.replaceState(null, '', `#${target}`);
  };

  return (
    <Card
      component="nav"
      aria-labelledby="settings-quick-nav-title"
      variant="outlined"
      sx={{
        mb: 4,
        borderRadius: 3,
        p: { xs: 1.5, sm: 2 },
        bgcolor: (t) => (t.palette.mode === 'dark' ? 'background.paper' : 'grey.50'),
      }}
    >
      <Typography
        id="settings-quick-nav-title"
        variant="caption"
        component="h2"
        sx={{
          fontWeight: 700,
          color: 'text.secondary',
          display: 'block',
          mb: 1,
          textTransform: 'uppercase',
          letterSpacing: '0.04em',
        }}
      >
        Navegação rápida
      </Typography>
      <Stack
        component="ul"
        direction="row"
        spacing={1}
        useFlexGap
        sx={{ flexWrap: 'wrap', m: 0, p: 0, py: 0.5, listStyle: 'none' }}
      >
        {quickLinks(role).map((link) => (
          <li key={link.target}>
            <Chip
              component="a"
              href={`#${link.target}`}
              icon={
                <Box
                  component="span"
                  aria-hidden
                  sx={{ display: 'inline-flex', '& svg': { fontSize: 20 } }}
                >
                  {link.icon}
                </Box>
              }
              label={link.label}
              clickable
              onClick={(event: React.MouseEvent<HTMLAnchorElement>) => jump(event, link.target)}
              variant="outlined"
              sx={quickNavChipSx}
            />
          </li>
        ))}
      </Stack>
    </Card>
  );
}

function BackToProfile({ role }: { role: AccountSettingsViewProps['role'] }) {
  return (
    <PillButton
      href={BACK_HREF[role]}
      tone="primarySoftOutline"
      size="medium"
      aria-label="Voltar para o perfil"
      sx={{ ...FORM_ACTION_BUTTON_SX, width: { xs: '100%', sm: 'auto' }, justifyContent: 'center' }}
    >
      Voltar
    </PillButton>
  );
}

/**
 * "Configurações de Conta" (RF 15): appearance, login credentials (RF 15.2),
 * ecclesiastical data (RF 15.3), the missionary agency (RF 3.1.2), active
 * sessions and the danger zone (RF 15.5). Each section is a labelled landmark.
 */
export default function AccountSettingsView({ role }: AccountSettingsViewProps) {
  const router = useRouter();
  // The missionary/supporter area loads the owner's profile on the server; elsewhere it is empty.
  const owner = useOwnerProfile();
  const notify = useFeedbackStore((s) => s.notify);

  // Em Zero-Trust BFF, o SSR não recebe e-mail privado em claro: decifra apenas no browser.
  const sensitivePii = useOwnerSensitivePii(
    Boolean(owner.username && !owner.contact?.accountEmail)
  );
  const serverEmail = owner.contact?.accountEmail || sensitivePii.data?.email || undefined;
  const [savedEmail, setSavedEmail] = useState<{ from?: string; email?: string }>({});
  const currentEmail = savedEmail.from === serverEmail ? savedEmail.email : serverEmail;

  const handleSaveEcclesiastical = async (id: string): Promise<string> => {
    if (role === 'supporter') {
      await updateHeader({ faithCommunityId: id || null });
    } else {
      await updateAbout({ faithCommunityId: id || null });
    }
    notify('Dados eclesiásticos atualizados com sucesso!', 'success');
    router.refresh();
    return id;
  };

  const handleSaveAgency = async (id: string): Promise<string> => {
    await updateAbout({ missionaryAgencyId: id });
    notify('Agência missionária atualizada com sucesso!', 'success');
    router.refresh();
    return id;
  };

  return (
    <Box sx={{ maxWidth: 860, mx: 'auto', pb: 8, minWidth: 0, ...SETTINGS_FIELDS_SX }}>
      <Box sx={{ display: 'flex', mb: 2 }}>
        <BackToProfile role={role} />
      </Box>

      {/* The page's one h1 (WCAG 2.4.6): every section below is an h2. */}
      <Typography
        component="h1"
        variant="h5"
        sx={{ fontWeight: 700, mb: 2, fontSize: { xs: '1.375rem', sm: '1.5rem', md: '1.75rem' } }}
      >
        Configurações de Conta
      </Typography>

      <QuickNav role={role} />

      <Stack spacing={4}>
        <Card
          id="appearance-section"
          component="section"
          aria-labelledby="appearance-title"
          variant="outlined"
          sx={SECTION_CARD_SX}
        >
          <CardHeader
            avatar={<PaletteOutlinedIcon color="primary" aria-hidden />}
            title="Aparência"
            subheader="Escolha entre o modo claro e o modo escuro"
            slotProps={sectionHeaderSlots('appearance-title')}
          />
          <Divider />
          <CardContent sx={SECTION_CONTENT_SX}>
            <Box sx={{ maxWidth: { xs: '100%', sm: 360 } }}>
              <ThemeModeSwitch labelledBy="appearance-title" />
            </Box>
          </CardContent>
        </Card>

        <Card
          id="credentials-section"
          component="section"
          aria-labelledby="credentials-title"
          variant="outlined"
          sx={SECTION_CARD_SX}
        >
          <CardHeader
            avatar={<LockOutlinedIcon color="primary" aria-hidden />}
            title="Credenciais de Acesso"
            subheader="Gerencie seu e-mail de login e redefinição de senha com segurança"
            slotProps={sectionHeaderSlots('credentials-title')}
          />
          <Divider />
          <CardContent sx={SECTION_CONTENT_SX}>
            <Stack spacing={4}>
              <EmailChangeForm
                currentEmail={currentEmail}
                onChanged={(email) => setSavedEmail({ from: serverEmail, email })}
              />
              <Divider />
              <PasswordChangeForm currentEmail={currentEmail} />
            </Stack>
          </CardContent>
        </Card>

        <CatalogLinkSection
          id="ecclesiastical-section"
          kind="faithCommunities"
          icon={<ChurchOutlinedIcon color="primary" aria-hidden />}
          title="Dados Eclesiásticos"
          subheader="Escolha ou edite os dados da sua Comunidade de Fé (Igreja) na plataforma"
          selectLabel={
            role === 'supporter'
              ? 'Comunidade de Fé (Igreja) (opcional)'
              : 'Comunidade de Fé (Igreja)'
          }
          hint="Digite o nome para buscar. Não encontrou a sua? Escolha “Adicionar Comunidade de Fé” para cadastrá-la com o pastor responsável. Você também pode editar os dados da comunidade selecionada ou limpar o campo para desvincular."
          saveLabel="Salvar Dados Eclesiásticos"
          cancelLabel="Cancelar alterações dos dados eclesiásticos"
          savedId={owner.about.faithCommunityId}
          savedName={owner.about.faithCommunity}
          onSave={handleSaveEcclesiastical}
          onCommunityUpdated={() => {
            notify('Dados da comunidade de fé atualizados com sucesso!', 'success');
            router.refresh();
          }}
        />

        {role === 'missionary' && (
          <CatalogLinkSection
            id="agency-section"
            kind="missionaryAgencies"
            icon={<BusinessOutlinedIcon color="primary" aria-hidden />}
            title="Agência Missionária"
            subheader="Escolha a organização missionária à qual seu ministério está vinculado"
            selectLabel="Agência Missionária"
            required
            hint="Digite o nome para buscar. A agência pode ser trocada, mas não removida. Não encontrou a sua? Escolha “Adicionar Agência Missionária” para cadastrá-la."
            saveLabel="Salvar Agência Missionária"
            cancelLabel="Cancelar alterações da agência missionária"
            savedId={owner.about.missionaryAgencyId}
            savedName={owner.about.missionaryAgency}
            onSave={handleSaveAgency}
          />
        )}

        <ActiveSessionsSection />

        <AccountClosureSection role={role} />

        <Box sx={{ display: 'flex', justifyContent: { sm: 'flex-end' } }}>
          <BackToProfile role={role} />
        </Box>
      </Stack>
    </Box>
  );
}
