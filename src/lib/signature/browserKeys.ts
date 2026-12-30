import { SIGNATURE_ALGORITHM, thumbprint, type PublicKeyJwk } from '@/lib/signature/profile';

const DATABASE = 'ma-keys';
const STORE = 'keys';
const CURVE = { name: 'ECDSA', namedCurve: 'P-256' } as const;

/**
 * Key of this browser for one session (ADR-0012). The private half cannot be read by any
 * script, this one included: it can only sign.
 */
export type BrowserKey = {
  privateKey: CryptoKey;
  publicJwk: PublicKeyJwk;
  thumbprint: string;
  /** Newest generation this browser confirmed; older cookies than this came back. */
  generation: number;
};

/** This browser cannot keep a key: too old, or a private window that blocks storage. */
export class BrowserKeyUnavailableError extends Error {
  constructor(options?: ErrorOptions) {
    super(
      'Este navegador não permite entrar com segurança. Atualize-o ou saia do modo privado e tente de novo.',
      options
    );
    this.name = 'BrowserKeyUnavailableError';
  }
}

/** An aborted operation may come without a reason. */
const refusedBy = ({ error }: { error: DOMException | null }) =>
  error ?? new Error('The browser refused to use its storage');

const settled = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(refusedBy(request));
  });

function openDatabase(): Promise<IDBDatabase> {
  const request = indexedDB.open(DATABASE, 1);
  request.onupgradeneeded = () => request.result.createObjectStore(STORE);
  return settled(request);
}

/** Runs `work` in one transaction and waits until it is stored. */
async function inStore<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => Promise<T>
): Promise<T> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(STORE, mode);
    const finished = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(refusedBy(transaction));
    });
    // A refused write fails `work` first, and nobody would be waiting for this one.
    finished.catch(() => undefined);
    const result = await work(transaction.objectStore(STORE));
    await finished;
    return result;
  } finally {
    database.close();
  }
}

/**
 * Makes the key of a new sign-in and proves that this browser keeps it and can sign with
 * what it kept.
 *
 * @throws {BrowserKeyUnavailableError} Before any password is sent.
 */
export async function createBrowserKey(): Promise<BrowserKey> {
  try {
    const pair = await crypto.subtle.generateKey(CURVE, false, ['sign', 'verify']);
    const { x, y } = await crypto.subtle.exportKey('jwk', pair.publicKey);
    const publicJwk: PublicKeyJwk = { kty: 'EC', crv: 'P-256', x: x!, y: y! };
    const id = await thumbprint(publicJwk);
    const key: BrowserKey = {
      privateKey: pair.privateKey,
      publicJwk,
      thumbprint: id,
      generation: 0,
    };
    await inStore('readwrite', (store) => settled(store.put(key, id)));
    const kept = await readKey(id);
    await crypto.subtle.sign(SIGNATURE_ALGORITHM, kept!.privateKey, new Uint8Array(1));
    return kept!;
  } catch (cause) {
    throw new BrowserKeyUnavailableError({ cause });
  }
}

const readKey = async (id: string): Promise<BrowserKey | null> =>
  (await inStore('readonly', (store) => settled(store.get(id)))) ?? null;

/** The key with this thumbprint, or `null`: without it only a new sign-in works. */
export async function browserKeyOf(id: string): Promise<BrowserKey | null> {
  try {
    return await readKey(id);
  } catch {
    return null;
  }
}

/** Remembers how far the session of a key was renewed; never goes back. */
export async function confirmGeneration(id: string, generation: number): Promise<void> {
  await inStore('readwrite', async (store) => {
    const key: BrowserKey | undefined = await settled(store.get(id));
    if (key && key.generation < generation) await settled(store.put({ ...key, generation }, id));
  }).catch(() => undefined);
}

/** Forgets a key whose session ended. Best effort: without the cookies it signs nothing. */
export async function forgetBrowserKey(id: string): Promise<void> {
  await inStore('readwrite', (store) => settled(store.delete(id))).catch(() => undefined);
}

/** Forgets the keys of all sessions, once they left this browser. */
export async function forgetEveryBrowserKey(): Promise<void> {
  await inStore('readwrite', (store) => settled(store.clear())).catch(() => undefined);
}

/** Forgets every other key, once the sign-in of this one finished. */
export async function keepOnlyBrowserKey(id: string): Promise<void> {
  await inStore('readwrite', async (store) => {
    const ids = await settled(store.getAllKeys());
    for (const other of ids) if (other !== id) await settled(store.delete(other));
  }).catch(() => undefined);
}
