import { describe, expect, it } from 'vitest';
import { settleAll } from './settleAll';

const after = <T>(ms: number, value: T) =>
  new Promise<T>((resolve) => setTimeout(() => resolve(value), ms));

describe('settleAll', () => {
  it('returns the results in list order, not in order of arrival', async () => {
    await expect(settleAll([after(20, 'slow'), after(1, 'fast'), 3])).resolves.toEqual([
      'slow',
      'fast',
      3,
    ]);
  });

  it('only fails after every operation has finished', async () => {
    let finished = false;
    const slow = after(20, null).then(() => {
      finished = true;
    });

    await expect(settleAll([Promise.reject(new Error('down')), slow])).rejects.toThrow('down');

    expect(finished).toBe(true);
  });

  it('throws the first failure of the list, untouched', async () => {
    const first = new Error('first in the list');
    const late = after(10, null).then(() => {
      throw first;
    });

    await expect(
      settleAll([after(1, 'ok'), late, Promise.reject(new Error('first to arrive'))])
    ).rejects.toBe(first);
  });

  it('accepts an empty list', async () => {
    await expect(settleAll([])).resolves.toEqual([]);
  });
});
