import type { BackendRole } from '@/types/backend';

/** Who is logged in, as rendered by the server (ADR-0005). Holds no credential. */
export type SessionSnapshot = {
  status: 'authenticated' | 'anonymous';
  userId: string | null;
  role: BackendRole | null;
  /** Session the page belongs to; the browser sends it back on every private request. */
  contextId: string | null;
  /** End of the current access, in UTC seconds; the session itself may last longer. */
  accessExpiresAt: number | null;
};

export const ANONYMOUS_SESSION: SessionSnapshot = {
  status: 'anonymous',
  userId: null,
  role: null,
  contextId: null,
  accessExpiresAt: null,
};
