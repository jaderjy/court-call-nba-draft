import { useState, useEffect } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  Play,
  X,
} from 'lucide-react';
import { AutoSetScope, GameplanId, ManagerState, RoomState } from '../types';
import { PlayerAvatar } from './PlayerCard';
import { AutoSetMenu } from './AutoSetMenu';
import { preloadShowdown, scheduleIdlePreload } from '../utils/preloadRoutes';

const GAMEPLAN_OPTIONS: { id: GameplanId; label: string; tip: string }[] = [
  { id: 'balanced', label: 'Balanced', tip: 'Standard tempo & defense' },
  { id: 'pace-and-space', label: 'Pace & 3s', tip: '+Offense, -Rebounding' },
  { id: 'lockdown', label: 'Lockdown', tip: '+Defense, -Offense' },
  { id: 'paint-bully', label: 'Paint', tip: '+Rebounding & grit' },
  { id: 'feed-star', label: 'Feed Star', tip: '+Clutch, -Defense' },
];

interface PrepScreenProps {
  room: RoomState;
  onSwapSlots: (managerId: string, idxA: number, idxB: number) => void;
  onAutoOptimize: (managerId: string, scope?: AutoSetScope) => void;
  onSetMinutes: (managerId: string, minutesBySlot: number[]) => void;
  onSetClosingFive: (managerId: string, slotIndices: number[]) => void;
  onToggleReady: (managerId: string) => void;
  onSetGameplan: (managerId: string, gameplan: GameplanId) => void;
  onProposeTrade: (payload: {
    fromManagerId: string;
    fromSlotIndex: number;
    toManagerId: string;
    toSlotIndex: number;
    fromPickId?: string;
    toPickId?: string;
  }) => void;
  onRespondTrade: (tradeId: string, accept: boolean) => void;
}

function getRiskBadge(risk?: number) {
  const r = Math.max(1, Math.min(5, Math.round(Number(risk) || 2)));
  switch (r) {
    case 1:
      return { label: 'Ironman', cls: 'border-[#86EFAC] bg-[#DCFCE7] text-[#15803D]' };
    case 2:
      return { label: 'Durable', cls: 'border-[#D6D3CB] bg-[#F4F3EE] text-[#57534E]' };
    case 3:
      return { label: 'Moderate', cls: 'border-[#FCD34D] bg-[#FEF3C7] text-[#92400E]' };
    case 4:
      return { label: 'Fragile', cls: 'border-[#FDBA74] bg-[#FFEDD5] text-[#C2410C]' };
    default:
      return { label: 'High Risk', cls: 'border-[#FCA5A5] bg-[#FEE2E2] text-[#B91C1C]' };
  }
}

export function PrepScreen({
  room,
  onSwapSlots,
  onAutoOptimize,
  onSetMinutes,
  onSetClosingFive,
  onToggleReady,
  onSetGameplan,
  onProposeTrade,
  onRespondTrade,
}: PrepScreenProps) {
  const drafters = room.managers.filter((m) => !m.isHostOnly);
  const showRatings = room.settings.showRatings !== false;
  const isPureMode = Boolean(room.settings.pureBallKnowledge);
  const injuriesEnabled = Boolean(room.settings.injuriesEnabled);
  const minutesEnabled = room.settings.minutesAllocationEnabled !== false;

  const [selected, setSelected] = useState<{ managerId: string; slotIndex: number } | null>(null);
  const [draftMinutes, setDraftMinutes] = useState<Record<string, number[]>>({});
  const [dirtyMinutes, setDirtyMinutes] = useState<Record<string, boolean>>({});
  const [draftClosing, setDraftClosing] = useState<Record<string, number[]>>({});
  const [autoSetNotice, setAutoSetNotice] = useState<Record<string, string>>({});
  const [tradeOpen, setTradeOpen] = useState(false);
  const defaultMyMgr =
    room.playStyle === 'online'
      ? drafters.find((m) => m.isYou && !m.isBot)
      : drafters.find((m) => !m.isBot);
  const [tradeFromMgrId, setTradeFromMgrId] = useState(defaultMyMgr?.id || '');
  const [tradeFromSlot, setTradeFromSlot] = useState(0);
  const [tradeToMgrId, setTradeToMgrId] = useState('');
  const [tradeToSlot, setTradeToSlot] = useState(0);

  const pendingTrades = room.pendingTrades || [];

  useEffect(() => {
    setSelected(null);
    setDraftMinutes({});
    setDirtyMinutes({});
    setDraftClosing({});
  }, [room.code, room.phase]);

  useEffect(() => scheduleIdlePreload(preloadShowdown, 1200), []);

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

  const getActiveMinutes = (m: ManagerState) => {
    if (draftMinutes[m.id] && draftMinutes[m.id].length === m.roster.length) {
      return draftMinutes[m.id];
    }
    const defs = defaultForRoster(m.roster.length);
    return m.roster.map((s, idx) => s.minutes ?? defs[idx] ?? 30);
  };

  const commitMinutes = (m: ManagerState, next: number[]) => {
    setDirtyMinutes((prev) => ({ ...prev, [m.id]: false }));
    onSetMinutes(m.id, next);
  };

  const updateLocalMinute = (m: ManagerState, idx: number, val: number) => {
    const hasBench = m.roster.length > 5;
    const minLo = hasBench ? 0 : 24;
    const clamped = Math.max(minLo, Math.min(48, Math.round(val)));
    const next = [...getActiveMinutes(m)];
    next[idx] = clamped;
    setDraftMinutes((prev) => ({ ...prev, [m.id]: next }));
    setDirtyMinutes((prev) => ({ ...prev, [m.id]: true }));
  };

  const normalizeTo240 = (arr: number[]) => {
    const out = arr.map((v) => Math.max(0, Math.min(48, Math.round(v))));
    let total = out.reduce((s, v) => s + v, 0);
    let guard = 0;
    while (total !== 240 && guard < 400) {
      guard += 1;
      const step = total < 240 ? 1 : -1;
      let changed = false;
      for (let i = 0; i < out.length && total !== 240; i++) {
        const next = out[i] + step;
        if (next >= 0 && next <= 48) {
          out[i] = next;
          total += step;
          changed = true;
        }
      }
      if (!changed) break;
    }
    return out;
  };

  const applyPreset = (m: ManagerState, preset: 'balanced' | 'tight' | 'star-heavy') => {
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
        next = new Array(size).fill(24);
        const norm = normalizeTo240(raw);
        ranked.forEach((r, i) => {
          next[r.idx] = norm[i];
        });
      }
    } else {
      if (preset === 'balanced') {
        next = [38, 38, 38, 38, 38];
      } else if (preset === 'tight') {
        next = [42, 42, 40, 38, 38];
      } else {
        const ranked = m.roster
          .map((s, idx) => ({ idx, ovr: s.pick?.player?.ovr ?? 80 }))
          .sort((a, b) => b.ovr - a.ovr);
        const alloc = [46, 44, 40, 36, 34];
        next = new Array(5).fill(38);
        ranked.forEach((r, i) => {
          next[r.idx] = alloc[i] ?? 36;
        });
      }
    }
    setDraftMinutes((prev) => ({ ...prev, [m.id]: next }));
    commitMinutes(m, next);
  };

  const handleSlotClick = (m: ManagerState, slotIndex: number) => {
    const canEdit = (room.playStyle === 'local' || m.isYou) && !m.isBot && !m.prepReady;
    if (!canEdit) return;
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

  const handleReadyClick = (m: ManagerState) => {
    if (minutesEnabled && dirtyMinutes[m.id] && !m.prepReady) {
      commitMinutes(m, getActiveMinutes(m));
    }
    if (draftClosing[m.id] && draftClosing[m.id].length !== 5) {
      setDraftClosing((prev) => {
        const next = { ...prev };
        delete next[m.id];
        return next;
      });
    }
    onToggleReady(m.id);
  };

  const readyCount = drafters.filter((m) => m.prepReady).length;
  const formatLabel =
    room.settings.seriesLength === 1 ? 'Single Game' : `Best of ${room.settings.seriesLength}`;

  const gridCols =
    drafters.length <= 2
      ? 'md:grid-cols-2'
      : drafters.length === 3
      ? 'md:grid-cols-2 xl:grid-cols-3'
      : 'md:grid-cols-2 xl:grid-cols-3';

  return (
    <main className="prep-ledger mx-auto w-full max-w-7xl space-y-4 px-4 py-6 pb-24">
      {/* Coaching Header Bar */}
      <div className="prep-header border-b pb-3">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="ledger-eyebrow">
              Before tip-off · {formatLabel}
            </div>
            <h1 className="font-display text-5xl font-bold leading-[1.08] sm:text-6xl">
              {minutesEnabled ? 'Set your rotation' : 'Set your lineup'}
            </h1>
            <p className="mt-2.5 text-xs prep-muted">
              {minutesEnabled
                ? 'Swap positions, set your minutes and choose how you want to play.'
                : 'Check your starting five before you tip off.'}
            </p>
          </div>

          <p role="status" className="font-mono-num text-sm font-semibold">{readyCount}/{drafters.length} teams ready</p>
        </div>
      </div>

      {/* Incoming / Pending 1-for-1 Trade Banners */}
      {pendingTrades.length > 0 && (
        <div className="space-y-2">
          {pendingTrades.map((tr) => {
            const toMgr = drafters.find((d) => d.id === tr.toManagerId);
            const fromMgr = drafters.find((d) => d.id === tr.fromManagerId);
            const canAccept = room.playStyle === 'local' ? room.isHost : Boolean(toMgr?.isYou && !toMgr.isBot);
            const canCancel = room.playStyle === 'local' ? room.isHost : Boolean(fromMgr?.isYou && !fromMgr.isBot);
            return (
              <div
                key={tr.id}
                className="prep-offer flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm"
              >
                <div className="flex items-center gap-2 font-bold text-[#141413]">
                  <ArrowLeftRight className="h-4 w-4 text-[#D9480F]" />
                  <span>
                    {tr.fromManagerName} sends {tr.fromPlayerName} ({tr.fromSlotType}) to {tr.toManagerName}, who sends {tr.toPlayerName} ({tr.toSlotType}) back.
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {canAccept && (
                    <button
                      type="button"
                      onClick={() => onRespondTrade(tr.id, true)}
                      className="ledger-button ledger-primary"
                    >
                      Accept trade
                    </button>
                  )}
                  {(canAccept || canCancel) && (
                    <button
                      type="button"
                      onClick={() => onRespondTrade(tr.id, false)}
                      className="ledger-button"
                    >
                      <X className="inline h-3 w-3" /> {canAccept ? 'Decline' : 'Cancel'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Collapsible 1-for-1 Trade Block */}
      {drafters.length >= 2 && defaultMyMgr && !room.challenge && (() => {
        const fromMgr =
          room.playStyle === 'local'
            ? drafters.find((d) => d.id === tradeFromMgrId && !d.isBot) || defaultMyMgr
            : defaultMyMgr;
        const targetOptions = drafters.filter((d) => d.id !== fromMgr.id);
        const toMgr = targetOptions.find((d) => d.id === tradeToMgrId) || targetOptions[0];
        const fromSlots = fromMgr.roster.filter((s) => s.pick?.player && s.pick.revealed !== false);
        const toSlots = toMgr ? toMgr.roster.filter((s) => s.pick?.player && s.pick.revealed !== false) : [];
        const effFromSlot = fromSlots.find((s) => s.slotIndex === tradeFromSlot) || fromSlots[0];
        const effToSlot = toSlots.find((s) => s.slotIndex === tradeToSlot) || toSlots[0];

        return (
          <section className="prep-trades">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-2xl font-bold">Trade a player</h2>
              <button
                type="button"
                onClick={() => setTradeOpen((v) => !v)}
                aria-expanded={tradeOpen}
                className="ledger-button"
              >
                {tradeOpen ? 'Close trade' : 'Propose trade'}
              </button>
            </div>
            {tradeOpen && toMgr && effFromSlot && effToSlot && (
              <div className="mt-3 grid gap-2 border-t border-[#E6E4DC] pt-3 sm:grid-cols-12 sm:items-end">
                <div className="sm:col-span-4">
                  <label htmlFor="trade-send" className="mb-1 block text-sm font-semibold">
                    Send
                  </label>
                  <div className="flex gap-1.5">
                    {room.playStyle === 'local' && (
                      <select
                        aria-label="Sending team"
                        value={fromMgr.id}
                        onChange={(e) => setTradeFromMgrId(e.target.value)}
                        className="ledger-input w-28"
                      >
                        {drafters.filter((d) => !d.isBot).map((d) => (
                          <option key={d.id} value={d.id}>{d.name}</option>
                        ))}
                      </select>
                    )}
                    <select
                      id="trade-send"
                      value={effFromSlot.slotIndex}
                      onChange={(e) => setTradeFromSlot(Number(e.target.value))}
                      className="ledger-input min-w-0 flex-1"
                    >
                      {fromSlots.map((s) => (
                        <option key={s.slotIndex} value={s.slotIndex}>
                          {s.slotType}: {s.pick!.player.name}{showRatings && s.pick!.player.ovr ? ` (${s.pick!.player.ovr})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="sm:col-span-3">
                  <label htmlFor="trade-team" className="mb-1 block text-sm font-semibold">
                    Trade partner
                  </label>
                  <select
                    id="trade-team"
                    value={toMgr.id}
                    onChange={(e) => setTradeToMgrId(e.target.value)}
                    className="ledger-input w-full"
                  >
                    {targetOptions.map((d) => (
                      <option key={d.id} value={d.id}>{d.name}{d.isBot ? ' (CPU)' : ''}</option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-3">
                  <label htmlFor="trade-receive" className="mb-1 block text-sm font-semibold">
                    Receive
                  </label>
                  <select
                    id="trade-receive"
                    value={effToSlot.slotIndex}
                    onChange={(e) => setTradeToSlot(Number(e.target.value))}
                    className="ledger-input w-full"
                  >
                    {toSlots.map((s) => (
                      <option key={s.slotIndex} value={s.slotIndex}>
                        {s.slotType}: {s.pick!.player.name}{showRatings && s.pick!.player.ovr ? ` (${s.pick!.player.ovr})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <button
                    type="button"
                    onClick={() =>
                      onProposeTrade({
                        fromManagerId: fromMgr.id,
                        fromSlotIndex: effFromSlot.slotIndex,
                        fromPickId: effFromSlot.pick?.pickId,
                        toManagerId: toMgr.id,
                        toSlotIndex: effToSlot.slotIndex,
                        toPickId: effToSlot.pick?.pickId,
                      })
                    }
                    className="ledger-button ledger-primary w-full"
                  >
                    Send offer
                  </button>
                </div>
                <p aria-live="polite" className="sm:col-span-12 text-sm">
                  <strong>{fromMgr.name}</strong> sends {effFromSlot.pick?.player.name} for {effToSlot.pick?.player.name} from <strong>{toMgr.name}</strong>.
                </p>
              </div>
            )}
            {tradeOpen && (!effFromSlot || !effToSlot) && <p className="text-sm">Both teams need a player available to trade.</p>}
          </section>
        );
      })()}

      {/* Side-by-Side Coaching Cards */}
      <div className={`grid gap-4 ${gridCols}`}>
        {drafters.map((m) => {
          const canControl = (room.playStyle === 'local' || m.isYou) && !m.isBot;
          const canEdit = canControl && !m.prepReady;
          const mins = getActiveMinutes(m);
          const totalMins = mins.reduce((s, v) => s + v, 0);
          const hasBench = m.roster.length > 5;
          const minLo = hasBench ? 0 : 24;

          return (
            <section
              key={m.id}
              className="prep-team"
              data-own-team={canControl}
            >
              <div className="prep-team-heading">
                <div className="min-w-0 flex-1">
                  <p className="ledger-eyebrow">{m.isBot ? (m.isChallengeTeam ? 'Challenge team' : 'CPU opponent') : canControl ? 'Your rotation' : 'Opponent'}</p>
                  <h2>{m.name}</h2>
                  <p className="prep-lineup-warning min-h-[20px]">
                    {(() => {
                      const warnings: string[] = [];
                      if (m.metrics && m.metrics.totalPenalty < 0) {
                        warnings.push('Check players listed out of position.');
                      }
                      if (injuriesEnabled && mins.some(value => value > 42)) {
                        warnings.push('Heavy minutes increase fatigue and injury risk.');
                      }
                      return warnings.length > 0 ? warnings.join(' · ') : '\u00A0';
                    })()}
                  </p>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {canEdit && (
                    <AutoSetMenu
                      canSetMinutes={minutesEnabled}
                      confirmedLabel={autoSetNotice[m.id] || null}
                      onSelect={(scope) => {
                        if (scope === 'minutes' || scope === 'both') {
                          setDraftMinutes((prev) => {
                            const next = { ...prev };
                            delete next[m.id];
                            return next;
                          });
                          setDirtyMinutes((prev) => ({ ...prev, [m.id]: false }));
                        }
                        onAutoOptimize(m.id, scope);
                        const label = scope === 'minutes' ? 'Minutes set' : scope === 'both' ? 'Rotation set' : 'Lineup set';
                        setAutoSetNotice((prev) => ({ ...prev, [m.id]: label }));
                        window.setTimeout(() => {
                          setAutoSetNotice((prev) => {
                            if (prev[m.id] !== label) return prev;
                            const next = { ...prev };
                            delete next[m.id];
                            return next;
                          });
                        }, 2000);
                      }}
                    />
                  )}

                  {canControl ? (
                    <button
                      type="button"
                      onClick={() => handleReadyClick(m)}
                      className={`inline-flex min-h-[38px] min-w-[108px] items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-4 py-2 text-xs font-bold uppercase tracking-wider transition ${
                        m.prepReady
                          ? 'border border-[#D6D3CB] bg-[#DCFCE7] text-[#15803D] hover:bg-[#BBF7D0]'
                          : 'bg-[#D9480F] text-white hover:bg-[#B83B0B]'
                      }`}
                    >
                      {m.prepReady ? (
                        <>
                          <Check className="h-3.5 w-3.5" /> Ready
                        </>
                      ) : (
                        <>
                          <Play className="h-3.5 w-3.5" /> Ready Up
                        </>
                      )}
                    </button>
                  ) : m.isBot ? (
                    <span className="inline-flex items-center gap-1 rounded-md border border-[#D6D3CB] bg-[#DCFCE7] px-3 py-1.5 text-[11px] font-bold uppercase text-[#15803D]">
                      <Check className="h-3.5 w-3.5" /> {m.isChallengeTeam ? 'Ready' : 'CPU Ready'}
                    </span>
                  ) : (
                    <span
                      className={`inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-[11px] font-bold uppercase ${
                        m.prepReady
                          ? 'border-[#141413] bg-[#DCFCE7] text-[#15803D]'
                          : 'border-[#D6D3CB] bg-[#FFFFFF] text-[#52525B]'
                      }`}
                    >
                      {m.prepReady ? (
                        <>
                          <Check className="h-3.5 w-3.5" /> Ready
                        </>
                      ) : (
                        m.connected ? 'Setting lineup' : 'Reconnecting'
                      )}
                    </span>
                  )}
                </div>
              </div>

              <div className="prep-plan">
                <label htmlFor={`plan_${m.id}`}>Game plan</label>
                {canEdit ? (
                  <select id={`plan_${m.id}`} className="ledger-input" value={m.gameplan || 'balanced'}
                    onChange={event => onSetGameplan(m.id, event.target.value as GameplanId)}>
                    {GAMEPLAN_OPTIONS.map(plan => <option key={plan.id} value={plan.id}>{plan.label}</option>)}
                  </select>
                ) : <strong id={`plan_${m.id}`}>{GAMEPLAN_OPTIONS.find(plan => plan.id === (m.gameplan || 'balanced'))?.label}</strong>}
                {canEdit && <span>{GAMEPLAN_OPTIONS.find(plan => plan.id === (m.gameplan || 'balanced'))?.tip}</span>}
              </div>

              {/* Minutes Presets & Budget Strip */}
              {minutesEnabled && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D6D3CB] bg-[#F4F3EE] px-4 py-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[#52525B]">
                      Rotation:
                    </span>
                    {(
                      [
                        { id: 'balanced', label: 'Balanced' },
                        { id: 'tight', label: 'Tight' },
                        { id: 'star-heavy', label: 'Stars' },
                      ] as const
                    ).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        disabled={!canEdit}
                        onClick={() => applyPreset(m, p.id)}
                        className={`min-h-[34px] rounded border px-2.5 py-1.5 text-[10px] font-semibold transition ${
                          canEdit
                            ? 'border-[#D6D3CB] bg-[#FFFFFF] text-[#27272A] hover:border-[#F97316] hover:text-[#141413]'
                            : 'border-[#D6D3CB] bg-[#F4F3EE] text-[#52525B] cursor-default'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                  <div className="font-mono-num text-[11px] font-semibold">
                    <span className="text-[#52525B]">Total: </span>
                    <span
                      className={
                        hasBench && totalMins !== 240 ? 'text-[#B91C1C]' : 'text-[#141413]'
                      }
                    >
                      {totalMins}
                      {hasBench ? ' / 240' : ''} min
                    </span>
                  </div>
                </div>
              )}

              {/* Closing 5 Crunch-Time Selector Hint (6–10 man rosters) */}
              {hasBench && (() => {
                const curClosing = draftClosing[m.id] || m.closingSlots || [0, 1, 2, 3, 4];
                return (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6E4DC] bg-[#FEF3C7] px-4 py-1.5 text-[10px] font-bold uppercase text-[#141413]">
                    <span>
                      Closing 5 ({curClosing.length}/5): tap <span className="border border-[#141413] bg-[#141413] px-1 text-[#FDE68A]">Closer</span> to sub crunch-time closers
                      {curClosing.length < 5 && (
                        <span className="ml-2 text-[#B91C1C]">• Pick {5 - curClosing.length} more to save</span>
                      )}
                    </span>
                    {curClosing.some((idx) => idx >= 5) && (
                      <span className="text-[#15803D]">Sub closer active</span>
                    )}
                  </div>
                );
              })()}

              {/* Slot & Minutes Rows */}
              <div className="prep-roster divide-y divide-[#e5e1d8]">
                {m.roster.map((slot) => {
                  const player = slot.pick?.player;
                  const slotMin = mins[slot.slotIndex] ?? 30;
                  const isMildFatigue = slotMin > 38 && slotMin <= 42;
                  const isHeavyFatigue = slotMin > 42;
                  const isSelected =
                    selected?.managerId === m.id && selected.slotIndex === slot.slotIndex;
                  const fit = slot.fit;
                  const riskBadge = getRiskBadge(player?.injuryRisk);
                  const curClosing = draftClosing[m.id] || m.closingSlots || [0, 1, 2, 3, 4];
                  const isClosing = curClosing.includes(slot.slotIndex);

                  const toggleClosingSlot = () => {
                    if (!canEdit || !hasBench) return;
                    let next = [...curClosing];
                    if (isClosing) {
                      next = next.filter((i) => i !== slot.slotIndex);
                      setDraftClosing((prev) => ({ ...prev, [m.id]: next }));
                    } else if (next.length < 5) {
                      next = [...next, slot.slotIndex].sort((a, b) => a - b);
                      setDraftClosing((prev) => ({ ...prev, [m.id]: next }));
                      onSetClosingFive(m.id, next);
                    }
                  };

                  return (
                    <div
                      key={slot.slotIndex}
                      className={`prep-player flex flex-col gap-1 px-3 py-1.5 sm:flex-row sm:items-center ${
                        isSelected ? 'bg-[#FBF0E9] ring-1 ring-[#D9480F]' : 'hover:bg-[#FAF8F2]'
                      }`}
                    >
                      {/* Clickable Slot Info (swap positions) */}
                      <button
                        type="button"
                        disabled={!canEdit}
                        onClick={() => handleSlotClick(m, slot.slotIndex)}
                        aria-pressed={canEdit ? isSelected : undefined}
                        className={`flex min-h-11 min-w-0 flex-1 items-center gap-2.5 text-left ${
                          canEdit ? 'cursor-pointer' : 'cursor-default'
                        }`}
                      >
                        <div
                          className={`flex h-8 w-10 shrink-0 items-center justify-center rounded-md font-display text-xs font-bold uppercase ${
                            slot.isBench
                              ? 'border border-[#D6D3CB] bg-[#E8E6DF] text-[#27272A]'
                              : 'bg-[#E8E6DF] text-[#141413]'
                          }`}
                        >
                          {slot.slotType}
                        </div>

                        {player ? (
                          <>
                            <PlayerAvatar player={player} size="xs" />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="break-words text-sm font-semibold leading-tight text-[#141413]">
                                  {player.name}
                                </span>
                                {player.seasonLabel && (
                                  <span className="border border-[#141413] bg-[#FEF3C7] px-1 py-0 font-mono-num text-[9px] font-bold uppercase text-[#141413]">
                                    {player.seasonLabel}
                                  </span>
                                )}
                                {showRatings && player.ovr !== undefined && (
                                  <span className="font-mono-num text-[11px] font-bold text-[#141413]">
                                    {player.ovr}
                                  </span>
                                )}
                                {fit && fit.penalty < 0 && (
                                  <span className="inline-flex items-center gap-0.5 rounded bg-[#FEF3C7] px-1 py-0.5 text-[9px] font-bold text-[#141413]">
                                    <AlertTriangle className="h-2.5 w-2.5" /> Out of position
                                  </span>
                                )}
                                {injuriesEnabled && (
                                  <span
                                    className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold ${riskBadge.cls}`}
                                  >
                                    {riskBadge.label}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-[#52525B]">
                                {player.team} • {(player.eligiblePos || [player.primaryPos]).join('/')}
                                {isSelected && (
                                  <span className="ml-1.5 font-semibold text-[#D9480F]">
                                    • Click another slot to swap
                                  </span>
                                )}
                              </div>
                            </div>
                          </>
                        ) : (
                          <span className="text-xs text-[#52525B]">Empty slot</span>
                        )}
                      </button>

                      {/* Closing 5 Toggle + Inline Minutes Slider (single compact row on mobile) */}
                      {(hasBench && player) || minutesEnabled ? (
                        <div className={`flex items-center gap-2 sm:shrink-0 ${hasBench && player ? 'pl-12 sm:pl-0' : ''}`}>
                          {hasBench && player && (
                            <button
                              type="button"
                              disabled={!canEdit || (!isClosing && curClosing.length >= 5)}
                              onClick={toggleClosingSlot}
                              title={
                                isClosing
                                  ? 'In Closing 5 — click to open a closing spot'
                                  : curClosing.length >= 5
                                  ? 'Remove a starter from Closing 5 first'
                                  : 'Sub into Closing 5 crunch-time lineup'
                              }
                              className={`flex h-9 min-w-[56px] shrink-0 items-center justify-center border border-[#D6D3CB] px-2 font-mono-num text-[10px] font-bold uppercase transition ${
                                isClosing
                                  ? 'bg-[#141413] text-[#FDE68A]'
                                  : 'bg-[#FFFFFF] text-[#52525B] hover:bg-[#FEF3C7] hover:text-[#141413]'
                              } disabled:cursor-default disabled:opacity-45`}
                            >
                              Closer
                            </button>
                          )}

                          {minutesEnabled && (
                            <div className={`flex flex-1 items-center gap-2 sm:w-44 ${!(hasBench && player) ? 'pl-12 sm:pl-0' : ''}`}>
                              <input
                                type="range"
                                aria-label={`Minutes for ${player?.name || slot.slotType}`}
                                min={minLo}
                                max={48}
                                value={slotMin}
                                disabled={!canEdit}
                                onChange={(e) => updateLocalMinute(m, slot.slotIndex, Number(e.target.value))}
                                onPointerUp={() => commitMinutes(m, getActiveMinutes(m))}
                                onKeyUp={() => commitMinutes(m, getActiveMinutes(m))}
                                className="h-6 min-w-0 flex-1 cursor-pointer accent-[#D9480F] disabled:cursor-default disabled:opacity-50"
                              />
                              <div className="w-12 shrink-0 text-right font-mono-num text-xs font-bold">
                                <span
                                  className={
                                    isHeavyFatigue
                                      ? 'text-[#B91C1C]'
                                      : isMildFatigue
                                      ? 'text-[#B45309]'
                                      : 'text-[#141413]'
                                  }
                                >
                                  {slotMin}m
                                </span>
                                {isHeavyFatigue && (
                                  <span
                                    className="block text-[9px] font-semibold text-[#B91C1C]"
                                    title={
                                      injuriesEnabled
                                        ? 'Heavy load: severe fatigue (-1.4 to -8.0 OVR) + higher injury risk'
                                        : 'Heavy load: severe fatigue (-1.4 to -8.0 OVR)'
                                    }
                                  >
                                    Heavy
                                  </span>
                                )}
                                {isMildFatigue && (
                                  <span
                                    className="block text-[9px] font-semibold text-[#141413]"
                                    title="Mild fatigue above 38 minutes (-0.35 OVR per minute)"
                                  >
                                    Fatigue
                                  </span>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>

              {m.metrics && !isPureMode && (() => {
                const report = m.metrics.scouting;
                const currentPlan = m.gameplan || 'balanced';
                const rec = report?.recommendedPlan;
                const showApply = Boolean(canEdit && rec && rec.id !== currentPlan);
                return (
                  <details className="prep-fit">
                    <summary className="prep-fit-summary">
                      <span>Scouting report</span>
                      {report && (
                        <span className="prep-fit-verdict" data-tone={
                          report.verdict === 'Strong fit' || report.verdict === 'Solid fit'
                            ? 'good'
                            : report.verdict === 'Balanced fit'
                            ? 'neutral'
                            : 'warn'
                        }>
                          {report.verdict}
                        </span>
                      )}
                    </summary>
                    <div className="prep-scouting">
                      {(showRatings || m.metrics.totalPenalty < 0) && (
                        <div className="prep-scouting-meta">
                          {showRatings && <span className="font-mono-num">Team rating {m.metrics.teamOvr}</span>}
                          {m.metrics.totalPenalty < 0 && (
                            <span className="prep-scouting-warn font-mono-num">OOP {m.metrics.totalPenalty}</span>
                          )}
                        </div>
                      )}

                      {report?.traits.length ? (
                        <div className="prep-trait-grid">
                          {report.traits.map((trait) => (
                            <div key={trait.label} className="prep-trait" data-tone={trait.tone}>
                              <span className="prep-trait-label">{trait.label}</span>
                              <strong className="prep-trait-value">{trait.value}</strong>
                              {trait.detail && <span className="prep-trait-detail">{trait.detail}</span>}
                            </div>
                          ))}
                        </div>
                      ) : null}

                      {report?.strengths.length ? (
                        <div className="prep-scout-section">
                          <h4>What works</h4>
                          <ul>
                            {report.strengths.map((line) => (
                              <li key={line}>{line}</li>
                            ))}
                          </ul>
                        </div>
                      ) : null}

                      {report?.watchouts.length ? (
                        <div className="prep-scout-section is-watch">
                          <h4>Watch out</h4>
                          <ul>
                            {report.watchouts.map((line) => (
                              <li key={line}>{line}</li>
                            ))}
                          </ul>
                        </div>
                      ) : null}

                      {rec && (
                        <div className="prep-scout-plan">
                          <div>
                            <span className="prep-trait-label">Suggested game plan</span>
                            <p><strong>{rec.label}:</strong> {rec.reason}</p>
                          </div>
                          {showApply && (
                            <button
                              type="button"
                              className="eb-btn eb-btn-secondary prep-apply-plan"
                              onClick={() => onSetGameplan(m.id, rec.id)}
                            >
                              Apply
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </details>
                );
              })()}

              {minutesEnabled && hasBench && totalMins !== 240 && canEdit && (
                <div className="border-t border-[#E6E4DC] bg-[#FEF3C7] px-4 py-1.5 text-center text-[10px] text-[#141413]">
                  {m.roster.length}-man rotations auto-balance to 240 minutes when saved.
                </div>
              )}
            </section>
          );
        })}
      </div>
    </main>
  );
}
