import { copyText } from '../utils/copyText';
import { useEffect, useState } from 'react';
import { preloadDraftStart, scheduleIdlePreload } from '../utils/preloadRoutes';
import {
  Bot,
  Check,
  ChevronDown,
  Clock,
  Copy,
  Crown,
  EyeOff,
  Flame,
  HeartPulse,
  Package,
  Play,
  Plus,
  ShieldAlert,
  Swords,
  Trash2,
  Trophy,
  UserPlus,
  Users,
  Zap,
  BarChart3,
} from 'lucide-react';
import {
  DraftMode,
  MODE_META,
  POOL_LABELS,
  PoolPreset,
  RoomSettings,
  RoomState,
} from '../types';
import {
  getMaxRosterSizeForRoom,
  getMinBudgetForSettings,
  getMinPoolSizeForDraft,
} from '../../shared/roomConstraints.js';
import { useStreamerMode } from '../utils/avatarPrefs';

interface LobbyScreenProps {
  room: RoomState;
  onUpdateSettings: (patch: Partial<RoomSettings>) => void;
  onAddBot: () => void;
  onAddLocalManager: (name: string) => void;
  onRemoveManager: (managerId: string) => void;
  onRenameManager: (managerId: string, name: string) => void;
  onStart: () => void;
  error: string | null;
}

export function LobbyScreen({
  room,
  onUpdateSettings,
  onAddBot,
  onAddLocalManager,
  onRemoveManager,
  onRenameManager,
  onStart,
  error,
}: LobbyScreenProps) {
  const [newFriend, setNewFriend] = useState('');
  const [copied, setCopied] = useState<'ok' | 'blocked' | false>(false);
  const [showAdvanced, setShowAdvanced] = useState(true);
  const [showLeague, setShowLeague] = useState(() => Boolean(room.settings.leagueCode));
  const [streamerMode] = useStreamerMode();

  const s = room.settings;
  useEffect(() => scheduleIdlePreload(() => preloadDraftStart(s.mode), 800), [s.mode]);
  const isHost = room.isHost;
  const isBlindFamily = s.mode === 'blind-clue' || s.mode === 'mystery-stats';
  const supportsCustomHost =
    s.mode === 'blind-clue' ||
    s.mode === 'open-auction' ||
    s.mode === 'mystery-stats';
  const isAuctionStyle =
    s.mode === 'blind-clue' ||
    s.mode === 'open-auction' ||
    s.mode === 'team-auction' ||
    s.mode === 'draft-class-auction' ||
    s.mode === 'mystery-stats';
  const activeDrafterCount =
    room.playStyle === 'online' && s.hostMode === 'custom-host' && supportsCustomHost
      ? room.managers.filter((m) => !m.isHostSeat || m.isBot).length
      : room.managers.length;

  const effDrafters = Math.max(2, activeDrafterCount);
  const maxRosterSize = getMaxRosterSizeForRoom(s.mode, effDrafters, {
    salaryCapExclusive: Boolean(s.salaryCapExclusive),
  });
  const minBudget = getMinBudgetForSettings(s.mode, s.rosterSize, s.budgetRule);
  const minPoolNeeded = getMinPoolSizeForDraft(s.mode, effDrafters, s.rosterSize, {
    salaryCapExclusive: Boolean(s.salaryCapExclusive),
  });

  const canStart = isHost && activeDrafterCount >= 2;
  const isRemoteOrigin = !['localhost', '127.0.0.1'].includes(window.location.hostname);
  const shareBaseUrl = room.publicUrl || window.location.origin;
  const hasPublicInternetUrl = Boolean(room.publicUrl) || isRemoteOrigin;
  const inviteUrl = `${shareBaseUrl}/?room=${room.code}`;

  const copyLink = async () => {
    const ok = await copyText(inviteUrl, { maskFallback: streamerMode });
    if (!ok) {
      if (streamerMode) {
        setCopied('blocked');
        setTimeout(() => setCopied(false), 1800);
      }
      return;
    }
    setCopied('ok');
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-5 pb-28 lg:py-6 lg:pb-20">
      {/* Compact single-row Lobby Header */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[#E2DFD7] pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold uppercase text-[#141413] sm:text-3xl">
            Draft Lobby
          </h1>
          <p className="mt-2 text-xs text-[#57534E]">
            {room.playStyle === 'online' ? 'Online lobby' : 'One screen'} ·{' '}
            {isHost ? 'Pick a mode and rules below.' : `Waiting for ${room.hostName} to start.`}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden font-mono-num text-xs text-[#57534E] sm:inline">
            Code:{' '}
            <strong className="font-semibold tracking-widest text-[#141413]">
              {streamerMode ? '••••' : room.code}
            </strong>
          </span>
          <button
            type="button"
            onClick={copyLink}
            className={`flex min-h-[36px] items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-[#D6D3CB] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#141413] transition hover:border-[#141413] ${room.playStyle === 'local' || room.managers.length >= 6 ? 'min-w-[168px]' : 'min-w-[152px]'}`}
          >
            {copied === 'ok' ? <Check className="h-3.5 w-3.5 text-[#15803D]" /> : <Copy className="h-3.5 w-3.5 text-[#57534E]" />}
            {copied === 'blocked' ? 'Copy blocked' : copied === 'ok' ? 'Copied link' : room.playStyle === 'local' || room.managers.length >= 6 ? 'Copy spectator link' : 'Copy invite link'}
          </button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Mode & Rules Configurator */}
        <div className="space-y-6 lg:col-span-8">
          <section className="lobby-format">
            <p className="ledger-eyebrow">Draft format</p>
            <h2 className="font-display text-4xl font-bold">{MODE_META[s.mode].title}</h2>
            <p className="mt-2 max-w-prose text-sm text-[#514b43]">{MODE_META[s.mode].desc}</p>
            {s.mode === 'open-auction' && <p className="mt-2 text-sm text-[#514b43]">
              With $6 and two roster spots, a $5 bid leaves $1 for your last player.
            </p>}
            {isHost && (
              <label className="mt-3 flex flex-wrap items-center gap-3 text-sm font-semibold">
                Format
                <select aria-label="Draft format" className="ledger-input min-w-0 max-w-full" value={s.mode}
                  onChange={event => onUpdateSettings({ mode: event.target.value as DraftMode })}>
                  {(Object.keys(MODE_META) as DraftMode[]).map(mode => (
                    <option key={mode} value={mode}>{MODE_META[mode].title}</option>
                  ))}
                </select>
              </label>
            )}
          </section>

          {/* 2. Roster Format & Player Pool (hidden in Deep Cut Duel) */}
          {s.mode === 'deep-cut-duel' ? (
            <section className="rounded-md border border-[#D6D3CB] bg-[#FFFFFF] p-5 shadow-xs">
              <div className="mb-1.5 flex items-center gap-2 text-xs font-medium text-[#52525B]">
                <Swords className="h-3.5 w-3.5 text-[#D9480F]" /> Live Trivia Duel
              </div>
              <h2 className="font-display text-2xl font-bold uppercase text-[#141413]">
                Shotclock Duel Rules
              </h2>
              <p className="mt-2 text-sm text-[#27272A]">
                Everyone answers the same <strong>7 prompts</strong> from NBA history. No dropdown — answers stay hidden until everyone locks in.
              </p>
              <div className="mt-4 rounded-md border border-[#D6D3CB] bg-[#F4F3EE] p-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#27272A]">
                    Shot Clock Timer per Prompt
                  </span>
                  <span className="font-mono-num text-xl font-semibold text-[#141413]">
                    {s.shotClockSeconds}s
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {[15, 20, 25, 30].map((sec) => (
                    <button
                      key={sec}
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ shotClockSeconds: sec })}
                      className={`rounded-md border py-2 font-mono-num text-xs font-bold transition ${
                        s.shotClockSeconds === sec
                          ? 'border-[#141413] bg-[#FEF3C7] text-[#141413]'
                          : 'border-[#D6D3CB] bg-[#FFFFFF] text-[#52525B] hover:border-[#141413]'
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
              </div>
            </section>
          ) : (
          <>
          <details open className="lobby-rules space-y-4">
          <summary className="eb-settings-summary cursor-pointer">Draft settings</summary>
          <section className="grid gap-4 sm:grid-cols-2">
            {/* Roster Size */}
            <div className="rounded-md border border-[#D6D3CB] bg-[#FFFFFF] p-5 shadow-xs">
              <h2 className="mb-1 font-display text-xl font-bold uppercase text-[#141413]">
                1. Roster Size (5–{maxRosterSize})
              </h2>
              {maxRosterSize < 10 && (
                <p className="mb-2.5 text-[11px] font-medium text-[#52525B]">
                  {s.mode === 'salary-cap'
                    ? s.salaryCapExclusive
                      ? `Exclusive Salary Cap supports 5–${maxRosterSize}P for ${effDrafters} managers`
                      : `Salary Cap supports 5–${maxRosterSize} players`
                    : `Capped at ${maxRosterSize}P for ${effDrafters} managers so pools stay balanced`}
                </p>
              )}
              <div className={`grid grid-cols-3 gap-2 ${maxRosterSize < 10 ? '' : 'mt-2'}`}>
                {([5, 6, 7, 8, 9, 10] as const).map((val) => {
                  const bench = val - 5;
                  const sub = bench === 0 ? 'Starting 5' : `5 + ${bench} Bench`;
                  const blocked = val > maxRosterSize;
                  return (
                    <button
                      key={val}
                      disabled={!isHost || blocked}
                      title={
                        blocked
                          ? s.mode === 'salary-cap'
                            ? `Max ${maxRosterSize} players in this Salary Cap setup`
                            : `Max ${maxRosterSize} players with ${effDrafters} managers`
                          : undefined
                      }
                      onClick={() => onUpdateSettings({ rosterSize: val })}
                      className={`rounded-md border p-2.5 text-left transition ${
                        blocked
                          ? 'cursor-not-allowed border-[#D6D3CB] bg-[#E8E6DF] opacity-35'
                          : s.rosterSize === val
                          ? 'border-[#141413] bg-[#FEF3C7]'
                          : 'border-[#D6D3CB] bg-[#F4F3EE] hover:border-[#141413]'
                      }`}
                    >
                      <div
                        className={`font-display text-lg font-bold uppercase leading-tight text-[#141413] ${
                          blocked ? 'line-through' : ''
                        }`}
                      >
                        {val} Players
                      </div>
                      <div className="text-[10px] font-medium text-[#52525B]">{sub}</div>
                    </button>
                  );
                })}
              </div>

              <div className="mt-3">
                <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-[#52525B]">
                  Position Slots
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { val: 'strict' as const, label: 'PG / SG / SF / PF / C' },
                    { val: 'flex' as const, label: 'G / G / F / F / C' },
                  ].map((opt) => (
                    <button
                      key={opt.val}
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ positionMode: opt.val })}
                      className={`rounded-md border px-3 py-2 text-xs font-bold transition ${
                        s.positionMode === opt.val
                          ? 'border-[#141413] bg-[#DCFCE7] text-[#15803D]'
                          : 'border-[#D6D3CB] bg-[#F4F3EE] text-[#52525B] hover:border-[#141413]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Player Pool */}
            <div className="rounded-md border border-[#D6D3CB] bg-[#FFFFFF] p-5 shadow-xs">
              <h2 className="mb-3 font-display text-xl font-bold uppercase text-[#141413]">
                2. Player Pool
              </h2>
              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(POOL_LABELS) as PoolPreset[]).map((key) => {
                  const info = POOL_LABELS[key];
                  const active = s.poolPreset === key;
                  const count = room.poolCounts?.[key];
                  const poolTooSmall = count !== undefined && minPoolNeeded > 0 && count < minPoolNeeded;
                  return (
                    <button
                      key={key}
                      disabled={!isHost || poolTooSmall}
                      title={
                        poolTooSmall
                          ? `Need ${minPoolNeeded}+ players for ${effDrafters} teams × ${s.rosterSize}P (${count} available)`
                          : undefined
                      }
                      onClick={() => onUpdateSettings({ poolPreset: key })}
                      className={`rounded-md border p-2.5 text-left transition ${
                        poolTooSmall
                          ? 'cursor-not-allowed border-[#D6D3CB] bg-[#E8E6DF] text-[#52525B] opacity-40'
                          : active
                          ? 'border-[#141413] bg-[#FEF3C7] text-[#141413]'
                          : 'border-[#D6D3CB] bg-[#F4F3EE] text-[#27272A] hover:border-[#141413]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate text-xs font-bold">{info.label}</span>
                        {count !== undefined && (
                          <span
                            className={`shrink-0 rounded border px-1.5 py-0.5 font-mono-num text-[9px] font-semibold ${
                              poolTooSmall
                                ? 'border-[#FCA5A5] bg-[#FEE2E2] text-[#B91C1C]'
                                : 'border-[#D6D3CB] bg-[#FFFFFF] text-[#57534E]'
                            }`}
                          >
                            {count}P
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-[#52525B]">
                        {poolTooSmall ? (
                          <span className="font-semibold text-[#B91C1C]">Need {minPoolNeeded}+</span>
                        ) : (
                          info.desc
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* 3. Budget, Series & House Rules */}
          <section className="rounded-md border border-[#D6D3CB] bg-[#FFFFFF] p-5 shadow-xs">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-xl font-bold uppercase text-[#141413]">
                3. Rules &amp; Setup
              </h2>
              {isHost && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-0.5 text-[10px] font-medium uppercase tracking-wider text-[#64625D]">
                    Presets:
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        mode: 'blind-clue',
                        rosterSize: 5,
                        startingBudget: 20,
                        allowForceDump: true,
                        pureBallKnowledge: false,
                        showRatings: true,
                        showStats: true,
                        injuriesEnabled: false,
                      })
                    }
                    className="rounded-md border border-[#D6D3CB] bg-[#FAF9F6] px-2.5 py-1 text-[11px] font-medium text-[#141413] transition hover:border-[#141413]"
                  >
                    Classic Blind 5v5
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        mode: 'open-auction',
                        rosterSize: 7,
                        startingBudget: 24,
                        minutesAllocationEnabled: true,
                        allowForceDump: true,
                        pureBallKnowledge: false,
                      })
                    }
                    className="rounded-md border border-[#D6D3CB] bg-[#FAF9F6] px-2.5 py-1 text-[11px] font-medium text-[#141413] transition hover:border-[#141413]"
                  >
                    7-Man Bench
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        mode: 'open-auction',
                        rosterSize: 5,
                        startingBudget: 20,
                        pureBallKnowledge: true,
                        showRatings: false,
                        showStats: false,
                      })
                    }
                    className="rounded-md border border-[#D6D3CB] bg-[#FAF9F6] px-2.5 py-1 text-[11px] font-medium text-[#141413] transition hover:border-[#141413]"
                  >
                    Pro
                  </button>
                </div>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {/* Starting Budget */}
              {s.mode !== 'random-team-snake' && (() => {
                const recBudget = s.mode === 'salary-cap' ? s.rosterSize * 3 : 20 + (s.rosterSize - 5) * 2;
                const presets = Array.from(
                  new Set([
                    Math.max(minBudget, recBudget - (s.mode === 'salary-cap' ? 3 : 4)),
                    Math.max(minBudget, recBudget),
                    Math.max(minBudget, recBudget + (s.mode === 'salary-cap' ? 3 : 4)),
                    Math.max(minBudget, recBudget + (s.mode === 'salary-cap' ? 6 : 8)),
                  ])
                ).sort((a, b) => a - b);
                return (
                  <div className="rounded-md border border-[#D6D3CB] bg-[#F4F3EE] p-4">
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-[#27272A]">
                        {s.mode === 'salary-cap' ? 'Salary Cap Limit' : 'Starting Budget'}
                      </span>
                      <span className="font-mono-num text-xl font-semibold text-[#15803D]">
                        ${s.startingBudget}
                      </span>
                    </div>
                    <div className="mb-2 flex items-center justify-between text-[11px]">
                      <span className="text-[#52525B]">
                        Recommended for {s.rosterSize}P:{' '}
                        <strong className="font-mono-num text-[#15803D]">${recBudget}</strong>
                        {minBudget > 10 && (
                          <span className="ml-1.5 text-[10px] text-[#71717A]">(min ${minBudget})</span>
                        )}
                      </span>
                      {s.startingBudget !== recBudget && isHost && (
                        <button
                          type="button"
                          onClick={() => onUpdateSettings({ startingBudget: recBudget })}
                          className="rounded border border-[#D6D3CB] bg-[#DCFCE7] px-2 py-0.5 text-[10px] font-bold text-[#15803D] hover:bg-[#BBF7D0]"
                        >
                          Use ${recBudget}
                        </button>
                      )}
                    </div>
                    <input
                      type="range"
                      min={minBudget}
                      max={80}
                      disabled={!isHost}
                      value={Math.max(minBudget, s.startingBudget)}
                      onChange={(e) => onUpdateSettings({ startingBudget: Number(e.target.value) })}
                      className="w-full accent-emerald-400"
                    />
                    <div className="mt-2 flex gap-1.5">
                      {presets.map((v) => (
                        <button
                          key={v}
                          disabled={!isHost}
                          onClick={() => onUpdateSettings({ startingBudget: v })}
                          className={`min-h-[36px] flex-1 rounded-md border py-1.5 font-mono-num text-[11px] font-bold transition ${
                            s.startingBudget === v
                              ? 'border-[#141413] bg-[#DCFCE7] text-[#15803D]'
                              : 'border-[#D6D3CB] bg-[#FFFFFF] text-[#52525B] hover:border-[#141413]'
                          }`}
                        >
                          ${v}{v === recBudget ? '★' : ''}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {/* Shot Clock */}
              {s.mode !== 'random-team-snake' && s.mode !== 'salary-cap' && (
                <div className="rounded-md border border-[#D6D3CB] bg-[#F4F3EE] p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#27272A]">
                      Shot Clock Timer
                    </span>
                    <span className="font-mono-num text-xl font-semibold text-[#141413]">
                      {s.shotClockSeconds}s
                    </span>
                  </div>
                  <div className="mt-3 grid grid-cols-5 gap-1.5">
                    {[10, 15, 20, 25, 30].map((sec) => (
                      <button
                        key={sec}
                        disabled={!isHost}
                        onClick={() => onUpdateSettings({ shotClockSeconds: sec })}
                        className={`rounded-md border py-2 font-mono-num text-xs font-bold transition ${
                          s.shotClockSeconds === sec
                            ? 'border-[#141413] bg-[#FEF3C7] text-[#141413]'
                            : 'border-[#D6D3CB] bg-[#FFFFFF] text-[#52525B] hover:border-[#141413]'
                        }`}
                      >
                        {sec}s
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Playoff / Finals Series Format (always visible core setting) */}
              <div className="rounded-md border border-[#D6D3CB] bg-[#F4F3EE] p-4 sm:col-span-2">
                <div className="mb-2 text-xs font-bold uppercase tracking-wider text-[#27272A]">
                  Matchup Format (Finals)
                </div>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {([
                    { val: 1 as const, label: '1 Game' },
                    { val: 3 as const, label: 'Best of 3' },
                    { val: 5 as const, label: 'Best of 5' },
                    { val: 7 as const, label: 'Best of 7' },
                  ]).map((opt) => (
                    <button
                      key={opt.val}
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ seriesLength: opt.val })}
                      className={`rounded-md border py-2 text-[11px] font-bold transition ${
                        s.seriesLength === opt.val
                          ? 'border-[#141413] bg-[#FEF3C7] text-[#141413]'
                          : 'border-[#D6D3CB] bg-[#FFFFFF] text-[#52525B] hover:border-[#141413]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Collapsible Advanced Rules */}
            <div className="mt-4 overflow-hidden rounded-md border border-[#D6D3CB] bg-[#FAF9F6]">
              <button
                type="button"
                aria-expanded={showAdvanced}
                onClick={() => setShowAdvanced((v) => !v)}
                className="flex min-h-[42px] w-full items-center justify-between gap-2 px-4 py-2.5 text-left transition hover:bg-[#F4F3EE]"
              >
                <div className="min-w-0">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#141413]">
                    Advanced Rules
                  </span>
                  <span className="ml-2 truncate text-[11px] text-[#57534E]">
                    {[
                      isAuctionStyle && s.allowForceDump && 'Pay to Force',
                      s.pureBallKnowledge && 'Pro Mode',
                      s.showRatings !== false ? 'Ratings' : null,
                      s.showStats !== false ? 'Stats' : null,
                      s.oopPenaltyEnabled && 'Out-of-position -3',
                      s.minutesAllocationEnabled !== false && 'Minutes',
                      s.injuriesEnabled && 'Injuries',
                      s.powerUpsEnabled && 'Power-Ups',
                      s.packageDealsEnabled && 'Packages',
                      s.salaryCapExclusive && 'Exclusive Cap',
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'Standard'}
                  </span>
                </div>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-[#57534E] transition-transform ${
                    showAdvanced ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {showAdvanced && (
                <div className="grid gap-3 border-t border-[#E6E4DC] bg-[#FFFFFF] p-4 sm:grid-cols-2">
              {/* Spend to $0 vs $1 reserve */}
              {s.mode !== 'random-team-snake' && s.mode !== 'salary-cap' && (
                <div className="rounded-md border border-[#D6D3CB] bg-[#F4F3EE] p-4">
                  <div className="mb-2 text-xs font-bold uppercase tracking-wider text-[#27272A]">
                    Low-Cash Rule
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ budgetRule: 'shorts-zero' })}
                      className={`rounded-md border p-2.5 text-left transition ${
                        s.budgetRule === 'shorts-zero'
                          ? 'border-[#141413] bg-[#DCFCE7]'
                          : 'border-[#D6D3CB] bg-[#FFFFFF] text-[#52525B]'
                      }`}
                    >
                      <div className="text-xs font-bold text-[#141413]">Spend to $0</div>
                      <div className="text-[10px] text-[#52525B]">Leftover deals fill empty spots</div>
                    </button>
                    <button
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ budgetRule: 'reserve-one' })}
                      className={`rounded-md border p-2.5 text-left transition ${
                        s.budgetRule === 'reserve-one'
                          ? 'border-[#141413] bg-[#FEF3C7]'
                          : 'border-[#D6D3CB] bg-[#FFFFFF] text-[#52525B]'
                      }`}
                    >
                      <div className="text-xs font-bold text-[#141413]">$1 Reserve</div>
                      <div className="text-[10px] text-[#52525B]">Keep $1 per open spot</div>
                    </button>
                  </div>
                </div>
              )}

              {/* Exclusive-Pick Snake Salary Cap Toggle */}
              {s.mode === 'salary-cap' && (
                <button
                  disabled={!isHost}
                  onClick={() => onUpdateSettings({ salaryCapExclusive: !s.salaryCapExclusive })}
                  className={`flex items-start justify-between gap-3 rounded-md border p-4 text-left transition ${
                    s.salaryCapExclusive
                      ? 'border-[#141413] bg-[#FEF3C7]'
                      : 'border-[#D6D3CB] bg-[#F4F3EE]'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#141413]">
                      Exclusive-Pick Snake Draft
                    </div>
                    <p className="mt-1 text-[11px] leading-snug text-[#27272A]">
                      Take turns drafting off the shared board — once picked, nobody else can take that player!
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase ${
                      s.salaryCapExclusive ? 'bg-[#141413] text-[#FDE68A]' : 'bg-[#E8E6DF] text-[#52525B]'
                    }`}
                  >
                    {s.salaryCapExclusive ? 'ON' : 'OFF'}
                  </span>
                </button>
              )}

              {/* NEW: Pay to Give Opponent the Player */}
              {isAuctionStyle && (
                <button
                  disabled={!isHost}
                  onClick={() => onUpdateSettings({ allowForceDump: !s.allowForceDump })}
                  className={`flex items-start justify-between gap-3 rounded-md border p-4 text-left transition ${
                    s.allowForceDump
                      ? 'border-[#B91C1C]/40 bg-[#FEF2F2]'
                      : 'border-[#D6D3CB] bg-[#F4F3EE]'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#141413]">
                      <Flame className={`h-4 w-4 ${s.allowForceDump ? 'text-[#B91C1C]' : 'text-[#52525B]'}`} />
                      Pay to Force on Opponent
                    </div>
                    <p className="mt-1 text-[11px] leading-snug text-[#27272A]">
                      Spend cash to dump a bad/trap player onto an opponent’s open roster spot!
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase ${
                      s.allowForceDump
                        ? 'bg-[#B91C1C] text-white'
                        : 'bg-[#E8E6DF] text-[#52525B]'
                    }`}
                  >
                    {s.allowForceDump ? 'ON' : 'OFF'}
                  </span>
                </button>
              )}

              {/* 1-Per-Game Power-Ups */}
              {s.mode !== 'salary-cap' && s.mode !== 'random-team-snake' && (
                <button
                  disabled={!isHost}
                  onClick={() => onUpdateSettings({ powerUpsEnabled: !s.powerUpsEnabled })}
                  className={`flex items-start justify-between gap-3 rounded-md border p-4 text-left transition ${
                    s.powerUpsEnabled
                      ? 'border-[#141413] bg-[#FEF3C7]'
                      : 'border-[#D6D3CB] bg-[#F4F3EE]'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#141413]">
                      <Zap className={`h-4 w-4 ${s.powerUpsEnabled ? 'text-[#141413]' : 'text-[#52525B]'}`} />
                      1-Per-Game Power-Ups
                    </div>
                    <p className="mt-1 text-[11px] text-[#27272A]">
                      Each GM gets 1 Re-Spin, Freeze (6s), or Blind Swap!
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase ${
                      s.powerUpsEnabled ? 'bg-[#141413] text-white' : 'bg-[#E8E6DF] text-[#52525B]'
                    }`}
                  >
                    {s.powerUpsEnabled ? 'ON' : 'OFF'}
                  </span>
                </button>
              )}

              {/* Package Deal Lots */}
              {(s.mode === 'open-auction' || s.mode === 'blind-clue') && (
                <button
                  disabled={!isHost}
                  onClick={() => onUpdateSettings({ packageDealsEnabled: !s.packageDealsEnabled })}
                  className={`flex items-start justify-between gap-3 rounded-md border p-4 text-left transition ${
                    s.packageDealsEnabled
                      ? 'border-[#141413] bg-[#FEF3C7]'
                      : 'border-[#D6D3CB] bg-[#F4F3EE]'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#141413]">
                      <Package className={`h-4 w-4 ${s.packageDealsEnabled ? 'text-[#141413]' : 'text-[#52525B]'}`} />
                      Package Deal Lots
                    </div>
                    <p className="mt-1 text-[11px] text-[#27272A]">
                      Random 2-player bundles (Star + Trap) filling 2 spots at once!
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase ${
                      s.packageDealsEnabled ? 'bg-[#FEF3C7] text-[#141413]' : 'bg-[#E8E6DF] text-[#52525B]'
                    }`}
                  >
                    {s.packageDealsEnabled ? 'ON' : 'OFF'}
                  </span>
                </button>
              )}

              {/* Pro Mode */}
              <button
                type="button"
                aria-pressed={Boolean(s.pureBallKnowledge)}
                disabled={!isHost}
                onClick={() => onUpdateSettings({ pureBallKnowledge: !s.pureBallKnowledge })}
                className={`flex items-start justify-between gap-3 rounded-md border p-4 text-left transition sm:col-span-2 ${
                  s.pureBallKnowledge
                    ? 'border-[#141413] bg-[#141413] text-[#F7F6F2]'
                    : 'border-[#D6D3CB] bg-[#F4F3EE] text-[#141413]'
                }`}
              >
                <div>
                  <div className={`flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider ${s.pureBallKnowledge ? 'text-[#FDE68A]' : 'text-[#141413]'}`}>
                    <EyeOff className="h-4 w-4" />
                    Pro Mode
                  </div>
                  <p className={`mt-1 text-[11px] leading-snug ${s.pureBallKnowledge ? 'text-[#D6D3CB]' : 'text-[#52525B]'}`}>
                    Hides OVR, tiers, stats, and archetypes until the draft ends.
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase ${
                    s.pureBallKnowledge ? 'bg-[#FEF3C7] text-[#141413]' : 'bg-[#E8E6DF] text-[#52525B]'
                  }`}
                >
                  {s.pureBallKnowledge ? 'ON' : 'OFF'}
                </span>
              </button>

              {/* Peak vs. Washed Season Cards */}
              {s.poolPreset !== 'current' && (
                <button
                  disabled={!isHost}
                  onClick={() => onUpdateSettings({ seasonVariantsEnabled: !s.seasonVariantsEnabled })}
                  className={`flex items-start justify-between gap-3 rounded-md border p-4 text-left transition ${
                    s.seasonVariantsEnabled
                      ? 'border-[#141413] bg-[#FEF3C7]'
                      : 'border-[#D6D3CB] bg-[#F4F3EE]'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#141413]">
                      Peak vs. Washed Season Cards
                    </div>
                    <p className="mt-1 text-[11px] text-[#27272A]">
                      Mixes specific seasons (like 2017 OKC vs. 2022 LAL Westbrook).
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase ${
                      s.seasonVariantsEnabled ? 'bg-[#141413] text-[#FDE68A]' : 'bg-[#E8E6DF] text-[#52525B]'
                    }`}
                  >
                    {s.seasonVariantsEnabled ? 'ON' : 'OFF'}
                  </span>
                </button>
              )}

              {/* Show Tiers & OVR */}
              <button
                disabled={!isHost}
                onClick={() => onUpdateSettings({ showRatings: s.showRatings === false })}
                className={`flex items-start justify-between gap-3 rounded-md border p-4 text-left transition ${
                  s.showRatings !== false
                    ? 'border-[#141413] bg-[#DCFCE7]'
                    : 'border-[#D6D3CB] bg-[#F4F3EE]'
                }`}
              >
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#141413]">
                    <BarChart3 className={`h-4 w-4 ${s.showRatings !== false ? 'text-[#15803D]' : 'text-[#52525B]'}`} />
                    Show Tiers &amp; OVR
                  </div>
                  <p className="mt-1 text-[11px] text-[#52525B]">
                    Hide tier badges and OVR ratings during the draft.
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase ${
                    s.showRatings !== false ? 'bg-[#16A34A] text-white' : 'bg-[#E8E6DF] text-[#52525B]'
                  }`}
                >
                  {s.showRatings !== false ? 'ON' : 'OFF'}
                </span>
              </button>

              {/* Show Player Stats */}
              <button
                disabled={!isHost}
                onClick={() => onUpdateSettings({ showStats: s.showStats === false })}
                className={`flex items-start justify-between gap-3 rounded-md border p-4 text-left transition ${
                  s.showStats !== false
                    ? 'border-[#141413] bg-[#FEF3C7]'
                    : 'border-[#D6D3CB] bg-[#F4F3EE]'
                }`}
              >
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#141413]">
                    <EyeOff className={`h-4 w-4 ${s.showStats !== false ? 'text-[#141413]' : 'text-[#52525B]'}`} />
                    Show Player Stats
                  </div>
                  <p className="mt-1 text-[11px] text-[#52525B]">
                    Hide PPG, RPG, APG, and accolades during the draft.
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase ${
                    s.showStats !== false ? 'bg-[#141413] text-white' : 'bg-[#E8E6DF] text-[#52525B]'
                  }`}
                >
                  {s.showStats !== false ? 'ON' : 'OFF'}
                </span>
              </button>

              {/* OOP Penalty */}
              <button
                disabled={!isHost}
                onClick={() => onUpdateSettings({ oopPenaltyEnabled: !s.oopPenaltyEnabled })}
                className={`flex items-start justify-between gap-3 rounded-md border p-4 text-left transition ${
                  s.oopPenaltyEnabled
                    ? 'border-[#141413] bg-[#FEF3C7]'
                    : 'border-[#D6D3CB] bg-[#F4F3EE]'
                }`}
              >
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#141413]">
                    <ShieldAlert className={`h-4 w-4 ${s.oopPenaltyEnabled ? 'text-[#141413]' : 'text-[#52525B]'}`} />
                    Out-of-Position Penalty
                  </div>
                  <p className="mt-1 text-[11px] text-[#52525B]">
                    Playing a PG at Center costs -3 OVR (can swap slots anytime).
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase ${
                    s.oopPenaltyEnabled ? 'bg-[#FEF3C7] text-[#141413]' : 'bg-[#E8E6DF] text-[#52525B]'
                  }`}
                >
                  {s.oopPenaltyEnabled ? 'ON' : 'OFF'}
                </span>
              </button>

              {/* Minutes Allocation Toggle */}
              <button
                disabled={!isHost}
                onClick={() => onUpdateSettings({ minutesAllocationEnabled: s.minutesAllocationEnabled === false })}
                className={`flex items-start justify-between gap-3 rounded-md border p-4 text-left transition ${
                  s.minutesAllocationEnabled !== false
                    ? 'border-[#141413] bg-[#FEF3C7]'
                    : 'border-[#D6D3CB] bg-[#F4F3EE]'
                }`}
              >
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#141413]">
                    <Clock className={`h-4 w-4 ${s.minutesAllocationEnabled !== false ? 'text-[#D9480F]' : 'text-[#52525B]'}`} />
                    Minutes Allocation
                  </div>
                  <p className="mt-1 text-[11px] text-[#52525B]">
                    ON lets you edit rotation minutes (heavy load &gt;38m adds fatigue). OFF uses balanced auto-rotations.
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase ${
                    s.minutesAllocationEnabled !== false ? 'bg-[#D9480F] text-white' : 'bg-[#E8E6DF] text-[#52525B]'
                  }`}
                >
                  {s.minutesAllocationEnabled !== false ? 'ON' : 'OFF'}
                </span>
              </button>

              {/* Injury Simulation (Opt-In) */}
              <button
                disabled={!isHost}
                onClick={() => onUpdateSettings({ injuriesEnabled: !s.injuriesEnabled })}
                className={`flex items-start justify-between gap-3 rounded-md border p-4 text-left transition ${
                  s.injuriesEnabled
                    ? 'border-[#141413] bg-[#FEE2E2]'
                    : 'border-[#D6D3CB] bg-[#F4F3EE]'
                }`}
              >
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#141413]">
                    <HeartPulse className={`h-4 w-4 ${s.injuriesEnabled ? 'text-[#B91C1C]' : 'text-[#52525B]'}`} />
                    Injury Simulation
                  </div>
                  <p className="mt-1 text-[11px] text-[#52525B]">
                    Players can suffer mid-game or series injuries based on durability &amp; heavy minutes (&gt;42m).
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase ${
                    s.injuriesEnabled ? 'bg-[#B91C1C] text-white' : 'bg-[#E8E6DF] text-[#52525B]'
                  }`}
                >
                  {s.injuriesEnabled ? 'ON' : 'OFF'}
                </span>
              </button>

              {/* Auctioneer Mode (Online) */}
              {room.playStyle === 'online' && supportsCustomHost && (
                <div className="rounded-md border border-[#D6D3CB] bg-[#F4F3EE] p-4">
                  <div className="mb-2 text-xs font-bold uppercase tracking-wider text-[#27272A]">
                    Auctioneer
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ hostMode: 'auto' })}
                      className={`rounded-md border px-2.5 py-2 text-xs font-bold ${
                        s.hostMode === 'auto'
                          ? 'border-[#141413] bg-[#DCFCE7] text-[#15803D]'
                          : 'border-[#D6D3CB] bg-[#FFFFFF] text-[#52525B]'
                      }`}
                    >
                      Auto (All Play)
                    </button>
                    <button
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ hostMode: 'custom-host' })}
                      className={`rounded-md border px-2.5 py-2 text-xs font-bold ${
                        s.hostMode === 'custom-host'
                          ? 'border-[#141413] bg-[#FEF3C7] text-[#141413]'
                          : 'border-[#D6D3CB] bg-[#FFFFFF] text-[#52525B]'
                      }`}
                    >
                      Human Host + Clues
                    </button>
                  </div>
                </div>
              )}
                </div>
              )}
            </div>
          </section>
          </details>
          </>
          )}
        </div>

        {/* Right: Managers Panel & Tip Off */}
        <div className="lg:col-span-4">
          <div className="lobby-seats sticky top-20 p-4">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h2 className="font-display text-xl font-bold uppercase text-[#141413] sm:text-2xl">
                Seats ({room.managers.length}/6)
              </h2>
              {room.managers.length < 2 && <span className="text-xs">Add one opponent</span>}
            </div>

            <div className="space-y-2.5">
              {room.managers.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-2 border-b border-[#D6D3CB] py-2.5"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-sm font-bold ${
                        m.isBot
                          ? 'bg-[#FEF3C7] text-[#141413]'
                          : m.isHostSeat
                          ? 'bg-[#FEF3C7] text-[#141413]'
                          : 'bg-[#DCFCE7] text-[#15803D]'
                      }`}
                    >
                      {m.isBot ? <Bot className="h-4 w-4" /> : m.isHostSeat ? <Crown className="h-4 w-4" /> : m.name[0]?.toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      {room.playStyle === 'local' && isHost && !m.isBot ? (
                        <input
                          type="text"
                          maxLength={20}
                          value={m.name}
                          onChange={(e) => onRenameManager(m.id, e.target.value)}
                          className="w-full rounded-md border border-transparent bg-transparent px-1 py-0.5 text-sm font-bold text-[#141413] hover:border-[#141413] focus:border-[#D9480F] focus:bg-[#F4F3EE] focus:outline-none"
                        />
                      ) : (
                        <div className="truncate text-sm font-bold text-[#141413]">
                          {m.name}{' '}
                          {m.isYou && room.playStyle === 'online' && (
                            <span className="text-[10px] font-bold uppercase text-[#141413]">(You)</span>
                          )}
                        </div>
                      )}
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[#52525B]">
                        {m.isBot
                          ? `CPU • ${m.botPersonality}`
                          : m.isHostSeat && s.hostMode === 'custom-host' && room.playStyle === 'online' && supportsCustomHost
                          ? 'Auctioneer / Host'
                          : m.isHostSeat
                          ? 'Room Host'
                          : room.playStyle === 'local'
                          ? 'Local GM'
                          : m.connected
                          ? 'Ready'
                          : 'Reconnecting...'}
                      </div>
                    </div>
                  </div>

                  {isHost && (room.playStyle === 'local' || m.isBot || !m.isHostSeat) && room.managers.length > 1 && (
                    <button
                      onClick={() => onRemoveManager(m.id)}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-[#52525B] transition hover:bg-[#FEE2E2] hover:text-[#B91C1C]"
                      title="Remove manager"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            {/* Add Local Friend */}
            {room.playStyle === 'local' && isHost && room.managers.length < 6 && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  onAddLocalManager(newFriend.trim() || `Player ${room.managers.length + 1}`);
                  setNewFriend('');
                }}
                className="mt-3 flex gap-2"
              >
                <input
                  type="text"
                  maxLength={20}
                  value={newFriend}
                  onChange={(e) => setNewFriend(e.target.value)}
                  placeholder="Add friend name..."
                  className="min-w-0 flex-1 rounded-md border border-[#D6D3CB] bg-[#F4F3EE] px-3 py-2 text-sm text-[#141413] placeholder:text-[#71717A] focus:border-emerald-400 focus:outline-none"
                />
                <button
                  type="submit"
                  className="flex shrink-0 items-center gap-1 rounded-md bg-[#DCFCE7] px-3 py-2 text-xs font-bold text-[#15803D] transition hover:bg-[#BBF7D0]"
                >
                  <UserPlus className="h-4 w-4" /> Add
                </button>
              </form>
            )}

            {/* Add CPU Bot */}
            {isHost && room.managers.length < 6 && (
              <button
                onClick={onAddBot}
                className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-md border border-[#D6D3CB] bg-[#FAF9F6] py-2.5 text-xs font-medium text-[#141413] transition hover:border-[#141413] hover:bg-[#F4F3EE]"
              >
                <Plus className="h-3.5 w-3.5" /> Add CPU bot
              </button>
            )}

            <div className="mt-2 min-h-[34px]">
              {error && (
                <div className="rounded-md border border-[#D6D3CB] bg-[#FEE2E2] px-3 py-2 text-xs font-medium text-[#B91C1C]">
                  {error}
                </div>
              )}
            </div>

            {/* Tip Off CTA */}
            {isHost ? (
              <button
                disabled={!canStart}
                onPointerEnter={() => preloadDraftStart(s.mode)}
                onFocus={() => preloadDraftStart(s.mode)}
                onClick={onStart}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-md border border-[#B83B0B] bg-[#D9480F] py-3.5 font-display text-xl font-bold uppercase tracking-wide text-white transition hover:bg-[#B83B0B] disabled:cursor-not-allowed disabled:bg-[#D6D3CB] disabled:text-[#52525B]"
              >
                <Play className="h-6 w-6 fill-current" />
                {s.mode === 'deep-cut-duel' ? 'Tip Off Duel' : 'Start draft'}
              </button>
            ) : (
              <div className="mt-2 rounded-md border border-[#D6D3CB] bg-[#F4F3EE] p-4 text-center text-sm font-semibold text-[#27272A]">
                Waiting for host to start the draft...
              </div>
            )}

            {/* Optional Friend League Code (collapsed unless set) */}
            <div className="mt-4 border-t border-[#E6E4DC] pt-3">
              {!showLeague && !s.leagueCode ? (
                <button
                  type="button"
                  onClick={() => setShowLeague(true)}
                  className="text-xs font-medium text-[#57534E] transition hover:text-[#141413]"
                >
                  + Friend league code (optional)
                </button>
              ) : (
                <div className="rounded-md border border-[#D6D3CB] bg-[#F4F3EE] p-3">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="text-[11px] font-medium text-[#57534E]">
                      Friend league code
                    </span>
                    {!s.leagueCode && (
                      <button
                        type="button"
                        onClick={() => setShowLeague(false)}
                        className="text-[10px] text-[#64625D] hover:text-[#141413]"
                      >
                        Hide
                      </button>
                    )}
                  </div>
                  <input
                    aria-label="Friend league code"
                    type="text"
                    maxLength={10}
                    disabled={!isHost}
                    value={s.leagueCode || ''}
                    onChange={(e) =>
                      onUpdateSettings({
                        leagueCode: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''),
                      })
                    }
                    placeholder="Optional (e.g. SQUAD26)"
                    className="min-h-[36px] w-full rounded-md border border-[#D6D3CB] bg-[#FFFFFF] px-2.5 py-1.5 font-mono-num text-xs font-semibold uppercase tracking-widest text-[#141413] placeholder:font-sans placeholder:font-normal placeholder:tracking-normal placeholder:text-[#8C887E] focus:border-[#141413] focus:outline-none disabled:opacity-60"
                  />
                  {room.leagueStandings && room.leagueStandings.length > 0 && (
                    <div className="mt-2.5 space-y-1 border-t border-[#E6E4DC] pt-2">
                      <div className="font-mono-num text-[9px] font-semibold uppercase text-[#57534E]">
                        Standings ({s.leagueCode})
                      </div>
                      {room.leagueStandings.slice(0, 6).map((st, idx) => (
                        <div key={st.playerKey} className="flex items-center justify-between rounded bg-[#FFFFFF] px-2 py-1 text-[11px]">
                          <span className="font-medium text-[#141413]">
                            #{idx + 1} {st.name}
                          </span>
                          <span className="font-mono-num text-[10px] text-[#57534E]">
                            {st.titles}W / {st.draftsPlayed}G
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Session Leaderboard (persists across rematches!) */}
            {room.sessionLeaderboard && room.sessionLeaderboard.length > 0 && (
              <div className="mt-5 rounded-md border border-[#D6D3CB] bg-[#F4F3EE] p-3.5">
                <div className="mb-2 flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#141413]">
                  <Trophy className="h-3.5 w-3.5" />
                  Room Leaderboard
                </div>
                <div className="space-y-1.5">
                  {room.sessionLeaderboard.map((entry, idx) => (
                    <div
                      key={`${entry.name}-${idx}`}
                      className="flex items-center justify-between rounded-md bg-[#FFFFFF] px-2.5 py-1.5 text-xs"
                    >
                      <span className="flex items-center gap-1.5 font-semibold text-[#141413]">
                        {idx === 0 && <Crown className="h-3 w-3 text-[#141413]" />}
                        {entry.name}
                      </span>
                      <span className="font-mono-num text-[11px] font-bold text-[#141413]">
                        {entry.titles}W{s.showRatings !== false ? ` • Best ${entry.bestTeamOvr}` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Sticky Bottom Tip-Off Bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-3 border-t border-[#E6E4DC] bg-[#FFFFFF] px-3 py-2.5 shadow-[0_-2px_10px_rgba(20,20,19,0.08)] lg:hidden">
        <div className="min-w-0 font-mono-num text-[11px] font-bold uppercase text-[#141413]">
          <div className="truncate">
            {activeDrafterCount}/6 GMs •{' '}
            {s.mode === 'deep-cut-duel' ? '7 Prompts' : `${s.rosterSize}P • $${s.startingBudget}`}
          </div>
          <div className="truncate text-[10px] font-medium text-[#52525B]">
            {MODE_META[s.mode].short}
          </div>
        </div>
        {isHost ? (
          <button
            type="button"
            disabled={!canStart}
            onPointerEnter={() => preloadDraftStart(s.mode)}
            onFocus={() => preloadDraftStart(s.mode)}
            onClick={onStart}
            className="zine-btn flex min-h-[40px] shrink-0 items-center gap-1.5 bg-[#D9480F] px-4 py-2 font-display text-sm font-bold uppercase tracking-wide text-white disabled:cursor-not-allowed disabled:bg-[#D6D3CB] disabled:text-[#52525B]"
          >
            <Play className="h-4 w-4 fill-current" />
            {s.mode === 'deep-cut-duel' ? 'Tip Off' : 'Start draft'}
          </button>
        ) : (
          <span className="shrink-0 border border-[#D6D3CB] bg-[#FFFFFF] px-3 py-2 font-mono-num text-[10px] font-bold uppercase text-[#52525B]">
            Waiting...
          </span>
        )}
      </div>
    </div>
  );
}
