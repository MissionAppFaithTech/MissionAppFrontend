import type { ReactNode } from 'react';
import RootDocument from '@/app/_document/RootDocument';
import { UNKNOWN_SESSION } from '@/lib/auth/session';

export { metadata, viewport } from '@/app/_document/RootDocument';

const EVERYONE = Promise.resolve(UNKNOWN_SESSION);

/**
 * Root layout of the pages built in advance, the same for everyone: no session, no cookies
 * and no text written by people. `scripts/prepared-pages.mjs` approves their scripts by
 * fingerprint and stops the build if another page appears here (ADR-0011).
 */
export default function PreparedLayout({ children }: { children: ReactNode }) {
  return <RootDocument session={EVERYONE}>{children}</RootDocument>;
}
