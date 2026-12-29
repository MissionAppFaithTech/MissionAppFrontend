// @vitest-environment node
import { randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createReplayStore, replayStore } from '@/lib/server/replayStore';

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

describe('replay store in an outage', () => {
  it('says so once a minute, not once per request', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const store = open('redis://127.0.0.1:1');
    const failTwice = async () => {
      await store.reserve('KEY', 'A');
      await new Promise((resolve) => setTimeout(resolve, 1_300));
    };
    // The store of the test before may still be reporting that it timed out.
    const refused = [
      '[replay store] unavailable',
      expect.objectContaining({ code: 'ECONNREFUSED' }),
    ];
    const lines = () => log.mock.calls.filter(([, error]) => error?.code === 'ECONNREFUSED');
    await failTwice();
    expect(lines()).toEqual([refused]);
    vi.setSystemTime(Date.now() + 60_000);
    await failTwice();
    expect(lines()).toEqual([refused, refused]);
    log.mockRestore();
    vi.useRealTimers();
  });
});

describe('replay store', () => {
  it('writes the number once, for 60 seconds, and understands both answers', async () => {
    const received: string[] = [];
    const answers = ['+OK\r\n', '$-1\r\n'];
    server = createServer((socket) =>
      socket.on('data', (data) => {
        for (const command of String(data).split(/(?=\*\d+\r\n)/)) {
          const isSet = /\r\nset\r\n/i.test(command);
          if (isSet)
            received.push(
              command
                .split('\r\n')
                .filter((_, i) => i % 2 === 0 && i > 0)
                .join(' ')
            );
          socket.write(isSet ? answers.shift()! : '+OK\r\n');
        }
      })
    ).listen(0, '127.0.0.1');
    await new Promise((resolve) => server!.once('listening', resolve));
    const { port } = server.address() as { port: number };
    const store = open(`redis://127.0.0.1:${port}`);

    expect(await store.reserve('KEY', 'NUMBER')).toBe('reserved');
    expect(await store.reserve('KEY', 'NUMBER')).toBe('repeated');
    expect(received.map((command) => command.trim())).toEqual(
      Array(2).fill('set ma:replay:v1:KEY:NUMBER 1 EX 60 NX')
    );
  });

  it('is one per server, and says which setting is missing', () => {
    vi.stubEnv('REPLAY_STORE_URL', '');
    expect(() => replayStore()).toThrow(/REPLAY_STORE_URL is missing/);
    vi.stubEnv('REPLAY_STORE_URL', 'redis://127.0.0.1:1');
    expect(replayStore()).toBe(replayStore());
    vi.unstubAllEnvs();
  });
});
