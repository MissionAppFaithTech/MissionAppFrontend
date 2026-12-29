'use client';

import { useEffect, useState } from 'react';
import { prepareBrowser, type BrowserIntent } from '@/lib/auth/prepareBrowser';
import { createBrowserKey, forgetBrowserKey } from '@/lib/signature/browserKeys';
import { loadSigner } from '@/lib/signature/signedFetch';

/** Finds out before the password is typed whether this browser can keep a key (ADR-0012). */
async function tryKey(): Promise<string | null> {
  try {
    const { thumbprint } = await createBrowserKey();
    await forgetBrowserKey(thumbprint);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

/**
 * Prepares the browser when a sign-in or sign-up form opens (`prepareBrowser`).
 *
 * @param options.signs The form opens a session, so it also needs a key and the signing code.
 * @returns Why this browser cannot sign in, when that is the case.
 */
export function useBrowserPreparation(
  intent: BrowserIntent,
  { signs = false }: { signs?: boolean } = {}
): string | null {
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    void prepareBrowser(intent);
    if (!signs) return;
    let live = true;
    // Best effort: the submission downloads it again if this fails.
    loadSigner().catch(() => undefined);
    void tryKey().then((found) => {
      if (live) setProblem(found);
    });
    return () => {
      live = false;
    };
  }, [intent, signs]);

  return problem;
}
