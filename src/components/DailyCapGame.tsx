import { useState, useMemo, useEffect } from 'react';
import {
  ArrowRight,
  Calendar,
  Check,
  Copy,
  Crown,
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
import {
  getTodayDateKey,
  getDailyChallengeNumber,
  buildDailySalaryCapBoard,
  buildDynastyBoss,
  simulateDynastySeries,
  buildDynastyShareText,
} from '../../shared/soloEngine.js';
import { PlayerAvatar } from './PlayerCard';
import { DailyLeaderboardPanel } from './DailyLeaderboardPanel';
import {
  DynastyChallenge,
  buildChallengeUrl,
  readChallengeFromUrl,
} from '../utils/challengeLink';

const POS_COLS = ['PG', 'SG', 'SF', 'PF', 'C'] as const;
type PosKey = typeof POS_COLS[number];

interface SavedDynastyStats {
  streak: number;
  lastPlayedDate: string;
  bestRings: number;
  totalRings: number;
}

const STORAGE_KEY = 'hd_dynasty_v1';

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
  const effectiveDateKey =
    challenge?.d && /^\d{4}-\d{2}-\d{2}$/.test(challenge.d) ? challenge.d : todayKey;
  const challengeNum = useMemo(() => getDailyChallengeNumber(effectiveDateKey), [effectiveDateKey]);

  const [mode, setMode] = useState<'daily' | 'random'>('daily');
  const [seedNonce, setSeedNonce] = useState(0);
  const [hideOvr, setHideOvr] = useState(false);
  const [showLeaderboard, setShowLeaderboard] = useState(false);

  const [stage, setStage] = useState<Stage>('build');
  const [budgetTotal, setBudgetTotal] = useState(15);
  const [userChemBonus, setUserChemBonus] = useState(0);
  const [squadByPos, setSquadByPos] = useState<Record<PosKey, any | null>>({
    PG: null,
    SG: null,
    SF: null,
    PF: null,
    C: null,
  });

  const [roundIdx, setRoundIdx] = useState(0);
  const [activeSeries, setActiveSeries] = useState<any | null>(null);
  const [revealedGames, setRevealedGames] = useState(0);
  const [roundResults, setRoundResults] = useState<any[]>([]);
  const [copied, setCopied] = useState(false);
  const [copiedChallenge, setCopiedChallenge] = useState(false);
  const [stats, setStats] = useState<SavedDynastyStats>(() => loadStats());

  const seedKey = mode === 'daily' ? effectiveDateKey : `rand-${seedNonce}-${todayKey}`;

  const tiers: any[] = useMemo(() => {
    if (mode === 'daily') return buildDailySalaryCapBoard(effectiveDateKey);
    return buildSalaryCapBoard('all-time');
  }, [mode, effectiveDateKey, seedNonce]);

  const currentBoss: any = useMemo(
    () => buildDynastyBoss(roundIdx + 1, seedKey),
    [roundIdx, seedKey]
  );
  const nextBoss: any = useMemo(
    () => buildDynastyBoss(roundIdx + 2, seedKey),
    [roundIdx, seedKey]
  );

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
      setStage('summary');
    }
  };

  const resetRun = (nextMode: 'daily' | 'random') => {
    setMode(nextMode);
    setSeedNonce((n) => n + 1);
    setStage('build');
    setBudgetTotal(15);
    setUserChemBonus(0);
    setSquadByPos({ PG: null, SG: null, SF: null, PF: null, C: null });
    setRoundIdx(0);
    setActiveSeries(null);
    setRevealedGames(0);
    setRoundResults([]);
    setCopied(false);
    setCopiedChallenge(false);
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
    <div className="space-y-3 rounded-xl border border-zinc-800 bg-[#121419] p-4 sm:p-5">
      {upgradeMode && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5">
          <div>
            <div className="text-xs font-semibold text-emerald-300">
              Ring #{rings} won
            </div>
            <div className="text-xs text-zinc-300">
              {atMaxCap && userChemBonus > 0
                ? `Cap maxed at $25. +0.6 chem added (+${userChemBonus.toFixed(1)} total). Swap a slot or play ${nextBoss.stage}.`
                : '+$1 cap added. Swap any position (outgoing cost refunded) or save it.'}
            </div>
          </div>
          <span className="rounded-md bg-emerald-500/20 px-2.5 py-1 font-mono-num text-xs font-bold text-emerald-300">
            ${cashLeft} left
          </span>
        </div>
      )}

      {/* PG | SG | SF | PF | C Headers */}
      <div className="hidden grid-cols-[64px_repeat(5,minmax(0,1fr))] gap-2 px-1 sm:grid">
        <div className="text-center text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
          Cost
        </div>
        {POS_COLS.map((pos) => (
          <div
            key={pos}
            className={`rounded-md border py-1 text-center font-display text-xs font-bold uppercase ${
              squadByPos[pos]
                ? 'border-[#F97316]/60 bg-orange-500/10 text-[#F97316]'
                : 'border-zinc-800 bg-[#0D0F13] text-zinc-400'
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
            className="grid gap-2 rounded-lg border border-zinc-800/80 bg-[#0D0F13] p-2 sm:grid-cols-[64px_repeat(5,minmax(0,1fr))] sm:items-stretch"
          >
            <div className="flex items-center justify-between rounded-md bg-zinc-900 px-2.5 py-1.5 sm:flex-col sm:justify-center sm:px-1">
              <span className="font-mono-num text-base font-bold text-white">${tier.cost}</span>
              <span className="text-[9px] font-medium uppercase text-zinc-500 sm:text-center">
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
                  className={`flex flex-col items-center justify-between rounded-lg border p-2 text-center transition ${
                    selected
                      ? 'border-[#F97316] bg-orange-500/15 ring-1 ring-[#F97316]/60'
                      : 'border-zinc-800 bg-[#121419] hover:border-zinc-600'
                  } disabled:cursor-not-allowed disabled:opacity-30`}
                >
                  <div className="mb-1 text-[9px] font-semibold uppercase text-zinc-500 sm:hidden">
                    {colPos}
                  </div>
                  <PlayerAvatar player={p} size="sm" />
                  <div className="mt-1 line-clamp-1 text-[11px] font-semibold text-white">{p.name}</div>
                  <div className="text-[10px] text-zinc-500">
                    {p.team}
                    {!hideOvr && (
                      <>
                        {' '}• <span className="font-mono-num text-amber-400">{p.ovr}</span>
                      </>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        ))}
      </div>

      {/* Selected Lineup Footer */}
      <div className="rounded-lg border border-zinc-800 bg-[#0D0F13] p-3">
        <div className="mb-3 grid grid-cols-5 gap-1.5">
          {POS_COLS.map((pos) => {
            const p = squadByPos[pos];
            return (
              <div
                key={pos}
                className={`rounded-md border px-2 py-1.5 text-center ${
                  p ? 'border-zinc-700 bg-[#121419]' : 'border-dashed border-zinc-800'
                }`}
              >
                <div className="text-[9px] font-semibold uppercase text-zinc-500">{pos}</div>
                <div className="truncate text-[11px] font-semibold text-white">
                  {p ? p.name.split(' ').slice(-1)[0] : '—'}
                </div>
                {p && (
                  <div className="font-mono-num text-[9px] text-emerald-400">
                    ${p.capCost}{!hideOvr ? ` • ${p.ovr}` : ''}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-zinc-400">
            <span>
              <strong className="text-white">{filledCount}/5</strong> filled
            </span>
            <span className="font-mono-num font-bold text-emerald-400">
              ${cashLeft} left
            </span>
            {userChemBonus > 0 && (
              <span className="font-mono-num font-semibold text-amber-400">
                +{userChemBonus.toFixed(1)} chem
              </span>
            )}
            {!upgradeMode && filledCount > 0 && (
              <button
                type="button"
                onClick={() => setSquadByPos({ PG: null, SG: null, SF: null, PF: null, C: null })}
                className="text-zinc-500 hover:text-zinc-200"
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
              className="flex items-center gap-1.5 rounded-lg bg-[#F97316] px-5 py-2.5 font-display text-base font-bold uppercase tracking-wide text-zinc-950 transition hover:bg-orange-400"
            >
              Round {roundIdx + 2} <ArrowRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={filledCount !== 5 || spent > budgetTotal}
              onClick={() => setStage('matchup')}
              className="flex items-center gap-1.5 rounded-lg bg-[#F97316] px-5 py-2.5 font-display text-base font-bold uppercase tracking-wide text-zinc-950 transition hover:bg-orange-400 disabled:opacity-35"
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
    <main className="min-h-[calc(100vh-56px)] px-4 pb-16 pt-6 sm:pt-8">
      <div className="mx-auto max-w-5xl space-y-4">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-zinc-800 bg-[#121419] p-4 sm:items-center sm:p-5">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-zinc-400">
              <span>{mode === 'daily' ? `Daily #${challengeNum}` : 'Random board'}</span>
              {stats.streak > 0 && (
                <span className="inline-flex items-center gap-1 font-mono-num text-amber-400">
                  <Flame className="h-3 w-3" /> {stats.streak}d
                </span>
              )}
              {stats.bestRings > 0 && (
                <span className="inline-flex items-center gap-1 font-mono-num text-zinc-300">
                  <Crown className="h-3 w-3 text-amber-400" /> Best {stats.bestRings}
                </span>
              )}
            </div>
            <h1 className="font-display text-3xl font-bold uppercase text-white sm:text-4xl">
              $15 Endless Dynasty
            </h1>
            <p className="text-xs text-zinc-500">
              PG–C lineup under $15. +$1 per ring until eliminated.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowLeaderboard((v) => !v)}
              className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                showLeaderboard
                  ? 'border-zinc-500 bg-zinc-800 text-white'
                  : 'border-zinc-800 bg-[#0D0F13] text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
              }`}
            >
              <Trophy className="h-3.5 w-3.5" /> Board
            </button>

            <button
              type="button"
              onClick={() => setHideOvr((v) => !v)}
              className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                hideOvr
                  ? 'border-zinc-500 bg-zinc-800 text-white'
                  : 'border-zinc-800 bg-[#0D0F13] text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
              }`}
            >
              {hideOvr ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              {hideOvr ? 'OVR off' : 'OVR on'}
            </button>

            <div className="flex gap-0.5 rounded-lg border border-zinc-800 bg-[#0D0F13] p-0.5">
              <button
                type="button"
                onClick={() => resetRun('daily')}
                className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                  mode === 'daily' ? 'bg-zinc-800 text-white' : 'text-zinc-500 hover:text-zinc-200'
                }`}
              >
                <Calendar className="h-3 w-3" /> Daily
              </button>
              <button
                type="button"
                onClick={() => resetRun('random')}
                className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                  mode === 'random' ? 'bg-zinc-800 text-white' : 'text-zinc-500 hover:text-zinc-200'
                }`}
              >
                <InfinityIcon className="h-3 w-3" /> Random
              </button>
            </div>
          </div>
        </div>

        {/* Friend Challenge Banner */}
        {challenge && stage !== 'summary' && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#F97316]/50 bg-orange-500/10 px-4 py-2.5 text-xs font-medium text-orange-100">
            <div className="flex items-center gap-2">
              <Swords className="h-4 w-4 shrink-0 text-[#F97316]" />
              <span>
                Challenge from <strong className="text-white">{challenge.n}</strong>: beat{' '}
                <strong className="font-mono-num">
                  {challenge.r} {challenge.r === 1 ? 'ring' : 'rings'}
                </strong>{' '}
                ({challenge.w}-{challenge.l})
              </span>
            </div>
            <span className="font-mono-num text-orange-300">Current: {rings}</span>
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
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-[#0D0F13] px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-4 text-xs font-semibold">
            <span className="inline-flex items-center gap-1.5 font-mono-num text-amber-400">
              <Trophy className="h-3.5 w-3.5" /> {rings} {rings === 1 ? 'ring' : 'rings'}
            </span>
            <span className="font-mono-num text-zinc-300">
              {totalGameWins}-{totalGameLosses}
            </span>
            <span className="font-mono-num text-emerald-400">
              ${budgetTotal} cap{userChemBonus > 0 ? ` • +${userChemBonus.toFixed(1)} chem` : ''}
            </span>
          </div>

          <div className="flex max-w-full items-center gap-1.5 overflow-x-auto py-0.5">
            {roundResults.map((res) => (
              <span
                key={res.round}
                className={`shrink-0 rounded-md border px-2 py-0.5 font-mono-num text-[10px] font-semibold ${
                  res.won
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                    : 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                }`}
              >
                R{res.round} {res.won ? 'W' : 'L'} {res.seriesScore}
              </span>
            ))}
            {stage !== 'summary' && (
              <span className="shrink-0 rounded-md border border-[#F97316]/60 bg-orange-500/15 px-2 py-0.5 font-mono-num text-[10px] font-semibold text-[#F97316]">
                R{stage === 'upgrade' ? roundIdx + 2 : roundIdx + 1}
              </span>
            )}
          </div>
        </div>

        {/* STAGE 1: Build Board */}
        {stage === 'build' && renderBalancedBoard(false)}

        {/* STAGE 2: Matchup & Series */}
        {(stage === 'matchup' || stage === 'simming') && currentBoss && (
          <div className="space-y-4 rounded-xl border border-zinc-800 bg-[#121419] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-zinc-400">
                  <Shield className="h-3.5 w-3.5 text-[#F97316]" />
                  <span>
                    Round {currentBoss.round} • {currentBoss.stage} • Best of 7
                  </span>
                  {currentBoss.boost > 0 && (
                    <span className="rounded bg-rose-500/15 px-1.5 py-0.5 font-mono-num text-[10px] font-semibold text-rose-300">
                      +{currentBoss.boost.toFixed(1)} boost
                    </span>
                  )}
                </div>
                <h2 className="font-display text-3xl font-bold uppercase text-white sm:text-4xl">
                  Your Squad <span className="text-zinc-500">vs</span> {currentBoss.name}
                </h2>
              </div>
              {stage === 'simming' && (
                <div className="rounded-lg border border-zinc-800 bg-[#0D0F13] px-4 py-2 font-mono-num text-2xl font-bold text-white">
                  <span className={liveUserWins >= liveBossWins ? 'text-emerald-400' : 'text-zinc-300'}>
                    {liveUserWins}
                  </span>
                  <span className="mx-2 text-zinc-600">–</span>
                  <span className={liveBossWins > liveUserWins ? 'text-rose-400' : 'text-zinc-300'}>
                    {liveBossWins}
                  </span>
                </div>
              )}
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-lg border border-zinc-800 bg-[#0D0F13] p-3">
                <div className="mb-2 flex items-center justify-between text-xs font-semibold uppercase text-zinc-400">
                  <span>Your squad{userChemBonus > 0 ? ` (+${userChemBonus.toFixed(1)})` : ''}</span>
                  {activeSeries && !hideOvr && (
                    <span className="font-mono-num text-emerald-400">{activeSeries.userOvr} OVR</span>
                  )}
                </div>
                <div className="space-y-1.5">
                  {POS_COLS.map((pos) => {
                    const p = squadByPos[pos];
                    return (
                      <div key={pos} className="flex items-center gap-2.5 rounded-md bg-[#121419] px-2.5 py-1.5">
                        <span className="w-7 text-[10px] font-bold text-zinc-500">{pos}</span>
                        {p && <PlayerAvatar player={p} size="xs" />}
                        <span className="flex-1 truncate text-xs font-semibold text-white">{p?.name}</span>
                        {p && (
                          <span className="font-mono-num text-[11px] font-semibold text-amber-400">
                            {!hideOvr ? p.ovr : `$${p.capCost}`}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-lg border border-zinc-800 bg-[#0D0F13] p-3">
                <div className="mb-2 flex items-center justify-between text-xs font-semibold uppercase text-zinc-400">
                  <span>{currentBoss.name}</span>
                  {!hideOvr && (
                    <span className="font-mono-num text-rose-400">
                      {(currentBoss.metrics.teamOvr + (currentBoss.boost || 0)).toFixed(1)} OVR
                    </span>
                  )}
                </div>
                <div className="space-y-1.5">
                  {currentBoss.squad.map((p: any) => (
                    <div key={p.id} className="flex items-center gap-2.5 rounded-md bg-[#121419] px-2.5 py-1.5">
                      <span className="w-7 text-[10px] font-bold text-zinc-500">{p.slotPos}</span>
                      <PlayerAvatar player={p} size="xs" />
                      <span className="flex-1 truncate text-xs font-semibold text-white">{p.name}</span>
                      {!hideOvr && (
                        <span className="font-mono-num text-[11px] font-semibold text-amber-400">{p.ovr}</span>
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
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#F97316] py-3.5 font-display text-xl font-bold uppercase tracking-wide text-zinc-950 transition hover:bg-orange-400"
              >
                <Play className="h-4 w-4 fill-zinc-950" /> Sim Best of 7
              </button>
            )}

            {stage === 'simming' && activeSeries && (
              <div className="space-y-2.5">
                <div className="space-y-1.5">
                  {activeSeries.games.slice(0, revealedGames).map((g: any) => (
                    <div
                      key={g.game}
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3.5 py-2 text-xs animate-slide-up ${
                        g.userWon
                          ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-100'
                          : 'border-rose-500/35 bg-rose-500/10 text-rose-100'
                      }`}
                    >
                      <span className="font-mono-num font-bold">
                        G{g.game}{g.ot ? ' OT' : ''} • {g.userScore}–{g.bossScore}
                      </span>
                      <span className="flex-1 text-center text-[11px] text-zinc-200 sm:text-left">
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
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 py-2.5 text-xs font-semibold text-zinc-200 hover:border-zinc-500"
                  >
                    <FastForward className="h-3.5 w-3.5" /> Skip series
                  </button>
                ) : (
                  <div
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4 ${
                      activeSeries.won
                        ? 'border-emerald-500/40 bg-emerald-500/10'
                        : 'border-rose-500/40 bg-rose-500/10'
                    }`}
                  >
                    <div>
                      <div className="font-display text-2xl font-bold uppercase text-white">
                        {activeSeries.won
                          ? `Ring #${rings + 1} (${activeSeries.seriesScore})`
                          : `Out in Round ${roundIdx + 1} (${activeSeries.seriesScore})`}
                      </div>
                      {activeSeries.mvp && (
                        <div className="text-xs text-zinc-300">
                          MVP: <strong className="text-white">{activeSeries.mvp.name}</strong> ({activeSeries.mvp.statLine})
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={finishSeriesBeat}
                      className="flex items-center gap-1.5 rounded-lg bg-[#F97316] px-5 py-2.5 font-display text-base font-bold uppercase text-zinc-950 hover:bg-orange-400"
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
          <div className="space-y-4 rounded-xl border border-zinc-800 bg-[#121419] p-6 text-center animate-slide-up">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                {rings >= 1 ? `Reached Round ${roundResults.length}` : 'Eliminated Round 1'}
              </div>
              <h2 className="font-display text-4xl font-bold uppercase text-white sm:text-6xl">
                {rings} <span className="text-[#F97316]">{rings === 1 ? 'ring' : 'rings'}</span>
              </h2>
              <p className="mt-1 font-mono-num text-xs text-zinc-400">
                {totalGameWins}-{totalGameLosses} playoffs • {finalOvr} final OVR
                {stats.bestRings > 0 ? ` • Best ${stats.bestRings}` : ''}
              </p>
            </div>

            {challenge && (
              <div
                className={`rounded-lg border p-4 text-center ${
                  rings > challenge.r
                    ? 'border-emerald-500/40 bg-emerald-500/10'
                    : rings < challenge.r
                    ? 'border-rose-500/40 bg-rose-500/10'
                    : 'border-zinc-700 bg-[#0D0F13]'
                }`}
              >
                <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Head-to-Head
                </div>
                <div className="font-display text-2xl font-bold uppercase text-white">
                  {rings > challenge.r
                    ? `You beat ${challenge.n}`
                    : rings < challenge.r
                    ? `${challenge.n} won`
                    : `Tie with ${challenge.n}`}
                </div>
                <div className="mt-1 flex items-center justify-center gap-5 font-mono-num text-xs font-semibold text-zinc-300">
                  <span>You: {rings} ({totalGameWins}-{totalGameLosses})</span>
                  <span className="text-zinc-600">vs</span>
                  <span>{challenge.n}: {challenge.r} ({challenge.w}-{challenge.l})</span>
                </div>
              </div>
            )}

            <div className="mx-auto flex max-w-3xl flex-wrap justify-center gap-1.5">
              {roundResults.map((res) => (
                <div
                  key={res.round}
                  className={`rounded-lg border px-3 py-1.5 text-center text-xs ${
                    res.won
                      ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                      : 'border-rose-500/35 bg-rose-500/10 text-rose-200'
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
                  <div key={pos} className="flex flex-col items-center rounded-lg border border-zinc-800 bg-[#0D0F13] p-2.5">
                    <span className="mb-1 text-[10px] font-semibold text-zinc-500">{pos}</span>
                    {p && <PlayerAvatar player={p} size="sm" />}
                    <div className="mt-1 line-clamp-1 text-[11px] font-semibold text-white">{p?.name}</div>
                    {!hideOvr && p && <div className="font-mono-num text-[10px] text-amber-400">{p.ovr}</div>}
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={copyChallengeLink}
                className="flex items-center gap-1.5 rounded-lg bg-[#F97316] px-5 py-2.5 text-xs font-semibold text-zinc-950 hover:bg-orange-400"
              >
                {copiedChallenge ? <Check className="h-3.5 w-3.5" /> : <Swords className="h-3.5 w-3.5" />}
                {copiedChallenge ? 'Link copied' : 'Challenge friend'}
              </button>
              <button
                type="button"
                onClick={copyShare}
                className="flex items-center gap-1.5 rounded-lg bg-zinc-100 px-5 py-2.5 text-xs font-semibold text-zinc-950 hover:bg-white"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy streak'}
              </button>
              <button
                type="button"
                onClick={() => resetRun('random')}
                className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-5 py-2.5 text-xs font-semibold text-zinc-200 hover:border-zinc-500"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Random board
              </button>
              <button
                type="button"
                onClick={onBackHome}
                className="rounded-lg border border-zinc-800 bg-[#0D0F13] px-5 py-2.5 text-xs font-semibold text-zinc-400 hover:text-white"
              >
                Home
              </button>
            </div>

            <DailyLeaderboardPanel
              mode="dynasty"
              dateKey={effectiveDateKey}
              mySubmission={myLeaderboardSubmission}
            />
          </div>
        )}
      </div>
    </main>
  );
}
