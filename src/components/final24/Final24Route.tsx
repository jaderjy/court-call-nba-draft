import { Suspense, lazy, useEffect, useState } from 'react';
import type { Final24DraftDailyResponse, Final24RouteProps } from './types';

const LegacyFinal24Game = lazy(() =>
  import('../Final24Game').then((m) => ({ default: m.Final24Game }))
);

const NewFinal24Draft = lazy(() =>
  import('./Final24Draft').then((m) => ({ default: m.Final24Draft }))
);

type RouteMode = 'loading' | 'draft' | 'legacy' | 'error';

export function Final24Route(props: Final24RouteProps) {
  const [mode, setMode] = useState<RouteMode>('loading');
  const [initialDaily, setInitialDaily] = useState<Final24DraftDailyResponse | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setMode('loading');

    fetch('/api/final24/daily', {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
      .then(async (res) => {
        const data: Final24DraftDailyResponse | null = await res.json().catch(() => null);
        if (controller.signal.aborted) return;
        if (!res.ok || !data?.ok) {
          setMode('error');
          return;
        }
        if (data.version === 'f24-draft-v1' && data.run) {
          setInitialDaily(data);
          setMode('draft');
        } else {
          setInitialDaily(null);
          setMode('legacy');
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setMode('error');
      });

    return () => controller.abort();
  }, [retryTick]);

  if (mode === 'draft') {
    return (
      <Suspense fallback={<div className="min-h-[50vh]" />}>
        <NewFinal24Draft {...props} initialDaily={initialDaily} />
      </Suspense>
    );
  }

  if (mode === 'legacy') {
    return (
      <Suspense fallback={<div className="min-h-[50vh]" />}>
        <LegacyFinal24Game {...props} />
      </Suspense>
    );
  }

  if (mode === 'error') {
    return (
      <div className="mx-auto w-full max-w-[760px] px-5 py-16 text-center text-[#F5F1EA]">
        <p className="mb-4 text-sm text-[#BEB5A8]">Couldn’t load Final 24 right now.</p>
        <button
          type="button"
          className="hd-tactile-btn rounded-lg border border-white/20 bg-[#28231E] px-4 py-2.5 text-sm font-semibold text-[#F5F1EA]"
          onClick={() => setRetryTick((n) => n + 1)}
        >
          Try again
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-[50vh] w-full max-w-[760px] items-center justify-center px-5 py-16 font-mono text-xs text-[#968D80]">
      Loading Final 24…
    </div>
  );
}
