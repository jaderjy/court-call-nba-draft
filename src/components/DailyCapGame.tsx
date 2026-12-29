import { local } from '../utils/browserStorage';
import { trackPlay } from '../utils/playMetrics';
import { useState, useMemo, useEffect } from 'react';
import {
  ArrowRight,
  Calendar,
  Check,
  Copy,
  Crown,
  Download,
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
import { AdSlot } from './AdSlot';
import { DailyLeaderboardPanel } from './DailyLeaderboardPanel';
import { downloadDynastyCard } from '../utils/matchupCard';
import {
  DynastyChallenge,
  buildChallengeUrl,
  readChallengeFromUrl,
} from '../utils/challengeLink';
import { getRecentArchiveDates } from '../utils/dailyArchive';
import { copyText } from '../utils/copyText';
import { daysBetween, nextDailyStreak } from '../../shared/dailyCalendar.js';
import { useEasternDate } from '../utils/useEasternDate';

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
    if (raw) return JSON.parse(raw);
    const oldRaw = local.getItem('hd_gauntlet_v1');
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
    local.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {}
}

type Stage = 'build' | 'matchup' | 'simming' | 'upgrade' | 'summary';

export function DailyCapGame({ onBackHome }: { onBackHome: () => void }) {
  useEffect(() => trackPlay('entry', 'dynasty'), []);
  const todayKey = useEasternDate();
  const incoming = useMemo(() => readChallengeFromUrl<DynastyChallenge>(), []);
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const initialDateKey =
    incoming?.d && /^\d{4}-\d{2}-\d{2}$/.test(incoming.d) && incoming.d <= todayKey ? incoming.d : todayKey;
  const [selectedDateKey, setSelectedDateKey] = useState<string>(initialDateKey);
  const effectiveDateKey = selectedDateKey;
  const challengeNum = useMemo(() => getDailyChallengeNumber(effectiveDateKey), [effectiveDateKey]);
  const archiveDates = useMemo(() => getRecentArchiveDates(todayKey, 30), [todayKey]);

  const [mode, setMode] = useState<'daily' | 'random'>(() => params.get('mode') === 'random' ? 'random' : 'daily');
  const [practiceReplay, setPracticeReplay] = useState(false);
  const challenge = mode === 'daily' && !practiceReplay && incoming?.d === effectiveDateKey ? incoming : null;
  const initialSavedRun = useMemo(
    () => mode === 'daily' ? loadDynastyRuns()[initialDateKey] || null : null,
    []
  );
  const featuredPick = useMemo(() => {
    if (initialSavedRun || mode !== 'daily' || !params.has('pick')) return null;
    for (const tier of buildDailySalaryCapBoard(initialDateKey)) {
      const index = tier.players.findIndex((player: { id: string }) => player.id === params.get('pick'));
      if (index !== -1) return { position: POS_COLS[index], player: { ...tier.players[index], capCost: tier.cost } };
    }
    return null;
  }, []);
  const [activePosition, setActivePosition] = useState<PosKey>(() => featuredPick?.position ?? 'PG');
  const [seedNonce, setSeedNonce] = useState(0);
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
        ...(featuredPick ? { [featuredPick.position]: featuredPick.player } : {}),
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
    trackPlay('first_action', 'dynasty');
    const newSpent = spent - (existing?.capCost || 0) + cost;
    if (newSpent > budgetTotal) return;
    setSquadByPos((prev) => ({ ...prev, [colPos]: { ...player, capCost: cost, boardPos: colPos } }));
  };

  const handlePlaySeries = () => {
    if (filledCount !== 5) return;
    const sim = {
      ...simulateDynastySeries(squadByPos, currentBoss, roundIdx + 1, seedKey, userChemBonus),
      lineup: POS_COLS.map(position => squadByPos[position].id),
    };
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
      if (mode === 'daily' && !practiceReplay && !loadDynastyRuns()[effectiveDateKey]) {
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
            streak: nextDailyStreak(prev.streak, prev.lastPlayedDate, todayKey),
            lastPlayedDate: todayKey,
            bestRings: Math.max(prev.bestRings || 0, finalRings),
            totalRings: (prev.totalRings || 0) + finalRings,
          };
          saveStats(updated);
          setStats(updated);
        }
      }
      trackPlay('completed', 'dynasty');
      setStage('summary');
    }
  };

  const resetRun = (nextMode: 'daily' | 'random', opts?: { dateKey?: string; forceFresh?: boolean }) => {
    const targetDate = opts?.dateKey || selectedDateKey;
    if (nextMode === 'daily') {
      setSelectedDateKey(targetDate);
    }
    setMode(nextMode);
    setPracticeReplay(nextMode === 'daily' && Boolean(opts?.forceFresh));
    setActivePosition('PG');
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
        return local.getItem('cc_name') || 'Hooper';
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
    };
    return buildChallengeUrl('/daily', payload);
  };

  const copyShare = async () => {
    const text = buildDynastyShareText({
      mode,
      challengeNum,
      rings,
      totalWins: totalGameWins,
      totalLosses: totalGameLosses,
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
    if (stage !== 'summary' || mode !== 'daily' || effectiveDateKey !== todayKey || practiceReplay || roundResults.some(result => !result.lineup)) return null;
    return {
      score: rings,
      tiebreaker: totalGameWins * 1000,
      meta: {
        gamesRecord: `${totalGameWins}-${totalGameLosses}`,
        lineups: roundResults.map(result => result.lineup),
      },
    };
  }, [stage, mode, effectiveDateKey, todayKey, rings, totalGameWins, totalGameLosses, practiceReplay, roundResults]);

  const atMaxCap = budgetTotal >= 25;

  const renderBalancedBoard = (upgradeMode: boolean) => {
    const renderCandidate = (position: PosKey, tier: any) => {
      const player = tier.players[POS_COLS.indexOf(position)];
      if (!player) return null;
      const previous = squadByPos[position];
      const selected = previous?.id === player.id;
      const affordable = spent - (previous?.capCost || 0) + tier.cost <= budgetTotal;
      return (
        <button key={player.id} type="button" aria-pressed={selected} disabled={!affordable}
          aria-label={`${player.name}, ${position}, $${tier.cost}`}
          className="dynasty-candidate" onClick={() => {
            selectPlayerAtPos(player, tier.cost, position);
            if (!upgradeMode && !selected) {
              const next = POS_COLS.find(pos => pos !== position && !squadByPos[pos]);
              if (next) setActivePosition(next);
            }
          }}>
          <PlayerAvatar player={player} size="sm" />
          <span className="dynasty-candidate-name"><strong>{player.name}</strong><small>{player.team}</small></span>
          <span className="dynasty-price font-mono-num">${tier.cost}{selected && ' ✓'}</span>
        </button>
      );
    };
    return (
      <section className="dynasty-board" aria-label="Build your starting five">
        {upgradeMode && <p className="dynasty-upgrade">Series won. {atMaxCap && userChemBonus > 0
          ? 'Team chemistry improved. You can keep your five or make a swap.'
          : 'You have an extra dollar. Keep your five or spend it on an upgrade.'}</p>}
        <div className="dynasty-budget" aria-live="polite">
          <strong className="font-mono-num">${cashLeft} left</strong>
          <span>${spent} spent · {5 - filledCount} open</span>
          {filledCount > 0 && !upgradeMode && (
            <button type="button" className="ledger-link" onClick={() => {
              setSquadByPos({ PG: null, SG: null, SF: null, PF: null, C: null });
              setActivePosition('PG');
            }}>Clear</button>
          )}
        </div>
        <div className="dynasty-mobile">
          <div className="dynasty-position-tabs" aria-label="Lineup positions">
            {POS_COLS.map(position => (
              <button key={position} type="button" className="ledger-button" aria-pressed={activePosition === position}
                onClick={() => setActivePosition(position)}>
                <span>{position}</span>
                {squadByPos[position] && <small className="font-mono-num">${squadByPos[position].capCost}</small>}
              </button>
            ))}
          </div>
          <div className="dynasty-mobile-list">
            {tiers.map(tier => renderCandidate(activePosition, tier))}
          </div>
        </div>
        <div className="dynasty-desktop">
          {POS_COLS.map(position => (
            <div key={position}>
              <h2 className="dynasty-position-label font-mono-num">{position}</h2>
              {tiers.map(tier => renderCandidate(position, tier))}
            </div>
          ))}
        </div>
        <div className="dynasty-lineup">
          {filledCount > 0 && <ul aria-label="Selected lineup">
            {POS_COLS.map(position => <li key={position}><span>{position}</span> {squadByPos[position]?.name || 'Open'}</li>)}
          </ul>}
          <button type="button" className="ledger-button ledger-primary" disabled={filledCount !== 5 || spent > budgetTotal}
            onClick={() => {
              if (upgradeMode) setRoundIdx(value => value + 1);
              setStage('matchup');
            }}>
            {upgradeMode ? 'Next series' : 'Review lineup'} <ArrowRight size={17} aria-hidden="true" />
          </button>
        </div>
      </section>
    );
  };

  const latest = activeSeries || roundResults.at(-1);
  const weakness: PosKey | undefined = latest?.weakestPosition;
  const swap = weakness && latest?.fitStat ? tiers
    .flatMap(tier => {
      const position = POS_COLS.indexOf(weakness);
      const player = tier.players[position];
      const current = squadByPos[weakness];
      if (!player || player.id === current?.id || spent - (current?.capCost || 0) + tier.cost > budgetTotal ||
          player.ratings?.[latest.fitStat] <= current?.ratings?.[latest.fitStat]) return [];
      return [{ player, cost: tier.cost }];
    })
    .sort((a, b) => b.player.ratings[latest.fitStat] - a.player.ratings[latest.fitStat])[0] : null;

  const seriesDone = activeSeries && revealedGames >= activeSeries.games.length;
  const liveUserWins = activeSeries
    ? activeSeries.games.slice(0, revealedGames).filter((g: any) => g.userWon).length
    : 0;
  const liveBossWins = activeSeries
    ? activeSeries.games.slice(0, revealedGames).filter((g: any) => !g.userWon).length
    : 0;

  return (
    <main className="min-h-[calc(100vh-56px)] px-3 pb-12 pt-3 sm:px-4 sm:pt-6">
      <div className="mx-auto max-w-5xl space-y-4">
        <header className="solo-ledger-heading">
          <div>
            <p className="ledger-eyebrow">{mode === 'random' ? 'Random practice' : practiceReplay || effectiveDateKey !== todayKey ? `Archive practice · #${challengeNum}` : `Daily · #${challengeNum}`}</p>
            <h1 className="font-display font-bold">$15 Dynasty</h1>
            {daysBetween(stats.lastPlayedDate, todayKey) <= 1 && stats.streak > 0 && <p className="text-sm">{stats.streak}-day streak</p>}
          </div>
          <div className="solo-ledger-tools">
            <button type="button" className="ledger-link" onClick={() => resetRun('daily', { dateKey: todayKey })}>Today</button>
            <button type="button" className="ledger-link" onClick={() => resetRun('random')}>Random</button>
            {mode === 'daily' && archiveDates.length > 1 && (
              <select aria-label="Daily dynasty archive" value={selectedDateKey} className="ledger-input"
                onChange={event => resetRun('daily', { dateKey: event.target.value })}>
                {archiveDates.map(date => <option key={date.dateKey} value={date.dateKey}>{date.label}</option>)}
              </select>
            )}
          </div>
        </header>
        {mode === 'daily' && effectiveDateKey !== todayKey && <button type="button" className="ledger-link"
          onClick={() => resetRun('daily', { dateKey: todayKey })}>Open today’s board</button>}
        {/* Friend Challenge Banner */}
        {challenge && stage !== 'summary' && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#D6D3CB] bg-[#FFEDD5] px-4 py-2.5 text-xs font-medium text-[#9A3412]">
            <div className="flex items-center gap-2">
              <Swords className="h-4 w-4 shrink-0 text-[#D9480F]" />
              <span>
                Challenge from <strong className="text-[#141413]">{challenge.n}</strong>: beat{' '}
                <strong className="font-mono-num">
                  {challenge.r} {challenge.r === 1 ? 'series win' : 'series wins'}
                </strong>{' '}
                ({challenge.w}-{challenge.l})
              </span>
            </div>
            <span className="font-mono-num text-[#9A3412]">Current: {rings}</span>
          </div>
        )}

        {/* STAGE 1: Build Board */}
        {stage === 'build' && renderBalancedBoard(false)}
        {stage === 'build' && mode === 'daily' && !practiceReplay && (
          <div>
            <button type="button" className="ledger-link" aria-expanded={showLeaderboard}
              onClick={() => setShowLeaderboard(value => !value)}>Daily standings</button>
            {showLeaderboard && <DailyLeaderboardPanel mode="dynasty" dateKey={effectiveDateKey} compact />}
          </div>
        )}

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
                          <span className="font-mono-num text-[11px] font-semibold text-[#15803D]">
                            ${p.capCost}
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
                </div>
                <div className="space-y-1.5">
                  {currentBoss.squad.map((p: any) => (
                    <div key={p.id} className="flex items-center gap-2.5 rounded-md bg-[#FFFFFF] px-2.5 py-1.5">
                      <span className="w-7 text-[10px] font-bold text-[#52525B]">{p.slotPos}</span>
                      <PlayerAvatar player={p} size="xs" />
                      <span className="flex-1 truncate text-xs font-semibold text-[#141413]">{p.name}</span>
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
                          ? `Series win #${rings + 1} (${activeSeries.userWins}–${activeSeries.bossWins})`
                          : `You lost (${activeSeries.userWins}–${activeSeries.bossWins})`}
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
                {rings} <span className="text-[#D9480F]">{rings === 1 ? 'series win' : 'series wins'}</span>
              </h2>
              <p className="mt-1 font-mono-num text-xs text-[#52525B]">
                {totalGameWins}–{totalGameLosses} in games
                {stats.bestRings > 0 ? ` • Best ${stats.bestRings}` : ''}
              </p>
            </div>

            {latest?.fit && (
              <p className="mx-auto max-w-prose border-y border-[#D6D3CB] py-3 text-sm text-[#514b43]">
                {latest.fit} {swap && `One affordable option was ${swap.player.name} at ${weakness} for $${swap.cost}.`}
              </p>
            )}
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
                    {res.won ? 'W' : 'L'} {res.userWins}–{res.bossWins}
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
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap justify-center gap-2 pt-1">
              {mode === 'daily' && !practiceReplay && <button
                type="button"
                onClick={copyChallengeLink}
                className="flex items-center gap-1.5 rounded-md bg-[#D9480F] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#B83B0B]"
              >
                {copiedChallenge ? <Check className="h-3.5 w-3.5" /> : <Swords className="h-3.5 w-3.5" />}
                {copiedChallenge ? 'Link copied' : 'Challenge friend'}
              </button>}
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
                  Practise this board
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

            {mode === 'daily' && !practiceReplay && <DailyLeaderboardPanel mode="dynasty" dateKey={effectiveDateKey} mySubmission={myLeaderboardSubmission} />}

            <AdSlot slotKey="dynastySummary" />
          </div>
        )}
      </div>
    </main>
  );
}
