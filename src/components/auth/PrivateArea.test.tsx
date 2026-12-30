import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readPageAccess, type PageAccess } from '@/lib/server/session';
import type { BackendRole } from '@/types/backend';
import PrivateArea from './PrivateArea';

vi.mock('@/lib/server/session', () => ({ readPageAccess: vi.fn() }));
vi.mock('./SessionRecovery', () => ({
  SessionResume: ({ contextId }: { contextId: string }) => <p>resume {contextId}</p>,
  SessionReconcile: () => <p>several</p>,
  SessionUnavailable: () => <p>unavailable</p>,
}));
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
}));

const open = (role: BackendRole) => ({ kind: 'open', session: { role } }) as PageAccess;

async function visit(access: PageAccess, role: BackendRole = 'MISSIONARY', nested?: boolean) {
  vi.mocked(readPageAccess).mockResolvedValue(access);
  render(await PrivateArea({ role, nested, children: <p>private data</p> }));
}

describe('PrivateArea', () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
  });

  it('shows the page to a valid session of its role', async () => {
    await visit(open('MISSIONARY'));
    expect(screen.getByText('private data')).toBeInTheDocument();
  });

  it.each([
    ['SUPPORTER', '/profile/supporter'],
    ['ADMIN', '/admin'],
  ] as const)('sends a %s to its own home', async (role, home) => {
    await expect(visit(open(role))).rejects.toThrow(new Error(`NEXT_REDIRECT ${home}`));
  });

  it('sends a conflict to its own screen', async () => {
    await expect(visit({ kind: 'conflict' })).rejects.toThrow(
      new Error('NEXT_REDIRECT /auth/session-conflict')
    );
  });

  it('sends a visitor to login', async () => {
    await expect(visit({ kind: 'anonymous' })).rejects.toThrow(new Error('NEXT_REDIRECT /login'));
  });

  it.each<[PageAccess, string]>([
    [{ kind: 'renew', contextId: 'c1' }, 'resume c1'],
    [{ kind: 'several' }, 'several'],
    [{ kind: 'unavailable' }, 'unavailable'],
  ])('with %o shows only that screen, as the main content', async (access, text) => {
    await visit(access);
    expect(screen.getByRole('main')).toHaveTextContent(text);
    expect(screen.queryByText('private data')).not.toBeInTheDocument();
  });

  it('does not repeat <main> inside a layout that has one', async () => {
    await visit({ kind: 'several' }, 'MISSIONARY', true);
    expect(screen.getByText('several')).toBeInTheDocument();
    expect(screen.queryByRole('main')).not.toBeInTheDocument();
  });

  it('opens only the admin preview without a session, and only in development', async () => {
    vi.stubEnv('NEXT_PUBLIC_ADMIN_UI_PREVIEW', 'true');
    await expect(visit({ kind: 'anonymous' }, 'ADMIN')).rejects.toThrow('/login');
    vi.stubEnv('NODE_ENV', 'development');
    await expect(visit({ kind: 'anonymous' }, 'MISSIONARY')).rejects.toThrow('/login');
    await visit({ kind: 'anonymous' }, 'ADMIN');
    expect(screen.getByText('private data')).toBeInTheDocument();
  });
});
