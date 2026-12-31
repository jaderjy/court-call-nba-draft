import { useState, useEffect } from 'react';
import { ArrowLeftRight, Bot, Clock, Flame, HelpCircle, AlertTriangle, Snowflake } from 'lucide-react';
import { AutoSetScope, ManagerState, RoomState } from '../types';
import { PlayerAvatar } from './PlayerCard';
import { AutoSetMenu } from './AutoSetMenu';

interface RosterBoardProps {
  room: RoomState;
  onSwapSlots?: (managerId: string, idxA: number, idxB: number) => void;
  onAutoOptimize?: (managerId: string, scope?: AutoSetScope) => void;
  onSetMinutes?: (managerId: string, minutesBySlot: number[]) => void;
  compact?: boolean;
}

export function RosterBoard({ room, onSwapSlots, onAutoOptimize, onSetMinutes, compact = false }: RosterBoardProps) {
  const [selected, setSelected] = useState<{ managerId: string; slotIndex: number } | null>(null);
  const [minutesOpenFor, setMinutesOpenFor] = useState<string | null>(null);
  const [draftMinutes, setDraftMinutes] = useState<Record<string, number[]>>({});
  const showRatings = room.phase === 'showdown' || room.settings.showRatings !== false;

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
  const gridCols = compact
    ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2'
    : drafters.length <= 2
    ? 'md:grid-cols-2'
    : 'md:grid-cols-2 lg:grid-cols-3';

  const handleSlotClick = (m: ManagerState, slotIndex: number) => {
    const canSwap = Boolean(onSwapSlots) && (room.playStyle === 'local' || m.isYou);
    if (!canSwap || m.isBot) return;

    if (!selected || selected.managerId !== m.id) {
      setSelected({ managerId: m.id, slotIndex });
      return;
    }
    if (selected.slotIndex === slotIndex) {
      setSelected(null);
      return;
    }
    onSwapSlots?.(m.id, selected.slotIndex, slotIndex);
    setSelected(null);
  };

  return (
    <div className={`grid min-w-0 ${compact ? 'gap-3' : 'gap-4'} ${gridCols}`}>
      {drafters.map((m) => {
        const starterSlots = m.roster.filter((s) => !s.isBench);
        const benchSlots = m.roster.filter((s) => s.isBench);
        const canSwap = Boolean(onSwapSlots) && (room.playStyle === 'local' || m.isYou) && !m.isBot;
        const budgetClass =
          m.budget === 0
            ? 'bg-[#FEE2E2] text-[#B91C1C] border-[#FCA5A5]'
            : m.budget <= 4
            ? 'bg-[#FEF3C7] text-[#92400E] border-[#FCD34D]'
            : 'bg-[#DCFCE7] text-[#15803D] border-[#86EFAC]';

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
              className={`group flex w-full items-center rounded-md border text-left transition ${
                compact ? 'gap-2 px-2 py-1.5' : 'gap-2.5 px-2.5 py-2'
              } ${
                isSelected
                  ? 'border-[#141413] bg-[#FFEDD5] ring-1 ring-[#D9480F]'
                  : selected?.managerId === m.id && canSwap
                  ? 'border-dashed border-[#C8C4BA] bg-[#FFEDD5] hover:border-[#F97316]'
                  : isForced
                  ? 'border-[#FCA5A5] bg-[#FEE2E2] hover:border-[#B91C1C]'
                  : isPicked
                  ? 'border-[#D6D3CB] bg-[#FFFFFF] hover:border-[#141413]'
                  : 'border-dashed border-[#D6D3CB] bg-[#F4F3EE]'
              } ${canSwap ? 'cursor-pointer' : 'cursor-default'}`}
            >
              {/* Position Label */}
              <div
                className={`flex shrink-0 items-center justify-center rounded-md font-display font-bold uppercase ${
                  compact ? 'h-7 w-8 text-[11px]' : 'h-8 w-10 text-xs'
                } ${
                  slot.isBench
                    ? 'bg-[#E8E6DF] text-[#141413] border border-[#D6D3CB]'
                    : 'bg-[#E8E6DF] text-[#27272A]'
                }`}
              >
                {slot.slotType}
              </div>

              {!isPicked ? (
                <div className="flex flex-1 items-center justify-between text-xs font-medium text-[#52525B]">
                  <span>Open</span>
                  {selected?.managerId === m.id && canSwap && (
                    <span className="rounded bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-semibold text-[#D9480F]">
                      Move here
                    </span>
                  )}
                </div>
              ) : isHidden ? (
                <>
                  <div
                    className={`flex shrink-0 items-center justify-center rounded-md border border-[#D97706]/50 bg-[#FEF3C7] text-[#141413] ${
                      compact ? 'h-7 w-7' : 'h-8 w-8'
                    }`}
                  >
                    <HelpCircle className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold leading-tight text-[#141413]">
                      Mystery Pick
                    </div>
                    <div
                      title={slot.pick!.clueShown}
                      className="line-clamp-2 text-[10px] leading-snug text-[#57534E]"
                    >
                      {slot.pick!.clueShown}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    {isForced ? (
                      <span className="inline-flex items-center gap-0.5 rounded bg-[#FEE2E2] px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-[#B91C1C]">
                        <Flame className="h-2.5 w-2.5" /> Forced
                      </span>
                    ) : (
                      <span className="font-mono-num text-xs font-bold text-[#15803D]">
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
                      <span
                        title={slot.pick!.player.name}
                        className={`truncate font-semibold text-[#141413] ${
                          compact ? 'text-xs' : 'text-xs sm:text-sm'
                        }`}
                      >
                        {slot.pick!.player.name}
                      </span>
                      {slot.pick!.player.seasonLabel && (
                        <span className="shrink-0 border border-[#141413] bg-[#FEF3C7] px-1 py-0 font-mono-num text-[8px] font-bold uppercase text-[#141413]">
                          {slot.pick!.player.seasonLabel}
                        </span>
                      )}
                      {fit && fit.penalty < 0 && (
                        <span
                          className="inline-flex shrink-0 items-center gap-0.5 rounded bg-[#FEF3C7] px-1 py-0.5 text-[9px] font-extrabold text-[#141413]"
                          title={`Out of position (${fit.label})`}
                        >
                          <AlertTriangle className="h-2.5 w-2.5" /> {fit.penalty}
                        </span>
                      )}
                    </div>
                    <div className="truncate text-[10px] text-[#52525B]">
                      {slot.pick!.player.team} • {(slot.pick!.player.eligiblePos || [slot.pick!.player.primaryPos]).join('/')}
                      {slot.pick!.player.archetype ? ` • ${slot.pick!.player.archetype}` : ''}
                      {slot.pick!.source === 'leftover' && (
                        <span className="font-semibold text-[#141413]"> • Leftover</span>
                      )}
                    </div>
                    {isForced && slot.pick!.forcedByName && (
                      <div className="truncate text-[9px] font-bold text-[#B91C1C]">
                        Forced by {slot.pick!.forcedByName} (${slot.pick!.forcedCost})
                      </div>
                    )}
                  </div>
                  <div className="shrink-0 text-right">
                    {selected?.managerId === m.id && !isSelected && canSwap && (
                      <div className="mb-0.5 rounded bg-[#FEF3C7] px-1.5 py-0.5 text-[9px] font-semibold text-[#D9480F]">
                        Swap
                      </div>
                    )}
                    {showRatings && slot.pick!.player.ovr !== undefined && (
                      <div className="font-mono-num text-xs font-semibold text-[#141413]">
                        {slot.pick!.player.ovr}
                      </div>
                    )}
                    <div className="font-mono-num text-[10px] font-semibold text-[#15803D]">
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
            className={`flex min-w-0 flex-col rounded-md border bg-[#FFFFFF] transition ${
              room.auction?.status === 'open' && room.auction.activeTurnManagerId === m.id
                ? 'border-[#141413] ring-1 ring-[#D9480F]/40'
                : room.auction?.highBidderId === m.id && room.auction.status === 'open'
                ? room.auction.bidIntent === 'force'
                  ? 'border-[#B91C1C] ring-1 ring-[#B91C1C]/20'
                  : 'border-[#15803D] ring-1 ring-[#15803D]/20'
                : m.passedCurrent && room.auction?.status === 'open'
                ? 'border-[#D6D3CB] opacity-75'
                : 'border-[#D6D3CB]'
            }`}
          >
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D6D3CB] bg-[#F4F3EE] px-3 py-2.5 sm:px-4 sm:py-3">
              <div className="min-w-0 flex-1">
                <div className="flex min-h-[28px] flex-wrap items-center gap-1.5">
                  <span className="truncate font-display text-xl font-bold uppercase text-[#141413]">
                    {m.name}
                  </span>
                  {m.isBot && <Bot className="h-4 w-4 shrink-0 text-[#141413]" />}
                  {m.isYou && room.playStyle === 'online' && (
                    <span className="shrink-0 whitespace-nowrap rounded bg-[#FEF3C7] px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-[#141413]">
                      You
                    </span>
                  )}
                  {room.auction?.status === 'open' && room.auction.activeTurnManagerId === m.id && (
                    <span className="shrink-0 whitespace-nowrap rounded bg-[#FEF3C7] px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-[#D9480F]">
                      On Clock
                    </span>
                  )}
                </div>
                <div className="flex min-h-[16px] flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] font-bold uppercase tracking-wider text-[#52525B]">
                  <span>{m.roster.length - m.openSlots}/{m.roster.length} Filled</span>
                  {showRatings && m.metrics && m.metrics.teamOvr > 0 && (
                    <span className="text-[#141413]">• {m.metrics.teamOvr} Team OVR</span>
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
                          ? 'text-[#15803D]'
                          : m.metrics.synergy.bonus < 0
                          ? 'text-[#B91C1C]'
                          : 'text-[#52525B]'
                      }
                    >
                      • Syn {m.metrics.synergy.bonus > 0 ? `+${m.metrics.synergy.bonus.toFixed(1)}` : m.metrics.synergy.bonus.toFixed(1)}
                    </span>
                  )}
                  {m.metrics?.benchSynergy && m.metrics.benchSynergy.label !== 'No Bench' && m.metrics.benchSynergy.label !== 'Incomplete' && (
                    <span
                      title={`Bench: ${m.metrics.benchSynergy.label}${
                        m.metrics.benchSynergy.badges.length > 0
                          ? ` (${m.metrics.benchSynergy.badges.map((b) => `${b.label} ${b.delta > 0 ? `+${b.delta.toFixed(1)}` : b.delta.toFixed(1)}`).join(', ')})`
                          : ''
                      }`}
                      className={
                        m.metrics.benchSynergy.bonus > 0
                          ? 'text-[#15803D]'
                          : m.metrics.benchSynergy.bonus < 0
                          ? 'text-[#B91C1C]'
                          : 'text-[#52525B]'
                      }
                    >
                      • Bench {m.metrics.benchSynergy.bonus > 0 ? `+${m.metrics.benchSynergy.bonus.toFixed(1)}` : m.metrics.benchSynergy.bonus.toFixed(1)}
                    </span>
                  )}
                  {m.passedCurrent && room.auction?.status === 'open' && (
                    <span className="whitespace-nowrap text-[#B91C1C]">• Passed</span>
                  )}
                  {m.frozenUntil > Date.now() && (
                    <span className="inline-flex items-center gap-0.5 whitespace-nowrap text-[#141413]">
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
                      className={`flex min-h-[34px] items-center gap-1 rounded-md border px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider transition ${
                        minutesOpenFor === m.id
                          ? 'border-[#141413] bg-[#D9480F] text-white'
                          : 'border-[#D6D3CB] bg-[#FFFFFF] text-[#27272A] hover:border-[#141413]'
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
                    <AutoSetMenu
                      size="sm"
                      canSetMinutes={minutesEnabled}
                      onSelect={(scope) => {
                        if (scope === 'minutes' || scope === 'both') {
                          setDraftMinutes((prev) => {
                            const next = { ...prev };
                            delete next[m.id];
                            return next;
                          });
                        }
                        onAutoOptimize(m.id, scope);
                      }}
                    />
                  )}

                {room.settings.mode !== 'random-team-snake' && (
                  <div className={`rounded-md border px-3 py-1.5 text-center ${budgetClass}`}>
                    <div className="font-mono-num text-xl font-semibold leading-none">
                      ${m.budget}
                    </div>
                    <div className="text-[8px] font-bold uppercase tracking-widest opacity-80">Cash</div>
                  </div>
                )}
              </div>
            </div>

            {/* Slots */}
            <div className={`space-y-1.5 ${compact ? 'p-2.5' : 'flex-1 p-3'}`}>
              {starterSlots.map(renderSlot)}

              {benchSlots.length > 0 && (
                <>
                  <div className="flex items-center gap-2 px-1 pt-2 text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#141413]">
                    <span className="h-px flex-1 bg-[#E8E6DF]" />
                    Bench Unit
                    <span className="h-px flex-1 bg-[#E8E6DF]" />
                  </div>
                  {benchSlots.map(renderSlot)}
                </>
              )}

              {canSwap && m.roster.some((s) => s.pick) && (
                <div className="flex items-center justify-center gap-1 pt-1 text-[10px] font-medium text-[#52525B]">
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
                  <div className="mt-2 space-y-2 rounded-md border border-[#D6D3CB] bg-[#F4F3EE] p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[#27272A]">
                        Rotation Minutes {hasBench ? `(${total}/240)` : `(${total} total)`}
                      </span>
                      <div className="flex gap-1">
                        {(['tight', 'balanced', 'star-heavy'] as const).map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => applyPresetMinutes(m, preset)}
                            className="rounded border border-[#D6D3CB] bg-[#FFFFFF] px-1.5 py-0.5 text-[9px] font-semibold uppercase text-[#27272A] hover:border-[#F97316] hover:text-[#141413]"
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
                            <span className="w-8 shrink-0 font-display text-[10px] font-bold uppercase text-[#52525B]">
                              {slot.slotType}
                            </span>
                            <span className="w-20 shrink-0 truncate font-medium text-[#141413]">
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
                                  ? 'text-[#B91C1C]'
                                  : mildFatigue
                                  ? 'text-[#141413]'
                                  : 'text-[#141413]'
                              }`}
                            >
                              {val}m{heavyFatigue ? '!!' : mildFatigue ? '!' : ''}
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-[10px] text-[#52525B]">
                        {hasBench ? 'Auto-balances to 240 minutes. ' : ''}38+ min adds fatigue (-1.4 at 42 min, -8.0 at 48 min).
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          onSetMinutes(m.id, mins);
                          setMinutesOpenFor(null);
                        }}
                        className="shrink-0 rounded-md bg-[#D9480F] px-3 py-1 text-[10px] font-bold uppercase text-white hover:bg-[#B83B0B]"
                      >
                        {room.phase === 'showdown' ? 'Apply & Re-run' : 'Save Minutes'}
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
