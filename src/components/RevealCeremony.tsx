import { useState, useEffect } from 'react';
import { Eye, FastForward, Flame, Play, Shuffle, Trophy } from 'lucide-react';
import { AutoSetScope, RoomState } from '../types';
import { PlayerCard } from './PlayerCard';
import { RosterBoard } from './RosterBoard';

interface RevealCeremonyProps {
  room: RoomState;
  onRevealNext: () => void;
  onRevealAll: () => void;
  onSwapSlots: (managerId: string, idxA: number, idxB: number) => void;
  onAutoOptimize: (managerId: string, scope?: AutoSetScope) => void;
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
  const showStats = room.settings.showStats !== false;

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
      <div className="mb-6 rounded-md border border-[#D6D3CB] bg-[#FFFFFF] p-6 text-center shadow-xs">
        <div className="mb-2 inline-flex items-center gap-2 rounded-md border border-[#D6D3CB] bg-[#F4F3EE] px-3 py-1 text-xs font-semibold uppercase tracking-wider text-[#27272A]">
          <Eye className="h-3.5 w-3.5 text-[#D9480F]" />
          Grand Reveal • {room.revealRemaining} left
        </div>

        <h1 className="font-display text-4xl font-bold uppercase text-[#141413] sm:text-5xl">
          Who Did Everyone Actually Draft?
        </h1>

        <div className="mx-auto mt-6 max-w-2xl">
          {current ? (
            <div key={current.id} className="animate-slide-up space-y-3 text-left">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#D6D3CB] bg-[#F4F3EE] px-4 py-2.5">
                <div className="text-sm font-bold text-[#141413]">
                  <span className="text-[#141413]">{current.managerName}</span>’s {current.slotType} Pick
                  {current.forcedByName ? (
                    <span className="ml-2 inline-flex items-center gap-1 rounded bg-[#FEE2E2] px-2 py-0.5 text-[11px] font-extrabold uppercase text-[#B91C1C]">
                      <Flame className="h-3 w-3" /> Forced by {current.forcedByName} (${current.forcedCost})
                    </span>
                  ) : (
                    <span className="ml-2 font-mono-num text-[#15803D]">Paid ${current.pricePaid}</span>
                  )}
                </div>
                <span className="text-xs italic text-[#52525B]">Clue: “{current.clueShown}”</span>
              </div>

              <PlayerCard
                player={current.player}
                variant="reveal"
                pricePaid={current.pricePaid}
                gradeTag={current.grade.tag}
                gradeTone={current.grade.tone}
                hideRatings={!showRatings}
                hideStats={!showStats}
              />
            </div>
          ) : (
            <div className="rounded-md border border-dashed border-[#141413] bg-[#F4F3EE] p-10 text-center">
              <div className="font-display text-2xl font-bold uppercase text-[#141413]">
                Ready to Flip the Cards!
              </div>
              <p className="mt-1 text-sm text-[#52525B]">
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
                className="flex items-center gap-2 rounded-md bg-[#D9480F] px-6 py-3 font-display text-lg font-bold uppercase tracking-wide text-white transition hover:bg-[#B83B0B]"
              >
                <Eye className="h-4 w-4" />
                Reveal Next ({room.revealRemaining})
              </button>

              <button
                onClick={() => setAutoPlaying((a) => !a)}
                className={`flex items-center gap-2 rounded-md border px-5 py-3 text-xs font-extrabold uppercase tracking-wider transition ${
                  autoPlaying
                    ? 'border-[#141413] bg-[#DCFCE7] text-[#15803D]'
                    : 'border-[#141413] bg-[#FFFFFF] text-[#141413] hover:border-[#141413]'
                }`}
              >
                <Play className="h-4 w-4" />
                {autoPlaying ? 'Pause Auto-Reveal' : 'Auto-Play'}
              </button>

              <button
                onClick={onRevealAll}
                className="flex items-center gap-2 rounded-md border border-[#D6D3CB] bg-[#FFFFFF] px-5 py-3 text-xs font-extrabold uppercase tracking-wider text-[#27272A] transition hover:border-white hover:text-[#141413]"
              >
                <FastForward className="h-4 w-4" /> Reveal All
              </button>
            </>
          ) : (
            <button
              onClick={onRevealNext}
              className="flex items-center gap-2 rounded-md bg-[#16A34A] px-7 py-3 font-display text-xl font-bold uppercase tracking-wide text-white transition hover:bg-[#15803D]"
            >
              <Trophy className="h-6 w-6" /> Go To Finals Showdown
            </button>
          )}
        </div>

        {/* Blind Swap Power-Up */}
        {canBlindSwap && myManager && chosenSwapTarget && (
          <div className="mx-auto mt-4 flex max-w-xl flex-wrap items-center justify-center gap-2 rounded-md border border-[#D6D3CB] bg-violet-950/35 px-4 py-2.5">
            <span className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#141413]">
              <Shuffle className="h-4 w-4 text-[#141413]" />
              {myManager.name}’s 1x Blind Swap
            </span>
            {room.playStyle === 'local' && eligibleLocalActors.length > 1 && (
              <select
                value={myManager.id}
                onChange={(e) => setSwapActorId(e.target.value)}
                className="rounded-md border border-[#D6D3CB] bg-[#F4F3EE] px-2.5 py-1 text-xs font-bold text-[#141413]"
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
                className="rounded-md border border-[#D6D3CB] bg-[#F4F3EE] px-2.5 py-1 text-xs font-bold text-[#141413]"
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
              className="rounded-md bg-[#FEF3C7] px-3.5 py-1.5 text-xs font-extrabold uppercase text-[#141413] hover:bg-violet-400"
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
