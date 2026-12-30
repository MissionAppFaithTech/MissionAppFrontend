import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ANONYMOUS_SESSION } from '@/lib/auth/session';
import { bindPageSession, ensureSession, pageSession } from '@/lib/session/pageSession';
import { browserKeyOf, createBrowserKey, type BrowserKey } from '@/lib/signature/browserKeys';
import { mockEnvelopeKeyFetch } from '@/test/envelopeCryptoHelper';
import { sharedLocks } from '@/test/sharedLocks';
import { enterSigned } from './enter';

type Parts = { method: string; url: string; contextId: string; data: Record<string, unknown> };
vi.mock('@/lib/signature/signRequest', () => ({
  signRequest: async (key: BrowserKey, { method, url, contextId, data }: Parts) => ({
    body: JSON.stringify(data),
    headers: { by: key.thumbprint, method, url, context: contextId },
  }),
}));

const CONTEXT = '0190a1b2-0000-7000-8000-000000000001';
const user = { id: '1', fullName: 'Ana', email: null };
const ENTRY = {
  path: '/api/auth/login',
  purpose: 'auth.login',
  confidential: { login: 'ana@example.com', password: 'Password123!' },
  fallbackMessage: 'Sem servidor',
} as const;

let envelope: Awaited<ReturnType<typeof mockEnvelopeKeyFetch>>;
let localState: object;
let answer: () => Response | Promise<Response>;
const sent: { url: string; body: Record<string, string>; headers: Record<string, string> }[] = [];

beforeEach(async () => {
  sent.length = 0;
  localState = { state: 'absent' };
  bindPageSession(Promise.resolve(ANONYMOUS_SESSION));
  answer = () => Response.json({ data: { user, contextId: CONTEXT, accessExpiresAt: 9e9 } });
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url === '/api/auth/local-state') return Response.json(localState);
    sent.push({
      url,
      body: JSON.parse(String(init.body)),
      headers: init.headers as Record<string, string>,
    });
    return answer();
  });
  envelope = await mockEnvelopeKeyFetch();
});
afterEach(() => {
  envelope.restore();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const storedKeys = async () => {
  const kept = [];
  for (const { headers } of sent) kept.push((await browserKeyOf(headers.by)) !== null);
  return kept;
};
describe('enterSigned', () => {
  it('sends the new public key, and its thumbprint inside the sealed password', async () => {
    await expect(enterSigned(ENTRY)).resolves.toEqual({ user });

    const [{ url, body, headers }] = sent;
    expect(url).toBe(`${location.origin}/api/auth/login`);
    expect(headers.context).toBe('bootstrap');
    expect(Object.keys(body).sort()).toEqual(['encryptedEnvelope', 'publicKey']);
    expect(await envelope.boundTo(body.encryptedEnvelope)).toBe(headers.by);
    const kept = await browserKeyOf(headers.by);
    expect(kept?.publicJwk).toEqual(body.publicKey);
    await expect(envelope.unseal(body.encryptedEnvelope, 'auth.login')).resolves.toEqual(
      ENTRY.confidential
    );
  });

  it('the page belongs to the new session at once, before the server draws it again', async () => {
    await enterSigned(ENTRY);
    const session = { contextId: CONTEXT, browserKey: sent[0].headers.by, accessExpiresAt: 9e9 };
    expect(await pageSession()).toEqual(session);
    expect(await ensureSession()).toBe(CONTEXT);
  });

  it('a refused sign-in leaves the page as it was', async () => {
    answer = () => Response.json({ message: 'x' }, { status: 400 });
    await expect(enterSigned(ENTRY)).rejects.toMatchObject({ status: 400 });
    expect(await pageSession()).toBeNull();
  });

  it('asks for the end of the session it replaces, with that session’s own key', async () => {
    const old = await createBrowserKey();
    localState = { state: 'active', contextId: CONTEXT, browserKey: old.thumbprint };

    await enterSigned({ ...ENTRY, path: '/api/auth/signup', publicFields: { username: 'ana' } });

    expect(sent[0].body).toMatchObject({
      username: 'ana',
      farewell: {
        body: '{}',
        headers: {
          by: old.thumbprint,
          method: 'POST',
          url: `${location.origin}/api/auth/logout`,
          context: CONTEXT,
        },
      },
    });
    expect(await browserKeyOf(old.thumbprint)).toBeNull();
  });

  it('a refused password keeps the session and the key the browser had', async () => {
    const old = await createBrowserKey();
    localState = { state: 'active', contextId: CONTEXT, browserKey: old.thumbprint };
    answer = () =>
      Response.json(
        { message: 'E-mail ou senha incorretos.', code: 'E_INVALID_CREDENTIALS' },
        { status: 400 }
      );

    await expect(enterSigned(ENTRY)).rejects.toMatchObject({
      message: 'E-mail ou senha incorretos.',
      status: 400,
    });

    expect(await browserKeyOf(old.thumbprint)).not.toBeNull();
    expect(await storedKeys()).toEqual([false]);
  });

  it('keeps the new key when nobody knows whether the session was opened', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    answer = () => Promise.reject(new TypeError('network error'));
    await expect(enterSigned(ENTRY)).rejects.toMatchObject({ status: 0 });
    answer = () => Response.json({ message: 'Sem servidor' }, { status: 500 });
    await expect(enterSigned(ENTRY)).rejects.toMatchObject({ status: 500 });
    expect(await storedKeys()).toEqual([true, true]);
  });

  it('never sends a refused envelope again by itself', async () => {
    answer = () =>
      Response.json({ message: 'x', code: 'E_INVALID_ENCRYPTED_ENVELOPE' }, { status: 400 });
    await expect(enterSigned(ENTRY)).rejects.toThrow(
      'Por segurança, este envio expirou. Confira os dados e envie de novo.'
    );
    expect(sent).toHaveLength(1);
  });

  it('after a refused envelope, the next try asks for the encryption key again', async () => {
    const asked = vi.spyOn(globalThis, 'fetch');
    const keyRequests = () =>
      asked.mock.calls.filter(([url]) => String(url).includes('/envelope-key')).length;
    await enterSigned(ENTRY);
    await enterSigned(ENTRY);
    expect(keyRequests()).toBe(1);

    answer = () =>
      Response.json({ message: 'x', code: 'E_INVALID_ENCRYPTED_ENVELOPE' }, { status: 400 });
    await expect(enterSigned(ENTRY)).rejects.toThrow();
    await expect(enterSigned(ENTRY)).rejects.toThrow();
    expect(keyRequests()).toBe(2);
  });

  it('sends nothing from a browser that cannot keep a key', async () => {
    vi.stubGlobal('indexedDB', {
      open() {
        throw new DOMException('blocked', 'SecurityError');
      },
    });
    await expect(enterSigned(ENTRY)).rejects.toThrow(
      'Este navegador não permite entrar com segurança. Atualize-o ou saia do modo privado e tente de novo.'
    );
    expect(sent).toEqual([]);
  });

  it('says that the connection failed when the encryption key cannot be read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    envelope.restore();
    vi.stubGlobal('fetch', async () => new Response(null, { status: 500 }));
    await expect(enterSigned(ENTRY)).rejects.toMatchObject({ status: 0 });
    expect(sent).toEqual([]);
  });
});

describe('while another tab is signing in', () => {
  const SESSION = { state: 'active', contextId: CONTEXT, generation: 0, accessExpiresAt: 9e9 };
  let confirmation: () => Response;
  const confirmed: string[] = [];

  beforeEach(() => {
    confirmed.length = 0;
    confirmation = () => Response.json({ data: { role: 'SUPPORTER' } });
    vi.stubGlobal('navigator', { locks: sharedLocks() });
    const fetchHere = globalThis.fetch;
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      if (url !== '/api/auth/session') return fetchHere(url, init);
      confirmed.push((init.headers as Record<string, string>)['x-missionapp-context']);
      return confirmation();
    });
  });

  /** Two tabs press the button; `first` is what the first one gets. */
  async function twoTabs(first: () => Response) {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    answer = async () => {
      await held;
      answer = () =>
        Response.json({ data: { user, contextId: 'own-session', accessExpiresAt: 9e9 } });
      return first();
    };
    const waiting = vi.fn();
    const one = enterSigned(ENTRY, { onWait: waiting });
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    const two = enterSigned(ENTRY, { onWait: waiting });
    await vi.waitFor(() => expect(waiting).toHaveBeenCalledTimes(1));
    return { one, two, release };
  }
  const entered = () => {
    localState = { ...SESSION, browserKey: sent[0].headers.by };
    return Response.json({ data: { user, contextId: CONTEXT, accessExpiresAt: 9e9 } });
  };

  it('the second one waits, sends no password and uses the same session', async () => {
    const { one, two, release } = await twoTabs(entered);
    release();
    await one;

    await expect(two).resolves.toEqual({ user: { role: 'SUPPORTER' } });
    expect(sent).toHaveLength(1);
    expect(confirmed).toEqual([CONTEXT]);
    await expect(pageSession()).resolves.toMatchObject({
      contextId: CONTEXT,
      browserKey: sent[0].headers.by,
    });
  });

  it('signs in by itself when the first one was refused', async () => {
    const { one, two, release } = await twoTabs(() =>
      Response.json({ message: 'E-mail ou senha incorretos.' }, { status: 400 })
    );
    release();
    await expect(one).rejects.toMatchObject({ status: 400 });
    await expect(two).resolves.toEqual({ user });
    expect(sent).toHaveLength(2);
    expect(confirmed).toEqual([]);
  });

  it('signs in by itself when the API does not confirm the session', async () => {
    confirmation = () => Response.json({ code: 'E_SESSION_ENDED' }, { status: 401 });
    const { one, two, release } = await twoTabs(entered);
    release();
    await one;
    await expect(two).resolves.toEqual({ user });
    expect(sent).toHaveLength(2);
  });

  it('never shares a sign-up, which would lose the account being created', async () => {
    const { one, release } = await twoTabs(entered);
    const signup = enterSigned({ ...ENTRY, path: '/api/auth/signup', purpose: 'auth.signup' });
    release();
    await one;
    await expect(signup).resolves.toEqual({ user });
    expect(sent.map(({ url }) => url.split('/').at(-1))).toContain('signup');
  });
});
