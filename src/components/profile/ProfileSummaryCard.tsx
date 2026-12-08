'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import PlaceOutlinedIcon from '@mui/icons-material/PlaceOutlined';
import PersonIcon from '@mui/icons-material/Person';
import ShareOutlinedIcon from '@mui/icons-material/ShareOutlined';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useGuestAction } from '@/components/common/GuestActionPrompt';
import PillButton from '@/components/common/PillButton';
import PhotoLightbox from '@/components/common/PhotoLightbox';
import ExampleDataBadge from '@/components/common/ExampleDataBadge';
import ContactModal from '@/components/profile/ContactModal';
import DonationModal from '@/components/profile/DonationModal';
import ReportKebabMenu from '@/components/report/ReportKebabMenu';
import { useFeedbackStore } from '@/stores/feedbackStore';
import { focusVisibleSx } from '@/theme/theme';
import type { ProfileData } from '@/types/profile';

type ProfileSummaryCardProps = {
  profile: ProfileData;
  isOwnProfile?: boolean;
  viewerRole?: 'visitor' | 'supporter' | 'missionary';
  followHref?: string;
  supportHref?: string;
  contactHref?: string;
  isFollowingInitial?: boolean;
  onFollowToggle?: (following: boolean) => void;
  onDonate?: () => void;
};

const actionSx = {
  px: { xs: 1.5, sm: 1.75 },
  py: { xs: 0.5, sm: 0.25 },
  fontSize: { xs: '0.8125rem', sm: '0.8125rem' },
  fontWeight: 600,
  whiteSpace: 'nowrap' as const,
  minHeight: { xs: 44, sm: 32 },
  justifyContent: 'center',
};

export default function ProfileSummaryCard(props: ProfileSummaryCardProps) {
  return (
    <Suspense fallback={null}>
      <ProfileSummaryCardContent {...props} />
    </Suspense>
  );
}

function ProfileSummaryCardContent({
  profile,
  isOwnProfile = true,
  viewerRole = 'visitor',
  followHref,
  supportHref,
  isFollowingInitial = false,
  onFollowToggle,
  onDonate,
}: ProfileSummaryCardProps) {
  const { isGuest, blockGuestAction, prompt } = useGuestAction();
  const notify = useFeedbackStore((s) => s.notify);
  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [donationModalOpen, setDonationModalOpen] = useState(false);
  const [isFollowing, setIsFollowing] = useState(isFollowingInitial);
  const [photoOpen, setPhotoOpen] = useState(false);

  const {
    username,
    displayName,
    roleDescription,
    location = '',
    projectsCount = 0,
    postsCount = 0,
    campaignsCount = 0,
    supportersCount = 0,
    followingCount = 0,
    statsAreExample = false,
    role = 'missionary',
  } = profile;

  // The photo is changed only in "Editar perfil"; the header just shows it.
  const photoSrc = profile.avatarUrl || undefined;

  const isSupporterProfile = role === 'supporter';
  const isOwnSupporter = isOwnProfile && isSupporterProfile;
  const showLocation = !isSupporterProfile;

  const statsList = isSupporterProfile
    ? []
    : isOwnProfile
      ? [
          { label: 'projetos', value: projectsCount },
          { label: 'postagens', value: postsCount },
          { label: 'campanhas', value: campaignsCount },
          { label: 'apoiadores', value: supportersCount },
          { label: 'seguindo', value: followingCount },
        ]
      : [
          { label: 'projetos', value: projectsCount },
          { label: 'postagens', value: postsCount },
          { label: 'campanhas', value: campaignsCount },
        ];

  const handleShare = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      notify('Link do perfil copiado.');
    } catch {
      notify('Não foi possível copiar o link. Copie o endereço da página manualmente.', 'error');
    }
  };

  const editHref = isSupporterProfile ? '/profile/supporter/edit-profile' : '/profile/edit-profile';

  const avatar = (
    <Avatar
      src={photoSrc}
      alt={photoSrc ? `Foto de perfil de ${displayName}` : ''}
      sx={{
        width: { xs: 72, sm: 88, md: 96 },
        height: { xs: 72, sm: 88, md: 96 },
        bgcolor: 'avatar.main',
        color: 'avatar.contrastText',
        border: '1.5px solid',
        borderColor: 'divider',
      }}
    >
      <PersonIcon aria-hidden sx={{ fontSize: { xs: 44, sm: 54, md: 60 } }} />
    </Avatar>
  );

  return (
    <Card
      elevation={0}
      sx={{
        borderRadius: { xs: 2, sm: 3 },
        border: '1px solid',
        borderColor: 'divider',
        boxShadow: 'var(--app-shadow-sm)',
        bgcolor: 'background.paper',
        position: 'relative',
      }}
    >
      {/* RF 16.1: kebab no canto superior direito do cabeçalho, só para visitantes */}
      {!isOwnProfile && (profile.userId || profile.username) ? (
        <ReportKebabMenu
          targetType="profile"
          targetId={profile.userId || profile.username}
          sx={{ position: 'absolute', top: 8, right: 8, zIndex: 1 }}
        />
      ) : null}
      <CardContent
        sx={{
          p: { xs: 2, sm: 3 },
          '&:last-child': { pb: { xs: 2, sm: 3 } },
        }}
      >
        <Stack spacing={{ xs: 2, sm: 2.5 }}>
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={{ xs: 2, sm: 3 }}
            sx={{
              alignItems: { xs: 'stretch', sm: 'flex-start' },
              justifyContent: 'space-between',
            }}
          >
            <Stack
              direction="row"
              spacing={{ xs: 1.75, sm: 2.5 }}
              sx={{ alignItems: 'flex-start', minWidth: 0, flex: 1 }}
            >
              <Box sx={{ flexShrink: 0 }}>
                {photoSrc ? (
                  <ButtonBase
                    aria-label={`Ampliar foto de perfil de ${displayName}`}
                    aria-haspopup="dialog"
                    onClick={() => setPhotoOpen(true)}
                    sx={(theme) => ({
                      borderRadius: '50%',
                      cursor: 'zoom-in',
                      ...focusVisibleSx(theme),
                    })}
                  >
                    {avatar}
                  </ButtonBase>
                ) : (
                  avatar
                )}
              </Box>

              <Stack spacing={0.5} sx={{ minWidth: 0, flex: 1, textAlign: 'left' }}>
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ fontSize: { xs: '0.8125rem', sm: '0.875rem' } }}
                >
                  @{username}
                </Typography>
                <Typography
                  variant="h5"
                  component="h1"
                  color="text.primary"
                  sx={{
                    fontWeight: 700,
                    fontSize: { xs: '1.25rem', sm: '1.5rem' },
                    lineHeight: 1.2,
                    wordBreak: 'break-word',
                  }}
                >
                  {displayName}
                </Typography>
                {roleDescription?.trim() ? (
                  <Typography
                    variant="body1"
                    sx={{
                      fontWeight: 700,
                      fontSize: { xs: '0.875rem', sm: '1rem' },
                      pt: 0.25,
                      color: (theme) =>
                        theme.palette.mode === 'dark' ? 'connection.main' : 'primary.main',
                      wordBreak: 'break-word',
                    }}
                  >
                    {roleDescription}
                  </Typography>
                ) : isOwnProfile ? (
                  <Typography
                    component={Link}
                    href={editHref}
                    variant="body2"
                    sx={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      alignSelf: 'flex-start',
                      minHeight: 44,
                      fontSize: { xs: '0.8125rem', sm: '0.875rem' },
                      color: 'primary.main',
                      textDecoration: 'underline',
                      textUnderlineOffset: 3,
                      '&:active': { color: 'primary.dark' },
                    }}
                  >
                    Adicione sua biografia
                  </Typography>
                ) : null}
                {showLocation && location?.trim() ? (
                  <Stack
                    direction="row"
                    spacing={0.5}
                    sx={{
                      alignItems: 'center',
                      pt: 0.25,
                      color: (theme) =>
                        theme.palette.mode === 'dark' ? 'text.primary' : 'primary.main',
                    }}
                  >
                    <PlaceOutlinedIcon sx={{ fontSize: { xs: 18, sm: 20 } }} />
                    <Typography
                      variant="body2"
                      sx={{
                        fontWeight: 500,
                        fontSize: { xs: '0.8125rem', sm: '0.875rem' },
                        color: 'inherit',
                        wordBreak: 'break-word',
                      }}
                    >
                      {location}
                    </Typography>
                  </Stack>
                ) : null}
              </Stack>
            </Stack>

            {isOwnSupporter ? (
              <PillButton
                href={editHref}
                tone="cta"
                size="small"
                sx={{ ...actionSx, alignSelf: { xs: 'stretch', sm: 'flex-start' } }}
              >
                Editar perfil
              </PillButton>
            ) : null}

            {statsList.length > 0 ? (
              <Stack
                spacing={1}
                sx={{ alignItems: { xs: 'flex-start', sm: 'flex-end' }, minWidth: 0 }}
              >
                {statsAreExample ? <ExampleDataBadge subject="estatísticas do perfil" /> : null}
                <Stack
                  direction="row"
                  spacing={{ xs: 2, sm: 2.5, md: 3 }}
                  useFlexGap
                  sx={{
                    flexWrap: 'wrap',
                    justifyContent: { xs: 'flex-start', sm: 'flex-end' },
                    alignItems: 'flex-start',
                    flexShrink: 0,
                    minWidth: 0,
                  }}
                >
                  {statsList.map((stat) => (
                    <Stack
                      key={stat.label}
                      spacing={0.25}
                      sx={{ alignItems: 'center', minWidth: { xs: 56, sm: 64 } }}
                    >
                      <Typography
                        component="p"
                        variant="h6"
                        color="text.primary"
                        sx={{
                          fontWeight: 700,
                          fontSize: { xs: '1.125rem', sm: '1.25rem' },
                          lineHeight: 1.2,
                        }}
                      >
                        {stat.value}
                      </Typography>
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        sx={{
                          fontSize: { xs: '0.75rem', sm: '0.8125rem' },
                          fontWeight: 500,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {stat.label}
                      </Typography>
                    </Stack>
                  ))}
                </Stack>
              </Stack>
            ) : null}
          </Stack>

          {!isOwnSupporter ? (
            <Stack
              direction={{ xs: isGuest && !isOwnProfile ? 'column' : 'row', sm: 'row' }}
              spacing={{ xs: 1, sm: 1.25 }}
              useFlexGap
              sx={{
                flexWrap: 'wrap',
                alignItems: { xs: isGuest && !isOwnProfile ? 'stretch' : 'center', sm: 'center' },
              }}
            >
              {isOwnProfile ? (
                <>
                  <PillButton href={editHref} tone="cta" size="small" sx={actionSx}>
                    Editar perfil
                  </PillButton>
                  <PillButton
                    tone="primarySoftOutline"
                    size="small"
                    onClick={() => setContactModalOpen(true)}
                    sx={actionSx}
                  >
                    Contato
                  </PillButton>
                </>
              ) : (
                <>
                  {!isGuest && followHref && viewerRole === 'visitor' ? (
                    <PillButton href={followHref} tone="cta" size="small" sx={actionSx}>
                      Seguir
                    </PillButton>
                  ) : (
                    <PillButton
                      tone="cta"
                      size="small"
                      onClick={() => {
                        if (blockGuestAction('seguir missionários')) return;
                        const next = !isFollowing;
                        setIsFollowing(next);
                        onFollowToggle?.(next);
                      }}
                      sx={actionSx}
                    >
                      {isFollowing ? 'Seguindo' : 'Seguir'}
                    </PillButton>
                  )}
                  <PillButton
                    href={
                      !isGuest && supportHref && viewerRole === 'visitor' ? supportHref : undefined
                    }
                    tone="softBlue"
                    size="small"
                    onClick={
                      !isGuest && supportHref && viewerRole === 'visitor'
                        ? undefined
                        : () => {
                            if (blockGuestAction('doar para este missionário')) return;
                            setDonationModalOpen(true);
                            onDonate?.();
                          }
                    }
                    sx={actionSx}
                  >
                    Ofertar
                  </PillButton>
                  <PillButton
                    tone="primarySoftOutline"
                    size="small"
                    onClick={() => setContactModalOpen(true)}
                    sx={actionSx}
                  >
                    Entrar em contato
                  </PillButton>
                </>
              )}

              {/* NOTE: only the owner supporter has no share, and this row is not theirs. */}
              <PillButton
                tone="primarySoftOutline"
                size="small"
                aria-label="Compartilhar perfil"
                onClick={handleShare}
                sx={{
                  ...actionSx,
                  px: { xs: 1.25, sm: 0.75 },
                  minWidth: { xs: 44, sm: 32 },
                }}
              >
                <ShareOutlinedIcon sx={{ fontSize: 20 }} aria-hidden />
              </PillButton>
            </Stack>
          ) : null}
        </Stack>
      </CardContent>

      {prompt}
      <ContactModal
        open={contactModalOpen}
        onClose={() => setContactModalOpen(false)}
        contact={profile.contact}
        isOwnProfile={isOwnProfile}
      />

      <DonationModal
        open={donationModalOpen}
        onClose={() => setDonationModalOpen(false)}
        missionaryName={displayName}
        isOwnProfile={isOwnProfile}
        financialConfig={profile.financial}
      />
      {photoSrc ? (
        <PhotoLightbox
          slides={[{ src: photoSrc, alt: `Foto de perfil de ${displayName}` }]}
          index={photoOpen ? 0 : null}
          onClose={() => setPhotoOpen(false)}
        />
      ) : null}
    </Card>
  );
}
