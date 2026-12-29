import { afterEach, describe, expect, it, vi } from 'vitest';
import { readLocalState } from './localState';

afterEach(() => vi.unstubAllGlobals());

describe('readLocalState', () => {
  it.each([
    ['refuses', async () => new Response('{}', { status: 500 })],
    ['is out of reach', () => Promise.reject(new TypeError('offline'))],
    ['answers something else', async () => new Response('<html>')],
  ])('never takes the session for lost when this site %s', async (_when, answer) => {
    vi.stubGlobal('fetch', answer);
    await expect(readLocalState()).resolves.toEqual({ state: 'unavailable' });
  });
});
