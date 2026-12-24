import { useState, useEffect } from 'react';
import { ArrowLeftRight, Bot, Clock, Flame, HelpCircle, AlertTriangle, Snowflake, Wand2 } from 'lucide-react';
import { ManagerState, RoomState } from '../types';
import { PlayerAvatar } from './PlayerCard';

interface RosterBoardProps {
  room: RoomState;
  onSwapSlots: (managerId: string, idxA: number, idxB: number) => void;
  onAutoOptimize?: (managerId: string) => void;
  onSetMinutes?: (managerId: string, minutesBySlot: number[]) => void;
  compact?: boolean;
}

export function RosterBoard({ room, onSwapSlots, onAutoOptimize, onSetMinutes, compact = false }: RosterBoardProps) {
  const [selected, setSelected] = useState<{ managerId: string; slotIndex: number } | null>(null);
  const [minutesOpenFor, setMinutesOpenFor] = useState<string | null>(null);
  const [draftMinutes, setDraftMinutes] = useState<Record<string, number[]>>({});
  const showRatings = room.settings.showRatings !== false;

  useEffect(() => {
    setSelected(null);
    setMinutesOpenFor(null);
  }, [room.phase, room.code]);

  const defaultForRoster = (size: number) => {
    switch (size) {
      case 5: return [38, 38, 38, 38, 38];
      case 6: return [41, 41, 40, 40, 40, 38];
      case 7: return [38, 38, 36, 36, 36, 30, 26];
      case 8: return [36, 36, 36, 34, 34, 24, 22, 18];
      case 9: return [36, 35, 35, 34, 34, 22, 18, 14, 12];
      case 10: return [35, 34, 34, 33, 33, 20, 17, 14, 12, 8];
      default: return new Array(size).fill(Math.max(10, Math.round(240 / Math.max(1, size))));
    }
  };

  const minutesEnabled = room.settings.minutesAllocationEnabled !== false;

  const getActiveMinutes = (m: ManagerState) => {
    if (draftMinutes[m.id] && draftMinutes[m.id].length === m.roster.length) {
      return draftMinutes[m.id];
    }
    const defs = defaultForRoster(m.roster.length);
    return m.roster.map((s, idx) => s.minutes ?? defs[idx] ?? 30);
  };

  const updateLocalMinute = (m: ManagerState, idx: number, val: number) => {
    const hasBench = m.roster.length > 5;
    const minLo = hasBench ? 0 : 24;
    const clamped = Math.max(minLo, Math.min(48, Math.round(val)));
    const next = [...getActiveMinutes(m)];
    next[idx] = clamped;
    setDraftMinutes((prev) => ({ ...prev, [m.id]: next }));
  };

  const applyPresetMinutes = (m: ManagerState, preset: 'tight' | 'balanced' | 'star-heavy') => {
    const size = m.roster.length;
    const hasBench = size > 5;
    let next: number[];
    if (hasBench) {
      if (preset === 'balanced') {
        const base = Math.floor(240 / size);
        next = new Array(size).fill(base);
        for (let i = 0; i < 240 - base * size; i++) next[i] += 1;
      } else if (preset === 'tight') {
        const starters = [42, 42, 40, 40, 38];
        const rem = Math.max(0, 240 - starters.reduce((s, v) => s + v, 0));
        const benchCount = size - 5;
        const bEach = Math.floor(rem / benchCount);
        const bench = new Array(benchCount).fill(bEach);
        for (let i = 0; i < rem - bEach * benchCount; i++) bench[i] += 1;
        next = [...starters, ...bench];
      } else {
        const ranked = m.roster
          .map((s, idx) => ({ idx, ovr: s.pick?.player?.ovr ?? 80 }))
          .sort((a, b) => b.ovr - a.ovr);
        const raw = ranked.map((_, i) => (i === 0 ? 44 : i === 1 ? 42 : i < 5 ? 36 : Math.max(4, 24 - (i - 5) * 4)));
        let total = raw.reduce((s, v) => s + v, 0);
        let guard = 0;
        while (total !== 240 && guard < 400) {
          guard += 1;
          const step = total < 240 ? 1 : -1;
          for (let i = 0; i < raw.length && total !== 240; i++) {
            const nxt = raw[i] + step;
            if (nxt >= 0 && nxt <= 48) { raw[i] = nxt; total += step; }
          }
        }
        next = new Array(size).fill(24);
        ranked.forEach((r, i) => { next[r.idx] = raw[i]; });
      }
    } else {
      if (preset === 'balanced') next = [38, 38, 38, 38, 38];
      else if (preset === 'tight') next = [42, 42, 40, 38, 38];
      else {
        const ranked = m.roster
          .map((s, idx) => ({ idx, ovr: s.pick?.player?.ovr ?? 80 }))
          .sort((a, b) => b.ovr - a.ovr);
        const alloc = [46, 44, 40, 36, 34];
        next = new Array(5).fill(38);
        ranked.forEach((r, i) => { next[r.idx] = alloc[i] ?? 36; });
      }
    }
    setDraftMinutes((prev) => ({ ...prev, [m.id]: next }));
  };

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
              room.auction?.status === 'open' && room.auction.activeTurnManagerId === m.id
                ? 'border-[#F97316] ring-1 ring-[#F97316]/50'
                : room.auction?.highBidderId === m.id && room.auction.status === 'open'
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
                  {room.auction?.status === 'open' && room.auction.activeTurnManagerId === m.id && (
                    <span className="rounded bg-[#F97316]/20 px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-[#F97316]">
                      On Clock
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <span>{m.roster.length - m.openSlots}/{m.roster.length} Filled</span>
                  {showRatings && m.metrics && m.metrics.teamOvr > 0 && (
                    <span className="text-amber-300">• {m.metrics.teamOvr} Team OVR</span>
                  )}
                  {m.metrics?.synergy && m.metrics.synergy.label !== 'Incomplete' && (
                    <span
                      title={`${m.metrics.synergy.label}${
                        m.metrics.synergy.badges.length > 0
                          ? `: ${m.metrics.synergy.badges
                              .map((b) => `${b.label} (${b.delta > 0 ? `+${b.delta.toFixed(1)}` : b.delta.toFixed(1)})`)
                              .join(', ')}`
                          : ''
                      }`}
                      className={
                        m.metrics.synergy.bonus > 0
                          ? 'text-emerald-400'
                          : m.metrics.synergy.bonus < 0
                          ? 'text-rose-400'
                          : 'text-zinc-400'
                      }
                    >
                      • Syn {m.metrics.synergy.bonus > 0 ? `+${m.metrics.synergy.bonus.toFixed(1)}` : m.metrics.synergy.bonus.toFixed(1)}
                    </span>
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

              <div className="flex items-center gap-1.5">
                {minutesEnabled &&
                  onSetMinutes &&
                  canSwap &&
                  m.roster.some((s) => s.pick && !s.pick.player.isHidden) && (
                    <button
                      type="button"
                      onClick={() => {
                        const openNext = minutesOpenFor === m.id ? null : m.id;
                        setMinutesOpenFor(openNext);
                        if (openNext) {
                          const defs = defaultForRoster(m.roster.length);
                          setDraftMinutes((prev) => ({
                            ...prev,
                            [m.id]: m.roster.map((s, idx) => s.minutes ?? defs[idx] ?? 36),
                          }));
                        }
                      }}
                      className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold uppercase tracking-wider transition ${
                        minutesOpenFor === m.id
                          ? 'border-[#F97316] bg-[#F97316] text-zinc-950'
                          : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-zinc-500'
                      }`}
                      title="Allocate playoff & game minutes"
                    >
                      <Clock className="h-3 w-3" /> Min
                    </button>
                  )}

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

              {/* Playoff / Game Minutes Allocation Panel */}
              {minutesEnabled && minutesOpenFor === m.id && onSetMinutes && canSwap && (() => {
                const mins = getActiveMinutes(m);
                const total = mins.reduce((s, v) => s + v, 0);
                const hasBench = m.roster.length > 5;
                return (
                  <div className="mt-2 space-y-2 rounded-lg border border-zinc-700 bg-[#0D0F13] p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-300">
                        Rotation Minutes {hasBench ? `(${total}/240)` : `(${total} total)`}
                      </span>
                      <div className="flex gap-1">
                        {(['tight', 'balanced', 'star-heavy'] as const).map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => applyPresetMinutes(m, preset)}
                            className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-zinc-300 hover:border-[#F97316] hover:text-white"
                          >
                            {preset === 'star-heavy' ? 'Stars' : preset}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      {m.roster.map((slot, idx) => {
                        const val = mins[idx] ?? 30;
                        const mildFatigue = val > 38 && val <= 42;
                        const heavyFatigue = val > 42;
                        const label = slot.pick?.player?.isHidden
                          ? 'Mystery'
                          : slot.pick?.player?.name?.split(' ').slice(-1)[0] || slot.slotType;
                        return (
                          <div key={slot.slotIndex} className="flex items-center gap-2 text-[11px]">
                            <span className="w-8 shrink-0 font-display text-[10px] font-bold uppercase text-zinc-500">
                              {slot.slotType}
                            </span>
                            <span className="w-20 shrink-0 truncate font-medium text-zinc-200">
                              {label}
                            </span>
                            <input
                              type="range"
                              min={hasBench ? 0 : 24}
                              max={48}
                              value={val}
                              onChange={(e) => updateLocalMinute(m, idx, Number(e.target.value))}
                              className="min-w-0 flex-1 accent-[#F97316]"
                            />
                            <span
                              className={`w-12 shrink-0 text-right font-mono-num font-bold ${
                                heavyFatigue
                                  ? 'text-rose-400'
                                  : mildFatigue
                                  ? 'text-amber-400'
                                  : 'text-zinc-200'
                              }`}
                            >
                              {val}m{heavyFatigue ? '!!' : mildFatigue ? '!' : ''}
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-[10px] text-zinc-500">
                        {hasBench ? 'Auto-balances to 240m. ' : ''}&gt;38m adds fatigue (-1.4 at 42m, -8.0 at 48m).
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          onSetMinutes(m.id, mins);
                          setMinutesOpenFor(null);
                        }}
                        className="shrink-0 rounded-md bg-[#F97316] px-3 py-1 text-[10px] font-bold uppercase text-zinc-950 hover:bg-orange-400"
                      >
                        {room.phase === 'showdown' ? 'Apply & Re-Sim' : 'Save Minutes'}
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        );
      })}
    </div>
  );
}
