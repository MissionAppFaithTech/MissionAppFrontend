'use client';

import { useState } from 'react';
import Image from 'next/image';
import CollectionsOutlinedIcon from '@mui/icons-material/CollectionsOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import NavigateBeforeIcon from '@mui/icons-material/NavigateBefore';
import NavigateNextIcon from '@mui/icons-material/NavigateNext';
import PlayCircleOutlinedIcon from '@mui/icons-material/PlayCircleOutlined';
import VolunteerActivismIcon from '@mui/icons-material/VolunteerActivism';
import ZoomInIcon from '@mui/icons-material/ZoomIn';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import AuthRequiredDialog from '@/components/common/AuthRequiredDialog';
import PhotoLightbox from '@/components/common/PhotoLightbox';
import PillButton from '@/components/common/PillButton';
import DonationModal from '@/components/profile/DonationModal';
import ReportKebabMenu from '@/components/report/ReportKebabMenu';
import { getVideoEmbedUrl, getYouTubeEmbedUrl } from '@/lib/youtube';
import { BUTTON_BORDER_RADIUS } from '@/theme/theme';
import type { ImpactProjectData } from '@/types/profile';

type ImpactProjectCardProps = {
  project?: ImpactProjectData;
  isOwnProfile?: boolean;
  missionaryName?: string;
  missionaryUsername?: string;
  onEdit?: () => void;
  /**
   * Set for an anonymous visitor: where login brings them back to. The project
   * stays readable (photos, video, description), but its actions ("Ofertar",
   * "Denunciar") ask them to log in or sign up first (RF 9.3).
   */
  guestReturnTo?: string;
};

export { getYouTubeEmbedUrl };

const defaultProject: ImpactProjectData = {
  id: 'proj-1',
  title: 'Projeto social na favela do Lixão',
  description:
    'Ajude-nos a construir uma escola cristã em uma favela da África do Sul. Neste lugar, as crianças quase não tem acesso a materiais educativos cristãos. Ter uma escola confessional cristã em lugar tão carente pode revolucionar uma geração inteira.\n\nPrecisamos de recursos para comprar tijolos, argamassa, cimento, areia, tinta, telhas, carteiras escolares, quadro, mesas, dentre outros.',
  imageUrl: '/images/projects/projeto-impacto.jpg',
  galleryImages: [
    '/landing-page/landing-page.png',
    '/images/projects/projeto-impacto.jpg',
    '/landing-page/background.png',
  ],
  videoUrl: 'https://youtu.be/Bll78RzRaaU',
  campaignTitle: 'Campanha de Educação & Esperança',
  campaignBadge: true,
};

export default function ImpactProjectCard({
  project = defaultProject,
  isOwnProfile = true,
  missionaryName = 'Samuel Mendonça',
  missionaryUsername,
  onEdit,
  guestReturnTo,
}: ImpactProjectCardProps) {
  const [donationModalOpen, setDonationModalOpen] = useState(false);
  // The action an anonymous visitor tried, shown in the "Entre para continuar" dialog.
  const [authAction, setAuthAction] = useState('');
  const [authOpen, setAuthOpen] = useState(false);
  const askToLogIn = (action: string) => {
    setAuthAction(action);
    setAuthOpen(true);
  };
  const isGuest = guestReturnTo !== undefined;
  const [carouselIndex, setCarouselIndex] = useState(0);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const bannerImage = project.bannerUrl || project.imageUrl;
  const galleryPhotos = project.galleryImages ?? project.images ?? [];
  const youtubeEmbedUrl = getVideoEmbedUrl(project.videoUrl || project.youtubeUrl);

  // NOTE: the arrows that call these only render with two or more photos.
  const handleNextSlide = () => {
    setCarouselIndex((prev) => (prev + 1) % galleryPhotos.length);
  };

  const handlePrevSlide = () => {
    setCarouselIndex((prev) => (prev - 1 + galleryPhotos.length) % galleryPhotos.length);
  };

  return (
    <>
      <Card
        component="article"
        elevation={0}
        sx={{
          borderRadius: { xs: 2, sm: 3 },
          border: '1px solid',
          borderColor: 'divider',
          boxShadow: 'var(--app-shadow-md)',
          overflow: 'hidden',
          bgcolor: 'background.paper',
        }}
      >
        {/* 1. Imagem de Capa / Banner do Projeto */}
        <Box sx={{ position: 'relative', width: '100%', height: { xs: 200, sm: 280, md: 320 } }}>
          {bannerImage ? (
            <Image
              src={bannerImage}
              alt={project.title}
              fill
              unoptimized={bannerImage.startsWith('http')}
              sizes="(max-width: 600px) 100vw, (max-width: 1200px) 80vw, 70vw"
              priority
              style={{ objectFit: 'cover' }}
            />
          ) : (
            <Box
              role="img"
              aria-label="Capa do projeto indisponível"
              sx={{
                width: '100%',
                height: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                bgcolor: 'action.hover',
                px: 2,
                textAlign: 'center',
              }}
            >
              <Typography variant="body2" color="text.secondary">
                {project.coverStatus === 'FAILED'
                  ? 'Não foi possível processar a capa. Envie outra imagem.'
                  : 'A capa está sendo processada.'}
              </Typography>
            </Box>
          )}

          {/* Editar (dono): sobre a capa, como o "Editar" do Sobre. */}
          {isOwnProfile ? (
            <Box
              sx={{
                position: 'absolute',
                top: { xs: 12, sm: 16 },
                right: { xs: 12, sm: 16 },
                // Solid ground under the soft outline so it reads over any photo, in both schemes.
                bgcolor: 'background.paper',
                borderRadius: BUTTON_BORDER_RADIUS,
              }}
            >
              <PillButton
                href="/profile/impact-projects/edit"
                tone="primarySoftOutline"
                size="small"
                aria-label="Editar projeto de impacto"
                onClick={onEdit}
                startIcon={<EditOutlinedIcon aria-hidden />}
                sx={{
                  minWidth: 44,
                  px: { xs: 1, sm: 1.75 },
                  '& .MuiButton-startIcon': { mr: { xs: 0, sm: 0.5 }, ml: 0 },
                }}
              >
                <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
                  Editar
                </Box>
              </PillButton>
            </Box>
          ) : null}

          {/* Selos / Badges sobrepostos ao banner */}
          <Box
            sx={{
              position: 'absolute',
              top: { xs: 12, sm: 16 },
              left: { xs: 12, sm: 16 },
              display: 'flex',
              gap: 1,
              flexWrap: 'wrap',
            }}
          >
            <Chip
              label="Projeto de Impacto"
              size="small"
              sx={{
                bgcolor: 'rgba(13, 43, 92, 0.9)',
                color: 'common.white',
                fontWeight: 700,
                fontSize: { xs: '0.7rem', sm: '0.75rem' },
                backdropFilter: 'blur(4px)',
              }}
            />
            {project.campaignBadge && (
              <Chip
                label="Campanha Ativa"
                size="small"
                sx={{
                  // Opaque: at 90% over a photo the composite fell to 3.37:1.
                  // A solid fill holds its ratio whatever the photo is behind it.
                  bgcolor: 'mission.main',
                  // The token, not hardcoded white: the fill is deep orange in light
                  // and vivid orange in dark, and each carries its own ink.
                  color: 'mission.contrastText',
                  fontWeight: 700,
                  fontSize: { xs: '0.7rem', sm: '0.75rem' },
                  backdropFilter: 'blur(4px)',
                }}
              />
            )}
          </Box>
        </Box>

        <CardContent
          sx={{
            p: { xs: 2, sm: 3, md: 4 },
            '&:last-child': { pb: { xs: 2, sm: 3, md: 4 } },
          }}
        >
          <Stack spacing={{ xs: 2.5, sm: 3 }}>
            {/* 2. Cabeçalho do Card: Título */}
            <Stack
              direction="row"
              sx={{ alignItems: 'flex-start', justifyContent: 'space-between', gap: 1 }}
            >
              <Box sx={{ minWidth: 0, flex: 1 }}>
                {project.campaignTitle && (
                  <Typography
                    variant="caption"
                    sx={{
                      color: 'accent.main',
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      display: 'block',
                      mb: 0.5,
                    }}
                  >
                    {project.campaignTitle}
                  </Typography>
                )}
                <Typography
                  component="h2"
                  variant="h6"
                  sx={{
                    fontWeight: 800,
                    color: 'text.primary',
                    lineHeight: 1.3,
                    fontSize: { xs: '1.125rem', sm: '1.25rem', md: '1.375rem' },
                  }}
                >
                  {project.title}
                </Typography>
              </Box>

              {/* Visitante: denunciar (RF 16.2). O dono edita pelo botão sobre a capa. */}
              {!isOwnProfile ? (
                <ReportKebabMenu
                  targetType="project"
                  targetId={project.id}
                  onRequireAuth={isGuest ? () => askToLogIn('denunciar este projeto') : undefined}
                />
              ) : null}
            </Stack>

            {/* 3. Descrição do Projeto */}
            <Typography
              variant="body2"
              sx={{
                color: 'text.primary',
                whiteSpace: 'pre-line',
                lineHeight: 1.7,
                fontSize: { xs: '0.875rem', sm: '0.9375rem' },
              }}
            >
              {project.description}
            </Typography>

            {/* 4. Display de Vídeo do YouTube (Frame Display) */}
            {youtubeEmbedUrl && (
              <Stack spacing={1}>
                <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                  <PlayCircleOutlinedIcon sx={{ fontSize: 20, color: 'accent.main' }} />
                  <Typography
                    component="h3"
                    variant="subtitle2"
                    sx={{ fontWeight: 700, color: 'text.primary', fontSize: '0.875rem' }}
                  >
                    Vídeo de apresentação
                  </Typography>
                </Stack>
                <Box
                  sx={{
                    position: 'relative',
                    width: '100%',
                    aspectRatio: '16 / 9',
                    borderRadius: { xs: 1.5, sm: 2 },
                    overflow: 'hidden',
                    bgcolor: 'common.black',
                    boxShadow: '0 2px 10px rgba(0, 0, 0, 0.15)',
                    border: '1px solid',
                    borderColor: 'divider',
                  }}
                >
                  <Box
                    component="iframe"
                    src={youtubeEmbedUrl}
                    title={`${project.title} - Vídeo de apresentação`}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    allowFullScreen
                    loading="lazy"
                    sx={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      height: '100%',
                      border: 0,
                    }}
                  />
                </Box>
              </Stack>
            )}

            {/* 6. Ação de Ofertar (Movida para cima, entre vídeo e fotos) */}
            <Box sx={{ pt: 1, pb: 1, display: 'flex', justifyContent: 'center' }}>
              <PillButton
                tone="softBlue"
                size="medium"
                onClick={() =>
                  isGuest ? askToLogIn('ofertar para este projeto') : setDonationModalOpen(true)
                }
                sx={{
                  minHeight: 46,
                  width: { xs: '100%', sm: 'auto' },
                  minWidth: { sm: 200 },
                  px: 4,
                  fontSize: '0.95rem',
                  fontWeight: 700,
                }}
              >
                <VolunteerActivismIcon sx={{ fontSize: 20, mr: 1 }} />
                Ofertar
              </PillButton>
            </Box>

            {/* 5. Carrossel de Fotos do Projeto */}
            {galleryPhotos.length > 0 && (
              <Stack spacing={1.5}>
                <Stack
                  direction="row"
                  spacing={1}
                  sx={{ alignItems: 'center', justifyContent: 'space-between' }}
                >
                  <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                    <CollectionsOutlinedIcon sx={{ fontSize: 20, color: 'primary.main' }} />
                    <Typography
                      component="h3"
                      variant="subtitle2"
                      sx={{ fontWeight: 700, color: 'primary.main', fontSize: '0.875rem' }}
                    >
                      Fotos do projeto ({galleryPhotos.length})
                    </Typography>
                  </Stack>
                  <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>
                    {carouselIndex + 1} de {galleryPhotos.length}
                  </Typography>
                </Stack>

                {/* Container do Carrossel de Fotos */}
                <Box
                  sx={{
                    position: 'relative',
                    width: '100%',
                    aspectRatio: { xs: '16 / 10', sm: '16 / 9' },
                    borderRadius: { xs: 2, sm: 2.5 },
                    overflow: 'hidden',
                    bgcolor: 'common.black',
                    border: '1px solid',
                    borderColor: 'divider',
                    boxShadow: 'var(--app-shadow-xs)',
                  }}
                >
                  {/* Foto Ativa do Carrossel (Clicável para abrir visualização completa) */}
                  {/* A native button: Space does not scroll the page (WCAG 2.1.1). */}
                  <Box
                    component="button"
                    type="button"
                    onClick={() => setLightboxIndex(carouselIndex)}
                    aria-label={`Ampliar foto ${carouselIndex + 1} do projeto`}
                    sx={{
                      position: 'relative',
                      display: 'block',
                      width: '100%',
                      height: '100%',
                      p: 0,
                      m: 0,
                      border: 0,
                      bgcolor: 'transparent',
                      font: 'inherit',
                      cursor: 'pointer',
                      '&:hover img': { transform: 'scale(1.03)' },
                      // The hint shows on keyboard focus too, not only on hover.
                      '&:hover .zoom-hint, &:focus-visible .zoom-hint': { opacity: 1 },
                      // Inset ring: the frame clips anything drawn outside (WCAG 2.4.7).
                      '&:focus-visible': {
                        outline: '3px solid var(--mui-palette-action2-focusRing)',
                        outlineOffset: '-3px',
                      },
                    }}
                  >
                    <Image
                      src={galleryPhotos[carouselIndex]}
                      alt={`${project.title} - Foto ${carouselIndex + 1}`}
                      fill
                      sizes="(max-width: 600px) 100vw, 800px"
                      priority={carouselIndex === 0}
                      style={{ objectFit: 'cover', transition: 'transform 0.4s ease' }}
                    />

                    {/* Dica visual de clique para ampliar */}
                    <Box
                      className="zoom-hint"
                      sx={{
                        position: 'absolute',
                        top: { xs: 10, sm: 14 },
                        right: { xs: 10, sm: 14 },
                        bgcolor: 'rgba(15, 23, 42, 0.75)',
                        backdropFilter: 'blur(4px)',
                        color: 'common.white',
                        px: 1.25,
                        py: 0.5,
                        borderRadius: 1.5,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 0.5,
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        opacity: { xs: 0.9, sm: 0 },
                        transition: 'opacity 0.2s ease',
                      }}
                    >
                      <ZoomInIcon sx={{ fontSize: 16 }} />
                      <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
                        Ampliar
                      </Box>
                    </Box>
                  </Box>

                  {/* Controles de Navegação Anterior / Próximo do Carrossel */}
                  {galleryPhotos.length > 1 && (
                    <>
                      <IconButton
                        aria-label="Foto anterior do carrossel"
                        onClick={handlePrevSlide}
                        sx={{
                          position: 'absolute',
                          left: { xs: 6, sm: 12 },
                          top: '50%',
                          transform: 'translateY(-50%)',
                          zIndex: 2,
                          color: 'common.white',
                          bgcolor: 'rgba(15, 23, 42, 0.65)',
                          minWidth: 44,
                          minHeight: 44,
                          backdropFilter: 'blur(4px)',
                          '&:hover': { bgcolor: 'rgba(15, 23, 42, 0.9)' },
                        }}
                      >
                        <NavigateBeforeIcon sx={{ fontSize: { xs: 26, sm: 30 } }} />
                      </IconButton>
                      <IconButton
                        aria-label="Foto seguinte do carrossel"
                        onClick={handleNextSlide}
                        sx={{
                          position: 'absolute',
                          right: { xs: 6, sm: 12 },
                          top: '50%',
                          transform: 'translateY(-50%)',
                          zIndex: 2,
                          color: 'common.white',
                          bgcolor: 'rgba(15, 23, 42, 0.65)',
                          minWidth: 44,
                          minHeight: 44,
                          backdropFilter: 'blur(4px)',
                          '&:hover': { bgcolor: 'rgba(15, 23, 42, 0.9)' },
                        }}
                      >
                        <NavigateNextIcon sx={{ fontSize: { xs: 26, sm: 30 } }} />
                      </IconButton>
                    </>
                  )}
                </Box>

                {/* Indicadores de Paginação / Dots do Carrossel */}
                {galleryPhotos.length > 1 && (
                  <Stack
                    direction="row"
                    spacing={0.5}
                    sx={{ justifyContent: 'center', alignItems: 'center', py: 0.5 }}
                  >
                    {galleryPhotos.map((_, idx) => (
                      <Box
                        key={idx}
                        component="button"
                        type="button"
                        aria-label={`Ir para a foto ${idx + 1}`}
                        aria-current={idx === carouselIndex ? 'true' : undefined}
                        onClick={() => setCarouselIndex(idx)}
                        sx={{
                          minWidth: 24,
                          // 44px tall; the prev/next buttons do the same job (WCAG 2.5.5).
                          minHeight: 44,
                          p: '8px 4px',
                          border: 'none',
                          bgcolor: 'transparent',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          borderRadius: 1,
                          // Theme ring: the fixed navy was invisible in dark mode (WCAG 2.4.7, 1.4.11).
                          '&:focus-visible': {
                            outline: '2px solid var(--mui-palette-action2-focusRing)',
                            outlineOffset: 2,
                          },
                        }}
                      >
                        <Box
                          sx={{
                            width: idx === carouselIndex ? 22 : 8,
                            height: 8,
                            borderRadius: 4,
                            bgcolor: idx === carouselIndex ? 'mission.main' : 'divider',
                            transition: 'all 0.3s ease',
                          }}
                        />
                      </Box>
                    ))}
                  </Stack>
                )}
              </Stack>
            )}
          </Stack>
        </CardContent>
      </Card>

      {/* Visualizador de Fotos em Tela Cheia estilo Instagram / Facebook */}
      <PhotoLightbox
        slides={galleryPhotos.map((src) => ({ src, alt: project.title }))}
        index={lightboxIndex}
        onClose={() => setLightboxIndex(null)}
      />

      {isGuest ? (
        <AuthRequiredDialog
          open={authOpen}
          action={authAction}
          returnTo={guestReturnTo}
          onClose={() => setAuthOpen(false)}
        />
      ) : null}

      {/* Modal de Oferta / Doação */}
      <DonationModal
        open={donationModalOpen}
        onClose={() => setDonationModalOpen(false)}
        missionaryName={missionaryName}
        username={missionaryUsername}
        isOwnProfile={isOwnProfile}
      />
    </>
  );
}
