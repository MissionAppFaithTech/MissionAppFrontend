import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  resetActionHarness,
  sentCookies,
  signIn,
  signInOnTwoTabs,
  signInTwice,
  signInWithUnknownKey,
  signOut,
} from '@/test/actionHarness';
import { actionKeys, matchesClearReceipt } from '@/lib/session/clearReceipt';
import SessionConflictGate from './SessionConflictGate';

vi.mock('next/headers', async () => (await import('@/test/actionHarness')).headersMock);
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
}));
vi.mock('@/components/auth/SessionRecovery', () => ({
  SessionConflict: ({ receipt }: { receipt: string }) => <p data-testid="receipt">{receipt}</p>,
  SessionUnavailable: () => <p>unavailable</p>,
}));

const visit = async () => render(await SessionConflictGate());

describe('/auth/session-conflict', () => {
  beforeEach(resetActionHarness);

  it.each([
    ['two people', signInTwice],
    ['two sessions of one person that could not be settled', signInOnTwoTabs],
  ])('gives a receipt for exactly what the browser holds: %s', async (_what, arrive) => {
    arrive();
    await visit();
    const receipt = screen.getByTestId('receipt').textContent;
    await expect(matchesClearReceipt(receipt, sentCookies(), actionKeys())).resolves.toBe(true);
  });

  it('is not for a visitor, nor for someone whose session is fine', async () => {
    signOut();
    await expect(visit()).rejects.toThrow(new Error('NEXT_REDIRECT /login'));
    signIn();
    await expect(visit()).rejects.toThrow(new Error('NEXT_REDIRECT /profile'));
  });

  it('offers no cleaning when the problem is of this server', async () => {
    signInWithUnknownKey();
    await visit();
    expect(screen.getByText('unavailable')).toBeInTheDocument();
  });
});
