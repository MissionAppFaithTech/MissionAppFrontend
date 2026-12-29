// @vitest-environment node
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  browserKeyOf,
  confirmGeneration,
  createBrowserKey,
  forgetBrowserKey,
  keepOnlyBrowserKey,
} from '@/lib/signature/browserKeys';
import { publicKeySchema } from '@/lib/signature/publicKey';

const UNKNOWN = 'A'.repeat(43);

beforeEach(() => void vi.stubGlobal('indexedDB', new IDBFactory()));

describe('browser keys', () => {
  it('keeps a key that signs and cannot be taken out', async () => {
    const { thumbprint } = await createBrowserKey();

    const kept = await browserKeyOf(thumbprint);
    expect(kept?.privateKey.extractable).toBe(false);
    await expect(crypto.subtle.exportKey('jwk', kept!.privateKey)).rejects.toThrow();
    expect(Object.keys(kept!.publicJwk).sort()).toEqual(['crv', 'kty', 'x', 'y']);
  });

  it('gives each sign-in a new key, and keeps the old one until the new session exists', async () => {
    const first = await createBrowserKey();
    const second = await createBrowserKey();
    expect(second.thumbprint).not.toBe(first.thumbprint);
    expect(await browserKeyOf(first.thumbprint)).not.toBeNull();

    await keepOnlyBrowserKey(second.thumbprint);

    expect(await browserKeyOf(first.thumbprint)).toBeNull();
    expect(await browserKeyOf(second.thumbprint)).not.toBeNull();
  });

  it('never makes a key for a session that has none', async () => {
    expect(await browserKeyOf(UNKNOWN)).toBeNull();
    await confirmGeneration(UNKNOWN, 1);
    expect(await browserKeyOf(UNKNOWN)).toBeNull();
  });

  it('remembers the newest generation and never goes back', async () => {
    const { thumbprint } = await createBrowserKey();
    await confirmGeneration(thumbprint, 3);
    await confirmGeneration(thumbprint, 2);
    expect((await browserKeyOf(thumbprint))?.generation).toBe(3);
  });

  it('forgets one key', async () => {
    const [ended, other] = [await createBrowserKey(), await createBrowserKey()];
    await forgetBrowserKey(ended.thumbprint);
    expect(await browserKeyOf(ended.thumbprint)).toBeNull();
    expect(await browserKeyOf(other.thumbprint)).not.toBeNull();
  });

  it('leaves the storage free for the person to clean', async () => {
    await createBrowserKey();
    const deletion = indexedDB.deleteDatabase('ma-keys');
    await expect(
      new Promise((resolve) => {
        deletion.onsuccess = () => resolve('deleted');
        deletion.onblocked = () => resolve('blocked');
      })
    ).resolves.toBe('deleted');
  });

  it.each<[string, (request: IDBRequest, abort: () => void) => void]>([
    ['refuses the write', (_request, abort) => abort()],
    [
      'accepts the write and refuses to finish it',
      (request, abort) => request.addEventListener('success', abort),
    ],
  ])('says so when the storage %s', async (_name, refuse) => {
    const write = IDBObjectStore.prototype.put;
    const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
      this: IDBObjectStore,
      ...sent
    ) {
      const request = write.apply(this, sent);
      refuse(request, () => this.transaction.abort());
      return request;
    });
    const refusal = await createBrowserKey().catch((error) => error);
    put.mockRestore();
    expect(refusal).toMatchObject({ name: 'BrowserKeyUnavailableError' });
    expect(refusal.cause.message).toMatch(/\w/);
  });

  it('presents a public key of the only accepted kind', async () => {
    const { publicJwk } = await createBrowserKey();
    expect(publicKeySchema.safeParse(publicJwk).success).toBe(true);
  });

  it('says so when the browser cannot keep it, and never fails to forget', async () => {
    vi.stubGlobal('indexedDB', {
      open() {
        throw new DOMException('blocked', 'SecurityError');
      },
    });
    await expect(createBrowserKey()).rejects.toThrow(/não permite entrar com segurança/);
    expect(await browserKeyOf(UNKNOWN)).toBeNull();
    await expect(forgetBrowserKey(UNKNOWN)).resolves.toBeUndefined();
    await expect(keepOnlyBrowserKey(UNKNOWN)).resolves.toBeUndefined();
    await expect(confirmGeneration(UNKNOWN, 1)).resolves.toBeUndefined();
  });
});
