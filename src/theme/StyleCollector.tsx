'use client';

import type { ReactNode } from 'react';
import { AppRouterCacheProvider } from '@mui/material-nextjs/v16-appRouter';

/**
 * Gathers the styles of MUI into a few tags with this visit's one-time code. Without it each
 * component would send its own tag, about 170 on the home page, each needing approval.
 */
export function StyleCollector({ nonce, children }: { nonce?: string; children: ReactNode }) {
  return (
    <AppRouterCacheProvider options={{ key: 'css', nonce }}>{children}</AppRouterCacheProvider>
  );
}
