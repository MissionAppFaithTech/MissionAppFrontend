// @vitest-environment node
import { randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createReplayStore } from '@/lib/server/replayStore';

const stores: { close(): void }[] = [];
const open = (url: string) => {
  const store = createReplayStore(url);
  stores.push(store);
  return store;
};
let server: Server | undefined;
afterEach(() => {
  for (const store of stores.splice(0)) store.close();
  server?.close();
  server = undefined;
});

const newKey = () => randomBytes(32).toString('base64url');

/** With the real store: `e2e-real/one-time-numbers.spec.ts`. */
describe('replay store out of reach', () => {
  it('answers "unknown" at once when nobody listens', async () => {
    const started = Date.now();
    expect(await open('redis://127.0.0.1:1').reserve(newKey(), newKey())).toBe('unknown');
    expect(Date.now() - started).toBeLessThan(2_000);
  });

  it('answers "unknown" when the connection opens and nothing comes back', async () => {
    server = createServer(() => {}).listen(0, '127.0.0.1');
    await new Promise((resolve) => server!.once('listening', resolve));
    const { port } = server.address() as { port: number };
    const started = Date.now();
    expect(await open(`redis://127.0.0.1:${port}`).reserve(newKey(), newKey())).toBe('unknown');
    expect(Date.now() - started).toBeLessThan(2_000);
  });
});
