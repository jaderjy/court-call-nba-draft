import { useEffect, useState } from 'react';
import { CONTAINER } from '../utils/layout';

interface RatioCount {
  returned: number;
  total: number;
}

interface DayNumbersRow {
  dateKey: string;
  isToday: boolean;
  newPlayers: number;
  nextDayReady: boolean;
  nextDayReturned: number | null;
  within7Ready: boolean;
  within7Returned: number | null;
  final24Players: number;
  dynastyPlayers: number;
  liveDraftPlayers: number;
  draftsStarted: number;
  draftsFinished: number;
}

interface SourceNumbersRow {
  source: string;
  arrived: number;
  finishedGame: number;
  cameBackLater: number;
}

interface OwnerNumbersResponse {
  ok: true;
  todayDate: string;
  firstTrackingDate: string | null;
  summary: {
    newPlayers: number;
    nextDay: RatioCount;
    within7: RatioCount;
    drafts: { finished: number; started: number };
  };
  days: DayNumbersRow[];
  sources: SourceNumbersRow[];
}

function formatShare(num: number | null, denom: number): string {
  if (num === null || denom <= 0) return '–';
  const pct = Math.round((num / denom) * 100);
  return `${pct}% (${num} of ${denom})`;
}

export function OwnerNumbersPage({ onBackHome }: { onBackHome: () => void }) {
  const [status, setStatus] = useState<'loading' | 'missing' | 'ready'>('loading');
  const [data, setData] = useState<OwnerNumbersResponse | null>(null);

  useEffect(() => {
    let active = true;
    const ctrl = new AbortController();
    fetch('/api/owner/numbers', {
      credentials: 'same-origin',
      signal: ctrl.signal,
    })
      .then(async (res) => {
        if (!res.ok) {
          if (active) setStatus('missing');
          return;
        }
        const json = (await res.json()) as Partial<OwnerNumbersResponse>;
        if (!active) return;
        if (!json?.ok || !Array.isArray(json.days) || !Array.isArray(json.sources) || !json.summary) {
          setStatus('missing');
          return;
        }
        setData(json as OwnerNumbersResponse);
        setStatus('ready');
      })
      .catch(() => {
        if (active && !ctrl.signal.aborted) setStatus('missing');
      });
    return () => {
      active = false;
      ctrl.abort();
    };
  }, []);

  useEffect(() => {
    if (status === 'ready') {
      document.title = 'Player numbers | HoopDuel';
    }
  }, [status]);

  if (status === 'loading') {
    return (
      <div className="flex min-h-[50vh] w-full items-center justify-center p-8" role="status" aria-live="polite">
        <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-card)] px-4 py-2.5 text-xs font-medium text-[var(--text-secondary)]">
          Loading…
        </div>
      </div>
    );
  }

  if (status === 'missing' || !data) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-12">
        <div className="hd-guide-article space-y-4 p-8 text-center">
          <h1 className="eb-display text-3xl font-bold uppercase">Page not found</h1>
          <p className="text-sm text-[var(--text-secondary)]">That link doesn't exist, or it may have moved.</p>
          <button
            type="button"
            className="eb-btn-primary min-h-11 rounded-[10px] px-5 text-sm font-semibold"
            onClick={onBackHome}
          >
            Back to HoopDuel
          </button>
        </div>
      </main>
    );
  }

  const startedLine = data.firstTrackingDate || data.todayDate;
  const { summary } = data;

  return (
    <main className={`${CONTAINER} min-w-0 py-8 pb-20 text-[var(--text-primary)]`}>
      <header className="mb-6">
        <h1 className="eb-display text-3xl font-bold uppercase tracking-[0.02em] sm:text-4xl">
          Player numbers
        </h1>
        <p className="mt-2 text-sm text-[var(--text-secondary)]">
          Counts people who finished a game. Draft and source counts start on {startedLine}.
        </p>
      </header>

      <section aria-label="Last 7 full days" className="mb-8 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="min-w-0 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-4">
          <div className="text-xs font-medium text-[var(--text-secondary)]">New players (last 7 full days)</div>
          <div className="mt-2 font-mono-num text-2xl font-semibold text-[var(--text-primary)]">
            {summary.newPlayers}
          </div>
        </div>
        <div className="min-w-0 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-4">
          <div className="text-xs font-medium text-[var(--text-secondary)]">Back the next day</div>
          <div className="mt-2 font-mono-num text-2xl font-semibold text-[var(--text-primary)]">
            {formatShare(summary.nextDay.returned, summary.nextDay.total)}
          </div>
        </div>
        <div className="min-w-0 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-4">
          <div className="text-xs font-medium text-[var(--text-secondary)]">Back within 7 days</div>
          <div className="mt-2 font-mono-num text-2xl font-semibold text-[var(--text-primary)]">
            {formatShare(summary.within7.returned, summary.within7.total)}
          </div>
        </div>
        <div className="min-w-0 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-4">
          <div className="text-xs font-medium text-[var(--text-secondary)]">Drafts finished (last 7 full days)</div>
          <div className="mt-2 font-mono-num text-2xl font-semibold text-[var(--text-primary)]">
            {formatShare(summary.drafts.finished, summary.drafts.started)}
          </div>
        </div>
      </section>

      <section className="mb-8 min-w-0">
        <h2 className="eb-display mb-3 text-xl font-bold uppercase tracking-[0.02em]">Last 30 days</h2>
        <div className="w-full overflow-x-auto rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-card)]">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-[var(--text-tertiary)]">
                <th className="px-3 py-2.5 font-medium">Day</th>
                <th className="px-3 py-2.5 text-right font-medium">New</th>
                <th className="px-3 py-2.5 text-right font-medium">Next day</th>
                <th className="px-3 py-2.5 text-right font-medium">Within 7 days</th>
                <th className="px-3 py-2.5 text-right font-medium">Final 24</th>
                <th className="px-3 py-2.5 text-right font-medium">$15 Dynasty</th>
                <th className="px-3 py-2.5 text-right font-medium">Live drafts</th>
                <th className="px-3 py-2.5 text-right font-medium">2+ drafts</th>
              </tr>
            </thead>
            <tbody>
              {data.days.map((row) => (
                <tr key={row.dateKey} className="border-b border-[var(--border-subtle)] last:border-b-0">
                  <td className="whitespace-nowrap px-3 py-2 font-mono-num text-[var(--text-primary)]">
                    {row.dateKey}
                    {row.isToday ? ' (so far)' : ''}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right font-mono-num text-[var(--text-primary)]">
                    {row.newPlayers}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right font-mono-num text-[var(--text-secondary)]">
                    {row.nextDayReady ? formatShare(row.nextDayReturned, row.newPlayers) : '–'}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right font-mono-num text-[var(--text-secondary)]">
                    {row.within7Ready ? formatShare(row.within7Returned, row.newPlayers) : '–'}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right font-mono-num text-[var(--text-secondary)]">
                    {row.final24Players}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right font-mono-num text-[var(--text-secondary)]">
                    {row.dynastyPlayers}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right font-mono-num text-[var(--text-secondary)]">
                    {row.liveDraftPlayers}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right font-mono-num text-[var(--text-secondary)]">
                    {row.draftsStarted > 0 ? `${row.draftsFinished} of ${row.draftsStarted}` : '–'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="min-w-0">
        <h2 className="eb-display mb-3 text-xl font-bold uppercase tracking-[0.02em]">Sources</h2>
        <div className="w-full overflow-x-auto rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-card)]">
          <table className="w-full min-w-[400px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-[var(--text-tertiary)]">
                <th className="px-3 py-2.5 font-medium">Source</th>
                <th className="px-3 py-2.5 text-right font-medium">Arrived</th>
                <th className="px-3 py-2.5 text-right font-medium">Finished a game</th>
                <th className="px-3 py-2.5 text-right font-medium">Came back later</th>
              </tr>
            </thead>
            <tbody>
              {data.sources.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-3 py-4 text-center text-[var(--text-tertiary)]">
                    No tagged visits yet.
                  </td>
                </tr>
              ) : (
                data.sources.map((row) => (
                  <tr key={row.source} className="border-b border-[var(--border-subtle)] last:border-b-0">
                    <td className="whitespace-nowrap px-3 py-2 font-mono-num text-[var(--text-primary)]">
                      {row.source}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-mono-num text-[var(--text-primary)]">
                      {row.arrived}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-mono-num text-[var(--text-secondary)]">
                      {formatShare(row.finishedGame, row.arrived)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-mono-num text-[var(--text-secondary)]">
                      {formatShare(row.cameBackLater, row.arrived)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
