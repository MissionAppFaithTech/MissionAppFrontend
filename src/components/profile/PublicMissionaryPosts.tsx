'use client';

import { useState } from 'react';
import BookmarkBorderOutlinedIcon from '@mui/icons-material/BookmarkBorderOutlined';
import BookmarkIcon from '@mui/icons-material/Bookmark';
import DynamicFeedOutlinedIcon from '@mui/icons-material/DynamicFeedOutlined';
import FavoriteBorderOutlinedIcon from '@mui/icons-material/FavoriteBorderOutlined';
import FavoriteIcon from '@mui/icons-material/Favorite';
import ShareOutlinedIcon from '@mui/icons-material/ShareOutlined';
import CircularProgress from '@mui/material/CircularProgress';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useAuthGate, useViewerSession } from '@/components/auth/useAuthGate';
import EmptyState from '@/components/common/EmptyState';
import PillButton from '@/components/common/PillButton';
import PostCard from '@/components/posts/PostCard';
import ReportKebabMenu from '@/components/report/ReportKebabMenu';
import { ApiError } from '@/lib/api/client';
import type { Post, PostsPage } from '@/schemas/post.schema';
import { usePublicPosts, useSetPostLike } from '@/services/queries/publicPosts';
import { useFeedbackStore } from '@/stores/feedbackStore';

type PublicMissionaryPostsProps = {
  username: string;
  missionaryName: string;
  avatarUrl?: string;
  /** The first page the server read; `null` when that read failed. */
  initialPage: PostsPage | null;
};

const iconButtonSx = { minWidth: 44, minHeight: 44 } as const;

/**
 * A missionary's posts on their public profile (RF 1.4). Everyone reads them;
 * liking (real), saving and praying (kept on this screen only) and reporting
 * need an account (RF 1.4.1), so a visitor is asked to log in instead.
 */
export default function PublicMissionaryPosts({
  username,
  missionaryName,
  avatarUrl,
  initialPage,
}: PublicMissionaryPostsProps) {
  const viewer = useViewerSession();
  const viewerKey =
    viewer === null
      ? null
      : viewer.status === 'authenticated'
        ? (viewer.userId ?? 'member')
        : 'anonymous';
  const posts = usePublicPosts(username, initialPage, viewerKey);
  const setLike = useSetPostLike(username, viewerKey ?? 'anonymous');
  const { guard, authDialog } = useAuthGate();
  const notify = useFeedbackStore((s) => s.notify);
  const [saved, setSaved] = useState<Record<string, boolean>>({});
  const [prayed, setPrayed] = useState<Record<string, boolean>>({});

  const pages = posts.data?.pages ?? (initialPage ? [initialPage] : null);

  if (!pages) {
    return posts.isError ? (
      <Stack spacing={2} role="alert" sx={{ alignItems: 'flex-start' }}>
        <Typography>Não foi possível carregar as postagens.</Typography>
        <PillButton tone="primarySoftOutline" onClick={() => void posts.refetch()}>
          Tentar de novo
        </PillButton>
      </Stack>
    ) : (
      <Stack
        role="status"
        aria-live="polite"
        direction="row"
        spacing={1.5}
        sx={{ alignItems: 'center', py: 2 }}
      >
        <CircularProgress size={20} aria-hidden />
        <Typography>Carregando postagens…</Typography>
      </Stack>
    );
  }

  const list = pages.flatMap((page) => page.data.posts);
  if (list.length === 0) {
    return (
      <EmptyState
        icon={DynamicFeedOutlinedIcon}
        title="Nenhuma postagem ainda"
        description={`${missionaryName} ainda não publicou postagens.`}
        actionLabel="Explorar outras missões"
        actionHref="/explore"
        headingLevel="h2"
      />
    );
  }

  const toggleLike = (post: Post) =>
    guard('curtir esta postagem', () => {
      if (setLike.isPending && setLike.variables?.id === post.id) return;
      setLike.mutate(
        { id: post.id, like: !post.isLiked },
        {
          onError: (error) =>
            notify(
              error instanceof ApiError ? error.message : 'Não foi possível curtir. Tente de novo.',
              'error'
            ),
        }
      );
    });

  const toggleSave = (post: Post) =>
    guard('salvar esta postagem', () => {
      const next = !saved[post.id];
      setSaved((current) => ({ ...current, [post.id]: next }));
      notify(next ? 'Postagem salva aos seus favoritos!' : 'Postagem removida dos salvos.');
    });

  const togglePrayer = (post: Post) =>
    guard('dizer que está orando por esta postagem', () =>
      setPrayed((current) => ({ ...current, [post.id]: !current[post.id] }))
    );

  const share = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/user/${username}`);
      notify('Link do perfil copiado.');
    } catch {
      notify('Não foi possível copiar o link. Copie o endereço da barra do navegador.', 'error');
    }
  };

  return (
    <Stack spacing={{ xs: 2, sm: 2.5 }}>
      {list.map((post) => {
        const isSaved = saved[post.id] ?? false;
        const isPraying = prayed[post.id] ?? false;
        return (
          <PostCard
            key={post.id}
            post={post}
            author={{ name: missionaryName, avatar: avatarUrl }}
            headerAction={<ReportKebabMenu targetType="post" targetId={post.id} />}
            actions={
              <Stack
                direction="row"
                spacing={1}
                useFlexGap
                sx={{ flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}
              >
                <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
                  <IconButton
                    aria-label={`Curtir postagem · ${post.likesCount} curtida${post.likesCount === 1 ? '' : 's'}`}
                    // The filled heart is not the only cue: the state is announced too (WCAG 1.4.1).
                    aria-pressed={post.isLiked}
                    color="primary"
                    sx={iconButtonSx}
                    onClick={() => toggleLike(post)}
                  >
                    {post.isLiked ? (
                      <FavoriteIcon sx={{ fontSize: 20, color: 'error.main' }} aria-hidden />
                    ) : (
                      <FavoriteBorderOutlinedIcon sx={{ fontSize: 20 }} aria-hidden />
                    )}
                  </IconButton>
                  <Typography
                    aria-hidden
                    variant="body2"
                    color="text.secondary"
                    sx={{ fontWeight: 600, mr: 1, minWidth: 20 }}
                  >
                    {post.likesCount}
                  </Typography>
                  <IconButton
                    aria-label="Salvar postagem"
                    aria-pressed={isSaved}
                    color="primary"
                    sx={iconButtonSx}
                    onClick={() => toggleSave(post)}
                  >
                    {isSaved ? (
                      <BookmarkIcon sx={{ fontSize: 20 }} aria-hidden />
                    ) : (
                      <BookmarkBorderOutlinedIcon sx={{ fontSize: 20 }} aria-hidden />
                    )}
                  </IconButton>
                  <IconButton
                    aria-label="Compartilhar postagem"
                    color="primary"
                    sx={iconButtonSx}
                    onClick={share}
                  >
                    <ShareOutlinedIcon sx={{ fontSize: 20 }} aria-hidden />
                  </IconButton>
                </Stack>
                <PillButton
                  tone={isPraying ? 'cta' : 'primarySoftOutline'}
                  size="small"
                  aria-pressed={isPraying}
                  onClick={() => togglePrayer(post)}
                  sx={{ minHeight: 44, px: { xs: 1.75, sm: 2.25 } }}
                >
                  Orar · {isPraying ? 1 : 0}
                </PillButton>
              </Stack>
            }
          />
        );
      })}

      {posts.hasNextPage ? (
        <PillButton
          tone="primarySoftOutline"
          loading={posts.isFetchingNextPage}
          onClick={() => void posts.fetchNextPage()}
          sx={{ alignSelf: 'center', width: { xs: '100%', sm: 'auto' } }}
        >
          Ver mais postagens
        </PillButton>
      ) : null}
      {authDialog}
    </Stack>
  );
}
