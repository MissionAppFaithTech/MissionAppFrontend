// @vitest-environment node
import { randomBytes } from 'node:crypto';
import { createServer, type Server, type Socket } from 'node:net';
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

/** Words of the commands in one packet: names and arguments, without their lengths. */
function commandsIn(data: unknown): string[][] {
  return String(data)
    .split(/(?=\*\d+\r\n)/)
    .map((command) => command.split('\r\n').filter((_, i) => i % 2 === 0 && i > 0))
    .map((words) => words.filter(Boolean));
}

/** A Dragonfly that started `uptime` seconds ago; `null` refuses to say when. */
async function dragonfly(settings: { uptime: number | null }) {
  const written: string[] = [];
  const sockets = new Set<Socket>();
  const seen = new Set<string>();

  const answerTo = ([name = '', ...rest]: string[]): string => {
    if (name.toLowerCase() === 'info') {
      if (settings.uptime === null) return "-NOPERM can't run INFO\r\n";
      const info = `# Server\r\nuptime_in_seconds:${settings.uptime}\r\n`;
      return `$${info.length}\r\n${info}\r\n`;
    }
    if (name.toLowerCase() !== 'set') return '+OK\r\n';
    const line = ['set', ...rest].join(' ');
    written.push(line);
    const answer = seen.has(line) ? '$-1\r\n' : '+OK\r\n';
    seen.add(line);
    return answer;
  };

  server = createServer((socket) => {
    sockets.add(socket);
    socket.on('error', () => {});
    socket.on('data', (data) => {
      for (const command of commandsIn(data)) socket.write(answerTo(command));
    });
  }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server!.once('listening', resolve));
  const { port } = server.address() as { port: number };
  const dropConnections = () => {
    for (const socket of sockets) socket.destroy();
  };
  return { url: `redis://127.0.0.1:${port}`, written, dropConnections };
}

describe('replay store', () => {
  it('writes the number once, for 60 seconds, and understands both answers', async () => {
    const { url, written } = await dragonfly({ uptime: 1_000 });
    const store = open(url);
    expect(await store.reserve('KEY', 'NUMBER')).toBe('reserved');
    expect(await store.reserve('KEY', 'NUMBER')).toBe('repeated');
    expect(written).toEqual(Array(2).fill('set ma:replay:v1:KEY:NUMBER 1 EX 60 NX'));
  });

  it.each([
    [0, { retryAfterSeconds: 65 }],
    [64, { retryAfterSeconds: 1 }],
    [65, 'reserved'],
  ])('one that started %i s ago may have forgotten used numbers', async (uptime, expected) => {
    const { url, written } = await dragonfly({ uptime });
    expect(await open(url).reserve('KEY', 'NUMBER')).toEqual(expected);
    expect(written).toHaveLength(expected === 'reserved' ? 1 : 0);
  });

  it('opens by itself when the time has passed, without asking again', async () => {
    let clock = 0;
    const now = vi.spyOn(performance, 'now').mockImplementation(() => clock);
    const settings = { uptime: 60 };
    const { url } = await dragonfly(settings);
    const store = open(url);
    expect(await store.reserve('KEY', 'A')).toEqual({ retryAfterSeconds: 5 });
    settings.uptime = 0;
    clock = 5_000;
    expect(await store.reserve('KEY', 'A')).toBe('reserved');
    now.mockRestore();
  });

  it('asks again after every reconnection: that may be another process', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const settings = { uptime: 1_000 };
    const { url, dropConnections } = await dragonfly(settings);
    const store = open(url);
    expect(await store.reserve('KEY', 'A')).toBe('reserved');
    const comesBack = async (uptime: number, expected: unknown) => {
      settings.uptime = uptime;
      dropConnections();
      await vi.waitFor(async () => expect(await store.reserve('KEY', 'B')).toEqual(expected), {
        timeout: 4_000,
        interval: 100,
      });
    };

    await comesBack(2, { retryAfterSeconds: 63 });
    await comesBack(1_000, 'reserved');
    log.mockRestore();
  });

  it('refuses everything, and says why, when its user may not ask', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { url, written } = await dragonfly({ uptime: null });
    expect(await open(url).reserve('KEY', 'A')).toBe('unknown');
    expect(written).toEqual([]);
    expect(String(log.mock.calls[0][1])).toContain('NOPERM');
    log.mockRestore();
  });

  it('is one per server, and says which setting is missing', () => {
    vi.stubEnv('REPLAY_STORE_URL', '');
    expect(() => replayStore()).toThrow(/REPLAY_STORE_URL is missing/);
    vi.stubEnv('REPLAY_STORE_URL', 'redis://127.0.0.1:1');
    expect(replayStore()).toBe(replayStore());
    vi.unstubAllEnvs();
  });
});
