'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/** Too many attempts (429), or a server without room or without its limits (503). */
const WAIT_STATUSES = new Set([429, 503]);

type RetryWait = {
  /** The submit button stays disabled while true. */
  waiting: boolean;
  /** "Aguarde 12 s", for the button; `undefined` when not waiting. */
  label: string | undefined;
  /** The last wait is over (for {@link RetryWaitStatus}). */
  done: boolean;
  /** Starts the countdown when `error` carries one; other errors are ignored. */
  start: (error: unknown) => void;
};

function secondsFrom(error: unknown): number {
  if (typeof error !== 'object' || error === null) return 0;
  const { status, retryAfterSeconds } = error as { status?: unknown; retryAfterSeconds?: unknown };
  if (typeof status !== 'number' || !WAIT_STATUSES.has(status)) return 0;
  return typeof retryAfterSeconds === 'number' ? retryAfterSeconds : 0;
}

function waitLabel(seconds: number): string {
  return seconds < 60 ? `Aguarde ${seconds} s` : `Aguarde ${Math.ceil(seconds / 60)} min`;
}

/**
 * Countdown for a form the API asked to wait (backend ADR-0047). The person
 * submits again: a password or a save is never resent on its own.
 *
 * @param onDone Runs once when the wait ends, e.g. to clear the old message.
 */
export function useRetryWait(onDone?: () => void): RetryWait {
  const [until, setUntil] = useState<number | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [done, setDone] = useState(false);

  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);

  useEffect(() => {
    if (until === null) return;
    const timer = setInterval(() => {
      // From the clock, not by counting ticks: background tabs skip them.
      const left = Math.ceil((until - Date.now()) / 1000);
      setSecondsLeft(Math.max(0, left));
      if (left > 0) return;
      setUntil(null);
      setDone(true);
      onDoneRef.current?.();
    }, 1000);
    return () => clearInterval(timer);
  }, [until]);

  const start = useCallback((error: unknown) => {
    const seconds = Math.ceil(secondsFrom(error));
    if (seconds <= 0) return;
    setDone(false);
    setSecondsLeft(seconds);
    setUntil(Date.now() + seconds * 1000);
  }, []);

  const waiting = until !== null;
  return { waiting, label: waiting ? waitLabel(secondsLeft) : undefined, done, start };
}
