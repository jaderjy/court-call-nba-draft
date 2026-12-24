import { useState, useEffect } from 'react';
import { FastForward, Flame, Play, Shuffle, Sparkles, Trophy } from 'lucide-react';
import { RoomState } from '../types';
import { PlayerCard } from './PlayerCard';
import { RosterBoard } from './RosterBoard';

interface RevealCeremonyProps {
  room: RoomState;
  onRevealNext: () => void;
  onRevealAll: () => void;
  onSwapSlots: (managerId: string, idxA: number, idxB: number) => void;
  onAutoOptimize: (managerId: string) => void;
  onUsePowerUp: (payload: { managerId: string; type: 'blind-swap'; targetManagerId: string }) => void;
}

export function RevealCeremony({
  room,
  onRevealNext,
  onRevealAll,
  onSwapSlots,
  onAutoOptimize,
  onUsePowerUp,
}: RevealCeremonyProps) {
  const [autoPlaying, setAutoPlaying] = useState(false);
  const [swapActorId, setSwapActorId] = useState('');
  const [swapTargetId, setSwapTargetId] = useState('');
  const showRatings = room.settings.showRatings !== false;

  const eligibleLocalActors =
    room.playStyle === 'local'
      ? room.managers.filter(
          (m) =>
            !m.isBot &&
            !m.isHostOnly &&
            !m.powerUpUsed &&
            m.roster.some((s) => s.pick && !s.pick.revealed)
        )
      : [];

  const myManager =
    room.playStyle === 'online'
      ? room.managers.find((m) => m.isYou && !m.isBot && !m.isHostOnly)
      : eligibleLocalActors.find((m) => m.id === swapActorId) || eligibleLocalActors[0];

  const swapOpps = myManager
    ? room.managers.filter(
        (m) =>
          m.id !== myManager.id &&
          !m.isHostOnly &&
          m.roster.some((s) => s.pick && !s.pick.revealed)
      )
    : [];
  const myHasUnrevealed = Boolean(myManager?.roster.some((s) => s.pick && !s.pick.revealed));
  const canBlindSwap =
    room.settings.powerUpsEnabled &&
    Boolean(myManager && !myManager.powerUpUsed && myHasUnrevealed && swapOpps.length > 0);
  const chosenSwapTarget = swapOpps.find((o) => o.id === swapTargetId) || swapOpps[0];

  useEffect(() => {
    if (!autoPlaying) return;
    if (room.revealRemaining === 0 && room.currentReveal) {
      const doneTimer = setTimeout(() => {
        setAutoPlaying(false);
        onRevealNext();
      }, 2200);
      return () => clearTimeout(doneTimer);
    }
    const id = setTimeout(() => {
      onRevealNext();
    }, 2400);
    return () => clearTimeout(id);
  }, [autoPlaying, room.revealRemaining, room.currentReveal?.id]);

  const current = room.currentReveal;

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 pb-20">
      <div className="mb-6 rounded-3xl border border-amber-500/45 bg-gradient-to-br from-[#1C1628] via-[#111726] to-[#0E1320] p-6 text-center shadow-2xl">
        <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-amber-400/40 bg-amber-500/15 px-3.5 py-1 text-xs font-extrabold uppercase tracking-[0.2em] text-amber-300">
          <Sparkles className="h-3.5 w-3.5" />
          The Grand Reveal • {room.revealRemaining} Mystery Pick{room.revealRemaining === 1 ? '' : 's'} Left
        </div>

        <h1 className="font-display text-4xl font-bold uppercase text-white sm:text-5xl">
          Who Did Everyone Actually Draft?
        </h1>

        <div className="mx-auto mt-6 max-w-2xl">
          {current ? (
            <div key={current.id} className="animate-slide-up space-y-3 text-left">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-700 bg-slate-950/80 px-4 py-2.5">
                <div className="text-sm font-bold text-white">
                  <span className="text-amber-400">{current.managerName}</span>’s {current.slotType} Pick
                  {current.forcedByName ? (
                    <span className="ml-2 inline-flex items-center gap-1 rounded bg-rose-500/20 px-2 py-0.5 text-[11px] font-extrabold uppercase text-rose-300">
                      <Flame className="h-3 w-3" /> Forced by {current.forcedByName} (${current.forcedCost})
                    </span>
                  ) : (
                    <span className="ml-2 font-mono-num text-emerald-400">Paid ${current.pricePaid}</span>
                  )}
                </div>
                <span className="text-xs italic text-slate-400">Clue: “{current.clueShown}”</span>
              </div>

              <PlayerCard
                player={current.player}
                variant="reveal"
                pricePaid={current.pricePaid}
                gradeTag={current.grade.tag}
                gradeTone={current.grade.tone}
                hideRatings={!showRatings}
              />
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-amber-500/40 bg-slate-950/60 p-10 text-center">
              <div className="font-display text-2xl font-bold uppercase text-amber-300">
                Ready to Flip the Cards!
              </div>
              <p className="mt-1 text-sm text-slate-400">
                Reveal picks one by one for maximum drama, or skip straight to the Finals Showdown.
              </p>
            </div>
          )}
        </div>

        {/* Reveal Controls */}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          {room.revealRemaining > 0 ? (
            <>
              <button
                onClick={onRevealNext}
                className="flex items-center gap-2 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 px-6 py-3 font-display text-xl font-bold uppercase tracking-wider text-slate-950 shadow-lg transition hover:scale-105"
              >
                <Sparkles className="h-5 w-5" />
                Reveal Next Pick ({room.revealRemaining})
              </button>

              <button
                onClick={() => setAutoPlaying((a) => !a)}
                className={`flex items-center gap-2 rounded-2xl border px-5 py-3 text-xs font-extrabold uppercase tracking-wider transition ${
                  autoPlaying
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                    : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-amber-400/50'
                }`}
              >
                <Play className="h-4 w-4" />
                {autoPlaying ? 'Pause Auto-Reveal' : 'Auto-Play'}
              </button>

              <button
                onClick={onRevealAll}
                className="flex items-center gap-2 rounded-2xl border border-slate-700 bg-slate-900 px-5 py-3 text-xs font-extrabold uppercase tracking-wider text-slate-300 transition hover:border-white hover:text-white"
              >
                <FastForward className="h-4 w-4" /> Reveal All
              </button>
            </>
          ) : (
            <button
              onClick={onRevealNext}
              className="flex items-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-400 to-teal-500 px-8 py-3.5 font-display text-2xl font-bold uppercase tracking-wider text-slate-950 shadow-lg transition hover:scale-105"
            >
              <Trophy className="h-6 w-6" /> Go To Finals Showdown
            </button>
          )}
        </div>

        {/* Blind Swap Power-Up */}
        {canBlindSwap && myManager && chosenSwapTarget && (
          <div className="mx-auto mt-4 flex max-w-xl flex-wrap items-center justify-center gap-2 rounded-2xl border border-violet-500/45 bg-violet-950/35 px-4 py-2.5">
            <span className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-violet-200">
              <Shuffle className="h-4 w-4 text-violet-400" />
              {myManager.name}’s 1x Blind Swap
            </span>
            {room.playStyle === 'local' && eligibleLocalActors.length > 1 && (
              <select
                value={myManager.id}
                onChange={(e) => setSwapActorId(e.target.value)}
                className="rounded-lg border border-violet-400/40 bg-slate-950 px-2.5 py-1 text-xs font-bold text-white"
              >
                {eligibleLocalActors.map((a) => (
                  <option key={a.id} value={a.id}>From: {a.name}</option>
                ))}
              </select>
            )}
            {swapOpps.length > 1 && (
              <select
                value={chosenSwapTarget.id}
                onChange={(e) => setSwapTargetId(e.target.value)}
                className="rounded-lg border border-violet-400/40 bg-slate-950 px-2.5 py-1 text-xs font-bold text-white"
              >
                {swapOpps.map((o) => (
                  <option key={o.id} value={o.id}>{o.name}</option>
                ))}
              </select>
            )}
            <button
              onClick={() =>
                onUsePowerUp({
                  managerId: myManager.id,
                  type: 'blind-swap',
                  targetManagerId: chosenSwapTarget.id,
                })
              }
              className="rounded-xl bg-violet-500 px-3.5 py-1.5 text-xs font-extrabold uppercase text-white hover:bg-violet-400"
            >
              Swap Mystery Pick w/ {chosenSwapTarget.name}
            </button>
          </div>
        )}
      </div>

      {/* Live Updating Rosters */}
      <RosterBoard room={room} onSwapSlots={onSwapSlots} onAutoOptimize={onAutoOptimize} />
    </div>
  );
}
