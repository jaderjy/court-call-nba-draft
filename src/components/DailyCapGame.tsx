import { useEffect, useMemo, useRef, useState } from 'react';
import { getDailyChallengeNumber, getEasternGraceDate, nextEasternMidnight } from '../../shared/dailyCalendar.js';
import type { UnifiedStreak } from '../../shared/streakEngine.js';
import { canCompleteDynastyRoster } from '../../shared/dynastyLineup.js';
import { useMastery } from '../utils/mastery';
import { useAuth, type ArenaMilestone } from '../utils/authContext';
import { AccountSoftPrompt } from './AccountSoftPrompt';
import { local, session } from '../utils/browserStorage';
import { buildChallengeUrl, getOrCreateClientId, readChallengeFromUrl, type DynastyChallenge } from '../utils/challengeLink';
import { copyText } from '../utils/copyText';
import { getRecentArchiveDates } from '../utils/dailyArchive';
import { trackPlay } from '../utils/playMetrics';
import { useEasternDate } from '../utils/useEasternDate';
import { DailyLeaderboardPanel } from './DailyLeaderboardPanel';
import { DynastyDraftBoard } from './dynasty/DynastyDraftBoard';
import { MasteryCallout } from './MasteryLedgers';
import { DynastyLockerRoom } from './dynasty/DynastyLockerRoom';
import { DynastyPostG2 } from './dynasty/DynastyPostG2';
import { DynastyPreTip } from './dynasty/DynastyPreTip';
import { DynastyRafterHeader } from './dynasty/DynastyRafterHeader';
import { DynastyResults, type Result } from './dynasty/DynastyResults';
import { DynastyOffseason, DynastySeries } from './dynasty/DynastySeries';
import { getDynastyRuns, loadDynastyStats, qualifyingWeek, saveOfficialDynasty } from './dynasty/dynastyProgress';
import type { Attempt, Board, DynastyPlayer, Mode, SavedResult } from './dynasty/types';
import '../dynasty-v22.css';

const SEED_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ACTIVE_DATE = 'hd_dynasty_active_date_v22';
const ACTIVE_FREEPLAY = 'hd_dynasty_active_freeplay_v3';
const BOARD_CACHE_PREFIX = 'hd_dynasty_board_v3:';
const memoryBoardCache = new Map<string, Board>();
type Context = { mode: Mode; dateKey: string; seed: string; sessionId: string };
type ApiResponse = { ok: boolean; board?: Board; attempt?: Attempt | null; streak?: UnifiedStreak | null; milestones?: ArenaMilestone[] | null; error?: string; stale?: boolean };

class AttemptRequestError extends Error {
  kind: 'move' | 'transport';
  constructor(message: string, kind: 'move' | 'transport') {
    super(message);
    this.kind = kind;
  }
}

function boardCacheKey(ctx: Pick<Context, 'mode' | 'dateKey' | 'seed'>) {
  return `${BOARD_CACHE_PREFIX}${ctx.mode}:${ctx.dateKey}:${ctx.seed}`;
}

function readCachedBoard(ctx: Pick<Context, 'mode' | 'dateKey' | 'seed'>): Board | null {
  const key = boardCacheKey(ctx);
  const mem = memoryBoardCache.get(key);
  if (mem) return mem;
  try {
    const raw = session.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Board;
    if (parsed && Array.isArray(parsed.rows)) {
      memoryBoardCache.set(key, parsed);
      return parsed;
    }
  } catch {}
  return null;
}

function writeCachedBoard(ctx: Pick<Context, 'mode' | 'dateKey' | 'seed'>, value: Board) {
  const key = boardCacheKey(ctx);
  memoryBoardCache.set(key, value);
  try { session.setItem(key, JSON.stringify(value)); } catch {}
}

function randomSeed() {
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) => SEED_ALPHABET[byte % 32]).join('');
}

function practiceId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function readActiveFreePlay(): { seed: string; sessionId: string } | null {
  try {
    const raw = local.getItem(ACTIVE_FREEPLAY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { seed?: string; sessionId?: string };
    if (parsed?.seed && /^[A-HJ-NP-Z2-9]{6}$/.test(parsed.seed) && parsed?.sessionId) {
      return { seed: parsed.seed, sessionId: parsed.sessionId };
    }
  } catch {}
  return null;
}

function writeActiveFreePlay(seed: string, sessionId: string) {
  try { local.setItem(ACTIVE_FREEPLAY, JSON.stringify({ seed, sessionId })); } catch {}
}

function clearActiveFreePlay() {
  try { local.removeItem(ACTIVE_FREEPLAY); } catch {}
}

function makeContext(mode: Mode, dateKey: string, seed = '', fresh = false): Context {
  const key = `hd_dynasty_session_v3:${mode}:${dateKey}:${seed}`;
  if (mode === 'random') {
    const saved = !fresh ? local.getItem(key) : null;
    const sessionId = saved || practiceId();
    local.setItem(key, sessionId);
    writeActiveFreePlay(seed, sessionId);
    return { mode, dateKey, seed, sessionId };
  }
  const sessionId = mode === 'daily' ? '' : (!fresh && session.getItem(key)) || practiceId();
  if (sessionId) session.setItem(key, sessionId);
  return { mode, dateKey, seed, sessionId };
}

function initialContext(today: string) {
  const params = new URLSearchParams(window.location.search);
  const incoming = readChallengeFromUrl<{ d?: string }>();
  if (params.get('mode') === 'random') {
    const value = params.get('seed')?.toUpperCase() || '';
    if (/^[A-HJ-NP-Z2-9]{6}$/.test(value)) {
      return makeContext('random', '', value, false);
    }
    const activeFp = readActiveFreePlay();
    if (activeFp) {
      local.setItem(`hd_dynasty_session_v3:random::${activeFp.seed}`, activeFp.sessionId);
      return { mode: 'random' as Mode, dateKey: '', seed: activeFp.seed, sessionId: activeFp.sessionId };
    }
    return makeContext('random', '', randomSeed(), true);
  }
  const day = params.get('date') || incoming?.d;
  if (day && getRecentArchiveDates(today, 31).some((item) => item.dateKey === day)) {
    return makeContext(day === today ? 'daily' : 'archive', day);
  }
  const active = local.getItem(ACTIVE_DATE);
  if (active && active === getEasternGraceDate() && active !== today && !getDynastyRuns()[active]) return makeContext('daily', active);
  return makeContext('daily', today);
}

// Reconstruct real W-L and baseline distribution curve for legacy saved runs (never show empty 0-0!)
function historicalResult(saved?: SavedResult): Result | null {
  if (!saved) return null;
  if (saved.snapshot) return saved.snapshot;
  const rounds = (saved.roundResults || []).map((round) => 'games' in round
    ? round
    : {
      round: round.round,
      stage: round.stage || `Round ${round.round}`,
      wins: round.userWins,
      losses: round.bossWins,
      won: round.won,
      games: [],
    });
  const totalWins = saved.totalWins ?? rounds.reduce((s, r) => s + (r.wins || 0), 0);
  const totalLosses = saved.totalLosses ?? rounds.reduce((s, r) => s + (r.losses || 0), 0);
  const rings = saved.rings || 0;
  const round = saved.furthestRound || saved.currentRound || Math.max(1, rounds.length);
  const band = rings >= 2 ? 5 : rings >= 1 ? 4 : Math.min(3, Math.max(0, round - 1));
  const distribution = [0.28, 0.21, 0.16, 0.11, 0.11, 0.13];
  const percentile = distribution.slice(0, band).reduce((s, n) => s + n, 0) + 0.5 * distribution[band];
  return {
    version: saved.version || 1,
    rings,
    round,
    totalWins,
    totalLosses,
    roundResults: rounds,
    report: {
      distribution,
      source: 'Estimated from calibrated runs',
      sample: 10000,
      measured: 0,
      band,
      percentile,
      draftIq: 0.5,
      expectedWins: totalWins,
      playedWins: totalWins,
      initialWinChance: 0.3,
      capShape: [],
      style: 'Saved Run',
      turningPoint: null,
      fit: { strength: 'Saved before v3 breakdown', issues: [], roster: [] },
      alternate: null,
      tomorrow: null,
    },
  };
}

async function requestAttempt(context: Context, clientId: string, fields: Record<string, unknown>, signal?: AbortSignal) {
  let response: Response;
  try {
    response = await fetch('/api/dynasty/v3/attempt', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({ ...context, v: '3.0', clientId, ...fields }),
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new AttemptRequestError('Reconnect to resume Dynasty.', 'transport');
  }
  let data: ApiResponse;
  try {
    data = await response.json();
  } catch {
    throw new AttemptRequestError('Reconnect to resume Dynasty.', 'transport');
  }
  if (!data.ok && !data.stale) {
    const isMoveRejection = response.status === 400 || response.status === 422;
    throw new AttemptRequestError(
      data.error || (isMoveRejection ? 'That move is not legal for your current lineup or cap.' : 'Reconnect to resume Dynasty.'),
      isMoveRejection ? 'move' : 'transport'
    );
  }
  return data;
}

export function DailyCapGame({ onBackHome, onNavigatePath }: { onBackHome: () => void; onNavigatePath?: (path: string) => void }) {
  void onBackHome;
  const today = useEasternDate();
  const { streak: unifiedStreak, updateStreak, updateMilestones } = useAuth();
  const mastery = useMastery();
  const clientId = useMemo(getOrCreateClientId, []);
  const displayName = useMemo(() => (local.getItem('cc_name') || 'Hooper').trim().slice(0, 20) || 'Hooper', []);
  const incomingChallenge = useMemo(() => readChallengeFromUrl<DynastyChallenge>(), []);
  const initialCtxRef = useRef<Context | null>(null);
  if (!initialCtxRef.current) initialCtxRef.current = initialContext(today);
  const [context, setContext] = useState<Context>(() => initialCtxRef.current!);
  const [board, setBoard] = useState<Board | null>(() => readCachedBoard(initialCtxRef.current!));
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [selected, setSelected] = useState<DynastyPlayer[]>([]);
  const [sixthMan, setSixthMan] = useState<DynastyPlayer | null>(null);
  const [rosterNotice, setRosterNotice] = useState('');
  const [recruitAnnouncement, setRecruitAnnouncement] = useState('');
  const [stats, setStats] = useState(loadDynastyStats);
  const [transportError, setTransportError] = useState('');
  const [moveError, setMoveError] = useState('');
  const [boardLoading, setBoardLoading] = useState(() => !readCachedBoard(initialCtxRef.current!));
  const [syncPending, setSyncPending] = useState(true);
  const [syncReady, setSyncReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [copied, setCopied] = useState('');
  const [confirmEndRun, setConfirmEndRun] = useState(false);
  const [lockerFocusTick, setLockerFocusTick] = useState(0);
  const generation = useRef(0);
  const pending = useRef(false);
  const userTouchedRef = useRef(false);
  const prevPhaseKeyRef = useRef<string | null>(null);
  const boardRef = useRef<Board | null>(board);
  boardRef.current = board;
  const alternate = useRef<DynastyPlayer[]>([]);
  const homepagePick = useRef(new URLSearchParams(window.location.search).get('pick'));

  const archiveDates = useMemo(() => getRecentArchiveDates(today, 30), [today]);
  const saved = useMemo(() => context.mode === 'daily' || context.mode === 'archive' ? getDynastyRuns()[context.dateKey] : undefined, [context, attempt?.status]);
  const activeBoard = attempt?.rankedBoard || board;
  const expired = context.mode === 'daily' && context.dateKey !== today && context.dateKey !== getEasternGraceDate();
  const stamp = context.mode === 'random' ? context.seed : `#${getDailyChallengeNumber(context.dateKey)}`;
  const finished = attempt?.status === 'complete' ? attempt : (!boardLoading && syncReady && !attempt ? historicalResult(saved) : null);
  const shareLink = useMemo(() => {
    if (context.mode === 'random') {
      return `${window.location.origin}/15-dollar-dynasty?mode=random&seed=${context.seed}`;
    }
    if (finished) {
      return buildChallengeUrl('/15-dollar-dynasty', {
        n: displayName,
        d: context.dateKey,
        r: finished.rings,
        w: finished.totalWins,
        l: finished.totalLosses,
      });
    }
    return buildChallengeUrl('/15-dollar-dynasty', { d: context.dateKey });
  }, [context, finished?.rings, finished?.totalWins, finished?.totalLosses, displayName]);

  const countdown = useMemo(() => {
    const ms = Math.max(0, nextEasternMidnight(new Date(now)) - now);
    const h = Math.floor(ms / 3_600_000);
    const m = Math.floor((ms % 3_600_000) / 60_000);
    return `${h}h ${String(m).padStart(2, '0')}m`;
  }, [now]);

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(interval);
  }, []);

  function switchContext(next: Context, players: DynastyPlayer[] = []) {
    if (pending.current) return;
    generation.current++;
    alternate.current = players;
    userTouchedRef.current = false;
    const cached = readCachedBoard(next);
    setBoard(cached);
    setAttempt(null);
    setSelected([]);
    setSixthMan(null);
    setRosterNotice('');
    setRecruitAnnouncement('');
    setTransportError('');
    setMoveError('');
    setCopied('');
    setConfirmEndRun(false);
    setBoardLoading(!cached);
    setSyncPending(true);
    setSyncReady(false);
    setContext(next);
    const url = new URL(window.location.href);
    for (const name of ['c', 'pick', 'mode', 'seed', 'date', 'v']) url.searchParams.delete(name);
    if (next.mode === 'random') {
      url.searchParams.set('mode', 'random');
      url.searchParams.set('seed', next.seed);
    } else if (next.dateKey !== today) {
      url.searchParams.set('date', next.dateKey);
    }
    window.history.replaceState(window.history.state, '', url);
  }

  useEffect(() => {
    if (expired || (context.mode === 'daily' && context.dateKey !== today && !attempt && !boardLoading && !syncPending)) {
      if (!pending.current) switchContext(makeContext('daily', today));
    }
  }, [expired, today, context, attempt, boardLoading, syncPending, busy]);

  useEffect(() => {
    const token = ++generation.current;
    const abort = new AbortController();
    const params = new URLSearchParams({ mode: context.mode, dateKey: context.dateKey, seed: context.seed });
    const cached = readCachedBoard(context);
    setTransportError('');
    setMoveError('');
    setSyncPending(true);
    setSyncReady(false);
    userTouchedRef.current = false;

    const applySeededPicks = (targetBoard: Board) => {
      if (userTouchedRef.current) return;
      const pool = targetBoard.rows.flatMap((row) => row.players);
      const initialIds = alternate.current.length ? alternate.current.map((p) => p.id) : [homepagePick.current];
      const initial = initialIds.flatMap((id) => pool.find((p) => p.id === id) || []);
      if (initial.length > 0 && canCompleteDynastyRoster(initial, pool, targetBoard.rule, targetBoard.rule.budget)) {
        setSelected(initial);
      }
    };

    if (cached) {
      setBoard(cached);
      setBoardLoading(false);
      applySeededPicks(cached);
    } else {
      setBoardLoading(true);
      fetch(`/api/dynasty/v3/board?${params}`, { signal: abort.signal })
        .then((r) => r.json() as Promise<ApiResponse>)
        .then((boardReply) => {
          if (generation.current !== token) return;
          if (!boardReply.ok || !boardReply.board) throw new Error(boardReply.error || 'The board is unavailable.');
          writeCachedBoard(context, boardReply.board);
          setBoard((prev) => prev || boardReply.board!);
          setBoardLoading(false);
          if (!attempt) applySeededPicks(boardReply.board);
        })
        .catch((reason: unknown) => {
          if (!abort.signal.aborted && generation.current === token) {
            setBoardLoading(false);
            setTransportError(reason instanceof Error ? reason.message : 'Reconnect to load Dynasty.');
          }
        });
    }

    // Fire attempt sync independently so the draft board paints immediately without blocking on DB/sync RTT
    requestAttempt(context, clientId, { type: 'sync' }, abort.signal)
      .then((reply) => {
        if (generation.current !== token) return;
        const resolvedBoard = reply.attempt?.rankedBoard || boardRef.current;
        if (reply.attempt?.rankedBoard) {
          setBoard(reply.attempt.rankedBoard);
          setBoardLoading(false);
        }
        if (reply.attempt && resolvedBoard) {
          const pool = resolvedBoard.rows.flatMap((row) => row.players).concat(reply.attempt.recruited || []);
          const initialIds = reply.attempt.lastLineupIds?.length ? reply.attempt.lastLineupIds
            : alternate.current.length ? alternate.current.map((p) => p.id) : [homepagePick.current];
          const initial = initialIds.flatMap((id) => pool.find((p) => p.id === id) || []);
          if (canCompleteDynastyRoster(initial, pool, resolvedBoard.rule, reply.attempt.cap ?? resolvedBoard.rule.budget)) {
            setSelected(initial);
          }
          setSixthMan(reply.attempt.sixthUnlocked ? (reply.attempt.sixthMan || null) : null);
        } else if (!userTouchedRef.current && resolvedBoard) {
          applySeededPicks(resolvedBoard);
        }
        alternate.current = [];
        homepagePick.current = null;
        setAttempt(reply.attempt || null);
        if (reply.streak) updateStreak(reply.streak);
        setSyncReady(true);
      })
      .catch((reason: unknown) => {
        if (!abort.signal.aborted && generation.current === token) {
          setSyncReady(false);
          setTransportError(reason instanceof Error ? reason.message : 'Reconnect to load Dynasty.');
        }
      })
      .finally(() => {
        if (generation.current === token) setSyncPending(false);
      });

    return () => abort.abort();
  }, [context, clientId, retry]);

  useEffect(() => {
    if (context.mode !== 'random' || !context.seed) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get('mode') !== 'random' || url.searchParams.get('seed') !== context.seed) {
      for (const name of ['c', 'pick', 'date', 'v']) url.searchParams.delete(name);
      url.searchParams.set('mode', 'random');
      url.searchParams.set('seed', context.seed);
      window.history.replaceState(window.history.state, '', url);
    }
  }, [context.mode, context.seed]);

  useEffect(() => {
    if (attempt?.status === 'complete' && context.mode === 'random') {
      clearActiveFreePlay();
      return;
    }
    if (!activeBoard || attempt?.status !== 'complete' || context.mode !== 'daily') return;
    setStats(saveOfficialDynasty(attempt, activeBoard));
    if (local.getItem(ACTIVE_DATE) === context.dateKey) local.removeItem(ACTIVE_DATE);
    trackPlay('completed', 'dynasty');
  }, [attempt, activeBoard, context]);

  function reconcileRosterFromAttempt(
    nextAttempt: Attempt,
    nextBoard: Board,
    prevSixth: DynastyPlayer | null,
    shouldSyncStarters: boolean
  ) {
    const pool = nextBoard.rows.flatMap((row) => row.players).concat(nextAttempt.recruited || []);
    let mappedStarters: DynastyPlayer[] | null = null;
    if (shouldSyncStarters && nextAttempt.lastLineupIds?.length) {
      const mapped = nextAttempt.lastLineupIds.flatMap((id) => pool.find((p) => p.id === id) || []);
      if (mapped.length > 0) {
        mappedStarters = mapped;
        setSelected(mapped);
      }
    }
    const nextSixth = nextAttempt.sixthUnlocked ? (nextAttempt.sixthMan || null) : null;
    if (
      prevSixth &&
      !nextAttempt.sixthUnlocked &&
      (nextAttempt.systems || []).some((s) => s.id === 'thibs-ironman')
    ) {
      const starterList = mappedStarters || (nextAttempt.activeStarters?.length ? nextAttempt.activeStarters : selected);
      const startersSpend = starterList.reduce((sum, p) => sum + p.capCost, 0);
      const cashLeft = Math.max(0, nextAttempt.cap - startersSpend);
      setRosterNotice(`Short Rotation removed ${prevSixth.name}. $${cashLeft} left.`);
    }
    setSixthMan(nextSixth);
  }

  async function action(fields: Record<string, unknown>) {
    if (pending.current || expired || !syncReady) return;
    pending.current = true;
    const token = generation.current;
    const prevAttempt = attempt;
    const prevSixth = prevAttempt?.sixthUnlocked ? (sixthMan || prevAttempt.sixthMan || null) : sixthMan;
    setBusy(true);
    setTransportError('');
    setMoveError('');
    setConfirmEndRun(false);
    if (fields.type === 'submit-lineup') setRosterNotice('');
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
        const nextBoard = reply.attempt.rankedBoard || board;
        const lineupChanged =
          JSON.stringify(prevAttempt?.lastLineupIds || []) !== JSON.stringify(reply.attempt.lastLineupIds || []);
        const phaseChanged = prevAttempt?.status !== reply.attempt.status;
        const shouldSyncStarters = Boolean(
          reply.stale || phaseChanged || fields.type !== 'submit-lineup' || lineupChanged
        );
        if (nextBoard) {
          reconcileRosterFromAttempt(reply.attempt, nextBoard, prevSixth, shouldSyncStarters);
        } else {
          setSixthMan(reply.attempt.sixthUnlocked ? (reply.attempt.sixthMan || null) : null);
        }

        // Announce upcoming provisional lineup updates after recruiting a free agent (#39)
        if (fields.type === 'locker-pick' && fields.faId && prevAttempt?.bracketPreview && reply.attempt.bracketPreview) {
          const prevMap = new Map(prevAttempt.bracketPreview.map((it) => [it.round, it.keyPlayers.map((k) => k.id).join(',')]));
          const changedStages = reply.attempt.bracketPreview
            .filter((it) => prevMap.has(it.round) && prevMap.get(it.round) !== it.keyPlayers.map((k) => k.id).join(','))
            .map((it) => it.stage);
          const recruitedName = prevAttempt.locker?.freeAgents.find((f) => f.id === fields.faId)?.name || 'free agent';
          if (changedStages.length > 0) {
            setRecruitAnnouncement(`Recruited ${recruitedName}. Upcoming provisional lineups updated: ${changedStages.join(', ')}.`);
          } else {
            setRecruitAnnouncement(`Recruited ${recruitedName} to your shelf.`);
          }
        } else if (fields.type === 'submit-lineup') {
          setRecruitAnnouncement('');
        }

        setAttempt(reply.attempt);
        if (reply.streak) updateStreak(reply.streak);
        if (reply.milestones) updateMilestones(reply.milestones);
        trackPlay('first_action', 'dynasty');
      }
      if (reply.stale) setMoveError('Your run changed in another tab. The latest position is open.');
    } catch (reason) {
      if (generation.current === token) {
        if (reason instanceof AttemptRequestError && reason.kind === 'move') {
          setMoveError(reason.message);
        } else {
          setTransportError(reason instanceof Error ? reason.message : 'Reconnect to resume Dynasty.');
        }
      }
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  function replay(players?: DynastyPlayer[]) {
    switchContext(makeContext(context.mode === 'random' ? 'random' : 'practice', context.dateKey, context.seed, true), players);
  }

  const isLegacyV22 = attempt?.version === 22;
  const lockerReady = attempt?.status === 'locker' && attempt.locker?.cardPicked && attempt.locker?.faPicked;
  const legacyOffseasonReady = attempt?.status === 'offseason' && attempt.offseason?.perkPicked && attempt.offseason?.faPicked;
  const renderDraft = !finished && (!attempt || attempt.status === 'build' || lockerReady || legacyOffseasonReady);
  const scout = lockerReady ? attempt?.locker?.boss : legacyOffseasonReady ? attempt?.offseason?.boss : attempt?.boss || activeBoard?.openingBoss;
  const preview = attempt?.bracketPreview || activeBoard?.bracketPreview || [];
  const submission = useMemo(() => (
    attempt?.status === 'complete' && context.mode === 'daily'
      ? { score: attempt.rings, tiebreaker: attempt.totalWins, meta: { version: attempt.version } }
      : null
  ), [attempt?.status, attempt?.rings, attempt?.totalWins, attempt?.version, context.mode]);

  const phaseKey = boardLoading || !activeBoard
    ? null
    : finished
      ? `complete:${context.mode}:${stamp}`
      : attempt?.status === 'coach'
        ? `coach:${attempt.round}:${attempt.series?.games.length || 0}`
        : attempt?.status === 'locker' && lockerReady
          ? `retool:${attempt.round}`
          : attempt?.status === 'locker' || attempt?.status === 'champion'
            ? `${attempt.status}:${attempt.round}:${lockerFocusTick}`
            : `${attempt?.status || 'build'}:${context.mode}:${stamp}:${attempt?.round || 1}`;

  // Scroll + focus phase heading once per phase change, below measured masthead (#34)
  useEffect(() => {
    if (!phaseKey) return;
    if (prevPhaseKeyRef.current === null) {
      prevPhaseKeyRef.current = phaseKey;
      return;
    }
    if (prevPhaseKeyRef.current === phaseKey) return;
    prevPhaseKeyRef.current = phaseKey;
    const raf = window.requestAnimationFrame(() => {
      const heading = document.querySelector<HTMLElement>('.dv-page [data-phase-heading]');
      if (!heading) return;
      heading.focus({ preventScroll: true });
      const mastheadH = document.querySelector('header.app-masthead')?.getBoundingClientRect().height || 64;
      const top = Math.max(0, heading.getBoundingClientRect().top + window.scrollY - mastheadH - 12);
      const behavior: ScrollBehavior = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
      window.scrollTo({ top, behavior });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [phaseKey]);

  const canEndFreePlay = context.mode === 'random' && Boolean(attempt && attempt.status !== 'complete');
  const endRunWillBank = Boolean(attempt && attempt.rings > 0 && ['locker', 'champion'].includes(attempt.status));
  const activeRings = finished ? finished.rings : (attempt?.rings || 0);
  const activeRound = finished ? finished.round : (attempt?.round || 1);
  const activeRoundResults = finished ? (finished.roundResults || []) : (attempt?.roundResults || []);
  const activeCap = attempt?.cap ?? activeBoard?.rule.budget ?? 15;
  const headerCopyVisible = context.mode === 'random' && !finished;

  return (
    <main className="dv-page">
      <DynastyRafterHeader
        mode={context.mode}
        stamp={stamp}
        today={today}
        dateKey={context.dateKey}
        archiveDates={archiveDates}
        busy={busy}
        finished={Boolean(finished)}
        rings={activeRings}
        round={activeRound}
        roundResults={activeRoundResults}
        cap={activeCap}
        board={activeBoard}
        boss={scout}
        preview={preview}
        showOpponentPill={Boolean(renderDraft && scout && !finished)}
        stats={stats}
        unifiedStreak={unifiedStreak}
        qualifyingDays={qualifyingWeek(today, stats.days || [])}
        canEndFreePlay={canEndFreePlay}
        copied={headerCopyVisible ? copied : ''}
        onSwitchMode={(nextMode) => {
          if (nextMode === 'random') {
            if (context.mode !== 'random') {
              const activeFp = readActiveFreePlay();
              if (activeFp) {
                local.setItem(`hd_dynasty_session_v3:random::${activeFp.seed}`, activeFp.sessionId);
                switchContext({ mode: 'random', dateKey: '', seed: activeFp.seed, sessionId: activeFp.sessionId });
              } else {
                switchContext(makeContext('random', '', randomSeed(), true));
              }
            }
          } else if (context.mode !== 'daily') {
            switchContext(makeContext('daily', today));
          }
        }}
        onSelectArchive={(targetDate) => switchContext(makeContext(targetDate === today ? 'daily' : 'archive', targetDate))}
        onPlayToday={() => switchContext(makeContext('daily', today))}
        onCopyBoardLink={async () => {
          const ok = await copyText(shareLink);
          if (ok) {
            setCopied('Copied');
            window.setTimeout(() => setCopied(''), 2000);
          }
        }}
        onToggleEndRun={() => setConfirmEndRun((v) => !v)}
        onNewBoard={() => switchContext(makeContext('random', '', randomSeed(), true))}
      />

      {/* Only the ranked daily board earns stamps */}
      {context.mode === 'daily' && mastery && activeBoard && (
        <MasteryCallout className="my-3" lines={[
          { label: 'House Rule', ledger: mastery.ledgers.houseRules, id: activeBoard.rule.id },
          { label: 'Board Layout', ledger: mastery.ledgers.boardLayouts, id: activeBoard.archetype.id },
        ]} />
      )}

      {activeRings >= 1 && (
        <AccountSoftPrompt
          trigger="dynasty_ring1"
          returnTo="/15-dollar-dynasty"
          className="mt-3"
        />
      )}

      {confirmEndRun && canEndFreePlay && (
        <div className="dv-end-confirm" role="alertdialog" aria-label="Confirm ending Free Play run">
          <p>
            {endRunWillBank && attempt
              ? `Bank ${attempt.rings === 1 ? '1 ring' : `${attempt.rings} rings`} and finish this Free Play run?`
              : 'End this Free Play run and open a new board?'}
          </p>
          <div className="dv-confirm-pair">
            <button
              type="button"
              className="dv-primary"
              disabled={busy}
              onClick={() => {
                setConfirmEndRun(false);
                if (endRunWillBank) {
                  void action({ type: 'finish' });
                } else {
                  clearActiveFreePlay();
                  try { local.removeItem(`hd_dynasty_session_v3:random::${context.seed}`); } catch {}
                  switchContext(makeContext('random', '', randomSeed(), true));
                }
              }}
            >
              {endRunWillBank ? 'Confirm bank & finish' : 'Confirm end run'}
            </button>
            <button type="button" className="dv-secondary" disabled={busy} onClick={() => setConfirmEndRun(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {context.mode !== 'random' && incomingChallenge?.n && incomingChallenge.d === context.dateKey && typeof incomingChallenge.r === 'number' && (
        <p className="dv-progress-line" role="status">
          <span>
            Challenge from <strong>{incomingChallenge.n}</strong>: beat{' '}
            <strong>{incomingChallenge.r} {incomingChallenge.r === 1 ? 'ring' : 'rings'}</strong> ({incomingChallenge.w}–{incomingChallenge.l})
          </span>
        </p>
      )}

      {transportError && (
        <div className="dv-error" role="alert">
          <p>{transportError}</p>
          <button type="button" disabled={busy || boardLoading || syncPending} onClick={() => setRetry((v) => v + 1)}>Reconnect</button>
        </div>
      )}

      {boardLoading && <p className="dv-loading" role="status">Loading the scouting sheet…</p>}

      {!boardLoading && activeBoard && (
        finished ? (
          <>
            <DynastyResults
              result={finished}
              board={saved?.board || activeBoard}
              mode={context.mode}
              dateKey={context.dateKey}
              stamp={stamp}
              shareLink={shareLink}
              countdown={countdown}
              onPractice={replay}
              onNewBoard={context.mode === 'random' ? () => switchContext(makeContext('random', '', randomSeed(), true)) : undefined}
              onNavigatePath={onNavigatePath}
            />
            {context.mode === 'daily' && (
              <section className="dv-standings-open">
                <DailyLeaderboardPanel mode="dynasty" dateKey={context.dateKey} mySubmission={submission} />
              </section>
            )}
          </>
        ) : (
          <>
            {attempt?.status !== 'coach' && !renderDraft && (() => {
              const showRule = activeBoard.rule.id !== 'R00';
              const showSignature = Boolean(activeBoard.signature);
              if (!showRule && !showSignature) return null;
              return (
                <section className="dv-rule-sheet" data-count={(showRule ? 1 : 0) + (showSignature ? 1 : 0)} aria-label="Today’s rules">
                  {showRule && <div><span className="dv-meta">House rule</span><h3>{activeBoard.rule.name}</h3><p>{activeBoard.rule.desc}</p></div>}
                  {showSignature && (
                    <div><span className="dv-meta">Finals wrinkle</span><h3>{activeBoard.signature!.name}</h3><p>{activeBoard.signature!.desc}</p></div>
                  )}
                </section>
              );
            })()}

            {/* Active Coach / Systems bar during retool */}
            {!isLegacyV22 && attempt && (attempt.coach || (attempt.systems?.length ?? 0) > 0) && renderDraft && (
              <div className="dv-active-mods dv-active-mods-slim">
                {attempt.coach && <span><em className="dv-meta">Coach</em> {attempt.coach.name}</span>}
                {(attempt.systems || []).map((s) => <span key={s.id}><em className="dv-meta">System</em> {s.name}</span>)}
                {attempt.keysActive && <span className="dv-keys-pill">Keys gamble active</span>}
              </div>
            )}

            {attempt?.status === 'pretip' && (
              <DynastyPreTip
                attempt={attempt}
                busy={busy}
                moveError={moveError}
                onTipOff={(payload) => action({ type: 'tip-off', ...payload })}
              />
            )}

            {attempt?.status === 'coach' && !isLegacyV22 && (
              <DynastyPostG2
                key={`${attempt.round}:${attempt.series?.games.length || 0}`}
                attempt={attempt}
                busy={busy}
                moveError={moveError}
                onSimRest={(payload) => action({ type: 'sim-rest', ...payload })}
              />
            )}

            {attempt?.status === 'coach' && isLegacyV22 && (
              <DynastySeries attempt={attempt} busy={busy} onChoice={action} />
            )}

            {attempt && !isLegacyV22 && (attempt.status === 'champion' || (attempt.status === 'locker' && !lockerReady)) && (
              <DynastyLockerRoom
                attempt={attempt}
                busy={busy}
                moveError={moveError}
                recruitAnnouncement={recruitAnnouncement}
                onContinueToLocker={() => setLockerFocusTick((n) => n + 1)}
                onAction={action}
              />
            )}

            {attempt && isLegacyV22 && (attempt.status === 'champion' || (attempt.status === 'offseason' && !legacyOffseasonReady)) && (
              <DynastyOffseason key={attempt.round} attempt={attempt} busy={busy} onChoice={action} />
            )}

            {renderDraft && (
              <>
                {lockerReady && !!attempt?.rings && (
                  <button type="button" className="dv-secondary" disabled={busy} onClick={() => action({ type: 'finish' })}>
                    Bank {attempt.rings === 1 ? '1 ring' : `${attempt.rings} rings`}
                  </button>
                )}
                <DynastyDraftBoard
                  key={`${context.mode}:${stamp}:${attempt?.round || 1}`}
                  board={activeBoard}
                  attempt={attempt}
                  selected={selected}
                  sixthMan={sixthMan}
                  stageLabel={scout?.stage}
                  systemNotice={rosterNotice}
                  moveError={moveError}
                  onDismissSystemNotice={() => setRosterNotice('')}
                  onClearMoveError={() => setMoveError('')}
                  onSelect={(next) => {
                    userTouchedRef.current = true;
                    setSelected(next);
                  }}
                  onSelectSixth={(next) => {
                    userTouchedRef.current = true;
                    setSixthMan(next);
                  }}
                  busy={busy}
                  syncPending={!syncReady}
                  onSubmit={(starters, sixth) => {
                    setRosterNotice('');
                    void action({
                      type: 'submit-lineup',
                      lineupIds: starters.map((p) => p.id),
                      sixthManId: attempt?.sixthUnlocked ? (sixth?.id || null) : null,
                    });
                  }}
                />
              </>
            )}
          </>
        )
      )}
    </main>
  );
}
