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
  Sparkles,
  Trophy,
  Wallet,
} from 'lucide-react';
import { buildSalaryCapBoard } from '../../shared/players.js';
import {
  getTodayDateKey,
  getDailyChallengeNumber,
  buildDailySalaryCapBoard,
  buildGauntletBosses,
  simulateGauntletSeries,
  buildGauntletShareText,
} from '../../shared/soloEngine.js';
import { PlayerAvatar } from './PlayerCard';

const POS_COLS = ['PG', 'SG', 'SF', 'PF', 'C'] as const;
type PosKey = typeof POS_COLS[number];

interface SavedGauntletStats {
  streak: number;
  lastPlayedDate: string;
  titles: number;
  bestRound: number;
}

const STORAGE_KEY = 'hd_gauntlet_v1';

function loadStats(): SavedGauntletStats {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return { streak: 0, lastPlayedDate: '', titles: 0, bestRound: 0 };
}

function saveStats(s: SavedGauntletStats) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {}
}

type Stage = 'build' | 'matchup' | 'simming' | 'upgrade' | 'summary';

export function DailyCapGame({ onBackHome }: { onBackHome: () => void }) {
  const todayKey = useMemo(() => getTodayDateKey(), []);
  const challengeNum = useMemo(() => getDailyChallengeNumber(todayKey), [todayKey]);

  const [mode, setMode] = useState<'daily' | 'random'>('daily');
  const [seedNonce, setSeedNonce] = useState(0);
  const [hideOvr, setHideOvr] = useState(false);

  const [stage, setStage] = useState<Stage>('build');
  const [budgetTotal, setBudgetTotal] = useState(15);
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
  const [stats, setStats] = useState<SavedGauntletStats>(() => loadStats());

  const seedKey = mode === 'daily' ? todayKey : `rand-${seedNonce}-${todayKey}`;

  const tiers: any[] = useMemo(() => {
    if (mode === 'daily') return buildDailySalaryCapBoard(todayKey);
    return buildSalaryCapBoard('all-time');
  }, [mode, todayKey, seedNonce]);

  const bosses: any[] = useMemo(() => buildGauntletBosses(seedKey), [seedKey]);
  const currentBoss = bosses[roundIdx] || bosses[bosses.length - 1];

  const spent = POS_COLS.reduce((sum, pos) => sum + (squadByPos[pos]?.capCost || 0), 0);
  const cashLeft = budgetTotal - spent;
  const filledCount = POS_COLS.filter((pos) => Boolean(squadByPos[pos])).length;

  // Game-by-game playoff series ticker
  useEffect(() => {
    if (stage !== 'simming' || !activeSeries) return;
    if (revealedGames >= activeSeries.games.length) return;
    const id = setTimeout(() => {
      setRevealedGames((g) => g + 1);
    }, 420);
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
    const sim = simulateGauntletSeries(squadByPos, currentBoss, roundIdx, seedKey);
    setActiveSeries(sim);
    setRevealedGames(1);
    setStage('simming');
  };

  const finishSeriesBeat = () => {
    if (!activeSeries) return;
    const nextResults = [...roundResults, activeSeries];
    setRoundResults(nextResults);

    if (activeSeries.won && roundIdx < 3) {
      // Award +$2 bonus upgrade cash between rounds!
      setBudgetTotal((b) => b + activeSeries.rewardCash);
      setStage('upgrade');
    } else {
      // Champion or Eliminated
      const wonAll = activeSeries.won && roundIdx === 3;
      if (mode === 'daily') {
        const prev = loadStats();
        const alreadyToday = prev.lastPlayedDate === todayKey;
        const updated: SavedGauntletStats = {
          streak: alreadyToday ? prev.streak : prev.streak + 1,
          lastPlayedDate: todayKey,
          titles: prev.titles + (wonAll && !alreadyToday ? 1 : 0),
          bestRound: Math.max(prev.bestRound || 0, wonAll ? 4 : roundIdx + 1),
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
    setSquadByPos({ PG: null, SG: null, SF: null, PF: null, C: null });
    setRoundIdx(0);
    setActiveSeries(null);
    setRevealedGames(0);
    setRoundResults([]);
    setCopied(false);
  };

  const copyShare = () => {
    const wonAll = roundResults.length === 4 && roundResults[3]?.won;
    const text = buildGauntletShareText({
      mode,
      challengeNum,
      roundResults,
      wonAll,
    });
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const renderBalancedBoard = (upgradeMode: boolean) => (
    <div className="space-y-3 rounded-3xl border border-slate-800 bg-[#111726]/95 p-4 shadow-2xl sm:p-5">
      {upgradeMode && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-400/50 bg-emerald-950/40 px-4 py-3">
          <div>
            <div className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-emerald-300">
              Series Victory Bonus!
            </div>
            <div className="text-sm font-bold text-white">
              You earned <span className="text-amber-300">+$2 Upgrade Cash</span>! Swap any position below to strengthen your squad for {bosses[roundIdx + 1]?.stage}.
            </div>
          </div>
          <span className="rounded-xl bg-emerald-400 px-3 py-1.5 font-mono-num text-sm font-extrabold text-slate-950">
            ${cashLeft} Available
          </span>
        </div>
      )}

      {/* Crisp PG | SG | SF | PF | C Column Headers */}
      <div className="hidden grid-cols-[72px_repeat(5,minmax(0,1fr))] gap-2 px-1 sm:grid">
        <div className="text-center text-[10px] font-extrabold uppercase tracking-widest text-slate-500">
          Price
        </div>
        {POS_COLS.map((pos) => (
          <div
            key={pos}
            className={`rounded-lg border py-1 text-center font-display text-sm font-bold uppercase ${
              squadByPos[pos]
                ? 'border-lime-400/50 bg-lime-500/15 text-lime-200'
                : 'border-slate-800 bg-slate-900/70 text-slate-300'
            }`}
          >
            {pos} {squadByPos[pos] ? '✓' : ''}
          </div>
        ))}
      </div>

      {/* 5 Price Rows */}
      <div className="space-y-2">
        {tiers.map((tier) => (
          <div
            key={tier.cost}
            className="grid gap-2 rounded-2xl border border-slate-800 bg-slate-950/70 p-2 sm:grid-cols-[72px_repeat(5,minmax(0,1fr))] sm:items-stretch"
          >
            <div className="flex items-center justify-between rounded-xl bg-amber-500/15 px-3 py-1.5 sm:flex-col sm:justify-center sm:px-1">
              <span className="font-mono-num text-lg font-extrabold text-amber-300">${tier.cost}</span>
              <span className="text-[9px] font-bold uppercase tracking-wider text-amber-200/75 sm:text-center">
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
                  className={`flex flex-col items-center justify-between rounded-xl border p-2 text-center transition ${
                    selected
                      ? 'border-lime-400 bg-lime-500/20 ring-1 ring-lime-400'
                      : 'border-slate-800 bg-slate-900/80 hover:border-amber-400/60'
                  } disabled:cursor-not-allowed disabled:opacity-30`}
                >
                  <div className="mb-1 text-[9px] font-extrabold uppercase text-slate-400 sm:hidden">
                    {colPos}
                  </div>
                  <PlayerAvatar player={p} size="sm" />
                  <div className="mt-1 line-clamp-1 text-[11px] font-bold text-white">{p.name}</div>
                  <div className="text-[9px] font-semibold text-slate-400">
                    {p.team}
                    {!hideOvr && (
                      <>
                        {' '}• <span className="text-amber-300">{p.ovr}</span>
                      </>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        ))}
      </div>

      {/* Selected PG–C Lineup Strip + Action */}
      <div className="rounded-2xl border border-slate-700 bg-slate-950/90 p-3.5">
        <div className="mb-3 grid grid-cols-5 gap-1.5">
          {POS_COLS.map((pos) => {
            const p = squadByPos[pos];
            return (
              <div
                key={pos}
                className={`rounded-xl border px-2 py-1.5 text-center ${
                  p ? 'border-lime-500/40 bg-lime-950/25' : 'border-dashed border-slate-800 bg-slate-900/40'
                }`}
              >
                <div className="text-[9px] font-extrabold uppercase text-slate-400">{pos}</div>
                <div className="truncate text-[11px] font-bold text-white">
                  {p ? p.name.split(' ').slice(-1)[0] : '—'}
                </div>
                {p && (
                  <div className="font-mono-num text-[9px] font-bold text-emerald-300">
                    ${p.capCost}{!hideOvr ? ` • ${p.ovr}` : ''}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-xs font-bold text-slate-300">
            <span>
              Lineup: <strong className="text-white">{filledCount}/5</strong>
            </span>
            <span className="rounded-lg border border-emerald-500/40 bg-emerald-950/50 px-2.5 py-1 font-mono-num text-sm font-extrabold text-emerald-300">
              ${cashLeft} Left
            </span>
            {!upgradeMode && filledCount > 0 && (
              <button
                type="button"
                onClick={() => setSquadByPos({ PG: null, SG: null, SF: null, PF: null, C: null })}
                className="text-[11px] text-slate-400 hover:text-rose-300"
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
              className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 px-6 py-2.5 font-display text-lg font-bold uppercase tracking-wider text-slate-950 shadow-lg hover:brightness-110"
            >
              Face {bosses[roundIdx + 1]?.stage} <ArrowRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={filledCount !== 5 || spent > budgetTotal}
              onClick={() => setStage('matchup')}
              className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-lime-400 to-emerald-400 px-6 py-2.5 font-display text-lg font-bold uppercase tracking-wider text-slate-950 shadow-lg transition hover:brightness-110 disabled:opacity-35"
            >
              Start Playoff Gauntlet <ArrowRight className="h-4 w-4" />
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
  const wonAll = roundResults.length === 4 && roundResults[3]?.won;

  return (
    <main className="arena-grid min-h-[calc(100vh-58px)] px-4 pb-16 pt-6 sm:pt-8">
      <div className="mx-auto max-w-5xl space-y-4">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-lime-500/35 bg-[#111920]/95 p-4 shadow-2xl">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.2em] text-lime-300">
              <Wallet className="h-3.5 w-3.5" />
              {mode === 'daily' ? `Daily Gauntlet #${challengeNum}` : 'Random Gauntlet'}
              {stats.streak > 0 && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] text-amber-300">
                  <Flame className="h-3 w-3" /> {stats.streak}d
                </span>
              )}
              {stats.titles > 0 && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] text-emerald-300">
                  <Crown className="h-3 w-3" /> {stats.titles}
                </span>
              )}
            </div>
            <h1 className="font-display text-3xl font-bold uppercase text-white sm:text-4xl">
              $15 Playoff <span className="text-lime-400">Gauntlet</span>
            </h1>
            <p className="text-xs text-slate-400">
              Balanced PG–C lineup under $15. Beat 4 escalating Playoff Bosses — earn +$2 upgrade cash after every win!
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setHideOvr((v) => !v)}
              className={`flex items-center gap-1 rounded-xl border px-3 py-1.5 text-[11px] font-extrabold uppercase ${
                hideOvr
                  ? 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                  : 'border-slate-700 bg-slate-900 text-slate-300'
              }`}
            >
              {hideOvr ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              {hideOvr ? 'OVR Hidden' : 'Show OVR'}
            </button>

            <div className="flex gap-1 rounded-xl border border-slate-700 bg-slate-950/90 p-1">
              <button
                type="button"
                onClick={() => resetRun('daily')}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-extrabold uppercase ${
                  mode === 'daily' ? 'bg-lime-400 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Calendar className="h-3 w-3" /> Daily
              </button>
              <button
                type="button"
                onClick={() => resetRun('random')}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-extrabold uppercase ${
                  mode === 'random' ? 'bg-amber-400 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                <InfinityIcon className="h-3 w-3" /> Random
              </button>
            </div>
          </div>
        </div>

        {/* 4-Round Bracket Stepper */}
        <div className="grid grid-cols-4 gap-2">
          {bosses.map((b, idx) => {
            const res = roundResults[idx];
            const isCurrent = idx === roundIdx && (stage === 'matchup' || stage === 'simming');
            return (
              <div
                key={b.round}
                className={`rounded-xl border px-2.5 py-2 text-center transition ${
                  res
                    ? res.won
                      ? 'border-emerald-400/60 bg-emerald-950/40 text-emerald-200'
                      : 'border-rose-500/60 bg-rose-950/40 text-rose-200'
                    : isCurrent
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/40'
                    : 'border-slate-800 bg-slate-950/60 text-slate-500'
                }`}
              >
                <div className="text-[9px] font-extrabold uppercase tracking-wider">{b.badge}</div>
                <div className="truncate text-[11px] font-bold">
                  {res ? (res.won ? `Won ${res.seriesScore}` : `Lost ${res.seriesScore}`) : b.stage}
                </div>
              </div>
            );
          })}
        </div>

        {/* STAGE 1: Balanced Build Board */}
        {stage === 'build' && renderBalancedBoard(false)}

        {/* STAGE 2: Boss Matchup Preview & Live Best-of-7 Series */}
        {(stage === 'matchup' || stage === 'simming') && currentBoss && (
          <div className="space-y-4 rounded-3xl border border-amber-400/45 bg-[#111726]/95 p-5 shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.2em] text-amber-300">
                  <Shield className="h-3.5 w-3.5" /> {currentBoss.badge} • Best of 7
                </div>
                <h2 className="font-display text-3xl font-bold uppercase text-white sm:text-4xl">
                  Your Squad <span className="text-amber-400">vs</span> {currentBoss.name}
                </h2>
              </div>
              {stage === 'simming' && (
                <div className="rounded-2xl border border-slate-700 bg-slate-950 px-4 py-2 font-mono-num text-2xl font-extrabold text-white">
                  <span className={liveUserWins >= liveBossWins ? 'text-emerald-400' : 'text-slate-300'}>
                    {liveUserWins}
                  </span>
                  <span className="mx-2 text-slate-600">–</span>
                  <span className={liveBossWins > liveUserWins ? 'text-rose-400' : 'text-slate-300'}>
                    {liveBossWins}
                  </span>
                </div>
              )}
            </div>

            {/* Side-by-Side Lineups */}
            <div className="grid gap-3 md:grid-cols-2">
              {/* User Squad */}
              <div className="rounded-2xl border border-emerald-500/35 bg-slate-950/75 p-3">
                <div className="mb-2 flex items-center justify-between text-xs font-extrabold uppercase text-emerald-300">
                  <span>Your Squad</span>
                  {activeSeries && !hideOvr && <span>{activeSeries.userOvr} OVR</span>}
                </div>
                <div className="space-y-1.5">
                  {POS_COLS.map((pos) => {
                    const p = squadByPos[pos];
                    return (
                      <div key={pos} className="flex items-center gap-2.5 rounded-xl bg-slate-900/90 px-2.5 py-1.5">
                        <span className="w-7 text-[10px] font-extrabold text-emerald-300">{pos}</span>
                        {p && <PlayerAvatar player={p} size="xs" />}
                        <span className="flex-1 truncate text-xs font-bold text-white">{p?.name}</span>
                        {p && (
                          <span className="font-mono-num text-[11px] font-bold text-amber-300">
                            {!hideOvr ? p.ovr : `$${p.capCost}`}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Boss Squad */}
              <div className="rounded-2xl border border-rose-500/35 bg-slate-950/75 p-3">
                <div className="mb-2 flex items-center justify-between text-xs font-extrabold uppercase text-rose-300">
                  <span>{currentBoss.name}</span>
                  {!hideOvr && <span>{currentBoss.metrics.teamOvr} OVR</span>}
                </div>
                <div className="space-y-1.5">
                  {currentBoss.squad.map((p: any) => (
                    <div key={p.id} className="flex items-center gap-2.5 rounded-xl bg-slate-900/90 px-2.5 py-1.5">
                      <span className="w-7 text-[10px] font-extrabold text-rose-300">{p.slotPos}</span>
                      <PlayerAvatar player={p} size="xs" />
                      <span className="flex-1 truncate text-xs font-bold text-white">{p.name}</span>
                      {!hideOvr && (
                        <span className="font-mono-num text-[11px] font-bold text-amber-300">{p.ovr}</span>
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
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 py-4 font-display text-2xl font-bold uppercase tracking-wider text-slate-950 shadow-lg transition hover:brightness-110"
              >
                <Play className="h-5 w-5 fill-slate-950" /> Play Best-of-7 Series
              </button>
            )}

            {stage === 'simming' && activeSeries && (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  {activeSeries.games.slice(0, revealedGames).map((g: any) => (
                    <div
                      key={g.game}
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs animate-slide-up ${
                        g.userWon
                          ? 'border-emerald-500/40 bg-emerald-950/25 text-emerald-100'
                          : 'border-rose-500/40 bg-rose-950/25 text-rose-100'
                      }`}
                    >
                      <span className="font-mono-num font-extrabold">
                        G{g.game}{g.ot ? ' (OT)' : ''}: {g.userScore}–{g.bossScore}
                      </span>
                      <span className="flex-1 text-center text-[11px] font-medium text-slate-200 sm:text-left">
                        {g.highlight}
                      </span>
                      <span className="rounded bg-slate-950/70 px-2 py-0.5 text-[10px] font-extrabold uppercase">
                        {g.userWon ? 'WIN' : 'LOSS'}
                      </span>
                    </div>
                  ))}
                </div>

                {!seriesDone ? (
                  <button
                    type="button"
                    onClick={() => setRevealedGames(activeSeries.games.length)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 py-2.5 text-xs font-extrabold uppercase text-slate-200 hover:border-amber-400"
                  >
                    <FastForward className="h-4 w-4" /> Skip To End of Series
                  </button>
                ) : (
                  <div className="space-y-3 pt-1">
                    <div
                      className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 ${
                        activeSeries.won
                          ? 'border-emerald-400/60 bg-emerald-950/40'
                          : 'border-rose-500/60 bg-rose-950/40'
                      }`}
                    >
                      <div>
                        <div className="font-display text-2xl font-bold uppercase text-white">
                          {activeSeries.won
                            ? roundIdx === 3
                              ? '🏆 YOU WON THE FINALS!'
                              : `Series Win! (${activeSeries.seriesScore})`
                            : `Eliminated in ${currentBoss.stage} (${activeSeries.seriesScore})`}
                        </div>
                        {activeSeries.mvp && (
                          <div className="text-xs text-slate-300">
                            Series MVP: <strong className="text-amber-300">{activeSeries.mvp.name}</strong> ({activeSeries.mvp.statLine})
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={finishSeriesBeat}
                        className="flex items-center gap-1.5 rounded-xl bg-amber-400 px-5 py-2.5 font-display text-lg font-bold uppercase text-slate-950 hover:bg-amber-300"
                      >
                        {activeSeries.won && roundIdx < 3 ? 'Upgrade Squad (+$2) →' : 'See Final Summary →'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* STAGE 3: Between-Round Upgrade Shop */}
        {stage === 'upgrade' && renderBalancedBoard(true)}

        {/* STAGE 4: Final Summary */}
        {stage === 'summary' && (
          <div className="space-y-4 rounded-3xl border border-amber-400/50 bg-gradient-to-br from-[#1E190C] via-[#111726] to-[#0A0D14] p-6 text-center shadow-2xl animate-slide-up">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-1 text-[11px] font-extrabold uppercase tracking-[0.2em] text-amber-300">
              {wonAll ? <Crown className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
              {wonAll ? 'Undisputed Gauntlet Champion' : `Reached ${bosses[roundResults.length - 1]?.stage || 'Round 1'}`}
            </div>
            <h2 className="font-display text-4xl font-bold uppercase text-white sm:text-6xl">
              {wonAll ? (
                <>
                  Gauntlet <span className="text-amber-400">Cleared!</span>
                </>
              ) : (
                <>
                  Run Over — <span className="text-rose-400">Try Again!</span>
                </>
              )}
            </h2>

            <div className="mx-auto grid max-w-2xl grid-cols-2 gap-2 sm:grid-cols-4">
              {roundResults.map((res) => (
                <div
                  key={res.round}
                  className={`rounded-xl border p-2.5 text-center text-xs ${
                    res.won
                      ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200'
                      : 'border-rose-500/40 bg-rose-950/30 text-rose-200'
                  }`}
                >
                  <div className="font-bold uppercase">{res.stage}</div>
                  <div className="font-mono-num text-base font-extrabold">{res.seriesScore}</div>
                </div>
              ))}
            </div>

            <div className="mx-auto grid max-w-3xl gap-2 sm:grid-cols-5">
              {POS_COLS.map((pos) => {
                const p = squadByPos[pos];
                return (
                  <div key={pos} className="flex flex-col items-center rounded-2xl border border-slate-800 bg-slate-950/80 p-3">
                    <span className="mb-1 rounded bg-slate-800 px-2 py-0.5 text-[9px] font-extrabold text-amber-300">{pos}</span>
                    {p && <PlayerAvatar player={p} size="sm" />}
                    <div className="mt-1 line-clamp-1 text-[11px] font-bold text-white">{p?.name}</div>
                    {!hideOvr && p && <div className="text-[10px] text-amber-300">{p.ovr} OVR</div>}
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap justify-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={copyShare}
                className="flex items-center gap-2 rounded-2xl bg-amber-400 px-6 py-3 text-xs font-extrabold uppercase tracking-wider text-slate-950 hover:bg-amber-300"
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied ? 'Copied Bracket!' : 'Copy Shareable Bracket'}
              </button>
              <button
                type="button"
                onClick={() => resetRun('random')}
                className="flex items-center gap-2 rounded-2xl border border-lime-400/50 bg-lime-500/15 px-6 py-3 text-xs font-extrabold uppercase tracking-wider text-lime-200 hover:bg-lime-500/25"
              >
                <RefreshCw className="h-4 w-4" /> New Random Gauntlet
              </button>
              <button
                type="button"
                onClick={onBackHome}
                className="flex items-center gap-1.5 rounded-2xl border border-slate-700 bg-slate-900 px-5 py-3 text-xs font-extrabold uppercase tracking-wider text-slate-300 hover:text-white"
              >
                <Trophy className="h-3.5 w-3.5" /> Home
              </button>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
