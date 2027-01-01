import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeftRight, Check, Copy, Download, Lock, RotateCcw, Search, Shield, X } from 'lucide-react';
import {
  buildFinal24ShareText,
  evaluateFinal24,
  getFinal24DailyPuzzle,
  getFinal24PracticePuzzle,
  getLineupSlotLayout,
  normalizeFinal24SearchText,
  playerFitsSlot,
  resolveFinal24Player,
  sanitizeFinal24PuzzleForClient,
  searchFinal24Players,
  validateFinal24PartialPick,
  validateFinal24Submission,
  getFinal24ParNote,
  getFinal24ResultLabel,
  type Final24EvalResult,
  type Final24PlayId,
  type Final24Puzzle,
} from '../../shared/final24Engine.js';
import { nextDailyStreak } from '../../shared/dailyCalendar.js';
import { local, session } from '../utils/browserStorage';
import { useAuth } from '../utils/authContext';
import { copyText } from '../utils/copyText';
import { getOrCreateClientId } from '../utils/challengeLink';
import { downloadFinal24Card } from '../utils/final24Card';
import { useEasternDate } from '../utils/useEasternDate';
import { AccountSoftPrompt } from './AccountSoftPrompt';
import { COMPARE_RETURN_KEY } from './ComparePage';
import { PlayerAvatar } from './PlayerCard';
import { Final24CourtSim } from './Final24CourtSim';
import { DailyLeaderboardPanel } from './DailyLeaderboardPanel';
import { SegmentedToggle } from './SegmentedToggle';

const shotTone = (r: { made: boolean; outcome?: string }) =>
  r.outcome === 'overtime' ? 'is-overtime' : r.made ? 'is-made' : 'is-miss';

const STATS_KEY = 'hd_final24_v1';
const RUNS_KEY = 'hd_final24_runs_v1';

interface AttemptEntry {
  tryNumber: number;
  recalledIds: string[];
  playId: Final24PlayId;
  playName: string;
  playSubtitle?: string;
  winProb: number;
  avgUnderdog: number;
  multiplier: number;
  multiplierDisplay: string;
  formulaText: string;
  score: number;
  status: 'CLEARED' | 'SHORT';
  targetWinProb: number;
  takeaway: string;
  roleList: { role: string; id: string; name: string }[];
  recalledBreakdown: {
    id: string;
    name: string;
    underdogTier: number;
    primaryStrength: string;
    primaryFlaw: string | null;
    role: string;
  }[];
  made: boolean;
  clockLeft: number;
  replay: Final24EvalResult['replay'];
}

interface ServerAttempt {
  dateKey: string;
  status: 'active' | 'pending_decision' | 'complete';
  triesUsed: number;
  tries: AttemptEntry[];
  pendingTry: AttemptEntry | null;
  blockedPlayerIds: string[];
  forfeitedScores: number[];
  lastTry?: AttemptEntry | null;
  officialResult: {
    status: 'CLEARED' | 'SHORT';
    cleared: boolean;
    score: number;
    winProb: number;
    avgUnderdog: number;
    multiplier: number;
    multiplierDisplay: string;
    formulaText: string;
    playId: Final24PlayId;
    playName: string;
    triesUsed: number;
    bestTryNumber?: number;
    forfeitedScore: number | null;
    made: boolean;
    outcome?: Final24EvalResult['replay']['outcome'];
    clockLeft: number;
    takeaway: string;
    targetWinProb: number;
    lastTry?: {
      tryNumber: number;
      playId: Final24PlayId;
      playName: string;
      winProb: number;
      score: number;
      takeaway: string;
      replay: Final24EvalResult['replay'];
    };
  } | null;
}

interface Final24GameProps {
  initialPractice?: boolean;
  onSyncSearch?: (search: string) => void;
  onBackHome?: () => void;
  onOpenDynasty?: () => void;
  onNavigatePath?: (path: string) => void;
}

function makePracticeSeed() {
  return `p-${Math.random().toString(36).slice(2, 9)}`;
}

function getNumberedSlotLabels(slots: string[]): string[] {
  const counts: Record<string, number> = {};
  for (const s of slots) counts[s] = (counts[s] || 0) + 1;
  const seen: Record<string, number> = {};
  return slots.map((s) => {
    const base = s === 'G' ? 'Guard' : s === 'F' ? 'Forward' : 'Flex';
    if (counts[s] > 1) {
      seen[s] = (seen[s] || 0) + 1;
      return `${base} ${seen[s]}`;
    }
    return base;
  });
}

async function parseJsonSafe(res: Response): Promise<any | null> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

function writeLocalRunCache(dateKey: string, attempt: ServerAttempt) {
  try {
    const rawRuns = JSON.parse(local.getItem(RUNS_KEY) || '{}') || {};
    if (attempt.officialResult) {
      rawRuns[dateKey] = {
        dateKey,
        score: attempt.officialResult.score,
        status: attempt.officialResult.status,
        winProb: attempt.officialResult.winProb,
        multiplierDisplay: attempt.officialResult.multiplierDisplay,
        triesUsed: attempt.officialResult.triesUsed,
        forfeitedScore: attempt.officialResult.forfeitedScore,
        playName: attempt.officialResult.playName,
      };
      local.setItem(RUNS_KEY, JSON.stringify(rawRuns));
    }
    if (attempt.status === 'complete' && attempt.officialResult) {
      const prev = JSON.parse(local.getItem(STATS_KEY) || '{}') || {};
      const lastDate = typeof prev.lastPlayedDate === 'string' ? prev.lastPlayedDate : '';
      const streak = lastDate ? nextDailyStreak(Number(prev.streak) || 0, lastDate, dateKey) : 1;
      local.setItem(
        STATS_KEY,
        JSON.stringify({
          streak,
          lastPlayedDate: dateKey,
          todayScore: attempt.officialResult.score,
          todayStatus: attempt.officialResult.status,
        })
      );
    }
  } catch {}
}

export function Final24Game({ initialPractice = false, onSyncSearch, onOpenDynasty, onNavigatePath }: Final24GameProps) {
  const dateKey = useEasternDate();
  const { user, streak: unifiedStreak, updateStreak } = useAuth();
  const clientId = useMemo(() => getOrCreateClientId(), []);
  const [dynastyTeaser, setDynastyTeaser] = useState<{ rule: string; board: string; budget: number } | null>(null);
  const [showComparePrompt, setShowComparePrompt] = useState(false);
  const [compareBusy, setCompareBusy] = useState(false);
  const [compareStatus, setCompareStatus] = useState<string | null>(null);
  const [compareReturnToken] = useState<string | null>(() => {
    try {
      const raw = session.getItem(COMPARE_RETURN_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed?.mode === 'final24' && parsed?.token ? String(parsed.token) : null;
    } catch {
      return null;
    }
  });

  const [tab, setTab] = useState<'daily' | 'practice'>(initialPractice ? 'practice' : 'daily');
  const [practiceSeed, setPracticeSeed] = useState(() => makePracticeSeed());
  const [practiceCapEnabled, setPracticeCapEnabled] = useState(false);
  const [puzzle, setPuzzle] = useState<Final24Puzzle>(() =>
    initialPractice
      ? sanitizeFinal24PuzzleForClient(getFinal24PracticePuzzle(makePracticeSeed(), { starCapEnabled: false }))
      : sanitizeFinal24PuzzleForClient(getFinal24DailyPuzzle(dateKey))
  );
  const [attempt, setAttempt] = useState<ServerAttempt | null>(null);
  const [dailySyncing, setDailySyncing] = useState(!initialPractice);
  const [dailyReady, setDailyReady] = useState(initialPractice);
  const [submitting, setSubmitting] = useState(false);

  const [recalledIds, setRecalledIds] = useState<(string | null)[]>([null, null, null]);
  const [focusedOpenIdx, setFocusedOpenIdx] = useState(0);
  const [explicitSlotTarget, setExplicitSlotTarget] = useState<number | null>(null);
  const [swapSourceIdx, setSwapSourceIdx] = useState<number | null>(null);
  const [clipSnapNonce, setClipSnapNonce] = useState(0);
  const [query, setQuery] = useState('');
  const [acOpen, setAcOpen] = useState(false);
  const [activeAcIdx, setActiveAcIdx] = useState(-1);
  const [hoveredAcIdx, setHoveredAcIdx] = useState(-1);
  const [playId, setPlayId] = useState<Final24PlayId>('flare');
  const [playDrawNonce, setPlayDrawNonce] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [simResult, setSimResult] = useState<Final24EvalResult | null>(null);
  const [simPlaying, setSimPlaying] = useState(false);
  const [replayNonce, setReplayNonce] = useState(1);
  const [forfeitConfirm, setForfeitConfirm] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isShaking, setIsShaking] = useState(false);
  const [acFlipUp, setAcFlipUp] = useState(false);
  const [acMaxHeight, setAcMaxHeight] = useState<number>(280);

  const requestGenRef = useRef(0);
  const dailyAbortRef = useRef<AbortController | null>(null);
  const submittingRef = useRef(false);
  const shakeTimerRef = useRef<number | null>(null);
  const copiedTimerRef = useRef<number | null>(null);
  const isComposingRef = useRef(false);
  const prevInitialPracticeRef = useRef(initialPractice);
  const hasCompletedInitialSyncRef = useRef(initialPractice);
  const prevPhaseRef = useRef<string | null>(null);
  const contentAnchorRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const slotTriggerRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const clearTimersAndRequests = useCallback(() => {
    if (dailyAbortRef.current) {
      dailyAbortRef.current.abort();
      dailyAbortRef.current = null;
    }
    if (shakeTimerRef.current) {
      window.clearTimeout(shakeTimerRef.current);
      shakeTimerRef.current = null;
    }
    if (copiedTimerRef.current) {
      window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = null;
    }
  }, []);

  const resetTransientState = useCallback(() => {
    clearTimersAndRequests();
    setRecalledIds([null, null, null]);
    setFocusedOpenIdx(0);
    setExplicitSlotTarget(null);
    setSwapSourceIdx(null);
    setQuery('');
    setAcOpen(false);
    setActiveAcIdx(-1);
    setHoveredAcIdx(-1);
    setSimResult(null);
    setSimPlaying(false);
    setForfeitConfirm(false);
    setErrorMsg(null);
    setIsShaking(false);
    setCopied(false);
  }, [clearTimersAndRequests]);

  const triggerInputShake = useCallback((msg: string) => {
    setErrorMsg(msg);
    setIsShaking(false);
    if (shakeTimerRef.current) window.clearTimeout(shakeTimerRef.current);
    window.requestAnimationFrame(() => {
      setIsShaking(true);
      shakeTimerRef.current = window.setTimeout(() => setIsShaking(false), 480);
    });
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try { navigator.vibrate(35); } catch {}
    }
  }, []);

  useEffect(() => () => {
    requestGenRef.current += 1;
    clearTimersAndRequests();
  }, [clearTimersAndRequests]);

  const reconcileDailyAttempt = useCallback(async (gen: number, opts?: { showSyncing?: boolean; clearError?: boolean }) => {
    if (dailyAbortRef.current) dailyAbortRef.current.abort();
    const controller = new AbortController();
    dailyAbortRef.current = controller;

    if (opts?.showSyncing) setDailySyncing(true);
    if (opts?.clearError) setErrorMsg(null);

    try {
      const res = await fetch(`/api/final24/daily?clientId=${encodeURIComponent(clientId)}`, {
        credentials: 'same-origin',
        signal: controller.signal,
      });
      const json = await parseJsonSafe(res);
      if (controller.signal.aborted || gen !== requestGenRef.current) return false;
      if (res.ok && json?.ok && json.puzzle) {
        setPuzzle(json.puzzle);
        setAttempt(json.attempt || null);
        if (json.streak) updateStreak(json.streak);
        if (json.attempt) {
          writeLocalRunCache(dateKey, json.attempt);
        }
        setDailyReady(true);
        return true;
      }
      setDailyReady(false);
      setErrorMsg(json?.error || 'Could not sync today’s Final 24 attempt. Retry before submitting.');
      return false;
    } catch {
      if (controller.signal.aborted || gen !== requestGenRef.current) return false;
      setDailyReady(false);
      setPuzzle(sanitizeFinal24PuzzleForClient(getFinal24DailyPuzzle(dateKey)));
      setErrorMsg('Connection lost while syncing today’s Daily run. Retry to continue.');
      return false;
    } finally {
      if (dailyAbortRef.current === controller) dailyAbortRef.current = null;
      if (gen === requestGenRef.current && opts?.showSyncing) {
        setDailySyncing(false);
      }
    }
  }, [clientId, dateKey]);

  const switchMode = useCallback((nextTab: 'daily' | 'practice', opts?: { pushHistory?: boolean; newSeed?: boolean }) => {
    if (submittingRef.current) return;
    requestGenRef.current += 1;
    resetTransientState();
    setAttempt(null);

    if (opts?.pushHistory && typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (nextTab === 'practice') url.searchParams.set('mode', 'practice');
      else url.searchParams.delete('mode');
      const nextHref = `${url.pathname}${url.search}`;
      const curHref = `${window.location.pathname}${window.location.search}`;
      prevInitialPracticeRef.current = nextTab === 'practice';
      if (nextHref !== curHref) {
        window.history.pushState({}, '', nextHref);
      }
      onSyncSearch?.(url.search);
    }

    if (nextTab === 'daily') {
      setDailyReady(false);
      setDailySyncing(true);
      setPuzzle(sanitizeFinal24PuzzleForClient(getFinal24DailyPuzzle(dateKey)));
    } else {
      const nextSeed = opts?.newSeed ? makePracticeSeed() : practiceSeed;
      if (opts?.newSeed) setPracticeSeed(nextSeed);
      setPuzzle(sanitizeFinal24PuzzleForClient(getFinal24PracticePuzzle(nextSeed, { starCapEnabled: practiceCapEnabled })));
      setDailyReady(true);
      setDailySyncing(false);
    }

    setClipSnapNonce((n) => n + 1);
    setTab(nextTab);
  }, [dateKey, onSyncSearch, practiceCapEnabled, practiceSeed, resetTransientState]);

  // Sync URL Back/Forward navigation from App.tsx prop updates (only when prop actually changes)
  useEffect(() => {
    if (prevInitialPracticeRef.current === initialPractice) return;
    prevInitialPracticeRef.current = initialPractice;
    const desired = initialPractice ? 'practice' : 'daily';
    if (desired !== tab) {
      switchMode(desired, { pushHistory: false });
    }
  }, [initialPractice, tab, switchMode]);

  // Load isolated Daily (by dateKey) or Free Play (by practiceSeed)
  useEffect(() => {
    const gen = ++requestGenRef.current;
    if (tab === 'daily') {
      setDailyReady(false);
      setDailySyncing(true);
      setAttempt(null);
      setPuzzle(sanitizeFinal24PuzzleForClient(getFinal24DailyPuzzle(dateKey)));
      void reconcileDailyAttempt(gen, { showSyncing: true, clearError: true });
    } else {
      resetTransientState();
      setAttempt(null);
      setPuzzle(sanitizeFinal24PuzzleForClient(getFinal24PracticePuzzle(practiceSeed, { starCapEnabled: practiceCapEnabled })));
      setDailyReady(true);
      setDailySyncing(false);
    }
  }, [tab, dateKey, practiceSeed, reconcileDailyAttempt, resetTransientState]);

  // Toggle Star Cap inside Free Play without changing seed/defense/theme/locked pair
  const handleTogglePracticeCap = () => {
    if (tab !== 'practice' || submittingRef.current) return;
    const nextEnabled = !practiceCapEnabled;
    const nextPuzzle = sanitizeFinal24PuzzleForClient(
      getFinal24PracticePuzzle(practiceSeed, { starCapEnabled: nextEnabled })
    );
    setPracticeCapEnabled(nextEnabled);
    setPuzzle(nextPuzzle);
    setErrorMsg(null);
    setSwapSourceIdx(null);
    setClipSnapNonce((n) => n + 1);
    const filled = recalledIds.filter((x): x is string => Boolean(x));
    if (nextEnabled && filled.length > 0) {
      let running: (string | null)[] = [null, null, null];
      let valid = true;
      for (let i = 0; i < recalledIds.length; i++) {
        const id = recalledIds[i];
        if (!id) continue;
        const chk = validateFinal24PartialPick(nextPuzzle, running, i, id, []);
        if (!chk.ok) {
          valid = false;
          break;
        }
        running = chk.recalledIds;
      }
      if (!valid) {
        setRecalledIds([null, null, null]);
        setFocusedOpenIdx(0);
        setExplicitSlotTarget(null);
        setErrorMsg('Star cap turned on — cleared picks that exceeded the cap.');
      }
    }
  };

  const layout = useMemo(() => getLineupSlotLayout(puzzle.lockedPair), [puzzle.lockedPair]);
  const slotLabels = useMemo(() => getNumberedSlotLabels(layout.slots), [layout.slots]);
  const blockedIds = useMemo(() => (tab === 'daily' ? attempt?.blockedPlayerIds || [] : []), [tab, attempt]);

  const excludeForSearch = useMemo(() => {
    const out = [...puzzle.lockedPair.map((p) => p.id)];
    for (const id of recalledIds) if (id) out.push(id);
    for (const id of blockedIds) out.push(id);
    return out;
  }, [puzzle.lockedPair, recalledIds, blockedIds]);

  // Blind name-only autocomplete: zero pos/team/OVR/tier/eligibility spoilers!
  const suggestions = useMemo(() => {
    if (query.trim().length < 2) return [];
    return searchFinal24Players(query, excludeForSearch, 8);
  }, [query, excludeForSearch]);

  const isListOpen = acOpen && suggestions.length > 0;
  const clampedActiveIdx = isListOpen && activeAcIdx >= 0 && activeAcIdx < suggestions.length ? activeAcIdx : -1;
  const activeOption = clampedActiveIdx >= 0 ? suggestions[clampedActiveIdx] : null;
  const activeOptionId = activeOption ? `f24-opt-${activeOption.id}` : undefined;

  useEffect(() => {
    if (!isListOpen) {
      if (activeAcIdx !== -1) setActiveAcIdx(-1);
      if (acFlipUp) setAcFlipUp(false);
    } else if (activeAcIdx >= suggestions.length) {
      setActiveAcIdx(suggestions.length - 1);
    }
  }, [isListOpen, activeAcIdx, suggestions.length, acFlipUp]);

  // Flip suggestion listbox upward when insufficient viewport space exists below the input (#06)
  useEffect(() => {
    if (!isListOpen) return;
    const updateFlip = () => {
      const el = inputRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom - 8;
      const spaceAbove = rect.top - 8;
      if (spaceBelow < 220 && spaceAbove > spaceBelow) {
        setAcFlipUp(true);
        setAcMaxHeight(Math.max(120, Math.min(260, Math.floor(spaceAbove))));
      } else {
        setAcFlipUp(false);
        setAcMaxHeight(Math.max(120, Math.min(280, Math.floor(spaceBelow))));
      }
    };
    updateFlip();
    window.addEventListener('scroll', updateFlip, { passive: true });
    window.addEventListener('resize', updateFlip, { passive: true });
    return () => {
      window.removeEventListener('scroll', updateFlip);
      window.removeEventListener('resize', updateFlip);
    };
  }, [isListOpen, query]);

  const handleSelectCandidate = (candidateId: string) => {
    setErrorMsg(null);
    setSwapSourceIdx(null);
    const check = validateFinal24PartialPick(puzzle, recalledIds, explicitSlotTarget ?? focusedOpenIdx, candidateId, blockedIds);
    if (!check.ok) {
      setAcOpen(false);
      setActiveAcIdx(-1);
      setHoveredAcIdx(-1);
      triggerInputShake(check.error);
      inputRef.current?.focus();
      return;
    }
    setRecalledIds(check.recalledIds);
    setQuery('');
    setAcOpen(false);
    setActiveAcIdx(-1);
    setHoveredAcIdx(-1);
    setExplicitSlotTarget(null);
    const nextEmpty = check.recalledIds.findIndex((x) => x === null);
    if (nextEmpty >= 0) setFocusedOpenIdx(nextEmpty);
  };

  const handleRemoveSlot = (openIdx: number) => {
    setSwapSourceIdx(null);
    setRecalledIds((prev) => {
      const next = [...prev];
      next[openIdx] = null;
      return next;
    });
    setFocusedOpenIdx(openIdx);
    setExplicitSlotTarget(null);
    setErrorMsg(null);
    window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  };

  const handleToggleSwapSource = (openIdx: number) => {
    setErrorMsg(null);
    setAcOpen(false);
    setActiveAcIdx(-1);
    setHoveredAcIdx(-1);
    setSwapSourceIdx((prev) => (prev === openIdx ? null : openIdx));
  };

  const handleExecuteSwap = (targetIdx: number) => {
    if (swapSourceIdx === null || swapSourceIdx === targetIdx) {
      setSwapSourceIdx(null);
      return;
    }
    const sourceId = recalledIds[swapSourceIdx];
    const targetId = recalledIds[targetIdx];
    const sourcePlayer = sourceId ? resolveFinal24Player(sourceId) : null;
    const targetPlayer = targetId ? resolveFinal24Player(targetId) : null;
    if (!sourcePlayer) {
      setSwapSourceIdx(null);
      return;
    }
    const sourceSlotType = layout.openSlotTypes[swapSourceIdx];
    const targetSlotType = layout.openSlotTypes[targetIdx];
    const canMoveToTarget = playerFitsSlot(sourcePlayer, targetSlotType);
    const canMoveBack = !targetPlayer || playerFitsSlot(targetPlayer, sourceSlotType);
    if (!canMoveToTarget || !canMoveBack) {
      setErrorMsg('Those positions are not compatible for a swap.');
      return;
    }
    setRecalledIds((prev) => {
      const next = [...prev];
      next[swapSourceIdx] = targetId;
      next[targetIdx] = sourceId;
      return next;
    });
    setSwapSourceIdx(null);
    setFocusedOpenIdx(targetIdx);
    setExplicitSlotTarget(null);
    setErrorMsg(null);
  };

  const handleResetBoard = () => {
    if (submittingRef.current || submitting) return;
    setRecalledIds([null, null, null]);
    setFocusedOpenIdx(0);
    setExplicitSlotTarget(null);
    setSwapSourceIdx(null);
    setQuery('');
    setAcOpen(false);
    setActiveAcIdx(-1);
    setHoveredAcIdx(-1);
    setErrorMsg(null);
    setClipSnapNonce((n) => n + 1);
  };

  const handleRunPlay = async () => {
    if (submittingRef.current || submitting) return;
    if (tab === 'daily' && !dailyReady) {
      setErrorMsg('Syncing your Daily run — retry in a moment before running the play.');
      return;
    }
    setErrorMsg(null);
    setForfeitConfirm(false);
    const filled = recalledIds.filter((x): x is string => Boolean(x));
    if (filled.length < 3) {
      setErrorMsg('Fill all 3 open spots before running the play.');
      return;
    }
    const pre = validateFinal24Submission(puzzle, filled, blockedIds);
    if (!pre.ok) {
      setErrorMsg(pre.error);
      return;
    }

    const gen = requestGenRef.current;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      if (tab === 'daily') {
        const res = await fetch('/api/final24/attempt', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'submit', dateKey, clientId, recalledIds: filled, playId }),
        });
        const json = await parseJsonSafe(res);
        if (gen !== requestGenRef.current) return;
        if (!json) {
          await reconcileDailyAttempt(gen);
          setErrorMsg('Response was interrupted. Refreshed your Daily attempt — check before retrying.');
          return;
        }
        if (!res.ok || !json.ok) {
          if (json.attempt) {
            setAttempt(json.attempt);
            writeLocalRunCache(dateKey, json.attempt);
          } else {
            await reconcileDailyAttempt(gen);
          }
          setErrorMsg(json.error || 'Could not submit that lineup.');
          return;
        }
        setAttempt(json.attempt);
        if (json.streak) updateStreak(json.streak);
        writeLocalRunCache(dateKey, json.attempt);
        if (json.latestTry) {
          setSimResult(json.latestTry as unknown as Final24EvalResult);
          setReplayNonce((n) => n + 1);
          setSimPlaying(true);
        }
      } else {
        const fullPuzzle = getFinal24PracticePuzzle(practiceSeed, { starCapEnabled: practiceCapEnabled });
        const evalRes = evaluateFinal24(fullPuzzle, filled, playId);
        if (gen !== requestGenRef.current) return;
        setSimResult(evalRes);
        setReplayNonce((n) => n + 1);
        setSimPlaying(true);
      }
    } catch {
      if (gen !== requestGenRef.current) return;
      if (tab === 'daily') {
        await reconcileDailyAttempt(gen);
        setErrorMsg('Network error — refreshed your Daily attempt. Check your status before retrying.');
      } else {
        setErrorMsg('Could not run that play — try again.');
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleBank = async () => {
    if (submittingRef.current || submitting || tab !== 'daily' || !dailyReady) return;
    const gen = requestGenRef.current;
    submittingRef.current = true;
    setSubmitting(true);
    setErrorMsg(null);
    setForfeitConfirm(false);
    try {
      const res = await fetch('/api/final24/attempt', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'bank', dateKey, clientId }),
      });
      const json = await parseJsonSafe(res);
      if (gen !== requestGenRef.current) return;
      if (!json) {
        await reconcileDailyAttempt(gen);
        setErrorMsg('Response was interrupted. Refreshed your Daily attempt — check before trying again.');
        return;
      }
      if (!res.ok || !json.ok) {
        if (json.attempt) {
          setAttempt(json.attempt);
          writeLocalRunCache(dateKey, json.attempt);
        } else {
          await reconcileDailyAttempt(gen);
        }
        setErrorMsg(json.error || 'Could not bank that score.');
        return;
      }
      setAttempt(json.attempt);
      if (json.streak) updateStreak(json.streak);
      writeLocalRunCache(dateKey, json.attempt);
    } catch {
      if (gen !== requestGenRef.current) return;
      await reconcileDailyAttempt(gen);
      setErrorMsg('Network error while banking. Refreshed your Daily attempt — check status before retrying.');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleForfeit = async () => {
    if (submittingRef.current || submitting || tab !== 'daily' || !dailyReady) return;
    if (!forfeitConfirm) {
      setErrorMsg(null);
      setForfeitConfirm(true);
      return;
    }
    const gen = requestGenRef.current;
    submittingRef.current = true;
    setSubmitting(true);
    setErrorMsg(null);
    setForfeitConfirm(false);
    try {
      const res = await fetch('/api/final24/attempt', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'forfeit', dateKey, clientId }),
      });
      const json = await parseJsonSafe(res);
      if (gen !== requestGenRef.current) return;
      if (!json) {
        await reconcileDailyAttempt(gen);
        setErrorMsg('Response was interrupted. Refreshed your Daily attempt — check before trying again.');
        return;
      }
      if (!res.ok || !json.ok) {
        if (json.attempt) {
          setAttempt(json.attempt);
          writeLocalRunCache(dateKey, json.attempt);
        } else {
          await reconcileDailyAttempt(gen);
        }
        setErrorMsg(json.error || 'Could not forfeit that try.');
        return;
      }
      setAttempt(json.attempt);
      writeLocalRunCache(dateKey, json.attempt);
      setSimResult(null);
      setSimPlaying(false);
      setRecalledIds([null, null, null]);
      setFocusedOpenIdx(0);
    } catch {
      if (gen !== requestGenRef.current) return;
      await reconcileDailyAttempt(gen);
      setErrorMsg('Network error while forfeiting. Refreshed your Daily attempt — check status before retrying.');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleTryAgain = () => {
    setSimResult(null);
    setSimPlaying(false);
    setForfeitConfirm(false);
    setErrorMsg(null);
  };

  const official = tab === 'daily' && attempt?.status === 'complete' ? attempt.officialResult : null;

  useEffect(() => {
    if (!official || tab !== 'daily' || dynastyTeaser) return;
    const abort = new AbortController();
    fetch('/api/daily-feature', { signal: abort.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.brief?.rule && data?.brief?.board) {
          setDynastyTeaser({
            rule: String(data.brief.rule),
            board: String(data.brief.board),
            budget: Number(data.brief.budget) || 15,
          });
        }
      })
      .catch(() => {});
    return () => abort.abort();
  }, [official, tab, dynastyTeaser]);
  const pendingTry = tab === 'daily' && attempt?.status === 'pending_decision' ? attempt.pendingTry : null;
  const displayedTry = !simPlaying
    ? (simResult || (pendingTry as unknown as Final24EvalResult | null) || null)
    : null;
  const triesUsed = tab === 'daily' ? attempt?.triesUsed || 0 : 0;
  const activeTryNum = Math.min(3, triesUsed + 1);
  const lastForfeited = attempt?.forfeitedScores?.length ? attempt.forfeitedScores[attempt.forfeitedScores.length - 1] : null;
  const activePhase = simPlaying ? 'sim' : official ? 'official' : pendingTry ? 'pending' : displayedTry ? 'try-result' : 'builder';

  useEffect(() => {
    if (tab === 'daily' && dailySyncing) return;
    if (!hasCompletedInitialSyncRef.current) {
      hasCompletedInitialSyncRef.current = true;
      prevPhaseRef.current = activePhase;
      return;
    }
    if (prevPhaseRef.current === null) {
      prevPhaseRef.current = activePhase;
      return;
    }
    if (prevPhaseRef.current === activePhase) return;
    prevPhaseRef.current = activePhase;
    const anchor = contentAnchorRef.current;
    if (!anchor) return;
    const mastheadH = document.querySelector('header.app-masthead')?.getBoundingClientRect().height || 64;
    const targetY = Math.max(0, anchor.getBoundingClientRect().top + window.scrollY - mastheadH - 12);
    const behavior: ScrollBehavior = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    window.scrollTo({ top: targetY, behavior });
  }, [activePhase, tab, dailySyncing]);

  // Cancel swap mode on Escape anywhere inside the page
  useEffect(() => {
    if (swapSourceIdx === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setSwapSourceIdx(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [swapSourceIdx]);

  const parNote = getFinal24ParNote(puzzle.scenario);

  const leaderboardSubmission = useMemo(() => {
    if (!official) return null;
    return {
      score: official.score,
      tiebreaker: official.winProb,
      meta: {
        cleared: true,
        winProb: official.winProb,
        multiplierDisplay: official.multiplierDisplay,
        playName: official.playName,
        triesUsed: official.triesUsed,
        forfeitedScore: official.forfeitedScore,
        made: official.made,
        outcome: official.outcome,
        clockLeft: official.clockLeft,
      },
    };
  }, [
    official?.score,
    official?.winProb,
    official?.multiplierDisplay,
    official?.playName,
    official?.triesUsed,
    official?.forfeitedScore,
    official?.made,
    official?.outcome,
    official?.clockLeft,
  ]);

  const shareText = useMemo(() => {
    if (!official) return '';
    return buildFinal24ShareText({
      challengeNumber: puzzle.challengeNumber,
      defenseName: puzzle.defense.name,
      scenarioLabel: puzzle.scenario.label,
      targetWinProb: puzzle.scenario.targetWinProb,
      clockSeconds: puzzle.scenario.clockSeconds,
      playName: official.playName,
      winProb: official.winProb,
      multiplier: official.multiplier,
      score: official.score,
      status: official.status,
      triesUsed: official.triesUsed,
      made: official.made,
      outcome: official.outcome,
      clockLeft: official.clockLeft,
      forfeitedScore: official.forfeitedScore,
    });
  }, [official, puzzle]);

  const handleCopyShare = async () => {
    if (!shareText) return;
    if (await copyText(shareText)) {
      setCopied(true);
      if (copiedTimerRef.current) window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleDownloadShare = async () => {
    if (!official) return;
    await downloadFinal24Card({
      challengeNumber: puzzle.challengeNumber,
      defenseName: puzzle.defense.name,
      scenarioLabel: puzzle.scenario.label,
      targetWinProb: puzzle.scenario.targetWinProb,
      playName: official.playName,
      winProb: official.winProb,
      multiplierDisplay: official.multiplierDisplay,
      score: official.score,
      status: official.status,
      triesUsed: official.triesUsed,
      made: official.made,
      outcome: official.outcome,
      clockLeft: official.clockLeft,
      forfeitedScore: official.forfeitedScore,
    });
  };

  const handleSendCompare = async () => {
    if (!official || compareBusy) return;
    setCompareStatus(null);
    if (!user) {
      setShowComparePrompt(true);
      return;
    }
    setCompareBusy(true);
    try {
      const res = await fetch('/api/compare', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'final24', dateKey }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok || !data.url) {
        setCompareStatus(data?.error || 'Could not create compare link.');
        return;
      }
      const ok = await copyText(data.url);
      setCompareStatus(ok ? 'Compare link copied!' : data.url);
    } catch {
      setCompareStatus('Network error creating compare link.');
    } finally {
      setCompareBusy(false);
    }
  };

  const defenseCard = (
    <section className={`f24-defense-card${activePhase === 'builder' ? ' is-compact-builder' : ''}`} aria-label="Opposing defense">
      <div className="f24-defense-head">
        <div>
          <span className="f24-kicker font-mono-num">TODAY’S DEFENSE</span>
          <h2 className="eb-display f24-defense-name">{puzzle.defense.headline}</h2>
        </div>
        <span className="f24-cov-tag font-mono-num">{puzzle.defense.coverage.toUpperCase()}</span>
      </div>
      <div className="f24-def-grid">
        {puzzle.defense.players.map((df) => (
          <div key={df.id} className="f24-def-chip">
            <PlayerAvatar
              player={{
                id: df.id,
                name: df.name,
                primaryPos: df.pos,
                team: df.team,
                teamColor: df.teamColor,
                secondaryColor: df.secondaryColor,
                jersey: df.jersey,
              }}
              size="sm"
            />
            <div className="min-w-0 f24-def-copy">
              <div className="f24-def-pos font-mono-num">{df.pos}</div>
              <div className="f24-def-name">{df.name}</div>
              {df.note && <div className="f24-def-note font-mono-num">{df.note}</div>}
            </div>
          </div>
        ))}
      </div>
    </section>
  );

  const allThreeFilled = recalledIds.every((x) => Boolean(x));
  const isSearchActive = query.trim().length > 0 || isListOpen || hoveredAcIdx >= 0;
  const searchHighlightIdx = isSearchActive ? (explicitSlotTarget ?? focusedOpenIdx) : -1;

  const swapSourcePlayer = swapSourceIdx !== null && recalledIds[swapSourceIdx]
    ? resolveFinal24Player(recalledIds[swapSourceIdx] as string)
    : null;

  return (
    <div className="f24-arena-shell">
      <div className="f24-arena-vignette" aria-hidden="true" />
      <main className="f24-page">
        <div className="f24-clipboard">
          {/* Sculpted 3D brushed-metal spring clip overlapping the inner paper sheet */}
          <div
            key={clipSnapNonce}
            className={`f24-clip-assembly${clipSnapNonce > 0 ? ' is-snapping' : ''}`}
            aria-hidden="true"
          >
            <div className="f24-clip-arch" />
            <div className="f24-clip-base">
              <div className="f24-clip-bar" />
              <span className="f24-clip-rivet is-left" />
              <span className="f24-clip-rivet is-right" />
            </div>
          </div>

          <div className="f24-clipboard-sheet">
          {/* Clipboard Header */}
          <header className="f24-hud">
            <div className="f24-hud-left">
              <div className="f24-hud-kicker font-mono-num">
                {tab === 'daily'
                  ? `DAILY #${puzzle.challengeNumber} · CLUTCH SITUATION · ${official ? `${official.triesUsed}/3 TRIES` : `TRY ${activeTryNum}/3`}`
                  : 'FREE PLAY · CLUTCH SITUATION'}
              </div>
              {tab === 'daily' && unifiedStreak && (
                <div className="hd-f24-streak-row font-mono-num">
                  <span>{unifiedStreak.currentStreak}-day streak</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {unifiedStreak.timeoutsAvailable}/2 timeouts
                    {unifiedStreak.timeoutsAvailable < 2 ? ` (${unifiedStreak.timeoutProgress}/${unifiedStreak.timeoutThreshold})` : ''}
                  </span>
                  {unifiedStreak.todayStatus.dailyDouble && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="hd-dd-inline-stamp">DAILY DOUBLE</span>
                    </>
                  )}
                </div>
              )}
              <div className="f24-title-row">
                <h1 className="eb-display f24-title">FINAL 24</h1>
                <span className="f24-led-header font-mono-num" aria-label="24.0 seconds">24.0s</span>
                <span className="f24-situation-badge font-mono-num">
                  {puzzle.scenario.label.toUpperCase()} · {puzzle.scenario.clockSeconds.toFixed(1)}S · CLUTCH
                </span>
              </div>
            </div>
            <div className="f24-hud-right">
              {tab === 'practice' && (
                <button
                  type="button"
                  aria-pressed={practiceCapEnabled}
                  disabled={submitting}
                  onClick={handleTogglePracticeCap}
                  className={`f24-cap-toggle font-mono-num${practiceCapEnabled ? ' is-on' : ''}`}
                  title="Toggle the star cap rule in Free Play"
                >
                  Star Cap: {practiceCapEnabled ? 'On' : 'Off'}
                </button>
              )}
              <SegmentedToggle
                ariaLabel="Final 24 mode"
                size="sm"
                value={tab}
                onChange={(next) => switchMode(next === 'practice' ? 'practice' : 'daily', { pushHistory: true })}
                options={[
                  { id: 'daily', label: 'Daily', disabled: submitting },
                  { id: 'practice', label: 'Free Play', disabled: submitting },
                ]}
              />
            </div>
          </header>

      {tab === 'daily' && unifiedStreak?.playIn?.armed && (
        <div className="hd-playin-strip" role="status">
          <strong>Save your {unifiedStreak.playIn.droppedStreak}-day streak before 3:00 AM ET</strong>
          <span>
            Final 24 {unifiedStreak.playIn.final24Done ? '✓' : '○'} · $15 Dynasty R1 {unifiedStreak.playIn.dynastyDone ? '✓' : '○'}
          </span>
        </div>
      )}

      {/* Sync Retry Banner when Daily attempt could not be fetched */}
      {tab === 'daily' && !dailyReady && !dailySyncing && (
        <div className="f24-sync-banner" role="alert">
          <span>{errorMsg || 'Daily run could not be synced.'}</span>
          <button
            type="button"
            className="eb-btn eb-btn-secondary"
            disabled={dailySyncing || submitting}
            onClick={() => {
              const gen = ++requestGenRef.current;
              void reconcileDailyAttempt(gen, { showSyncing: true, clearError: true });
            }}
          >
            Retry sync
          </button>
        </div>
      )}

      {/* Outside builder phase, show opponent defense card above the active view */}
      {activePhase !== 'builder' && defenseCard}

      <div ref={contentAnchorRef} className="f24-phase-anchor">
      {/* Active Sim Animation */}
      {simPlaying && simResult && (
        <Final24CourtSim
          puzzle={puzzle}
          result={simResult}
          replayNonce={replayNonce}
          onComplete={() => setSimPlaying(false)}
        />
      )}

      {/* Official Completed Run View */}
      {!simPlaying && official && tab === 'daily' && (() => {
        const bestTryNum = official.bestTryNumber ?? null;
        const lastTryMeta = official.lastTry || attempt?.lastTry || null;
        const showBestTryNote = Boolean(
          bestTryNum && lastTryMeta && lastTryMeta.tryNumber && lastTryMeta.tryNumber !== bestTryNum
        );
        return (
        <div className="f24-results-wrap">
          <div className="f24-end-top-grid">
            <section className="f24-result-hero f24-result-hero-compact">
              <div className="f24-result-top">
                <div>
                  <div className="f24-kicker font-mono-num">
                    FINAL 24 #{puzzle.challengeNumber} · OFFICIAL · VS. {puzzle.defense.name.toUpperCase()}
                  </div>
                  <div className="f24-score-line">
                    <strong className="eb-display f24-big-score">{official.score.toFixed(1)}</strong>
                    <span className="f24-status-badge font-mono-num is-neutral">
                      {official.triesUsed}/3 TRIES
                    </span>
                  </div>
                  <p className="f24-formula font-mono-num">{official.formulaText}</p>
                  <p className="f24-wp-caption font-mono-num">{official.winProb}% win chance · {official.multiplierDisplay}× underdog multiplier</p>
                  {parNote && <p className="f24-wp-caption font-mono-num">{parNote}</p>}
                  {official.forfeitedScore != null && (
                    <p className="f24-forfeit-note font-mono-num">forfeited {official.forfeitedScore.toFixed(1)}</p>
                  )}
                </div>
                <span className={`f24-shot-badge font-mono-num ${shotTone(official)}`}>
                  {getFinal24ResultLabel(official)}
                </span>
              </div>
              {showBestTryNote && lastTryMeta && (
                <p className="f24-best-kept-note" role="status">
                  Try {lastTryMeta.tryNumber} ({lastTryMeta.playName}) scored {lastTryMeta.score.toFixed(1)} ({lastTryMeta.winProb}%). Keeping your best try: Try {bestTryNum} ({official.playName}) · {official.score.toFixed(1)}.
                </p>
              )}
              <div className="f24-result-foot-row">
                <p className="f24-takeaway">{official.takeaway}</p>
                <a
                  href="#f24-leaderboard"
                  className="f24-lb-jump font-mono-num"
                  onClick={(e) => {
                    e.preventDefault();
                    document.getElementById('f24-leaderboard')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                >
                  Leaderboard ↓
                </a>
              </div>
            </section>

            {/* Locked Share Card */}
            <section className="f24-share-wrap" aria-label="Share card">
              <div className="f24-share-head">
                <span className="f24-kicker font-mono-num">Share Card</span>
                <div className="f24-share-btns">
                  <button type="button" onClick={handleCopyShare} className="eb-btn eb-btn-primary min-w-[96px] justify-center">
                    {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                  <button type="button" onClick={handleDownloadShare} className="eb-btn eb-btn-secondary">
                    <Download className="h-3.5 w-3.5" /> Share PNG
                  </button>
                  <button
                    type="button"
                    disabled={compareBusy}
                    onClick={() => void handleSendCompare()}
                    className="eb-btn eb-btn-secondary"
                  >
                    {compareBusy ? 'Creating…' : 'Send Compare Link'}
                  </button>
                </div>
              </div>
              {compareStatus && (
                <p role="status" className="mb-2 font-mono-num text-[11px] font-semibold text-[#2EE59D]">
                  {compareStatus}
                </p>
              )}
              {showComparePrompt && (
                <AccountSoftPrompt
                  trigger="compare_link"
                  returnTo="/final-24"
                  bypassCooldown
                  onDismiss={() => setShowComparePrompt(false)}
                  className="mb-3"
                />
              )}
              {compareReturnToken && onNavigatePath && (
                <button
                  type="button"
                  onClick={() => {
                    try { session.removeItem(COMPARE_RETURN_KEY); } catch {}
                    onNavigatePath(`/c/${encodeURIComponent(compareReturnToken)}`);
                  }}
                  className="mb-3 inline-flex items-center gap-1 font-mono-num text-xs font-semibold text-[#E5B54F] underline underline-offset-2"
                >
                  Return to Compare →
                </button>
              )}
              <div className="f24-share-card">
                <div className="f24-share-card-top font-mono-num">
                  <span>HOOPDUEL · FINAL 24 #{puzzle.challengeNumber}</span>
                  <span className="f24-share-def">{puzzle.scenario.label.toUpperCase()} · VS. {puzzle.defense.name.toUpperCase()}</span>
                </div>
                <div className="f24-share-card-mid">
                  <div>
                    <strong className="eb-display">{official.score.toFixed(1)}</strong>
                    <span className="f24-share-status font-mono-num is-neutral">
                      Try {official.triesUsed}/3
                    </span>
                    {official.forfeitedScore != null && (
                      <span className="f24-share-forfeit font-mono-num">forfeited {official.forfeitedScore.toFixed(1)}</span>
                    )}
                  </div>
                  <span className="f24-share-play font-mono-num">{official.playName}</span>
                </div>
                <div className="f24-share-stats font-mono-num">
                  <div>
                    <span>WIN CHANCE{puzzle.scenario.targetWinProb === 50 ? '' : ` · PAR ${puzzle.scenario.targetWinProb}%`}</span>
                    <strong>{official.winProb}%</strong>
                  </div>
                  <div>
                    <span>UNDERDOG</span>
                    <strong>{official.multiplierDisplay}×</strong>
                  </div>
                  <div>
                    <span>RESULT</span>
                    <strong className={shotTone(official)}>
                      {getFinal24ResultLabel(official)}
                    </strong>
                  </div>
                </div>
                <div className="f24-share-foot font-mono-num">
                  <span>No names spoiled · Can you beat this score?</span>
                  <span>hoopduel.app/final-24</span>
                </div>
              </div>
            </section>
          </div>

          <div className="hd-dd-teaser" role="region" aria-label="Daily Double teaser">
            {unifiedStreak?.todayStatus.dynasty ? (
              <div className="hd-dd-teaser-done">
                <span className="hd-dd-inline-stamp font-mono-num">DAILY DOUBLE COMPLETE</span>
                <span>Both dailies finished today · +2 Timeout progress earned.</span>
              </div>
            ) : (
              <>
                <div className="hd-dd-teaser-copy">
                  <span className="f24-kicker font-mono-num">
                    DAILY DOUBLE · +2 TIMEOUT PROGRESS
                  </span>
                  <strong>
                    {dynastyTeaser
                      ? `Today’s $15 Dynasty: ${dynastyTeaser.rule} · ${dynastyTeaser.board}`
                      : 'Finish Round 1 of today’s $15 Dynasty for Daily Double.'}
                  </strong>
                </div>
                <button
                  type="button"
                  className="eb-btn eb-btn-secondary hd-tactile-btn"
                  onClick={() => {
                    if (onOpenDynasty) onOpenDynasty();
                    else if (typeof window !== 'undefined') window.location.assign('/15-dollar-dynasty');
                  }}
                >
                  Play $15 Dynasty →
                </button>
              </>
            )}
          </div>

          {(unifiedStreak?.currentStreak ?? 0) >= 3 && (
            <AccountSoftPrompt trigger="streak_3" returnTo="/final-24" className="mb-3" />
          )}

          <div id="f24-leaderboard" className="scroll-mt-20">
            <DailyLeaderboardPanel
              mode="final24"
              dateKey={dateKey}
              compact
              mySubmission={leaderboardSubmission}
            />
          </div>
        </div>
        );
      })()}

      {/* Pending Try Result (Bank vs Forfeit & Replay, or SHORT Retry, or Practice result) */}
      {!simPlaying && !official && displayedTry && (
        <section className="f24-result-hero">
          <div className="f24-result-top">
            <div>
              <div className="f24-kicker font-mono-num">
                {tab === 'daily' ? `TRY ${pendingTry?.tryNumber ?? triesUsed}/3` : 'FREE PLAY'} · {displayedTry.playName.toUpperCase()}
              </div>
              <div className="f24-score-line">
                <strong className="eb-display f24-big-score">{displayedTry.score.toFixed(1)}</strong>
                <span className="f24-status-badge font-mono-num is-neutral">
                  {displayedTry.winProb}% WIN CHANCE
                </span>
              </div>
              <p className="f24-formula font-mono-num">{displayedTry.formulaText}</p>
              <p className="f24-wp-caption font-mono-num">{displayedTry.winProb}% win chance from 100 simulations · {displayedTry.multiplierDisplay}× underdog multiplier</p>
              {parNote && <p className="f24-wp-caption font-mono-num">{parNote}</p>}
            </div>
            <span className={`f24-shot-badge font-mono-num ${shotTone(displayedTry.replay)}`}>
              {getFinal24ResultLabel(displayedTry.replay)}
            </span>
          </div>

          <p className="f24-takeaway">{displayedTry.takeaway}</p>

          {/* Recalled Trio Breakdown + Auto-Assigned Roles */}
          <div className="f24-breakdown-grid">
            {displayedTry.recalledBreakdown.map((p) => (
              <div key={p.id} className="f24-breakdown-chip">
                <div>
                  <strong>{p.name}</strong>
                  <span className="font-mono-num">{p.role} · {p.primaryStrength}</span>
                </div>
                <span className="f24-tier-pill font-mono-num">+{p.underdogTier}</span>
              </div>
            ))}
          </div>

          {errorMsg && <p className="f24-error" role="alert">{errorMsg}</p>}

          {/* Upfront Forfeit Cost Preview BEFORE choosing Bank or Forfeit (#10) */}
          {tab === 'daily' && pendingTry && (() => {
            const triesLeft = Math.max(0, 3 - (attempt?.triesUsed || 1));
            const blockedNames = pendingTry.recalledBreakdown?.length
              ? pendingTry.recalledBreakdown.map((p) => p.name)
              : pendingTry.recalledIds.map((id) => resolveFinal24Player(id)?.name || id);
            return (
              <div className="f24-forfeit-preview" aria-label="Forfeit cost preview">
                <div className="f24-forfeit-preview-top font-mono-num">
                  <strong>If you forfeit:</strong>
                  <span>Lose {pendingTry.score.toFixed(1)} pts · {triesLeft} {triesLeft === 1 ? 'try' : 'tries'} left</span>
                </div>
                <p>
                  Blocks these 3 players for your remaining {triesLeft === 1 ? 'try' : 'tries'}:{' '}
                  <strong>{blockedNames.join(', ')}</strong>
                </p>
              </div>
            );
          })()}

          {/* Bank vs Forfeit & Replay (CLEARED Try 1-2) OR Try Again */}
          <div className="f24-decision-row">
            {tab === 'daily' && pendingTry ? (
              <>
                <button
                  type="button"
                  onClick={handleBank}
                  disabled={submitting || !dailyReady}
                  aria-busy={submitting || dailySyncing || undefined}
                  className="eb-btn eb-btn-primary"
                >
                  {submitting ? 'Saving…' : dailySyncing ? 'Syncing run…' : `Bank ${pendingTry.score.toFixed(1)}`}
                </button>
                <button
                  type="button"
                  onClick={handleForfeit}
                  disabled={submitting || !dailyReady}
                  aria-busy={submitting || dailySyncing || undefined}
                  className={`eb-btn ${forfeitConfirm ? 'f24-btn-danger' : 'eb-btn-secondary'}`}
                >
                  {forfeitConfirm ? `Confirm: Drop ${pendingTry.score.toFixed(1)}?` : 'Forfeit & Replay'}
                </button>
                {forfeitConfirm && (
                  <button type="button" onClick={() => setForfeitConfirm(false)} className="eb-link-quiet">
                    Cancel
                  </button>
                )}
              </>
            ) : tab === 'daily' ? (
              <button type="button" onClick={handleTryAgain} className="eb-btn eb-btn-primary">
                <RotateCcw className="h-3.5 w-3.5" /> Try Again ({activeTryNum}/3)
              </button>
            ) : (
              <>
                <button type="button" onClick={handleTryAgain} className="eb-btn eb-btn-secondary">
                  Adjust Lineup
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('practice', { pushHistory: false, newSeed: true })}
                  className="eb-btn eb-btn-primary"
                >
                  New Defense
                </button>
              </>
            )}
          </div>
          {forfeitConfirm && (
            <p className="f24-forfeit-warn font-mono-num">
              Drops {pendingTry?.score.toFixed(1)} permanently and blocks these 3 players for your remaining tries.
            </p>
          )}
        </section>
      )}

      {/* Untimed 2 Locked + Recall 3 Lineup Builder */}
      {!simPlaying && !official && !pendingTry && (
        <section className="f24-builder" aria-label="Lineup builder">
          {blockedIds.length > 0 && (
            <div className="f24-blocked-bar font-mono-num">
              <Lock className="h-3.5 w-3.5" />
              <span>
                Forfeited ({lastForfeited != null ? lastForfeited.toFixed(1) : '—'}):{' '}
                {blockedIds.map((id) => resolveFinal24Player(id)?.name || id).join(', ')}
              </span>
            </div>
          )}

          {/* Canonical G / G / F / F / FLEX 5-Man Board: Guard 1 | Guard 2 | Forward 1 | Forward 2 | Flex */}
          <div className="f24-slots-grid">
            {layout.slots.map((slotType, slotIdx) => {
              const lockedPlayer = layout.assigned[slotIdx];
              const slotLabel = slotLabels[slotIdx] || slotType;
              if (lockedPlayer) {
                return (
                  <div key={slotIdx} className="f24-slot-card is-locked">
                    <div className="f24-slot-top font-mono-num">
                      <span>{slotLabel}</span>
                      <span className="f24-locked-badge"><Lock className="h-2.5 w-2.5" /> LOCKED</span>
                    </div>
                    <div className="f24-slot-body">
                      <PlayerAvatar
                        player={{
                          id: lockedPlayer.id,
                          name: lockedPlayer.name,
                          primaryPos: lockedPlayer.pos,
                          team: lockedPlayer.team,
                          teamColor: lockedPlayer.teamColor,
                          secondaryColor: lockedPlayer.secondaryColor,
                          jersey: lockedPlayer.jersey,
                        }}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="f24-slot-name">{lockedPlayer.name}</div>
                        <div className="f24-slot-strength font-mono-num">{lockedPlayer.strength}</div>
                      </div>
                    </div>
                    {lockedPlayer.primaryFlaw && (
                      <div className="f24-flaw-pill font-mono-num">{lockedPlayer.primaryFlaw}</div>
                    )}
                  </div>
                );
              }

              const openIdx = layout.openSlotIndices.indexOf(slotIdx);
              const pickedId = recalledIds[openIdx];
              const picked = pickedId ? resolveFinal24Player(pickedId) : null;
              const isFocused = focusedOpenIdx === openIdx;
              const isSwapSource = swapSourceIdx === openIdx;
              const isSearchTarget = swapSourceIdx === null && searchHighlightIdx === openIdx;
              const isSwapTarget =
                swapSourceIdx !== null &&
                swapSourceIdx !== openIdx &&
                swapSourcePlayer !== null &&
                playerFitsSlot(swapSourcePlayer, layout.openSlotTypes[openIdx]) &&
                (!picked || playerFitsSlot(picked, layout.openSlotTypes[swapSourceIdx]));

              return (
                <div
                  key={slotIdx}
                  className={`f24-slot-card ${isFocused ? 'is-focused' : ''} ${picked ? 'is-filled' : 'is-empty'} ${isSwapSource ? 'is-swap-source' : ''} ${isSwapTarget ? 'is-swap-target' : ''} ${isSearchTarget ? 'is-search-target' : ''}`}
                >
                  <button
                    ref={(el) => { slotTriggerRefs.current[openIdx] = el; }}
                    type="button"
                    aria-pressed={isSwapSource || isFocused}
                    onClick={() => {
                      if (swapSourceIdx !== null) {
                        if (isSwapSource) {
                          setSwapSourceIdx(null);
                        } else if (isSwapTarget) {
                          handleExecuteSwap(openIdx);
                        } else {
                          setSwapSourceIdx(null);
                          setFocusedOpenIdx(openIdx);
                          setExplicitSlotTarget(openIdx);
                          inputRef.current?.focus();
                        }
                        return;
                      }
                      setFocusedOpenIdx(openIdx);
                      setExplicitSlotTarget(openIdx);
                      inputRef.current?.focus();
                    }}
                    className="f24-slot-select-btn"
                  >
                    <div className="f24-slot-top font-mono-num">
                      <span>{slotLabel}</span>
                      {isSwapTarget ? (
                        <span className="f24-swap-target-badge">{picked ? 'SWAP HERE' : 'MOVE HERE'}</span>
                      ) : isSwapSource ? (
                        <span className="f24-swap-source-badge">MOVING</span>
                      ) : !picked ? (
                        <span>OPEN</span>
                      ) : null}
                    </div>
                    {picked ? (
                      <div className="f24-slot-body">
                        <PlayerAvatar
                          player={{
                            id: picked.id,
                            name: picked.name,
                            primaryPos: picked.pos,
                            team: picked.team,
                            teamColor: picked.teamColor,
                            secondaryColor: picked.secondaryColor,
                            jersey: picked.jersey,
                          }}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="f24-slot-name">{picked.name}</div>
                          {isSwapTarget ? (
                            <span className="f24-swap-cta font-mono-num">Swap here</span>
                          ) : isSwapSource ? (
                            <span className="f24-swap-cta is-cancel font-mono-num">Cancel</span>
                          ) : null}
                        </div>
                      </div>
                    ) : (
                      <div className="f24-slot-empty-copy">
                        <span>{isSwapTarget ? 'Move here' : 'Pick a player'}</span>
                      </div>
                    )}
                  </button>
                  {picked && !isSwapTarget && (
                    <button
                      type="button"
                      aria-pressed={isSwapSource}
                      aria-label={isSwapSource ? `Cancel moving ${picked.name}` : `Swap ${picked.name} to another slot`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleSwapSource(openIdx);
                      }}
                      className={`f24-swap-pill font-mono-num ${isSwapSource ? 'is-active' : ''}`}
                    >
                      <ArrowLeftRight className="h-2.5 w-2.5" aria-hidden="true" />
                      {isSwapSource ? 'Cancel' : 'Swap'}
                    </button>
                  )}
                  {picked && (
                    <button
                      type="button"
                      aria-label={`Remove ${picked.name} from ${slotLabel}`}
                      onClick={() => handleRemoveSlot(openIdx)}
                      className="f24-slot-clear"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Swap Mode Notice */}
          {swapSourceIdx !== null && swapSourcePlayer && (
            <div className="f24-swap-banner font-mono-num" role="status">
              <span>
                Moving <strong>{swapSourcePlayer.name}</strong> — click a highlighted slot to swap, or press Esc.
              </span>
              <button type="button" className="f24-swap-cancel-btn" onClick={() => setSwapSourceIdx(null)}>
                Cancel
              </button>
            </div>
          )}

          {/* Bold, Eye-Catching Rule Banner Directly Above ADD A PLAYER Search */}
          <div className="f24-rule-banner">
            <div className="f24-rule-main">
              <span className="f24-rule-tag font-mono-num">RULE</span>
              <strong className="f24-rule-text">{puzzle.ruleSummary}</strong>
            </div>
            <span className="f24-rule-meta font-mono-num">Applies to your 3 added players · locked pair excluded</span>
          </div>

          {/* Blind Name-Only Accessible Combobox */}
          {(() => {
            const targetIdx = explicitSlotTarget ?? focusedOpenIdx;
            const focusedSlotIdx = layout.openSlotIndices[targetIdx] ?? -1;
            const slotCode = layout.openSlotTypes[targetIdx] || 'FLEX';
            const slotLabel =
              (focusedSlotIdx >= 0 && slotLabels[focusedSlotIdx]) ||
              (slotCode === 'G' ? 'Guard' : slotCode === 'F' ? 'Forward' : 'Flex (any position)');
            const fullSlotLabel = slotCode === 'FLEX' ? 'Flex (any position)' : slotLabel;
            const searchPlaceholder =
              explicitSlotTarget === null
                ? 'Enter player name to fill positions...'
                : `Enter player name for ${fullSlotLabel}...`;
            return (
              <div
                className="f24-search-box"
                onBlur={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    setAcOpen(false);
                    setActiveAcIdx(-1);
                    setHoveredAcIdx(-1);
                  }
                }}
              >
                <label htmlFor="f24-player-search" className="f24-search-label font-mono-num">
                  Add a player{explicitSlotTarget !== null ? ` · ${fullSlotLabel}` : ''}
                </label>
                <div className={`f24-search-wrap ${isShaking ? 'is-invalid' : ''}`}>
                  <Search className="f24-search-icon h-4 w-4" aria-hidden="true" />
                  <input
                    id="f24-player-search"
                    ref={inputRef}
                    type="text"
                    role="combobox"
                    aria-autocomplete="list"
                    aria-expanded={isListOpen}
                    aria-controls="f24-player-listbox"
                    aria-activedescendant={activeOptionId}
                    aria-invalid={Boolean(errorMsg) || undefined}
                    aria-describedby={errorMsg ? 'f24-builder-error' : undefined}
                    value={query}
                    onCompositionStart={() => { isComposingRef.current = true; }}
                    onCompositionEnd={() => { isComposingRef.current = false; }}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setSwapSourceIdx(null);
                      setAcOpen(true);
                      setActiveAcIdx(-1);
                      setHoveredAcIdx(-1);
                      setErrorMsg(null);
                    }}
                    onFocus={() => setAcOpen(true)}
                    onKeyDown={(e) => {
                      if (e.nativeEvent.isComposing || isComposingRef.current) return;
                      if (e.key === 'ArrowDown') {
                        if (suggestions.length === 0) return;
                        e.preventDefault();
                        if (!acOpen) {
                          setAcOpen(true);
                          setActiveAcIdx(0);
                        } else {
                          setActiveAcIdx((prev) => (prev + 1) % suggestions.length);
                        }
                        return;
                      }
                      if (e.key === 'ArrowUp') {
                        if (suggestions.length === 0) return;
                        e.preventDefault();
                        if (!acOpen) {
                          setAcOpen(true);
                          setActiveAcIdx(suggestions.length - 1);
                        } else {
                          setActiveAcIdx((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
                        }
                        return;
                      }
                      if (e.key === 'Escape') {
                        if (acOpen) {
                          e.preventDefault();
                          setAcOpen(false);
                          setActiveAcIdx(-1);
                          setHoveredAcIdx(-1);
                        }
                        return;
                      }
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (isListOpen && activeOption) {
                          handleSelectCandidate(activeOption.id);
                          return;
                        }
                        const normQ = normalizeFinal24SearchText(query);
                        if (!normQ) return;
                        const exactMatches = suggestions.filter((item) => {
                          const normDisp = normalizeFinal24SearchText(item.displayName);
                          const normRaw = normalizeFinal24SearchText(resolveFinal24Player(item.id)?.name || '');
                          return normDisp === normQ || (normRaw && normRaw === normQ);
                        });
                        if (exactMatches.length === 1) {
                          handleSelectCandidate(exactMatches[0].id);
                        } else if (suggestions.length > 0) {
                          setAcOpen(true);
                          setActiveAcIdx(0);
                        } else {
                          setAcOpen(false);
                          setActiveAcIdx(-1);
                          triggerInputShake(`No NBA player found for "${query.trim()}".`);
                        }
                      }
                    }}
                    placeholder={searchPlaceholder}
                    aria-label={explicitSlotTarget === null ? 'Search NBA player by name to fill positions' : `Search NBA player by name for ${fullSlotLabel}`}
                    className="f24-search-input"
                  />
                </div>
                {isListOpen && (
                  <ul
                    id="f24-player-listbox"
                    className={`f24-ac-list${acFlipUp ? ' is-flipped' : ''}`}
                    style={{ maxHeight: `${acMaxHeight}px` }}
                    role="listbox"
                    aria-label="Player suggestions"
                    onMouseLeave={() => setHoveredAcIdx(-1)}
                  >
                    {suggestions.map((item, idx) => (
                      <li
                        key={item.id}
                        id={`f24-opt-${item.id}`}
                        role="option"
                        aria-selected={idx === clampedActiveIdx}
                        className={`f24-ac-item ${idx === clampedActiveIdx ? 'is-active' : ''}`}
                        onMouseDown={(e) => e.preventDefault()}
                        onMouseEnter={() => {
                          setActiveAcIdx(idx);
                          setHoveredAcIdx(idx);
                        }}
                        onClick={() => handleSelectCandidate(item.id)}
                      >
                        {item.displayName}
                      </li>
                    ))}
                  </ul>
                )}
                <p
                  id="f24-builder-error"
                  className="f24-error-slot"
                  role={errorMsg ? 'alert' : undefined}
                  aria-live="polite"
                >
                  {errorMsg || '\u00A0'}
                </p>
              </div>
            );
          })()}

          {/* Defense five placed below search during builder phase (#06) */}
          {defenseCard}

          {/* 3-Play Selector with SVG chalk stroke-dashoffset draw animation */}
          <div className="f24-plays-section">
            <div className="f24-kicker font-mono-num">Call the Play</div>
            <div className="f24-plays-grid">
              {puzzle.plays.map((pl) => {
                const isSelected = playId === pl.id;
                return (
                  <button
                    key={pl.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      setPlayId(pl.id as Final24PlayId);
                      setPlayDrawNonce((n) => n + 1);
                    }}
                    className={`f24-play-card ${isSelected ? 'is-active' : ''}`}
                  >
                    <svg
                      key={isSelected ? `${pl.id}-${playDrawNonce}` : pl.id}
                      viewBox="0 0 120 88"
                      className="f24-play-svg"
                      aria-hidden="true"
                    >
                      <line x1="6" y1="6" x2="114" y2="6" className="f24-line" strokeWidth="1.3" />
                      <line x1="6" y1="6" x2="6" y2="88" className="f24-line" strokeWidth="1.3" />
                      <line x1="114" y1="6" x2="114" y2="88" className="f24-line" strokeWidth="1.3" />
                      <rect x="40" y="6" width="40" height="44" fill="none" className="f24-line" strokeWidth="1.2" />
                      <circle cx="60" cy="18" r="3.5" fill="none" stroke="#E85D22" strokeWidth="1.5" />
                      <path d="M14 6 L14 38 A48 48 0 0 0 106 38 L106 6" fill="none" className="f24-line" strokeWidth="1.2" />
                      {pl.id === 'flare' && (
                        <>
                          <path
                            d="M84 68 Q94 42 102 26"
                            stroke="#34D399"
                            strokeWidth="2.5"
                            fill="none"
                            pathLength={100}
                            className={isSelected ? 'f24-chalk-path is-drawing' : 'f24-chalk-path'}
                          />
                          <path
                            d="M58 64 L82 48"
                            stroke="#E5B54F"
                            strokeWidth="2"
                            fill="none"
                            pathLength={100}
                            className={isSelected ? 'f24-chalk-path is-drawing' : 'f24-chalk-path'}
                          />
                          <circle cx="58" cy="64" r="5.5" fill="#E85D22" />
                          <circle cx="48" cy="44" r="5.5" fill="#E5B54F" />
                          <circle cx="84" cy="68" r="5.5" fill="#34D399" />
                        </>
                      )}
                      {pl.id === 'pnr' && (
                        <>
                          <path
                            d="M55 72 Q55 44 68 24"
                            stroke="#E85D22"
                            strokeWidth="2.5"
                            fill="none"
                            pathLength={100}
                            className={isSelected ? 'f24-chalk-path is-drawing' : 'f24-chalk-path'}
                          />
                          <circle cx="38" cy="54" r="5.5" fill="#E5B54F" />
                          <circle cx="55" cy="72" r="5.5" fill="#E85D22" />
                          <circle cx="96" cy="40" r="5.5" fill="#34D399" />
                        </>
                      )}
                      {pl.id === 'iso' && (
                        <>
                          <path
                            d="M60 74 L60 32"
                            stroke="#E5B54F"
                            strokeWidth="2.5"
                            fill="none"
                            pathLength={100}
                            className={isSelected ? 'f24-chalk-path is-drawing' : 'f24-chalk-path'}
                          />
                          <circle cx="18" cy="30" r="5.5" fill="#E85D22" />
                          <circle cx="60" cy="74" r="5.5" fill="#E5B54F" />
                          <circle cx="102" cy="30" r="5.5" fill="#34D399" />
                        </>
                      )}
                    </svg>
                    <div className="min-w-0">
                      <div className="eb-display f24-play-name">{pl.name}</div>
                      <div className="f24-play-sub">{pl.subtitle}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {parNote && <p className="f24-wp-caption f24-par-note font-mono-num">{parNote}</p>}

          <div className="f24-submit-row">
            <div className="f24-submit-meta">
              <span className="f24-submit-clock font-mono-num">
                <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                {puzzle.scenario.clockSeconds.toFixed(1)}s · {puzzle.scenario.label.toUpperCase()}
              </span>
              <button
                type="button"
                onClick={handleResetBoard}
                disabled={submitting || (!recalledIds.some(Boolean) && !query)}
                className="f24-reset-btn font-mono-num"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Reset Board
              </button>
            </div>
            <button
              type="button"
              onClick={handleRunPlay}
              disabled={submitting || (tab === 'daily' && !dailyReady) || !allThreeFilled}
              aria-busy={submitting || (tab === 'daily' && dailySyncing) || undefined}
              className={`f24-run-btn hd-tactile-btn${allThreeFilled && !submitting && (tab !== 'daily' || dailyReady) ? ' is-ready hd-cta-sheen' : ''}`}
            >
              {submitting ? 'SIMULATING…' : tab === 'daily' && dailySyncing ? 'SYNCING RUN…' : 'FINALISE POSSESSION →'}
            </button>
          </div>
        </section>
      )}
      </div>
          </div>
        </div>
      </main>
    </div>
  );
}
