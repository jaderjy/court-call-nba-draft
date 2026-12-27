import { useState, useMemo, useEffect } from 'react';
import {
  ArrowRight,
  Calendar,
  Check,
  Copy,
  Crown,
  Download,
  Eye,
  EyeOff,
  FastForward,
  Flame,
  Infinity as InfinityIcon,
  Play,
  RefreshCw,
  Shield,
  Swords,
  Trophy,
} from 'lucide-react';
import { buildSalaryCapBoard } from '../../shared/players.js';
import { calculateTeamMetrics, createEmptyRoster } from '../../shared/gameEngine.js';
import {
  getTodayDateKey,
  getDailyChallengeNumber,
  buildDailySalaryCapBoard,
  buildDynastyBoss,
  simulateDynastySeries,
  buildDynastyShareText,
} from '../../shared/soloEngine.js';
import { PlayerAvatar } from './PlayerCard';
import { AdSlot } from './AdSlot';
import { DailyLeaderboardPanel } from './DailyLeaderboardPanel';
import { downloadDynastyCard } from '../utils/matchupCard';
import {
  DynastyChallenge,
  buildChallengeUrl,
  readChallengeFromUrl,
} from '../utils/challengeLink';
import { getRecentArchiveDates } from '../utils/dailyArchive';

const POS_COLS = ['PG', 'SG', 'SF', 'PF', 'C'] as const;
type PosKey = typeof POS_COLS[number];

interface SavedDynastyStats {
  streak: number;
  lastPlayedDate: string;
  bestRings: number;
  totalRings: number;
}

const STORAGE_KEY = 'hd_dynasty_v1';
const RUNS_STORAGE_KEY = 'hd_dynasty_runs_v1';

interface SavedDynastyRun {
  roundResults: any[];
  squadByPos: Record<PosKey, any | null>;
  budgetTotal: number;
  userChemBonus: number;
  rings: number;
  completedAt: number;
}

function loadDynastyRuns(): Record<string, SavedDynastyRun> {
  try {
    const raw = localStorage.getItem(RUNS_STORAGE_KEY);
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
    localStorage.setItem(RUNS_STORAGE_KEY, JSON.stringify(map));
  } catch {}
}

function loadStats(): SavedDynastyStats {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
    const oldRaw = localStorage.getItem('hd_gauntlet_v1');
    if (oldRaw) {
      const old = JSON.parse(oldRaw);
      return {
        streak: old.streak || 0,
        lastPlayedDate: old.lastPlayedDate || '',
        bestRings: old.titles || old.bestRound || 0,
        totalRings: old.titles || 0,
      };
    }
  } catch {}
  return { streak: 0, lastPlayedDate: '', bestRings: 0, totalRings: 0 };
}

function saveStats(s: SavedDynastyStats) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {}
}

type Stage = 'build' | 'matchup' | 'simming' | 'upgrade' | 'summary';

export function DailyCapGame({ onBackHome }: { onBackHome: () => void }) {
  const todayKey = useMemo(() => getTodayDateKey(), []);
  const challenge = useMemo(() => readChallengeFromUrl<DynastyChallenge>(), []);
  const initialDateKey =
    challenge?.d && /^\d{4}-\d{2}-\d{2}$/.test(challenge.d) ? challenge.d : todayKey;
  const [selectedDateKey, setSelectedDateKey] = useState<string>(initialDateKey);
  const effectiveDateKey = selectedDateKey;
  const challengeNum = useMemo(() => getDailyChallengeNumber(effectiveDateKey), [effectiveDateKey]);
  const archiveDates = useMemo(() => getRecentArchiveDates(todayKey, 30), [todayKey]);

  const initialSavedRun = useMemo(
    () => (challenge ? null : loadDynastyRuns()[initialDateKey] || null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const [mode, setMode] = useState<'daily' | 'random'>('daily');
  const [seedNonce, setSeedNonce] = useState(0);
  const [hideOvr, setHideOvr] = useState(false);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [savedRuns, setSavedRuns] = useState<Record<string, SavedDynastyRun>>(() => loadDynastyRuns());

  const [stage, setStage] = useState<Stage>(() => (initialSavedRun ? 'summary' : 'build'));
  const [budgetTotal, setBudgetTotal] = useState(() => initialSavedRun?.budgetTotal ?? 15);
  const [userChemBonus, setUserChemBonus] = useState(() => initialSavedRun?.userChemBonus ?? 0);
  const [squadByPos, setSquadByPos] = useState<Record<PosKey, any | null>>(
    () =>
      initialSavedRun?.squadByPos || {
        PG: null,
        SG: null,
        SF: null,
        PF: null,
        C: null,
      }
  );

  const [roundIdx, setRoundIdx] = useState(() =>
    initialSavedRun ? Math.max(0, initialSavedRun.roundResults.length - 1) : 0
  );
  const [activeSeries, setActiveSeries] = useState<any | null>(null);
  const [revealedGames, setRevealedGames] = useState(0);
  const [roundResults, setRoundResults] = useState<any[]>(() => initialSavedRun?.roundResults || []);
  const [copied, setCopied] = useState(false);
  const [copiedChallenge, setCopiedChallenge] = useState(false);
  const [stats, setStats] = useState<SavedDynastyStats>(() => loadStats());

  const seedKey = mode === 'daily' ? effectiveDateKey : `rand-${seedNonce}-${todayKey}`;

  const tiers: any[] = useMemo(() => {
    if (mode === 'daily') return buildDailySalaryCapBoard(effectiveDateKey);
    return buildSalaryCapBoard('all-time');
  }, [mode, effectiveDateKey, seedNonce]);

  const userPickedIds = useMemo(
    () => POS_COLS.map((pos) => squadByPos[pos]?.id).filter(Boolean) as string[],
    [squadByPos]
  );

  const currentBoss: any = useMemo(
    () => buildDynastyBoss(roundIdx + 1, seedKey, userPickedIds),
    [roundIdx, seedKey, userPickedIds]
  );
  const nextBoss: any = useMemo(
    () => buildDynastyBoss(roundIdx + 2, seedKey, userPickedIds),
    [roundIdx, seedKey, userPickedIds]
  );

  const userPreviewOvr = useMemo(() => {
    const r = createEmptyRoster(5, 'strict');
    let filled = 0;
    POS_COLS.forEach((pos, idx) => {
      const p = squadByPos[pos];
      if (p) {
        r[idx].pick = { pickId: `prev_${pos}`, player: p, pricePaid: p.capCost ?? 0, revealed: true };
        filled += 1;
      }
    });
    if (filled === 0) return 0;
    return Number((calculateTeamMetrics(r, true).teamOvr + userChemBonus).toFixed(1));
  }, [squadByPos, userChemBonus]);

  const spent = POS_COLS.reduce((sum, pos) => sum + (squadByPos[pos]?.capCost || 0), 0);
  const cashLeft = budgetTotal - spent;
  const filledCount = POS_COLS.filter((pos) => Boolean(squadByPos[pos])).length;

  const rings = useMemo(() => roundResults.filter((r) => r.won).length, [roundResults]);
  const totalGameWins = useMemo(
    () => roundResults.reduce((s, r) => s + (r.userWins || 0), 0),
    [roundResults]
  );
  const totalGameLosses = useMemo(
    () => roundResults.reduce((s, r) => s + (r.bossWins || 0), 0),
    [roundResults]
  );
  const finalOvr = useMemo(() => {
    const last = roundResults[roundResults.length - 1];
    return last?.userOvr ?? 0;
  }, [roundResults]);

  useEffect(() => {
    if (stage === 'matchup' || stage === 'upgrade' || stage === 'summary') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [stage]);

  useEffect(() => {
    if (stage !== 'simming' || !activeSeries) return;
    if (revealedGames >= activeSeries.games.length) return;
    const id = setTimeout(() => {
      setRevealedGames((g) => g + 1);
    }, 380);
    return () => clearTimeout(id);
  }, [stage, activeSeries, revealedGames]);

  const selectPlayerAtPos = (player: any, cost: number, colPos: PosKey) => {
    const existing = squadByPos[colPos];
    if (existing?.id === player.id) {
      if (stage === 'build') {
        setSquadByPos((prev) => ({ ...prev, [colPos]: null }));
      }
      return;
    }
    const newSpent = spent - (existing?.capCost || 0) + cost;
    if (newSpent > budgetTotal) return;
    setSquadByPos((prev) => ({ ...prev, [colPos]: { ...player, capCost: cost, boardPos: colPos } }));
  };

  const handlePlaySeries = () => {
    if (filledCount !== 5) return;
    const sim = simulateDynastySeries(squadByPos, currentBoss, roundIdx + 1, seedKey, userChemBonus);
    setActiveSeries(sim);
    setRevealedGames(1);
    setStage('simming');
  };

  const finishSeriesBeat = () => {
    if (!activeSeries) return;
    const nextResults = [...roundResults, activeSeries];
    setRoundResults(nextResults);

    if (activeSeries.won) {
      if (budgetTotal < 25) {
        setBudgetTotal((b) => Math.min(25, b + 1));
      } else {
        setUserChemBonus((c) => Number((c + 0.6).toFixed(1)));
      }
      setStage('upgrade');
    } else {
      const finalRings = nextResults.filter((r) => r.won).length;
      if (mode === 'daily') {
        const record: SavedDynastyRun = {
          roundResults: nextResults,
          squadByPos,
          budgetTotal,
          userChemBonus,
          rings: finalRings,
          completedAt: Date.now(),
        };
        saveDynastyRun(effectiveDateKey, record);
        setSavedRuns((prev) => ({ ...prev, [effectiveDateKey]: record }));
        if (effectiveDateKey === todayKey) {
          const prev = loadStats();
          const alreadyToday = prev.lastPlayedDate === todayKey;
          const updated: SavedDynastyStats = {
            streak: alreadyToday ? prev.streak : prev.streak + 1,
            lastPlayedDate: todayKey,
            bestRings: Math.max(prev.bestRings || 0, finalRings),
            totalRings: (prev.totalRings || 0) + finalRings,
          };
          saveStats(updated);
          setStats(updated);
        }
      }
      setStage('summary');
    }
  };

  const resetRun = (nextMode: 'daily' | 'random', opts?: { dateKey?: string; forceFresh?: boolean }) => {
    const targetDate = opts?.dateKey || selectedDateKey;
    if (nextMode === 'daily') {
      setSelectedDateKey(targetDate);
    }
    setMode(nextMode);
    setSeedNonce((n) => n + 1);
    setActiveSeries(null);
    setRevealedGames(0);
    setCopied(false);
    setCopiedChallenge(false);
    if (nextMode === 'daily' && !opts?.forceFresh) {
      const saved = loadDynastyRuns()[targetDate];
      if (saved?.roundResults?.length) {
        setBudgetTotal(saved.budgetTotal);
        setUserChemBonus(saved.userChemBonus);
        setSquadByPos(saved.squadByPos);
        setRoundResults(saved.roundResults);
        setRoundIdx(Math.max(0, saved.roundResults.length - 1));
        setStage('summary');
        return;
      }
    }
    setStage('build');
    setBudgetTotal(15);
    setUserChemBonus(0);
    setSquadByPos({ PG: null, SG: null, SF: null, PF: null, C: null });
    setRoundIdx(0);
    setRoundResults([]);
  };

  const buildCurrentChallengeUrl = () => {
    const myName = (() => {
      try {
        return localStorage.getItem('cc_name') || 'Hooper';
      } catch {
        return 'Hooper';
      }
    })();
    const payload: DynastyChallenge = {
      n: myName.trim().slice(0, 20) || 'Hooper',
      d: effectiveDateKey,
      r: rings,
      w: totalGameWins,
      l: totalGameLosses,
      ovr: finalOvr,
    };
    return buildChallengeUrl('/daily', payload);
  };

  const copyShare = () => {
    const text = buildDynastyShareText({
      mode,
      challengeNum,
      rings,
      totalWins: totalGameWins,
      totalLosses: totalGameLosses,
      finalOvr,
      challengeUrl: mode === 'daily' ? buildCurrentChallengeUrl() : undefined,
    });
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const copyChallengeLink = () => {
    const url = buildCurrentChallengeUrl();
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedChallenge(true);
    setTimeout(() => setCopiedChallenge(false), 2000);
  };

  const myLeaderboardSubmission = useMemo(() => {
    if (stage !== 'summary' || mode !== 'daily' || effectiveDateKey !== todayKey) return null;
    return {
      score: rings,
      tiebreaker: totalGameWins * 1000 + Math.round(finalOvr * 10),
      meta: {
        gamesRecord: `${totalGameWins}-${totalGameLosses}`,
        finalOvr,
      },
    };
  }, [stage, mode, effectiveDateKey, todayKey, rings, totalGameWins, totalGameLosses, finalOvr]);

  const atMaxCap = budgetTotal >= 25;

  const renderBalancedBoard = (upgradeMode: boolean) => (
    <div className="space-y-3 rounded-md border border-[#D6D3CB] bg-[#FFFFFF] p-4 sm:p-5 shadow-xs">
      {upgradeMode && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#D6D3CB] bg-[#DCFCE7] px-4 py-2.5">
          <div>
            <div className="text-xs font-semibold text-[#15803D]">
              Ring #{rings} won
            </div>
            <div className="text-xs text-[#27272A]">
              {atMaxCap && userChemBonus > 0
                ? `Cap maxed at $25. +0.6 chem added (+${userChemBonus.toFixed(1)} total). Swap a slot or play ${nextBoss.stage}.`
                : '+$1 cap added. Swap any position (outgoing cost refunded) or save it.'}
            </div>
          </div>
          <span className="rounded-md bg-[#DCFCE7] px-2.5 py-1 font-mono-num text-xs font-bold text-[#15803D]">
            ${cashLeft} left
          </span>
        </div>
      )}

      {/* PG | SG | SF | PF | C Headers */}
      <div className="hidden grid-cols-[64px_repeat(5,minmax(0,1fr))] gap-2 px-1 sm:grid">
        <div className="text-center text-[10px] font-semibold uppercase tracking-wider text-[#52525B]">
          Cost
        </div>
        {POS_COLS.map((pos) => (
          <div
            key={pos}
            className={`rounded-md border py-1 text-center font-display text-xs font-bold uppercase ${
              squadByPos[pos]
                ? 'border-[#141413] bg-[#FFEDD5] text-[#D9480F]'
                : 'border-[#D6D3CB] bg-[#F4F3EE] text-[#52525B]'
            }`}
          >
            {pos}
          </div>
        ))}
      </div>

      {/* 5 Price Rows */}
      <div className="space-y-2">
        {tiers.map((tier) => (
          <div
            key={tier.cost}
            className="grid grid-cols-2 gap-2 rounded-md border border-[#D6D3CB] bg-[#F4F3EE] p-2 sm:grid-cols-[64px_repeat(5,minmax(0,1fr))] sm:items-stretch"
          >
            <div className="col-span-2 flex items-center justify-between rounded-md border border-[#D6D3CB] bg-[#FFFFFF] px-2.5 py-1.5 sm:col-span-1 sm:flex-col sm:justify-center sm:px-1">
              <span className="font-mono-num text-base font-bold text-[#141413]">${tier.cost}</span>
              <span className="text-[9px] font-medium uppercase text-[#52525B] sm:text-center">
                {tier.label.split(' ')[0]}
              </span>
            </div>

            {POS_COLS.map((colPos, cIdx) => {
              const p = tier.players[cIdx];
              if (!p) return <div key={colPos} />;
              const selected = squadByPos[colPos]?.id === p.id;
              const currentAtPosCost = squadByPos[colPos]?.capCost || 0;
              const wouldSpend = spent - currentAtPosCost + tier.cost;
              const canAfford = selected || wouldSpend <= budgetTotal;

              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={!canAfford}
                  onClick={() => selectPlayerAtPos(p, tier.cost, colPos)}
                  className={`flex flex-row items-center gap-2 rounded-md border p-2 text-left transition sm:flex-col sm:justify-between sm:text-center ${
                    cIdx === 4 ? 'col-span-2 sm:col-span-1' : ''
                  } ${
                    selected
                      ? 'border-[#141413] bg-[#FFEDD5] ring-1 ring-[#D9480F]'
                      : 'border-[#D6D3CB] bg-[#FFFFFF] hover:border-[#141413]'
                  } disabled:cursor-not-allowed disabled:opacity-30`}
                >
                  <PlayerAvatar player={p} size="xs" />
                  <div className="min-w-0 flex-1 sm:w-full sm:flex-none">
                    <div className="text-[9px] font-bold uppercase text-[#52525B] sm:hidden">
                      {colPos}
                    </div>
                    <div className="truncate text-[11px] font-semibold text-[#141413] sm:mt-1">{p.name}</div>
                    <div className="truncate text-[10px] text-[#52525B]">
                      {p.team}
                      {!hideOvr && (
                        <>
                          {' '}• <span className="font-mono-num text-[#141413]">{p.ovr}</span>
                        </>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        ))}
      </div>

      {/* Selected Lineup Footer (sticky bottom bar on mobile while drafting!) */}
      <div className="sticky bottom-0 z-20 -mx-4 border-t border-[#E6E4DC] bg-[#F4F3EE] px-3 py-2.5 shadow-[0_-2px_8px_rgba(20,20,19,0.06)] sm:static sm:mx-0 sm:rounded-md sm:border sm:border-[#D6D3CB] sm:p-3 sm:shadow-none">
        <div className="mb-2 grid grid-cols-5 gap-1 sm:mb-3 sm:gap-1.5">
          {POS_COLS.map((pos) => {
            const p = squadByPos[pos];
            return (
              <div
                key={pos}
                className={`rounded-md border px-1 py-1 text-center sm:px-2 sm:py-1.5 ${
                  p ? 'border-[#D6D3CB] bg-[#FFFFFF]' : 'border-dashed border-[#C8C4BA]'
                }`}
              >
                <div className="text-[8px] font-bold uppercase text-[#52525B] sm:text-[9px]">{pos}</div>
                <div className="truncate text-[10px] font-semibold text-[#141413] sm:text-[11px]">
                  {p ? p.name.split(' ').slice(-1)[0] : '—'}
                </div>
                {p && (
                  <div className="font-mono-num text-[8px] text-[#15803D] sm:text-[9px]">
                    ${p.capCost}{!hideOvr ? ` • ${p.ovr}` : ''}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
          <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-[#52525B]">
            <span>
              <strong className="text-[#141413]">{filledCount}/5</strong> filled
            </span>
            <span className="font-mono-num font-bold text-[#15803D]">
              ${cashLeft} left
            </span>
            {userChemBonus > 0 && (
              <span className="font-mono-num font-semibold text-[#141413]">
                +{userChemBonus.toFixed(1)} chem
              </span>
            )}
            {!upgradeMode && filledCount > 0 && (
              <button
                type="button"
                onClick={() => setSquadByPos({ PG: null, SG: null, SF: null, PF: null, C: null })}
                className="font-semibold text-[#52525B] underline hover:text-[#141413]"
              >
                Clear
              </button>
            )}
          </div>

          {upgradeMode ? (
            <button
              type="button"
              onClick={() => {
                setRoundIdx((r) => r + 1);
                setActiveSeries(null);
                setRevealedGames(0);
                setStage('matchup');
              }}
              className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-md border border-[#B83B0B] bg-[#D9480F] px-5 py-2.5 font-display text-base font-bold uppercase tracking-wide text-white transition hover:bg-[#B83B0B] sm:w-auto"
            >
              Round {roundIdx + 2} <ArrowRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={filledCount !== 5 || spent > budgetTotal}
              onClick={() => setStage('matchup')}
              className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-md border border-[#B83B0B] bg-[#D9480F] px-5 py-2.5 font-display text-base font-bold uppercase tracking-wide text-white transition hover:bg-[#B83B0B] disabled:opacity-35 sm:w-auto"
            >
              Start run <ArrowRight className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );

  const seriesDone = activeSeries && revealedGames >= activeSeries.games.length;
  const liveUserWins = activeSeries
    ? activeSeries.games.slice(0, revealedGames).filter((g: any) => g.userWon).length
    : 0;
  const liveBossWins = activeSeries
    ? activeSeries.games.slice(0, revealedGames).filter((g: any) => !g.userWon).length
    : 0;

  return (
    <main className="min-h-[calc(100vh-56px)] overflow-x-clip px-3 pb-24 pt-5 sm:px-4 sm:pt-8">
      <div className="mx-auto max-w-5xl space-y-4">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 rounded-md border border-[#D6D3CB] bg-[#FFFFFF] p-4 sm:items-center sm:p-5 shadow-xs">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#52525B]">
              <span>{mode === 'daily' ? `Daily #${challengeNum}` : 'Random board'}</span>
              {stats.streak > 0 && (
                <span className="inline-flex items-center gap-1 font-mono-num text-[#141413]">
                  <Flame className="h-3 w-3" /> {stats.streak}d
                </span>
              )}
              {stats.bestRings > 0 && (
                <span className="inline-flex items-center gap-1 font-mono-num text-[#27272A]">
                  <Crown className="h-3 w-3 text-[#141413]" /> Best {stats.bestRings}
                </span>
              )}
            </div>
            <h1 className="font-display text-3xl font-bold uppercase text-[#141413] sm:text-4xl">
              $15 Endless Dynasty
            </h1>
            <p className="text-xs text-[#52525B]">
              PG–C lineup under $15. +$1 per ring until eliminated.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowLeaderboard((v) => !v)}
              className={`flex min-h-[36px] items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-semibold transition ${
                showLeaderboard
                  ? 'border-[#D6D3CB] bg-[#E8E6DF] text-[#141413]'
                  : 'border-[#D6D3CB] bg-[#F4F3EE] text-[#52525B] hover:border-[#141413] hover:text-[#141413]'
              }`}
            >
              <Trophy className="h-3.5 w-3.5" /> Board
            </button>

            <button
              type="button"
              onClick={() => setHideOvr((v) => !v)}
              className={`flex min-h-[36px] items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-semibold ${
                hideOvr
                  ? 'border-[#D6D3CB] bg-[#E8E6DF] text-[#141413]'
                  : 'border-[#D6D3CB] bg-[#F4F3EE] text-[#52525B] hover:border-[#141413] hover:text-[#141413]'
              }`}
            >
              {hideOvr ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              {hideOvr ? 'OVR off' : 'OVR on'}
            </button>

            <div className="flex gap-0.5 rounded-md border border-[#D6D3CB] bg-[#F4F3EE] p-0.5">
              <button
                type="button"
                onClick={() => resetRun('daily')}
                className={`flex min-h-[30px] items-center gap-1 rounded px-2.5 py-1 text-[11px] font-medium transition ${
                  mode === 'daily' ? 'bg-[#FFFFFF] text-[#141413] shadow-xs' : 'text-[#57534E] hover:text-[#141413]'
                }`}
              >
                <Calendar className="h-3 w-3" /> Daily
              </button>
              <button
                type="button"
                onClick={() => resetRun('random')}
                className={`flex min-h-[30px] items-center gap-1 rounded px-2.5 py-1 text-[11px] font-medium transition ${
                  mode === 'random' ? 'bg-[#FFFFFF] text-[#141413] shadow-xs' : 'text-[#57534E] hover:text-[#141413]'
                }`}
              >
                <InfinityIcon className="h-3 w-3" /> Random
              </button>
            </div>
            {mode === 'daily' && archiveDates.length > 1 && (
              <select
                aria-label="Daily dynasty archive"
                value={selectedDateKey}
                onChange={(e) => resetRun('daily', { dateKey: e.target.value })}
                className="min-h-[36px] rounded-md border border-[#D6D3CB] bg-[#FAF9F6] px-2.5 py-1 font-mono-num text-[11px] font-medium text-[#141413] focus:border-[#141413] focus:outline-none"
              >
                {archiveDates.map((d) => {
                  const done = savedRuns[d.dateKey];
                  return (
                    <option key={d.dateKey} value={d.dateKey}>
                      {d.label}{done ? ` • ${done.rings}R` : ''}
                    </option>
                  );
                })}
              </select>
            )}
          </div>
        </div>

        {/* Friend Challenge Banner */}
        {challenge && stage !== 'summary' && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#D6D3CB] bg-[#FFEDD5] px-4 py-2.5 text-xs font-medium text-[#9A3412]">
            <div className="flex items-center gap-2">
              <Swords className="h-4 w-4 shrink-0 text-[#D9480F]" />
              <span>
                Challenge from <strong className="text-[#141413]">{challenge.n}</strong>: beat{' '}
                <strong className="font-mono-num">
                  {challenge.r} {challenge.r === 1 ? 'ring' : 'rings'}
                </strong>{' '}
                ({challenge.w}-{challenge.l})
              </span>
            </div>
            <span className="font-mono-num text-[#9A3412]">Current: {rings}</span>
          </div>
        )}

        {/* Header Leaderboard Peek */}
        {showLeaderboard && stage !== 'summary' && (
          <DailyLeaderboardPanel
            mode="dynasty"
            dateKey={effectiveDateKey}
            compact
          />
        )}

        {/* Streak Status Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#D6D3CB] bg-[#F4F3EE] px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-4 text-xs font-semibold">
            <span className="inline-flex items-center gap-1.5 font-mono-num text-[#141413]">
              <Trophy className="h-3.5 w-3.5" /> {rings} {rings === 1 ? 'ring' : 'rings'}
            </span>
            <span className="font-mono-num text-[#27272A]">
              {totalGameWins}-{totalGameLosses}
            </span>
            <span className="font-mono-num text-[#15803D]">
              ${budgetTotal} cap{userChemBonus > 0 ? ` • +${userChemBonus.toFixed(1)} chem` : ''}
            </span>
          </div>

          <div className="flex max-w-full items-center gap-1.5 overflow-x-auto py-0.5">
            {roundResults.map((res) => (
              <span
                key={res.round}
                className={`shrink-0 rounded-md border px-2 py-0.5 font-mono-num text-[10px] font-semibold ${
                  res.won
                    ? 'border-[#141413] bg-[#DCFCE7] text-[#15803D]'
                    : 'border-[#141413] bg-[#FEE2E2] text-[#B91C1C]'
                }`}
              >
                R{res.round} {res.won ? 'W' : 'L'} {res.seriesScore}
              </span>
            ))}
            {stage !== 'summary' && (
              <span className="shrink-0 rounded-md border border-[#D6D3CB] bg-[#FFEDD5] px-2 py-0.5 font-mono-num text-[10px] font-semibold text-[#D9480F]">
                R{stage === 'upgrade' ? roundIdx + 2 : roundIdx + 1}
              </span>
            )}
          </div>
        </div>

        {/* STAGE 1: Build Board */}
        {stage === 'build' && renderBalancedBoard(false)}

        {/* STAGE 2: Matchup & Series */}
        {(stage === 'matchup' || stage === 'simming') && currentBoss && (
          <div className="space-y-4 rounded-md border border-[#D6D3CB] bg-[#FFFFFF] p-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#52525B]">
                  <Shield className="h-3.5 w-3.5 text-[#D9480F]" />
                  <span>
                    Round {currentBoss.round} • {currentBoss.stage} • Best of 7
                  </span>
                  {currentBoss.boost > 0 && (
                    <span className="rounded bg-[#FEE2E2] px-1.5 py-0.5 font-mono-num text-[10px] font-semibold text-[#B91C1C]">
                      +{currentBoss.boost.toFixed(1)} boost
                    </span>
                  )}
                </div>
                <h2 className="font-display text-3xl font-bold uppercase text-[#141413] sm:text-4xl">
                  Your Squad <span className="text-[#52525B]">vs</span> {currentBoss.name}
                </h2>
              </div>
              {stage === 'simming' && (
                <div className="rounded-md border border-[#D6D3CB] bg-[#F4F3EE] px-4 py-2 font-mono-num text-2xl font-bold text-[#141413]">
                  <span className={liveUserWins >= liveBossWins ? 'text-[#15803D]' : 'text-[#52525B]'}>
                    {liveUserWins}
                  </span>
                  <span className="mx-2 text-[#52525B]">–</span>
                  <span className={liveBossWins > liveUserWins ? 'text-[#B91C1C]' : 'text-[#52525B]'}>
                    {liveBossWins}
                  </span>
                </div>
              )}
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-md border border-[#D6D3CB] bg-[#F4F3EE] p-3">
                <div className="mb-2 flex items-center justify-between text-xs font-semibold uppercase text-[#52525B]">
                  <span>Your squad{userChemBonus > 0 ? ` (+${userChemBonus.toFixed(1)})` : ''}</span>
                  {!hideOvr && (activeSeries || userPreviewOvr > 0) && (
                    <span className="font-mono-num text-[#15803D]">
                      {activeSeries ? activeSeries.userOvr : userPreviewOvr} OVR
                    </span>
                  )}
                </div>
                <div className="space-y-1.5">
                  {POS_COLS.map((pos) => {
                    const p = squadByPos[pos];
                    return (
                      <div key={pos} className="flex items-center gap-2.5 rounded-md bg-[#FFFFFF] px-2.5 py-1.5">
                        <span className="w-7 text-[10px] font-bold text-[#52525B]">{pos}</span>
                        {p && <PlayerAvatar player={p} size="xs" />}
                        <span className="flex-1 truncate text-xs font-semibold text-[#141413]">{p?.name}</span>
                        {p && (
                          <span className="font-mono-num text-[11px] font-semibold text-[#141413]">
                            {!hideOvr ? p.ovr : `$${p.capCost}`}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-md border border-[#D6D3CB] bg-[#F4F3EE] p-3">
                <div className="mb-2 flex items-center justify-between text-xs font-semibold uppercase text-[#52525B]">
                  <span>{currentBoss.name}</span>
                  {!hideOvr && (
                    <span className="font-mono-num text-[#B91C1C]">
                      {(currentBoss.metrics.teamOvr + (currentBoss.boost || 0)).toFixed(1)} OVR
                    </span>
                  )}
                </div>
                <div className="space-y-1.5">
                  {currentBoss.squad.map((p: any) => (
                    <div key={p.id} className="flex items-center gap-2.5 rounded-md bg-[#FFFFFF] px-2.5 py-1.5">
                      <span className="w-7 text-[10px] font-bold text-[#52525B]">{p.slotPos}</span>
                      <PlayerAvatar player={p} size="xs" />
                      <span className="flex-1 truncate text-xs font-semibold text-[#141413]">{p.name}</span>
                      {!hideOvr && (
                        <span className="font-mono-num text-[11px] font-semibold text-[#141413]">{p.ovr}</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {stage === 'matchup' && (
              <button
                type="button"
                onClick={handlePlaySeries}
                className="flex w-full items-center justify-center gap-2 rounded-md border border-[#B83B0B] bg-[#D9480F] py-3.5 font-display text-xl font-bold uppercase tracking-wide text-white transition hover:bg-[#B83B0B]"
              >
                <Play className="h-4 w-4 fill-current" /> Sim Best of 7
              </button>
            )}

            {stage === 'simming' && activeSeries && (
              <div className="space-y-2.5">
                <div className="space-y-1.5">
                  {activeSeries.games.slice(0, revealedGames).map((g: any) => (
                    <div
                      key={g.game}
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-md border px-3.5 py-2 text-xs animate-slide-up ${
                        g.userWon
                          ? 'border-[#141413] bg-[#DCFCE7] text-[#15803D]'
                          : 'border-[#141413] bg-[#FEE2E2] text-[#B91C1C]'
                      }`}
                    >
                      <span className="font-mono-num font-bold">
                        G{g.game}{g.ot ? ' OT' : ''} • {g.userScore}–{g.bossScore}
                      </span>
                      <span className="flex-1 text-center text-[11px] text-[#141413] sm:text-left">
                        {g.highlight}
                      </span>
                      <span className="font-mono-num text-[10px] font-bold uppercase">
                        {g.userWon ? 'W' : 'L'}
                      </span>
                    </div>
                  ))}
                </div>

                {!seriesDone ? (
                  <button
                    type="button"
                    onClick={() => setRevealedGames(activeSeries.games.length)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-md border border-[#D6D3CB] bg-[#FFFFFF] py-2.5 text-xs font-semibold text-[#141413] hover:border-[#141413]"
                  >
                    <FastForward className="h-3.5 w-3.5" /> Skip series
                  </button>
                ) : (
                  <div
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-md border p-4 ${
                      activeSeries.won
                        ? 'border-[#141413] bg-[#DCFCE7]'
                        : 'border-[#141413] bg-[#FEE2E2]'
                    }`}
                  >
                    <div>
                      <div className="font-display text-2xl font-bold uppercase text-[#141413]">
                        {activeSeries.won
                          ? `Ring #${rings + 1} (${activeSeries.seriesScore})`
                          : `Out in Round ${roundIdx + 1} (${activeSeries.seriesScore})`}
                      </div>
                      {activeSeries.mvp && (
                        <div className="text-xs text-[#27272A]">
                          MVP: <strong className="text-[#141413]">{activeSeries.mvp.name}</strong> ({activeSeries.mvp.statLine})
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={finishSeriesBeat}
                      className="flex items-center gap-1.5 rounded-md bg-[#D9480F] px-5 py-2.5 font-display text-base font-bold uppercase text-white hover:bg-[#B83B0B]"
                    >
                      {activeSeries.won
                        ? budgetTotal < 25
                          ? 'Upgrade (+$1)'
                          : 'Next round (+0.6)'
                        : 'View summary'}
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* STAGE 3: Upgrade Shop */}
        {stage === 'upgrade' && renderBalancedBoard(true)}

        {/* STAGE 4: Final Summary */}
        {stage === 'summary' && (
          <div className="space-y-4 rounded-md border border-[#D6D3CB] bg-[#FFFFFF] p-6 text-center animate-slide-up shadow-xs">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-[#52525B]">
                {rings >= 1 ? `Reached Round ${roundResults.length}` : 'Eliminated Round 1'}
              </div>
              <h2 className="font-display text-4xl font-bold uppercase text-[#141413] sm:text-6xl">
                {rings} <span className="text-[#D9480F]">{rings === 1 ? 'ring' : 'rings'}</span>
              </h2>
              <p className="mt-1 font-mono-num text-xs text-[#52525B]">
                {totalGameWins}-{totalGameLosses} playoffs • {finalOvr} final OVR
                {stats.bestRings > 0 ? ` • Best ${stats.bestRings}` : ''}
              </p>
            </div>

            {challenge && (
              <div
                className={`rounded-md border p-4 text-center ${
                  rings > challenge.r
                    ? 'border-[#141413] bg-[#DCFCE7]'
                    : rings < challenge.r
                    ? 'border-[#141413] bg-[#FEE2E2]'
                    : 'border-[#D6D3CB] bg-[#F4F3EE]'
                }`}
              >
                <div className="text-xs font-semibold uppercase tracking-wider text-[#52525B]">
                  Head-to-Head
                </div>
                <div className="font-display text-2xl font-bold uppercase text-[#141413]">
                  {rings > challenge.r
                    ? `You beat ${challenge.n}`
                    : rings < challenge.r
                    ? `${challenge.n} won`
                    : `Tie with ${challenge.n}`}
                </div>
                <div className="mt-1 flex items-center justify-center gap-5 font-mono-num text-xs font-semibold text-[#27272A]">
                  <span>You: {rings} ({totalGameWins}-{totalGameLosses})</span>
                  <span className="text-[#52525B]">vs</span>
                  <span>{challenge.n}: {challenge.r} ({challenge.w}-{challenge.l})</span>
                </div>
              </div>
            )}

            <div className="mx-auto flex max-w-3xl flex-wrap justify-center gap-1.5">
              {roundResults.map((res) => (
                <div
                  key={res.round}
                  className={`rounded-md border px-3 py-1.5 text-center text-xs ${
                    res.won
                      ? 'border-[#141413] bg-[#DCFCE7] text-[#15803D]'
                      : 'border-[#141413] bg-[#FEE2E2] text-[#B91C1C]'
                  }`}
                >
                  <div className="text-[10px] font-medium uppercase opacity-80">R{res.round}</div>
                  <div className="font-mono-num font-bold">
                    {res.won ? 'W' : 'L'} {res.seriesScore}
                  </div>
                </div>
              ))}
            </div>

            <div className="mx-auto grid max-w-3xl gap-2 sm:grid-cols-5">
              {POS_COLS.map((pos) => {
                const p = squadByPos[pos];
                return (
                  <div key={pos} className="flex flex-col items-center rounded-md border border-[#D6D3CB] bg-[#F4F3EE] p-2.5">
                    <span className="mb-1 text-[10px] font-semibold text-[#52525B]">{pos}</span>
                    {p && <PlayerAvatar player={p} size="sm" />}
                    <div className="mt-1 line-clamp-1 text-[11px] font-semibold text-[#141413]">{p?.name}</div>
                    {!hideOvr && p && <div className="font-mono-num text-[10px] text-[#141413]">{p.ovr}</div>}
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={copyChallengeLink}
                className="flex items-center gap-1.5 rounded-md bg-[#D9480F] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#B83B0B]"
              >
                {copiedChallenge ? <Check className="h-3.5 w-3.5" /> : <Swords className="h-3.5 w-3.5" />}
                {copiedChallenge ? 'Link copied' : 'Challenge friend'}
              </button>
              <button
                type="button"
                onClick={copyShare}
                className="flex items-center gap-1.5 rounded-md bg-[#141413] px-5 py-2.5 text-xs font-semibold text-[#F7F6F2] hover:bg-[#D9480F] hover:text-white"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy streak'}
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadDynastyCard({
                    mode,
                    challengeNum,
                    rings,
                    totalWins: totalGameWins,
                    totalLosses: totalGameLosses,
                    finalOvr,
                    squadByPos,
                  })
                }
                className="flex items-center gap-1.5 rounded-md border border-[#D97706]/50 bg-[#FEF3C7] px-4 py-2.5 text-xs font-bold uppercase text-[#141413] hover:bg-[#FDE68A]"
                title="Download shareable PNG scorecard"
              >
                <Download className="h-3.5 w-3.5" /> PNG
              </button>
              <button
                type="button"
                onClick={() => resetRun('random')}
                className="flex items-center gap-1.5 rounded-md border border-[#D6D3CB] bg-[#FFFFFF] px-5 py-2.5 text-xs font-semibold text-[#141413] hover:border-[#141413]"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Random board
              </button>
              {mode === 'daily' && (
                <button
                  type="button"
                  onClick={() => resetRun('daily', { dateKey: effectiveDateKey, forceFresh: true })}
                  className="rounded-md border border-[#D6D3CB] bg-[#FFFFFF] px-4 py-2.5 text-xs font-medium text-[#57534E] hover:border-[#141413] hover:text-[#141413]"
                >
                  Replay
                </button>
              )}
              <button
                type="button"
                onClick={onBackHome}
                className="rounded-md border border-[#D6D3CB] bg-[#F4F3EE] px-5 py-2.5 text-xs font-semibold text-[#52525B] hover:text-[#141413]"
              >
                Home
              </button>
            </div>

            <DailyLeaderboardPanel
              mode="dynasty"
              dateKey={effectiveDateKey}
              mySubmission={myLeaderboardSubmission}
            />

            <AdSlot slotKey="dynastySummary" />
          </div>
        )}
      </div>
    </main>
  );
}
