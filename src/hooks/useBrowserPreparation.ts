'use client';

import { useEffect } from 'react';
import { prepareBrowser, type BrowserIntent } from '@/lib/auth/prepareBrowser';

/** Prepares the browser id when a sign-in or sign-up form opens (`prepareBrowser`). */
export function useBrowserPreparation(intent: BrowserIntent) {
  useEffect(() => {
    void prepareBrowser(intent);
  }, [intent]);
}
