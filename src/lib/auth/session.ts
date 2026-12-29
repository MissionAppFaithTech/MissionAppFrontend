import type { BackendRole } from '@/types/backend';

/** Who is logged in, as rendered by the server (ADR-0005). Holds no credential. */
export type SessionSnapshot = {
  /** `unknown`: a page built in advance, the same for everyone (ADR-0011). */
  status: 'authenticated' | 'anonymous' | 'unknown';
  userId: string | null;
  role: BackendRole | null;
  /** Session the page belongs to; the browser sends it back on every private request. */
  contextId: string | null;
  /** Thumbprint of the key that signs this session's requests (ADR-0012). */
  browserKey: string | null;
  /** End of the current access, in UTC seconds; the session itself may last longer. */
  accessExpiresAt: number | null;
};

export const ANONYMOUS_SESSION: SessionSnapshot = {
  status: 'anonymous',
  userId: null,
  role: null,
  contextId: null,
  browserKey: null,
  accessExpiresAt: null,
};

export const UNKNOWN_SESSION: SessionSnapshot = { ...ANONYMOUS_SESSION, status: 'unknown' };
