import { useEffect, useState } from 'react';
import { local } from '../utils/browserStorage';
import { getOrCreateClientId } from '../utils/challengeLink';
import { CREW_CHANGE_EVENT, getMyCrew, type CrewDaily } from '../utils/crew';
import type { LeaderboardSubmission } from './DailyLeaderboardPanel';

const posted = new Set<string>();

/** Crew scores under a finished daily. Posts the score to the player's crew, then shows where it landed. */
export function DailyCrewStrip({ mode, dateKey, mySubmission }: {
  mode: 'final24' | 'dynasty';
  dateKey: string;
  mySubmission: LeaderboardSubmission | null;
}) {
  const [crew, setCrew] = useState(getMyCrew);
  const [daily, setDaily] = useState<CrewDaily | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const finished = Boolean(mySubmission);

  useEffect(() => {
    const onChange = () => { setCrew(getMyCrew()); setAttempt((value) => value + 1); };
    window.addEventListener(CREW_CHANGE_EVENT, onChange);
    return () => window.removeEventListener(CREW_CHANGE_EVENT, onChange);
  }, []);

  useEffect(() => {
    if (!crew || !mySubmission) return;
    let cancelled = false;
    setFailed(false);
    setDaily(null);
    const clientId = getOrCreateClientId();
    const key = `${mode}:${dateKey}:${crew}`;
    const load = async () => {
      if (!posted.has(key)) {
        const res = await fetch(`/api/leaderboard/${mode}`, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            dateKey, name: local.getItem('cc_name') || 'Anonymous', audience: 'group', groupCode: crew,
            score: mySubmission.score, meta: mySubmission.meta, clientId,
          }),
        });
        if (!res.ok) throw new Error('Score was not posted.');
        posted.add(key);
      }
      const res = await fetch(`/api/league/${crew}/daily?${new URLSearchParams({ dateKey, clientId })}`, { credentials: 'same-origin' });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error('Crew scores are unavailable.');
      if (!cancelled) setDaily(json[mode]);
    };
    load().catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
    // The score cannot change once a daily is finished.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt, crew, dateKey, finished, mode]);

  if (!crew || !finished) return null;
  const isDraftF24 = mode === 'final24' && daily?.scoringVersion === 'f24-draft-v1';
  const scoreText = (score: number) =>
    mode === 'final24'
      ? (isDraftF24 ? String(Math.round(score)) : score.toFixed(1))
      : `${score} ${score === 1 ? 'ring' : 'rings'}`;
  return (
    <section className="hd-gm-card mb-3 text-left" aria-label={`${crew} crew today`}>
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">{crew} today</h2>
        <a className="ledger-link inline-flex min-h-11 items-center text-xs" href={`/league/${crew}`}>Open crew page</a>
      </div>
      {failed ? (
        <p role="alert" className="text-sm text-[var(--text-secondary)]">
          Crew scores did not load.{' '}
          <button type="button" className="ledger-link min-h-11" onClick={() => setAttempt((value) => value + 1)}>Try again</button>
        </p>
      ) : !daily ? (
        <p role="status" className="text-sm text-[var(--text-secondary)]">Loading crew scores…</p>
      ) : (
        <ol className="flex flex-wrap gap-2">
          {daily.rows.slice(0, 6).map((row, idx) => (
            <li key={`${row.rank}-${idx}-${row.name}`} className={`flex min-w-0 max-w-full items-center gap-2 rounded-md border px-2.5 py-1.5 text-sm text-[var(--text-primary)] ${row.isYou ? 'border-[var(--accent-court)]' : 'border-[var(--border-subtle)]'}`}>
              <span className="truncate">{row.rank}. {row.name}{row.isYou ? ' (you)' : ''}</span>
              <span className="font-mono-num shrink-0 text-[var(--text-secondary)]">{scoreText(row.score)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
