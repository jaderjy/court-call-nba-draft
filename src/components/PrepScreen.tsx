import { useState, useEffect } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Bot,
  Check,
  Clock,
  HeartPulse,
  Play,
  X,
} from 'lucide-react';
import { AutoSetScope, GameplanId, ManagerState, RoomState } from '../types';
import { PlayerAvatar } from './PlayerCard';
import { AutoSetMenu } from './AutoSetMenu';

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
  }) => void;
  onRespondTrade: (tradeId: string, accept: boolean) => void;
}

function getRiskBadge(risk?: number) {
  const r = Math.max(1, Math.min(5, Math.round(Number(risk) || 2)));
  switch (r) {
    case 1:
      return { label: 'Ironman', cls: 'border-[#0E0E0E] bg-[#DCFCE7] text-[#15803D]' };
    case 2:
      return { label: 'Durable', cls: 'border-[#0E0E0E] bg-[#FACC15] text-[#0E0E0E]' };
    case 3:
      return { label: 'Moderate', cls: 'border-[#0E0E0E] bg-[#E7E0D0] text-[#27272A]' };
    case 4:
      return { label: 'Fragile', cls: 'border-[#0E0E0E] bg-[#FEF08A] text-[#0E0E0E]' };
    default:
      return { label: 'High Risk', cls: 'border-[#0E0E0E] bg-[#FEE2E2] text-[#B91C1C]' };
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
    <main className="mx-auto max-w-7xl space-y-5 px-4 py-6 pb-24">
      {/* Coaching Header Bar */}
      <div className="rounded-none border-2 border-[#0E0E0E] bg-[#FFFFFF] p-5 shadow-[4px_4px_0_#0E0E0E]">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="mb-1.5 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#0E0E0E] bg-[#FACC15] px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-[#FF4D00]">
                <Clock className="h-3 w-3" />
                Pre-Game Rotation Check
              </span>
              <span className="rounded-full border-2 border-[#0E0E0E] bg-[#FAF7F0] px-2.5 py-0.5 text-[11px] font-medium text-[#27272A]">
                {formatLabel}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full border-2 px-2.5 py-0.5 text-[11px] font-medium ${
                  injuriesEnabled
                    ? 'border-[#0E0E0E] bg-[#FEE2E2] text-[#B91C1C]'
                    : 'border-[#0E0E0E] bg-[#FAF7F0] text-[#52525B]'
                }`}
              >
                <HeartPulse className="h-3 w-3" />
                {injuriesEnabled ? 'Injuries ON' : 'Injuries OFF'}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full border-2 px-2.5 py-0.5 text-[11px] font-medium ${
                  minutesEnabled
                    ? 'border-[#0E0E0E] bg-[#FEF08A] text-[#0E0E0E]'
                    : 'border-[#0E0E0E] bg-[#FAF7F0] text-[#52525B]'
                }`}
              >
                <Clock className="h-3 w-3" />
                {minutesEnabled ? 'Custom Minutes' : 'Auto-Rotation'}
              </span>
            </div>
            <h1 className="font-display text-3xl font-bold uppercase text-[#0E0E0E] sm:text-4xl">
              {minutesEnabled ? 'Pre-Game Lineup & Minutes' : 'Pre-Game Lineup Check'}
            </h1>
            <p className="mt-1 text-xs text-[#52525B]">
              {minutesEnabled
                ? `Click two slots to swap positions, dial in your playoff rotation minutes (>38m adds fatigue, >42m heavy fatigue${injuriesEnabled ? ' & injury risk' : ''}), then Ready Up.`
                : 'Click two slots to swap positions (auto-rotation minutes enabled), then Ready Up for tip-off.'}
            </p>
          </div>

          <div className="flex shrink-0 flex-col items-start rounded-none border-2 border-[#0E0E0E] bg-[#FAF7F0] px-4 py-3 sm:items-end">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#52525B]">
              Tip-Off Status
            </div>
            <div className="font-mono-num text-2xl font-bold text-[#0E0E0E]">
              {readyCount} <span className="text-[#52525B]">/ {drafters.length}</span>{' '}
              <span className="text-sm font-semibold text-[#15803D]">Ready</span>
            </div>
          </div>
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
                className="flex flex-wrap items-center justify-between gap-2 border-2 border-[#0E0E0E] bg-[#FEF08A] px-4 py-2.5 text-xs shadow-[3px_3px_0_#0E0E0E]"
              >
                <div className="flex items-center gap-2 font-bold text-[#0E0E0E]">
                  <ArrowLeftRight className="h-4 w-4 text-[#FF4D00]" />
                  <span>
                    {tr.fromManagerName} offers <u>{tr.fromPlayerName}</u> ({tr.fromSlotType}) to {tr.toManagerName} for <u>{tr.toPlayerName}</u> ({tr.toSlotType})
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {canAccept && (
                    <button
                      type="button"
                      onClick={() => onRespondTrade(tr.id, true)}
                      className="border-2 border-[#0E0E0E] bg-[#16A34A] px-3 py-1 font-mono-num text-[11px] font-bold uppercase text-white hover:bg-[#15803D]"
                    >
                      Accept
                    </button>
                  )}
                  {(canAccept || canCancel) && (
                    <button
                      type="button"
                      onClick={() => onRespondTrade(tr.id, false)}
                      className="border-2 border-[#0E0E0E] bg-[#FFFFFF] px-2.5 py-1 font-mono-num text-[11px] font-bold uppercase text-[#B91C1C] hover:bg-[#FEE2E2]"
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
      {drafters.length >= 2 && defaultMyMgr && (() => {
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
          <div className="border-2 border-[#0E0E0E] bg-[#FFFFFF] p-3.5 shadow-[4px_4px_0_#0E0E0E]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-mono-num text-xs font-bold uppercase text-[#0E0E0E]">
                <ArrowLeftRight className="h-4 w-4 text-[#FF4D00]" />
                Pre-Game 1-for-1 Trade Block
              </div>
              <button
                type="button"
                onClick={() => setTradeOpen((v) => !v)}
                className="min-h-[36px] border-2 border-[#0E0E0E] bg-[#FAF7F0] px-3 py-1.5 font-mono-num text-[10px] font-bold uppercase text-[#0E0E0E] hover:bg-[#FACC15]"
              >
                {tradeOpen ? 'Hide' : 'Propose Swap'}
              </button>
            </div>
            {tradeOpen && toMgr && effFromSlot && effToSlot && (
              <div className="mt-3 grid gap-2 border-t-2 border-[#0E0E0E] pt-3 sm:grid-cols-12 sm:items-end">
                <div className="sm:col-span-4">
                  <label className="mb-1 block font-mono-num text-[10px] font-bold uppercase text-[#52525B]">
                    {room.playStyle === 'local' ? 'Send From' : 'Your Player'}
                  </label>
                  <div className="flex gap-1.5">
                    {room.playStyle === 'local' && (
                      <select
                        value={fromMgr.id}
                        onChange={(e) => setTradeFromMgrId(e.target.value)}
                        className="w-28 border-2 border-[#0E0E0E] bg-[#FAF7F0] px-2 py-1.5 text-xs font-bold text-[#0E0E0E]"
                      >
                        {drafters.filter((d) => !d.isBot).map((d) => (
                          <option key={d.id} value={d.id}>{d.name}</option>
                        ))}
                      </select>
                    )}
                    <select
                      value={effFromSlot.slotIndex}
                      onChange={(e) => setTradeFromSlot(Number(e.target.value))}
                      className="min-w-0 flex-1 border-2 border-[#0E0E0E] bg-[#FAF7F0] px-2 py-1.5 text-xs font-bold text-[#0E0E0E]"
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
                  <label className="mb-1 block font-mono-num text-[10px] font-bold uppercase text-[#52525B]">
                    With Team
                  </label>
                  <select
                    value={toMgr.id}
                    onChange={(e) => setTradeToMgrId(e.target.value)}
                    className="w-full border-2 border-[#0E0E0E] bg-[#FAF7F0] px-2 py-1.5 text-xs font-bold text-[#0E0E0E]"
                  >
                    {targetOptions.map((d) => (
                      <option key={d.id} value={d.id}>{d.name}{d.isBot ? ' (CPU)' : ''}</option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-3">
                  <label className="mb-1 block font-mono-num text-[10px] font-bold uppercase text-[#52525B]">
                    For Player
                  </label>
                  <select
                    value={effToSlot.slotIndex}
                    onChange={(e) => setTradeToSlot(Number(e.target.value))}
                    className="w-full border-2 border-[#0E0E0E] bg-[#FAF7F0] px-2 py-1.5 text-xs font-bold text-[#0E0E0E]"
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
                        toManagerId: toMgr.id,
                        toSlotIndex: effToSlot.slotIndex,
                      })
                    }
                    className="zine-btn w-full bg-[#FF4D00] px-3 py-1.5 font-mono-num text-[11px] font-bold uppercase text-white"
                  >
                    Send Offer
                  </button>
                </div>
              </div>
            )}
          </div>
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
              className={`flex flex-col rounded-none border-2 bg-[#FFFFFF] transition ${
                m.prepReady ? 'border-[#0E0E0E]' : 'border-[#0E0E0E]'
              }`}
            >
              {/* Card Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#0E0E0E] bg-[#FAF7F0] px-4 py-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="truncate font-display text-2xl font-bold uppercase text-[#0E0E0E]">
                      {m.name}
                    </h2>
                    {m.isBot && (
                      <span className="inline-flex items-center gap-1 rounded bg-[#FACC15] px-1.5 py-0.5 text-[10px] font-semibold text-[#0E0E0E]">
                        <Bot className="h-3 w-3" /> CPU
                      </span>
                    )}
                    {m.isYou && room.playStyle === 'online' && !m.isBot && (
                      <span className="rounded bg-[#FACC15] px-1.5 py-0.5 text-[9px] font-bold uppercase text-[#FF4D00]">
                        You
                      </span>
                    )}
                  </div>
                  {m.metrics && (
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono-num text-[11px] text-[#52525B]">
                      {showRatings && (
                        <>
                          <span>
                            OVR <strong className="text-[#0E0E0E]">{m.metrics.teamOvr}</strong>
                          </span>
                          <span>
                            Start <strong className="text-[#0E0E0E]">{m.metrics.starterOvr}</strong>
                          </span>
                          {m.metrics.hasBench && (
                            <span>
                              Bench <strong className="text-[#0E0E0E]">{m.metrics.benchOvr}</strong>
                            </span>
                          )}
                        </>
                      )}
                      <span>
                        Chem <strong className="text-[#15803D]">{m.metrics.chemistry}</strong>
                      </span>
                      {m.metrics.synergy && m.metrics.synergy.label !== 'Incomplete' && (
                        <span
                          className={`rounded border-2 px-1.5 py-px font-bold ${
                            m.metrics.synergy.bonus > 0
                              ? 'border-[#0E0E0E] bg-[#DCFCE7] text-[#15803D]'
                              : m.metrics.synergy.bonus < 0
                              ? 'border-[#0E0E0E] bg-[#FEE2E2] text-[#B91C1C]'
                              : 'border-[#0E0E0E] bg-[#E7E0D0] text-[#27272A]'
                          }`}
                        >
                          Syn {m.metrics.synergy.bonus > 0 ? `+${m.metrics.synergy.bonus.toFixed(1)}` : m.metrics.synergy.bonus.toFixed(1)}
                        </span>
                      )}
                      {m.metrics.totalPenalty < 0 && (
                        <span className="text-[#0E0E0E]">OOP {m.metrics.totalPenalty}</span>
                      )}
                    </div>
                  )}
                  {!isPureMode && m.metrics?.synergy && m.metrics.synergy.label !== 'Incomplete' && m.metrics.synergy.badges.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {m.metrics.synergy.badges.slice(0, 4).map((bg) => (
                        <span
                          key={bg.label}
                          className={`rounded border-2 px-1.5 py-px text-[10px] font-medium ${
                            bg.tone === 'emerald'
                              ? 'border-[#0E0E0E] bg-[#DCFCE7] text-[#15803D]'
                              : 'border-[#0E0E0E] bg-[#FEE2E2] text-[#B91C1C]'
                          }`}
                        >
                          {bg.label} {bg.delta > 0 ? `+${bg.delta.toFixed(1)}` : bg.delta.toFixed(1)}
                        </span>
                      ))}
                    </div>
                  )}
                  {!isPureMode && m.metrics?.benchSynergy && m.metrics.benchSynergy.badges.length > 0 && (
                    <div className="mt-1 flex flex-wrap items-center gap-1">
                      <span className="font-mono-num text-[9px] font-bold uppercase text-[#52525B]">Bench:</span>
                      {m.metrics.benchSynergy.badges.slice(0, 3).map((bg) => (
                        <span
                          key={`b_${bg.label}`}
                          className={`rounded border px-1.5 py-px text-[9px] font-bold ${
                            bg.tone === 'emerald'
                              ? 'border-[#0E0E0E] bg-[#DCFCE7] text-[#15803D]'
                              : 'border-[#0E0E0E] bg-[#FEE2E2] text-[#B91C1C]'
                          }`}
                        >
                          {bg.label}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {canEdit && (
                    <AutoSetMenu
                      canSetMinutes={minutesEnabled}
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
                      }}
                    />
                  )}

                  {canControl ? (
                    <button
                      type="button"
                      onClick={() => handleReadyClick(m)}
                      className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-none px-4 py-2 text-xs font-bold uppercase tracking-wider transition ${
                        m.prepReady
                          ? 'border-2 border-[#0E0E0E] bg-[#DCFCE7] text-[#15803D] hover:bg-[#BBF7D0]'
                          : 'bg-[#FF4D00] text-white hover:bg-[#E04400]'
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
                    <span className="inline-flex items-center gap-1 rounded-none border-2 border-[#0E0E0E] bg-[#DCFCE7] px-3 py-1.5 text-[11px] font-bold uppercase text-[#15803D]">
                      <Check className="h-3.5 w-3.5" /> CPU Ready
                    </span>
                  ) : (
                    <span
                      className={`inline-flex items-center gap-1 rounded-none border-2 px-3 py-1.5 text-[11px] font-bold uppercase ${
                        m.prepReady
                          ? 'border-[#0E0E0E] bg-[#DCFCE7] text-[#15803D]'
                          : 'border-[#0E0E0E] bg-[#FFFFFF] text-[#52525B]'
                      }`}
                    >
                      {m.prepReady ? (
                        <>
                          <Check className="h-3.5 w-3.5" /> Ready
                        </>
                      ) : (
                        'Setting Rotation...'
                      )}
                    </span>
                  )}
                </div>
              </div>

              {/* Coaching Gameplan Strip */}
              <div className="flex flex-wrap items-center gap-1 border-b-2 border-[#0E0E0E] bg-[#FAF7F0] px-4 py-2">
                <span className="mr-1 font-mono-num text-[10px] font-bold uppercase text-[#52525B]">
                  Plan:
                </span>
                {GAMEPLAN_OPTIONS.map((gp) => {
                  const active = (m.gameplan || 'balanced') === gp.id;
                  const canPlan = (room.playStyle === 'local' || m.isYou) && !m.isBot;
                  return (
                    <button
                      key={gp.id}
                      type="button"
                      disabled={!canPlan}
                      onClick={() => onSetGameplan(m.id, gp.id)}
                      title={gp.tip}
                      className={`min-h-[34px] border border-[#0E0E0E] px-2.5 py-1.5 font-mono-num text-[10px] font-bold uppercase transition ${
                        active
                          ? 'bg-[#0E0E0E] text-[#FACC15]'
                          : 'bg-[#FFFFFF] text-[#0E0E0E] hover:bg-[#FACC15]'
                      } disabled:opacity-60`}
                    >
                      {gp.label}
                    </button>
                  );
                })}
              </div>

              {/* Minutes Presets & Budget Strip */}
              {minutesEnabled && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#0E0E0E] bg-[#FAF7F0] px-4 py-2">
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
                        className={`min-h-[34px] rounded border-2 px-2.5 py-1.5 text-[10px] font-semibold transition ${
                          canEdit
                            ? 'border-[#0E0E0E] bg-[#FFFFFF] text-[#27272A] hover:border-[#F97316] hover:text-[#0E0E0E]'
                            : 'border-[#0E0E0E] bg-[#FAF7F0] text-[#52525B] cursor-default'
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
                        hasBench && totalMins !== 240 ? 'text-[#B91C1C]' : 'text-[#0E0E0E]'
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
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#0E0E0E] bg-[#FEF08A] px-4 py-1.5 text-[10px] font-bold uppercase text-[#0E0E0E]">
                    <span>
                      Closing 5 ({curClosing.length}/5): tap <span className="border border-[#0E0E0E] bg-[#0E0E0E] px-1 text-[#FACC15]">CL5</span> to sub crunch-time closers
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
              <div className="divide-y divide-[#0E0E0E] p-2">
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
                      className={`flex flex-col gap-2 rounded-none p-2 transition sm:flex-row sm:items-center ${
                        isSelected ? 'bg-[#FACC15] ring-1 ring-[#FF4D00]' : 'hover:bg-[#FACC15]'
                      }`}
                    >
                      {/* Clickable Slot Info (swap positions) */}
                      <button
                        type="button"
                        disabled={!canEdit}
                        onClick={() => handleSlotClick(m, slot.slotIndex)}
                        className={`flex min-w-0 flex-1 items-center gap-2.5 text-left ${
                          canEdit ? 'cursor-pointer' : 'cursor-default'
                        }`}
                      >
                        <div
                          className={`flex h-8 w-10 shrink-0 items-center justify-center rounded-none font-display text-xs font-bold uppercase ${
                            slot.isBench
                              ? 'border-2 border-[#0E0E0E] bg-[#E7E0D0] text-[#27272A]'
                              : 'bg-[#E7E0D0] text-[#0E0E0E]'
                          }`}
                        >
                          {slot.slotType}
                        </div>

                        {player ? (
                          <>
                            <PlayerAvatar player={player} size="xs" />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="truncate text-xs font-bold text-[#0E0E0E] sm:text-sm">
                                  {player.name}
                                </span>
                                {player.seasonLabel && (
                                  <span className="border border-[#0E0E0E] bg-[#FACC15] px-1 py-0 font-mono-num text-[9px] font-bold uppercase text-[#0E0E0E]">
                                    {player.seasonLabel}
                                  </span>
                                )}
                                {showRatings && player.ovr !== undefined && (
                                  <span className="font-mono-num text-[11px] font-bold text-[#0E0E0E]">
                                    {player.ovr}
                                  </span>
                                )}
                                {fit && fit.penalty < 0 && (
                                  <span className="inline-flex items-center gap-0.5 rounded bg-[#FEF08A] px-1 py-0.5 text-[9px] font-bold text-[#0E0E0E]">
                                    <AlertTriangle className="h-2.5 w-2.5" /> {fit.penalty}
                                  </span>
                                )}
                                {injuriesEnabled && (
                                  <span
                                    className={`rounded border-2 px-1.5 py-0.5 text-[9px] font-semibold ${riskBadge.cls}`}
                                  >
                                    {riskBadge.label}
                                  </span>
                                )}
                              </div>
                              <div className="truncate text-[10px] text-[#52525B]">
                                {player.team} • {(player.eligiblePos || [player.primaryPos]).join('/')}
                                {isSelected && (
                                  <span className="ml-1.5 font-semibold text-[#FF4D00]">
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
                              className={`flex h-9 w-11 shrink-0 items-center justify-center border-2 border-[#0E0E0E] font-mono-num text-[10px] font-bold uppercase transition ${
                                isClosing
                                  ? 'bg-[#0E0E0E] text-[#FACC15]'
                                  : 'bg-[#FFFFFF] text-[#52525B] hover:bg-[#FACC15] hover:text-[#0E0E0E]'
                              } disabled:cursor-default disabled:opacity-45`}
                            >
                              CL5
                            </button>
                          )}

                          {minutesEnabled && (
                            <div className={`flex flex-1 items-center gap-2 sm:w-44 ${!(hasBench && player) ? 'pl-12 sm:pl-0' : ''}`}>
                              <input
                                type="range"
                                min={minLo}
                                max={48}
                                value={slotMin}
                                disabled={!canEdit}
                                onChange={(e) => updateLocalMinute(m, slot.slotIndex, Number(e.target.value))}
                                onPointerUp={() => commitMinutes(m, getActiveMinutes(m))}
                                onKeyUp={() => commitMinutes(m, getActiveMinutes(m))}
                                className="h-1.5 min-w-0 flex-1 cursor-pointer accent-[#FF4D00] disabled:cursor-default disabled:opacity-50"
                              />
                              <div className="w-12 shrink-0 text-right font-mono-num text-xs font-bold">
                                <span
                                  className={
                                    isHeavyFatigue
                                      ? 'text-[#B91C1C]'
                                      : isMildFatigue
                                      ? 'text-[#B45309]'
                                      : 'text-[#0E0E0E]'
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
                                    className="block text-[9px] font-semibold text-[#0E0E0E]"
                                    title="Mild fatigue above 38 min (-0.35 OVR/m)"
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

              {minutesEnabled && hasBench && totalMins !== 240 && canEdit && (
                <div className="border-t border-[#0E0E0E] bg-[#FEF08A] px-4 py-1.5 text-center text-[10px] text-[#0E0E0E]">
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
