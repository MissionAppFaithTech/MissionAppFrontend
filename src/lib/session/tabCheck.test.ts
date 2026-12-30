import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ANONYMOUS_SESSION } from '@/lib/auth/session';
import { bindPageSession, leaveOnPurpose } from '@/lib/session/pageSession';
import { authenticatedSession } from '@/test/session';
import { checkPageSession } from './tabCheck';

const asked = vi.fn<() => Promise<Response>>();
const browserHolds = (state: object) => asked.mockImplementation(async () => Response.json(state));

beforeEach(() => {
  asked.mockReset();
  vi.stubGlobal('fetch', asked);
  bindPageSession(Promise.resolve(authenticatedSession('MISSIONARY', 'ana')));
});
afterEach(() => vi.unstubAllGlobals());

describe('checkPageSession', () => {
  it.each([
    ['same', { state: 'active', contextId: 'context-of-ana' }],
    ['changed', { state: 'active', contextId: 'context-of-bruno' }],
    ['changed', { state: 'several' }],
    ['changed', { state: 'conflict' }],
    ['gone', { state: 'absent' }],
    ['unknown', { state: 'unavailable' }],
  ])('is "%s" when the browser holds %o', async (expected, state) => {
    browserHolds(state);
    await expect(checkPageSession()).resolves.toBe(expected);
  });

  it('asks once for events that arrive together', async () => {
    browserHolds({ state: 'active', contextId: 'context-of-ana' });
    const checks = [checkPageSession(), checkPageSession()];
    expect([await checks[0], await checks[1]]).toEqual(['same', 'same']);
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it('has nothing to ask for a visitor, nor while the person is leaving', async () => {
    await leaveOnPurpose(async () => {
      await expect(checkPageSession()).resolves.toBe('same');
    });
    bindPageSession(Promise.resolve(ANONYMOUS_SESSION));
    await expect(checkPageSession()).resolves.toBe('same');
    expect(asked).not.toHaveBeenCalled();
  });
});
