'use client';

import { useCallback, useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import PillButton from '@/components/common/PillButton';
import RetryWaitStatus from '@/components/common/RetryWaitStatus';
import { useRetryWait } from '@/hooks/useRetryWait';
import { ApiError } from '@/lib/api/apiError';
import { SESSION_CONFLICT_PATH } from '@/lib/auth/rbac';
import { clearConflict } from '@/lib/session/clearConflict';
import { keepLatestSession } from '@/lib/session/keepLatest';
import { SESSION_TEXT, announceSessionEnd } from '@/lib/session/pageSession';
import { renewSession, type RenewalResult } from '@/lib/session/renewSession';
import { waitForServices } from '@/lib/session/serviceReturn';
import { clearUserStores } from '@/stores/sessionStore';
import { FORM_ACTION_BUTTON_SX } from '@/theme/theme';

/** The only thing to press on these screens: a full touch target at every width. */
const BUTTON_SX = { ...FORM_ACTION_BUTTON_SX, minHeight: 44 };

/** Before the two minutes of a receipt end. */
const RECEIPT_REFRESH_MS = 100_000;

/** Neutral screen: says nothing about whose session it is. */
function Screen({ children }: { children: ReactNode }) {
  return (
    <Stack
      spacing={2.5}
      sx={{
        minHeight: '60vh',
        maxWidth: 480,
        mx: 'auto',
        px: 2,
        py: 6,
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
      }}
    >
      {children}
    </Stack>
  );
}

/** What the person has to be told when renewing did not simply work. */
type Problem =
  | { kind: 'unavailable'; retryAfterSeconds: number }
  | { kind: 'waiting'; retryAfterSeconds?: number }
  | { kind: 'changed' };

/**
 * Shown by a private page whose access ended while the person was away (ADR-0010). A
 * render cannot write cookies, so the browser renews and asks for the page again.
 */
export function SessionResume({ contextId }: { contextId: string }) {
  const router = useRouter();
  const [problem, setProblem] = useState<Problem | null>(null);

  const conclude = useCallback(
    (result: RenewalResult) => {
      switch (result.kind) {
        case 'fresh':
          router.refresh();
          return;
        case 'ended':
          announceSessionEnd(result.reason);
          return;
        case 'unsupported':
          announceSessionEnd('expired');
          return;
        case 'conflict':
          router.replace(SESSION_CONFLICT_PATH);
          return;
        default:
          setProblem(result);
      }
    },
    [router]
  );

  useEffect(() => {
    let live = true;
    void renewSession(contextId).then((result) => {
      if (live) conclude(result);
    });
    return () => {
      live = false;
    };
  }, [contextId, conclude]);

  if (problem?.kind === 'changed') return <SessionChanged />;
  if (problem?.kind === 'waiting') {
    return <SessionWaiting contextId={contextId} problem={problem} onResult={conclude} />;
  }
  if (problem) {
    return (
      <SessionUnavailable
        retryAfterSeconds={problem.retryAfterSeconds}
        onRetry={() => {
          setProblem(null);
          void renewSession(contextId).then(conclude);
        }}
      />
    );
  }
  return <Resuming />;
}

/**
 * Calls `onReturn` each time the services answer again while the screen is open. Only for
 * what may repeat by itself: reading, and the renewal, which first asks what happened.
 */
function useServiceReturn(onReturn: () => void, retryAfterSeconds?: number) {
  const returned = useEffectEvent(onReturn);
  useEffect(() => {
    let stop: () => void;
    const wait = () => {
      stop = waitForServices(() => {
        returned();
        wait();
      }, retryAfterSeconds);
    };
    wait();
    return () => stop();
  }, [retryAfterSeconds]);
}

function Resuming() {
  return (
    <Screen>
      <CircularProgress aria-hidden size={32} />
      <Typography role="status">{SESSION_TEXT.resuming}</Typography>
    </Screen>
  );
}

/**
 * The answer of a renewal was lost and the automatic retry was used (ADR-0012). Only the
 * person tries again; when the connection returns, it just asks what happened.
 */
function SessionWaiting({
  contextId,
  problem,
  onResult,
}: {
  contextId: string;
  problem: { retryAfterSeconds?: number };
  onResult: (result: RenewalResult) => void;
}) {
  const [trying, setTrying] = useState(false);
  const wait = useRetryWait();
  const { start } = wait;

  // Each refusal is another `problem`, even with the same wait.
  useEffect(() => {
    start(new ApiError(SESSION_TEXT.waiting, 503, {}, undefined, problem.retryAfterSeconds));
  }, [start, problem]);

  const attempt = useCallback(
    async (byPerson: boolean) => {
      setTrying(true);
      onResult(await renewSession(contextId, { byPerson }));
      setTrying(false);
    },
    [contextId, onResult]
  );

  useEffect(() => {
    const onOnline = () => void attempt(false);
    window.addEventListener('online', onOnline, { once: true });
    return () => window.removeEventListener('online', onOnline);
  }, [attempt]);
  useServiceReturn(() => void attempt(false), problem.retryAfterSeconds);

  return (
    <Screen>
      <Typography role="status">{SESSION_TEXT.waiting}</Typography>
      <PillButton
        tone="cta"
        loading={trying}
        disabled={wait.waiting}
        onClick={() => void attempt(true)}
        sx={BUTTON_SX}
      >
        {wait.label ?? 'Tentar novamente'}
      </PillButton>
      <RetryWaitStatus wait={wait} />
    </Screen>
  );
}

/** Another account signed in while this page waited. */
export function SessionChanged() {
  return (
    <Screen>
      <Typography role="alert">{SESSION_TEXT.changed}</Typography>
      <PillButton tone="cta" onClick={() => window.location.reload()} sx={BUTTON_SX}>
        Reabrir a página
      </PillButton>
    </Screen>
  );
}

/** The session is kept: only the renewal, or this server's settings, is out. */
export function SessionUnavailable({
  retryAfterSeconds = 5,
  onRetry,
}: {
  retryAfterSeconds?: number;
  onRetry?: () => void;
}) {
  const router = useRouter();
  const wait = useRetryWait();
  const { start } = wait;
  const retry = onRetry ?? (() => router.refresh());
  useServiceReturn(retry, retryAfterSeconds);

  useEffect(() => {
    start(new ApiError(SESSION_TEXT.paused, 503, {}, undefined, retryAfterSeconds));
  }, [start, retryAfterSeconds]);

  return (
    <Screen>
      <Typography role="alert">{SESSION_TEXT.paused}</Typography>
      <PillButton tone="cta" disabled={wait.waiting} onClick={retry} sx={BUTTON_SX}>
        {wait.label ?? 'Tentar novamente'}
      </PillButton>
      <RetryWaitStatus wait={wait} />
    </Screen>
  );
}

/**
 * The browser holds more than one session, or cookies that contradict each other
 * (ADR-0010). Shows no account and offers the one way out.
 *
 * @param receipt Lets exactly these sessions be removed, for two minutes.
 */
export function SessionConflict({ receipt }: { receipt: string }) {
  const router = useRouter();
  const [clearing, setClearing] = useState(false);
  const [failed, setFailed] = useState(false);
  const heading = useRef<HTMLParagraphElement>(null);

  useEffect(() => heading.current?.focus(), []);

  // The page brings another receipt, or leaves if there is no conflict anymore.
  useEffect(() => {
    const look = () => {
      if (document.visibilityState === 'visible') router.refresh();
      else document.addEventListener('visibilitychange', look, { once: true });
    };
    const timer = setTimeout(look, RECEIPT_REFRESH_MS);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, [receipt, router]);

  const clear = async () => {
    setClearing(true);
    setFailed(false);
    const outcome = await clearConflict(receipt);
    if (outcome === 'cleared') {
      clearUserStores();
      router.replace('/login');
      router.refresh();
      return;
    }
    if (outcome === 'changed') router.refresh();
    else setFailed(true);
    setClearing(false);
  };

  return (
    <Screen>
      <Typography ref={heading} tabIndex={-1} sx={{ outline: 'none' }}>
        {SESSION_TEXT.conflict}
      </Typography>
      {failed ? (
        <Typography role="alert" color="error">
          Não foi possível conectar. Verifique sua internet e tente novamente.
        </Typography>
      ) : null}
      <PillButton tone="cta" loading={clearing} onClick={clear} sx={BUTTON_SX}>
        Limpar sessão e entrar novamente
      </PillButton>
    </Screen>
  );
}

/** Two tabs signed the same person in at once. */
export function SessionReconcile() {
  const router = useRouter();
  const [unavailable, setUnavailable] = useState(false);

  const conclude = useCallback(
    (outcome: Awaited<ReturnType<typeof keepLatestSession>>) => {
      if (outcome === 'done') router.refresh();
      else if (outcome === 'conflict') router.replace(SESSION_CONFLICT_PATH);
      else setUnavailable(true);
    },
    [router]
  );

  useEffect(() => {
    let live = true;
    void keepLatestSession().then((outcome) => {
      if (live) conclude(outcome);
    });
    return () => {
      live = false;
    };
  }, [conclude]);

  if (unavailable) {
    return (
      <SessionUnavailable
        onRetry={() => {
          setUnavailable(false);
          void keepLatestSession().then(conclude);
        }}
      />
    );
  }
  return <Resuming />;
}

/** The API ended the session: leaves through `SessionWatcher`, which cleans the browser. */
export function SessionEnded() {
  useEffect(() => announceSessionEnd('expired'), []);
  return (
    <Screen>
      <Typography role="status">{SESSION_TEXT.expired}</Typography>
    </Screen>
  );
}
