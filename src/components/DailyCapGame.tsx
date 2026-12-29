import { local } from '../utils/browserStorage';
import { trackPlay } from '../utils/playMetrics';
import { useState, useMemo, useEffect, useCallback } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Download,
  RefreshCw,
  Shield,
  Swords,
  Trophy,
} from 'lucide-react';
import {
  BOARD_POS_COLS,
  CLUTCH_CALLS,
  DYNASTY_SLOTS,
  MAX_CAP_LIMIT,
  MAX_HELD_PERKS,
  MAX_MOMENTUM,
  MID_SERIES_ADJUSTMENTS,
  buildDynastyV2Boss,
  buildDynastyV2ShareText,
  buildOffseasonOffers,
  createSeededRng,
  evaluateDynastySlotFit,
  evaluatePerkCondition,
  flattenBoardPlayers,
  getCapRewardForWin,
  getDailyHouseRule,
  getDualPosLabel,
  getDynastyBoard,
  getDynastyPlayerById,
  getMaxContinuityStacks,
  getModifierMeta,
  getPerkTier,
  getRoundMeta,
  getStageReachedLabel,
  getStartingCapForRule,
  optimizeDynastySlots,
  sanitizeBoardForClient,
  sanitizeBossForClient,
  sanitizePlayerForClient,
  simulateSeriesBeat1,
  simulateSeriesBeat2,
  simulateSeriesBeat3,
  updateContinuityAfterRound,
} from '../../shared/dynastyEngine.js';
import { getDailyChallengeNumber } from '../../shared/dailyCalendar.js';
import { PlayerAvatar } from './PlayerCard';
import { AdSlot } from './AdSlot';
import { DailyLeaderboardPanel } from './DailyLeaderboardPanel';
import { downloadDynastyCard } from '../utils/matchupCard';
import {
  DynastyChallenge,
  buildChallengeUrl,
  getOrCreateClientId,
  readChallengeFromUrl,
} from '../utils/challengeLink';
import { getRecentArchiveDates } from '../utils/dailyArchive';
import { copyText } from '../utils/copyText';
import { daysBetween, nextDailyStreak } from '../../shared/dailyCalendar.js';
import { useEasternDate } from '../utils/useEasternDate';

type PosKey = (typeof BOARD_POS_COLS)[number];
type Stage = 'build' | 'games12' | 'clutch' | 'series-recap' | 'offseason' | 'summary';

interface SavedDynastyStats {
  streak: number;
  lastPlayedDate: string;
  bestRings: number;
  totalRings: number;
}

interface SavedDynastyRun {
  version?: number;
  rings: number;
  furthestRound?: number;
  stageLabel?: string;
  totalWins?: number;
  totalLosses?: number;
  roundResults: any[];
  slottedPlayers?: any[];
  squadByPos?: Record<string, any | null>;
  perks?: { id: string; tier: number }[];
  scheme?: { id: string; tier: number } | null;
  houseRule?: any;
  receipt?: string | null;
  completedAt: number;
}

const STORAGE_KEY = 'hd_dynasty_v1';
const RUNS_STORAGE_KEY = 'hd_dynasty_runs_v1';
const HINTS_STORAGE_KEY = 'hd_dynasty_hints_v1';

function loadDynastyRuns(): Record<string, SavedDynastyRun> {
  try {
    const raw = local.getItem(RUNS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveDynastyRun(dateKey: string, run: SavedDynastyRun) {
  try {
    const map = loadDynastyRuns();
    map[dateKey] = run;
    const keys = Object.keys(map).sort();
    if (keys.length > 35) {
      for (const k of keys.slice(0, keys.length - 35)) delete map[k];
    }
    local.setItem(RUNS_STORAGE_KEY, JSON.stringify(map));
  } catch {}
}

function loadStats(): SavedDynastyStats {
  try {
    const raw = local.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        streak: Number(parsed.streak) || 0,
        lastPlayedDate: String(parsed.lastPlayedDate || ''),
        bestRings: Number(parsed.bestRings) || 0,
        totalRings: Number(parsed.totalRings) || 0,
      };
    }
    const oldRaw = local.getItem('hd_gauntlet_v1');
    if (oldRaw) {
      const old = JSON.parse(oldRaw);
      return {
        streak: Number(old.streak) || 0,
        lastPlayedDate: String(old.lastPlayedDate || ''),
        bestRings: Number(old.titles || old.bestRound || 0),
        totalRings: Number(old.titles || 0),
      };
    }
  } catch {}
  return { streak: 0, lastPlayedDate: '', bestRings: 0, totalRings: 0 };
}

function saveStats(s: SavedDynastyStats) {
  try {
    local.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {}
}

function shortLastName(name?: string) {
  if (!name) return 'Open';
  const parts = String(name).trim().split(/\s+/);
  if (parts.length <= 1) return parts[0];
  if (/^(Jr\.?|Sr\.?|II|III|IV)$/i.test(parts[parts.length - 1]) && parts.length >= 2) {
    return `${parts[parts.length - 2]} ${parts[parts.length - 1]}`;
  }
  return parts[parts.length - 1];
}

function migrateSavedRunToLineup(run: SavedDynastyRun | null): (any | null)[] {
  if (!run) return [null, null, null, null, null];
  if (Array.isArray(run.slottedPlayers) && run.slottedPlayers.length === 5) {
    return run.slottedPlayers.map((p) => p || null);
  }
  if (run.squadByPos && typeof run.squadByPos === 'object') {
    const legacy = BOARD_POS_COLS.map((k) => run.squadByPos?.[k] || null);
    return legacy;
  }
  return [null, null, null, null, null];
}

export function DailyCapGame({ onBackHome: _onBackHome }: { onBackHome: () => void }) {
  useEffect(() => trackPlay('entry', 'dynasty'), []);
  const todayKey = useEasternDate();
  const clientId = useMemo(() => getOrCreateClientId(), []);
  const incoming = useMemo(() => readChallengeFromUrl<DynastyChallenge>(), []);
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const initialDateKey =
    incoming?.d && /^\d{4}-\d{2}-\d{2}$/.test(incoming.d) && incoming.d <= todayKey ? incoming.d : todayKey;

  const [selectedDateKey, setSelectedDateKey] = useState<string>(initialDateKey);
  const [mode, setMode] = useState<'daily' | 'random'>(() =>
    params.get('mode') === 'random' ? 'random' : 'daily'
  );
  const [practiceReplay, setPracticeReplay] = useState(false);
  const [seedNonce, setSeedNonce] = useState(0);
  const [activePosTab, setActivePosTab] = useState<PosKey>('PG');
  const [recapBoxTab, setRecapBoxTab] = useState<'user' | 'boss'>('user');
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [swapSourceIdx, setSwapSourceIdx] = useState<number | null>(null);
  const [pendingReplacePerkId, setPendingReplacePerkId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedChallenge, setCopiedChallenge] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rankedError, setRankedError] = useState<string | null>(null);
  const [rankedRevision, setRankedRevision] = useState(0);
  const [rankedReceipt, setRankedReceipt] = useState<string | null>(null);
  const [rankedAlreadyDone, setRankedAlreadyDone] = useState(false);
  const [showHints, setShowHints] = useState<boolean>(() => {
    try { return local.getItem(HINTS_STORAGE_KEY) === '1'; } catch { return false; }
  });
  const [stats, setStats] = useState<SavedDynastyStats>(() => loadStats());

  const toggleHints = () => {
    setShowHints((prev) => {
      const next = !prev;
      try { local.setItem(HINTS_STORAGE_KEY, next ? '1' : '0'); } catch {}
      return next;
    });
  };

  const effectiveDateKey = selectedDateKey;
  const challengeNum = useMemo(() => getDailyChallengeNumber(effectiveDateKey), [effectiveDateKey]);
  const archiveDates = useMemo(() => getRecentArchiveDates(todayKey, 30), [todayKey]);
  const isRankedDaily = mode === 'daily' && effectiveDateKey === todayKey && !practiceReplay && !rankedAlreadyDone;
  const seedKey = mode === 'daily' ? effectiveDateKey : `rand-${seedNonce}-${todayKey}`;
  const challenge = mode === 'daily' && !practiceReplay && incoming?.d === effectiveDateKey ? incoming : null;

  // Board & House Rule (deterministic client-side display; zero OVR/ratings exposed)
  const rawBoard = useMemo(() => getDynastyBoard(mode, seedKey), [mode, seedKey]);
  const displayBoard = useMemo(() => sanitizeBoardForClient(rawBoard), [rawBoard]);
  const rawBoardPlayers = useMemo(() => flattenBoardPlayers(rawBoard), [rawBoard]);
  const baseBoardIds = useMemo(() => rawBoardPlayers.map((p: any) => p.id), [rawBoardPlayers]);
  const boardPlayerMap = useMemo(() => {
    const m = new Map<string, any>();
    for (const p of rawBoardPlayers) m.set(p.id, p);
    return m;
  }, [rawBoardPlayers]);
  const localHouseRule = useMemo(() => getDailyHouseRule(seedKey), [seedKey]);

  const initialSavedRun = useMemo(
    () => (mode === 'daily' && effectiveDateKey === initialDateKey ? loadDynastyRuns()[initialDateKey] || null : null),
    []
  );
  const featuredPick = useMemo(() => {
    if (initialSavedRun || mode !== 'daily' || !params.has('pick')) return null;
    for (const tier of displayBoard) {
      const idx = tier.players.findIndex((p: any) => p.id === params.get('pick'));
      if (idx !== -1) return { player: { ...tier.players[idx], capCost: tier.cost }, pos: BOARD_POS_COLS[idx] };
    }
    return null;
  }, []);

  const [stage, setStage] = useState<Stage>(() => (initialSavedRun ? 'summary' : 'build'));
  const [round, setRound] = useState<number>(() =>
    initialSavedRun ? (initialSavedRun.furthestRound || Math.max(1, initialSavedRun.roundResults?.length || 1)) : 1
  );
  const [cap, setCap] = useState<number>(() => getStartingCapForRule(localHouseRule));
  const [momentum, setMomentum] = useState<number>(0);
  const [houseRule, setHouseRule] = useState<any>(() => initialSavedRun?.houseRule || localHouseRule);
  const [perks, setPerks] = useState<{ id: string; tier: number }[]>(() => initialSavedRun?.perks || []);
  const [scheme, setScheme] = useState<{ id: string; tier: number } | null>(() => initialSavedRun?.scheme || null);
  const [continuityMap, setContinuityMap] = useState<Record<string, number>>({});
  const [recruitedFas, setRecruitedFas] = useState<any[]>([]);
  const [previousOfferedFaIds, setPreviousOfferedFaIds] = useState<string[]>([]);
  const [slottedPlayers, setSlottedPlayers] = useState<(any | null)[]>(() => {
    if (initialSavedRun) return migrateSavedRunToLineup(initialSavedRun);
    if (featuredPick) return optimizeDynastySlots([featuredPick.player]);
    return [null, null, null, null, null];
  });
  const [bossOverride, setBossOverride] = useState<any | null>(null);
  const [activeSeries, setActiveSeries] = useState<any | null>(null);
  const [roundResults, setRoundResults] = useState<any[]>(() => initialSavedRun?.roundResults || []);
  const [offers, setOffers] = useState<any | null>(null);
  const [championBannerPending, setChampionBannerPending] = useState(false);
  const [totalWins, setTotalWins] = useState<number>(() =>
    initialSavedRun ? (initialSavedRun.totalWins ?? (initialSavedRun.roundResults || []).reduce((s, r) => s + (r.userWins || 0), 0)) : 0
  );
  const [totalLosses, setTotalLosses] = useState<number>(() =>
    initialSavedRun ? (initialSavedRun.totalLosses ?? (initialSavedRun.roundResults || []).reduce((s, r) => s + (r.bossWins || 0), 0)) : 0
  );
  const [furthestRound, setFurthestRound] = useState<number>(() =>
    initialSavedRun ? (initialSavedRun.furthestRound ?? Math.max(1, initialSavedRun.roundResults?.length || 1)) : 1
  );
  const [stageLabel, setStageLabel] = useState<string>(() =>
    initialSavedRun ? (initialSavedRun.stageLabel || getStageReachedLabel(initialSavedRun.furthestRound || Math.max(1, initialSavedRun.roundResults?.length || 1))) : 'First Round'
  );
  const [rings, setRings] = useState<number>(() =>
    initialSavedRun ? (initialSavedRun.rings || 0) : 0
  );

  // Sync localHouseRule on mode/date switch in practice
  useEffect(() => {
    if (!isRankedDaily && stage === 'build' && round === 1 && roundResults.length === 0) {
      setHouseRule(localHouseRule);
      setCap(getStartingCapForRule(localHouseRule));
    }
  }, [isRankedDaily, localHouseRule, stage, round, roundResults.length]);

  const draftWireTier = getPerkTier(perks, 'draft-wire');

  const resolveDisplayPlayer = useCallback(
    (id: string) => {
      const fromBoard = boardPlayerMap.get(id);
      if (fromBoard) return sanitizePlayerForClient({ ...fromBoard, capCost: fromBoard.capCost });
      const fromFa = recruitedFas.find((f) => f.id === id);
      if (fromFa) return sanitizePlayerForClient(fromFa);
      const raw = getDynastyPlayerById(id);
      return raw ? sanitizePlayerForClient({ ...raw, capCost: 5 }) : null;
    },
    [boardPlayerMap, recruitedFas]
  );

  const hydrateFromAttempt = useCallback(
    (attempt: any, opts?: { showRecapOnFinish?: boolean }) => {
      if (!attempt) return;
      setRankedRevision(attempt.revision);
      setRound(attempt.round);
      setFurthestRound(attempt.furthestRound || attempt.round);
      setStageLabel(attempt.stageLabel || getStageReachedLabel(attempt.furthestRound || attempt.round));
      setRings(attempt.rings || 0);
      setCap(attempt.cap);
      setMomentum(attempt.momentum || 0);
      if (attempt.houseRule) setHouseRule(attempt.houseRule);
      setPerks(attempt.perks || []);
      setScheme(attempt.scheme || null);
      setContinuityMap(attempt.continuityMap || {});
      setRecruitedFas(attempt.recruitedFas || []);
      setBossOverride(attempt.boss || null);
      setActiveSeries(attempt.activeSeries || null);
      setRoundResults(attempt.roundResults || []);
      setOffers(attempt.offers || null);
      setChampionBannerPending(Boolean(attempt.championBannerPending));
      setTotalWins(attempt.totalWins || 0);
      setTotalLosses(attempt.totalLosses || 0);
      setRankedReceipt(attempt.receipt || null);

      // Reconstruct slotted players from server IDs + base board / recruited FAs
      if (Array.isArray(attempt.lastLineupIds) && attempt.lastLineupIds.length === 5) {
        const mapped = attempt.lastLineupIds.map((id: string) => {
          const fromBoard = rawBoardPlayers.find((p: any) => p.id === id);
          if (fromBoard) return sanitizePlayerForClient(fromBoard);
          const fromFa = (attempt.recruitedFas || []).find((f: any) => f.id === id);
          if (fromFa) return sanitizePlayerForClient(fromFa);
          const raw = getDynastyPlayerById(id);
          return raw ? sanitizePlayerForClient({ ...raw, capCost: 5 }) : null;
        });
        setSlottedPlayers(mapped);
      }

      if (attempt.status === 'complete') {
        const saved = loadDynastyRuns()[todayKey];
        if (!saved || saved.version !== 2) {
          saveDynastyRun(todayKey, {
            version: 2,
            rings: attempt.rings || 0,
            furthestRound: attempt.furthestRound || 1,
            stageLabel: attempt.stageLabel || getStageReachedLabel(attempt.furthestRound || 1),
            totalWins: attempt.totalWins || 0,
            totalLosses: attempt.totalLosses || 0,
            roundResults: attempt.roundResults || [],
            slottedPlayers: (attempt.lastLineupIds || []).map((id: string) => {
              const b = rawBoardPlayers.find((p: any) => p.id === id);
              const f = (attempt.recruitedFas || []).find((x: any) => x.id === id);
              return sanitizePlayerForClient(b || f || getDynastyPlayerById(id));
            }),
            perks: attempt.perks || [],
            scheme: attempt.scheme || null,
            houseRule: attempt.houseRule,
            receipt: attempt.receipt || null,
            completedAt: Date.now(),
          });
          if (!saved) {
            const prev = loadStats();
            const updated: SavedDynastyStats = {
              streak: nextDailyStreak(prev.streak, prev.lastPlayedDate, todayKey),
              lastPlayedDate: todayKey,
              bestRings: Math.max(prev.bestRings || 0, attempt.rings || 0),
              totalRings: (prev.totalRings || 0) + (attempt.rings || 0),
            };
            saveStats(updated);
            setStats(updated);
          }
        }
        if (opts?.showRecapOnFinish && attempt.activeSeries) {
          setRecapBoxTab('user');
          setStage('series-recap');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        } else {
          setStage('summary');
        }
      } else if (opts?.showRecapOnFinish && attempt.status === 'offseason' && attempt.activeSeries) {
        setRecapBoxTab('user');
        setStage('series-recap');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        setStage(attempt.status as Stage);
      }
    },
    [rawBoardPlayers, todayKey]
  );

  // Resume/check today's server-authoritative ranked Dynasty run on load
  useEffect(() => {
    if (mode !== 'daily' || effectiveDateKey !== todayKey || practiceReplay) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/dynasty/attempt', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'sync', dateKey: todayKey, clientId }),
        });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && data.ok && data.attempt) {
          if (data.attempt.alreadyCompleted) {
            setRankedAlreadyDone(true);
          }
          hydrateFromAttempt(data.attempt);
        }
      } catch {
        // Offline / local fallback handled transparently on submit
      }
    })();
    return () => { cancelled = true; };
  }, [mode, effectiveDateKey, practiceReplay, todayKey, clientId, hydrateFromAttempt]);

  const callRankedApi = async (payload: Record<string, any>) => {
    setBusy(true);
    setRankedError(null);
    try {
      const res = await fetch('/api/dynasty/attempt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dateKey: todayKey, clientId, ...payload }),
      });
      const json = await res.json();
      if (json.stale && json.attempt) {
        hydrateFromAttempt(json.attempt);
        setRankedError('Synced to the latest state of your ranked run.');
        return null;
      }
      if (!res.ok || !json.ok) {
        setRankedError(json.error || 'Could not reach ranked server — retry or play practice.');
        return null;
      }
      return json.attempt;
    } catch {
      setRankedError('Network hiccup — retry or switch to Random Practice.');
      return null;
    } finally {
      setBusy(false);
    }
  };

  // Current boss (server sanitized in ranked, local sanitized in practice)
  const localBossRaw = useMemo(() => {
    const excludeIds = slottedPlayers.filter(Boolean).map((p: any) => p.id);
    return buildDynastyV2Boss(round, seedKey, {
      excludeIds: round === 1 ? [] : excludeIds,
      baseBoardPlayers: round === 1 ? rawBoardPlayers : null,
    });
  }, [round, seedKey, rawBoardPlayers, slottedPlayers]);
  const displayBoss = bossOverride || sanitizeBossForClient(localBossRaw);

  const selectedIds = useMemo(
    () => new Set(slottedPlayers.filter(Boolean).map((p: any) => p.id)),
    [slottedPlayers]
  );
  const filledPlayers = useMemo(() => slottedPlayers.filter(Boolean), [slottedPlayers]);
  const spent = useMemo(
    () => filledPlayers.reduce((s, p) => s + (p.capCost || 0), 0),
    [filledPlayers]
  );
  const cashLeft = cap - spent;
  const filledCount = filledPlayers.length;

  // Toggle player in sticky dock with 5!=120 optimal auto-assignment
  const togglePlayer = (player: any, cost: number) => {
    if (busy) return;
    trackPlay('first_action', 'dynasty');
    setSwapSourceIdx(null);
    const exists = selectedIds.has(player.id);
    if (exists) {
      const remaining = filledPlayers.filter((p) => p.id !== player.id);
      setSlottedPlayers(optimizeDynastySlots(remaining, { draftWireTier }));
      return;
    }
    if (filledCount >= 5) return;
    if (spent + cost > cap) return;
    const raw = getDynastyPlayerById(player.id);
    const full = raw ? { ...raw, capCost: cost } : { ...player, capCost: cost };
    const next = [...filledPlayers.map((p) => getDynastyPlayerById(p.id) ? { ...getDynastyPlayerById(p.id), capCost: p.capCost } : p), full];
    setSlottedPlayers(optimizeDynastySlots(next, { draftWireTier }).map((p) => p ? sanitizePlayerForClient(p) : null));
  };

  const handleSlotClick = (slotIdx: number) => {
    if (swapSourceIdx === null) {
      if (slottedPlayers[slotIdx]) setSwapSourceIdx(slotIdx);
      return;
    }
    if (swapSourceIdx === slotIdx) {
      setSwapSourceIdx(null);
      return;
    }
    setSlottedPlayers((prev) => {
      const next = [...prev];
      const tmp = next[swapSourceIdx];
      next[swapSourceIdx] = next[slotIdx];
      next[slotIdx] = tmp;
      return next;
    });
    setSwapSourceIdx(null);
  };

  const localParamsForCurrentState = () => {
    const rawSlots = slottedPlayers.map((p) => {
      if (!p) return null;
      const full = getDynastyPlayerById(p.id);
      return full ? { ...full, capCost: p.capCost } : p;
    });
    return {
      slottedPlayers: rawSlots,
      boss: localBossRaw,
      perks,
      scheme,
      continuityMap,
      momentum,
      houseRuleId: houseRule?.id || 'hand-checking',
    };
  };

  const completeLocalRoundOutcome = (finishedSeries: any) => {
    const meta = getRoundMeta(round);
    const roundSummary = {
      round,
      act: meta.act,
      stage: meta.stage,
      bossName: finishedSeries.bossName,
      archetypeId: finishedSeries.archetypeId,
      userWins: finishedSeries.userWins,
      bossWins: finishedSeries.bossWins,
      won: Boolean(finishedSeries.won),
      adjustment: finishedSeries.adjustment || null,
      clutchCall: finishedSeries.clutchCall || null,
    };
    const nextResults = [...roundResults, roundSummary];
    const nextWins = totalWins + finishedSeries.userWins;
    const nextLosses = totalLosses + finishedSeries.bossWins;
    const nextFurthest = Math.max(furthestRound, round);
    setRoundResults(nextResults);
    setTotalWins(nextWins);
    setTotalLosses(nextLosses);
    setFurthestRound(nextFurthest);
    setActiveSeries(finishedSeries);

    if (!finishedSeries.won) {
      const label = getStageReachedLabel(round);
      setStageLabel(label);
      setRecapBoxTab('user');
      setStage('series-recap');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      trackPlay('completed', 'dynasty');
      if (mode === 'daily' && !practiceReplay && !loadDynastyRuns()[effectiveDateKey]) {
        saveDynastyRun(effectiveDateKey, {
          version: 2,
          rings,
          furthestRound: nextFurthest,
          stageLabel: label,
          totalWins: nextWins,
          totalLosses: nextLosses,
          roundResults: nextResults,
          slottedPlayers,
          perks,
          scheme,
          houseRule,
          completedAt: Date.now(),
        });
        if (effectiveDateKey === todayKey) {
          const prev = loadStats();
          const updated: SavedDynastyStats = {
            streak: nextDailyStreak(prev.streak, prev.lastPlayedDate, todayKey),
            lastPlayedDate: todayKey,
            bestRings: Math.max(prev.bestRings || 0, rings),
            totalRings: (prev.totalRings || 0) + rings,
          };
          saveStats(updated);
          setStats(updated);
        }
      }
      return;
    }

    // Won!
    const nextRings = meta.awardsRing ? rings + 1 : rings;
    setRings(nextRings);
    if (round === 4) setChampionBannerPending(true);

    const reward = getCapRewardForWin(round, houseRule);
    if (cap < MAX_CAP_LIMIT) {
      const nextCap = Math.min(MAX_CAP_LIMIT, cap + reward);
      const overflow = cap + reward - nextCap;
      setCap(nextCap);
      if (overflow > 0) setMomentum((m) => Math.min(MAX_MOMENTUM, Number((m + 0.5).toFixed(2))));
    } else {
      setMomentum((m) => Math.min(MAX_MOMENTUM, Number((m + 0.5).toFixed(2))));
    }

    const nextCont = updateContinuityAfterRound(continuityMap, slottedPlayers, getMaxContinuityStacks(perks));
    setContinuityMap(nextCont);

    const nextRound = round + 1;
    const nextBossRaw = buildDynastyV2Boss(nextRound, seedKey, {
      excludeIds: slottedPlayers.filter(Boolean).map((p: any) => p.id),
    });
    const nextOffersRaw = buildOffseasonOffers({
      nextRound,
      seedKey,
      nextBoss: nextBossRaw,
      baseBoardIds,
      recruitedFaIds: recruitedFas.map((f) => f.id),
      previousOfferedFaIds: previousOfferedFaIds,
      heldPerks: perks,
      heldScheme: scheme,
    });
    setPreviousOfferedFaIds((prev) => [...prev, ...nextOffersRaw.faOffers.map((f: any) => f.id)]);
    setRound(nextRound);
    setOffers({
      nextRound,
      pickedPerk: false,
      pickedFa: false,
      perkOffers: nextOffersRaw.perkOffers,
      faOffers: nextOffersRaw.faOffers.map((f: any) => sanitizePlayerForClient(f)),
    });
    setRecapBoxTab('user');
    setStage('series-recap');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Beat 1: Submit Lineup & Sim Games 1-2
  const handleSubmitLineup = async () => {
    if (filledCount !== 5 || spent > cap || busy) return;
    const lineupIds = slottedPlayers.map((p: any) => p.id);
    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (isRankedDaily) {
      let rev = rankedRevision;
      if (rev === 0 && round === 1 && roundResults.length === 0) {
        const started = await callRankedApi({ type: 'start' });
        if (!started) return;
        rev = started.revision;
      }
      const nextAttempt = await callRankedApi({ type: 'submit-lineup', revision: rev, lineupIds });
      if (nextAttempt) hydrateFromAttempt(nextAttempt);
      return;
    }

    const rng = createSeededRng(`hoopduel:dynasty:v2:${seedKey}:local:r${round}:b1:${lineupIds.join(',')}`);
    const b1 = simulateSeriesBeat1(localParamsForCurrentState(), rng);
    setActiveSeries(b1);
    setStage('games12');
    setChampionBannerPending(false);
  };

  // Beat 2: Choose Mid-Series Adjustment -> Sim Games 3-5 (+G6 if up 3-2)
  const handleChooseAdjustment = async (adjustmentId: string) => {
    if (busy || !activeSeries) return;
    if (isRankedDaily) {
      const nextAttempt = await callRankedApi({ type: 'choose-adjustment', revision: rankedRevision, adjustmentId });
      if (nextAttempt) hydrateFromAttempt(nextAttempt, { showRecapOnFinish: true });
      return;
    }
    const rng = createSeededRng(`hoopduel:dynasty:v2:${seedKey}:local:r${round}:b2:${adjustmentId}`);
    const b2 = simulateSeriesBeat2(activeSeries, localParamsForCurrentState(), adjustmentId, rng);
    if (b2.status === 'finished') {
      completeLocalRoundOutcome(b2);
    } else {
      setActiveSeries(b2);
      setStage('clutch');
    }
  };

  // Beat 3: Choose Clutch Call -> Resolve Game 6/7
  const handleChooseClutch = async (clutchCallId: string) => {
    if (busy || !activeSeries) return;
    if (isRankedDaily) {
      const nextAttempt = await callRankedApi({ type: 'choose-clutch', revision: rankedRevision, clutchCallId });
      if (nextAttempt) hydrateFromAttempt(nextAttempt, { showRecapOnFinish: true });
      return;
    }
    const rng = createSeededRng(`hoopduel:dynasty:v2:${seedKey}:local:r${round}:b3:${clutchCallId}`);
    const b3 = simulateSeriesBeat3(activeSeries, localParamsForCurrentState(), clutchCallId, rng);
    completeLocalRoundOutcome(b3);
  };

  // Offseason: Pick Perk / Scheme
  const handlePickPerkOffer = async (offer: any, replacePerkId?: string | null) => {
    if (busy || !offers || offers.pickedPerk) return;
    if (offer.kind === 'perk' && !offer.isUpgrade && perks.length >= MAX_HELD_PERKS && !replacePerkId) {
      setPendingReplacePerkId(offer.id);
      return;
    }
    setPendingReplacePerkId(null);

    if (isRankedDaily) {
      const nextAttempt = await callRankedApi({
        type: 'offseason-select',
        revision: rankedRevision,
        perkId: offer.id,
        replacePerkId: replacePerkId || undefined,
      });
      if (nextAttempt) hydrateFromAttempt(nextAttempt);
      return;
    }

    if (offer.kind === 'perk') {
      if (offer.isUpgrade) {
        setPerks((prev) => prev.map((p) => (p.id === offer.id ? { ...p, tier: 2 } : p)));
      } else if (perks.length < MAX_HELD_PERKS) {
        setPerks((prev) => [...prev, { id: offer.id, tier: 1 }]);
      } else if (replacePerkId) {
        setPerks((prev) => prev.map((p) => (p.id === replacePerkId ? { id: offer.id, tier: 1 } : p)));
      }
      if (offer.id === 'cap-spike') {
        const bonusCap = offer.isUpgrade ? 1 : 2;
        if (cap < MAX_CAP_LIMIT) {
          const nextCap = Math.min(MAX_CAP_LIMIT, cap + bonusCap);
          const overflow = cap + bonusCap - nextCap;
          setCap(nextCap);
          if (overflow > 0) setMomentum((m) => Math.min(MAX_MOMENTUM, Number((m + 0.5).toFixed(2))));
        } else {
          setMomentum((m) => Math.min(MAX_MOMENTUM, Number((m + 0.5).toFixed(2))));
        }
      }
    } else {
      setScheme({ id: offer.id, tier: offer.tier });
    }
    setOffers((prev: any) => ({ ...prev, pickedPerk: true }));
  };

  // Offseason: Recruit 1 Seeded Free Agent
  const handlePickFa = async (fa: any) => {
    if (busy || !offers || offers.pickedFa) return;
    if (isRankedDaily) {
      const nextAttempt = await callRankedApi({ type: 'offseason-select', revision: rankedRevision, faId: fa.id });
      if (nextAttempt) hydrateFromAttempt(nextAttempt);
      return;
    }
    setRecruitedFas((prev) => (prev.some((x) => x.id === fa.id) ? prev : [...prev, fa]));
    setOffers((prev: any) => ({ ...prev, pickedFa: true }));
  };

  const resetRun = (nextMode: 'daily' | 'random', opts?: { dateKey?: string; forceFresh?: boolean }) => {
    const targetDate = opts?.dateKey || selectedDateKey;
    if (nextMode === 'daily') setSelectedDateKey(targetDate);
    setMode(nextMode);
    setPracticeReplay(nextMode === 'daily' && Boolean(opts?.forceFresh));
    setSeedNonce((n) => n + 1);
    setActivePosTab('PG');
    setSwapSourceIdx(null);
    setPendingReplacePerkId(null);
    setRankedError(null);
    setCopied(false);
    setCopiedChallenge(false);
    setBossOverride(null);
    setActiveSeries(null);
    setOffers(null);
    setChampionBannerPending(false);

    if (nextMode === 'daily' && !opts?.forceFresh) {
      const saved = loadDynastyRuns()[targetDate];
      if (saved?.roundResults?.length) {
        setRound(saved.furthestRound || saved.roundResults.length);
        setFurthestRound(saved.furthestRound || saved.roundResults.length);
        setStageLabel(saved.stageLabel || getStageReachedLabel(saved.furthestRound || saved.roundResults.length));
        setRings(saved.rings || 0);
        setRoundResults(saved.roundResults);
        setSlottedPlayers(migrateSavedRunToLineup(saved));
        setPerks(saved.perks || []);
        setScheme(saved.scheme || null);
        setHouseRule(saved.houseRule || getDailyHouseRule(targetDate));
        setTotalWins(saved.totalWins ?? saved.roundResults.reduce((s, r) => s + (r.userWins || 0), 0));
        setTotalLosses(saved.totalLosses ?? saved.roundResults.reduce((s, r) => s + (r.bossWins || 0), 0));
        setStage('summary');
        return;
      }
    }

    const nextSeed = nextMode === 'daily' ? targetDate : `rand-${seedNonce + 1}-${todayKey}`;
    const nextRule = getDailyHouseRule(nextSeed);
    setHouseRule(nextRule);
    setCap(getStartingCapForRule(nextRule));
    setMomentum(0);
    setPerks([]);
    setScheme(null);
    setContinuityMap({});
    setRecruitedFas([]);
    setPreviousOfferedFaIds([]);
    setSlottedPlayers([null, null, null, null, null]);
    setRound(1);
    setFurthestRound(1);
    setStageLabel('First Round');
    setRings(0);
    setRoundResults([]);
    setTotalWins(0);
    setTotalLosses(0);
    setStage('build');
  };

  const buildCurrentChallengeUrl = () => {
    const myName = (() => {
      try { return local.getItem('cc_name') || 'Hooper'; } catch { return 'Hooper'; }
    })();
    const payload: DynastyChallenge = {
      n: myName.trim().slice(0, 20) || 'Hooper',
      d: effectiveDateKey,
      r: rings,
      w: totalWins,
      l: totalLosses,
    };
    return buildChallengeUrl('/daily', payload);
  };

  const copyShare = async () => {
    const text = buildDynastyV2ShareText({
      mode,
      challengeNum,
      rings,
      furthestRound,
      stageLabel,
      totalWins,
      totalLosses,
      roundResults,
      perks,
      scheme,
      houseRule,
      challengeUrl: mode === 'daily' && !practiceReplay ? buildCurrentChallengeUrl() : new URL('/daily?mode=random', location.origin).href,
    });
    if (!await copyText(text)) return;
    trackPlay('share', 'dynasty');
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const copyChallengeLink = async () => {
    if (!await copyText(buildCurrentChallengeUrl())) return;
    setCopiedChallenge(true);
    setTimeout(() => setCopiedChallenge(false), 2000);
  };

  const myLeaderboardSubmission = useMemo(() => {
    if (stage !== 'summary' || mode !== 'daily' || effectiveDateKey !== todayKey || practiceReplay) return null;
    if (!rankedReceipt && !rankedAlreadyDone) return null;
    return {
      score: rings,
      tiebreaker: furthestRound * 10000 + totalWins,
      meta: {
        gamesRecord: `${totalWins}-${totalLosses}`,
        furthestRound,
        stageLabel,
        rings,
        version: 2,
      },
    };
  }, [stage, mode, effectiveDateKey, todayKey, practiceReplay, rankedReceipt, rankedAlreadyDone, rings, furthestRound, totalWins, totalLosses, stageLabel]);

  const perkIconsList = useMemo(() => {
    const icons = perks.map((p) => `${getModifierMeta(p.id)?.icon || ''}${p.tier >= 2 ? '²' : ''}`).filter(Boolean);
    if (scheme) icons.push(`${getModifierMeta(scheme.id)?.icon || ''}${scheme.tier >= 2 ? '²' : ''}`);
    return icons;
  }, [perks, scheme]);

  const canSubmitOffseason = stage === 'offseason' ? Boolean(offers?.pickedPerk && offers?.pickedFa) : true;
  const showDock = stage === 'build' || stage === 'offseason';

  const renderPlayerCard = (player: any, cost: number) => {
    const isSelected = selectedIds.has(player.id);
    const affordable = isSelected || (filledCount < 5 && spent + cost <= cap);
    const dual = getDualPosLabel(player);
    const cont = continuityMap[player.id] || 0;
    return (
      <button
        key={player.id}
        type="button"
        className="dy-card"
        aria-pressed={isSelected}
        disabled={!affordable || busy}
        onClick={() => togglePlayer(player, cost)}
      >
        <PlayerAvatar player={player} size="sm" />
        <span className="dy-card-info">
          <span className="dy-card-name">{player.name}</span>
          <span className="dy-card-meta">
            <span>{player.team}</span>
            {dual && <span className="dy-dual-pill">{dual}</span>}
            {cont > 0 && <span className="dy-continuity">🔥{cont}</span>}
          </span>
        </span>
        <span className="dy-price">${cost}{isSelected ? ' ✓' : ''}</span>
      </button>
    );
  };

  const renderBossScout = (boss: any) => {
    if (!boss) return null;
    const meta = getRoundMeta(boss.round || round);
    return (
      <section className="dy-boss-scout" aria-label="Opponent lineup">
        <div className="dy-boss-top">
          <div>
            <span className="dy-eyebrow">
              Act {meta.act === 1 ? 'I' : 'II'} · Round {boss.round || round} · {boss.stage}
            </span>
            <h2 className="dy-boss-name">{boss.name}</h2>
          </div>
          <div className="dy-boss-actions">
            {showHints && <span className="dy-arch-pill">{boss.archetypeName}</span>}
            <button
              type="button"
              className="dy-hint-toggle"
              aria-pressed={showHints}
              onClick={toggleHints}
            >
              {showHints ? 'Hide hints' : 'Show hints'}
            </button>
          </div>
        </div>
        {showHints && (
          <div className="dy-boss-hint">
            <div><strong>Threat:</strong> {boss.ruleDesc}</div>
            <div><strong>Counter:</strong> {boss.weakness}</div>
          </div>
        )}
        {Array.isArray(boss.squad) && boss.squad.length > 0 && (
          <div className="dy-boss-roster">
            {boss.squad.map((bp: any) => (
              <span key={bp.id} className="dy-boss-mini">
                <b>{bp.slotPos || bp.primaryPos}</b>
                {bp.name}
              </span>
            ))}
          </div>
        )}
      </section>
    );
  };

  const renderBoardAndFaShelf = () => (
    <>
      {recruitedFas.length > 0 && (
        <section className="dy-fa-shelf" aria-label="Recruited free agents">
          <div className="dy-eyebrow">Free Agent Shelf ({recruitedFas.length})</div>
          <div className="dy-fa-shelf-grid">
            {recruitedFas.map((fa) => renderPlayerCard(fa, fa.capCost ?? 5))}
          </div>
        </section>
      )}

      <div className="dy-board-mobile">
        <div className="dy-pos-tabs" role="tablist" aria-label="Board positions">
          {BOARD_POS_COLS.map((pos) => (
            <button
              key={pos}
              type="button"
              role="tab"
              className="dy-pos-tab"
              aria-pressed={activePosTab === pos}
              onClick={() => setActivePosTab(pos)}
            >
              {pos}
            </button>
          ))}
        </div>
        <div className="dy-card-col">
          {displayBoard.map((tier: any) => {
            const p = tier.players[BOARD_POS_COLS.indexOf(activePosTab)];
            return p ? renderPlayerCard(p, tier.cost) : null;
          })}
        </div>
      </div>

      <div className="dy-board-desktop" aria-label="5 by 5 player board">
        {BOARD_POS_COLS.map((pos, colIdx) => (
          <div key={pos} className="dy-card-col">
            <div className="dy-col-head">{pos}</div>
            {displayBoard.map((tier: any) => {
              const p = tier.players[colIdx];
              return p ? renderPlayerCard(p, tier.cost) : null;
            })}
          </div>
        ))}
      </div>
    </>
  );

  const rawSlottedForPerkCheck = slottedPlayers
    .filter(Boolean)
    .map((p: any) => getDynastyPlayerById(p.id) || p);

  return (
    <main className="dy-shell">
      <div className="dy-wrap">
        {/* Header */}
        <header className="dy-header">
          <div>
            <p className="dy-eyebrow">
              {mode === 'random'
                ? 'Random Practice'
                : practiceReplay || effectiveDateKey !== todayKey
                ? `Practice · #${challengeNum}`
                : `Ranked Daily · #${challengeNum}`}
              {daysBetween(stats.lastPlayedDate, todayKey) <= 1 && stats.streak > 0
                ? ` · ${stats.streak}-day streak`
                : ''}
            </p>
            <h1>$15 Dynasty</h1>
          </div>
          <div className="dy-tools">
            <button
              type="button"
              className={`dy-tool-btn ${mode === 'daily' && effectiveDateKey === todayKey && !practiceReplay ? 'is-active' : ''}`}
              onClick={() => resetRun('daily', { dateKey: todayKey })}
            >
              Today
            </button>
            <button
              type="button"
              className={`dy-tool-btn ${mode === 'random' ? 'is-active' : ''}`}
              onClick={() => resetRun('random')}
            >
              Random
            </button>
            {mode === 'daily' && archiveDates.length > 1 && (
              <select
                aria-label="Daily dynasty archive"
                value={selectedDateKey}
                className="dy-tool-btn"
                onChange={(e) => resetRun('daily', { dateKey: e.target.value })}
              >
                {archiveDates.map((d) => (
                  <option key={d.dateKey} value={d.dateKey}>{d.label}</option>
                ))}
              </select>
            )}
          </div>
        </header>

        {practiceReplay && (
          <div className="dy-notice">
            <span>Practice run — today’s ranked run is already locked in.</span>
          </div>
        )}
        {rankedError && (
          <div className="dy-notice dy-notice-err" role="alert">
            <span>{rankedError}</span>
            <button type="button" className="dy-tool-btn" onClick={() => setRankedError(null)}>Dismiss</button>
          </div>
        )}
        {challenge && stage !== 'summary' && (
          <div className="dy-notice">
            <span>
              <Swords className="mr-1.5 inline h-3.5 w-3.5" />
              Challenge from <strong>{challenge.n}</strong>: beat{' '}
              <strong className="font-mono-num">{challenge.r} {challenge.r === 1 ? 'Ring' : 'Rings'}</strong> ({challenge.w}–{challenge.l})
            </span>
            <span className="font-mono-num">You: {rings}</span>
          </div>
        )}

        {/* Daily House Rule + Act I / II Progress */}
        {stage !== 'summary' && (
          <div className="dy-meta-grid">
            <div className="dy-rule-banner">
              <div className="dy-rule-title">
                <span className="dy-rule-pill">
                  {mode === 'daily' ? "Today's Rule · All Rounds" : 'Run Rule · All Rounds'}
                </span>
                <span>{houseRule?.name}</span>
              </div>
              <p className="dy-rule-desc">{houseRule?.desc}</p>
            </div>
            <div className="dy-act-bar">
              <div className="dy-eyebrow">
                {round <= 4 ? 'Act I · Championship Run' : `Act II · Title Defense #${round - 4}`}
                {rings > 0 ? ` · 🏆 ${rings} ${rings === 1 ? 'Ring' : 'Rings'}` : ''}
                {momentum > 0 ? ` · +${momentum.toFixed(2)} Momentum` : ''}
              </div>
              <div className="dy-act-steps">
                {[1, 2, 3, 4].map((r) => {
                  const res = roundResults.find((x) => x.round === r);
                  const cls = res?.won ? (r === 4 ? 'is-ring' : 'is-won') : round === r ? 'is-current' : '';
                  return (
                    <span key={r} className={`dy-act-chip ${cls}`}>
                      {r === 4 ? 'Finals 🏆' : `R${r}`}
                    </span>
                  );
                })}
                {round >= 5 && (
                  <span className="dy-act-chip is-ring">
                    R{round} Defense
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Championship Victory Banner (Won R4 -> Ring #1) */}
        {championBannerPending && stage === 'offseason' && (
          <section className="dy-champ-banner" aria-label="Act I Championship Won">
            <Trophy className="h-9 w-9 text-[var(--accent-gold)]" />
            <h2>Ring #1 · NBA Champions</h2>
            <p className="text-sm text-[var(--text-secondary)]">
              Act I cleared. Copy your Finals result or step into endless Title Defense.
            </p>
            <div className="flex flex-wrap justify-center gap-2.5 pt-1">
              <button type="button" className="eb-btn eb-btn-secondary" onClick={copyShare}>
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied ? 'Copied' : 'Share Ring #1'}
              </button>
              <button
                type="button"
                className="eb-btn eb-btn-primary"
                onClick={async () => {
                  if (isRankedDaily) {
                    const next = await callRankedApi({ type: 'offseason-select', revision: rankedRevision, dismissBanner: true });
                    if (next) hydrateFromAttempt(next);
                  } else {
                    setChampionBannerPending(false);
                  }
                }}
              >
                Defend Your Title <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </section>
        )}

        {/* STAGE 1: BUILD BOARD (R1) */}
        {stage === 'build' && (
          <>
            {renderBossScout(displayBoss)}
            {renderBoardAndFaShelf()}
            {mode === 'daily' && !practiceReplay && (
              <div>
                <button
                  type="button"
                  className="dy-tool-btn"
                  aria-expanded={showLeaderboard}
                  onClick={() => setShowLeaderboard((v) => !v)}
                >
                  Daily standings
                </button>
                {showLeaderboard && <div className="mt-2"><DailyLeaderboardPanel mode="dynasty" dateKey={effectiveDateKey} compact /></div>}
              </div>
            )}
          </>
        )}

        {/* STAGE 2: BEST-OF-7 BEAT 1 (GAMES 1-2 DIAGNOSTIC + MID-SERIES ADJUSTMENT) */}
        {stage === 'games12' && activeSeries && (
          <section className="dy-series-card" aria-label="Games 1 and 2 diagnostic">
            <div className="dy-scoreboard">
              <div>
                <div className="dy-eyebrow">
                  <Shield className="mr-1 inline h-3.5 w-3.5" />
                  Round {activeSeries.round} · {activeSeries.stage} · Best of 7
                </div>
                <h2 className="font-display text-3xl font-extrabold uppercase sm:text-4xl">
                  Your Five <span className="text-[var(--text-tertiary)]">vs</span> {activeSeries.bossName}
                </h2>
              </div>
              <div className="dy-score-digits">
                <span className="text-[var(--accent-success)]">{activeSeries.userWins}</span>
                <span className="mx-2 text-[var(--text-tertiary)]">–</span>
                <span className="text-[var(--accent-led-red)]">{activeSeries.bossWins}</span>
              </div>
            </div>

            <div className="space-y-2">
              {activeSeries.games.map((g: any) => (
                <div key={g.game} className={`dy-game-row ${g.userWon ? 'is-win' : 'is-loss'}`}>
                  <span className="font-mono-num font-semibold">
                    G{g.game}{g.ot ? ' OT' : ''} · {g.userScore}–{g.bossScore}
                  </span>
                  <span className="text-[var(--text-secondary)]">{g.highlight}</span>
                  <span className="font-mono-num text-xs font-bold">{g.userWon ? 'WIN' : 'LOSS'}</span>
                </div>
              ))}
            </div>

            <div className="dy-diagnostic">
              <div className="dy-eyebrow">Games 1–2 Series Diagnostic</div>
              <p>{activeSeries.diagnostic}</p>
            </div>

            <div>
              <div className="dy-eyebrow mb-2">Mid-Series Coaching Adjustment (Games 3–7)</div>
              <div className="dy-adj-grid">
                {MID_SERIES_ADJUSTMENTS.map((adj: any) => (
                  <button
                    key={adj.id}
                    type="button"
                    disabled={busy}
                    className="dy-choice-card"
                    onClick={() => handleChooseAdjustment(adj.id)}
                  >
                    <strong>{adj.name}</strong>
                    <span className="dy-choice-up">+ {adj.upside}</span>
                    <span className="dy-choice-risk">− {adj.risk}</span>
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* STAGE 3: CLUTCH CALL (GAME 6 ELIMINATION OR GAME 7) */}
        {stage === 'clutch' && activeSeries && (
          <section className="dy-series-card" aria-label="Clutch call">
            <div className="dy-scoreboard">
              <div>
                <div className="dy-eyebrow">
                  {activeSeries.clutchContext === 'game7' ? 'Winner-Take-All Game 7' : 'Facing Elimination · Game 6'}
                </div>
                <h2 className="font-display text-3xl font-extrabold uppercase sm:text-4xl">
                  Make Your Clutch Call
                </h2>
              </div>
              <div className="dy-score-digits">
                <span className="text-[var(--accent-success)]">{activeSeries.userWins}</span>
                <span className="mx-2 text-[var(--text-tertiary)]">–</span>
                <span className="text-[var(--accent-led-red)]">{activeSeries.bossWins}</span>
              </div>
            </div>

            <div className="space-y-2">
              {activeSeries.games.map((g: any) => (
                <div key={g.game} className={`dy-game-row ${g.userWon ? 'is-win' : 'is-loss'}`}>
                  <span className="font-mono-num font-semibold">
                    G{g.game}{g.ot ? ' OT' : ''} · {g.userScore}–{g.bossScore}
                  </span>
                  <span className="text-[var(--text-secondary)]">{g.highlight}</span>
                  <span className="font-mono-num text-xs font-bold">{g.userWon ? 'WIN' : 'LOSS'}</span>
                </div>
              ))}
            </div>

            <div className="dy-clutch-grid">
              {CLUTCH_CALLS.map((call: any) => (
                <button
                  key={call.id}
                  type="button"
                  disabled={busy}
                  className="dy-choice-card"
                  onClick={() => handleChooseClutch(call.id)}
                >
                  <strong>{call.name}</strong>
                  <span className="dy-choice-risk">{call.desc}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* STAGE 3.5: POST-SERIES RECAP & AVERAGE BOX SCORE */}
        {stage === 'series-recap' && activeSeries && (() => {
          const box = activeSeries.seriesBox;
          const adjLabel = activeSeries.adjustment
            ? MID_SERIES_ADJUSTMENTS.find((a: any) => a.id === activeSeries.adjustment)?.name
            : null;
          const clutchLabel = activeSeries.clutchCall
            ? CLUTCH_CALLS.find((c: any) => c.id === activeSeries.clutchCall)?.name
            : null;
          const activeRows = box ? (recapBoxTab === 'user' ? box.userRows : box.bossRows) : [];
          const isFinalsWin = Boolean(activeSeries.won && activeSeries.round === 4);
          const isDefenseWin = Boolean(activeSeries.won && activeSeries.round >= 5);
          const rewardAmt = getCapRewardForWin(activeSeries.round, houseRule);

          const handleContinueRecap = async () => {
            window.scrollTo({ top: 0, behavior: 'smooth' });
            if (!activeSeries.won) {
              setStage('summary');
              return;
            }
            if (isFinalsWin && championBannerPending) {
              if (isRankedDaily) {
                const next = await callRankedApi({ type: 'offseason-select', revision: rankedRevision, dismissBanner: true });
                if (next) hydrateFromAttempt(next);
              } else {
                setChampionBannerPending(false);
                setStage('offseason');
              }
              return;
            }
            setStage('offseason');
          };

          return (
            <section className="dy-series-card" aria-label="Series recap and average box score">
              <div className="dy-scoreboard">
                <div>
                  <div className={`dy-eyebrow ${isFinalsWin || isDefenseWin ? 'text-[var(--accent-gold)]' : activeSeries.won ? 'text-[var(--accent-success)]' : 'text-[var(--accent-led-red)]'}`}>
                    Round {activeSeries.round} · {activeSeries.stage} · Final
                  </div>
                  <h2 className="font-display text-3xl font-extrabold uppercase sm:text-4xl">
                    {isFinalsWin ? (
                      <>🏆 Ring #1 · NBA Champions</>
                    ) : isDefenseWin ? (
                      <>🏆 Title Defended · Ring #{rings}</>
                    ) : activeSeries.won ? (
                      <>Series Won</>
                    ) : (
                      <>Series Lost</>
                    )}
                  </h2>
                  {(adjLabel || clutchLabel) && (
                    <p className="mt-1 font-mono-num text-[11px] text-[var(--text-tertiary)]">
                      {adjLabel ? `Adj: ${adjLabel}` : ''}
                      {adjLabel && clutchLabel ? ' · ' : ''}
                      {clutchLabel ? `Clutch: ${clutchLabel}` : ''}
                    </p>
                  )}
                </div>
                <div className="dy-score-digits">
                  <span className={activeSeries.won ? 'text-[var(--accent-success)]' : 'text-[var(--text-secondary)]'}>
                    {activeSeries.userWins}
                  </span>
                  <span className="mx-2 text-[var(--text-tertiary)]">–</span>
                  <span className={!activeSeries.won ? 'text-[var(--accent-led-red)]' : 'text-[var(--text-secondary)]'}>
                    {activeSeries.bossWins}
                  </span>
                </div>
              </div>

              {activeSeries.won && (
                <div className="dy-notice">
                  <span>
                    Beat <strong>{activeSeries.bossName}</strong>.
                    {cap < MAX_CAP_LIMIT
                      ? <> Cap increases to <strong className="font-mono-num">${cap}</strong> (+${rewardAmt}).</>
                      : <> Cap maxed at <strong className="font-mono-num">$25</strong> — Momentum is now <strong className="font-mono-num">+{momentum.toFixed(2)}</strong>.</>}
                    {' '}Returning starters keep their continuity stacks.
                  </span>
                </div>
              )}

              {/* Series MVP */}
              {box?.mvp && (
                <div className="dy-recap-mvp">
                  <PlayerAvatar player={box.mvp} size="md" />
                  <div className="min-w-0 flex-1">
                    <div className="dy-eyebrow">
                      {box.mvp.isUserTeam ? 'Series MVP · Your Squad' : `Series MVP · ${activeSeries.bossName}`}
                    </div>
                    <strong className="block truncate text-base font-bold text-[var(--text-primary)]">
                      {box.mvp.name}
                    </strong>
                    <span className="font-mono-num text-xs text-[var(--text-secondary)]">
                      {box.mvp.statLine}
                    </span>
                  </div>
                </div>
              )}

              {/* Game-by-Game Results */}
              <div className="space-y-1.5">
                {activeSeries.games.map((g: any) => (
                  <div key={g.game} className={`dy-game-row ${g.userWon ? 'is-win' : 'is-loss'}`}>
                    <span className="font-mono-num font-semibold">
                      G{g.game}{g.ot ? ' OT' : ''} · {g.userScore}–{g.bossScore}
                    </span>
                    <span className="text-[var(--text-secondary)]">{g.highlight}</span>
                    <span className="font-mono-num text-xs font-bold">{g.userWon ? 'WIN' : 'LOSS'}</span>
                  </div>
                ))}
              </div>

              {/* Average Box Score */}
              {box && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="dy-eyebrow">Series Averages ({box.gamesPlayed} {box.gamesPlayed === 1 ? 'Game' : 'Games'})</div>
                    <div className="dy-box-tabs" role="tablist" aria-label="Series box score team">
                      <button
                        type="button"
                        role="tab"
                        aria-pressed={recapBoxTab === 'user'}
                        onClick={() => setRecapBoxTab('user')}
                      >
                        Your Five ({box.userAvgPts})
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-pressed={recapBoxTab === 'boss'}
                        onClick={() => setRecapBoxTab('boss')}
                      >
                        {activeSeries.bossName} ({box.bossAvgPts})
                      </button>
                    </div>
                  </div>

                  <div className="dy-box-wrap">
                    <table className="dy-box-table">
                      <thead>
                        <tr>
                          <th>Player</th>
                          <th>PPG</th>
                          <th>RPG</th>
                          <th>APG</th>
                          <th>FG%</th>
                        </tr>
                      </thead>
                      <tbody>
                        {activeRows.map((row: any) => {
                          const isMvp = box.mvp?.id === row.id;
                          return (
                            <tr key={row.id} className={isMvp ? 'is-mvp' : ''}>
                              <td>
                                <span className="dy-box-slot">{row.slot}</span>
                                <span className="dy-box-name">{row.name}</span>
                              </td>
                              <td className="font-mono-num">{row.ppg.toFixed(1)}</td>
                              <td className="font-mono-num">{row.rpg.toFixed(1)}</td>
                              <td className="font-mono-num">{row.apg.toFixed(1)}</td>
                              <td className="font-mono-num">{row.fgPct.toFixed(1)}%</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-2 pt-1">
                {isFinalsWin && (
                  <button type="button" className="eb-btn eb-btn-secondary" onClick={copyShare}>
                    {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    {copied ? 'Copied' : 'Share Ring #1'}
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  className="eb-btn eb-btn-primary"
                  onClick={handleContinueRecap}
                >
                  {isFinalsWin
                    ? 'Defend Your Title'
                    : activeSeries.won
                    ? 'Continue to Offseason'
                    : 'View Run Summary'}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </section>
          );
        })()}

        {/* STAGE 4: COMPACT OFFSEASON (BOSS SCOUT + PERK/SCHEME + 3-CHOOSE-1 FA + RETOOL) */}
        {stage === 'offseason' && offers && (
          <>
            {activeSeries?.won && (
              <div className="dy-notice">
                <span>
                  Won Round {activeSeries.round} ({activeSeries.userWins}–{activeSeries.bossWins}) vs {activeSeries.bossName}.
                  {' '}Cap is now <strong className="font-mono-num">${cap}</strong>
                  {cap < MAX_CAP_LIMIT ? ` (+$${getCapRewardForWin(activeSeries.round, houseRule)})` : ` (+${momentum.toFixed(2)} Momentum)`}.
                </span>
              </div>
            )}

            {renderBossScout(displayBoss)}

            {/* Pick 1 of 3 Perks / Schemes */}
            <section className="dy-offseason-section" aria-label="Playoff perks and coaching scheme">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="dy-eyebrow">
                  1. {offers.pickedPerk ? 'Perk / Scheme Locked' : 'Pick 1 of 3 Perks / Coaching Scheme'}
                </div>
                <span className="font-mono-num text-[11px] text-[var(--text-tertiary)]">
                  Perks {perks.length}/{MAX_HELD_PERKS} · Scheme {scheme ? getModifierMeta(scheme.id)?.name : 'None'}
                </span>
              </div>
              <div className="dy-offseason-grid">
                {offers.perkOffers.map((offer: any) => (
                  <button
                    key={offer.id}
                    type="button"
                    disabled={busy || offers.pickedPerk}
                    className={`dy-choice-card ${offer.isUpgrade ? 'is-upgrade' : ''} ${offers.pickedPerk && perks.some((p) => p.id === offer.id) ? 'is-picked' : ''}`}
                    onClick={() => handlePickPerkOffer(offer)}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <strong>{offer.icon} {offer.name}</strong>
                      <span className="dy-tier-pill">
                        {offer.isUpgrade ? 'Tier II' : offer.kind === 'scheme' ? 'Scheme' : 'Perk'}
                      </span>
                    </div>
                    <span className="dy-choice-risk">{offer.desc}</span>
                    {offer.conditional && (
                      <span className="font-mono-num text-[10px] text-[var(--accent-gold)]">
                        Requires: {offer.condLabel}
                      </span>
                    )}
                  </button>
                ))}
              </div>

              {pendingReplacePerkId && (
                <div className="dy-notice">
                  <span>All 4 perk slots are full — tap a held perk to replace:</span>
                  <div className="flex flex-wrap gap-1.5">
                    {perks.map((p) => {
                      const m = getModifierMeta(p.id);
                      const target = offers.perkOffers.find((o: any) => o.id === pendingReplacePerkId);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          className="dy-tool-btn"
                          onClick={() => target && handlePickPerkOffer(target, p.id)}
                        >
                          Replace {m?.icon} {m?.name}
                        </button>
                      );
                    })}
                    <button type="button" className="dy-tool-btn" onClick={() => setPendingReplacePerkId(null)}>
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* Recruit 1 of 3 (or 4) Seeded Free Agents */}
            <section className="dy-offseason-section" aria-label="Recruit a free agent">
              <div className="dy-eyebrow">
                2. {offers.pickedFa ? 'Free Agent Added to Shelf' : `Recruit 1 of ${offers.faOffers.length} Free Agents`}
              </div>
              <div className={`dy-offseason-grid ${offers.faOffers.length >= 4 ? 'is-four' : ''}`}>
                {offers.faOffers.map((fa: any) => {
                  const dual = getDualPosLabel(fa);
                  return (
                    <button
                      key={fa.id}
                      type="button"
                      disabled={busy || offers.pickedFa}
                      className={`dy-choice-card ${recruitedFas.some((x) => x.id === fa.id) ? 'is-picked' : ''}`}
                      onClick={() => handlePickFa(fa)}
                    >
                      <div className="flex items-center gap-2.5">
                        <PlayerAvatar player={fa} size="sm" />
                        <div className="min-w-0 flex-1">
                          <strong className="block truncate">{fa.name}</strong>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                            <span className="font-mono-num text-[10px] text-[var(--text-tertiary)]">
                              {fa.roleTag || fa.primaryPos} · ${fa.capCost}
                            </span>
                            {dual && <span className="dy-dual-pill">{dual}</span>}
                            {showHints && fa.isCounter && <span className="dy-counter-pill">Counter</span>}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Retool Lineup */}
            <div className="dy-eyebrow pt-1">3. Retool Your Five &amp; Sim Round {round}</div>
            {renderBoardAndFaShelf()}
          </>
        )}

        {/* STAGE 5: SUMMARY */}
        {stage === 'summary' && (
          <section className="dy-summary" aria-label="Dynasty run summary">
            <div>
              <div className="dy-eyebrow">
                {rings > 0 ? `Reached Round ${furthestRound}` : stageLabel}
              </div>
              <h2>
                {rings > 0 ? (
                  <>🏆 {rings} <span className="text-[var(--accent-gold)]">{rings === 1 ? 'Ring' : 'Rings'}</span></>
                ) : (
                  <>{stageLabel}</>
                )}
              </h2>
              <p className="mt-1 font-mono-num text-sm text-[var(--text-secondary)]">
                Games {totalWins}–{totalLosses}
                {stats.bestRings > 0 ? ` · Best ${stats.bestRings} ${stats.bestRings === 1 ? 'Ring' : 'Rings'}` : ''}
              </p>
            </div>

            {houseRule?.name && (
              <div className="text-xs text-[var(--text-tertiary)]">
                House Rule: <strong className="text-[var(--text-primary)]">{houseRule.name}</strong>
              </div>
            )}

            <div className="dy-round-tiles">
              {roundResults.map((res) => (
                <div
                  key={res.round}
                  className={`dy-round-tile ${res.won ? (res.round >= 4 ? 'is-ring' : 'is-won') : 'is-loss'}`}
                >
                  <div className="text-[10px] opacity-80">{res.round === 4 ? 'FINALS' : `R${res.round}`}</div>
                  <div className="font-bold">{res.won ? 'W' : 'L'} {res.userWins}–{res.bossWins}</div>
                </div>
              ))}
            </div>

            {(perks.length > 0 || scheme) && (
              <div className="flex flex-wrap justify-center gap-1.5">
                {perks.map((p) => {
                  const m = getModifierMeta(p.id);
                  return (
                    <span key={p.id} className="dy-perk-pill is-active">
                      {m?.icon} {m?.name}{p.tier >= 2 ? ' II' : ''}
                    </span>
                  );
                })}
                {scheme && (
                  <span className="dy-perk-pill is-active">
                    {getModifierMeta(scheme.id)?.icon} {getModifierMeta(scheme.id)?.name}{scheme.tier >= 2 ? ' II' : ''}
                  </span>
                )}
              </div>
            )}

            <div className="dy-final-lineup">
              {DYNASTY_SLOTS.map((slot, idx) => {
                const p = slottedPlayers[idx];
                return (
                  <div key={idx} className="dy-final-card">
                    <span className="font-mono-num text-[10px] font-semibold text-[var(--text-tertiary)]">{slot}</span>
                    {p && <PlayerAvatar player={p} size="sm" />}
                    <strong className="line-clamp-1 text-center">{p?.name || '—'}</strong>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap justify-center gap-2 pt-1">
              {mode === 'daily' && !practiceReplay && (
                <button type="button" className="eb-btn eb-btn-primary" onClick={copyChallengeLink}>
                  {copiedChallenge ? <Check className="h-4 w-4" /> : <Swords className="h-4 w-4" />}
                  {copiedChallenge ? 'Link copied' : 'Challenge friend'}
                </button>
              )}
              <button type="button" className="eb-btn eb-btn-secondary" onClick={copyShare}>
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied ? 'Copied' : 'Copy spoiler-free card'}
              </button>
              <button
                type="button"
                className="eb-btn eb-btn-secondary"
                onClick={() =>
                  downloadDynastyCard({
                    mode,
                    challengeNum,
                    rings,
                    totalWins,
                    totalLosses,
                    furthestRound,
                    stageLabel,
                    roundResults,
                    perkIcons: perkIconsList,
                    houseRuleName: houseRule?.name,
                  })
                }
              >
                <Download className="h-4 w-4" /> PNG
              </button>
              <button type="button" className="eb-btn eb-btn-secondary" onClick={() => resetRun('random')}>
                <RefreshCw className="h-4 w-4" /> Random
              </button>
              {mode === 'daily' && (
                <button
                  type="button"
                  className="eb-btn eb-btn-secondary"
                  onClick={() => resetRun('daily', { dateKey: effectiveDateKey, forceFresh: true })}
                >
                  Practice replay
                </button>
              )}
            </div>

            {mode === 'daily' && effectiveDateKey === todayKey && (
              <div className="pt-2 text-left">
                <DailyLeaderboardPanel mode="dynasty" dateKey={effectiveDateKey} mySubmission={myLeaderboardSubmission} />
              </div>
            )}

            <AdSlot slotKey="dynastySummary" />
          </section>
        )}
      </div>

      {/* STICKY BOTTOM G/G/F/F/FLEX LINEUP DOCK */}
      {showDock && (
        <div className="dy-dock" role="region" aria-label="Lineup dock">
          <div className="dy-dock-inner">
            <div className="dy-dock-slots">
              {DYNASTY_SLOTS.map((slot, idx) => {
                const p = slottedPlayers[idx];
                const rawP = p ? resolveDisplayPlayer(p.id) : null;
                const fit = rawP ? evaluateDynastySlotFit(rawP, slot, { draftWireTier }) : null;
                const cont = p ? continuityMap[p.id] || 0 : 0;
                const severe = Boolean(fit?.severe);
                return (
                  <button
                    key={idx}
                    type="button"
                    className={`dy-dock-slot ${severe ? 'is-severe' : ''} ${swapSourceIdx === idx ? 'is-swap-src' : ''}`}
                    onClick={() => handleSlotClick(idx)}
                    aria-label={`${slot} slot: ${p ? p.name : 'empty'}${severe ? ', severe out of position penalty' : ''}`}
                  >
                    <span className="dy-dock-slot-top">
                      <span>{slot}{cont > 0 ? ` 🔥${cont}` : ''}</span>
                      {severe && <span className="dy-dock-oop">{fit?.penalty}</span>}
                    </span>
                    <span className="dy-dock-slot-name">
                      {p ? shortLastName(p.name) : 'Open'}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="dy-dock-controls">
              <div className="dy-dock-budget" aria-live="polite">
                <strong>${cashLeft} left</strong>
                <small>${spent} / ${cap}</small>
              </div>
              {filledCount > 0 && (
                <button
                  type="button"
                  className="dy-tool-btn"
                  onClick={() => { setSlottedPlayers([null, null, null, null, null]); setSwapSourceIdx(null); }}
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                className="eb-btn eb-btn-primary"
                disabled={filledCount !== 5 || spent > cap || !canSubmitOffseason || busy}
                onClick={handleSubmitLineup}
              >
                {busy
                  ? 'Simming…'
                  : stage === 'offseason' && !canSubmitOffseason
                  ? 'Pick Perk & FA'
                  : `Sim R${round}`}
                {!busy && canSubmitOffseason && <ArrowRight className="h-4 w-4" />}
              </button>
            </div>

            {/* Conditional perk pills ONLY (zero live Team OVR or fit/trap warnings) */}
            {perks.some((p) => getModifierMeta(p.id)?.conditional) && (
              <div className="dy-perk-pills">
                {perks.map((p) => {
                  const m = getModifierMeta(p.id);
                  if (!m?.conditional) return null;
                  const cond = evaluatePerkCondition(p.id, rawSlottedForPerkCheck);
                  return (
                    <span key={p.id} className={`dy-perk-pill ${cond.active ? 'is-active' : 'is-needs'}`}>
                      {m.icon} {m.name}: {cond.needLabel}
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
