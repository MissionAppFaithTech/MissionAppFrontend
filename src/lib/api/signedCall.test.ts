import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ANONYMOUS_SESSION } from '@/lib/auth/session';
import { SESSION_EXPIRED_EVENT, bindPageSession } from '@/lib/session/pageSession';
import { renewSession } from '@/lib/session/renewSession';
import { browserKeyOf, type BrowserKey } from '@/lib/signature/browserKeys';
import { signedFetch } from '@/lib/signature/signedFetch';
import { authenticatedSession } from '@/test/session';
import { callSigned } from './signedCall';

vi.mock('@/lib/signature/browserKeys', () => ({ browserKeyOf: vi.fn() }));
vi.mock('@/lib/session/renewSession', () => ({ renewSession: vi.fn() }));
vi.mock('@/lib/signature/signedFetch', () => ({ signedFetch: vi.fn() }));

const key = { thumbprint: 'key-of-ana' } as BrowserKey;
const ended = vi.fn();
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(browserKeyOf).mockResolvedValue(key);
  bindPageSession(Promise.resolve(authenticatedSession('MISSIONARY', 'ana')));
  window.addEventListener(SESSION_EXPIRED_EVENT, ended);
});
afterEach(() => window.removeEventListener(SESSION_EXPIRED_EVENT, ended));

const call = () => callSigned('/api/x', { name: 'Ana' }, 'Não foi possível salvar');

describe('callSigned', () => {
  it('signs with the key of the page’s session and returns the data', async () => {
    vi.mocked(signedFetch).mockResolvedValue(Response.json({ data: { saved: true } }));
    await expect(call()).resolves.toEqual({ saved: true });
    expect(signedFetch).toHaveBeenCalledExactlyOnceWith('/api/x', {
      key,
      contextId: 'context-of-ana',
      data: { name: 'Ana' },
    });
  });

  it('a press of the person allows one more try of an uncertain renewal', async () => {
    vi.mocked(renewSession).mockResolvedValue({ kind: 'waiting' });
    const ending = { ...authenticatedSession('MISSIONARY', 'bia'), accessExpiresAt: 1 };
    bindPageSession(Promise.resolve(ending));
    await expect(call()).rejects.toMatchObject({ status: 503 });
    expect(renewSession).toHaveBeenCalledExactlyOnceWith('context-of-bia', { byPerson: true });
    expect(signedFetch).not.toHaveBeenCalled();
  });

  it('shows the refusal on the form and is never sent again', async () => {
    const refusal = { message: 'Revise', code: 'E_VALIDATION_ERROR', fieldErrors: { name: 'x' } };
    vi.mocked(signedFetch).mockResolvedValue(Response.json(refusal, { status: 422 }));
    await expect(call()).rejects.toMatchObject({ ...refusal, status: 422 });
    expect(signedFetch).toHaveBeenCalledTimes(1);
    expect(ended).not.toHaveBeenCalled();
  });

  it('is never sent again when the connection drops', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(signedFetch).mockRejectedValue(new TypeError('network error'));
    await expect(call()).rejects.toMatchObject({ status: 0 });
    expect(signedFetch).toHaveBeenCalledTimes(1);
    vi.mocked(console.error).mockRestore();
  });

  it.each([
    ['the key is gone', () => vi.mocked(browserKeyOf).mockResolvedValue(null)],
    ['nobody is signed in', () => bindPageSession(Promise.resolve(ANONYMOUS_SESSION))],
  ])('asks for a new sign-in when %s', async (_when, prepare) => {
    prepare();
    await expect(call()).rejects.toMatchObject({ status: 401, code: 'E_SESSION_ENDED' });
    expect(ended).toHaveBeenCalledTimes(1);
    expect((ended.mock.calls[0][0] as CustomEvent).detail).toBe('expired');
    expect(signedFetch).not.toHaveBeenCalled();
  });
});
