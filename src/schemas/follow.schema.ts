import { z } from 'zod';

/** A user's id, the target of `users/:id/follow` (UUID). */
export const userIdSchema = z.uuid('Usuário inválido');

/** Whether the viewer follows a missionary, and how many followers they have. */
export const followStateSchema = z.object({
  following: z.boolean(),
  followersCount: z.number().int().nonnegative(),
});
export type FollowState = z.infer<typeof followStateSchema>;

export const followResponseSchema = z.object({ data: z.object({ follow: followStateSchema }) });
