import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api/client';
import { useRetryWait } from './useRetryWait';

const limited = (seconds?: number, status = 429) =>
  new ApiError('Aguarde', status, {}, 'E_TOO_MANY_REQUESTS', seconds);

describe('useRetryWait', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('counts down the wait the API asked for and calls back at the end', () => {
    const onDone = vi.fn();
    const { result } = renderHook(() => useRetryWait(onDone));
    expect(result.current).toMatchObject({ waiting: false, label: undefined, done: false });

    act(() => result.current.start(limited(3)));
    expect(result.current).toMatchObject({ waiting: true, label: 'Aguarde 3 s' });

    act(() => vi.advanceTimersByTime(1000));
    expect(result.current.label).toBe('Aguarde 2 s');
    expect(onDone).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(2000));
    expect(result.current).toMatchObject({ waiting: false, label: undefined, done: true });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it.each([
    [59, 'Aguarde 59 s'],
    [60, 'Aguarde 1 min'],
    [61, 'Aguarde 2 min'],
    [840, 'Aguarde 14 min'],
  ])('shows %d seconds as "%s"', (seconds, label) => {
    const { result } = renderHook(() => useRetryWait());
    act(() => result.current.start(limited(seconds)));
    expect(result.current.label).toBe(label);
  });

  it('keeps the right time when the tab was asleep', () => {
    const { result } = renderHook(() => useRetryWait());
    act(() => result.current.start(limited(120)));

    vi.setSystemTime(Date.now() + 90_000);
    act(() => vi.advanceTimersByTime(1000));

    expect(result.current.label).toBe('Aguarde 29 s');
  });

  it('waits on a busy server (503) too, also for a failed action result', () => {
    const { result } = renderHook(() => useRetryWait());
    act(() =>
      result.current.start({
        ok: false,
        status: 503,
        message: 'Muitos acessos',
        retryAfterSeconds: 1,
      })
    );
    expect(result.current.waiting).toBe(true);
  });

  it.each([
    ['a limit without a time', limited(undefined)],
    ['a locked account: another e-mail may still sign in', limited(300, 423)],
    ['a validation error', limited(5, 422)],
    ['any other error', new Error('falhou')],
    ['nothing', undefined],
    ['a null error', null],
  ])('does not wait on %s', (_case, error) => {
    const { result } = renderHook(() => useRetryWait());
    act(() => result.current.start(error));
    expect(result.current.waiting).toBe(false);
  });

  it('can wait again: the old "done" does not show during the new wait', () => {
    const { result } = renderHook(() => useRetryWait());
    act(() => result.current.start(limited(1)));
    act(() => vi.advanceTimersByTime(1000));
    expect(result.current.done).toBe(true);

    act(() => result.current.start(limited(5)));
    expect(result.current).toMatchObject({ waiting: true, done: false, label: 'Aguarde 5 s' });
  });

  it('calls the callback of the last render', () => {
    const first = vi.fn();
    const last = vi.fn();
    const { result, rerender } = renderHook(({ onDone }) => useRetryWait(onDone), {
      initialProps: { onDone: first },
    });
    act(() => result.current.start(limited(1)));
    rerender({ onDone: last });
    act(() => vi.advanceTimersByTime(1000));

    expect(first).not.toHaveBeenCalled();
    expect(last).toHaveBeenCalledTimes(1);
  });

  it('stops the timer when the form leaves the screen', () => {
    const { result, unmount } = renderHook(() => useRetryWait());
    act(() => result.current.start(limited(30)));
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
