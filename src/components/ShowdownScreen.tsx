import { useState, useEffect, useMemo } from 'react';
import {
  Crown,
  Download,
  FastForward,
  HeartPulse,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  ThumbsUp,
  Trophy,
  RefreshCw,
} from 'lucide-react';
import { BoxScoreRow, RoomState, SeriesLength } from '../types';
import { downloadMatchupCard } from '../utils/matchupCard';
import { PlayerAvatar } from './PlayerCard';
import { RosterBoard } from './RosterBoard';

interface ShowdownScreenProps {
  room: RoomState;
  myVote: string | null;
  onSimulate: (seriesLength?: SeriesLength) => void;
  onVote: (managerId: string) => void;
  onSwapSlots: (managerId: string, idxA: number, idxB: number) => void;
  onAutoOptimize: (managerId: string) => void;
  onSetMinutes: (managerId: string, minutesBySlot: number[]) => void;
  onRematch: () => void;
}

const PLAY_DELAY_MS: Record<1 | 2 | 4 | 8, number> = {
  1: 1050,
  2: 520,
  4: 240,
  8: 115,
};

const INTERMISSION_MS: Record<1 | 2 | 4 | 8, number> = {
  1: 2400,
  2: 1200,
  4: 650,
  8: 350,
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
  onRematch,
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

  const shownPlays = plays.slice(0, Math.min(playIdx + 1, plays.length)).reverse();
  const displayScoreA = seriesFinished
    ? games[games.length - 1]?.scoreA ?? 0
    : currentPlay?.scoreA ?? 0;
  const displayScoreB = seriesFinished
    ? games[games.length - 1]?.scoreB ?? 0
    : currentPlay?.scoreB ?? 0;

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 pb-20">
      {sim && activeGame && (
        <div className="relative overflow-hidden rounded-xl border border-zinc-800 bg-[#121419] p-5 sm:p-6">

          {/* Header Bar */}
          <div className="relative flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <div>
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-1 text-[11px] font-extrabold uppercase tracking-[0.2em] text-amber-300">
                  <Trophy className="h-3.5 w-3.5" />
                  {sim.format === 'tournament'
                    ? `Tournament • ${sim.formatLabel} Finals`
                    : sim.seriesLength === 1
                    ? 'Single Game Showdown'
                    : `${sim.formatLabel} Series`}
                </span>
                {!seriesFinished ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-red-500/50 bg-red-500/20 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-widest text-red-200">
                    <span className="h-2 w-2 rounded-full bg-red-400 animate-pulse" />
                    {stage === 'regular'
                      ? `Regular Season • Matchup ${gameIdx + 1}/${regGames.length}`
                      : `Finals Live • Game ${activeGame.game}`}
                  </span>
                ) : (
                  <span className="rounded-full border border-emerald-400/45 bg-emerald-500/15 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-widest text-emerald-300">
                    Final Result
                  </span>
                )}
              </div>

              {seriesFinished ? (
                <>
                  <h1 className="font-display text-4xl font-bold uppercase text-white sm:text-6xl">
                    {sim.championName} <span className="text-amber-400">Wins It All!</span>
                  </h1>
                  <p className="mt-1 text-sm font-medium text-slate-300">
                    {sim.series.winnerName} beat {sim.series.loserName} ({sim.series.seriesScore}) in the simulated{' '}
                    {sim.seriesLength === 1 ? 'game' : `${sim.formatLabel} Finals`}.
                    Vote below if you think a different team is actually better!
                  </p>
                </>
              ) : stage === 'regular' ? (
                <>
                  <h1 className="font-display text-3xl font-bold uppercase text-white sm:text-5xl">
                    {activeTeamA.name} <span className="text-amber-400">vs</span> {activeTeamB.name}
                  </h1>
                  <p className="mt-1 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Round-Robin Regular Season • Top 2 Advance to {sim.formatLabel} Finals
                  </p>
                </>
              ) : (
                <>
                  <h1 className="font-display text-3xl font-bold uppercase text-white sm:text-5xl">
                    {sim.series.teamA.name} <span className="text-amber-400">vs</span> {sim.series.teamB.name}
                  </h1>
                  <p className="mt-1 text-xs font-semibold uppercase tracking-wider text-slate-400">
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
                <div className="flex items-center gap-3 rounded-2xl border border-amber-400/35 bg-slate-950/85 px-4 py-3 animate-slide-up">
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
                    <div className="text-[10px] font-extrabold uppercase tracking-widest text-amber-400">
                      Finals MVP
                    </div>
                    <div className="font-display text-xl font-bold uppercase text-white">
                      {sim.mvp.name}
                    </div>
                    <div className="font-mono-num text-[11px] text-slate-300">{sim.mvp.statLine}</div>
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-950/90 p-1">
                  {([
                    { val: 1 as const, label: '1G' },
                    { val: 3 as const, label: 'Bo3' },
                    { val: 5 as const, label: 'Bo5' },
                    { val: 7 as const, label: 'Bo7' },
                  ]).map((opt) => (
                    <button
                      key={opt.val}
                      onClick={() => onSimulate(opt.val)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold uppercase transition ${
                        (sim.seriesLength || room.settings.seriesLength) === opt.val
                          ? 'bg-amber-400 text-slate-950'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <div className="flex gap-1.5">
                  <button
                    onClick={() => onSimulate(sim.seriesLength)}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-2 text-xs font-extrabold uppercase tracking-wider text-amber-300 transition hover:bg-amber-500/25"
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> Re-Sim
                  </button>
                  <button
                    onClick={() => downloadMatchupCard(room)}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-emerald-400/45 bg-emerald-500/15 px-3 py-2 text-xs font-extrabold uppercase tracking-wider text-emerald-200 transition hover:bg-emerald-500/25"
                    title="Download shareable PNG matchup card"
                  >
                    <Download className="h-3.5 w-3.5" /> PNG
                  </button>
                  {room.isHost && (
                    <button
                      onClick={onRematch}
                      className="flex items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-3 py-2 text-xs font-extrabold uppercase tracking-wider text-slate-950 transition hover:bg-amber-300"
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Lobby
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Live Broadcast Scorebug + Controls */}
          <div className="relative mt-5 rounded-2xl border border-slate-700/90 bg-slate-950/90 p-4">
            <div className="grid items-center gap-4 md:grid-cols-3">
              {/* Team A */}
              <div className="flex items-center justify-between gap-2 md:justify-end">
                <div className="text-left md:text-right">
                  <div className="font-display text-2xl font-bold uppercase text-white sm:text-3xl">
                    {activeTeamA.name}
                  </div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {showRatings && activeTeamA.ovr > 0 ? `${activeTeamA.ovr} Team OVR` : stage === 'regular' ? 'Regular Season' : 'Finalist'}
                    {stage === 'finals' && sim.seriesLength > 1 ? ` • ${liveWinsA}W` : ''}
                  </div>
                </div>
                <div
                  className={`font-mono-num text-4xl font-extrabold sm:text-5xl ${
                    displayScoreA > displayScoreB ? 'text-amber-400' : 'text-slate-300'
                  }`}
                >
                  {displayScoreA}
                </div>
              </div>

              {/* Center Clock & Status */}
              <div className="flex flex-col items-center justify-center rounded-xl border border-slate-800 bg-slate-900/90 px-4 py-2 text-center">
                <div className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-amber-300">
                  {stage === 'regular' ? `Matchup ${gameIdx + 1}` : `Game ${activeGame.game}`} {activeGame.overtime ? '• OT' : ''}
                </div>
                <div className="font-mono-num text-xl font-extrabold text-white">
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
                  className={`font-mono-num text-4xl font-extrabold sm:text-5xl ${
                    displayScoreB > displayScoreA ? 'text-amber-400' : 'text-slate-300'
                  }`}
                >
                  {displayScoreB}
                </div>
                <div className="text-right md:text-left">
                  <div className="font-display text-2xl font-bold uppercase text-white sm:text-3xl">
                    {activeTeamB.name}
                  </div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {showRatings && activeTeamB.ovr > 0 ? `${activeTeamB.ovr} Team OVR` : stage === 'regular' ? 'Regular Season' : 'Finalist'}
                    {stage === 'finals' && sim.seriesLength > 1 ? ` • ${liveWinsB}W` : ''}
                  </div>
                </div>
              </div>
            </div>

            {/* Playback & Jump Controls */}
            {!seriesFinished && (
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2 border-t border-slate-800 pt-3">
                {!gameEndedPause ? (
                  <>
                    <button
                      onClick={() => setIsPlaying((p) => !p)}
                      className="flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold uppercase tracking-wider text-slate-950 hover:bg-amber-300"
                    >
                      {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                      {isPlaying ? 'Pause' : 'Play'}
                    </button>
                    <div
                      className="inline-flex items-center overflow-hidden rounded-xl border border-slate-700 bg-slate-900 p-0.5"
                      role="group"
                      aria-label="Simulation speed"
                    >
                      {SPEED_OPTIONS.map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setSpeed(opt)}
                          className={`rounded-lg px-2.5 py-1.5 font-mono-num text-xs font-bold transition ${
                            speed === opt
                              ? 'bg-[#F97316] text-zinc-950'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          {opt}x
                        </button>
                      ))}
                    </div>
                    <button
                      onClick={handleJumpGame}
                      className="flex items-center gap-1.5 rounded-xl border border-sky-400/50 bg-sky-500/15 px-3.5 py-2 text-xs font-extrabold uppercase tracking-wider text-sky-200 hover:bg-sky-500/25"
                    >
                      <SkipForward className="h-3.5 w-3.5" /> Skip 1 Game
                    </button>
                  </>
                ) : (
                  <button
                    onClick={handleNextGame}
                    className="flex items-center gap-1.5 rounded-xl bg-emerald-400 px-5 py-2 text-xs font-extrabold uppercase tracking-wider text-slate-950 hover:bg-emerald-300"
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
                    className="flex items-center gap-1.5 rounded-xl border border-[#F97316]/60 bg-[#F97316]/15 px-3.5 py-2 text-xs font-extrabold uppercase tracking-wider text-orange-200 hover:bg-[#F97316]/25"
                  >
                    <FastForward className="h-3.5 w-3.5" />
                    Skip Regular Season → Start Finals
                  </button>
                ) : (
                  <button
                    onClick={handleJumpSeries}
                    className="flex items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-500/15 px-3.5 py-2 text-xs font-extrabold uppercase tracking-wider text-amber-200 hover:bg-amber-500/25"
                  >
                    <FastForward className="h-3.5 w-3.5" />
                    {sim.seriesLength === 1 ? 'Skip To Final' : 'Skip to End of Finals'}
                  </button>
                )}
              </div>
            )}

            {/* End-of-Game MVP Callout */}
            {gameEndedPause && activeGame.gameMvp && (
              <div className="mt-3 rounded-xl border border-emerald-500/40 bg-emerald-950/35 px-4 py-2 text-center text-xs font-bold text-emerald-200">
                Game {activeGame.game} Final: {activeGame.note} • Game MVP: {activeGame.gameMvp.name} ({activeGame.gameMvp.pts} PTS / {activeGame.gameMvp.reb} REB / {activeGame.gameMvp.ast} AST)
              </div>
            )}

            {/* Play-by-Play vs Full Box Score Toggle */}
            <div className="mt-4 flex items-center justify-center gap-1.5">
              <button
                onClick={() => setFeedTab('pbp')}
                className={`rounded-lg px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider ${
                  feedTab === 'pbp' ? 'bg-amber-400 text-slate-950' : 'bg-slate-900 text-slate-400 hover:text-white'
                }`}
              >
                Play-by-Play
              </button>
              <button
                onClick={() => setFeedTab('box')}
                className={`rounded-lg px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider ${
                  feedTab === 'box' ? 'bg-amber-400 text-slate-950' : 'bg-slate-900 text-slate-400 hover:text-white'
                }`}
              >
                Full Box Score
              </button>
            </div>

            {/* Live Play-by-Play Feed */}
            {feedTab === 'pbp' && shownPlays.length > 0 && (
              <div className="mt-3 max-h-60 space-y-1.5 overflow-y-auto pr-1">
                {shownPlays.map((p, idx) => (
                  <div
                    key={p.id}
                    className={`flex items-center gap-3 rounded-xl border px-3 py-2 text-xs transition ${
                      p.type === 'injury'
                        ? 'border-rose-500/50 bg-rose-950/35 text-rose-100 animate-slide-up'
                        : idx === 0
                        ? p.type === 'buzzer' || p.type === 'clutch'
                          ? 'border-amber-400/60 bg-amber-500/15 text-white animate-slide-up'
                          : 'border-slate-600 bg-slate-900 text-white animate-slide-up'
                        : 'border-slate-800/80 bg-slate-950/60 text-slate-400'
                    }`}
                  >
                    <div
                      className={`w-16 shrink-0 font-mono-num text-[10px] font-bold ${
                        p.type === 'injury' ? 'text-rose-300' : 'text-amber-300'
                      }`}
                    >
                      {p.quarter} {p.clock}
                    </div>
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
                        <HeartPulse className="mr-1 inline h-3.5 w-3.5 text-rose-400" />
                      )}
                      {p.text}
                    </div>
                    <div className="shrink-0 font-mono-num text-[11px] font-extrabold text-slate-200">
                      {p.scoreA}-{p.scoreB}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Full Player Box Scores */}
            {feedTab === 'box' && activeGame && (
              !seriesFinished && !gameEndedPause ? (
                <div className="mt-3 flex flex-col items-center justify-center gap-2.5 rounded-xl border border-dashed border-slate-700 bg-slate-950/80 px-4 py-6 text-center">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                    Box score unlocks when Game {activeGame.game} finishes
                  </div>
                  <button
                    onClick={handleJumpGame}
                    className="flex items-center gap-1.5 rounded-xl border border-sky-400/50 bg-sky-500/15 px-3.5 py-2 text-xs font-extrabold uppercase tracking-wider text-sky-200 hover:bg-sky-500/25"
                  >
                    <SkipForward className="h-3.5 w-3.5" /> Jump Through Game
                  </button>
                </div>
              ) : (
                <div className="mt-3 grid gap-3 lg:grid-cols-2">
                  {([
                    { id: activeTeamA.id, name: activeTeamA.name, rows: activeGame.boxScoreA || [] },
                    { id: activeTeamB.id, name: activeTeamB.name, rows: activeGame.boxScoreB || [] },
                  ] as { id: string; name: string; rows: BoxScoreRow[] }[]).map((tbl) => (
                    <div key={tbl.id} className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/90 p-2.5">
                      <div className="mb-1.5 font-display text-sm font-bold uppercase text-amber-300">
                        {tbl.name} — {stage === 'regular' ? `Matchup ${gameIdx + 1}` : `Game ${activeGame.game}`} Box Score
                      </div>
                      <table className="w-full text-left text-[11px]">
                        <thead>
                          <tr className="border-b border-slate-800 text-[9px] uppercase text-slate-400">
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
                            <tr key={r.playerId} className="border-b border-slate-900/80 last:border-0">
                              <td className="py-1 pr-2 font-semibold text-white">
                                <span className="truncate">{r.name}</span>
                                {r.isBench && <span className="ml-1 text-[9px] text-zinc-500">(BN)</span>}
                                {r.injured && (
                                  <span
                                    className="ml-1.5 inline-flex items-center rounded bg-rose-500/20 px-1 py-0.5 text-[8px] font-extrabold uppercase text-rose-300"
                                    title={r.injuryNote || 'Injured'}
                                  >
                                    INJ
                                  </span>
                                )}
                                {r.injured && r.injuryNote && (
                                  <div className="text-[9px] font-normal text-rose-300/80">{r.injuryNote}</div>
                                )}
                              </td>
                              <td className="px-1 text-right font-mono-num text-zinc-400">{r.min ?? '—'}</td>
                              <td className="px-1 text-right font-mono-num font-extrabold text-amber-300">{r.pts}</td>
                              <td className="px-1 text-right font-mono-num text-slate-300">{r.reb}</td>
                              <td className="px-1 text-right font-mono-num text-slate-300">{r.ast}</td>
                              <td className="px-1 text-right font-mono-num text-slate-400">{r.stl}</td>
                              <td className="px-1 text-right font-mono-num text-slate-400">{r.blk}</td>
                              <td className="pl-1 text-right font-mono-num text-slate-400">{r.fgm}/{r.fga}</td>
                              <td className="pl-1 text-right font-mono-num text-slate-400">{r.tpm}/{r.tpa}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ))}
                </div>
              )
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
              <div className="relative mt-4 rounded-xl border border-rose-500/35 bg-rose-950/20 px-3.5 py-2.5">
                <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-rose-300">
                  <HeartPulse className="h-3.5 w-3.5" />
                  Series Injury Report ({visibleInjuries.length})
                </div>
                <div className="flex flex-wrap gap-2">
                  {visibleInjuries.map((inj) => (
                    <span
                      key={inj.id}
                      className="rounded-lg border border-rose-500/30 bg-zinc-950/80 px-2.5 py-1 text-[11px] text-rose-100"
                    >
                      <strong className="text-white">G{inj.game} {inj.playerName}</strong>{' '}
                      <span className="text-zinc-400">({inj.teamName})</span> — {inj.bodyPart} ({inj.statusText})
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
                  className={`rounded-xl border p-2.5 text-center transition ${
                    isLive
                      ? 'border-red-500/60 bg-red-950/30'
                      : isRevealed
                      ? 'border-slate-700 bg-slate-950/80 hover:border-amber-400/60'
                      : 'border-slate-800/60 bg-slate-950/35 opacity-50'
                  }`}
                >
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {stage === 'regular'
                      ? `Matchup ${idx + 1}`
                      : sim.seriesLength === 1
                      ? 'Final Score'
                      : `Game ${g.game}`}{' '}
                    {isLive ? '• LIVE' : g.overtime && isRevealed ? '(OT)' : ''}
                  </div>
                  {isRevealed ? (
                    <div className="mt-1 space-y-0.5 font-mono-num text-xs">
                      <div className={`flex justify-between ${g.winnerId === (stage === 'regular' ? g.teamAId : sim.series.teamA.id) ? 'font-extrabold text-amber-300' : 'text-slate-400'}`}>
                        <span className="truncate pr-1">{stage === 'regular' ? g.teamAName : sim.series.teamA.name}</span>
                        <span>{g.scoreA}</span>
                      </div>
                      <div className={`flex justify-between ${g.winnerId === (stage === 'regular' ? g.teamBId : sim.series.teamB.id) ? 'font-extrabold text-amber-300' : 'text-slate-400'}`}>
                        <span className="truncate pr-1">{stage === 'regular' ? g.teamBName : sim.series.teamB.name}</span>
                        <span>{g.scoreB}</span>
                      </div>
                    </div>
                  ) : isLive ? (
                    <div className="mt-1 font-mono-num text-xs font-bold text-white">
                      {displayScoreA} - {displayScoreB}
                    </div>
                  ) : (
                    <div className="mt-1 text-[10px] font-semibold text-slate-600">Upcoming</div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Round-Robin Tournament Standings & Results (3–6 Players, Spoiler-Free!) */}
      {sim && sim.format === 'tournament' && sim.standings.length > 2 && (
        <div className="rounded-xl border border-zinc-800 bg-[#121419] p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-2xl font-bold uppercase text-white">
              {regularSeasonDone ? 'Final Round-Robin Standings' : `Live Round-Robin Standings (${completedRegCount}/${regGames.length})`}
            </h2>
            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
              {regularSeasonDone ? 'Top 2 Advanced To Finals' : 'Top 2 Advance To Finals'}
            </span>
          </div>
          <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-950/75">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-400">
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
                    <tr key={st.id} className="border-b border-slate-900/80 last:border-0">
                      <td className="px-3 py-2.5 font-mono-num font-bold text-slate-400">#{idx + 1}</td>
                      <td className="px-3 py-2.5 font-bold text-white">
                        {st.name}
                        {regularSeasonDone && idx < 2 && (
                          <span className="ml-2 rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-amber-300">
                            Finals
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-num font-extrabold text-emerald-300">
                        {st.wins}-{st.losses}
                      </td>
                      <td className={`px-3 py-2.5 text-right font-mono-num font-bold ${ptDiff >= 0 ? 'text-sky-300' : 'text-rose-300'}`}>
                        {ptDiff >= 0 ? `+${ptDiff}` : ptDiff}
                      </td>
                      {showRatings && (
                        <td className="px-3 py-2.5 text-right font-mono-num font-extrabold text-amber-400">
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
                    className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs ${
                      liveNow
                        ? 'border-red-500/50 bg-red-950/25'
                        : done
                        ? 'border-slate-800 bg-slate-950/65'
                        : 'border-slate-800/60 bg-slate-950/35 opacity-60'
                    }`}
                  >
                    <span className={done && gm.winnerId === gm.teamAId ? 'font-bold text-amber-300' : 'text-slate-400'}>
                      {gm.teamAName} {done ? gm.scoreA : ''}
                    </span>
                    <span className="text-[10px] font-bold uppercase text-slate-500">
                      {liveNow ? 'LIVE' : done ? (gm.overtime ? 'OT' : 'FINAL') : 'vs'}
                    </span>
                    <span className={done && gm.winnerId === gm.teamBId ? 'font-bold text-amber-300' : 'text-slate-400'}>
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
                ? 'border-emerald-500/35 bg-emerald-950/20 text-emerald-300'
                : a.tone === 'red'
                ? 'border-rose-500/35 bg-rose-950/20 text-rose-300'
                : a.tone === 'amber'
                ? 'border-amber-500/35 bg-amber-950/20 text-amber-300'
                : 'border-sky-500/35 bg-sky-950/20 text-sky-300';
            return (
              <div key={a.id} className={`rounded-2xl border p-4 ${tone}`}>
                <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-widest opacity-90">
                  <Trophy className="h-3.5 w-3.5" />
                  {a.title}
                </div>
                <div className="mt-1 font-display text-xl font-bold uppercase text-white">
                  {a.playerName}
                </div>
                <div className="mt-0.5 text-xs font-semibold text-slate-300">
                  {a.managerName} • {a.detail}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Team Ratings Comparison Bars */}
      <div className="rounded-xl border border-zinc-800 bg-[#121419] p-5">
        <h2 className="mb-4 font-display text-2xl font-bold uppercase text-white">
          Team Breakdown
        </h2>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {drafters.map((m) => {
            const met = m.metrics;
            if (!met) return null;
            const bars = [
              { label: 'Offense', val: met.offense, color: 'bg-amber-400' },
              { label: 'Defense', val: met.defense, color: 'bg-sky-400' },
              { label: 'Playmaking', val: met.playmaking, color: 'bg-emerald-400' },
              { label: 'Rebounding', val: met.rebounding, color: 'bg-violet-400' },
              { label: 'Clutch', val: met.clutch, color: 'bg-rose-400' },
            ];
            return (
              <div key={m.id} className="rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <div className="flex items-center gap-1.5 font-display text-xl font-bold uppercase text-white">
                      {seriesFinished && sim?.championId === m.id && <Crown className="h-4 w-4 text-amber-400" />}
                      {m.name}
                    </div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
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
                    <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-1 text-center">
                      <div className="font-mono-num text-2xl font-extrabold leading-none text-amber-400">
                        {met.teamOvr}
                      </div>
                      <div className="text-[8px] font-bold uppercase text-amber-200/80">Team OVR</div>
                    </div>
                  )}
                </div>
                <div className="space-y-2">
                  {bars.map((b) => (
                    <div key={b.label} className="flex items-center gap-2 text-[11px]">
                      <span className="w-20 font-semibold text-slate-400">{b.label}</span>
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-800">
                        <div className={`h-full rounded-full ${b.color}`} style={{ width: `${Math.min(100, b.val)}%` }} />
                      </div>
                      <span className="w-7 text-right font-mono-num font-bold text-white">{b.val}</span>
                    </div>
                  ))}
                </div>
                {met.synergy && met.synergy.label !== 'Incomplete' && (
                  <div className="mt-3.5 border-t border-slate-800/90 pt-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Archetype Synergy • <span className="text-zinc-200">{met.synergy.label}</span>
                      </span>
                      <span
                        className={`rounded-md border px-1.5 py-0.5 font-mono-num text-[10px] font-extrabold ${
                          met.synergy.bonus > 0
                            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                            : met.synergy.bonus < 0
                            ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                            : 'border-zinc-700 bg-zinc-800/70 text-zinc-300'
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
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                              bg.tone === 'emerald'
                                ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-300'
                                : 'border-rose-500/35 bg-rose-500/12 text-rose-300'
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
                      <div className="mt-2 text-[10px] leading-relaxed text-zinc-400">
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
      <div className="rounded-xl border border-zinc-800 bg-[#121419] p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-2xl font-bold uppercase text-white">
              Who Actually Drafted The Better Team?
            </h2>
            <p className="text-xs text-slate-400">
              Vote with your friends (spectators can vote too!).
            </p>
          </div>
          <span className="rounded-full border border-slate-700 bg-slate-900 px-3 py-1 font-mono-num text-xs font-bold text-slate-300">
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
                className={`relative overflow-hidden rounded-2xl border p-4 text-left transition ${
                  voted
                    ? 'border-emerald-400 bg-emerald-500/15'
                    : 'border-slate-700 bg-slate-950/75 hover:border-amber-400'
                }`}
              >
                <div
                  className="pointer-events-none absolute inset-y-0 left-0 bg-emerald-500/10 transition-all"
                  style={{ width: `${pct}%` }}
                />
                <div className="relative flex items-center justify-between">
                  <div>
                    <div className="font-display text-xl font-bold uppercase text-white">{m.name}</div>
                    <div className="text-xs font-semibold text-slate-400">
                      {count} vote{count === 1 ? '' : 's'} ({pct}%)
                    </div>
                  </div>
                  <div
                    className={`flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-extrabold uppercase ${
                      voted ? 'bg-emerald-400 text-slate-950' : 'bg-slate-800 text-slate-200'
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

      {/* Session Leaderboard */}
      {room.sessionLeaderboard && room.sessionLeaderboard.length > 0 && (
        <div className="rounded-xl border border-zinc-800 bg-[#121419] p-5">
          <div className="mb-3 flex items-center gap-2">
            <Trophy className="h-5 w-5 text-amber-400" />
            <h2 className="font-display text-2xl font-bold uppercase text-white">
              Session Leaderboard
            </h2>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {room.sessionLeaderboard.map((entry, idx) => (
              <div
                key={`${entry.name}-${idx}`}
                className="flex items-center justify-between rounded-2xl border border-slate-800 bg-slate-950/75 px-4 py-3"
              >
                <div>
                  <div className="flex items-center gap-1.5 font-display text-lg font-bold uppercase text-white">
                    {idx === 0 ? <Crown className="h-4 w-4 text-amber-400" /> : <span className="font-mono-num text-sm text-zinc-500">#{idx + 1}</span>}
                    {entry.name}
                  </div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {entry.draftsPlayed} draft{entry.draftsPlayed === 1 ? '' : 's'}
                    {showRatings ? ` • Best ${entry.bestTeamOvr} OVR` : ''}
                  </div>
                </div>
                <div className="font-mono-num text-xl font-extrabold text-amber-400">
                  {entry.titles}W
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Final Squads */}
      <div>
        <h2 className="mb-3 font-display text-2xl font-bold uppercase text-white">
          Final Squads (Swap Slots, Allocate Minutes, Or Auto-Fix)
        </h2>
        <RosterBoard
          room={room}
          onSwapSlots={onSwapSlots}
          onAutoOptimize={onAutoOptimize}
          onSetMinutes={onSetMinutes}
        />
      </div>
    </div>
  );
}
