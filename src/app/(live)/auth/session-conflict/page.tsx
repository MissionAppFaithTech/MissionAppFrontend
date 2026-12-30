import type { Metadata } from 'next';
import { Suspense } from 'react';
import PageLoadingFallback from '@/components/common/PageLoadingFallback';
import SessionConflictGate from './SessionConflictGate';

export const metadata: Metadata = {
  title: 'Sessão não identificada',
  robots: { index: false, follow: false },
};

/**
 * Sessions of different people, or that this server cannot tell apart (ADR-0010). Shows
 * no account and changes nothing by being opened.
 */
export default function SessionConflictPage() {
  return (
    <main id="main-content">
      <Suspense fallback={<PageLoadingFallback label="Conferindo sua sessão" />}>
        <SessionConflictGate />
      </Suspense>
    </main>
  );
}
