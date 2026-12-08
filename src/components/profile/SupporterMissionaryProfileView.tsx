'use client';

import { useState } from 'react';
import { useGuestAction } from '@/components/common/GuestActionPrompt';
import Image from 'next/image';
import BookmarkBorderOutlinedIcon from '@mui/icons-material/BookmarkBorderOutlined';
import BookmarkIcon from '@mui/icons-material/Bookmark';
import FavoriteBorderOutlinedIcon from '@mui/icons-material/FavoriteBorderOutlined';
import FavoriteIcon from '@mui/icons-material/Favorite';
import PersonIcon from '@mui/icons-material/Person';
import ShareOutlinedIcon from '@mui/icons-material/ShareOutlined';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import Typography from '@mui/material/Typography';
import PillButton from '@/components/common/PillButton';
import MissionaryCampaignSection from '@/components/campaign/MissionaryCampaignSection';
import PublicImpactProject from '@/components/profile/PublicImpactProject';
import type { ImpactProjectData, ProfileAboutData, ProfileData, SavedPost } from '@/types/profile';
import ProfileSummaryCard from '@/components/profile/ProfileSummaryCard';
import { getMockCampaignForMissionary } from '@/mocks/campaign';
import { mockProfile, mockSavedPosts } from '@/mocks/profile';
import { useFeedbackStore } from '@/stores/feedbackStore';
import type { CampaignData } from '@/types/campaign';
import ExampleDataBadge from '@/components/common/ExampleDataBadge';
import AboutDivider from '@/components/profile/AboutDivider';

type SupporterTabKey = 'sobre' | 'projetos' | 'postagens' | 'campanha';

/** Tabs still showing example data, read by screen readers with the badge. */
const EXAMPLE_TAB_SUBJECTS: Record<Exclude<SupporterTabKey, 'sobre' | 'projetos'>, string> = {
  postagens: 'postagens',
  campanha: 'campanha',
};

const supporterTabs: { key: SupporterTabKey; label: string; mobileLabel?: string }[] = [
  { key: 'sobre', label: 'Sobre' },
  { key: 'projetos', label: 'Projetos de Impacto', mobileLabel: 'Projetos' },
  { key: 'postagens', label: 'Postagens' },
  { key: 'campanha', label: 'Campanha' },
];

type DetailRowProps = {
  label: string;
  value: string;
};

function DetailRow({ label, value }: DetailRowProps) {
  return (
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={{ xs: 0.25, sm: 1 }}>
      <Typography variant="body2" sx={{ fontWeight: 700, flexShrink: 0, color: 'primary.main' }}>
        {label}:
      </Typography>
      <Typography variant="body2" color="text.primary">
        {value}
      </Typography>
    </Stack>
  );
}

/** The missionary's "Sobre" as a supporter sees it. */
export function MissionaryAboutSection({ data }: { data: ProfileAboutData }) {
  const hasDetails = Boolean(
    data.originLocation || data.currentLocation || data.missionaryAgency || data.faithCommunity
  );
  const parts = [
    data.introduction && {
      key: 'bio',
      node: (
        <Typography variant="body2" sx={{ lineHeight: 1.6, color: 'text.primary' }}>
          {data.introduction}
        </Typography>
      ),
    },
    data.missionHistory && {
      key: 'story',
      node: (
        <Box>
          <Typography variant="body2" sx={{ fontWeight: 700, mb: 1, color: 'primary.main' }}>
            Resumo da história em missões:
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.6 }}>
            {data.missionHistory}
          </Typography>
        </Box>
      ),
    },
    hasDetails && {
      key: 'details',
      node: (
        <Stack spacing={1.25}>
          {data.originLocation && <DetailRow label="Local de origem" value={data.originLocation} />}
          {data.currentLocation && (
            <DetailRow label="Local de atuação atual" value={data.currentLocation} />
          )}
          {data.missionaryAgency && (
            <DetailRow label="Agência Missionária" value={data.missionaryAgency} />
          )}
          {data.faithCommunity ? (
            <DetailRow label="Comunidade de fé" value={data.faithCommunity} />
          ) : null}
        </Stack>
      ),
    },
    data.prayerRequests && {
      key: 'prayer',
      node: (
        <Box>
          <Typography variant="body2" sx={{ fontWeight: 700, mb: 1, color: 'primary.main' }}>
            Pedidos de oração:
          </Typography>
          <Typography variant="body2" sx={{ fontStyle: 'italic', color: 'text.secondary' }}>
            {data.prayerRequests}
          </Typography>
        </Box>
      ),
    },
    data.lifeVerse && {
      key: 'verse',
      node: <DetailRow label="Versículo para a vida" value={data.lifeVerse} />,
    },
  ].filter((part): part is { key: string; node: React.JSX.Element } => Boolean(part));

  return (
    <Card
      component="section"
      elevation={0}
      sx={{
        borderRadius: { xs: 2, sm: 3 },
        border: '1px solid',
        borderColor: 'divider',
        boxShadow: 'var(--app-shadow-sm)',
        bgcolor: 'background.paper',
      }}
    >
      <CardContent
        sx={{
          p: { xs: 2.5, sm: 3.5, md: 4 },
          '&:last-child': { pb: { xs: 2.5, sm: 3.5, md: 4 } },
        }}
      >
        <Stack spacing={{ xs: 2, sm: 2.5 }}>
          <Typography component="h2" variant="h6" color="primary.main" sx={{ fontWeight: 700 }}>
            Sobre
          </Typography>

          {/* NOTE: a divider between every part that has content, never a stray one */}
          {parts.map((part, index) => (
            <Stack key={part.key} spacing={{ xs: 2, sm: 2.5 }}>
              {index > 0 ? <AboutDivider /> : null}
              {part.node}
            </Stack>
          ))}
        </Stack>
      </CardContent>
    </Card>
  );
}

type SupporterMissionaryProfileViewProps = {
  profile?: ProfileData;
  posts?: SavedPost[];
  campaign?: CampaignData | null;
  /** The missionary's real project (RF 9.3); `null` when there is none. */
  impactProject?: ImpactProjectData | null;
};

export default function SupporterMissionaryProfileView({
  profile = mockProfile,
  posts = mockSavedPosts,
  campaign,
  impactProject,
}: SupporterMissionaryProfileViewProps) {
  const { blockGuestAction, prompt } = useGuestAction();
  const [activeTab, setActiveTab] = useState<SupporterTabKey>('sobre');
  const notify = useFeedbackStore((s) => s.notify);

  const missionaryCampaign =
    campaign !== undefined ? campaign : getMockCampaignForMissionary(profile.username);

  // Filtra rigorosamente para exibir apenas as postagens deste missionário específico
  const missionaryPosts = posts.filter(
    (p) =>
      p.authorUsername?.toLowerCase() === profile.username.toLowerCase() ||
      p.authorName?.toLowerCase() === profile.displayName.toLowerCase()
  );

  // Estados de oração interativos para as postagens
  const [prayedState, setPrayedState] = useState<
    Record<string, { count: number; active: boolean }>
  >(() => {
    const initial: Record<string, { count: number; active: boolean }> = {};
    posts.forEach((p) => {
      initial[p.id] = { count: p.prayersCount ?? 0, active: !!p.hasPrayed };
    });
    return initial;
  });

  // Estados de curtida interativos
  const [likedPosts, setLikedPosts] = useState<Record<string, boolean>>({});
  // Estados de salvos interativos
  const [savedPostsState, setSavedPostsState] = useState<Record<string, boolean>>({});

  const togglePrayer = (id: string) => {
    if (blockGuestAction('registrar orações')) return;
    setPrayedState((prev) => {
      const current = prev[id] || { count: 0, active: false };
      return {
        ...prev,
        [id]: {
          count: current.active ? current.count - 1 : current.count + 1,
          active: !current.active,
        },
      };
    });
  };

  const toggleLike = (id: string) => {
    if (blockGuestAction('curtir postagens')) return;
    setLikedPosts((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleSave = (id: string) => {
    if (blockGuestAction('salvar postagens')) return;
    const next = !(savedPostsState[id] ?? false);
    setSavedPostsState((prev) => ({ ...prev, [id]: next }));
    notify(next ? 'Postagem salva aos seus favoritos!' : 'Postagem removida dos salvos.');
  };

  const handleShare = async () => {
    // Only confirms a copy that happened; a failure is announced too (WCAG 3.3.1, 4.1.3).
    try {
      await navigator.clipboard.writeText(window.location.href);
      notify('Link copiado para a área de transferência!');
    } catch {
      notify('Não foi possível copiar o link. Copie o endereço da barra do navegador.', 'error');
    }
  };

  return (
    <Stack spacing={{ xs: 2, sm: 2.5 }}>
      {/* 1. Header do Perfil do Missionário (Modo Apoiador: sem editar perfil, com botão Ofertar) */}
      <ProfileSummaryCard profile={profile} isOwnProfile={false} viewerRole="supporter" />

      {/* 2. Navegação em Abas */}
      <Paper
        elevation={0}
        sx={{
          borderRadius: { xs: 2, sm: 3 },
          border: '1px solid',
          borderColor: 'divider',
          boxShadow: 'var(--app-shadow-sm)',
          overflow: 'hidden',
          bgcolor: 'background.paper',
        }}
      >
        <Tabs
          value={activeTab}
          onChange={(_, newValue: SupporterTabKey) => setActiveTab(newValue)}
          variant="scrollable"
          scrollButtons={false}
          aria-label="Abas do perfil missionário"
          sx={{
            minHeight: { xs: 48, sm: 52 },
            '& .MuiTabs-indicator': {
              height: 3,
              bgcolor: 'accent.main',
            },
            '& .MuiTab-root': {
              minHeight: { xs: 48, sm: 52 },
              minWidth: { xs: 'max-content', md: 0 },
              px: { xs: 2.5, sm: 3.5 },
              color: 'var(--app-nav-rest)',
              fontSize: { xs: '0.8125rem', sm: '0.875rem' },
              fontWeight: 700,
              flex: { md: 1 },
              maxWidth: 'none',
            },
            '& .Mui-selected': {
              color: 'accent.main',
            },
          }}
        >
          {supporterTabs.map(({ key, label, mobileLabel }) => (
            <Tab
              key={key}
              value={key}
              label={
                <span>
                  <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
                    {label}
                  </Box>
                  <Box component="span" sx={{ display: { xs: 'inline', sm: 'none' } }}>
                    {mobileLabel || label}
                  </Box>
                </span>
              }
              disableRipple
            />
          ))}
        </Tabs>
      </Paper>

      {/* 3. Conteúdo da Aba Ativa */}
      {activeTab === 'sobre' && <MissionaryAboutSection data={profile.about} />}

      {/* Header, stats, "Sobre" and the project are real; these tabs have no API yet. */}
      {activeTab !== 'sobre' && activeTab !== 'projetos' && (
        <ExampleDataBadge
          subject={EXAMPLE_TAB_SUBJECTS[activeTab]}
          sx={{ alignSelf: 'flex-start' }}
        />
      )}

      {activeTab === 'projetos' && (
        <PublicImpactProject
          project={impactProject === undefined ? (profile.impactProject ?? null) : impactProject}
          missionaryName={profile.displayName}
          username={profile.username}
        />
      )}

      {activeTab === 'postagens' && (
        <Stack spacing={{ xs: 2, sm: 2.5 }}>
          {missionaryPosts.length === 0 ? (
            <Card
              elevation={0}
              sx={{
                borderRadius: { xs: 2, sm: 3 },
                border: '1px solid',
                borderColor: 'divider',
                p: { xs: 3, sm: 4 },
                textAlign: 'center',
              }}
            >
              <Typography variant="body1" color="text.secondary">
                Nenhuma postagem publicada por este missionário ainda.
              </Typography>
            </Card>
          ) : (
            missionaryPosts.map((post) => {
              const prayer = prayedState[post.id] || {
                count: post.prayersCount ?? 0,
                active: !!post.hasPrayed,
              };
              const isLiked = likedPosts[post.id] ?? false;
              const isSaved = savedPostsState[post.id] ?? false;
              const totalLikes = (post.likesCount ?? 0) + (isLiked ? 1 : 0);

              return (
                <Card
                  key={post.id}
                  component="article"
                  elevation={0}
                  sx={{
                    borderRadius: { xs: 2, sm: 3 },
                    border: '1px solid',
                    borderColor: 'divider',
                    boxShadow: 'var(--app-shadow-sm)',
                    bgcolor: 'background.paper',
                  }}
                >
                  <CardContent
                    sx={{
                      p: { xs: 2, sm: 3, md: 3.5 },
                      '&:last-child': { pb: { xs: 2, sm: 3, md: 3.5 } },
                    }}
                  >
                    <Stack spacing={{ xs: 1.75, sm: 2 }}>
                      {/* Header da Postagem: Autor + Badge */}
                      <Stack
                        direction="row"
                        spacing={1.5}
                        sx={{ alignItems: 'center', justifyContent: 'space-between' }}
                      >
                        <Stack
                          direction="row"
                          spacing={1.5}
                          sx={{ alignItems: 'center', minWidth: 0 }}
                        >
                          <Avatar
                            sx={{
                              width: { xs: 44, sm: 48 },
                              height: { xs: 44, sm: 48 },
                              bgcolor: 'avatar.main',
                              color: 'avatar.contrastText',
                              border: '1.5px solid',
                              borderColor: 'divider',
                              flexShrink: 0,
                            }}
                          >
                            <PersonIcon sx={{ fontSize: { xs: 28, sm: 32 } }} />
                          </Avatar>
                          <Box sx={{ minWidth: 0 }}>
                            <Typography
                              component="p"
                              variant="subtitle2"
                              color="text.primary"
                              sx={{ fontWeight: 700, lineHeight: 1.2 }}
                            >
                              {post.authorName}
                            </Typography>
                            <Typography
                              variant="caption"
                              color="text.secondary"
                              sx={{ fontSize: { xs: '0.75rem', sm: '0.8125rem' } }}
                            >
                              {post.createdAt}
                            </Typography>
                          </Box>
                        </Stack>

                        <Chip
                          label={
                            post.type === 'prayer'
                              ? 'ORAÇÃO'
                              : post.type === 'campaign'
                                ? 'CAMPANHA'
                                : 'ATUALIZAÇÃO'
                          }
                          size="small"
                          sx={{
                            // Only the post type varies here; the scheme half lives
                            // in the CSS variables, so this is right on first paint.
                            bgcolor:
                              post.type === 'campaign'
                                ? 'var(--app-chip-warn-bg)'
                                : 'var(--app-chip-info-bg)',
                            color:
                              post.type === 'campaign'
                                ? 'var(--app-chip-warn-fg)'
                                : 'var(--app-chip-info-fg)',
                            border: '1px solid',
                            borderColor:
                              post.type === 'campaign'
                                ? 'var(--app-chip-warn-border)'
                                : 'var(--app-chip-info-border)',
                            fontWeight: 700,
                            fontSize: '0.7rem',
                            letterSpacing: '0.05em',
                            borderRadius: 1.5,
                            px: 0.5,
                          }}
                        />
                      </Stack>

                      {/* Conteúdo da Postagem */}
                      <Typography
                        variant="body2"
                        color="text.primary"
                        sx={{
                          fontSize: { xs: '0.875rem', sm: '0.9375rem' },
                          lineHeight: 1.6,
                        }}
                      >
                        {post.content}
                      </Typography>

                      {/* Imagem opcional */}
                      {post.imageUrl && (
                        <Box
                          sx={{
                            position: 'relative',
                            width: '100%',
                            maxWidth: { sm: 640 },
                            aspectRatio: '16 / 10',
                            alignSelf: 'center',
                            overflow: 'hidden',
                            borderRadius: 2,
                            bgcolor: 'surface.main',
                          }}
                        >
                          <Image
                            src={post.imageUrl}
                            alt="Imagem da postagem"
                            fill
                            sizes="(max-width: 600px) 100vw, 640px"
                            style={{ objectFit: 'cover' }}
                          />
                        </Box>
                      )}

                      {/* Barra de Ações Interativas (Sem bloqueios para apoiador autenticado) */}
                      <Stack
                        direction="row"
                        spacing={1}
                        sx={{
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          pt: 0.5,
                        }}
                      >
                        <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
                          <IconButton
                            aria-label={isLiked ? 'Descurtir postagem' : 'Curtir postagem'}
                            size="small"
                            color="primary"
                            sx={{ minWidth: 44, minHeight: 44 }}
                            onClick={() => toggleLike(post.id)}
                          >
                            {isLiked ? (
                              <FavoriteIcon sx={{ fontSize: 20, color: 'error.main' }} />
                            ) : (
                              <FavoriteBorderOutlinedIcon sx={{ fontSize: 20 }} />
                            )}
                          </IconButton>
                          <Typography
                            variant="body2"
                            color="text.secondary"
                            sx={{ fontWeight: 600, mr: 1, minWidth: 20 }}
                          >
                            {totalLikes}
                          </Typography>

                          <IconButton
                            aria-label={isSaved ? 'Remover dos salvos' : 'Salvar postagem'}
                            size="small"
                            color="primary"
                            sx={{ minWidth: 44, minHeight: 44 }}
                            onClick={() => toggleSave(post.id)}
                          >
                            {isSaved ? (
                              <BookmarkIcon sx={{ fontSize: 20, color: 'primary.main' }} />
                            ) : (
                              <BookmarkBorderOutlinedIcon sx={{ fontSize: 20 }} />
                            )}
                          </IconButton>

                          <IconButton
                            aria-label="Compartilhar postagem"
                            size="small"
                            color="primary"
                            sx={{ minWidth: 44, minHeight: 44 }}
                            onClick={handleShare}
                          >
                            <ShareOutlinedIcon sx={{ fontSize: 20 }} />
                          </IconButton>
                        </Stack>

                        {/* Botão de Ação "Orar · {count}" */}
                        <PillButton
                          tone={prayer.active ? 'cta' : 'primarySoftOutline'}
                          size="small"
                          onClick={() => togglePrayer(post.id)}
                          // The fill is not the only cue for "I prayed" (WCAG 1.4.1, 4.1.2).
                          aria-pressed={prayer.active}
                          sx={{
                            minHeight: 44,
                            px: { xs: 1.75, sm: 2.25 },
                            py: 0.5,
                            fontSize: { xs: '0.8125rem', sm: '0.875rem' },
                            fontWeight: 600,
                          }}
                        >
                          Orar · {prayer.count}
                        </PillButton>
                      </Stack>
                    </Stack>
                  </CardContent>
                </Card>
              );
            })
          )}
        </Stack>
      )}

      {activeTab === 'campanha' && (
        <MissionaryCampaignSection
          campaign={missionaryCampaign}
          missionaryName={profile.displayName}
          isOwnProfile={false}
        />
      )}

      {prompt}
    </Stack>
  );
}
