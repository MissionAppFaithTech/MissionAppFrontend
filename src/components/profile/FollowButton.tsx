'use client';

import type { SxProps, Theme } from '@mui/material/styles';
import { useAuthGate, useViewerSession } from '@/components/auth/useAuthGate';
import PillButton from '@/components/common/PillButton';
import { ApiError } from '@/lib/api/client';
import { useFollowState, useSetFollowing } from '@/services/queries/follows';
import { useFeedbackStore } from '@/stores/feedbackStore';

type FollowButtonProps = {
  /** The missionary's user id, the target of `users/:id/follow`. */
  userId: string;
  missionaryName: string;
  sx?: SxProps<Theme>;
};

/**
 * "Seguir"/"Seguindo" on a missionary's public profile (RF 10.3, RF 5.2.1).
 * A visitor is asked to log in (RF 1.4.1); a member follows for real, with the
 * button flipping at once. Hidden from an admin (who cannot follow) and from
 * the missionary on their own profile.
 */
export default function FollowButton({ userId, missionaryName, sx }: FollowButtonProps) {
  const viewer = useViewerSession();
  const isMember = viewer?.status === 'authenticated';
  const cannotFollow = isMember && (viewer.role === 'ADMIN' || viewer.userId === userId);
  const { guard, authDialog } = useAuthGate();
  const notify = useFeedbackStore((s) => s.notify);
  const followState = useFollowState(userId, isMember && !cannotFollow);
  const setFollowing = useSetFollowing(userId);

  if (cannotFollow) return null;

  const following = followState.data?.following ?? false;

  const toggle = () => {
    if (setFollowing.isPending) return;
    const next = !following;
    setFollowing.mutate(next, {
      onSuccess: () =>
        notify(
          next ? `Você agora segue ${missionaryName}.` : `Você deixou de seguir ${missionaryName}.`
        ),
      onError: (error) =>
        notify(
          error instanceof ApiError
            ? error.message
            : 'Não foi possível atualizar. Tente novamente.',
          'error'
        ),
    });
  };

  return (
    <>
      <PillButton
        tone="cta"
        size="small"
        aria-pressed={isMember ? following : undefined}
        aria-busy={setFollowing.isPending || undefined}
        onClick={() => guard('seguir este missionário', toggle)}
        sx={sx}
      >
        {following ? 'Seguindo' : 'Seguir'}
      </PillButton>
      {authDialog}
    </>
  );
}
