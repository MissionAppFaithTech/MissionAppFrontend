import { randomBytes } from 'node:crypto';
import { Redis } from 'ioredis';
import { createReplayStore } from '../src/lib/server/replayStore';
import { settleAll } from '../src/lib/settleAll';
import { backendEnvFile, mainStoreAddress, replayStoreUrl } from './support/stack.mjs';
import { expect, test } from './support/test';

/** One-time numbers of the signed requests in the real main Dragonfly (ADR-0012). */
const url = replayStoreUrl(process.env.E2E_REPLAY_PASSWORD);
const random = () => randomBytes(32).toString('base64url');

test('eight servers accept the same number once between them, and remember it for 60 seconds', async () => {
  const servers = Array.from({ length: 8 }, () => createReplayStore(url));
  const main = new Redis({ ...mainStoreAddress(), password: backendEnvFile().REDIS_PASSWORD });
  try {
    const [browser, number] = [random(), random()];

    const answers = await settleAll(servers.map((store) => store.reserve(browser, number)));

    expect(answers.sort()).toEqual([...Array(7).fill('repeated'), 'reserved']);
    expect(await servers[0].reserve(random(), number)).toBe('reserved');
    const name = `ma:replay:v1:${browser}:${number}`;
    expect(await main.get(name)).toBe('1');
    expect(await main.ttl(name)).toBeGreaterThan(50);
    expect(await main.ttl(name)).toBeLessThanOrEqual(60);
  } finally {
    for (const store of servers) store.close();
    main.disconnect();
  }
});

test('the site can write these numbers in the main Dragonfly and nothing else', async () => {
  const site = new Redis(url, { enableReadyCheck: false });
  site.on('error', () => undefined);
  try {
    await expect(site.set('ma:session:x', '1')).rejects.toThrow(/NOPERM/);
    await expect(site.get(`ma:replay:v1:${random()}`)).rejects.toThrow(/NOPERM/);
    await expect(site.flushdb()).rejects.toThrow(/NOPERM/);
  } finally {
    site.disconnect();
  }
});
