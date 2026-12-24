import { useState, useEffect } from 'react';
import { ArrowLeftRight, Bot, Flame, HelpCircle, AlertTriangle, Snowflake, Wand2 } from 'lucide-react';
import { ManagerState, RoomState } from '../types';
import { PlayerAvatar } from './PlayerCard';

interface RosterBoardProps {
  room: RoomState;
  onSwapSlots: (managerId: string, idxA: number, idxB: number) => void;
  onAutoOptimize?: (managerId: string) => void;
  compact?: boolean;
}

export function RosterBoard({ room, onSwapSlots, onAutoOptimize, compact = false }: RosterBoardProps) {
  const [selected, setSelected] = useState<{ managerId: string; slotIndex: number } | null>(null);
  const showRatings = room.settings.showRatings !== false;

  useEffect(() => {
    setSelected(null);
  }, [room.phase, room.code]);

  const drafters = room.managers.filter((m) => !m.isHostOnly);
  const gridCols =
    drafters.length <= 2
      ? 'md:grid-cols-2'
      : drafters.length === 3
      ? 'md:grid-cols-3'
      : 'md:grid-cols-2 xl:grid-cols-3';

  const handleSlotClick = (m: ManagerState, slotIndex: number) => {
    const canSwap = room.playStyle === 'local' || m.isYou;
    if (!canSwap || m.isBot) return;

    if (!selected || selected.managerId !== m.id) {
      setSelected({ managerId: m.id, slotIndex });
      return;
    }
    if (selected.slotIndex === slotIndex) {
      setSelected(null);
      return;
    }
    onSwapSlots(m.id, selected.slotIndex, slotIndex);
    setSelected(null);
  };

  return (
    <div className={`grid gap-4 ${gridCols}`}>
      {drafters.map((m) => {
        const starterSlots = m.roster.filter((s) => !s.isBench);
        const benchSlots = m.roster.filter((s) => s.isBench);
        const canSwap = (room.playStyle === 'local' || m.isYou) && !m.isBot;
        const budgetClass =
          m.budget === 0
            ? 'bg-red-500/20 text-red-400 border-red-500/40'
            : m.budget <= 4
            ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
            : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';

        const renderSlot = (slot: ManagerState['roster'][number]) => {
          const isPicked = Boolean(slot.pick);
          const isSelected = selected?.managerId === m.id && selected.slotIndex === slot.slotIndex;
          const isHidden = slot.pick?.player.isHidden;
          const isForced = slot.pick?.source === 'forced';
          const fit = slot.fit;

          return (
            <button
              key={slot.slotIndex}
              type="button"
              onClick={() => handleSlotClick(m, slot.slotIndex)}
              disabled={!canSwap}
              className={`group flex w-full items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition ${
                isSelected
                  ? 'border-[#F97316] bg-orange-500/15 ring-1 ring-[#F97316]/60'
                  : selected?.managerId === m.id && canSwap
                  ? 'border-dashed border-[#F97316]/60 bg-orange-500/5 hover:border-[#F97316]'
                  : isForced
                  ? 'border-rose-500/45 bg-rose-950/25 hover:border-rose-400'
                  : isPicked
                  ? 'border-zinc-700/90 bg-zinc-900/90 hover:border-zinc-500'
                  : 'border-dashed border-zinc-800 bg-[#0D0F13]'
              } ${canSwap ? 'cursor-pointer' : 'cursor-default'}`}
            >
              {/* Position Label */}
              <div
                className={`flex h-8 w-10 shrink-0 items-center justify-center rounded-lg font-display text-xs font-bold uppercase ${
                  slot.isBench
                    ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
                    : 'bg-slate-800 text-slate-300'
                }`}
              >
                {slot.slotType}
              </div>

              {!isPicked ? (
                <div className="flex flex-1 items-center justify-between text-xs font-medium text-zinc-600">
                  <span>Open</span>
                  {selected?.managerId === m.id && canSwap && (
                    <span className="rounded bg-[#F97316]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#F97316]">
                      Move here
                    </span>
                  )}
                </div>
              ) : isHidden ? (
                <>
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-amber-500/40 bg-amber-500/15 text-amber-300">
                    <HelpCircle className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-bold text-amber-200">
                      Mystery Pick
                    </div>
                    <div className="truncate text-[10px] text-slate-400">
                      {slot.pick!.clueShown}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    {isForced ? (
                      <span className="inline-flex items-center gap-0.5 rounded bg-rose-500/25 px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-rose-300">
                        <Flame className="h-2.5 w-2.5" /> Forced
                      </span>
                    ) : (
                      <span className="font-mono-num text-xs font-bold text-emerald-400">
                        ${slot.pick!.pricePaid}
                      </span>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <PlayerAvatar player={slot.pick!.player} size="xs" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-bold text-white sm:text-sm">
                        {slot.pick!.player.name}
                      </span>
                      {fit && fit.penalty < 0 && (
                        <span
                          className="inline-flex shrink-0 items-center gap-0.5 rounded bg-amber-500/20 px-1 py-0.5 text-[9px] font-extrabold text-amber-300"
                          title={`Out of position (${fit.label})`}
                        >
                          <AlertTriangle className="h-2.5 w-2.5" /> {fit.penalty}
                        </span>
                      )}
                    </div>
                    <div className="truncate text-[10px] text-slate-400">
                      {slot.pick!.player.team} • {(slot.pick!.player.eligiblePos || [slot.pick!.player.primaryPos]).join('/')}
                      {slot.pick!.source === 'leftover' && (
                        <span className="font-semibold text-amber-300/90"> • Leftover</span>
                      )}
                    </div>
                    {isForced && slot.pick!.forcedByName && (
                      <div className="truncate text-[9px] font-bold text-rose-300">
                        Forced by {slot.pick!.forcedByName} (${slot.pick!.forcedCost})
                      </div>
                    )}
                  </div>
                  <div className="shrink-0 text-right">
                    {selected?.managerId === m.id && !isSelected && canSwap && (
                      <div className="mb-0.5 rounded bg-[#F97316]/20 px-1.5 py-0.5 text-[9px] font-semibold text-[#F97316]">
                        Swap
                      </div>
                    )}
                    {showRatings && slot.pick!.player.ovr !== undefined && (
                      <div className="font-mono-num text-xs font-extrabold text-amber-400">
                        {slot.pick!.player.ovr}
                      </div>
                    )}
                    <div className="font-mono-num text-[10px] font-semibold text-emerald-400">
                      {isForced ? 'FORCED' : room.settings.mode === 'random-team-snake' ? 'PICK' : `$${slot.pick!.pricePaid}`}
                    </div>
                  </div>
                </>
              )}
            </button>
          );
        };

        return (
          <div
            key={m.id}
            className={`flex flex-col overflow-hidden rounded-xl border bg-[#121419] transition ${
              room.auction?.highBidderId === m.id && room.auction.status === 'open'
                ? room.auction.bidIntent === 'force'
                  ? 'border-rose-500/60 ring-1 ring-rose-500/30'
                  : 'border-emerald-500/60 ring-1 ring-emerald-500/30'
                : m.passedCurrent && room.auction?.status === 'open'
                ? 'border-slate-800/70 opacity-75'
                : 'border-slate-800'
            }`}
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-2 border-b border-slate-800/90 bg-slate-950/60 px-4 py-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="truncate font-display text-xl font-bold uppercase text-white">
                    {m.name}
                  </span>
                  {m.isBot && <Bot className="h-4 w-4 shrink-0 text-sky-400" />}
                  {m.isYou && room.playStyle === 'online' && (
                    <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-amber-300">
                      You
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <span>{m.roster.length - m.openSlots}/{m.roster.length} Filled</span>
                  {showRatings && m.metrics && m.metrics.teamOvr > 0 && (
                    <span className="text-amber-300">• {m.metrics.teamOvr} Team OVR</span>
                  )}
                  {m.passedCurrent && room.auction?.status === 'open' && (
                    <span className="text-red-400">• Passed</span>
                  )}
                  {m.frozenUntil > Date.now() && (
                    <span className="inline-flex items-center gap-0.5 text-sky-300">
                      • <Snowflake className="h-3 w-3" /> Frozen
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                {onAutoOptimize &&
                  canSwap &&
                  m.roster.filter((s) => s.pick && !s.pick.player.isHidden).length >= 2 &&
                  !m.roster.some((s) => s.pick && s.pick.player.isHidden) && (
                    <button
                      type="button"
                      onClick={() => onAutoOptimize(m.id)}
                      className="flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider text-emerald-300 transition hover:bg-emerald-500/20"
                      title="Auto-arrange players into best natural positions"
                    >
                      <Wand2 className="h-3 w-3" /> Auto-Fix
                    </button>
                  )}

                {room.settings.mode !== 'random-team-snake' && (
                  <div className={`rounded-xl border px-3 py-1.5 text-center ${budgetClass}`}>
                    <div className="font-mono-num text-xl font-extrabold leading-none">
                      ${m.budget}
                    </div>
                    <div className="text-[8px] font-bold uppercase tracking-widest opacity-80">Cash</div>
                  </div>
                )}
              </div>
            </div>

            {/* Slots */}
            <div className={`space-y-1.5 p-3 ${compact ? '' : 'flex-1'}`}>
              {starterSlots.map(renderSlot)}

              {benchSlots.length > 0 && (
                <>
                  <div className="flex items-center gap-2 px-1 pt-2 text-[10px] font-extrabold uppercase tracking-[0.2em] text-indigo-300/90">
                    <span className="h-px flex-1 bg-indigo-500/25" />
                    Bench Unit
                    <span className="h-px flex-1 bg-indigo-500/25" />
                  </div>
                  {benchSlots.map(renderSlot)}
                </>
              )}

              {canSwap && m.roster.some((s) => s.pick) && (
                <div className="flex items-center justify-center gap-1 pt-1 text-[10px] font-medium text-zinc-500">
                  <ArrowLeftRight className="h-3 w-3" />
                  {selected?.managerId === m.id
                    ? 'Click any open or filled slot to move or swap'
                    : 'Click a slot to move or swap positions'}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
