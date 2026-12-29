import type { ReactNode } from 'react';
import { headers } from 'next/headers';
import RootDocument from '@/app/_document/RootDocument';
import { getCurrentUser } from '@/lib/server/session';

export { metadata, viewport } from '@/app/_document/RootDocument';

/** These pages wait for the visit, whose one-time code goes in every script (ADR-0011). */
export const instant = false;

/** Root layout of every page except the ones in `(prepared)`. */
export default async function LiveLayout({ children }: { children: ReactNode }) {
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <RootDocument session={getCurrentUser()} nonce={nonce}>
      {children}
    </RootDocument>
  );
}
