import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ANONYMOUS_SESSION } from '@/lib/auth/session';
import { SESSION_EXPIRED_EVENT, bindPageSession } from '@/lib/session/pageSession';
import { readLocalState, type LocalState } from '@/lib/session/localState';
import { renewSession } from '@/lib/session/renewSession';
import { browserKeyOf, type BrowserKey } from '@/lib/signature/browserKeys';
import { signedFetch } from '@/lib/signature/signedFetch';
import { authenticatedSession } from '@/test/session';
import { mockEnvelopeKeyFetch } from '@/test/envelopeCryptoHelper';
import { callSealed, callSigned } from './signedCall';

vi.mock('@/lib/signature/browserKeys', () => ({ browserKeyOf: vi.fn() }));
vi.mock('@/lib/session/localState', () => ({ readLocalState: vi.fn() }));
vi.mock('@/lib/session/renewSession', async (importActual) => ({
  ...(await importActual<typeof import('@/lib/session/renewSession')>()),
  renewSession: vi.fn(),
}));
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

  it('edits and removes with the method that says so', async () => {
    vi.mocked(signedFetch).mockImplementation(async () => Response.json({ data: {} }));
    await callSigned('/api/x/1', {}, 'Falhou', { method: 'DELETE' });
    expect(signedFetch).toHaveBeenCalledExactlyOnceWith('/api/x/1', {
      key,
      contextId: 'context-of-ana',
      data: {},
      method: 'DELETE',
    });
    const form = { purpose: 'p', confidential: { zip: '1' } };
    const envelope = await mockEnvelopeKeyFetch();
    await callSealed('/api/x', form, 'Falhou', { method: 'PATCH' });
    envelope.restore();
    expect(vi.mocked(signedFetch).mock.lastCall![1].method).toBe('PATCH');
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

  it('asks for a new sign-in when nobody is signed in', async () => {
    bindPageSession(Promise.resolve(ANONYMOUS_SESSION));
    await expect(call()).rejects.toMatchObject({ status: 401, code: 'E_SESSION_ENDED' });
    expect(signedFetch).not.toHaveBeenCalled();
  });

  /** What the cookies hold now, when this page's key is gone. */
  it.each([
    ['only this session', { state: 'active', contextId: 'context-of-ana' }, 'E_SESSION_ENDED', 1],
    ['nothing', { state: 'absent' }, 'E_SESSION_ENDED', 1],
    ['another account', { state: 'active', contextId: 'bruno' }, 'E_CONTEXT_CHANGED', 0],
    ['two sessions', { state: 'conflict' }, 'E_SESSION_CONFLICT', 0],
    ['two sign-ins of one person', { state: 'several' }, 'E_CONTEXT_CHANGED', 0],
    ['something this site cannot read now', { state: 'unavailable' }, 'E_AUTH_UNAVAILABLE', 0],
  ])('without the key, and with %s in the browser', async (_what, state, code, ends) => {
    vi.mocked(browserKeyOf).mockResolvedValue(null);
    vi.mocked(readLocalState).mockResolvedValue(state as LocalState);
    await expect(call()).rejects.toMatchObject({ code });
    expect(ended).toHaveBeenCalledTimes(ends);
    if (ends) expect((ended.mock.calls[0][0] as CustomEvent).detail).toBe('expired');
    expect(signedFetch).not.toHaveBeenCalled();
  });
});

describe('callSealed', () => {
  let envelope: Awaited<ReturnType<typeof mockEnvelopeKeyFetch>>;
  beforeEach(async () => {
    envelope = await mockEnvelopeKeyFetch();
  });
  afterEach(() => envelope.restore());

  const form = {
    purpose: 'account.email.update',
    confidential: { email: 'nova@example.com', currentPassword: 'Senha@123' },
    publicFields: { note: 'aberto' },
  };
  const save = () => callSealed('/api/x', form, 'Não foi possível salvar');
  const sent = () => vi.mocked(signedFetch).mock.calls.map(([, { data }]) => data);

  it('seals the private fields for this session only, signs and sends once', async () => {
    vi.mocked(signedFetch).mockResolvedValue(Response.json({ data: { saved: true } }));

    await expect(save()).resolves.toEqual({ saved: true });

    const [{ encryptedEnvelope, ...open }] = sent() as [Record<string, string>];
    expect(open).toEqual({ note: 'aberto' });
    expect(await envelope.unseal(encryptedEnvelope, form.purpose)).toEqual(form.confidential);
    expect(await envelope.boundTo(encryptedEnvelope)).toBe('context-of-ana');
  });

  it('never sends a refused form again: the person checks it and sends a new one', async () => {
    const refusal = { message: 'x', code: 'E_INVALID_ENCRYPTED_ENVELOPE' };
    vi.mocked(signedFetch).mockImplementation(async () => Response.json(refusal, { status: 422 }));
    const asked = vi.spyOn(globalThis, 'fetch');

    await expect(save()).rejects.toMatchObject({
      status: 422,
      message: 'Por segurança, este envio expirou. Confira os dados e envie de novo.',
    });
    expect(signedFetch).toHaveBeenCalledTimes(1);

    // The key may be the reason, so the next try reads it again.
    asked.mockClear();
    await expect(save()).rejects.toMatchObject({ status: 422 });
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it('seals nothing without the key of the session', async () => {
    vi.mocked(browserKeyOf).mockResolvedValue(null);
    vi.mocked(readLocalState).mockResolvedValue({ state: 'absent' });
    const asked = vi.spyOn(globalThis, 'fetch');
    await expect(save()).rejects.toMatchObject({ code: 'E_SESSION_ENDED' });
    expect(asked).not.toHaveBeenCalled();
    expect(signedFetch).not.toHaveBeenCalled();
  });
});
