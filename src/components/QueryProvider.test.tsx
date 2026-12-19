import { lazy, Suspense, type ComponentType } from 'react';
import { render, screen } from '@testing-library/react';
import { useQueryClient } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_STALE_TIME_MS } from '@/lib/query/client';

vi.mock('next/dynamic', () => ({
  default: (load: () => Promise<ComponentType<Record<string, unknown>>>) => {
    const Lazy = lazy(() => load().then((component) => ({ default: component })));
    return function DynamicComponent(props: Record<string, unknown>) {
      return (
        <Suspense fallback={null}>
          <Lazy {...props} />
        </Suspense>
      );
    };
  },
}));

vi.mock('@tanstack/react-query-devtools', () => ({
  ReactQueryDevtools: ({ buttonPosition }: { buttonPosition: string }) => (
    <aside aria-label="React Query Devtools">{buttonPosition}</aside>
  ),
}));

function CacheConsumer() {
  const staleTime = useQueryClient().getDefaultOptions().queries?.staleTime;
  return <p>Cache pronto: {String(staleTime)}</p>;
}

async function loadProvider() {
  vi.resetModules();
  return (await import('./QueryProvider')).QueryProvider;
}

describe('QueryProvider', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('gives its children the shared query cache and no devtools outside development', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const QueryProvider = await loadProvider();

    render(
      <QueryProvider>
        <CacheConsumer />
      </QueryProvider>
    );

    expect(screen.getByText(`Cache pronto: ${DEFAULT_STALE_TIME_MS}`)).toBeInTheDocument();
    expect(screen.queryByRole('complementary', { name: 'React Query Devtools' })).toBeNull();
  });

  it('loads the devtools on demand in development', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    const QueryProvider = await loadProvider();

    render(
      <QueryProvider>
        <CacheConsumer />
      </QueryProvider>
    );

    expect(
      await screen.findByRole('complementary', { name: 'React Query Devtools' })
    ).toHaveTextContent('bottom-left');
    expect(screen.getByText(`Cache pronto: ${DEFAULT_STALE_TIME_MS}`)).toBeInTheDocument();
  });
});
