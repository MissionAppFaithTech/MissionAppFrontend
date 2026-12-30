import { z } from 'zod';

/** A missionary who signed up and waits: only what the API tells an administrator. */
const pendingMissionarySchema = z.object({
  id: z.uuid(),
  fullName: z.string(),
  username: z.string(),
  agency: z.object({ id: z.uuid(), name: z.string() }),
  createdAt: z.string(),
});

export const pendingMissionariesQuerySchema = z.strictObject({
  cursor: z.string().min(1).max(512).optional(),
});

export const pendingMissionariesResponseSchema = z.object({
  data: z.object({ missionaries: z.array(pendingMissionarySchema) }),
  meta: z.object({ nextCursor: z.string().nullable(), hasMore: z.boolean() }),
});

export type PendingMissionary = z.infer<typeof pendingMissionarySchema>;
