import { act, render, type RenderOptions, type RenderResult } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SessionProvider } from '@/components/auth/SessionProvider';
import { createTestQueryClient } from '@/test/query';
import { ANONYMOUS_SESSION, type SessionSnapshot } from '@/lib/auth/session';
import type { BackendRole } from '@/types/backend';

/** A logged-in session snapshot for tests. */
export function authenticatedSession(role: BackendRole | null, userId = 'user-1'): SessionSnapshot {
  return {
    status: 'authenticated',
    userId,
    role,
    contextId: `context-of-${userId}`,
    browserKey: `key-of-${userId}`,
    accessExpiresAt: Math.floor(Date.now() / 1000) + 5400,
  };
}

/**
 * Renders `ui` under the server session context (ADR-0005), as the root layout
 * does. Consumers suspend on the first render; awaiting this lets React retry
 * them inside `act`, so the session is already applied when it resolves.
 */
export async function renderWithSession(
  ui: ReactElement,
  session: SessionSnapshot = ANONYMOUS_SESSION,
  options?: RenderOptions
): Promise<RenderResult> {
  const sessionPromise = Promise.resolve(session);
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <SessionProvider session={sessionPromise}>{children}</SessionProvider>
  );
  let result: RenderResult | undefined;
  await act(async () => {
    result = render(ui, { wrapper: Wrapper, ...options });
  });
  return result as RenderResult;
}

/**
 * Renders `ui` as a page does: under the session (ADR-0005) and a fresh query
 * cache (ADR-0002). Returns the cache for assertions.
 */
export async function renderAsViewer(
  ui: ReactElement,
  session: SessionSnapshot = ANONYMOUS_SESSION
): Promise<RenderResult & { queryClient: QueryClient }> {
  const queryClient = createTestQueryClient();
  const sessionPromise = Promise.resolve(session);
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <SessionProvider session={sessionPromise}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </SessionProvider>
  );
  const options: RenderOptions = { wrapper: Wrapper };
  let result: RenderResult | undefined;
  await act(async () => {
    result = render(ui, options);
  });
  return { ...(result as RenderResult), queryClient };
}
