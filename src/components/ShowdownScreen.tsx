import { useState, useEffect, useMemo } from 'react';
import {
  Check,
  Crown,
  Download,
  FastForward,
  HeartPulse,
  Pause,
  Play,
  RotateCcw,
  Share2,
  SkipForward,
  ThumbsUp,
  Trophy,
  RefreshCw,
} from 'lucide-react';
import { AutoSetScope, BoxScoreRow, GameplanId, RoomState, SeriesLength } from '../types';
import { downloadMatchupCard } from '../utils/matchupCard';
import { PlayerAvatar } from './PlayerCard';
import { RosterBoard } from './RosterBoard';
import { AdSlot } from './AdSlot';

const COACHING_PLANS: { id: GameplanId; label: string }[] = [
  { id: 'balanced', label: 'Balanced' },
  { id: 'pace-and-space', label: 'Pace & 3s' },
  { id: 'lockdown', label: 'Lockdown' },
  { id: 'paint-bully', label: 'Paint' },
  { id: 'feed-star', label: 'Feed Star' },
];

interface ShowdownScreenProps {
  room: RoomState;
  myVote: string | null;
  onSimulate: (seriesLength?: SeriesLength) => void;
  onVote: (managerId: string) => void;
  onSwapSlots: (managerId: string, idxA: number, idxB: number) => void;
  onAutoOptimize: (managerId: string, scope?: AutoSetScope) => void;
  onSetMinutes: (managerId: string, minutesBySlot: number[]) => void;
  onSetGameplan: (managerId: string, gameplan: GameplanId, completedGames?: number) => void;
  onRematch: () => void;
  onReturnToLobby: () => void;
}

const PLAY_DELAY_MS: Record<1 | 2 | 4 | 8, number> = {
  1: 1100,
  2: 550,
  4: 275,
  8: 135,
};

const INTERMISSION_MS: Record<1 | 2 | 4 | 8, number> = {
  1: 2400,
  2: 1200,
  4: 600,
  8: 300,
};

const SPEED_OPTIONS = [1, 2, 4, 8] as const;

export function ShowdownScreen({
  room,
  myVote,
  onSimulate,
  onVote,
  onSwapSlots,
  onAutoOptimize,
  onSetMinutes,
  onSetGameplan,
  onRematch,
  onReturnToLobby,
}: ShowdownScreenProps) {
  const sim = room.simulation;
  const drafters = room.managers.filter((m) => !m.isHostOnly);
  const showRatings = room.settings.showRatings !== false;

  // 2-stage broadcast state: Regular Season (for 3–6 player tournaments) -> Finals Series
  const isTournament = Boolean(sim && sim.format === 'tournament' && (sim.matchups?.length || 0) > 0);
  const [stage, setStage] = useState<'regular' | 'finals'>(() => (isTournament ? 'regular' : 'finals'));
  const [gameIdx, setGameIdx] = useState(0);
  const [playIdx, setPlayIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [speed, setSpeed] = useState<1 | 2 | 4 | 8>(1);
  const [gameEndedPause, setGameEndedPause] = useState(false);
  const [seriesFinished, setSeriesFinished] = useState(false);
  const [feedTab, setFeedTab] = useState<'pbp' | 'box'>('pbp');
  const [sharing, setSharing] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);

  // Desktop keyboard shortcuts: Space (Play/Pause), 1/2/4/8 (Speed)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      if (e.code === 'Space' && !seriesFinished && !gameEndedPause) {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if (e.key === '1') setSpeed(1);
      else if (e.key === '2') setSpeed(2);
      else if (e.key === '4') setSpeed(4);
      else if (e.key === '8') setSpeed(8);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [seriesFinished, gameEndedPause]);

  const handleShareRecap = async () => {
    if (!sim || sharing) return;
    setSharing(true);
    try {
      const stripGame = (g: any) => ({
        game: g.game,
        scoreA: g.scoreA,
        scoreB: g.scoreB,
        winnerId: g.winnerId,
        overtime: g.overtime,
        note: g.note,
        matchupEdges: g.matchupEdges || [],
        gameMvp: g.gameMvp || null,
        boxScoreA: g.boxScoreA || [],
        boxScoreB: g.boxScoreB || [],
      });
      const payload = {
        mode: room.settings.mode,
        poolPreset: room.settings.poolPreset,
        seriesLength: sim.seriesLength,
        formatLabel: sim.formatLabel,
        championId: sim.championId,
        championName: sim.championName,
        mvp: sim.mvp,
        teams: drafters.map((m) => ({
          id: m.id,
          name: m.name,
          budget: m.budget,
          metrics: m.metrics,
          roster: m.roster
            .filter((s) => s.pick?.player)
            .map((s) => ({
              slotType: s.slotType,
              isBench: s.isBench,
              pricePaid: s.pick!.pricePaid,
              playerName: s.pick!.player.name || '',
              nbaId: s.pick!.player.nbaId ?? null,
              teamColor: s.pick!.player.teamColor || '#0E0E0E',
              jersey: s.pick!.player.jersey || '0',
              ovr: showRatings ? s.pick!.player.ovr ?? null : null,
              archetype: s.pick!.player.archetype || null,
            })),
        })),
        series: {
          bestOf: sim.series.bestOf,
          formatLabel: sim.series.formatLabel,
          teamA: sim.series.teamA,
          teamB: sim.series.teamB,
          winsA: sim.series.winsA,
          winsB: sim.series.winsB,
          winnerId: sim.series.winnerId,
          winnerName: sim.series.winnerName,
          loserName: sim.series.loserName,
          seriesScore: sim.series.seriesScore,
          matchupEdges: sim.series.matchupEdges || [],
          takeaways: sim.series.takeaways || [],
          games: (sim.series.games || []).map(stripGame),
        },
        standings: sim.standings,
        awards: room.awards,
      };
      const res = await fetch('/api/match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok && data.ok && data.id) {
        const url = `${window.location.origin}/match/${data.id}`;
        await navigator.clipboard?.writeText(url).catch(() => {});
        setShareCopied(true);
        setTimeout(() => setShareCopied(false), 2600);
      }
    } finally {
      setSharing(false);
    }
  };

  // Reset to live play-by-play whenever a new simulation runs
  useEffect(() => {
    setStage(isTournament ? 'regular' : 'finals');
    setGameIdx(0);
    setPlayIdx(0);
    setIsPlaying(true);
    setGameEndedPause(false);
    setSeriesFinished(false);
  }, [sim?.simulatedAt, isTournament]);

  const regGames = sim?.matchups || [];
  const finalsGames = sim?.series.games || [];
  const games = stage === 'regular' ? regGames : finalsGames;
  const activeGame = games[gameIdx] || null;
  const plays = activeGame?.plays || [];
  const currentPlay = plays[Math.min(playIdx, Math.max(0, plays.length - 1))] || null;
  const isLastGame = gameIdx >= games.length - 1;

  const activeTeamA = useMemo(() => {
    if (!sim || !activeGame) return { id: '', name: '', ovr: 0 };
    if (stage === 'regular') {
      const st = sim.standings.find((x) => x.id === activeGame.teamAId);
      return { id: activeGame.teamAId || '', name: activeGame.teamAName || st?.name || 'Team A', ovr: st?.ovr || 0 };
    }
    return sim.series.teamA;
  }, [sim, activeGame, stage]);

  const activeTeamB = useMemo(() => {
    if (!sim || !activeGame) return { id: '', name: '', ovr: 0 };
    if (stage === 'regular') {
      const st = sim.standings.find((x) => x.id === activeGame.teamBId);
      return { id: activeGame.teamBId || '', name: activeGame.teamBName || st?.name || 'Team B', ovr: st?.ovr || 0 };
    }
    return sim.series.teamB;
  }, [sim, activeGame, stage]);

  // Advance plays slowly like a real live broadcast
  useEffect(() => {
    if (!sim || !isPlaying || seriesFinished || !activeGame) return;

    // If no play-by-play data exists, finish stage immediately
    if (plays.length === 0) {
      if (stage === 'regular') {
        setStage('finals');
        setGameIdx(0);
        setPlayIdx(0);
        setGameEndedPause(false);
      } else {
        setSeriesFinished(true);
        setIsPlaying(false);
      }
      return;
    }

    // Intermission pause at end of a game before tipping off the next game (or Finals!)
    if (gameEndedPause) {
      if (isLastGame) {
        if (stage === 'regular') {
          const nextTimer = setTimeout(() => {
            setStage('finals');
            setGameIdx(0);
            setPlayIdx(0);
            setGameEndedPause(false);
          }, INTERMISSION_MS[speed]);
          return () => clearTimeout(nextTimer);
        }
        setSeriesFinished(true);
        setIsPlaying(false);
        return;
      }
      const nextTimer = setTimeout(() => {
        setGameIdx((g) => g + 1);
        setPlayIdx(0);
        setGameEndedPause(false);
      }, INTERMISSION_MS[speed]);
      return () => clearTimeout(nextTimer);
    }

    const delayMs = PLAY_DELAY_MS[speed];
    const id = setTimeout(() => {
      if (playIdx < plays.length - 1) {
        setPlayIdx((p) => p + 1);
      } else if (stage === 'regular') {
        setGameEndedPause(true);
      } else if (isLastGame) {
        setSeriesFinished(true);
        setIsPlaying(false);
      } else {
        setGameEndedPause(true);
      }
    }, delayMs);

    return () => clearTimeout(id);
  }, [sim, isPlaying, seriesFinished, activeGame, plays.length, playIdx, gameEndedPause, isLastGame, speed, stage]);

  // Live Finals series score counting ONLY completed Finals games so far (spoiler-free!)
  const { liveWinsA, liveWinsB } = useMemo(() => {
    if (!sim || stage === 'regular') return { liveWinsA: 0, liveWinsB: 0 };
    let wA = 0;
    let wB = 0;
    const completedCount = seriesFinished ? finalsGames.length : gameEndedPause ? gameIdx + 1 : gameIdx;
    for (let i = 0; i < completedCount && i < finalsGames.length; i++) {
      if (finalsGames[i].winnerId === sim.series.teamA.id) wA += 1;
      else wB += 1;
    }
    return { liveWinsA: wA, liveWinsB: wB };
  }, [sim, finalsGames, gameIdx, gameEndedPause, seriesFinished, stage]);

  // Spoiler-free Regular Season standings calculated ONLY from completed regular-season games!
  const completedRegCount = useMemo(() => {
    if (!isTournament) return 0;
    if (stage === 'finals' || seriesFinished) return regGames.length;
    return gameEndedPause ? gameIdx + 1 : gameIdx;
  }, [isTournament, stage, seriesFinished, regGames.length, gameEndedPause, gameIdx]);

  const regularSeasonDone = !isTournament || stage === 'finals' || completedRegCount >= regGames.length;

  const liveStandings = useMemo(() => {
    if (!sim || !isTournament) return sim?.standings || [];
    if (regularSeasonDone) return sim.standings;
    const map = new Map(
      sim.standings.map((s) => [s.id, { ...s, wins: 0, losses: 0, pointsFor: 0, pointsAgainst: 0 }])
    );
    for (let i = 0; i < completedRegCount && i < regGames.length; i++) {
      const gm = regGames[i];
      const recA = map.get(gm.teamAId || '');
      const recB = map.get(gm.teamBId || '');
      if (recA && recB) {
        recA.pointsFor += gm.scoreA;
        recA.pointsAgainst += gm.scoreB;
        recB.pointsFor += gm.scoreB;
        recB.pointsAgainst += gm.scoreA;
        if (gm.winnerId === recA.id) {
          recA.wins += 1;
          recB.losses += 1;
        } else {
          recB.wins += 1;
          recA.losses += 1;
        }
      }
    }
    return Array.from(map.values()).sort(
      (a, b) =>
        b.wins - a.wins ||
        (b.pointsFor - (b.pointsAgainst ?? b.pointsFor)) -
          (a.pointsFor - (a.pointsAgainst ?? a.pointsFor)) ||
        b.ovr - a.ovr
    );
  }, [sim, isTournament, regularSeasonDone, completedRegCount, regGames]);

  const handleJumpGame = () => {
    if (!activeGame) return;
    setPlayIdx(Math.max(0, plays.length - 1));
    if (stage === 'finals' && isLastGame) {
      setSeriesFinished(true);
      setIsPlaying(false);
      setGameEndedPause(false);
    } else {
      setGameEndedPause(true);
      setIsPlaying(false);
    }
  };

  const handleSkipRegularSeason = () => {
    if (!sim || !isTournament) return;
    setStage('finals');
    setGameIdx(0);
    setPlayIdx(0);
    setGameEndedPause(false);
    setSeriesFinished(false);
    setIsPlaying(true);
  };

  const handleNextGame = () => {
    if (isLastGame) {
      if (stage === 'regular') {
        handleSkipRegularSeason();
        return;
      }
      setSeriesFinished(true);
      setIsPlaying(false);
      return;
    }
    setGameIdx((g) => g + 1);
    setPlayIdx(0);
    setGameEndedPause(false);
    setIsPlaying(true);
  };

  const handleJumpSeries = () => {
    if (!sim) return;
    setStage('finals');
    const lastG = Math.max(0, finalsGames.length - 1);
    setGameIdx(lastG);
    setPlayIdx(Math.max(0, (finalsGames[lastG]?.plays?.length || 1) - 1));
    setGameEndedPause(false);
    setSeriesFinished(true);
    setIsPlaying(false);
  };

  const shownPlays = plays.slice(Math.max(0, playIdx - 59), Math.min(playIdx + 1, plays.length)).reverse();
  const revealedPlays = useMemo(
    () => (seriesFinished ? plays : plays.slice(0, Math.min(playIdx + 1, plays.length))),
    [plays, playIdx, seriesFinished]
  );

  // Spoiler-free live Quarter-by-Quarter Box, Scoring Run & 1-to-1 Unified Live Box Score
  const liveBroadcast = useMemo(() => {
    const qLabels = activeGame?.overtime ? ['Q1', 'Q2', 'Q3', 'Q4', 'OT'] : ['Q1', 'Q2', 'Q3', 'Q4'];
    const qA: Record<string, number> = { Q1: 0, Q2: 0, Q3: 0, Q4: 0, OT: 0 };
    const qB: Record<string, number> = { Q1: 0, Q2: 0, Q3: 0, Q4: 0, OT: 0 };

    const makeZeroMap = (rows: BoxScoreRow[] = []) => {
      const m = new Map<string, BoxScoreRow>();
      for (const r of rows) {
        m.set(r.playerId, { ...r, pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0 });
      }
      return m;
    };

    const liveMapA = makeZeroMap(activeGame?.boxScoreA || []);
    const liveMapB = makeZeroMap(activeGame?.boxScoreB || []);

    const isDone = seriesFinished || gameEndedPause;
    let pA = 0;
    let pB = 0;
    let runTeam: 'A' | 'B' | null = null;
    let runPts = 0;

    for (const pl of revealedPlays) {
      const dA = Math.max(0, pl.scoreA - pA);
      const dB = Math.max(0, pl.scoreB - pB);
      pA = pl.scoreA;
      pB = pl.scoreB;
      if (dA > 0) {
        qA[pl.quarter] = (qA[pl.quarter] || 0) + dA;
        if (runTeam === 'A') runPts += dA;
        else { runTeam = 'A'; runPts = dA; }
      } else if (dB > 0) {
        qB[pl.quarter] = (qB[pl.quarter] || 0) + dB;
        if (runTeam === 'B') runPts += dB;
        else { runTeam = 'B'; runPts = dB; }
      }

      if (!isDone) {
        const isTeamA = pl.teamId === activeTeamA.id;
        const ownMap = isTeamA ? liveMapA : liveMapB;
        const row = pl.playerId ? ownMap.get(pl.playerId) : undefined;
        if (row) {
          if (pl.points > 0) row.pts += pl.points;
          if (pl.fgDelta) row.fgm += pl.fgDelta;
          if (pl.fgaDelta) row.fga += pl.fgaDelta;
          if (pl.tpDelta) row.tpm += pl.tpDelta;
          if (pl.tpaDelta) row.tpa += pl.tpaDelta;
          if (pl.stlDelta) row.stl += pl.stlDelta;
          if (pl.blkDelta) row.blk += pl.blkDelta;
        }
        if (pl.assistPlayerId) {
          const passer = ownMap.get(pl.assistPlayerId);
          if (passer) passer.ast += 1;
        }
        if (Array.isArray(pl.boxDeltas)) {
          for (const d of pl.boxDeltas) {
            const targetMap = d.side === 'A' ? liveMapA : liveMapB;
            const tr = targetMap.get(d.playerId);
            if (!tr) continue;
            if (d.reb) tr.reb += d.reb;
            if (d.stl) tr.stl += d.stl;
            if (d.blk) tr.blk += d.blk;
            if (d.ast) tr.ast += d.ast;
            if (d.fga) tr.fga += d.fga;
            if (d.tpa) tr.tpa += d.tpa;
          }
        }
      }
    }

    const progressFrac = plays.length > 0 ? Math.min(1, revealedPlays.length / plays.length) : 1;
    const elapsedGameMin = Math.round((activeGame?.overtime ? 53 : 48) * progressFrac);
    const liveBoxA: BoxScoreRow[] = isDone
      ? activeGame?.boxScoreA || []
      : Array.from(liveMapA.values()).map((r) => ({
          ...r,
          min:
            r.min === 0
              ? 0
              : Math.min(r.min ?? elapsedGameMin, Math.max(revealedPlays.length > 0 ? 1 : 0, Math.round(elapsedGameMin * (r.isBench ? 0.65 : 0.92)))),
        }));
    const liveBoxB: BoxScoreRow[] = isDone
      ? activeGame?.boxScoreB || []
      : Array.from(liveMapB.values()).map((r) => ({
          ...r,
          min:
            r.min === 0
              ? 0
              : Math.min(r.min ?? elapsedGameMin, Math.max(revealedPlays.length > 0 ? 1 : 0, Math.round(elapsedGameMin * (r.isBench ? 0.65 : 0.92)))),
        }));

    const topA = [...liveBoxA]
      .filter((r) => r.pts > 0)
      .sort((a, b) => b.pts - a.pts || b.ast - a.ast)
      .slice(0, 2)
      .map((r): [string, number] => [r.name, r.pts]);
    const topB = [...liveBoxB]
      .filter((r) => r.pts > 0)
      .sort((a, b) => b.pts - a.pts || b.ast - a.ast)
      .slice(0, 2)
      .map((r): [string, number] => [r.name, r.pts]);

    return { qLabels, qA, qB, runTeam, runPts, topA, topB, liveBoxA, liveBoxB };
  }, [revealedPlays, activeGame, activeTeamA.id, seriesFinished, gameEndedPause]);
  const displayScoreA = seriesFinished
    ? games[games.length - 1]?.scoreA ?? 0
    : currentPlay?.scoreA ?? 0;
  const displayScoreB = seriesFinished
    ? games[games.length - 1]?.scoreB ?? 0
    : currentPlay?.scoreB ?? 0;

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 pb-24">
      {sim && activeGame && (
        <div className="relative overflow-hidden rounded-none border-2 border-[#0E0E0E] bg-[#FFFFFF] p-5 sm:p-6 shadow-[4px_4px_0_#0E0E0E]">

          {/* Header Bar */}
          <div className="relative flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <div>
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#0E0E0E] bg-[#FEF08A] px-3 py-1 text-[11px] font-extrabold uppercase tracking-[0.2em] text-[#0E0E0E]">
                  <Trophy className="h-3.5 w-3.5" />
                  {sim.format === 'tournament'
                    ? `Tournament • ${sim.formatLabel} Finals`
                    : sim.seriesLength === 1
                    ? 'Single Game Showdown'
                    : `${sim.formatLabel} Series`}
                </span>
                {!seriesFinished ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#0E0E0E] bg-[#FEE2E2] px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-widest text-[#B91C1C]">
                    <span className="h-2 w-2 rounded-full bg-[#DC2626] animate-pulse" />
                    {stage === 'regular'
                      ? `Regular Season • Matchup ${gameIdx + 1}/${regGames.length}`
                      : `Finals Live • Game ${activeGame.game}`}
                  </span>
                ) : (
                  <span className="rounded-full border-2 border-[#0E0E0E] bg-[#DCFCE7] px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-widest text-[#15803D]">
                    Final Result
                  </span>
                )}
              </div>

              {seriesFinished ? (
                <>
                  <h1 className="font-display text-4xl font-bold uppercase text-[#0E0E0E] sm:text-6xl">
                    {sim.championName} <span className="text-[#0E0E0E]">Wins It All!</span>
                  </h1>
                  <p className="mt-1 text-sm font-medium text-[#27272A]">
                    {sim.series.winnerName} beat {sim.series.loserName} ({sim.series.seriesScore}) in the simulated{' '}
                    {sim.seriesLength === 1 ? 'game' : `${sim.formatLabel} Finals`}.
                    Vote below if you think a different team is actually better!
                  </p>
                </>
              ) : stage === 'regular' ? (
                <>
                  <h1 className="font-display text-3xl font-bold uppercase text-[#0E0E0E] sm:text-5xl">
                    {activeTeamA.name} <span className="text-[#0E0E0E]">vs</span> {activeTeamB.name}
                  </h1>
                  <p className="mt-1 text-xs font-semibold uppercase tracking-wider text-[#52525B]">
                    Round-Robin Regular Season • Top 2 Advance to {sim.formatLabel} Finals
                  </p>
                </>
              ) : (
                <>
                  <h1 className="font-display text-3xl font-bold uppercase text-[#0E0E0E] sm:text-5xl">
                    {sim.series.teamA.name} <span className="text-[#0E0E0E]">vs</span> {sim.series.teamB.name}
                  </h1>
                  <p className="mt-1 text-xs font-semibold uppercase tracking-wider text-[#52525B]">
                    {sim.seriesLength === 1
                      ? 'Winner takes all'
                      : `Finals Series Score: ${sim.series.teamA.name} ${liveWinsA} — ${liveWinsB} ${sim.series.teamB.name}`}
                  </p>
                </>
              )}
            </div>

            {/* Format Switcher + Finals MVP (only shown when finished so no spoilers!) */}
            <div className="flex flex-wrap items-center gap-3">
              {seriesFinished && sim.mvp && (
                <div className="flex items-center gap-3 rounded-none border-2 border-[#0E0E0E] bg-[#FAF7F0] px-4 py-3 animate-slide-up">
                  <PlayerAvatar
                    player={{
                      id: sim.mvp.playerId,
                      name: sim.mvp.name,
                      nbaId: sim.mvp.nbaId,
                      teamColor: sim.mvp.teamColor,
                      jersey: sim.mvp.jersey,
                    }}
                    size="sm"
                  />
                  <div>
                    <div className="text-[10px] font-extrabold uppercase tracking-widest text-[#0E0E0E]">
                      Finals MVP
                    </div>
                    <div className="font-display text-xl font-bold uppercase text-[#0E0E0E]">
                      {sim.mvp.name}
                    </div>
                    <div className="font-mono-num text-[11px] text-[#27272A]">{sim.mvp.statLine}</div>
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-2">
                {room.isHost && (
                  <div className="flex items-center gap-1 rounded-none border-2 border-[#0E0E0E] bg-[#FAF7F0] p-1">
                    {([
                      { val: 1 as const, label: '1G' },
                      { val: 3 as const, label: 'Bo3' },
                      { val: 5 as const, label: 'Bo5' },
                      { val: 7 as const, label: 'Bo7' },
                    ]).map((opt) => (
                      <button
                        key={opt.val}
                        onClick={() => onSimulate(opt.val)}
                        className={`min-h-[36px] rounded-none px-2.5 py-1.5 text-[11px] font-extrabold uppercase transition ${
                          (sim.seriesLength || room.settings.seriesLength) === opt.val
                            ? 'bg-[#FACC15] text-[#0E0E0E]'
                            : 'text-[#52525B] hover:text-[#0E0E0E]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap gap-1.5">
                  {room.isHost && (
                    <button
                      onClick={() => onSimulate(sim.seriesLength)}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-none border-2 border-[#0E0E0E] bg-[#FEF08A] px-3 py-2 text-xs font-extrabold uppercase tracking-wider text-[#0E0E0E] transition hover:bg-[#FDE047]"
                    >
                      <RefreshCw className="h-3.5 w-3.5" /> Re-Sim
                    </button>
                  )}
                  <button
                    onClick={() => downloadMatchupCard(room)}
                    className="flex items-center justify-center gap-1.5 rounded-none border-2 border-[#0E0E0E] bg-[#DCFCE7] px-3 py-2 text-xs font-extrabold uppercase tracking-wider text-[#15803D] transition hover:bg-[#BBF7D0]"
                    title="Download shareable PNG matchup card"
                  >
                    <Download className="h-3.5 w-3.5" /> PNG
                  </button>
                  <button
                    type="button"
                    disabled={sharing}
                    onClick={handleShareRecap}
                    className="flex items-center justify-center gap-1.5 rounded-none border-2 border-[#0E0E0E] bg-[#FFFFFF] px-3 py-2 text-xs font-extrabold uppercase tracking-wider text-[#0E0E0E] transition hover:bg-[#FACC15] disabled:opacity-50"
                    title="Save and copy shareable match recap URL"
                  >
                    {shareCopied ? <Check className="h-3.5 w-3.5 text-[#15803D]" /> : <Share2 className="h-3.5 w-3.5" />}
                    {shareCopied ? 'Copied!' : sharing ? 'Saving...' : 'Share Link'}
                  </button>
                  {room.isHost && (
                    <>
                      <button
                        onClick={onRematch}
                        className="zine-btn flex items-center justify-center gap-1.5 bg-[#FF4D00] px-3 py-2 font-mono-num text-[11px] font-bold uppercase text-white"
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Rematch
                      </button>
                      <button
                        onClick={onReturnToLobby}
                        className="zine-btn flex items-center justify-center gap-1.5 bg-[#FACC15] px-3 py-2 font-mono-num text-[11px] font-bold uppercase text-[#0E0E0E]"
                      >
                        Lobby
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Live Broadcast Scorebug + Controls */}
          <div className="relative mt-5 border-2 border-[#0E0E0E] bg-[#FAF7F0] p-4 shadow-[4px_4px_0_#0E0E0E]">
            <div className="grid items-center gap-4 border-2 border-[#0E0E0E] bg-[#0E0E0E] p-4 text-[#F2EDE2] md:grid-cols-3">
              {/* Team A */}
              <div className="flex items-center justify-between gap-2 md:justify-end">
                <div className="text-left md:text-right">
                  <div className="font-display text-2xl uppercase text-[#F2EDE2] sm:text-3xl">
                    {activeTeamA.name}
                  </div>
                  <div className="font-mono-num text-[10px] font-bold uppercase tracking-wider text-[#D4CFC4]">
                    {showRatings && activeTeamA.ovr > 0 ? `${activeTeamA.ovr} Team OVR` : stage === 'regular' ? 'Regular Season' : 'Finalist'}
                    {stage === 'finals' && sim.seriesLength > 1 ? ` • ${liveWinsA}W` : ''}
                  </div>
                </div>
                <div
                  className={`font-mono-num text-4xl font-bold sm:text-5xl ${
                    displayScoreA > displayScoreB ? 'text-[#FACC15]' : 'text-[#F2EDE2]'
                  }`}
                >
                  {displayScoreA}
                </div>
              </div>

              {/* Center Clock & Status */}
              <div className="flex flex-col items-center justify-center border-2 border-[#FACC15] bg-[#18181B] px-4 py-2 text-center">
                <div className="font-mono-num text-[10px] font-bold uppercase tracking-[0.2em] text-[#FF4D00]">
                  {stage === 'regular' ? `Matchup ${gameIdx + 1}` : `Game ${activeGame.game}`} {activeGame.overtime ? '• OT' : ''}
                </div>
                <div className="font-mono-num text-xl font-bold text-[#FACC15]">
                  {seriesFinished || gameEndedPause
                    ? 'FINAL'
                    : currentPlay
                    ? `${currentPlay.quarter} • ${currentPlay.clock}`
                    : 'TIP OFF'}
                </div>
              </div>

              {/* Team B */}
              <div className="flex items-center justify-between gap-2 md:justify-start">
                <div
                  className={`font-mono-num text-4xl font-bold sm:text-5xl ${
                    displayScoreB > displayScoreA ? 'text-[#FACC15]' : 'text-[#F2EDE2]'
                  }`}
                >
                  {displayScoreB}
                </div>
                <div className="text-right md:text-left">
                  <div className="font-display text-2xl uppercase text-[#F2EDE2] sm:text-3xl">
                    {activeTeamB.name}
                  </div>
                  <div className="font-mono-num text-[10px] font-bold uppercase tracking-wider text-[#D4CFC4]">
                    {showRatings && activeTeamB.ovr > 0 ? `${activeTeamB.ovr} Team OVR` : stage === 'regular' ? 'Regular Season' : 'Finalist'}
                    {stage === 'finals' && sim.seriesLength > 1 ? ` • ${liveWinsB}W` : ''}
                  </div>
                </div>
              </div>
            </div>

            {/* Playback & Jump Controls */}
            {!seriesFinished && (
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2 border-t-2 border-[#0E0E0E] pt-3">
                {!gameEndedPause ? (
                  <>
                    <button
                      onClick={() => setIsPlaying((p) => !p)}
                      className="zine-btn flex items-center gap-1.5 bg-[#FACC15] px-4 py-2 font-mono-num text-xs font-bold uppercase text-[#0E0E0E]"
                    >
                      {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                      {isPlaying ? 'Pause' : 'Play'}
                    </button>
                    <div
                      className="inline-flex items-center overflow-hidden rounded-none border-2 border-[#0E0E0E] bg-[#FFFFFF] p-0.5"
                      role="group"
                      aria-label="Simulation speed"
                    >
                      {SPEED_OPTIONS.map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setSpeed(opt)}
                          className={`min-h-[36px] min-w-[38px] rounded-none px-2.5 py-1.5 font-mono-num text-xs font-bold transition ${
                            speed === opt
                              ? 'bg-[#FF4D00] text-white'
                              : 'text-[#27272A] hover:text-[#0E0E0E]'
                          }`}
                        >
                          {opt}x
                        </button>
                      ))}
                    </div>
                    <button
                      onClick={handleJumpGame}
                      className="flex items-center gap-1.5 rounded-none border-2 border-[#0E0E0E] bg-[#FACC15] px-3.5 py-2 text-xs font-extrabold uppercase tracking-wider text-[#0E0E0E] hover:bg-[#FDE047]"
                    >
                      <SkipForward className="h-3.5 w-3.5" /> Skip 1 Game
                    </button>
                  </>
                ) : (
                  <button
                    onClick={handleNextGame}
                    className="flex items-center gap-1.5 rounded-none bg-[#16A34A] px-5 py-2 text-xs font-extrabold uppercase tracking-wider text-white hover:bg-[#15803D]"
                  >
                    <Play className="h-3.5 w-3.5" />
                    {isLastGame
                      ? stage === 'regular'
                        ? 'Start Finals →'
                        : 'Reveal Champion →'
                      : stage === 'regular'
                      ? `Next Matchup (${gameIdx + 2}/${regGames.length}) →`
                      : `Tip Off Game ${activeGame.game + 1} →`}
                  </button>
                )}

                {stage === 'regular' ? (
                  <button
                    onClick={handleSkipRegularSeason}
                    className="zine-btn flex items-center gap-1.5 bg-[#FACC15] px-3.5 py-2 text-xs font-extrabold uppercase tracking-wider text-[#0E0E0E] hover:bg-[#FDE047]"
                  >
                    <FastForward className="h-3.5 w-3.5" />
                    Skip Regular Season → Start Finals
                  </button>
                ) : (
                  <button
                    onClick={handleJumpSeries}
                    className="flex items-center gap-1.5 rounded-none border-2 border-[#0E0E0E] bg-[#FEF08A] px-3.5 py-2 text-xs font-extrabold uppercase tracking-wider text-[#0E0E0E] hover:bg-[#FDE047]"
                  >
                    <FastForward className="h-3.5 w-3.5" />
                    {sim.seriesLength === 1 ? 'Skip To Final' : 'Skip to End of Finals'}
                  </button>
                )}
                <span className="hidden font-mono-num text-[10px] font-bold uppercase text-[#71717A] sm:inline">
                  Space: Play • 1/2/4/8: Speed
                </span>
              </div>
            )}

            {/* Matchup Breakdown Notes */}
            {((activeGame.matchupEdges && activeGame.matchupEdges.length > 0) ||
              (stage === 'finals' && sim.series.matchupEdges && sim.series.matchupEdges.length > 0)) && (
              <div className="mt-3 flex flex-wrap gap-1.5 border-t-2 border-[#0E0E0E] pt-2.5">
                {((activeGame.matchupEdges && activeGame.matchupEdges.length > 0)
                  ? activeGame.matchupEdges
                  : sim.series.matchupEdges || []
                ).map((edge, idx) => (
                  <span
                    key={idx}
                    className="border-2 border-[#0E0E0E] bg-[#FEF08A] px-2 py-0.5 font-mono-num text-[10px] font-bold uppercase text-[#0E0E0E]"
                  >
                    {edge}
                  </span>
                ))}
              </div>
            )}

            {/* Post-Game Rematch / Return to Lobby Bar */}
            {seriesFinished && (
              <>
                {sim.series.takeaways && sim.series.takeaways.length > 0 && (
                  <div className="mt-4 border-2 border-[#0E0E0E] bg-[#FEF08A] p-4 shadow-[4px_4px_0_#0E0E0E]">
                    <div className="mb-2 inline-block border-2 border-[#0E0E0E] bg-[#0E0E0E] px-2.5 py-0.5 font-mono-num text-[10px] font-bold uppercase tracking-[0.2em] text-[#FACC15]">
                      Scouting Report: Why They Won
                    </div>
                    <ul className="space-y-1.5 text-xs font-semibold text-[#0E0E0E] sm:text-sm">
                      {sim.series.takeaways.map((note, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="mt-1 h-2 w-2 shrink-0 border border-[#0E0E0E] bg-[#FF4D00]" />
                          <span>{note}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-2 border-[#0E0E0E] bg-[#0E0E0E] px-4 py-3 text-[#F2EDE2]">
                <div className="font-mono-num text-xs font-bold uppercase">
                  {room.isHost
                    ? 'Series Complete — run it back or tweak rules:'
                    : `Waiting for ${room.hostName} to Rematch or Return to Lobby`}
                </div>
                {room.isHost && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={onRematch}
                      className="zine-btn inline-flex items-center gap-1.5 bg-[#FF4D00] px-4 py-2 font-mono-num text-xs font-bold uppercase text-white"
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Instant Rematch
                    </button>
                    <button
                      onClick={onReturnToLobby}
                      className="zine-btn inline-flex items-center gap-1.5 bg-[#FACC15] px-4 py-2 font-mono-num text-xs font-bold uppercase text-[#0E0E0E]"
                    >
                      Return to Lobby
                    </button>
                  </div>
                )}
              </div>
              </>
            )}

            {/* Live Quarter-by-Quarter Box + Momentum Lead Meter + Top Scorers */}
            {revealedPlays.length > 0 && (
              <div className="mt-3 grid gap-2 border-t-2 border-[#0E0E0E] pt-3 lg:grid-cols-12">
                {/* Quarter Box */}
                <div className="overflow-x-auto border-2 border-[#0E0E0E] bg-[#FFFFFF] lg:col-span-6">
                  <table className="w-full text-center font-mono-num text-[11px]">
                    <thead>
                      <tr className="border-b-2 border-[#0E0E0E] bg-[#0E0E0E] text-[9px] font-bold uppercase text-[#FACC15]">
                        <th className="px-2 py-1 text-left">Team</th>
                        {liveBroadcast.qLabels.map((q) => (
                          <th key={q} className="px-1.5 py-1">{q}</th>
                        ))}
                        <th className="px-2 py-1 text-[#F2EDE2]">TOT</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#0E0E0E]/20 font-bold text-[#0E0E0E]">
                      <tr>
                        <td className="max-w-[96px] truncate px-2 py-1 text-left font-sans text-[11px]">{activeTeamA.name}</td>
                        {liveBroadcast.qLabels.map((q) => (
                          <td key={`a_${q}`} className="px-1.5 py-1">{liveBroadcast.qA[q] || 0}</td>
                        ))}
                        <td className="px-2 py-1 font-extrabold text-[#FF4D00]">{displayScoreA}</td>
                      </tr>
                      <tr>
                        <td className="max-w-[96px] truncate px-2 py-1 text-left font-sans text-[11px]">{activeTeamB.name}</td>
                        {liveBroadcast.qLabels.map((q) => (
                          <td key={`b_${q}`} className="px-1.5 py-1">{liveBroadcast.qB[q] || 0}</td>
                        ))}
                        <td className="px-2 py-1 font-extrabold text-[#FF4D00]">{displayScoreB}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Live Momentum & Top Scorers */}
                <div className="flex flex-col justify-between gap-1.5 border-2 border-[#0E0E0E] bg-[#FFFFFF] px-3 py-2 text-[11px] lg:col-span-6">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-mono-num text-[10px] font-bold uppercase text-[#52525B]">
                      {displayScoreA === displayScoreB
                        ? 'TIED GAME'
                        : `${displayScoreA > displayScoreB ? activeTeamA.name : activeTeamB.name} +${Math.abs(displayScoreA - displayScoreB)}`}
                    </span>
                    {liveBroadcast.runPts >= 4 && liveBroadcast.runTeam && (
                      <span className="border border-[#0E0E0E] bg-[#FACC15] px-1.5 py-0.5 font-mono-num text-[9px] font-bold uppercase text-[#0E0E0E]">
                        {liveBroadcast.runPts}-0 RUN • {liveBroadcast.runTeam === 'A' ? activeTeamA.name : activeTeamB.name}
                      </span>
                    )}
                  </div>
                  {/* Lead balance bar */}
                  <div className="flex h-2 w-full overflow-hidden border border-[#0E0E0E] bg-[#E7E0D0]">
                    <div
                      className="h-full bg-[#FF4D00] transition-all duration-300"
                      style={{
                        width: `${Math.max(10, Math.min(90, 50 + (displayScoreA - displayScoreB) * 2.2))}%`,
                      }}
                    />
                    <div className="h-full flex-1 bg-[#0E0E0E]" />
                  </div>
                  <div className="flex flex-wrap justify-between gap-x-3 gap-y-0.5 text-[10px] font-medium text-[#27272A]">
                    <span className="truncate">
                      <strong className="text-[#FF4D00]">{activeTeamA.name}:</strong>{' '}
                      {liveBroadcast.topA.map(([n, p]) => `${n.split(' ').slice(-1)[0]} ${p}`).join(', ') || '—'}
                    </span>
                    <span className="truncate">
                      <strong className="text-[#0E0E0E]">{activeTeamB.name}:</strong>{' '}
                      {liveBroadcast.topB.map(([n, p]) => `${n.split(' ').slice(-1)[0]} ${p}`).join(', ') || '—'}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* End-of-Game MVP Callout & Between-Game Coaching Adjustment */}
            {gameEndedPause && activeGame.gameMvp && (
              <div className="mt-3 rounded-none border-2 border-[#0E0E0E] bg-[#DCFCE7] px-4 py-2 text-center text-xs font-bold text-[#15803D]">
                Game {activeGame.game} Final: {activeGame.note} • Game MVP: {activeGame.gameMvp.name} ({activeGame.gameMvp.pts} PTS / {activeGame.gameMvp.reb} REB / {activeGame.gameMvp.ast} AST)
              </div>
            )}

            {gameEndedPause && !isLastGame && stage === 'finals' && sim.seriesLength > 1 && (
              <div className="mt-2.5 border-2 border-[#0E0E0E] bg-[#FEF08A] p-3">
                <div className="mb-2 font-mono-num text-[10px] font-bold uppercase text-[#0E0E0E]">
                  Between-Game Coaching Adjustment (applies to Game {activeGame.game + 1}+)
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {[sim.series.teamA.id, sim.series.teamB.id].map((tid) => {
                    const m = drafters.find((d) => d.id === tid);
                    if (!m) return null;
                    const canAdjust =
                      (room.playStyle === 'local' ? room.isHost : m.isYou || (m.isBot && room.isHost)) &&
                      !(room.playStyle === 'online' && !m.isYou && !room.isHost);
                    if (!canAdjust) return null;
                    return (
                      <div key={m.id} className="flex flex-wrap items-center gap-1 border border-[#0E0E0E] bg-[#FFFFFF] p-2">
                        <span className="mr-1 font-display text-xs uppercase text-[#0E0E0E]">{m.name}:</span>
                        {COACHING_PLANS.map((gp) => (
                          <button
                            key={gp.id}
                            type="button"
                            onClick={() => onSetGameplan(m.id, gp.id, gameIdx + 1)}
                            className={`border border-[#0E0E0E] px-1.5 py-0.5 font-mono-num text-[9px] font-bold uppercase ${
                              (m.gameplan || 'balanced') === gp.id
                                ? 'bg-[#0E0E0E] text-[#FACC15]'
                                : 'bg-[#FAF7F0] text-[#0E0E0E] hover:bg-[#FACC15]'
                            }`}
                          >
                            {gp.label}
                          </button>
                        ))}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Play-by-Play vs Full Box Score Toggle */}
            <div className="mt-4 flex items-center justify-center gap-2">
              <button
                onClick={() => setFeedTab('pbp')}
                className={`min-h-[36px] rounded-none border-2 border-[#0E0E0E] px-3.5 py-1.5 text-[11px] font-extrabold uppercase tracking-wider ${
                  feedTab === 'pbp' ? 'bg-[#FACC15] text-[#0E0E0E]' : 'bg-[#FFFFFF] text-[#52525B] hover:text-[#0E0E0E]'
                }`}
              >
                Play-by-Play
              </button>
              <button
                onClick={() => setFeedTab('box')}
                className={`min-h-[36px] rounded-none border-2 border-[#0E0E0E] px-3.5 py-1.5 text-[11px] font-extrabold uppercase tracking-wider ${
                  feedTab === 'box' ? 'bg-[#FACC15] text-[#0E0E0E]' : 'bg-[#FFFFFF] text-[#52525B] hover:text-[#0E0E0E]'
                }`}
              >
                Full Box Score
              </button>
            </div>

            {/* Live Play-by-Play Feed */}
            {feedTab === 'pbp' && shownPlays.length > 0 && (
              <div className="mt-3 max-h-72 space-y-1.5 overflow-y-auto pr-1 sm:max-h-60">
                {shownPlays.map((p, idx) => (
                  <div
                    key={p.id}
                    className={`flex flex-col gap-1.5 rounded-none border-2 px-3 py-2 text-xs transition sm:flex-row sm:items-center sm:gap-3 ${
                      p.type === 'injury'
                        ? 'border-[#0E0E0E] bg-[#FEE2E2] text-[#B91C1C] animate-slide-up'
                        : idx === 0
                        ? p.type === 'buzzer' || p.type === 'clutch'
                          ? 'border-[#0E0E0E] bg-[#FEF08A] text-[#0E0E0E] animate-slide-up'
                          : 'border-[#0E0E0E] bg-[#FFFFFF] text-[#0E0E0E] animate-slide-up'
                        : 'border-[#0E0E0E] bg-[#FAF7F0] text-[#52525B]'
                    }`}
                  >
                    {/* Mobile top meta row: clock left, score right */}
                    <div className="flex items-center justify-between gap-2 sm:contents">
                      <div
                        className={`shrink-0 font-mono-num text-[10px] font-bold sm:order-1 sm:w-16 ${
                          p.type === 'injury' ? 'text-[#B91C1C]' : 'text-[#0E0E0E]'
                        }`}
                      >
                        {p.quarter} {p.clock}
                      </div>
                      <div className="shrink-0 font-mono-num text-[11px] font-extrabold text-[#0E0E0E] sm:order-4">
                        {p.scoreA}-{p.scoreB}
                      </div>
                    </div>

                    {/* Full-width play description on mobile */}
                    <div className="flex min-w-0 flex-1 items-start gap-2 sm:order-2 sm:items-center sm:gap-3">
                      <PlayerAvatar
                        player={{
                          id: p.id,
                          name: p.playerName,
                          nbaId: p.playerNbaId,
                          teamColor: p.teamColor,
                          jersey: p.jersey,
                        }}
                        size="xs"
                      />
                      <div className="min-w-0 flex-1 font-medium leading-snug">
                        {p.type === 'injury' && (
                          <HeartPulse className="mr-1 inline h-3.5 w-3.5 text-[#DC2626]" />
                        )}
                        {p.type === 'foul' && (
                          <span className="mr-1.5 inline-block border-2 border-[#0E0E0E] bg-[#FACC15] px-1.5 py-0.5 font-mono-num text-[9px] font-bold uppercase text-[#0E0E0E]">
                            FOUL
                          </span>
                        )}
                        {p.type !== 'injury' && p.type !== 'foul' && (
                          <span
                            className={`mr-1.5 inline-block border-2 border-[#0E0E0E] px-1.5 py-0.5 font-mono-num text-[9px] font-bold uppercase ${
                              p.points === 3
                                ? 'bg-[#FF4D00] text-white'
                                : p.points === 2
                                ? 'bg-[#16A34A] text-white'
                                : p.points === 1
                                ? 'bg-[#FACC15] text-[#0E0E0E]'
                                : 'bg-[#0E0E0E] text-[#F2EDE2]'
                            }`}
                          >
                            {p.points > 0 ? `+${p.points}` : 'STOP'}
                          </span>
                        )}
                        {p.text}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Live Unlocked Full Player Box Scores (1-to-1 synced with Play-by-Play!) */}
            {feedTab === 'box' && activeGame && (
              <div className="mt-3 grid gap-3 lg:grid-cols-2">
                {([
                  { id: activeTeamA.id, name: activeTeamA.name, rows: liveBroadcast.liveBoxA },
                  { id: activeTeamB.id, name: activeTeamB.name, rows: liveBroadcast.liveBoxB },
                ] as { id: string; name: string; rows: BoxScoreRow[] }[]).map((tbl) => (
                  <div key={tbl.id} className="overflow-x-auto rounded-none border-2 border-[#0E0E0E] bg-[#FAF7F0] p-2 sm:p-2.5">
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold uppercase text-[#0E0E0E]">
                        {tbl.name} — {stage === 'regular' ? `Matchup ${gameIdx + 1}` : `Game ${activeGame.game}`} Box Score
                      </span>
                      <div className="flex shrink-0 items-center gap-1">
                        <span className="border border-[#0E0E0E] bg-[#FFFFFF] px-1.5 py-0.5 font-mono-num text-[9px] font-bold uppercase text-[#52525B] sm:hidden">
                          Swipe →
                        </span>
                        {!seriesFinished && !gameEndedPause && (
                          <span className="border border-[#0E0E0E] bg-[#FEE2E2] px-1.5 py-0.5 font-mono-num text-[9px] font-bold uppercase text-[#B91C1C]">
                            Live
                          </span>
                        )}
                      </div>
                    </div>
                    <table className="w-full text-left text-[11px]">
                      <thead>
                        <tr className="border-b border-[#0E0E0E] text-[9px] uppercase text-[#52525B]">
                          <th className="py-1 pr-2">Player</th>
                          <th className="px-1 text-right">MIN</th>
                          <th className="px-1 text-right">PTS</th>
                          <th className="px-1 text-right">REB</th>
                          <th className="px-1 text-right">AST</th>
                          <th className="px-1 text-right">STL</th>
                          <th className="px-1 text-right">BLK</th>
                          <th className="pl-1 text-right">FG</th>
                          <th className="pl-1 text-right">3PT</th>
                        </tr>
                      </thead>
                      <tbody>
                        {tbl.rows.map((r) => (
                          <tr key={r.playerId} className="border-b border-[#0E0E0E]/20 last:border-0">
                            <td className="py-1 pr-2 font-semibold text-[#0E0E0E]">
                              <span className="truncate">{r.name}</span>
                              {r.isBench && <span className="ml-1 text-[9px] text-[#52525B]">(BN)</span>}
                              {r.injured && (seriesFinished || gameEndedPause) && (
                                <span
                                  className="ml-1.5 inline-flex items-center rounded bg-[#FEE2E2] px-1 py-0.5 text-[8px] font-extrabold uppercase text-[#B91C1C]"
                                  title={r.injuryNote || 'Injured'}
                                >
                                  INJ
                                </span>
                              )}
                              {r.injured && (seriesFinished || gameEndedPause) && r.injuryNote && (
                                <div className="text-[9px] font-normal text-[#B91C1C]">{r.injuryNote}</div>
                              )}
                            </td>
                            <td className="px-1 text-right font-mono-num text-[#52525B]">{r.min ?? '—'}</td>
                            <td className="px-1 text-right font-mono-num font-extrabold text-[#0E0E0E]">{r.pts}</td>
                            <td className="px-1 text-right font-mono-num text-[#27272A]">{r.reb}</td>
                            <td className="px-1 text-right font-mono-num text-[#27272A]">{r.ast}</td>
                            <td className="px-1 text-right font-mono-num text-[#52525B]">{r.stl}</td>
                            <td className="px-1 text-right font-mono-num text-[#52525B]">{r.blk}</td>
                            <td className="pl-1 text-right font-mono-num text-[#52525B]">{r.fgm}/{r.fga}</td>
                            <td className="pl-1 text-right font-mono-num text-[#52525B]">{r.tpm}/{r.tpa}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Injury Report Strip (spoiler-free up to revealed game) */}
          {sim.injuriesEnabled && (() => {
            const maxVisibleGame = seriesFinished
              ? games.length
              : gameEndedPause
              ? activeGame.game
              : activeGame.game - 1;
            const visibleInjuries = (sim.injuries || []).filter((inj) => inj.game <= maxVisibleGame);
            if (visibleInjuries.length === 0) return null;
            return (
              <div className="relative mt-4 rounded-none border-2 border-[#0E0E0E] bg-[#FEE2E2] px-3.5 py-2.5">
                <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#B91C1C]">
                  <HeartPulse className="h-3.5 w-3.5" />
                  Series Injury Report ({visibleInjuries.length})
                </div>
                <div className="flex flex-wrap gap-2">
                  {visibleInjuries.map((inj) => (
                    <span
                      key={inj.id}
                      className="rounded-none border-2 border-[#0E0E0E] bg-[#FAF7F0] px-2.5 py-1 text-[11px] text-[#B91C1C]"
                    >
                      <strong className="text-[#0E0E0E]">G{inj.game} {inj.playerName}</strong>{' '}
                      <span className="text-[#52525B]">({inj.teamName})</span> — {inj.bodyPart} ({inj.statusText})
                    </span>
                  ))}
                </div>
              </div>
            );
          })()}

          {/* Completed / Live Games Strip (no future spoilers!) */}
          <div
            className={`relative mt-4 grid gap-2 ${
              games.length === 1
                ? 'mx-auto max-w-md grid-cols-1'
                : games.length <= 3
                ? 'sm:grid-cols-3'
                : games.length <= 5
                ? 'sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5'
                : 'sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7'
            }`}
          >
            {games.map((g, idx) => {
              const isRevealed = seriesFinished || idx < gameIdx || (idx === gameIdx && gameEndedPause);
              const isLive = !seriesFinished && idx === gameIdx && !gameEndedPause;
              return (
                <button
                  key={g.game}
                  disabled={!isRevealed && !isLive}
                  onClick={() => {
                    if (isRevealed) {
                      setGameIdx(idx);
                      setPlayIdx(Math.max(0, (g.plays?.length || 1) - 1));
                      setIsPlaying(false);
                      setGameEndedPause(!seriesFinished && idx < games.length - 1);
                    }
                  }}
                  className={`rounded-none border-2 p-2.5 text-center transition ${
                    isLive
                      ? 'border-[#0E0E0E] bg-[#FEE2E2]'
                      : isRevealed
                      ? 'border-[#0E0E0E] bg-[#FAF7F0] hover:border-[#0E0E0E]'
                      : 'border-[#0E0E0E] bg-[#FAF7F0] opacity-50'
                  }`}
                >
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#52525B]">
                    {stage === 'regular'
                      ? `Matchup ${idx + 1}`
                      : sim.seriesLength === 1
                      ? 'Final Score'
                      : `Game ${g.game}`}{' '}
                    {isLive ? '• LIVE' : g.overtime && isRevealed ? '(OT)' : ''}
                  </div>
                  {isRevealed ? (
                    <div className="mt-1 space-y-0.5 font-mono-num text-xs">
                      <div className={`flex justify-between ${g.winnerId === (stage === 'regular' ? g.teamAId : sim.series.teamA.id) ? 'font-extrabold text-[#0E0E0E]' : 'text-[#52525B]'}`}>
                        <span className="truncate pr-1">{stage === 'regular' ? g.teamAName : sim.series.teamA.name}</span>
                        <span>{g.scoreA}</span>
                      </div>
                      <div className={`flex justify-between ${g.winnerId === (stage === 'regular' ? g.teamBId : sim.series.teamB.id) ? 'font-extrabold text-[#0E0E0E]' : 'text-[#52525B]'}`}>
                        <span className="truncate pr-1">{stage === 'regular' ? g.teamBName : sim.series.teamB.name}</span>
                        <span>{g.scoreB}</span>
                      </div>
                    </div>
                  ) : isLive ? (
                    <div className="mt-1 font-mono-num text-xs font-bold text-[#0E0E0E]">
                      {displayScoreA} - {displayScoreB}
                    </div>
                  ) : (
                    <div className="mt-1 text-[10px] font-semibold text-[#52525B]">Upcoming</div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Round-Robin Tournament Standings & Results (3–6 Players, Spoiler-Free!) */}
      {sim && sim.format === 'tournament' && sim.standings.length > 2 && (
        <div className="rounded-none border-2 border-[#0E0E0E] bg-[#FFFFFF] p-5 shadow-[4px_4px_0_#0E0E0E]">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-2xl font-bold uppercase text-[#0E0E0E]">
              {regularSeasonDone ? 'Final Round-Robin Standings' : `Live Round-Robin Standings (${completedRegCount}/${regGames.length})`}
            </h2>
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#0E0E0E]">
              {regularSeasonDone ? 'Top 2 Advanced To Finals' : 'Top 2 Advance To Finals'}
            </span>
          </div>
          <div className="overflow-x-auto rounded-none border-2 border-[#0E0E0E] bg-[#FAF7F0]">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#0E0E0E] text-[10px] uppercase tracking-wider text-[#52525B]">
                  <th className="px-3 py-2">Seed</th>
                  <th className="px-3 py-2">Team</th>
                  <th className="px-3 py-2 text-right">W-L</th>
                  <th className="px-3 py-2 text-right">Diff</th>
                  {showRatings && <th className="px-3 py-2 text-right">OVR</th>}
                </tr>
              </thead>
              <tbody>
                {liveStandings.map((st, idx) => {
                  const ptDiff = st.pointsFor - (st.pointsAgainst ?? st.pointsFor);
                  return (
                    <tr key={st.id} className="border-b border-[#0E0E0E] last:border-0">
                      <td className="px-3 py-2.5 font-mono-num font-bold text-[#52525B]">#{idx + 1}</td>
                      <td className="px-3 py-2.5 font-bold text-[#0E0E0E]">
                        {st.name}
                        {regularSeasonDone && idx < 2 && (
                          <span className="ml-2 rounded bg-[#FEF08A] px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-[#0E0E0E]">
                            Finals
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-num font-extrabold text-[#15803D]">
                        {st.wins}-{st.losses}
                      </td>
                      <td className={`px-3 py-2.5 text-right font-mono-num font-bold ${ptDiff >= 0 ? 'text-[#0E0E0E]' : 'text-[#B91C1C]'}`}>
                        {ptDiff >= 0 ? `+${ptDiff}` : ptDiff}
                      </td>
                      {showRatings && (
                        <td className="px-3 py-2.5 text-right font-mono-num font-extrabold text-[#0E0E0E]">
                          {st.ovr}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {sim.matchups && sim.matchups.length > 0 && (
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {sim.matchups.map((gm, idx) => {
                const done = regularSeasonDone || idx < completedRegCount;
                const liveNow = !regularSeasonDone && stage === 'regular' && idx === gameIdx && !gameEndedPause;
                return (
                  <div
                    key={`rr_${gm.game}`}
                    className={`flex items-center justify-between rounded-none border-2 px-3 py-2 text-xs ${
                      liveNow
                        ? 'border-[#0E0E0E] bg-[#FEE2E2]'
                        : done
                        ? 'border-[#0E0E0E] bg-[#FAF7F0]'
                        : 'border-[#0E0E0E] bg-[#FAF7F0] opacity-60'
                    }`}
                  >
                    <span className={done && gm.winnerId === gm.teamAId ? 'font-bold text-[#FF4D00]' : 'text-[#52525B]'}>
                      {gm.teamAName} {done ? gm.scoreA : ''}
                    </span>
                    <span className="text-[10px] font-bold uppercase text-[#52525B]">
                      {liveNow ? 'LIVE' : done ? (gm.overtime ? 'OT' : 'FINAL') : 'vs'}
                    </span>
                    <span className={done && gm.winnerId === gm.teamBId ? 'font-bold text-[#FF4D00]' : 'text-[#52525B]'}>
                      {done ? `${gm.scoreB} ` : ''}{gm.teamBName}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Draft Awards Strip */}
      {room.awards.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {room.awards.map((a) => {
            const tone =
              a.tone === 'emerald'
                ? 'border-[#0E0E0E] bg-[#DCFCE7] text-[#15803D] shadow-[3px_3px_0_#0E0E0E]'
                : a.tone === 'red'
                ? 'border-[#0E0E0E] bg-[#FEE2E2] text-[#B91C1C] shadow-[3px_3px_0_#0E0E0E]'
                : a.tone === 'amber'
                ? 'border-[#0E0E0E] bg-[#FEF08A] text-[#0E0E0E] shadow-[3px_3px_0_#0E0E0E]'
                : 'border-[#0E0E0E] bg-[#FFFFFF] text-[#0E0E0E] shadow-[3px_3px_0_#0E0E0E]';
            return (
              <div key={a.id} className={`rounded-none border-2 p-4 ${tone}`}>
                <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-widest opacity-90">
                  <Trophy className="h-3.5 w-3.5" />
                  {a.title}
                </div>
                <div className="mt-1 font-display text-xl font-bold uppercase text-[#0E0E0E]">
                  {a.playerName}
                </div>
                <div className="mt-0.5 text-xs font-semibold text-[#27272A]">
                  {a.managerName} • {a.detail}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Team Ratings Comparison Bars */}
      <div className="rounded-none border-2 border-[#0E0E0E] bg-[#FFFFFF] p-5 shadow-[4px_4px_0_#0E0E0E]">
        <h2 className="mb-4 font-display text-2xl font-bold uppercase text-[#0E0E0E]">
          Team Breakdown
        </h2>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {drafters.map((m) => {
            const met = m.metrics;
            if (!met) return null;
            const bars = [
              { label: 'Offense', val: met.offense, color: 'bg-[#FF4D00]' },
              { label: 'Defense', val: met.defense, color: 'bg-[#0E0E0E]' },
              { label: 'Playmaking', val: met.playmaking, color: 'bg-[#16A34A]' },
              { label: 'Rebounding', val: met.rebounding, color: 'bg-[#FACC15]' },
              { label: 'Clutch', val: met.clutch, color: 'bg-[#DC2626]' },
            ];
            return (
              <div key={m.id} className="rounded-none border-2 border-[#0E0E0E] bg-[#FAF7F0] p-4">
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <div className="flex items-center gap-1.5 font-display text-xl font-bold uppercase text-[#0E0E0E]">
                      {seriesFinished && sim?.championId === m.id && <Crown className="h-4 w-4 text-[#0E0E0E]" />}
                      {m.name}
                    </div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#52525B]">
                      {showRatings ? (
                        <>
                          Starters {met.starterOvr}
                          {met.hasBench ? ` • Bench ${met.benchOvr}` : ''}
                        </>
                      ) : (
                        <span>{met.hasBench ? 'Starting 5 + Bench' : 'Starting 5'}</span>
                      )}
                      {met.oopCount > 0 ? ` • ${met.oopCount} OOP (${met.totalPenalty})` : ''}
                    </div>
                  </div>
                  {showRatings && (
                    <div className="rounded-none border-2 border-[#0E0E0E] bg-[#FEF08A] px-3 py-1 text-center">
                      <div className="font-mono-num text-2xl font-extrabold leading-none text-[#0E0E0E]">
                        {met.teamOvr}
                      </div>
                      <div className="text-[8px] font-bold uppercase text-[#0E0E0E]">Team OVR</div>
                    </div>
                  )}
                </div>
                <div className="space-y-2">
                  {bars.map((b) => (
                    <div key={b.label} className="flex items-center gap-2 text-[11px]">
                      <span className="w-20 font-semibold text-[#52525B]">{b.label}</span>
                      <div className="h-2.5 flex-1 overflow-hidden rounded-none border border-[#0E0E0E] bg-[#E7E0D0]">
                        <div className={`h-full rounded-none ${b.color}`} style={{ width: `${Math.min(100, b.val)}%` }} />
                      </div>
                      <span className="w-7 text-right font-mono-num font-bold text-[#0E0E0E]">{b.val}</span>
                    </div>
                  ))}
                </div>
                {met.synergy && met.synergy.label !== 'Incomplete' && (
                  <div className="mt-3.5 border-t border-[#0E0E0E] pt-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#52525B]">
                        Archetype Synergy • <span className="text-[#0E0E0E]">{met.synergy.label}</span>
                      </span>
                      <span
                        className={`rounded-none border-2 px-1.5 py-0.5 font-mono-num text-[10px] font-extrabold ${
                          met.synergy.bonus > 0
                            ? 'border-[#0E0E0E] bg-[#DCFCE7] text-[#15803D]'
                            : met.synergy.bonus < 0
                            ? 'border-[#0E0E0E] bg-[#FEE2E2] text-[#B91C1C]'
                            : 'border-[#0E0E0E] bg-[#E7E0D0] text-[#27272A]'
                        }`}
                      >
                        {met.synergy.bonus > 0 ? `+${met.synergy.bonus.toFixed(1)}` : met.synergy.bonus.toFixed(1)}
                      </span>
                    </div>
                    {met.synergy.badges.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {met.synergy.badges.map((bg) => (
                          <span
                            key={bg.label}
                            className={`rounded-none border-2 px-2 py-0.5 text-[10px] font-semibold ${
                              bg.tone === 'emerald'
                                ? 'border-[#0E0E0E] bg-[#DCFCE7] text-[#15803D]'
                                : 'border-[#0E0E0E] bg-[#FEE2E2] text-[#B91C1C]'
                            }`}
                          >
                            {bg.label}{' '}
                            <span className="font-mono-num">
                              {bg.delta > 0 ? `+${bg.delta.toFixed(1)}` : bg.delta.toFixed(1)}
                            </span>
                          </span>
                        ))}
                      </div>
                    )}
                    {met.synergy.archetypes.length > 0 && (
                      <div className="mt-2 text-[10px] leading-relaxed text-[#52525B]">
                        {met.synergy.archetypes
                          .map((a) => `${a.slotType} ${a.archetype}`)
                          .join(' • ')}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Friend Voting */}
      <div className="rounded-none border-2 border-[#0E0E0E] bg-[#FFFFFF] p-5 shadow-[4px_4px_0_#0E0E0E]">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-2xl font-bold uppercase text-[#0E0E0E]">
              Who Actually Drafted The Better Team?
            </h2>
            <p className="text-xs text-[#52525B]">
              Vote with your friends (spectators can vote too!).
            </p>
          </div>
          <span className="rounded-full border-2 border-[#0E0E0E] bg-[#FFFFFF] px-3 py-1 font-mono-num text-xs font-bold text-[#27272A]">
            {room.totalVotes} Vote{room.totalVotes === 1 ? '' : 's'}
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {drafters.map((m) => {
            const count = room.voteCounts[m.id] || 0;
            const pct = room.totalVotes > 0 ? Math.round((count / room.totalVotes) * 100) : 0;
            const voted = myVote === m.id;
            return (
              <button
                key={m.id}
                onClick={() => onVote(m.id)}
                className={`relative overflow-hidden rounded-none border-2 p-4 text-left transition ${
                  voted
                    ? 'border-[#0E0E0E] bg-[#DCFCE7]'
                    : 'border-[#0E0E0E] bg-[#FAF7F0] hover:border-[#0E0E0E]'
                }`}
              >
                <div
                  className="pointer-events-none absolute inset-y-0 left-0 bg-[#DCFCE7] transition-all"
                  style={{ width: `${pct}%` }}
                />
                <div className="relative flex items-center justify-between">
                  <div>
                    <div className="font-display text-xl font-bold uppercase text-[#0E0E0E]">{m.name}</div>
                    <div className="text-xs font-semibold text-[#52525B]">
                      {count} vote{count === 1 ? '' : 's'} ({pct}%)
                    </div>
                  </div>
                  <div
                    className={`flex items-center gap-1 rounded-none px-3 py-1.5 text-xs font-extrabold uppercase ${
                      voted ? 'bg-[#16A34A] text-white' : 'bg-[#E7E0D0] text-[#0E0E0E]'
                    }`}
                  >
                    <ThumbsUp className="h-3.5 w-3.5" />
                    {voted ? 'Voted' : 'Vote'}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Persistent Friend League Standings (Neon Postgres) */}
      {room.settings.leagueCode && room.leagueStandings && room.leagueStandings.length > 0 && (
        <div className="rounded-none border-2 border-[#0E0E0E] bg-[#FFFFFF] p-5 shadow-[4px_4px_0_#0E0E0E]">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Crown className="h-5 w-5 text-[#FF4D00]" />
              <h2 className="font-display text-2xl font-bold uppercase text-[#0E0E0E]">
                All-Time League: {room.settings.leagueCode}
              </h2>
            </div>
            <span className="border border-[#0E0E0E] bg-[#DCFCE7] px-2 py-0.5 font-mono-num text-[10px] font-bold uppercase text-[#15803D]">
              Saved Permanently
            </span>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {room.leagueStandings.map((entry, idx) => (
              <div
                key={entry.playerKey}
                className="flex items-center justify-between rounded-none border-2 border-[#0E0E0E] bg-[#FAF7F0] px-4 py-3"
              >
                <div>
                  <div className="flex items-center gap-1.5 font-display text-lg font-bold uppercase text-[#0E0E0E]">
                    <span className="font-mono-num text-sm text-[#FF4D00]">#{idx + 1}</span>
                    {entry.name}
                  </div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#52525B]">
                    {entry.draftsPlayed} draft{entry.draftsPlayed === 1 ? '' : 's'}
                    {showRatings && entry.bestOvr > 0 ? ` • Best ${entry.bestOvr} OVR` : ''}
                  </div>
                </div>
                <div className="font-mono-num text-xl font-extrabold text-[#0E0E0E]">
                  {entry.titles}W
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Session Leaderboard */}
      {room.sessionLeaderboard && room.sessionLeaderboard.length > 0 && (
        <div className="rounded-none border-2 border-[#0E0E0E] bg-[#FFFFFF] p-5 shadow-[4px_4px_0_#0E0E0E]">
          <div className="mb-3 flex items-center gap-2">
            <Trophy className="h-5 w-5 text-[#0E0E0E]" />
            <h2 className="font-display text-2xl font-bold uppercase text-[#0E0E0E]">
              Session Leaderboard
            </h2>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {room.sessionLeaderboard.map((entry, idx) => (
              <div
                key={`${entry.name}-${idx}`}
                className="flex items-center justify-between rounded-none border-2 border-[#0E0E0E] bg-[#FAF7F0] px-4 py-3"
              >
                <div>
                  <div className="flex items-center gap-1.5 font-display text-lg font-bold uppercase text-[#0E0E0E]">
                    {idx === 0 ? <Crown className="h-4 w-4 text-[#0E0E0E]" /> : <span className="font-mono-num text-sm text-[#52525B]">#{idx + 1}</span>}
                    {entry.name}
                  </div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#52525B]">
                    {entry.draftsPlayed} draft{entry.draftsPlayed === 1 ? '' : 's'}
                    {showRatings ? ` • Best ${entry.bestTeamOvr} OVR` : ''}
                  </div>
                </div>
                <div className="font-mono-num text-xl font-extrabold text-[#0E0E0E]">
                  {entry.titles}W
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Final Squads */}
      <div>
        <h2 className="mb-3 font-display text-2xl font-bold uppercase text-[#0E0E0E]">
          Final Squads (Swap Slots, Allocate Minutes, Or Auto-Fix)
        </h2>
        <RosterBoard
          room={room}
          onSwapSlots={onSwapSlots}
          onAutoOptimize={onAutoOptimize}
          onSetMinutes={onSetMinutes}
        />
      </div>

      {seriesFinished && <AdSlot slotKey="showdownBanner" />}
    </div>
  );
}
