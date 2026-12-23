import { Crown, RotateCcw, ThumbsUp, Trophy, RefreshCw, Sparkles } from 'lucide-react';
import { RoomState, SeriesLength } from '../types';
import { PlayerAvatar } from './PlayerCard';
import { RosterBoard } from './RosterBoard';

interface ShowdownScreenProps {
  room: RoomState;
  myVote: string | null;
  onSimulate: (seriesLength?: SeriesLength) => void;
  onVote: (managerId: string) => void;
  onSwapSlots: (managerId: string, idxA: number, idxB: number) => void;
  onRematch: () => void;
}

export function ShowdownScreen({
  room,
  myVote,
  onSimulate,
  onVote,
  onSwapSlots,
  onRematch,
}: ShowdownScreenProps) {
  const sim = room.simulation;
  const drafters = room.managers.filter((m) => !m.isHostOnly);

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 pb-20">
      {/* Champion Banner */}
      {sim && (
        <div className="relative overflow-hidden rounded-3xl border border-amber-400/50 bg-gradient-to-br from-[#231B0B] via-[#121827] to-[#0A0D14] p-6 shadow-2xl shadow-amber-500/10">
          <div className="gold-shimmer pointer-events-none absolute inset-0 opacity-50" />
          <div className="relative flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
            <div>
              <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-1 text-[11px] font-extrabold uppercase tracking-[0.2em] text-amber-300">
                <Trophy className="h-3.5 w-3.5" />
                {sim.format === 'tournament'
                  ? `Tournament • ${sim.formatLabel} Finals`
                  : sim.seriesLength === 1
                  ? 'Single Game Showdown'
                  : `${sim.formatLabel} Series`}
              </div>
              <h1 className="font-display text-4xl font-bold uppercase text-white sm:text-6xl">
                {sim.championName} <span className="text-amber-400">Wins It All!</span>
              </h1>
              <p className="mt-1 text-sm font-medium text-slate-300">
                {sim.series.winnerName} beat {sim.series.loserName} ({sim.series.seriesScore}) in the simulated{' '}
                {sim.seriesLength === 1 ? 'game' : `${sim.formatLabel} Finals`}.
                Vote below if you think a different team is actually better!
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {sim.mvp && (
                <div className="flex items-center gap-3 rounded-2xl border border-amber-400/35 bg-slate-950/85 px-4 py-3">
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
                      title={`Simulate ${opt.val === 1 ? 'Single Game' : `Best of ${opt.val}`}`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => onSimulate(sim.seriesLength)}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-4 py-2 text-xs font-extrabold uppercase tracking-wider text-amber-300 transition hover:bg-amber-500/25"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Re-Sim {sim.seriesLength === 1 ? 'Game' : 'Series'}
                </button>
                {room.isHost && (
                  <button
                    onClick={onRematch}
                    className="flex items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold uppercase tracking-wider text-slate-950 transition hover:bg-amber-300"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> New Draft / Lobby
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Game-by-Game Box Scores */}
          <div
            className={`relative mt-5 grid gap-2 ${
              sim.series.games.length === 1
                ? 'mx-auto max-w-md grid-cols-1'
                : sim.series.games.length <= 3
                ? 'sm:grid-cols-3'
                : sim.series.games.length <= 5
                ? 'sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5'
                : 'sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7'
            }`}
          >
            {sim.series.games.map((g) => {
              const aWon = g.winnerId === sim.series.teamA.id;
              return (
                <div
                  key={g.game}
                  className={`rounded-xl border border-slate-800 bg-slate-950/80 text-center ${
                    sim.series.games.length === 1 ? 'p-4' : 'p-2.5'
                  }`}
                >
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {sim.seriesLength === 1 ? 'Final Score' : `Game ${g.game}`} {g.overtime ? '(OT)' : ''}
                  </div>
                  <div className={`mt-1 space-y-0.5 font-mono-num ${sim.series.games.length === 1 ? 'text-lg' : 'text-xs'}`}>
                    <div className={`flex justify-between ${aWon ? 'font-extrabold text-amber-300' : 'text-slate-400'}`}>
                      <span className="truncate pr-1">{sim.series.teamA.name}</span>
                      <span>{g.scoreA}</span>
                    </div>
                    <div className={`flex justify-between ${!aWon ? 'font-extrabold text-amber-300' : 'text-slate-400'}`}>
                      <span className="truncate pr-1">{sim.series.teamB.name}</span>
                      <span>{g.scoreB}</span>
                    </div>
                  </div>
                  {sim.series.games.length === 1 && (
                    <div className="mt-1.5 text-[11px] font-medium text-slate-400">{g.note}</div>
                  )}
                </div>
              );
            })}
          </div>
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
                  <Sparkles className="h-3.5 w-3.5" />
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
      <div className="rounded-3xl border border-slate-800 bg-[#111726]/92 p-5">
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
                      {sim?.championId === m.id && <Crown className="h-4 w-4 text-amber-400" />}
                      {m.name}
                    </div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Starters {met.starterOvr}
                      {met.hasBench ? ` • Bench ${met.benchOvr}` : ''}
                      {met.oopCount > 0 ? ` • ${met.oopCount} OOP (${met.totalPenalty})` : ''}
                    </div>
                  </div>
                  <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-1 text-center">
                    <div className="font-mono-num text-2xl font-extrabold leading-none text-amber-400">
                      {met.teamOvr}
                    </div>
                    <div className="text-[8px] font-bold uppercase text-amber-200/80">Team OVR</div>
                  </div>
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
              </div>
            );
          })}
        </div>
      </div>

      {/* Friend Voting */}
      <div className="rounded-3xl border border-slate-800 bg-[#111726]/92 p-5">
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

      {/* Final Rosters */}
      <div>
        <h2 className="mb-3 font-display text-2xl font-bold uppercase text-white">
          Final Squads (Click Two Slots To Rearrange Your Team)
        </h2>
        <RosterBoard room={room} onSwapSlots={onSwapSlots} />
      </div>
    </div>
  );
}
