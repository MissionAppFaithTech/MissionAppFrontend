import { useEffect, useState, useSyncExternalStore } from 'react';

const TIMEOUT_MS = 3_000;

function subscribe(onChange: () => void) {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

async function answers(): Promise<boolean> {
  try {
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    return (await fetch('/api/auth/availability', { cache: 'no-store', signal })).ok;
  } catch {
    return false;
  }
}

/**
 * Whether this site can be reached, for what only it can do, such as removing the session
 * cookies. A network alone proves nothing, so while `watching` the site is asked once, and
 * again when the network returns. Until it answers, it counts as reachable.
 */
export function useSiteReachable(watching: boolean): boolean {
  const online = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true
  );
  const [answered, setAnswered] = useState(true);

  useEffect(() => {
    if (!watching || !online) return;
    let live = true;
    void answers().then((ok) => {
      if (live) setAnswered(ok);
    });
    return () => {
      live = false;
    };
  }, [watching, online]);

  return online && answered;
}
