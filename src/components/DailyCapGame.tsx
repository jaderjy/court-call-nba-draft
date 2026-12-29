import { useEffect, useMemo, useRef, useState } from 'react';
import { getDailyChallengeNumber, getEasternGraceDate, nextEasternMidnight } from '../../shared/dailyCalendar.js';
import { canCompleteDynastyRoster } from '../../shared/dynastyLineup.js';
import { local, session } from '../utils/browserStorage';
import { buildChallengeUrl, getOrCreateClientId, readChallengeFromUrl } from '../utils/challengeLink';
import { copyText } from '../utils/copyText';
import { getRecentArchiveDates } from '../utils/dailyArchive';
import { trackPlay } from '../utils/playMetrics';
import { useEasternDate } from '../utils/useEasternDate';
import { DailyLeaderboardPanel } from './DailyLeaderboardPanel';
import { DynastyDraftBoard, DynastyScout } from './dynasty/DynastyDraftBoard';
import { DynastyResults, type Result } from './dynasty/DynastyResults';
import { DynastyOffseason, DynastySeries } from './dynasty/DynastySeries';
import { getDynastyRuns, loadDynastyStats, qualifyingWeek, saveOfficialDynasty } from './dynasty/dynastyProgress';
import type { Attempt, Board, DynastyPlayer, Mode, SavedResult } from './dynasty/types';
import '../dynasty-v22.css';

const SEED_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ACTIVE_DATE = 'hd_dynasty_active_date_v22';
type Context = { mode: Mode; dateKey: string; seed: string; sessionId: string };
type Response = { ok: boolean; board?: Board; attempt?: Attempt | null; error?: string; stale?: boolean };

function randomSeed() {
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), byte => SEED_ALPHABET[byte % 32]).join('');
}

function practiceId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
}

function makeContext(mode: Mode, dateKey: string, seed = '', fresh = false): Context {
  const key = `hd_dynasty_session_v22:${mode}:${dateKey}:${seed}`;
  const sessionId = mode === 'daily' ? '' : (!fresh && session.getItem(key)) || practiceId();
  if (sessionId) session.setItem(key, sessionId);
  return { mode, dateKey, seed, sessionId };
}

function initialContext(today: string) {
  const params = new URLSearchParams(window.location.search);
  const incoming = readChallengeFromUrl<{ d?: string }>();
  if (params.get('mode') === 'random') {
    const value = params.get('seed')?.toUpperCase() || '';
    return makeContext('random', '', /^[A-HJ-NP-Z2-9]{6}$/.test(value) ? value : randomSeed());
  }
  const day = params.get('date') || incoming?.d;
  if (day && getRecentArchiveDates(today, 31).some(item => item.dateKey === day)) {
    return makeContext(day === today ? 'daily' : 'archive', day);
  }
  const active = local.getItem(ACTIVE_DATE);
  if (active && active === getEasternGraceDate() && active !== today && !getDynastyRuns()[active]) return makeContext('daily', active);
  return makeContext('daily', today);
}

function historicalResult(saved?: SavedResult): Result | null {
  if (!saved) return null;
  if (saved.snapshot) return saved.snapshot;
  return {
    version: saved.version || 1, rings: saved.rings || 0,
    round: saved.furthestRound || saved.currentRound || 1, totalWins: saved.totalWins || 0,
    totalLosses: saved.totalLosses || 0, report: null,
    roundResults: (saved.roundResults || []).map(round => 'games' in round ? round
      : { round: round.round, stage: round.stage || `Round ${round.round}`,
        wins: round.userWins, losses: round.bossWins, won: round.won, games: [] }),
  };
}

async function requestAttempt(context: Context, clientId: string, fields: Record<string, unknown>, signal?: AbortSignal) {
  const response = await fetch('/api/dynasty/v22/attempt', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal,
    body: JSON.stringify({ ...context, v: '2.2', clientId, ...fields }),
  });
  const data: Response = await response.json();
  if (!data.ok && !data.stale) throw new Error(data.error || 'Reconnect to resume Dynasty.');
  return data;
}

export function DailyCapGame({ onBackHome }: { onBackHome: () => void }) {
  const today = useEasternDate();
  const clientId = useMemo(getOrCreateClientId, []);
  const [context, setContext] = useState(() => initialContext(today));
  const [board, setBoard] = useState<Board | null>(null);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [selected, setSelected] = useState<DynastyPlayer[]>([]);
  const [stats, setStats] = useState(loadDynastyStats);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [copied, setCopied] = useState('');
  const generation = useRef(0);
  const pending = useRef(false);
  const alternate = useRef<DynastyPlayer[]>([]);
  const homepagePick = useRef(new URLSearchParams(window.location.search).get('pick'));
  const archiveDates = useMemo(() => getRecentArchiveDates(today, 31), [today]);
  const stamp = context.mode === 'random' ? context.seed : `#${getDailyChallengeNumber(context.dateKey)}`;
  const saved = context.mode === 'daily' || context.mode === 'archive' ? getDynastyRuns()[context.dateKey] : undefined;
  const activeBoard = attempt?.rankedBoard || board;
  const midnight = useMemo(() => nextEasternMidnight(), [today]);
  const untilMidnight = Math.max(0, Math.ceil((midnight - now) / 60_000));
  const countdown = `${Math.floor(untilMidnight / 60)}h ${untilMidnight % 60}m`;
  const grace = getEasternGraceDate(new Date(now));
  const expired = context.mode === 'daily' && context.dateKey !== today && context.dateKey !== grace;
  const shareLink = context.mode === 'random'
    ? `${window.location.origin}/daily?mode=random&seed=${context.seed}&v=2.2`
    : buildChallengeUrl('/daily', { d: context.dateKey });

  useEffect(() => {
    trackPlay('entry', 'dynasty');
    const interval = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(interval);
  }, []);

  function switchContext(next: Context, players: DynastyPlayer[] = []) {
    if (pending.current) return;
    generation.current++;
    alternate.current = players;
    setBoard(null);
    setAttempt(null);
    setSelected([]);
    setError('');
    setCopied('');
    setLoading(true);
    setContext(next);
    const url = new URL(window.location.href);
    for (const name of ['c', 'pick', 'mode', 'seed', 'date', 'v']) url.searchParams.delete(name);
    if (next.mode === 'random') {
      url.searchParams.set('mode', 'random'); url.searchParams.set('seed', next.seed); url.searchParams.set('v', '2.2');
    } else if (next.dateKey !== today) {
      url.searchParams.set('date', next.dateKey);
    }
    window.history.replaceState(window.history.state, '', url);
  }

  useEffect(() => {
    if (expired || (context.mode === 'daily' && context.dateKey !== today && !attempt && !loading)) {
      if (!pending.current) switchContext(makeContext('daily', today));
    }
  }, [expired, today, context, attempt, loading, busy]);

  useEffect(() => {
    const token = ++generation.current;
    const abort = new AbortController();
    const params = new URLSearchParams({ mode: context.mode, dateKey: context.dateKey, seed: context.seed, v: '2.2' });
    setLoading(true);
    setError('');
    Promise.all([
      fetch(`/api/dynasty/v22/board?${params}`, { signal: abort.signal }).then(response => response.json()) as Promise<Response>,
      requestAttempt(context, clientId, { type: 'sync' }, abort.signal),
    ]).then(([boardReply, reply]) => {
      if (generation.current !== token) return;
      if (!boardReply.ok || !boardReply.board) throw new Error(boardReply.error || 'The board is unavailable.');
      const nextBoard = reply.attempt?.rankedBoard || boardReply.board;
      const pool = nextBoard.rows.flatMap(row => row.players).concat(reply.attempt?.recruited || []);
      const initialIds = reply.attempt?.lastLineupIds?.length ? reply.attempt.lastLineupIds
        : alternate.current.length ? alternate.current.map(player => player.id) : [homepagePick.current];
      const initial = initialIds.flatMap(id => pool.find(player => player.id === id) || []);
      if (canCompleteDynastyRoster(initial, pool, nextBoard.rule, reply.attempt?.cap ?? nextBoard.rule.budget)) setSelected(initial);
      alternate.current = [];
      homepagePick.current = null;
      setBoard(nextBoard);
      setAttempt(reply.attempt || null);
    }).catch((reason: unknown) => {
      if (!abort.signal.aborted && generation.current === token) setError(reason instanceof Error ? reason.message : 'Reconnect to load Dynasty.');
    }).finally(() => {
      if (generation.current === token) setLoading(false);
    });
    return () => abort.abort();
  }, [context, clientId, retry]);

  useEffect(() => {
    if (!activeBoard || attempt?.status !== 'complete' || context.mode !== 'daily') return;
    setStats(saveOfficialDynasty(attempt, activeBoard));
    if (local.getItem(ACTIVE_DATE) === context.dateKey) local.removeItem(ACTIVE_DATE);
    trackPlay('completed', 'dynasty');
  }, [attempt, activeBoard, context]);

  async function action(fields: Record<string, unknown>) {
    if (pending.current || expired) return;
    pending.current = true;
    const token = generation.current;
    setBusy(true);
    setError('');
    try {
      let current = attempt;
      if (!current) {
        const start = await requestAttempt(context, clientId, { type: 'start' });
        current = start.attempt || null;
        if (!current || generation.current !== token) return;
        setAttempt(current);
        if (context.mode === 'daily') local.setItem(ACTIVE_DATE, context.dateKey);
      }
      const reply = await requestAttempt(context, clientId, { ...fields, revision: current.revision });
      if (generation.current !== token) return;
      if (reply.attempt) {
        setAttempt(reply.attempt);
        trackPlay('first_action', 'dynasty');
      }
      if (reply.stale) setError('Your run changed in another tab. The latest position is open.');
    } catch (reason) {
      if (generation.current === token) setError(reason instanceof Error ? reason.message : 'Reconnect to resume Dynasty.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  function replay(players?: DynastyPlayer[]) {
    switchContext(makeContext(context.mode === 'random' ? 'random' : 'practice', context.dateKey, context.seed, true), players);
  }

  const finished = attempt?.status === 'complete' ? attempt : !loading && !attempt ? historicalResult(saved) : null;
  const offseasonReady = attempt?.status === 'offseason' && attempt.offseason?.perkPicked && attempt.offseason?.faPicked;
  const renderDraft = !finished && (!attempt || attempt.status === 'build' || offseasonReady);
  const scout = offseasonReady ? attempt?.offseason?.boss : attempt?.boss || activeBoard?.openingBoss;
  const submission = attempt?.status === 'complete' && context.mode === 'daily' ? {
    score: attempt.rings, tiebreaker: attempt.totalWins, meta: { version: attempt.version },
  } : null;

  return <main className="dv-page">
    <header className="dv-header">
      <div><p className="dv-meta dv-accent">{context.mode === 'daily' ? 'Daily' : context.mode} · {stamp}</p>
        <h1>$15 Dynasty</h1><p>Build a five. Survive the playoffs.</p></div>
      <div className="dv-header-actions">
        <button type="button" onClick={onBackHome}>Home</button>
        <label className="dv-select"><span className="dv-visually-hidden">Dynasty archive</span>
          <select aria-label="Dynasty archive" value={context.mode === 'random' || context.mode === 'practice' ? '' : context.dateKey}
            disabled={busy} onChange={event => switchContext(makeContext(event.target.value === today ? 'daily' : 'archive', event.target.value))}>
            <option value="" disabled>Archive</option>
            {archiveDates.map(date => <option key={date.dateKey} value={date.dateKey}>{date.label}</option>)}
          </select>
        </label>
        {context.mode === 'random' && <button type="button" disabled={busy} onClick={() => switchContext(makeContext('random', '', randomSeed(), true))}>New seed</button>}
      </div>
    </header>
    {context.mode === 'daily' && <p className="dv-progress-line">
      <span>{stats.streak} day streak</span><span>{qualifyingWeek(today, stats.days || []) >= 4 ? 'Best of 7 earned' : `${qualifyingWeek(today, stats.days || [])}/4 this week`}</span>
      <span>{stats.freezes || 0} freezes</span><span>Best · {stats.bestRings} {stats.bestRings === 1 ? 'ring' : 'rings'}</span>
      {context.dateKey !== today && <button type="button" disabled={busy} onClick={() => switchContext(makeContext('daily', today))}>Play today</button>}
    </p>}
    {context.mode === 'daily' && <details className="dv-career">
      <summary>Career Hall of Fame</summary>
      <p>Finish four official Daily runs between Monday and Sunday to earn Best of 7. Every five finishes banks one freeze, up to two.</p>
      <p>{stats.totalRings} career rings · {stats.highestRound || 0} furthest round · {stats.mastery?.length || 0}/10 championship styles</p>
      {!!stats.mastery?.length && <p>{stats.mastery.join(' · ')}</p>}
    </details>}
    {context.mode === 'random' && <div className="dv-progress-line"><span>Unranked seed</span>
      <button type="button" onClick={async () => setCopied(await copyText(shareLink) ? 'Seed link copied.' : shareLink)}>Copy seed link</button>
      {!!copied && <output>{copied}</output>}
    </div>}
    {error && <div className="dv-error" role="alert"><p>{error}</p>
      <button type="button" disabled={busy || loading} onClick={() => setRetry(value => value + 1)}>Reconnect</button></div>}
    {loading && <p className="dv-loading" role="status">Loading the scouting sheet…</p>}
    {!loading && activeBoard && <>
      {finished ? <>
        <DynastyResults result={finished} board={saved?.board || activeBoard} mode={context.mode} stamp={stamp}
          shareLink={shareLink} countdown={countdown} onPractice={replay}/>
        {context.mode === 'daily' && <details className="dv-standings"><summary>Daily standings</summary>
          <DailyLeaderboardPanel mode="dynasty" dateKey={context.dateKey} mySubmission={submission}/>
        </details>}
      </> : <>
        <section className="dv-rule-sheet" aria-label="Today’s rules">
          <div><span className="dv-meta">Draft board</span><h2>{activeBoard.archetype.name}</h2></div>
          <div><span className="dv-meta">House rule</span><h3>{activeBoard.rule.name}</h3><p>{activeBoard.rule.desc}</p></div>
          {activeBoard.signature && <div><span className="dv-meta">Finals opponent</span><h3>{activeBoard.signature.name}</h3><p>{activeBoard.signature.desc}</p></div>}
        </section>
        {attempt?.status === 'coach' && <DynastySeries attempt={attempt} busy={busy} onChoice={action}/>}
        {attempt && (attempt.status === 'champion' || attempt.status === 'offseason' && !offseasonReady) &&
          <DynastyOffseason key={attempt.round} attempt={attempt} busy={busy} onChoice={action}/>}
        {renderDraft && <>
          {offseasonReady && !!attempt?.rings && <button type="button" className="dv-secondary" disabled={busy} onClick={() => action({ type: 'finish' })}>Bank {attempt.rings === 1 ? 'the ring' : `${attempt.rings} rings`}</button>}
          {scout && <DynastyScout boss={scout}/>}
          <DynastyDraftBoard key={`${context.mode}:${stamp}:${attempt?.round || 1}`} board={activeBoard} attempt={attempt}
            selected={selected} onSelect={setSelected} busy={busy}
            onSubmit={(players, schemeId) => action({ type: 'submit-lineup', lineupIds: players.map(player => player.id), schemeId })}/>
        </>}
      </>}
    </>}
  </main>;
}
