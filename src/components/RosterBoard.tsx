import { useState, useEffect } from 'react';
import { ArrowLeftRight, Bot, Clock, Flame, HelpCircle, AlertTriangle, Snowflake } from 'lucide-react';
import { AutoSetScope, ManagerState, RoomState } from '../types';
import { PlayerAvatar } from './PlayerCard';
import { AutoSetMenu } from './AutoSetMenu';
import { formatPositions } from '../utils/positions';
import { getAuctionTurn, isWaitingOpponent } from '../utils/draftTurn';
import { formatTeamOvr } from '../utils/formatOvr';
import { lastNameOf } from '../utils/playerName';

interface RosterBoardProps {
  room: RoomState;
  onSwapSlots?: (managerId: string, idxA: number, idxB: number) => void;
  onAutoOptimize?: (managerId: string, scope?: AutoSetScope) => void;
  onSetMinutes?: (managerId: string, minutesBySlot: number[]) => void;
  compact?: boolean;
  /** Five spots across instead of a list, for phones that show every team under the draft. */
  tiles?: boolean;
}

export function RosterBoard({ room, onSwapSlots, onAutoOptimize, onSetMinutes, compact = false, tiles = false }: RosterBoardProps) {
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

  const turn = getAuctionTurn(room);
  const isMine = (m: ManagerState) => room.playStyle === 'online' && Boolean(m.isYou);
  const drafters = room.managers.filter((m) => !m.isHostOnly);
  // During the live draft your own roster leads, however many managers there are.
  if (compact) drafters.sort((a, b) => Number(isMine(b)) - Number(isMine(a)));
  const leadCardSpans = compact && drafters.length % 2 === 1 && drafters.length > 1;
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
      {drafters.map((m, cardIdx) => {
        const starterSlots = m.roster.filter((s) => !s.isBench);
        const benchSlots = m.roster.filter((s) => s.isBench);
        const canSwap = Boolean(onSwapSlots) && (room.playStyle === 'local' || m.isYou) && !m.isBot;
        const budgetClass =
          m.budget === 0
            ? 'border-[var(--accent-crimson)]/45 bg-[var(--accent-crimson)]/10 text-[var(--accent-crimson)]'
            : m.budget <= 4
            ? 'border-[var(--accent-gold)]/55 bg-[var(--accent-gold)]/12 text-[var(--accent-gold-deep)]'
            : 'border-[var(--accent-success)]/45 bg-[var(--accent-success)]/12 text-[var(--accent-success)]';

        const renderSlot = (slot: ManagerState['roster'][number]) => {
          const isPicked = Boolean(slot.pick);
          const isSelected = selected?.managerId === m.id && selected.slotIndex === slot.slotIndex;
          const isHidden = slot.pick?.player.isHidden;
          const isForced = slot.pick?.source === 'forced';
          const fit = slot.fit;

          if (tiles) {
            const p = slot.pick?.player;
            const name = !p ? 'Open' : isHidden || !p.name ? 'Mystery' : lastNameOf(p.name);
            return (
              <button
                key={slot.slotIndex}
                type="button"
                onClick={() => handleSlotClick(m, slot.slotIndex)}
                disabled={!canSwap}
                aria-label={`${slot.slotType}: ${p && !isHidden ? p.name : name}${fit && fit.penalty < 0 ? `, out of position ${fit.penalty}` : ''}`}
                className={`hd-slot-tile ${p ? 'is-filled' : ''} ${isForced ? 'is-forced' : ''} ${isSelected ? 'is-selected' : ''}`}
              >
                <span className="hd-slot-tile-pos font-display">{slot.slotType}</span>
                {p && !isHidden && <PlayerAvatar player={p} size="xs" />}
                {p && isHidden && <HelpCircle className="h-7 w-7 p-1 text-[var(--accent-gold)]" aria-hidden="true" />}
                <span className="hd-slot-tile-name">{name}</span>
                {p && !isHidden && (showRatings && p.ovr !== undefined || (fit && fit.penalty < 0)) && (
                  <span className="hd-slot-tile-num font-mono-num">
                    {showRatings && p.ovr !== undefined ? p.ovr : ''}
                    {fit && fit.penalty < 0 ? <em> {fit.penalty}</em> : null}
                  </span>
                )}
              </button>
            );
          }

          return (
            <button
              key={slot.slotIndex}
              type="button"
              onClick={() => handleSlotClick(m, slot.slotIndex)}
              disabled={!canSwap}
              className={`group flex w-full items-center rounded-lg border text-left transition ${
                compact ? 'gap-2 px-2 py-1.5' : 'gap-2.5 px-2.5 py-2'
              } ${
                isSelected
                  ? 'border-[var(--accent-court)] bg-[var(--accent-court)]/12 ring-1 ring-[var(--accent-court)]'
                  : selected?.managerId === m.id && canSwap
                  ? 'border-dashed border-[var(--accent-gold)]/60 bg-[var(--surface-hover)] hover:border-[var(--accent-court)]'
                  : isForced
                  ? 'border-[var(--accent-crimson)]/45 bg-[var(--accent-crimson)]/10 hover:border-[var(--accent-crimson)]'
                  : isPicked
                  ? 'border-[var(--border-subtle)] bg-[var(--surface-pill)] hover:border-[var(--border-strong)]'
                  : 'border-dashed border-[var(--border-strong)] bg-[var(--surface-input)]'
              } ${canSwap ? 'cursor-pointer' : 'cursor-default'}`}
            >
              {/* Position Label */}
              <div
                className={`flex shrink-0 items-center justify-center rounded-md font-display font-bold uppercase ${
                  compact ? 'h-7 w-8 text-[11px]' : 'h-8 w-10 text-xs'
                } ${
                  slot.isBench
                    ? 'border border-[var(--border-subtle)] bg-[var(--surface-hover)] text-[var(--text-primary)]'
                    : 'bg-[var(--surface-hover)] text-[var(--text-secondary)]'
                }`}
              >
                {slot.slotType}
              </div>

              {!isPicked ? (
                <div className="flex flex-1 items-center justify-between text-xs font-medium text-[var(--text-tertiary)]">
                  <span>Open</span>
                  {selected?.managerId === m.id && canSwap && (
                    <span className="rounded bg-[var(--accent-court)]/15 px-1.5 py-0.5 text-[11px] font-semibold text-[var(--accent-court)]">
                      Move here
                    </span>
                  )}
                </div>
              ) : isHidden ? (
                <>
                  <div
                    className={`flex shrink-0 items-center justify-center rounded-md border border-[var(--accent-gold)]/50 bg-[var(--accent-gold)]/12 text-[var(--accent-gold)] ${
                      compact ? 'h-7 w-7' : 'h-8 w-8'
                    }`}
                  >
                    <HelpCircle className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold leading-tight text-[var(--text-primary)]">
                      Mystery Pick
                    </div>
                    <div
                      title={slot.pick!.clueShown}
                      className="line-clamp-2 text-[11px] leading-snug text-[var(--text-secondary)]"
                    >
                      {slot.pick!.clueShown}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    {isForced ? (
                      <span className="inline-flex items-center gap-0.5 rounded bg-[var(--accent-crimson)]/15 px-1.5 py-0.5 text-[11px] font-extrabold uppercase text-[var(--accent-crimson)]">
                        <Flame className="h-2.5 w-2.5" /> Forced
                      </span>
                    ) : (
                      <span className="font-mono-num text-xs font-bold text-[var(--accent-success)]">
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
                        className={`truncate font-semibold text-[var(--text-primary)] ${
                          compact ? 'text-xs' : 'text-xs sm:text-sm'
                        }`}
                      >
                        {slot.pick!.player.name}
                      </span>
                      {slot.pick!.player.seasonLabel && (
                        <span className="shrink-0 rounded border border-[var(--accent-gold)]/40 bg-[var(--accent-gold)]/12 px-1 py-0 font-mono-num text-[11px] font-bold uppercase text-[var(--accent-gold-deep)]">
                          {slot.pick!.player.seasonLabel}
                        </span>
                      )}
                      {fit && fit.penalty < 0 && (
                        <span
                          className="inline-flex shrink-0 items-center gap-0.5 rounded border border-[var(--border-subtle)] bg-[var(--surface-hover)] px-1 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)]"
                          title={`Out of position (${fit.label})`}
                        >
                          <AlertTriangle className="h-2.5 w-2.5" /> {fit.penalty}
                        </span>
                      )}
                    </div>
                    <div className="truncate text-[11px] text-[var(--text-secondary)]">
                      {slot.pick!.player.team} • {formatPositions(slot.pick!.player)}
                      {slot.pick!.player.archetype ? ` • ${slot.pick!.player.archetype}` : ''}
                      {slot.pick!.source === 'leftover' && (
                        <span className="font-semibold text-[var(--text-primary)]"> • Leftover</span>
                      )}
                    </div>
                    {isForced && slot.pick!.forcedByName && (
                      <div className="truncate text-[11px] font-bold text-[var(--accent-crimson)]">
                        Forced by {slot.pick!.forcedByName} (${slot.pick!.forcedCost})
                      </div>
                    )}
                  </div>
                  <div className="shrink-0 text-right">
                    {selected?.managerId === m.id && !isSelected && canSwap && (
                      <div className="mb-0.5 rounded bg-[var(--accent-court)]/15 px-1.5 py-0.5 text-[11px] font-semibold text-[var(--accent-court)]">
                        Swap
                      </div>
                    )}
                    {showRatings && slot.pick!.player.ovr !== undefined && (
                      <div className="font-mono-num text-xs font-semibold text-[var(--text-primary)]">
                        {slot.pick!.player.ovr}
                      </div>
                    )}
                    <div className="font-mono-num text-[11px] font-semibold text-[var(--accent-success)]">
                      {isForced ? 'FORCED' : room.settings.mode === 'random-team-snake' ? 'PICK' : `$${slot.pick!.pricePaid}`}
                    </div>
                  </div>
                </>
              )}
            </button>
          );
        };

        const isOnClock = room.auction?.status === 'open' && room.auction.activeTurnManagerId === m.id;
        const isLeading = room.auction?.highBidderId === m.id && room.auction.status === 'open';
        const isForcing = isLeading && room.auction?.bidIntent === 'force';
        const isWaitingOpp = isWaitingOpponent(room, m);

        return (
          <div
            key={m.id}
            className={`hd-mgr-panel flex min-w-0 flex-col transition ${
              leadCardSpans && cardIdx === 0 ? 'sm:col-span-2 lg:col-span-1 xl:col-span-2' : ''
            } ${
              isOnClock
                ? 'hd-mgr-panel--active'
                : isForcing
                ? 'hd-mgr-panel--forcing'
                : isWaitingOpp
                ? `hd-mgr-panel--waiting ${isLeading ? 'hd-mgr-panel--leading' : ''}`
                : isLeading
                ? 'hd-mgr-panel--leading'
                : (m.passedCurrent || m.autoPassStatus) && room.auction?.status === 'open'
                ? 'opacity-75'
                : ''
            }`}
          >
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--surface-hover)] px-3 py-2.5 sm:px-4 sm:py-3">
              <div className="min-w-0 flex-1">
                <div className="flex min-h-[28px] flex-wrap items-center gap-1.5">
                  <span className="truncate font-display text-xl font-bold uppercase text-[var(--text-primary)]">
                    {m.name}
                  </span>
                  {m.isBot && <Bot className="h-4 w-4 shrink-0 text-[var(--text-tertiary)]" />}
                  {m.isYou && room.playStyle === 'online' && (
                    <span className="shrink-0 whitespace-nowrap rounded border border-[var(--accent-gold)]/45 bg-[var(--accent-gold)]/12 px-1.5 py-0.5 text-[11px] font-extrabold uppercase text-[var(--accent-gold-deep)]">
                      You
                    </span>
                  )}
                  {isOnClock && (
                    <span className="hd-turn-pill">
                      {turn?.isYours ? 'Your Turn' : 'On Clock'}
                    </span>
                  )}
                </div>
                <div className="flex min-h-[16px] flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                  <span>{m.roster.length - m.openSlots}/{m.roster.length} Filled</span>
                  {showRatings && m.metrics && m.metrics.teamOvr > 0 && (
                    <span className="text-[var(--text-primary)]">• {formatTeamOvr(m.metrics.teamOvr)} Team OVR</span>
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
                          ? 'text-[var(--accent-success)]'
                          : m.metrics.synergy.bonus < 0
                          ? 'text-[var(--accent-crimson)]'
                          : 'text-[var(--text-secondary)]'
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
                          ? 'text-[var(--accent-success)]'
                          : m.metrics.benchSynergy.bonus < 0
                          ? 'text-[var(--accent-crimson)]'
                          : 'text-[var(--text-secondary)]'
                      }
                    >
                      • Bench {m.metrics.benchSynergy.bonus > 0 ? `+${m.metrics.benchSynergy.bonus.toFixed(1)}` : m.metrics.benchSynergy.bonus.toFixed(1)}
                    </span>
                  )}
                  {m.passedCurrent && room.auction?.status === 'open' && (
                    <span className="whitespace-nowrap text-[var(--accent-crimson)]">• Passed</span>
                  )}
                  {m.autoPassStatus && (
                    <span className="whitespace-nowrap text-[var(--text-tertiary)]">
                      • {m.autoPassStatus === 'auto-passed' ? 'Auto-passed' : 'Can claim for $0 if unsold'}
                    </span>
                  )}
                  {m.frozenUntil > Date.now() && (
                    <span className="inline-flex items-center gap-0.5 whitespace-nowrap text-[var(--text-primary)]">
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
                      className={`flex min-h-[34px] items-center gap-1 rounded-md border px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider transition ${
                        minutesOpenFor === m.id
                          ? 'border-[var(--accent-court)] bg-[var(--accent-court)] text-white'
                          : 'border-[var(--border-subtle)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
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
                    <div className="text-[11px] font-bold uppercase tracking-widest opacity-80">Cash</div>
                  </div>
                )}
              </div>
            </div>

            {/* Slots */}
            <div className={`hd-slots space-y-1.5 ${compact ? 'p-2.5' : 'flex-1 p-3'}`}>
              <div className={tiles ? 'hd-slot-tiles' : 'hd-slot-list'}>{starterSlots.map(renderSlot)}</div>

              {benchSlots.length > 0 && (
                <>
                  <div className="flex items-center gap-2 px-1 pt-2 text-[11px] font-extrabold uppercase tracking-[0.2em] text-[var(--text-secondary)]">
                    <span className="h-px flex-1 bg-[var(--border-subtle)]" />
                    Bench Unit
                    <span className="h-px flex-1 bg-[var(--border-subtle)]" />
                  </div>
                  <div className={tiles ? 'hd-slot-tiles' : 'hd-slot-list'}>{benchSlots.map(renderSlot)}</div>
                </>
              )}

              {canSwap && m.roster.some((s) => s.pick) && (
                <div className="flex items-center justify-center gap-1 pt-1 text-[11px] font-medium text-[var(--text-tertiary)]">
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
                  <div className="mt-2 space-y-2 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-input)] p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                        Rotation Minutes {hasBench ? `(${total}/240)` : `(${total} total)`}
                      </span>
                      <div className="flex gap-1">
                        {(['tight', 'balanced', 'star-heavy'] as const).map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => applyPresetMinutes(m, preset)}
                            className="rounded border border-[var(--border-subtle)] bg-[var(--surface-card)] px-1.5 py-0.5 text-[11px] font-semibold uppercase text-[var(--text-secondary)] hover:border-[var(--accent-court)] hover:text-[var(--text-primary)]"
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
                            <span className="w-8 shrink-0 font-display text-[11px] font-bold uppercase text-[var(--text-tertiary)]">
                              {slot.slotType}
                            </span>
                            <span className="w-20 shrink-0 truncate font-medium text-[var(--text-primary)]">
                              {label}
                            </span>
                            <input
                              type="range"
                              min={hasBench ? 0 : 24}
                              max={48}
                              value={val}
                              onChange={(e) => updateLocalMinute(m, idx, Number(e.target.value))}
                              className="min-w-0 flex-1 accent-[#D24B0C]"
                            />
                            <span
                              className={`w-12 shrink-0 text-right font-mono-num font-bold ${
                                heavyFatigue
                                  ? 'text-[var(--accent-crimson)]'
                                  : mildFatigue
                                  ? 'text-[var(--accent-gold-deep)]'
                                  : 'text-[var(--text-primary)]'
                              }`}
                            >
                              {val}m{heavyFatigue ? '!!' : mildFatigue ? '!' : ''}
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] text-[var(--text-tertiary)]">
                        {hasBench ? 'Auto-balances to 240 minutes. ' : ''}38+ min adds fatigue (-1.4 at 42 min, -8.0 at 48 min).
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          onSetMinutes(m.id, mins);
                          setMinutesOpenFor(null);
                        }}
                        className="shrink-0 rounded-md bg-[var(--accent-court)] px-3 py-1 text-[11px] font-bold uppercase text-white hover:bg-[var(--accent-court-hi)]"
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
