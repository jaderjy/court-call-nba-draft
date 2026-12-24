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
  Swords,
  Trophy,
  Wallet,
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
  const effectiveDateKey = challenge?.d && /^\d{4}-\d{2}-\d{2}$/.test(challenge.d) ? challenge.d : todayKey;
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

  // Game-by-game playoff series ticker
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
      // Uncapped Endless Dynasty! +$1 upgrade cash up to $25, then +0.6 Dynasty Chemistry Boost per ring!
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
    <div className="space-y-3 rounded-3xl border border-slate-800 bg-[#111726]/95 p-4 shadow-2xl sm:p-5">
      {upgradeMode && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-400/50 bg-emerald-950/40 px-4 py-3">
          <div>
            <div className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-emerald-300">
              🏆 Ring #{rings} Secured!
            </div>
            <div className="text-sm font-bold text-white">
              {atMaxCap && userChemBonus > 0 ? (
                <>
                  Cap maxed at $25! You gained <span className="text-amber-300">+0.6 Dynasty Chem</span> (now +{userChemBonus.toFixed(1)} OVR). Swap any position below or defend vs {nextBoss.stage}!
                </>
              ) : (
                <>
                  You earned <span className="text-amber-300">+$1 Upgrade Cash</span>! Swap any position below (refunding outgoing cost) or save it for a bigger jump later.
                </>
              )}
            </div>
          </div>
          <span className="rounded-xl bg-emerald-400 px-3 py-1.5 font-mono-num text-sm font-extrabold text-slate-950">
            ${cashLeft} Unspent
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
          <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-slate-300">
            <span>
              Lineup: <strong className="text-white">{filledCount}/5</strong>
            </span>
            <span className="rounded-lg border border-emerald-500/40 bg-emerald-950/50 px-2.5 py-1 font-mono-num text-sm font-extrabold text-emerald-300">
              ${cashLeft} Left
            </span>
            {userChemBonus > 0 && (
              <span className="rounded-lg border border-amber-400/40 bg-amber-950/40 px-2 py-1 font-mono-num text-xs font-extrabold text-amber-300">
                +{userChemBonus.toFixed(1)} Chem
              </span>
            )}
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
              Defend Title — Round {roundIdx + 2} <ArrowRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={filledCount !== 5 || spent > budgetTotal}
              onClick={() => setStage('matchup')}
              className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-lime-400 to-emerald-400 px-6 py-2.5 font-display text-lg font-bold uppercase tracking-wider text-slate-950 shadow-lg transition hover:brightness-110 disabled:opacity-35"
            >
              Start Endless Dynasty <ArrowRight className="h-4 w-4" />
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
    <main className="arena-grid min-h-[calc(100vh-58px)] px-4 pb-16 pt-6 sm:pt-8">
      <div className="mx-auto max-w-5xl space-y-4">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-lime-500/35 bg-[#111920]/95 p-4 shadow-2xl">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.2em] text-lime-300">
              <Wallet className="h-3.5 w-3.5" />
              {mode === 'daily' ? `Daily Dynasty #${challengeNum}` : 'Random Dynasty Run'}
              {stats.streak > 0 && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] text-amber-300">
                  <Flame className="h-3 w-3" /> {stats.streak}d
                </span>
              )}
              {stats.bestRings > 0 && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] text-emerald-300">
                  <Crown className="h-3 w-3" /> Best: {stats.bestRings}
                </span>
              )}
            </div>
            <h1 className="font-display text-3xl font-bold uppercase text-white sm:text-4xl">
              $15 Endless <span className="text-lime-400">Dynasty</span>
            </h1>
            <p className="text-xs text-slate-400">
              Balanced PG–C lineup under $15. Defend your title endlessly — earn +$1 upgrade cash after every ring &amp; chase Today’s High Score Leaderboard!
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowLeaderboard((v) => !v)}
              className={`flex items-center gap-1 rounded-xl border px-3 py-1.5 text-[11px] font-extrabold uppercase transition ${
                showLeaderboard
                  ? 'border-lime-400 bg-lime-500/20 text-lime-200'
                  : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-lime-400/50'
              }`}
            >
              <Trophy className="h-3.5 w-3.5" /> Leaderboard
            </button>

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

        {/* Friend Challenge Banner */}
        {challenge && stage !== 'summary' && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-400/60 bg-gradient-to-r from-amber-500/20 via-lime-500/15 to-slate-950 px-4 py-3 text-xs font-bold text-amber-100 shadow-lg">
            <div className="flex items-center gap-2">
              <Swords className="h-4 w-4 shrink-0 text-amber-300" />
              <span>
                <strong className="uppercase tracking-wider text-amber-300">
                  ⚔️ Dynasty Challenge from {challenge.n}:
                </strong>{' '}
                Beat <strong>{challenge.r} {challenge.r === 1 ? 'Ring' : 'Rings'}</strong> ({challenge.w}-{challenge.l})!
              </span>
            </div>
            <span className="font-mono-num text-[11px] text-lime-200">
              Current: {rings} 🏆
            </span>
          </div>
        )}

        {/* Header Leaderboard Peek */}
        {showLeaderboard && stage !== 'summary' && (
          <DailyLeaderboardPanel
            mode="dynasty"
            dateKey={effectiveDateKey}
            accent="lime"
            compact
          />
        )}

        {/* Endless Dynasty Streak Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-950/80 px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-3 text-xs font-extrabold">
            <span className="rounded-lg border border-amber-400/50 bg-amber-500/15 px-2.5 py-1 font-mono-num text-amber-200">
              🏆 {rings} {rings === 1 ? 'Ring' : 'Rings'}
            </span>
            <span className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 font-mono-num text-slate-200">
              Record: {totalGameWins}-{totalGameLosses}
            </span>
            <span className="rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-2.5 py-1 font-mono-num text-emerald-300">
              ${budgetTotal} Cap{userChemBonus > 0 ? ` • +${userChemBonus.toFixed(1)} Chem` : ''}
            </span>
          </div>

          <div className="flex max-w-full items-center gap-1.5 overflow-x-auto py-0.5">
            {roundResults.map((res) => (
              <span
                key={res.round}
                className={`shrink-0 rounded-lg border px-2 py-0.5 font-mono-num text-[10px] font-extrabold ${
                  res.won
                    ? 'border-emerald-400/50 bg-emerald-950/40 text-emerald-200'
                    : 'border-rose-500/50 bg-rose-950/40 text-rose-200'
                }`}
              >
                R{res.round} {res.won ? '🏆' : '✕'} {res.seriesScore}
              </span>
            ))}
            {stage !== 'summary' && (
              <span className="shrink-0 rounded-lg border border-amber-400/60 bg-amber-500/20 px-2 py-0.5 font-mono-num text-[10px] font-extrabold text-amber-200">
                R{stage === 'upgrade' ? roundIdx + 2 : roundIdx + 1} NOW
              </span>
            )}
          </div>
        </div>

        {/* STAGE 1: Balanced Build Board */}
        {stage === 'build' && renderBalancedBoard(false)}

        {/* STAGE 2: Boss Matchup Preview & Live Best-of-7 Series */}
        {(stage === 'matchup' || stage === 'simming') && currentBoss && (
          <div className="space-y-4 rounded-3xl border border-amber-400/45 bg-[#111726]/95 p-5 shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.2em] text-amber-300">
                  <Shield className="h-3.5 w-3.5" /> {currentBoss.badge} • {currentBoss.stage} • Best of 7
                  {currentBoss.boost > 0 && (
                    <span className="rounded bg-rose-500/25 px-1.5 py-0.5 text-[9px] text-rose-200">
                      +{currentBoss.boost.toFixed(1)} Boss Boost
                    </span>
                  )}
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
                  <span>Your Squad{userChemBonus > 0 ? ` (+${userChemBonus.toFixed(1)} Chem)` : ''}</span>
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
                  {!hideOvr && (
                    <span>
                      {(currentBoss.metrics.teamOvr + (currentBoss.boost || 0)).toFixed(1)} OVR
                    </span>
                  )}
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
                            ? `🏆 Ring #${rings + 1} Won! (${activeSeries.seriesScore})`
                            : `Dynasty Ended in Round ${roundIdx + 1} (${activeSeries.seriesScore})`}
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
                        {activeSeries.won
                          ? budgetTotal < 25
                            ? 'Upgrade Shop (+$1) →'
                            : 'Next Defense (+0.6 Chem) →'
                          : 'See Dynasty Summary →'}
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
              {rings >= 4 ? <Crown className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
              {rings >= 6
                ? 'Legendary Mythic Dynasty'
                : rings >= 4
                ? 'All-Time Dynasty Run'
                : rings >= 1
                ? `Reached Round ${roundResults.length}`
                : 'First-Round Exit'}
            </div>
            <h2 className="font-display text-4xl font-bold uppercase text-white sm:text-6xl">
              {rings} <span className="text-amber-400">{rings === 1 ? 'Ring' : 'Rings'}</span> Won
            </h2>
            <p className="text-sm font-semibold text-lime-300">
              Playoff Record: {totalGameWins}-{totalGameLosses} • Final Team OVR: {finalOvr}
              {stats.bestRings > 0 ? ` • Personal Best: ${stats.bestRings} Rings` : ''}
            </p>

            {/* Head-to-Head Friend Challenge Verdict */}
            {challenge && (
              <div
                className={`rounded-2xl border p-4 text-center ${
                  rings > challenge.r
                    ? 'border-emerald-400/60 bg-emerald-950/40'
                    : rings < challenge.r
                    ? 'border-rose-500/60 bg-rose-950/40'
                    : 'border-amber-400/60 bg-amber-950/40'
                }`}
              >
                <div className="mb-1 inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.2em] text-amber-300">
                  <Swords className="h-3.5 w-3.5" /> Head-to-Head Verdict
                </div>
                <div className="font-display text-3xl font-bold uppercase text-white">
                  {rings > challenge.r
                    ? `YOU BEAT ${challenge.n.toUpperCase()}!`
                    : rings < challenge.r
                    ? `${challenge.n.toUpperCase()} WON THIS DUEL`
                    : `DEADLOCK TIE WITH ${challenge.n.toUpperCase()}!`}
                </div>
                <div className="mt-2 flex items-center justify-center gap-6 font-mono-num text-sm font-extrabold">
                  <span className="text-emerald-300">
                    You: {rings} 🏆 ({totalGameWins}-{totalGameLosses})
                  </span>
                  <span className="text-slate-500">vs</span>
                  <span className="text-lime-300">
                    {challenge.n}: {challenge.r} 🏆 ({challenge.w}-{challenge.l})
                  </span>
                </div>
              </div>
            )}

            <div className="mx-auto flex max-w-3xl flex-wrap justify-center gap-2">
              {roundResults.map((res) => (
                <div
                  key={res.round}
                  className={`rounded-xl border px-3 py-2 text-center text-xs ${
                    res.won
                      ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200'
                      : 'border-rose-500/40 bg-rose-950/30 text-rose-200'
                  }`}
                >
                  <div className="font-bold uppercase">R{res.round} • {res.stage}</div>
                  <div className="font-mono-num text-base font-extrabold">
                    {res.won ? '🏆' : '❌'} {res.seriesScore}
                  </div>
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
                onClick={copyChallengeLink}
                className="flex items-center gap-2 rounded-2xl bg-gradient-to-r from-lime-400 to-emerald-400 px-6 py-3 text-xs font-extrabold uppercase tracking-wider text-slate-950 shadow-lg hover:brightness-110"
              >
                {copiedChallenge ? <Check className="h-4 w-4" /> : <Swords className="h-4 w-4" />}
                {copiedChallenge ? 'Challenge Link Copied!' : 'Challenge a Friend'}
              </button>
              <button
                type="button"
                onClick={copyShare}
                className="flex items-center gap-2 rounded-2xl bg-amber-400 px-6 py-3 text-xs font-extrabold uppercase tracking-wider text-slate-950 hover:bg-amber-300"
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied ? 'Copied Streak!' : 'Copy Shareable Streak'}
              </button>
              <button
                type="button"
                onClick={() => resetRun('random')}
                className="flex items-center gap-2 rounded-2xl border border-lime-400/50 bg-lime-500/15 px-6 py-3 text-xs font-extrabold uppercase tracking-wider text-lime-200 hover:bg-lime-500/25"
              >
                <RefreshCw className="h-4 w-4" /> New Random Dynasty
              </button>
              <button
                type="button"
                onClick={onBackHome}
                className="flex items-center gap-1.5 rounded-2xl border border-slate-700 bg-slate-900 px-5 py-3 text-xs font-extrabold uppercase tracking-wider text-slate-300 hover:text-white"
              >
                <Trophy className="h-3.5 w-3.5" /> Home
              </button>
            </div>

            {/* Global & Friends Daily Leaderboard */}
            <DailyLeaderboardPanel
              mode="dynasty"
              dateKey={effectiveDateKey}
              mySubmission={myLeaderboardSubmission}
              accent="lime"
            />
          </div>
        )}
      </div>
    </main>
  );
}
