import { ShotclockBackboard, type ShotEvent, type ShotEventKind, type TierFlashEvent } from './ShotclockBackboard';
import { sfx, type ShotSwishTier } from '../utils/sound';
import { local } from '../utils/browserStorage';
import { trackPlay } from '../utils/playMetrics';
import { useState, useEffect, useMemo, useRef } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  Check,
  Copy,
  Download,
  Flame,
  HelpCircle,
  Infinity as InfinityIcon,
  RefreshCw,
  Search,
  Swords,
  Timer,
  Trophy,
} from 'lucide-react';
import {
  resolveTypedPlayer,
  getTodayDateKey,
  getDailyChallengeNumber,
  getDeepCutRoundPrompts,
  evaluateDeepCutAnswer,
  formatRarityOdds,
  getDeepCutRank,
  buildDeepCutShareText,
} from '../../shared/soloEngine.js';
import { PlayerAvatar } from './PlayerCard';
import { DailyLeaderboardPanel } from './DailyLeaderboardPanel';
import { AdSlot } from './AdSlot';
import { downloadDeepCutCard } from '../utils/matchupCard';
import {
  DeepCutChallenge,
  buildChallengeUrl,
  getOrCreateClientId,
  readChallengeFromUrl,
} from '../utils/challengeLink';
import { getRecentArchiveDates } from '../utils/dailyArchive';

interface DeepCutPrompt {
  id: string;
  category: string;
  title: string;
  subtitle: string;
  badge: string;
  matches: (p: any) => boolean;
}

interface DeepCutResult {
  prompt: DeepCutPrompt;
  valid: boolean;
  reason: string | null;
  player: any;
  autocorrected?: boolean;
  points: number;
  multiplier: number;
  pickPct: number;
  rarityTier: string;
  rarityTone: string;
  bestDeepCut: {
    id: string;
    name: string;
    team: string;
    pos: string;
    years?: string;
    statSummary?: string;
    rarityTier?: string;
    points: number;
    multiplier: number;
    pickPct: number;
  } | null;
  familiarAnswer?: { name: string; points: number } | null;
  matchCount: number;
}

interface SavedDailyDeepCut {
  dateKey: string;
  streak: number;
  lastPlayedDate: string;
  bestPoints: number;
  todayPoints?: number;
  todayHits?: number;
}

import { copyText } from '../utils/copyText';
import { daysBetween, nextDailyStreak } from '../../shared/dailyCalendar.js';
import { useEasternDate } from '../utils/useEasternDate';

const STORAGE_KEY = 'hd_deepcut_v2';
const RUNS_STORAGE_KEY = 'hd_deepcut_runs_v1';

interface SavedDeepCutRun {
  results: DeepCutResult[];
  totalPoints: number;
  hits: number;
  totalMultiplier: number;
  completedAt: number;
  ranked?: boolean;
}

interface RankedShotclockAttempt {
  dateKey: string;
  round: number;
  revision: number;
  status: 'question' | 'review' | 'complete' | 'expired';
  timeLeft: number;
  misses: string[];
  entries: { id: string | null; valid?: boolean; skipped?: boolean; autocorrected?: boolean }[];
}

function loadRunsMap(): Record<string, SavedDeepCutRun> {
  try {
    const raw = local.getItem(RUNS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveCompletedRun(dateKey: string, run: SavedDeepCutRun) {
  try {
    const map = loadRunsMap();
    map[dateKey] = run;
    const keys = Object.keys(map).sort();
    if (keys.length > 35) {
      for (const k of keys.slice(0, keys.length - 35)) delete map[k];
    }
    local.setItem(RUNS_STORAGE_KEY, JSON.stringify(map));
  } catch {}
}

function loadStats(): SavedDailyDeepCut {
  try {
    const raw = local.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return { dateKey: '', streak: 0, lastPlayedDate: '', bestPoints: 0 };
}

function saveStats(stats: SavedDailyDeepCut) {
  try {
    local.setItem(STORAGE_KEY, JSON.stringify(stats));
  } catch {}
}

export function DeepCutGame({
  onBackHome,
  onHostLiveDuel,
}: {
  onBackHome: () => void;
  onHostLiveDuel?: () => void;
}) {
  useEffect(() => trackPlay('entry', 'shotclock'), []);
  const todayKey = useEasternDate();
  const incoming = useMemo(() => readChallengeFromUrl<DeepCutChallenge>(), []);
  const initialDateKey =
    incoming?.d && /^\d{4}-\d{2}-\d{2}$/.test(incoming.d) && incoming.d <= todayKey ? incoming.d : todayKey;
  const [selectedDateKey, setSelectedDateKey] = useState<string>(initialDateKey);
  const effectiveDateKey = selectedDateKey;
  const challengeNum = useMemo(() => getDailyChallengeNumber(effectiveDateKey), [effectiveDateKey]);
  const archiveDates = useMemo(() => getRecentArchiveDates(todayKey, 30), [todayKey]);

  const [mode, setMode] = useState<'daily' | 'endless'>(() =>
    new URLSearchParams(window.location.search).get('mode') === 'endless' ? 'endless' : 'daily'
  );
  const [practiceReplay, setPracticeReplay] = useState(false);
  const challenge = mode === 'daily' && !practiceReplay && incoming?.d === effectiveDateKey ? incoming : null;
  const [started, setStarted] = useState(false);
  const [ranked, setRanked] = useState<RankedShotclockAttempt | null>(null);
  const [rankedBusy, setRankedBusy] = useState(false);
  const [rankedError, setRankedError] = useState<string | null>(null);
  const rankedRequest = useRef<AbortController | null>(null);
  const deadlineRef = useRef(0);
  const [nameChoices, setNameChoices] = useState<any[]>([]);
  const [runSeed, setRunSeed] = useState<number>(() => Math.floor(Math.random() * 1e9));
  const [savedRuns, setSavedRuns] = useState<Record<string, SavedDeepCutRun>>(() => loadRunsMap());
  const [roundIdx, setRoundIdx] = useState(0);
  const [timeLeft, setTimeLeft] = useState(25);
  const [triesLeft, setTriesLeft] = useState(3);
  const [triedWrongIds, setTriedWrongIds] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<{ tone: 'red' | 'amber'; title: string; message: string } | null>(null);
  const [showScoringHelp, setShowScoringHelp] = useState(false);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<DeepCutResult[]>(() => {
    if (mode !== 'daily') return [];
    const saved = loadRunsMap()[initialDateKey];
    return saved?.results?.length === 7 ? saved.results : [];
  });
  const [lockedResult, setLockedResult] = useState<DeepCutResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedChallenge, setCopiedChallenge] = useState(false);
  const [stats, setStats] = useState<SavedDailyDeepCut>(() => loadStats());
  const [shakeNonce, setShakeNonce] = useState(0);
  const [invalidShakeNonce, setInvalidShakeNonce] = useState(0);
  const [pendingCorrection, setPendingCorrection] = useState<{ raw: string; suggestion: string; playerId: string } | null>(null);
  const [transitionTarget, setTransitionTarget] = useState<number | null>(null);
  const transitionTimerRef = useRef<number | null>(null);
  const [shotEvent, setShotEvent] = useState<ShotEvent | null>(null);
  const [inFlightPlayerName, setInFlightPlayerName] = useState<string | null>(null);
  const [tierFlash, setTierFlash] = useState<TierFlashEvent | null>(null);
  const [rollPoints, setRollPoints] = useState<number | null>(null);
  const [rolling, setRolling] = useState(false);
  const rollRafRef = useRef<number | null>(null);
  const flashNonceRef = useRef(0);
  const roundCardRef = useRef<HTMLDivElement | null>(null);
  const thudTimerRef = useRef<number | null>(null);
  const [pendingReveal, setPendingReveal] = useState<
    | {
        nonce: number;
        type: 'lock';
        entry: DeepCutResult;
        rankedEntries?: DeepCutResult[];
        rankedComplete?: boolean;
      }
    | {
        nonce: number;
        type: 'wrong-try';
        feedbackMsg: string;
        remainingMs: number;
        playerId: string;
        nextTries: number;
        isRanked: boolean;
      }
    | null
  >(null);
  const shotNonceRef = useRef(0);
  const lastTickSecRef = useRef<number | null>(null);
  const pendingRevealRef = useRef(pendingReveal);
  pendingRevealRef.current = pendingReveal;
  const rollingRef = useRef(false);
  rollingRef.current = rolling;
  const inputRef = useRef<HTMLInputElement | null>(null);
  const lockedAtRef = useRef<number>(0);

  const shotInFlight = pendingReveal !== null;

  const tierKindForPoints = (points: number): ShotSwishTier =>
    points >= 90 ? 'mythic' : points >= 70 ? 'deep-cut' : points >= 40 ? 'solid' : 'common';

  const stopRarityRoll = (snapToTarget?: number | null) => {
    if (rollRafRef.current !== null) {
      cancelAnimationFrame(rollRafRef.current);
      rollRafRef.current = null;
    }
    setRolling(false);
    setRollPoints(snapToTarget ?? null);
  };

  const triggerCardThud = (strength: 'soft' | 'hard') => {
    const el = roundCardRef.current;
    if (!el) return;
    el.classList.remove('eb-sc-thud-soft', 'eb-sc-thud-hard');
    // Force reflow so rapid consecutive Kawhi rim bounces retrigger the recoil cleanly without unmounting canvas
    void el.offsetWidth;
    el.classList.add(strength === 'hard' ? 'eb-sc-thud-hard' : 'eb-sc-thud-soft');
    if (thudTimerRef.current !== null) window.clearTimeout(thudTimerRef.current);
    thudTimerRef.current = window.setTimeout(() => {
      thudTimerRef.current = null;
      el.classList.remove('eb-sc-thud-soft', 'eb-sc-thud-hard');
    }, strength === 'hard' ? 200 : 160);
  };

  const emitShot = (kind: ShotEventKind, opts?: { buzzerBeater?: boolean; quick?: boolean; shooterName?: string | null }): number => {
    shotNonceRef.current += 1;
    const nonce = shotNonceRef.current;
    setInFlightPlayerName(opts?.shooterName ?? null);
    setShotEvent({ nonce, kind, buzzerBeater: opts?.buzzerBeater, quick: opts?.quick });
    return nonce;
  };

  const startRarityRoll = (target: number) => {
    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced || target <= 10) {
      setRolling(false);
      setRollPoints(target);
      return;
    }
    if (rollRafRef.current !== null) cancelAnimationFrame(rollRafRef.current);
    const dur = target >= 90 ? 1020 : target >= 70 ? 800 : target >= 40 ? 560 : 300;
    const start = performance.now();
    let lastTickAt = 0;
    let crossedSolid = false;
    let crossedDeep = false;
    let crossedMythic = false;
    setRolling(true);
    setRollPoints(10);

    const step = (now: number) => {
      const t = Math.min(1, (now - start) / dur);
      // Slight dramatic slowdown approaching Mythic (90+)
      const eased = target >= 90
        ? (t < 0.72 ? (t / 0.72) * 0.86 : 0.86 + (1 - Math.pow(1 - (t - 0.72) / 0.28, 2.2)) * 0.14)
        : 1 - Math.pow(1 - t, 2.2);
      const val = Math.round(10 + (target - 10) * eased);
      setRollPoints(val);

      if (now - lastTickAt >= 55 && t < 1) {
        lastTickAt = now;
        sfx.rarityTick(Math.min(1, (val - 10) / 90));
      }
      if (!crossedSolid && val >= 40) {
        crossedSolid = true;
        sfx.tierCross('solid');
      }
      if (!crossedDeep && val >= 70) {
        crossedDeep = true;
        sfx.tierCross('deep-cut');
        flashNonceRef.current += 1;
        setTierFlash({ nonce: flashNonceRef.current, tier: 'deep-cut' });
      }
      if (!crossedMythic && val >= 90) {
        crossedMythic = true;
        sfx.tierCross('mythic');
        flashNonceRef.current += 1;
        setTierFlash({ nonce: flashNonceRef.current, tier: 'mythic' });
      }

      if (t < 1) {
        rollRafRef.current = requestAnimationFrame(step);
      } else {
        rollRafRef.current = null;
        setRollPoints(target);
        setRolling(false);
      }
    };
    rollRafRef.current = requestAnimationFrame(step);
  };

  const resolvePendingReveal = (nonce?: number) => {
    const p = pendingRevealRef.current;
    if (!p) return;
    if (nonce !== undefined && p.nonce !== nonce) return;
    pendingRevealRef.current = null;
    setPendingReveal(null);
    setInFlightPlayerName(null);

    if (p.type === 'lock') {
      lockedAtRef.current = Date.now();
      inputRef.current?.blur();
      if (p.rankedEntries) {
        setResults(p.rankedEntries);
        if (p.rankedComplete) {
          saveFinishedRun(p.rankedEntries, true);
        }
      } else {
        setResults((prev) => [...prev, p.entry]);
      }
      setLockedResult(p.entry);
      if (p.entry.valid) {
        startRarityRoll(p.entry.points);
      } else {
        stopRarityRoll(null);
      }
      setFeedback(null);
      setPendingCorrection(null);
      setQuery('');
      setNameChoices([]);
    } else {
      // Wrong NBA player finished rimming out: restore paused clock (local) & show mismatch
      if (!p.isRanked) {
        deadlineRef.current = performance.now() + p.remainingMs;
        setTimeLeft(Math.max(1, Math.ceil(p.remainingMs / 1000)));
        setTriesLeft(p.nextTries);
        setTriedWrongIds((prev) => [...prev, p.playerId]);
      }
      setShakeNonce((n) => n + 1);
      try { navigator.vibrate?.(35); } catch {}
      setFeedback({ tone: 'red', title: '', message: p.feedbackMsg });
      setQuery('');
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  };

  const prompts: DeepCutPrompt[] = useMemo(
    () => getDeepCutRoundPrompts({ mode, dateKey: effectiveDateKey, seed: runSeed }),
    [mode, effectiveDateKey, runSeed]
  );

  const isFinished = results.length >= 7 && !lockedResult && !pendingReveal;
  const currentPrompt = prompts[roundIdx] || null;
  const usedIds = useMemo(
    () => results.filter((r) => r.valid && r.player).map((r) => r.player.id as string),
    [results]
  );

  const totalPoints = useMemo(
    () => results.reduce((sum, r) => sum + (r.valid ? r.points : 0), 0),
    [results]
  );

  const totalMultiplier = useMemo(
    () => results.reduce((acc, r) => (r.valid ? acc * Math.max(1, r.multiplier) : acc), 1),
    [results]
  );

  const hits = results.filter((r) => r.valid).length;
  const bestAnswer = [...results].filter(result => result.valid).sort((a, b) => b.points - a.points)[0];
  const playing = started && !isFinished && !lockedResult && transitionTarget === null;
  const canRank = mode === 'daily' && effectiveDateKey === todayKey && !practiceReplay;

  useEffect(() => () => {
    rankedRequest.current?.abort();
    if (transitionTimerRef.current !== null) {
      window.clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = null;
    }
    if (rollRafRef.current !== null) {
      cancelAnimationFrame(rollRafRef.current);
      rollRafRef.current = null;
    }
    if (thudTimerRef.current !== null) {
      window.clearTimeout(thudTimerRef.current);
      thudTimerRef.current = null;
    }
  }, []);

  const triggerInvalidShake = () => {
    setInvalidShakeNonce((n) => n + 1);
    emitShot('invalid');
    try { navigator.vibrate?.(35); } catch {}
    inputRef.current?.focus();
  };

  useEffect(() => {
    if (!playing || !currentPrompt || shotInFlight) {
      if (shotInFlight) return;
      lastTickSecRef.current = null;
      return;
    }
    const tick = () => {
      const seconds = Math.max(0, Math.ceil((deadlineRef.current - performance.now()) / 1000));
      setTimeLeft(seconds);
      if (seconds >= 1 && seconds <= 5 && seconds !== lastTickSecRef.current) {
        lastTickSecRef.current = seconds;
        sfx.shotTick(seconds);
      } else if (seconds > 5) {
        lastTickSecRef.current = null;
      }
      if (seconds === 0) {
        if (ranked) {
          if (!rankedError) void sendRanked('sync');
        } else lockMiss(null);
      }
    };
    const timer = window.setInterval(tick, 150);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [playing, currentPrompt, usedIds, ranked, rankedError, shotInFlight]);

  const sendRanked = async (type: 'start' | 'sync' | 'guess' | 'skip' | 'next', playerId?: string, autocorrected?: boolean) => {
    if (rankedRequest.current) return;
    const request = new AbortController();
    rankedRequest.current = request;
    const sent = performance.now();
    const timeout = window.setTimeout(() => request.abort('timeout'), 6000);
    setRankedBusy(true);
    setRankedError(null);
    try {
      const response = await fetch('/api/shotclock/attempt', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: request.signal,
        body: JSON.stringify({ dateKey: effectiveDateKey, clientId: getOrCreateClientId(), type, revision: ranked?.revision, playerId, autocorrected }),
      });
      const body = await response.json();
      if (rankedRequest.current !== request) return;
      if (!response.ok) throw new Error(body.error || 'Couldn’t reach the server — try reconnecting or hop into practice.');
      const attempt: RankedShotclockAttempt = body.attempt;
      setRanked(attempt);
      if (attempt.status === 'expired') {
        setRankedError('You’ve already used today’s ranked run. You can still play in Free Play.');
        return;
      }
      const correct: string[] = [];
      const entries = attempt.entries.map((entry, index): DeepCutResult => {
        const result = evaluateDeepCutAnswer(prompts[index], entry.id, correct) as Omit<DeepCutResult, 'prompt'>;
        if (entry.valid && entry.id) correct.push(entry.id);
        return { ...result, prompt: prompts[index], autocorrected: entry.autocorrected,
          ...(entry.skipped ? { reason: 'Skipped this one.', rarityTier: 'SKIPPED' } : {}) };
      });
      setStarted(true);
      setShowLeaderboard(false);
      setShowScoringHelp(false);
      setTransitionTarget(null);
      setRoundIdx(attempt.round);
      setTriedWrongIds(attempt.misses);
      setTriesLeft(3 - attempt.misses.length);
      const remaining = attempt.status === 'question'
        ? Math.max(0, attempt.timeLeft - (performance.now() - sent) / 2)
        : Math.max(0, attempt.timeLeft);
      deadlineRef.current = performance.now() + remaining;
      setTimeLeft(Math.ceil(remaining / 1000));
      const showCard = attempt.status === 'complete' && (type === 'start' || type === 'next');
      const locked = (attempt.status === 'review' || (attempt.status === 'complete' && !showCard)) ? entries.at(-1) || null : null;
      const lockedRaw = attempt.entries.at(-1);

      if (locked && type !== 'start' && type !== 'next' && !lockedRaw?.skipped) {
        const kind: ShotEventKind = locked.valid
          ? tierKindForPoints(locked.points)
          : lockedRaw?.id
          ? 'wrong'
          : 'timeout';
        const nonce = emitShot(kind, {
          buzzerBeater: locked.valid && remaining <= 3000,
          shooterName: locked.player?.name || null,
        });
        setFeedback(null);
        setPendingCorrection(null);
        setNameChoices([]);
        setQuery('');
        inputRef.current?.blur();
        setPendingReveal({
          nonce,
          type: 'lock',
          entry: locked,
          rankedEntries: entries,
          rankedComplete: attempt.status === 'complete',
        });
        return;
      }

      if (type === 'guess' && attempt.status === 'question' && playerId && attempt.misses.includes(playerId)) {
        setResults(entries);
        const wrong = evaluateDeepCutAnswer(prompts[attempt.round], playerId, correct);
        const remainingTries = 3 - attempt.misses.length;
        const nonce = emitShot('wrong', { quick: true, shooterName: wrong.player?.name || null });
        setPendingCorrection(null);
        setNameChoices([]);
        setQuery('');
        setPendingReveal({
          nonce,
          type: 'wrong-try',
          feedbackMsg: `${wrong.reason} ${remainingTries} ${remainingTries === 1 ? 'try' : 'tries'} left.`,
          remainingMs: remaining,
          playerId,
          nextTries: remainingTries,
          isRanked: true,
        });
        return;
      }

      setResults(entries);
      lockedAtRef.current = locked ? Date.now() : 0;
      setPendingReveal(null);
      setLockedResult(locked);
      if (lockedRaw?.skipped) {
        emitShot('skip');
      } else if (type === 'start' || type === 'next') {
        setShotEvent(null);
        lastTickSecRef.current = null;
      }
      setFeedback(null);
      setPendingCorrection(null);
      setNameChoices([]);
      setQuery('');
      if (locked) inputRef.current?.blur();
      else window.setTimeout(() => inputRef.current?.focus(), 20);
      if (showCard || (locked && attempt.status === 'complete')) saveFinishedRun(entries, true);
    } catch (error) {
      if (rankedRequest.current === request) {
        setTransitionTarget(null);
        setRankedError(
          request.signal.aborted ? 'Lost connection for a sec — hit reconnect to pick up where you left off.' :
            error instanceof Error ? error.message : 'Couldn’t reach the server — try reconnecting or hop into practice.'
        );
      }
    } finally {
      window.clearTimeout(timeout);
      if (rankedRequest.current === request) {
        rankedRequest.current = null;
        setRankedBusy(false);
      }
    }
  };

  const startClock = () => {
    deadlineRef.current = performance.now() + 25_000;
    setStarted(true);
    setShowLeaderboard(false);
    setShowScoringHelp(false);
    setTimeLeft(25);
  };

  const lockMiss = (playerId: string | null, autocorrected = false, skipped = false) => {
    if (ranked) {
      void sendRanked(skipped ? 'skip' : 'sync');
      return;
    }
    if (!currentPrompt || lockedResult || lockedAtRef.current || pendingRevealRef.current) return;
    const evalRes = evaluateDeepCutAnswer(currentPrompt, playerId, usedIds) as Omit<DeepCutResult, 'prompt'>;
    const entry: DeepCutResult = { prompt: currentPrompt, ...evalRes, autocorrected, ...(skipped ? { reason: 'Skipped this one.', rarityTier: 'SKIPPED' } : {}) };
    setFeedback(null);
    setPendingCorrection(null);
    setQuery('');
    setNameChoices([]);
    inputRef.current?.blur();
    if (skipped) {
      lockedAtRef.current = Date.now();
      setLockedResult(entry);
      setResults((prev) => [...prev, entry]);
      emitShot('skip');
      return;
    }
    const nonce = emitShot(playerId ? 'wrong' : 'timeout', { shooterName: evalRes.player?.name || null });
    setPendingReveal({ nonce, type: 'lock', entry });
  };

  const handleGuessSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (shotInFlight) {
      resolvePendingReveal();
      return;
    }
    submitGuess(query.trim());
  };

  const submitGuess = (raw: string) => {
    if (!playing || !currentPrompt || lockedAtRef.current || rankedBusy || rankedError || pendingRevealRef.current) return;
    if (performance.now() >= deadlineRef.current) {
      lockMiss(null);
      return;
    }
    setNameChoices([]);
    if (!raw) return;
    trackPlay('first_action', 'shotclock');

    const commitResolvedPlayer = (playerId: string, wasAutocorrected: boolean) => {
      if (ranked) {
        void sendRanked('guess', playerId, wasAutocorrected);
        return;
      }

      const evalRes = evaluateDeepCutAnswer(currentPrompt, playerId, usedIds) as Omit<DeepCutResult, 'prompt'>;
      const remainingMs = Math.max(0, deadlineRef.current - performance.now());
      if (evalRes.valid) {
        const entry: DeepCutResult = {
          prompt: currentPrompt,
          ...evalRes,
          autocorrected: wasAutocorrected,
        };
        inputRef.current?.blur();
        setFeedback(null);
        setPendingCorrection(null);
        setQuery('');
        const nonce = emitShot(tierKindForPoints(entry.points), {
          buzzerBeater: remainingMs <= 3000,
          shooterName: entry.player?.name || null,
        });
        setPendingReveal({ nonce, type: 'lock', entry });
        return;
      }

      setPendingCorrection(null);
      setFeedback(null);
      setQuery('');
      inputRef.current?.blur();
      if (triesLeft > 1) {
        const nextTries = triesLeft - 1;
        const nonce = emitShot('wrong', { shooterName: evalRes.player?.name || null });
        setPendingReveal({
          nonce,
          type: 'wrong-try',
          feedbackMsg: `${evalRes.reason} ${nextTries} ${nextTries === 1 ? 'try' : 'tries'} left.`,
          remainingMs,
          playerId,
          nextTries,
          isRanked: false,
        });
      } else {
        setTriesLeft(0);
        lockMiss(playerId, wasAutocorrected);
      }
    };

    // Confirm pending Krillion-style inline autocorrect on second submit
    if (pendingCorrection && raw.toLowerCase() === pendingCorrection.suggestion.toLowerCase()) {
      const confirmed = pendingCorrection;
      setPendingCorrection(null);
      commitResolvedPlayer(confirmed.playerId, true);
      return;
    }

    const resolved = resolveTypedPlayer(raw, [...usedIds, ...triedWrongIds]);

    if (resolved.status === 'not-found') {
      setFeedback(null);
      setPendingCorrection(null);
      triggerInvalidShake();
      return;
    }

    if (resolved.status === 'ambiguous') {
      if (resolved.options?.length) {
        setPendingCorrection(null);
        setNameChoices(resolved.options);
        return;
      }
      setPendingCorrection(null);
      triggerInvalidShake();
      setFeedback({
        tone: 'amber',
        title: '',
        message: `${resolved.count} players share that last name — include a first name.`,
      });
      return;
    }

    if (resolved.status === 'duplicate' && resolved.player) {
      setPendingCorrection(null);
      triggerInvalidShake();
      setFeedback({
        tone: 'amber',
        title: '',
        message: `Already used ${resolved.player.name}.`,
      });
      setQuery('');
      return;
    }

    const player = resolved.player;
    if (!player) return;

    // Krillion-style inline autocorrect: put the corrected name in the text box first and ask user to confirm
    if (resolved.autocorrected && raw.toLowerCase() !== player.name.toLowerCase()) {
      setFeedback(null);
      setQuery(player.name);
      setPendingCorrection({ raw, suggestion: player.name, playerId: player.id });
      inputRef.current?.focus();
      return;
    }

    commitResolvedPlayer(player.id, Boolean(resolved.autocorrected));
  };

  const saveFinishedRun = (entries: DeepCutResult[], rankedRun: boolean) => {
      trackPlay('completed', 'shotclock');
      if (mode === 'daily' && !practiceReplay && !loadRunsMap()[effectiveDateKey]) {
        const finalPoints = entries.reduce((sum, r) => sum + (r.valid ? r.points : 0), 0);
        const finalHits = entries.filter((r) => r.valid).length;
        const finalMult = entries.reduce((acc, r) => (r.valid ? acc * Math.max(1, r.multiplier) : acc), 1);
        const runRecord: SavedDeepCutRun = {
          results: entries,
          totalPoints: finalPoints,
          hits: finalHits,
          totalMultiplier: finalMult,
          completedAt: Date.now(),
          ranked: rankedRun,
        };
        saveCompletedRun(effectiveDateKey, runRecord);
        setSavedRuns((prev) => ({ ...prev, [effectiveDateKey]: runRecord }));
        if (effectiveDateKey === todayKey && rankedRun) {
          const prev = loadStats();
          const updated: SavedDailyDeepCut = {
            dateKey: todayKey,
            lastPlayedDate: todayKey,
            streak: nextDailyStreak(prev.streak, prev.lastPlayedDate, todayKey),
            bestPoints: Math.max(prev.bestPoints || 0, finalPoints),
            todayPoints: finalPoints,
            todayHits: finalHits,
          };
          saveStats(updated);
          setStats(updated);
        }
      }
  };

  const handleNext = () => {
    const nextIdx = roundIdx + 1;
    if (transitionTarget !== null) return;
    if (nextIdx >= 7) {
      if (ranked) {
        void sendRanked('next');
        return;
      }
      lockedAtRef.current = 0;
      setNameChoices([]);
      setLockedResult(null);
      setFeedback(null);
      setPendingCorrection(null);
      setTriedWrongIds([]);
      saveFinishedRun(results, false);
      return;
    }

    // Brief pre-prompt loading transition before starting the next 25s clock
    stopRarityRoll(null);
    setPendingReveal(null);
    setInFlightPlayerName(null);
    setShotEvent(null);
    setTierFlash(null);
    lastTickSecRef.current = null;
    lockedAtRef.current = 0;
    setNameChoices([]);
    setLockedResult(null);
    setFeedback(null);
    setPendingCorrection(null);
    setTriedWrongIds([]);
    setQuery('');
    setTransitionTarget(nextIdx);
    if (transitionTimerRef.current !== null) window.clearTimeout(transitionTimerRef.current);
    transitionTimerRef.current = window.setTimeout(() => {
      transitionTimerRef.current = null;
      if (ranked) {
        void sendRanked('next');
      } else {
        setTransitionTarget(null);
        setRoundIdx(nextIdx);
        startClock();
        setTriesLeft(3);
        window.setTimeout(() => inputRef.current?.focus(), 20);
      }
    }, 680);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (pendingRevealRef.current && e.key === 'Enter') {
        e.preventDefault();
        resolvePendingReveal();
        return;
      }
      if (rollingRef.current && lockedResult && e.key === 'Enter') {
        e.preventDefault();
        stopRarityRoll(lockedResult.points);
        return;
      }
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return;
      if (lockedResult && !isFinished && e.key === 'Enter') {
        if (Date.now() - lockedAtRef.current < 150) return;
        e.preventDefault();
        handleNext();
      } else if (isFinished && mode === 'daily' && (e.key === 'r' || e.key === 'R')) {
        e.preventDefault();
        startRun('daily', { dateKey: effectiveDateKey, forceFresh: true });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const startRun = (nextMode: 'daily' | 'endless', opts?: { dateKey?: string; forceFresh?: boolean; autoStart?: boolean }) => {
    const targetDate = opts?.dateKey || selectedDateKey;
    rankedRequest.current?.abort();
    rankedRequest.current = null;
    if (transitionTimerRef.current !== null) {
      window.clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = null;
    }
    stopRarityRoll(null);
    setTransitionTarget(null);
    setPendingCorrection(null);
    setPendingReveal(null);
    setInFlightPlayerName(null);
    setShotEvent(null);
    setTierFlash(null);
    lastTickSecRef.current = null;
    setRanked(null);
    setRankedBusy(false);
    setRankedError(null);
    if (nextMode === 'daily') {
      setSelectedDateKey(targetDate);
    }
    setMode(nextMode);
    setPracticeReplay(nextMode === 'daily' && Boolean(opts?.forceFresh));
    lockedAtRef.current = 0;
    setNameChoices([]);
    setRunSeed(Math.floor(Math.random() * 1e9));
    setLockedResult(null);
    setFeedback(null);
    setTriedWrongIds([]);
    setTriesLeft(3);
    setQuery('');
    setTimeLeft(25);
    setCopied(false);
    setCopiedChallenge(false);
    if (nextMode === 'daily' && !opts?.forceFresh) {
      const saved = loadRunsMap()[targetDate];
      if (saved?.results?.length === 7) {
        setStarted(false);
        setResults(saved.results);
        setRoundIdx(6);
        return;
      }
    }
    setRoundIdx(0);
    setResults([]);
    if (opts?.autoStart) {
      deadlineRef.current = performance.now() + 25_000;
      setStarted(true);
      setShowLeaderboard(false);
      setShowScoringHelp(false);
      window.setTimeout(() => inputRef.current?.focus(), 30);
    } else {
      setStarted(false);
    }
  };

  const buildCurrentChallengeUrl = () => {
    const sq = results
      .map((r) => {
        if (!r.valid) return '🟥';
        if (r.points >= 90) return '🟪';
        if (r.points >= 70) return '🟩';
        if (r.points >= 40) return '🟦';
        return '🟨';
      })
      .join('');
    const myName = (() => {
      try {
        return local.getItem('cc_name') || 'Hooper';
      } catch {
        return 'Hooper';
      }
    })();
    const payload: DeepCutChallenge = {
      n: myName.trim().slice(0, 20) || 'Hooper',
      d: effectiveDateKey,
      pts: totalPoints,
      hits,
      mult: Math.max(1, Math.round(totalMultiplier)),
      sq,
    };
    return buildChallengeUrl('/shotclock', payload);
  };

  const copyShare = async () => {
    const text = buildDeepCutShareText({
      mode,
      challengeNum,
      results,
      totalPoints,
      totalMultiplier,
      challengeUrl: mode === 'daily' && !practiceReplay ? buildCurrentChallengeUrl() : new URL('/shotclock?mode=endless', location.origin).href,
    });
    if (!await copyText(text)) return;
    trackPlay('share', 'shotclock');
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const copyChallengeLink = async () => {
    if (!await copyText(buildCurrentChallengeUrl())) return;
    setCopiedChallenge(true);
    setTimeout(() => setCopiedChallenge(false), 2000);
  };

  const myLeaderboardSubmission = useMemo(() => {
    if (!isFinished || !canRank || (!savedRuns[effectiveDateKey]?.ranked && ranked?.status !== 'complete')) return null;
    return {
      score: totalPoints,
      tiebreaker: Math.round(totalMultiplier),
      meta: {
        hits,
      },
    };
  }, [isFinished, canRank, savedRuns, effectiveDateKey, ranked?.status, totalPoints, totalMultiplier, hits]);

  const toneClass = (tone: string) => {
    if (tone === 'violet') return 'border-[#7C3AED]/40 bg-[#EDE9FE] text-[#5B21B6]';
    if (tone === 'emerald') return 'border-[#141413] bg-[#16A34A] text-white';
    if (tone === 'sky') return 'border-[#141413] bg-[#141413] text-[#F7F6F2]';
    if (tone === 'amber') return 'border-[#141413] bg-[#FEF3C7] text-[#141413]';
    return 'border-[#141413] bg-[#FEE2E2] text-[#B91C1C]';
  };

  return (
    <main className="min-h-[calc(100vh-56px)] px-3 pb-16 pt-3 sm:pt-6">
      <div className="mx-auto max-w-3xl space-y-4">
        <header className={playing ? 'shotclock-running-heading' : 'solo-ledger-heading'}>
          <div>
            <p className="ledger-eyebrow">{mode === 'endless' ? 'Endless practice' : practiceReplay || effectiveDateKey !== todayKey ? `Archive practice · #${challengeNum}` : `Daily · #${challengeNum}`}</p>
            <h1 className="font-display font-bold">Shotclock <span className="eb-h1-sub">Daily NBA Trivia</span></h1>
            {!playing && daysBetween(stats.lastPlayedDate, todayKey) <= 1 && stats.streak > 0 && <p className="text-sm">{stats.streak}-day streak</p>}
          </div>
          {!playing && (
            <div className="solo-ledger-tools">
              <button type="button" className="ledger-link" onClick={() => startRun('daily', { dateKey: todayKey })}>Today</button>
              <button type="button" className="ledger-link" onClick={() => startRun('endless', { autoStart: true })}>Free Play</button>
              {onHostLiveDuel && <button type="button" className="ledger-link" onClick={onHostLiveDuel}>Duel</button>}
            </div>
          )}
        </header>
        {effectiveDateKey !== todayKey && mode === 'daily' && !playing && (
          <button type="button" className="ledger-link" onClick={() => startRun('daily', { dateKey: todayKey })}>
            Open today’s puzzle
          </button>
        )}
        {!started && !isFinished && (
          <section className="shotclock-start">
            <h2 className="font-display text-4xl font-bold">Seven prompts. Seven names.</h2>
            <p>You have 25 seconds and three tries per prompt. Less familiar answers earn more points. Type from memory.</p>
            <p className="shotclock-example">For “Played for Dallas,” Dirk Nowitzki counts. So does Jason Terry.</p>
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" className="ledger-button ledger-primary" disabled={rankedBusy}
                onClick={() => canRank ? void sendRanked('start') : startClock()}>{rankedBusy ? 'Connecting…' : 'Start Shotclock'}</button>
              <button type="button" className="ledger-button" disabled={rankedBusy}
                onClick={() => startRun('endless', { autoStart: true })}>Free Play</button>
              {mode === 'daily' && <button type="button" className="ledger-link ml-1" onClick={() => setShowLeaderboard(value => !value)}>Standings</button>}
            </div>
          </section>
        )}
        {rankedError && (
          <div role="status" className="rounded-lg border border-[#272C3A] bg-[#161922] px-4 py-3 text-sm">
            <p>{rankedError}</p>
            {ranked?.status !== 'expired' && started && effectiveDateKey === todayKey && (
              <button type="button" className="ledger-link mr-4 min-h-11" onClick={() => void sendRanked('sync')}>Reconnect</button>
            )}
            <button type="button" className="ledger-link min-h-11" onClick={() => startRun('endless', { autoStart: true })}>
              Free Play
            </button>
          </div>
        )}
        {/* Friend Challenge Banner */}
        {challenge && !started && !isFinished && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#D6D3CB] bg-[#FFEDD5] px-4 py-2.5 text-xs font-medium text-[#9A3412]">
            <div className="flex items-center gap-2">
              <Swords className="h-4 w-4 shrink-0 text-[#D9480F]" />
              <span>
                Challenge from <strong className="text-[#141413]">{challenge.n}</strong>: beat{' '}
                <strong className="font-mono-num">{challenge.pts} pts</strong> ({challenge.hits}/7 correct)
              </span>
            </div>
            <span className="font-mono-num text-[#9A3412]">You: {totalPoints} pts</span>
          </div>
        )}

        {/* Header Leaderboard Peek */}
        {showLeaderboard && mode === 'daily' && !isFinished && (
          <DailyLeaderboardPanel
            mode="deep-cut"
            dateKey={effectiveDateKey}
            compact
          />
        )}

        {/* 7-Round Progress Strip */}
        <div className={playing || !started && !isFinished ? 'hidden' : 'grid grid-cols-7 gap-1.5'}>
          {prompts.map((pr, idx) => {
            const res = results[idx];
            const isCurrent = idx === roundIdx && !isFinished && !lockedResult;
            return (
              <div
                key={pr.id}
                className={`rounded-md border py-2 text-center font-mono-num text-[11px] font-bold transition ${
                  res
                    ? res.valid
                      ? toneClass(res.rarityTone)
                      : 'border-[#141413] bg-[#FEE2E2] text-[#B91C1C]'
                    : isCurrent
                    ? 'border-[#141413] bg-[#FFEDD5] text-[#D9480F]'
                    : 'border-[#D6D3CB] bg-[#F4F3EE] text-[#52525B]'
                }`}
              >
                {res ? (res.valid ? `+${res.points}` : '✕') : `${idx + 1}`}
              </div>
            );
          })}
        </div>

        {/* Active Round Card */}
        {started && !isFinished && transitionTarget !== null && (
          <div className="shotclock-round eb-shotclock-transition" role="status" aria-live="polite">
            <div className="eb-trans-dots" aria-hidden="true">
              {Array.from({ length: 7 }).map((_, idx) => (
                <span
                  key={idx}
                  className={
                    idx < transitionTarget
                      ? results[idx]?.valid
                        ? 'is-hit'
                        : 'is-miss'
                      : idx === transitionTarget
                      ? 'is-next'
                      : ''
                  }
                />
              ))}
            </div>
            <p className="eb-trans-eyebrow font-mono-num">Next prompt</p>
            <h2 className="eb-display eb-trans-title">Prompt {transitionTarget + 1} of 7</h2>
            <div className="eb-trans-track" aria-hidden="true">
              <div className="eb-trans-bar" />
            </div>
            <p className="eb-trans-sub font-mono-num">25s · Type from memory</p>
          </div>
        )}

        {started && !isFinished && currentPrompt && transitionTarget === null && (
          <div
            ref={roundCardRef}
            className={`shotclock-round${!lockedResult && !shotInFlight && timeLeft > 0 && timeLeft <= 5 ? ' is-urgent-card' : ''}`}
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#52525B]">
                <span>
                  {roundIdx + 1} / 7 • {currentPrompt.badge}
                </span>
                {!lockedResult && (
                  <span className="rounded-md bg-[#E8E6DF] px-2 py-0.5 text-[11px] text-[#27272A]">
                    {triesLeft} {triesLeft === 1 ? 'try' : 'tries'} left
                  </span>
                )}
              </div>
            </div>

            <ShotclockBackboard
              secondsLeft={timeLeft}
              maxSeconds={25}
              deadlineMs={playing && !shotInFlight ? deadlineRef.current : null}
              paused={shotInFlight}
              phase={lockedResult ? 'review' : 'live'}
              shotEvent={shotEvent}
              shooterName={inFlightPlayerName}
              tierFlash={tierFlash}
              onRimImpact={triggerCardThud}
              onShotResolve={resolvePendingReveal}
              onSkipFlight={shotInFlight ? () => resolvePendingReveal() : undefined}
            />

            <div className={`text-center${shotInFlight ? ' eb-prompt-dim' : ''}`}>
              <h2 className="font-display text-3xl font-bold leading-[1.08] text-[#141413] sm:text-5xl">
                {currentPrompt.title}
              </h2>
              <p className="mt-1.5 text-sm text-[#52525B]">{currentPrompt.subtitle}</p>
            </div>

            {!lockedResult ? (
              <form onSubmit={handleGuessSubmit} className="mt-3 space-y-2.5">
                {pendingCorrection && (
                  <div className="eb-autocorrect-pill" role="status" aria-live="polite">
                    <div className="eb-autocorrect-main">
                      <span className="eb-autocorrect-raw">“{pendingCorrection.raw}”</span>
                      <span className="eb-autocorrect-arrow" aria-hidden="true">→</span>
                      <strong className="eb-autocorrect-sug">“{pendingCorrection.suggestion}”</strong>
                    </div>
                    <div className="eb-autocorrect-sub font-mono-num">submit again to confirm · or edit</div>
                  </div>
                )}
                <div
                  key={`${shakeNonce}-${invalidShakeNonce}`}
                  className={`flex gap-2 ${invalidShakeNonce > 0 || shakeNonce > 0 ? 'eb-input-invalid' : ''}`}
                >
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-[#788292]" />
                    <input
                      ref={inputRef}
                      type="text"
                      autoComplete="off"
                      autoCorrect="off"
                      spellCheck={false}
                      value={query}
                      onChange={(e) => {
                        setQuery(e.target.value);
                        if (pendingCorrection) setPendingCorrection(null);
                      }}
                      aria-label="Player name"
                      enterKeyHint="send"
                      placeholder={shotInFlight ? 'Ball in the air…' : 'Player name'}
                      disabled={shotInFlight}
                      style={{ paddingLeft: '2.5rem' }}
                      className="eb-sc-input w-full rounded-md border py-3 pr-3 text-base font-medium focus:outline-none disabled:opacity-60"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={shotInFlight || !query.trim() || rankedBusy || Boolean(rankedError)}
                    className="ledger-button ledger-primary shrink-0"
                  >
                    {shotInFlight ? '…' : 'Submit'}
                  </button>
                </div>

                {feedback && (
                  <div
                    role="status"
                    className={`flex items-start gap-2 rounded-md border px-3.5 py-2.5 text-xs font-medium animate-slide-up ${
                      feedback.tone === 'red'
                        ? 'border-[#B91C1C]/40 bg-[#FEE2E2] text-[#B91C1C]'
                        : 'border-[#D97706]/40 bg-[#FEF3C7] text-[#141413]'
                    }`}
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      {feedback.title ? <><span className="font-semibold">{feedback.title}:</span> </> : null}
                      {feedback.message}
                    </div>
                  </div>
                )}

                {nameChoices.length > 0 && (
                  <fieldset>
                    <legend>Which player?</legend>
                    <div className="flex flex-wrap gap-2">
                      {nameChoices.map(player => (
                        <button key={player.id} type="button" className="ledger-button"
                          onClick={() => submitGuess(`${player.name} (${player.fromYear}-${player.toYear})`)}>
                          {player.team} · {player.fromYear}–{player.toYear}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                )}
                <button type="button" className="ledger-link min-h-11" disabled={shotInFlight || rankedBusy || Boolean(rankedError)}
                  onClick={() => lockMiss(null, false, performance.now() < deadlineRef.current)}>
                  {shotInFlight ? 'Click board or press Enter to reveal' : 'Skip prompt'}
                </button>
              </form>
            ) : (() => {
              const shownPts = lockedResult.valid ? (rollPoints ?? lockedResult.points) : 0;
              const shownTier = lockedResult.valid
                ? shownPts >= 90 ? 'MYTHIC' : shownPts >= 70 ? 'DEEP CUT' : shownPts >= 40 ? 'SOLID' : 'COMMON'
                : lockedResult.rarityTier;
              const shownTone = lockedResult.valid
                ? shownPts >= 90 ? 'violet' : shownPts >= 70 ? 'emerald' : shownPts >= 40 ? 'sky' : 'amber'
                : lockedResult.rarityTone;
              return (
              <div className="animate-card-reveal mt-6 space-y-3">
                <div
                  onClick={() => {
                    if (rolling && lockedResult.valid) stopRarityRoll(lockedResult.points);
                  }}
                  className={`rounded-md border p-4 transition-colors duration-150 ${toneClass(shownTone)} ${
                    lockedResult.valid && !rolling && lockedResult.points >= 90 ? 'animate-shimmer-mythic' : ''
                  }${rolling ? ' cursor-pointer' : ''}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      {lockedResult.player && <PlayerAvatar player={lockedResult.player} size="md" />}
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider opacity-85">
                          <span>{shownTier}</span>
                        </div>
                        <div className="font-display text-2xl font-bold uppercase text-[#141413]">
                          {lockedResult.player ? lockedResult.player.name : 'No answer'}
                        </div>
                        <div className="text-xs opacity-85">
                          {lockedResult.valid
                            ? `${lockedResult.matchCount} eligible players`
                            : lockedResult.reason}
                        </div>
                      </div>
                    </div>
                    <div className="shrink-0 pr-1 text-right">
                      <div className="font-mono-num text-3xl font-bold text-[#141413]">
                        {lockedResult.valid ? `+${shownPts}` : '0'}
                      </div>
                      <div className="text-[10px] font-medium uppercase opacity-75">pts</div>
                    </div>
                  </div>

                  {/* Visual Rarity Meter — only shown for valid hits */}
                  {lockedResult.valid && (
                    <div className="mt-3 border-t border-[#E6E4DC]/80 pt-2.5">
                      <div className="mb-1 flex items-center justify-between font-mono-num text-[10px] font-medium opacity-80">
                        <span>Common</span>
                        <span>{shownPts}/100 rarity</span>
                        <span>Mythic</span>
                      </div>
                      <div className="eb-rarity-track h-2 w-full overflow-hidden rounded-full">
                        <div
                          className={`h-full rounded-full ${rolling ? '' : 'transition-all duration-300'} ${
                            shownPts >= 90
                              ? 'bg-[#8B5CF6]'
                              : shownPts >= 70
                              ? 'bg-[#34D399]'
                              : shownPts >= 40
                              ? 'bg-[#E85D22]'
                              : 'bg-[#E5A93C]'
                          }`}
                          style={{ width: `${Math.min(100, Math.max(6, shownPts))}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {!lockedResult.valid && lockedResult.familiarAnswer && (
                  <p className="text-sm">One answer that fits: <strong>{lockedResult.familiarAnswer.name}</strong> (+{lockedResult.familiarAnswer.points}).</p>
                )}
                {lockedResult.bestDeepCut && !rolling && (
                  <div className="rounded-md border border-[#D97706]/50 bg-[#FEF3C7] px-3.5 py-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-mono-num text-[10px] font-bold uppercase tracking-wider text-[#141413]">
                          Rarest Possible Answer
                        </div>
                        <div className="font-display text-base uppercase text-[#141413]">
                          {lockedResult.bestDeepCut.name}{' '}
                          <span className="font-sans text-[11px] font-semibold normal-case text-[#27272A]">
                            ({lockedResult.bestDeepCut.team}, {lockedResult.bestDeepCut.pos}
                            {lockedResult.bestDeepCut.years ? `, ${lockedResult.bestDeepCut.years}` : ''})
                          </span>
                        </div>
                        {lockedResult.bestDeepCut.statSummary && (
                          <div className="font-mono-num text-[10px] text-[#27272A]">
                            {lockedResult.bestDeepCut.statSummary}
                          </div>
                        )}
                      </div>
                      <div className="border border-[#141413] bg-[#141413] px-2.5 py-1 text-right font-mono-num text-[#FDE68A]">
                        <div className="text-[9px] text-[#F7F6F2]">
                          {lockedResult.bestDeepCut.points} pts
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    if (rolling && lockedResult.valid) {
                      stopRarityRoll(lockedResult.points);
                      return;
                    }
                    handleNext();
                  }}
                  disabled={rankedBusy || Boolean(rankedError)}
                  className="flex w-full items-center justify-center gap-2 rounded-md bg-[#D9480F] py-3 font-display text-lg font-bold uppercase tracking-wide text-white transition hover:bg-[#B83B0B]"
                >
                  {rolling ? 'Skip roll' : roundIdx >= 6 ? 'See scorecard' : `Next (${roundIdx + 2}/7)`}
                  <ArrowRight className="h-4 w-4" />
                  <span className="hidden font-mono-num text-[11px] font-normal opacity-80 sm:inline">
                    (Enter)
                  </span>
                </button>
              </div>
              );
            })()}
          </div>
        )}

        {/* Final Scorecard */}
        {isFinished && (
          <div className="space-y-4 rounded-md border border-[#D6D3CB] bg-[#FFFFFF] p-5 sm:p-6 animate-slide-up shadow-xs">
            <div className="text-center">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#52525B]">
                {mode === 'endless' || practiceReplay ? 'Practice complete' : 'Final score'}
              </div>
              <div className="font-display text-5xl font-bold uppercase text-[#141413] sm:text-6xl">
                {totalPoints} <span className="text-2xl text-[#52525B]">pts</span>
              </div>
              <p className="mt-1 font-mono-num text-xs text-[#52525B]">
                {hits}/7 correct{stats.bestPoints > 0 && mode === 'daily' && !practiceReplay ? ` · Daily best ${stats.bestPoints}` : ''}
                {bestAnswer ? ` · Best answer: ${bestAnswer.player?.name} (+${bestAnswer.points})` : ' · See the answers below'}
              </p>
            </div>

            {challenge && (
              <div
                className={`rounded-md border p-4 text-center ${
                  totalPoints > challenge.pts
                    ? 'border-[#141413] bg-[#DCFCE7]'
                    : totalPoints < challenge.pts
                    ? 'border-[#141413] bg-[#FEE2E2]'
                    : 'border-[#D6D3CB] bg-[#F4F3EE]'
                }`}
              >
                <div className="text-xs font-semibold uppercase tracking-wider text-[#52525B]">
                  Head-to-Head
                </div>
                <div className="font-display text-2xl font-bold uppercase text-[#141413]">
                  {totalPoints > challenge.pts
                    ? `You beat ${challenge.n}`
                    : totalPoints < challenge.pts
                    ? `${challenge.n} won`
                    : `Tie with ${challenge.n}`}
                </div>
                <div className="mt-1 flex items-center justify-center gap-5 font-mono-num text-xs font-semibold text-[#27272A]">
                  <span>You: {totalPoints} ({hits}/7)</span>
                  <span className="text-[#52525B]">vs</span>
                  <span>{challenge.n}: {challenge.pts} ({challenge.hits}/7)</span>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              {results.map((r, i) => (
                <div
                  key={r.prompt.id}
                  className="flex items-center justify-between gap-2 rounded-md border border-[#D6D3CB] bg-[#F4F3EE] px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="text-[#52525B]">
                      {i + 1}. {r.prompt.title}
                    </div>
                    <div className="truncate font-medium text-[#141413]">
                      {r.valid
                        ? r.player.name
                        : r.reason || 'Missed'}
                    </div>
                    {r.bestDeepCut && (
                      <div className="truncate font-mono-num text-[10px] text-[#52525B]">
                        Rarest possible: {r.bestDeepCut.name} (+{r.bestDeepCut.points})
                      </div>
                    )}
                  </div>
                  <span className={`shrink-0 rounded-md border px-2 py-0.5 font-mono-num font-bold ${toneClass(r.rarityTone)}`}>
                    {r.valid ? `+${r.points}` : '0'}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-start gap-3">
              <button type="button" className="ledger-button ledger-primary" onClick={() => startRun('endless')}>Play again</button>
              <details>
                <summary className="ledger-link cursor-pointer">Share</summary>
                <div className="flex flex-wrap gap-3">
                  {mode === 'daily' && !practiceReplay && <button type="button" className="ledger-link" onClick={copyChallengeLink}>{copiedChallenge ? 'Link copied' : 'Copy challenge link'}</button>}
                  <button type="button" className="ledger-link" onClick={copyShare}>{copied ? 'Copied' : 'Copy score'}</button>
                  <button type="button" className="ledger-link" onClick={() => downloadDeepCutCard({
                    mode: practiceReplay ? 'endless' : mode, challengeNum, totalPoints, hits, totalRounds: 7, results,
                  })}>Download image</button>
                </div>
              </details>
              {mode === 'daily' && !practiceReplay && <button type="button" className="ledger-link" onClick={() => startRun('daily', { dateKey: effectiveDateKey, forceFresh: true })}>Practise this puzzle</button>}
            </div>
            {mode === 'daily' && !practiceReplay && <DailyLeaderboardPanel
              mode="deep-cut" dateKey={effectiveDateKey} mySubmission={myLeaderboardSubmission}
            />}

            <AdSlot slotKey="deepCutSummary" />
          </div>
        )}

        {/* Daily Archive Section (bottom) */}
        {!playing && !lockedResult && archiveDates.length > 1 && (
          <section className="eb-archive-section" aria-label="Daily archive">
            <div className="eb-archive-head">
              <h3>Daily Archive</h3>
              <select
                aria-label="Daily puzzle archive"
                value={mode === 'daily' ? selectedDateKey : ''}
                className="ledger-input"
                onChange={event => {
                  const dk = event.target.value;
                  if (dk) startRun('daily', { dateKey: dk, autoStart: dk !== todayKey && !savedRuns[dk] });
                }}
              >
                <option value="" disabled>Pick a date…</option>
                {archiveDates.map(date => (
                  <option key={date.dateKey} value={date.dateKey}>{date.label}</option>
                ))}
              </select>
            </div>
            <div className="eb-archive-chips">
              {archiveDates
                .filter(d => d.dateKey !== todayKey)
                .slice(0, 7)
                .map(d => {
                  const saved = savedRuns[d.dateKey];
                  const active = mode === 'daily' && selectedDateKey === d.dateKey;
                  return (
                    <button
                      key={d.dateKey}
                      type="button"
                      className={`eb-archive-chip${active ? ' is-active' : ''}`}
                      onClick={() => startRun('daily', { dateKey: d.dateKey, autoStart: !saved })}
                    >
                      <span>{d.label}</span>
                      {saved && <small>{saved.totalPoints}</small>}
                    </button>
                  );
                })}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
