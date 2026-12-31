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
  Eye,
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
  Zap,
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
import { CONTAINER } from '../utils/layout';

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
  const shareBaseUrl = room.publicUrl || window.location.origin;
  const inviteUrl = `${shareBaseUrl}/?room=${room.code}`;
  const isSpectatorInvite = room.playStyle === 'local' || room.managers.length >= 6;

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

  const visibleModes = (Object.keys(MODE_META) as DraftMode[]).filter(
    (mode) => mode !== 'deep-cut-duel'
  );

  const activeAdvancedTags = [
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
    s.mode === 'sealed-bid' && s.allowSealedTableTalk && 'Table Talk',
    room.playStyle === 'online' && s.allowSpectatorChat && 'Spectator Chat',
  ].filter(Boolean) as string[];

  const summaryItems: string[] = [
    MODE_META[s.mode].short,
    s.mode === 'deep-cut-duel'
      ? `7 Prompts · ${s.shotClockSeconds}s`
      : `${s.rosterSize}P ${s.positionMode === 'flex' ? 'Flex' : 'PG–C'}`,
  ];
  if (s.mode !== 'deep-cut-duel') {
    if (s.mode !== 'random-team-snake') {
      summaryItems.push(`$${s.startingBudget} ${s.mode === 'salary-cap' ? 'Cap' : 'Budget'}`);
    }
    summaryItems.push(POOL_LABELS[s.poolPreset].label);
    summaryItems.push(s.seriesLength === 1 ? '1 Game' : `Bo${s.seriesLength}`);
    if (s.mode !== 'random-team-snake' && s.mode !== 'salary-cap') {
      summaryItems.push(s.budgetRule === 'reserve-one' ? '$1 Reserve' : 'Spend to $0');
    }
    if (s.pureBallKnowledge) summaryItems.push('Pro');
    if (isAuctionStyle && s.allowForceDump) summaryItems.push('Force On');
  }

  return (
    <div className={`${CONTAINER} py-5 pb-28 lg:py-6 lg:pb-20`}>
      {/* Compact single-row Lobby Header (room code badge lives in navbar — no duplication) */}
      <div
        className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b pb-4"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div>
          <h1
            className="font-display text-2xl font-bold uppercase sm:text-3xl"
            style={{ color: 'var(--text-primary)' }}
          >
            Draft Lobby
          </h1>
          <p className="mt-1.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
            {room.playStyle === 'online' ? 'Online lobby' : 'One screen'} ·{' '}
            {isHost ? 'Pick a mode and rules below.' : `Waiting for ${room.hostName} to start.`}
          </p>
        </div>

        <button
          type="button"
          onClick={copyLink}
          className={`hd-btn-secondary flex min-h-[38px] items-center justify-center gap-1.5 whitespace-nowrap px-3.5 py-1.5 text-xs font-medium ${
            isSpectatorInvite ? 'min-w-[168px]' : 'min-w-[152px]'
          }`}
        >
          {copied === 'ok' ? (
            <Check className="hd-accent-text h-3.5 w-3.5" />
          ) : (
            <Copy className="h-3.5 w-3.5" style={{ color: 'var(--text-secondary)' }} />
          )}
          {copied === 'blocked'
            ? 'Copy blocked'
            : copied === 'ok'
              ? 'Copied link'
              : isSpectatorInvite
                ? 'Copy spectator link'
                : 'Copy invite link'}
        </button>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Mode & Rules Configurator */}
        <div className="space-y-5 lg:col-span-8">
          <section className="lobby-format">
            <p className="ledger-eyebrow">Draft format</p>
            <h2
              className="mt-1 font-display text-3xl font-bold uppercase sm:text-4xl"
              style={{ color: 'var(--text-primary)' }}
            >
              {MODE_META[s.mode].title}
            </h2>
            <p
              className="mt-2 max-w-prose text-sm leading-relaxed"
              style={{ color: 'var(--text-secondary)' }}
            >
              {MODE_META[s.mode].desc}
            </p>
            {s.mode === 'open-auction' && (
              <p
                className="mt-2 max-w-prose text-sm leading-relaxed"
                style={{ color: 'var(--text-secondary)' }}
              >
                {s.budgetRule === 'reserve-one'
                  ? 'With $6 and two roster spots, a $5 bid leaves $1 for your last player.'
                  : 'No $1 reserve — you can spend down to $0, and leftover deals fill any open spots.'}
              </p>
            )}
            {isHost && (
              <label
                className="mt-4 flex flex-wrap items-center gap-3 text-sm font-semibold"
                style={{ color: 'var(--text-primary)' }}
              >
                Format
                <select
                  aria-label="Draft format"
                  className="ledger-input hd-input min-w-0 max-w-full px-3 py-2 text-sm font-medium"
                  value={s.mode}
                  onChange={(event) =>
                    onUpdateSettings({ mode: event.target.value as DraftMode })
                  }
                >
                  {visibleModes.map((mode) => (
                    <option key={mode} value={mode}>
                      {MODE_META[mode].title}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </section>

          {s.mode === 'deep-cut-duel' ? (
            <section className="hd-lobby-card p-5">
              <div
                className="mb-1.5 flex items-center gap-2 text-xs font-medium"
                style={{ color: 'var(--text-secondary)' }}
              >
                <Swords className="hd-accent-text h-3.5 w-3.5" /> Live Trivia Duel
              </div>
              <h2
                className="font-display text-2xl font-bold uppercase"
                style={{ color: 'var(--text-primary)' }}
              >
                Trivia Duel Rules
              </h2>
              <p className="mt-2 text-sm" style={{ color: 'var(--text-secondary)' }}>
                Everyone answers the same{' '}
                <strong style={{ color: 'var(--text-primary)' }}>7 prompts</strong> from NBA
                history. No dropdown — answers stay hidden until everyone locks in.
              </p>
              <div className="hd-lobby-subcard mt-4 p-4">
                <div className="mb-2 flex items-center justify-between">
                  <span
                    className="text-xs font-bold uppercase tracking-wider"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Timer per Prompt
                  </span>
                  <span
                    className="font-mono-num text-xl font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {s.shotClockSeconds}s
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {[15, 20, 25, 30].map((sec) => {
                    const active = s.shotClockSeconds === sec;
                    return (
                      <button
                        key={sec}
                        type="button"
                        disabled={!isHost}
                        data-active={active}
                        onClick={() => onUpdateSettings({ shotClockSeconds: sec })}
                        className="hd-option-btn py-2 font-mono-num text-xs font-bold"
                      >
                        {sec}s
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>
          ) : (
            <details open className="lobby-rules space-y-4">
              <summary className="eb-settings-summary cursor-pointer">Draft settings</summary>

              {/* Presets moved to top of Draft Settings */}
              {isHost && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span
                    className="mr-0.5 font-mono-num text-[10.5px] font-semibold uppercase tracking-wider"
                    style={{ color: 'var(--text-tertiary)' }}
                  >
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
                    className="hd-preset-btn min-h-[32px] px-3 py-1 text-[11.5px] font-medium"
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
                    className="hd-preset-btn min-h-[32px] px-3 py-1 text-[11.5px] font-medium"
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
                    className="hd-preset-btn min-h-[32px] px-3 py-1 text-[11.5px] font-medium"
                  >
                    Pro
                  </button>
                </div>
              )}

              {/* Balanced 2-column core settings grid:
                  Left column stacks 1. Roster Size + Budget/Shot Clock/Matchup Format
                  Right column holds 2. Player Pool — eliminating empty vertical void */}
              <section className="grid items-start gap-4 lg:grid-cols-2">
                {/* Left Column */}
                <div className="space-y-4">
                  {/* 1. Roster Size */}
                  <div className="hd-lobby-card p-5">
                    <h2
                      className="mb-1 font-display text-xl font-bold uppercase"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      1. Roster Size (5–{maxRosterSize})
                    </h2>
                    {maxRosterSize < 10 && (
                      <p
                        className="mb-2.5 text-[11px] font-medium"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {s.mode === 'salary-cap'
                          ? s.salaryCapExclusive
                            ? `Exclusive Salary Cap supports 5–${maxRosterSize}P for ${effDrafters} managers`
                            : `Salary Cap supports 5–${maxRosterSize} players`
                          : `Capped at ${maxRosterSize}P for ${effDrafters} managers so pools stay balanced`}
                      </p>
                    )}
                    <div className={`grid grid-cols-3 gap-2 ${maxRosterSize < 10 ? '' : 'mt-2.5'}`}>
                      {([5, 6, 7, 8, 9, 10] as const).map((val) => {
                        const bench = val - 5;
                        const sub = bench === 0 ? 'Starting 5' : `5 + ${bench} Bench`;
                        const blocked = val > maxRosterSize;
                        const active = !blocked && s.rosterSize === val;
                        return (
                          <button
                            key={val}
                            type="button"
                            disabled={!isHost || blocked}
                            data-active={active}
                            title={
                              blocked
                                ? s.mode === 'salary-cap'
                                  ? `Max ${maxRosterSize} players in this Salary Cap setup`
                                  : `Max ${maxRosterSize} players with ${effDrafters} managers`
                                : undefined
                            }
                            onClick={() => onUpdateSettings({ rosterSize: val })}
                            className="hd-option-btn p-2.5 text-left"
                          >
                            <div
                              className={`font-display text-lg font-bold uppercase leading-tight ${
                                blocked ? 'line-through' : ''
                              }`}
                              style={{ color: active ? 'var(--accent-court)' : 'var(--text-primary)' }}
                            >
                              {val} Players
                            </div>
                            <div
                              className="text-[10px] font-medium"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              {sub}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <div className="mt-4">
                      <div
                        className="mb-1.5 text-[11px] font-bold uppercase tracking-wider"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        Position Slots
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {[
                          { val: 'strict' as const, label: 'PG / SG / SF / PF / C' },
                          { val: 'flex' as const, label: 'G / G / F / F / C' },
                        ].map((opt) => {
                          const active = s.positionMode === opt.val;
                          return (
                            <button
                              key={opt.val}
                              type="button"
                              disabled={!isHost}
                              data-active={active}
                              onClick={() => onUpdateSettings({ positionMode: opt.val })}
                              className="hd-option-btn px-3 py-2 text-xs font-bold"
                              style={active ? { color: 'var(--accent-court)' } : undefined}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Starting Budget, Shot Clock & Matchup Format stacked directly beneath Roster Size */}
                  <div className="hd-lobby-card space-y-4 p-5">
                    {s.mode !== 'random-team-snake' &&
                      (() => {
                        const recBudget =
                          s.mode === 'salary-cap'
                            ? s.rosterSize * 3
                            : 20 + (s.rosterSize - 5) * 2;
                        const presets = Array.from(
                          new Set([
                            Math.max(
                              minBudget,
                              recBudget - (s.mode === 'salary-cap' ? 3 : 4)
                            ),
                            Math.max(minBudget, recBudget),
                            Math.max(
                              minBudget,
                              recBudget + (s.mode === 'salary-cap' ? 3 : 4)
                            ),
                            Math.max(
                              minBudget,
                              recBudget + (s.mode === 'salary-cap' ? 6 : 8)
                            ),
                          ])
                        ).sort((a, b) => a - b);
                        return (
                          <div className="hd-lobby-subcard p-4">
                            <div className="mb-1.5 flex items-center justify-between">
                              <span
                                className="text-xs font-bold uppercase tracking-wider"
                                style={{ color: 'var(--text-primary)' }}
                              >
                                {s.mode === 'salary-cap'
                                  ? 'Salary Cap Limit'
                                  : 'Starting Budget'}
                              </span>
                              <span className="hd-accent-text font-mono-num text-xl font-bold">
                                ${s.startingBudget}
                              </span>
                            </div>
                            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                              <span style={{ color: 'var(--text-secondary)' }}>
                                Recommended for {s.rosterSize}P:{' '}
                                <strong className="hd-accent-text font-mono-num">
                                  ${recBudget}
                                </strong>
                                {minBudget > 10 && (
                                  <span
                                    className="ml-1.5 text-[10px]"
                                    style={{ color: 'var(--text-tertiary)' }}
                                  >
                                    (min ${minBudget})
                                  </span>
                                )}
                              </span>
                              {s.startingBudget !== recBudget && isHost && (
                                <button
                                  type="button"
                                  data-active="true"
                                  onClick={() =>
                                    onUpdateSettings({ startingBudget: recBudget })
                                  }
                                  className="hd-option-btn px-2 py-0.5 text-[10px] font-bold"
                                  style={{ color: 'var(--accent-court)' }}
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
                              onChange={(e) =>
                                onUpdateSettings({ startingBudget: Number(e.target.value) })
                              }
                              className="hd-range w-full"
                            />
                            <div className="mt-2.5 flex gap-1.5">
                              {presets.map((v) => {
                                const active = s.startingBudget === v;
                                return (
                                  <button
                                    key={v}
                                    type="button"
                                    disabled={!isHost}
                                    data-active={active}
                                    onClick={() => onUpdateSettings({ startingBudget: v })}
                                    className="hd-option-btn min-h-[36px] flex-1 py-1.5 font-mono-num text-[11px] font-bold"
                                    style={active ? { color: 'var(--accent-court)' } : undefined}
                                  >
                                    ${v}
                                    {v === recBudget ? '★' : ''}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })()}

                    {s.mode !== 'random-team-snake' && s.mode !== 'salary-cap' && (
                      <div className="hd-lobby-subcard p-4">
                        <div className="mb-2 flex items-center justify-between">
                          <span
                            className="text-xs font-bold uppercase tracking-wider"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            Shot Clock Timer
                          </span>
                          <span
                            className="font-mono-num text-xl font-bold"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {s.shotClockSeconds}s
                          </span>
                        </div>
                        <div className="grid grid-cols-5 gap-1.5">
                          {[10, 15, 20, 25, 30].map((sec) => {
                            const active = s.shotClockSeconds === sec;
                            return (
                              <button
                                key={sec}
                                type="button"
                                disabled={!isHost}
                                data-active={active}
                                onClick={() => onUpdateSettings({ shotClockSeconds: sec })}
                                className="hd-option-btn py-2 font-mono-num text-xs font-bold"
                                style={active ? { color: 'var(--accent-court)' } : undefined}
                              >
                                {sec}s
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Matchup Format (Finals) */}
                    <div className="hd-lobby-subcard p-4">
                      <div
                        className="mb-2 text-xs font-bold uppercase tracking-wider"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        Matchup Format (Finals)
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                        {(
                          [
                            { val: 1 as const, label: '1 Game' },
                            { val: 3 as const, label: 'Best of 3' },
                            { val: 5 as const, label: 'Best of 5' },
                            { val: 7 as const, label: 'Best of 7' },
                          ] as const
                        ).map((opt) => {
                          const active = s.seriesLength === opt.val;
                          return (
                            <button
                              key={opt.val}
                              type="button"
                              disabled={!isHost}
                              data-active={active}
                              onClick={() => onUpdateSettings({ seriesLength: opt.val })}
                              className="hd-option-btn py-2 text-[11px] font-bold"
                              style={active ? { color: 'var(--accent-court)' } : undefined}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Column: 2. Player Pool */}
                <div className="hd-lobby-card p-5">
                  <h2
                    className="mb-3 font-display text-xl font-bold uppercase"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    2. Player Pool
                  </h2>
                  <div className="grid grid-cols-2 gap-2">
                    {(Object.keys(POOL_LABELS) as PoolPreset[]).map((key) => {
                      const info = POOL_LABELS[key];
                      const active = s.poolPreset === key;
                      const count = room.poolCounts?.[key];
                      const poolTooSmall =
                        count !== undefined && minPoolNeeded > 0 && count < minPoolNeeded;
                      return (
                        <button
                          key={key}
                          type="button"
                          disabled={!isHost || poolTooSmall}
                          data-active={active && !poolTooSmall}
                          title={
                            poolTooSmall
                              ? `Need ${minPoolNeeded}+ players for ${effDrafters} teams × ${s.rosterSize}P (${count} available)`
                              : undefined
                          }
                          onClick={() => onUpdateSettings({ poolPreset: key })}
                          className="hd-option-btn p-2.5 text-left"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span
                              className="truncate text-xs font-bold"
                              style={{
                                color:
                                  active && !poolTooSmall
                                    ? 'var(--accent-court)'
                                    : 'var(--text-primary)',
                              }}
                            >
                              {info.label}
                            </span>
                            {count !== undefined && (
                              <span
                                className="shrink-0 rounded border px-1.5 py-0.5 font-mono-num text-[9px] font-semibold"
                                style={
                                  poolTooSmall
                                    ? {
                                        borderColor: 'color-mix(in srgb, var(--accent-led-red) 45%, transparent)',
                                        background: 'color-mix(in srgb, var(--accent-led-red) 12%, var(--surface-card))',
                                        color: 'color-mix(in srgb, var(--accent-led-red) 78%, var(--text-primary))',
                                      }
                                    : {
                                        borderColor: 'var(--border-subtle)',
                                        background: 'var(--surface-pill)',
                                        color: 'var(--text-secondary)',
                                      }
                                }
                              >
                                {count}P
                              </span>
                            )}
                          </div>
                          <div
                            className="mt-0.5 line-clamp-2 text-[10px] leading-snug"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            {poolTooSmall ? (
                              <span
                                className="font-semibold"
                                style={{
                                  color: 'color-mix(in srgb, var(--accent-led-red) 78%, var(--text-primary))',
                                }}
                              >
                                Need {minPoolNeeded}+
                              </span>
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

              {/* 3. Collapsible Advanced Rules (OPEN by default) */}
              <section className="hd-lobby-card overflow-hidden">
                <button
                  type="button"
                  aria-expanded={showAdvanced}
                  onClick={() => setShowAdvanced((v) => !v)}
                  className="flex min-h-[48px] w-full items-center justify-between gap-2 px-5 py-3 text-left transition-colors"
                  style={{
                    background: showAdvanced ? 'var(--surface-pill)' : 'var(--surface-card)',
                  }}
                >
                  <div className="min-w-0">
                    <span
                      className="font-display text-lg font-bold uppercase tracking-wide"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      3. Advanced Rules
                    </span>
                    <span
                      className="ml-2.5 truncate text-[11px]"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {activeAdvancedTags.join(' · ') || 'Standard'}
                    </span>
                  </div>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 transition-transform ${
                      showAdvanced ? 'rotate-180' : ''
                    }`}
                    style={{ color: 'var(--text-secondary)' }}
                  />
                </button>

                {showAdvanced && (
                  <div
                    className="grid gap-3 border-t p-4 sm:grid-cols-2"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      background: 'var(--surface-card)',
                    }}
                  >
                    {/* Spend to $0 vs $1 reserve */}
                    {s.mode !== 'random-team-snake' && s.mode !== 'salary-cap' && (
                      <div className="hd-lobby-subcard p-4">
                        <div
                          className="mb-2 text-xs font-bold uppercase tracking-wider"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          Low-Cash Rule
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={!isHost}
                            data-active={s.budgetRule === 'shorts-zero'}
                            onClick={() => onUpdateSettings({ budgetRule: 'shorts-zero' })}
                            className="hd-option-btn p-2.5 text-left"
                          >
                            <div
                              className="text-xs font-bold"
                              style={{
                                color:
                                  s.budgetRule === 'shorts-zero'
                                    ? 'var(--accent-court)'
                                    : 'var(--text-primary)',
                              }}
                            >
                              Spend to $0
                            </div>
                            <div
                              className="text-[10px]"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              Leftover deals fill empty spots
                            </div>
                          </button>
                          <button
                            type="button"
                            disabled={!isHost}
                            data-active={s.budgetRule === 'reserve-one'}
                            onClick={() => onUpdateSettings({ budgetRule: 'reserve-one' })}
                            className="hd-option-btn p-2.5 text-left"
                          >
                            <div
                              className="text-xs font-bold"
                              style={{
                                color:
                                  s.budgetRule === 'reserve-one'
                                    ? 'var(--accent-court)'
                                    : 'var(--text-primary)',
                              }}
                            >
                              $1 Reserve
                            </div>
                            <div
                              className="text-[10px]"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              Keep $1 per open spot
                            </div>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Exclusive-Pick Snake Salary Cap Toggle */}
                    {s.mode === 'salary-cap' && (
                      <button
                        type="button"
                        disabled={!isHost}
                        data-active={Boolean(s.salaryCapExclusive)}
                        onClick={() =>
                          onUpdateSettings({ salaryCapExclusive: !s.salaryCapExclusive })
                        }
                        className="hd-option-btn flex items-start justify-between gap-3 p-4 text-left"
                      >
                        <div>
                          <div
                            className="text-xs font-extrabold uppercase tracking-wider"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            Exclusive-Pick Snake Draft
                          </div>
                          <p
                            className="mt-1 text-[11px] leading-snug"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            Take turns drafting off the shared board — once picked, nobody else
                            can take that player!
                          </p>
                        </div>
                        <span
                          data-on={Boolean(s.salaryCapExclusive)}
                          className="hd-toggle-pill shrink-0 px-2.5 py-1 text-[10px] font-extrabold uppercase"
                        >
                          {s.salaryCapExclusive ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    )}

                    {/* Pay to Force on Opponent — ONLY control using reserved red accent */}
                    {isAuctionStyle && (
                      <button
                        type="button"
                        disabled={!isHost}
                        data-active={Boolean(s.allowForceDump)}
                        data-tone="force"
                        onClick={() =>
                          onUpdateSettings({ allowForceDump: !s.allowForceDump })
                        }
                        className="hd-option-btn flex items-start justify-between gap-3 p-4 text-left"
                      >
                        <div>
                          <div
                            className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            <Flame
                              className="h-4 w-4"
                              style={{
                                color: s.allowForceDump
                                  ? 'var(--accent-led-red)'
                                  : 'var(--text-secondary)',
                              }}
                            />
                            Pay to Force on Opponent
                          </div>
                          <p
                            className="mt-1 text-[11px] leading-snug"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            Spend cash to dump a bad/trap player onto an opponent’s open
                            roster spot!
                          </p>
                        </div>
                        <span
                          data-on={Boolean(s.allowForceDump)}
                          data-tone="force"
                          className="hd-toggle-pill shrink-0 px-2.5 py-1 text-[10px] font-extrabold uppercase"
                        >
                          {s.allowForceDump ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    )}

                    {/* 1-Per-Game Power-Ups */}
                    {s.mode !== 'salary-cap' && s.mode !== 'random-team-snake' && (
                      <button
                        type="button"
                        disabled={!isHost}
                        data-active={Boolean(s.powerUpsEnabled)}
                        onClick={() =>
                          onUpdateSettings({ powerUpsEnabled: !s.powerUpsEnabled })
                        }
                        className="hd-option-btn flex items-start justify-between gap-3 p-4 text-left"
                      >
                        <div>
                          <div
                            className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            <Zap
                              className="h-4 w-4"
                              style={{
                                color: s.powerUpsEnabled
                                  ? 'var(--accent-court)'
                                  : 'var(--text-secondary)',
                              }}
                            />
                            1-Per-Game Power-Ups
                          </div>
                          <p
                            className="mt-1 text-[11px]"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            Each GM gets 1 Re-Spin, Freeze (6s), or Blind Swap!
                          </p>
                        </div>
                        <span
                          data-on={Boolean(s.powerUpsEnabled)}
                          className="hd-toggle-pill shrink-0 px-2.5 py-1 text-[10px] font-extrabold uppercase"
                        >
                          {s.powerUpsEnabled ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    )}

                    {/* Package Deal Lots */}
                    {(s.mode === 'open-auction' || s.mode === 'blind-clue') && (
                      <button
                        type="button"
                        disabled={!isHost}
                        data-active={Boolean(s.packageDealsEnabled)}
                        onClick={() =>
                          onUpdateSettings({
                            packageDealsEnabled: !s.packageDealsEnabled,
                          })
                        }
                        className="hd-option-btn flex items-start justify-between gap-3 p-4 text-left"
                      >
                        <div>
                          <div
                            className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            <Package
                              className="h-4 w-4"
                              style={{
                                color: s.packageDealsEnabled
                                  ? 'var(--accent-court)'
                                  : 'var(--text-secondary)',
                              }}
                            />
                            Package Deal Lots
                          </div>
                          <p
                            className="mt-1 text-[11px]"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            Random 2-player bundles (Star + Trap) filling 2 spots at once!
                          </p>
                        </div>
                        <span
                          data-on={Boolean(s.packageDealsEnabled)}
                          className="hd-toggle-pill shrink-0 px-2.5 py-1 text-[10px] font-extrabold uppercase"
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
                      data-active={Boolean(s.pureBallKnowledge)}
                      onClick={() =>
                        onUpdateSettings({ pureBallKnowledge: !s.pureBallKnowledge })
                      }
                      className="hd-option-btn flex items-start justify-between gap-3 p-4 text-left sm:col-span-2"
                    >
                      <div>
                        <div
                          className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider"
                          style={{
                            color: s.pureBallKnowledge
                              ? 'var(--accent-court)'
                              : 'var(--text-primary)',
                          }}
                        >
                          <EyeOff className="h-4 w-4" />
                          Pro Mode
                        </div>
                        <p
                          className="mt-1 text-[11px] leading-snug"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          Hides OVR, tiers, stats, and archetypes until the draft ends.
                        </p>
                      </div>
                      <span
                        data-on={Boolean(s.pureBallKnowledge)}
                        className="hd-toggle-pill shrink-0 px-2.5 py-1 text-[10px] font-extrabold uppercase"
                      >
                        {s.pureBallKnowledge ? 'ON' : 'OFF'}
                      </span>
                    </button>

                    {/* Peak vs. Washed Season Cards */}
                    {s.poolPreset !== 'current' && (
                      <button
                        type="button"
                        disabled={!isHost}
                        data-active={Boolean(s.seasonVariantsEnabled)}
                        onClick={() =>
                          onUpdateSettings({
                            seasonVariantsEnabled: !s.seasonVariantsEnabled,
                          })
                        }
                        className="hd-option-btn flex items-start justify-between gap-3 p-4 text-left"
                      >
                        <div>
                          <div
                            className="text-xs font-extrabold uppercase tracking-wider"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            Peak vs. Washed Season Cards
                          </div>
                          <p
                            className="mt-1 text-[11px]"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            Mixes specific seasons (like 2017 OKC vs. 2022 LAL Westbrook).
                          </p>
                        </div>
                        <span
                          data-on={Boolean(s.seasonVariantsEnabled)}
                          className="hd-toggle-pill shrink-0 px-2.5 py-1 text-[10px] font-extrabold uppercase"
                        >
                          {s.seasonVariantsEnabled ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    )}

                    {/* Show Tiers & OVR — fixed ON-state copy & Eye/EyeOff icon */}
                    <button
                      type="button"
                      disabled={!isHost}
                      data-active={s.showRatings !== false}
                      onClick={() =>
                        onUpdateSettings({ showRatings: s.showRatings === false })
                      }
                      className="hd-option-btn flex items-start justify-between gap-3 p-4 text-left"
                    >
                      <div>
                        <div
                          className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {s.showRatings !== false ? (
                            <Eye className="hd-accent-text h-4 w-4" />
                          ) : (
                            <EyeOff
                              className="h-4 w-4"
                              style={{ color: 'var(--text-secondary)' }}
                            />
                          )}
                          Show Tiers &amp; OVR
                        </div>
                        <p
                          className="mt-1 text-[11px]"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          Display tier badges and OVR ratings during the draft.
                        </p>
                      </div>
                      <span
                        data-on={s.showRatings !== false}
                        className="hd-toggle-pill shrink-0 px-2.5 py-1 text-[10px] font-extrabold uppercase"
                      >
                        {s.showRatings !== false ? 'ON' : 'OFF'}
                      </span>
                    </button>

                    {/* Show Player Stats — fixed ON-state copy & Eye/EyeOff icon */}
                    <button
                      type="button"
                      disabled={!isHost}
                      data-active={s.showStats !== false}
                      onClick={() =>
                        onUpdateSettings({ showStats: s.showStats === false })
                      }
                      className="hd-option-btn flex items-start justify-between gap-3 p-4 text-left"
                    >
                      <div>
                        <div
                          className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {s.showStats !== false ? (
                            <Eye className="hd-accent-text h-4 w-4" />
                          ) : (
                            <EyeOff
                              className="h-4 w-4"
                              style={{ color: 'var(--text-secondary)' }}
                            />
                          )}
                          Show Player Stats
                        </div>
                        <p
                          className="mt-1 text-[11px]"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          Show PPG, RPG, APG, and rings on player cards.
                        </p>
                      </div>
                      <span
                        data-on={s.showStats !== false}
                        className="hd-toggle-pill shrink-0 px-2.5 py-1 text-[10px] font-extrabold uppercase"
                      >
                        {s.showStats !== false ? 'ON' : 'OFF'}
                      </span>
                    </button>

                    {/* OOP Penalty */}
                    <button
                      type="button"
                      disabled={!isHost}
                      data-active={Boolean(s.oopPenaltyEnabled)}
                      onClick={() =>
                        onUpdateSettings({ oopPenaltyEnabled: !s.oopPenaltyEnabled })
                      }
                      className="hd-option-btn flex items-start justify-between gap-3 p-4 text-left"
                    >
                      <div>
                        <div
                          className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          <ShieldAlert
                            className="h-4 w-4"
                            style={{
                              color: s.oopPenaltyEnabled
                                ? 'var(--accent-court)'
                                : 'var(--text-secondary)',
                            }}
                          />
                          Out-of-Position Penalty
                        </div>
                        <p
                          className="mt-1 text-[11px]"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          Playing a PG at Center costs -3 OVR (can swap slots anytime).
                        </p>
                      </div>
                      <span
                        data-on={Boolean(s.oopPenaltyEnabled)}
                        className="hd-toggle-pill shrink-0 px-2.5 py-1 text-[10px] font-extrabold uppercase"
                      >
                        {s.oopPenaltyEnabled ? 'ON' : 'OFF'}
                      </span>
                    </button>

                    {/* Minutes Allocation Toggle */}
                    <button
                      type="button"
                      disabled={!isHost}
                      data-active={s.minutesAllocationEnabled !== false}
                      onClick={() =>
                        onUpdateSettings({
                          minutesAllocationEnabled: s.minutesAllocationEnabled === false,
                        })
                      }
                      className="hd-option-btn flex items-start justify-between gap-3 p-4 text-left"
                    >
                      <div>
                        <div
                          className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          <Clock
                            className="h-4 w-4"
                            style={{
                              color:
                                s.minutesAllocationEnabled !== false
                                  ? 'var(--accent-court)'
                                  : 'var(--text-secondary)',
                            }}
                          />
                          Minutes Allocation
                        </div>
                        <p
                          className="mt-1 text-[11px]"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          ON lets you edit rotation minutes (heavy load &gt;38m adds
                          fatigue). OFF uses balanced auto-rotations.
                        </p>
                      </div>
                      <span
                        data-on={s.minutesAllocationEnabled !== false}
                        className="hd-toggle-pill shrink-0 px-2.5 py-1 text-[10px] font-extrabold uppercase"
                      >
                        {s.minutesAllocationEnabled !== false ? 'ON' : 'OFF'}
                      </span>
                    </button>

                    {/* Injury Simulation (unified burnt-orange active state — red reserved for Pay to Force) */}
                    <button
                      type="button"
                      disabled={!isHost}
                      data-active={Boolean(s.injuriesEnabled)}
                      onClick={() =>
                        onUpdateSettings({ injuriesEnabled: !s.injuriesEnabled })
                      }
                      className="hd-option-btn flex items-start justify-between gap-3 p-4 text-left"
                    >
                      <div>
                        <div
                          className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          <HeartPulse
                            className="h-4 w-4"
                            style={{
                              color: s.injuriesEnabled
                                ? 'var(--accent-court)'
                                : 'var(--text-secondary)',
                            }}
                          />
                          Injury Simulation
                        </div>
                        <p
                          className="mt-1 text-[11px]"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          Players can suffer mid-game or series injuries based on durability
                          &amp; heavy minutes (&gt;42m).
                        </p>
                      </div>
                      <span
                        data-on={Boolean(s.injuriesEnabled)}
                        className="hd-toggle-pill shrink-0 px-2.5 py-1 text-[10px] font-extrabold uppercase"
                      >
                        {s.injuriesEnabled ? 'ON' : 'OFF'}
                      </span>
                    </button>

                    {/* Auctioneer Mode (Online) */}
                    {room.playStyle === 'online' && supportsCustomHost && (
                      <div className="hd-lobby-subcard p-4">
                        <div
                          className="mb-2 text-xs font-bold uppercase tracking-wider"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          Auctioneer
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={!isHost}
                            data-active={s.hostMode === 'auto'}
                            onClick={() => onUpdateSettings({ hostMode: 'auto' })}
                            className="hd-option-btn px-2.5 py-2 text-xs font-bold"
                            style={
                              s.hostMode === 'auto'
                                ? { color: 'var(--accent-court)' }
                                : undefined
                            }
                          >
                            Auto (All Play)
                          </button>
                          <button
                            type="button"
                            disabled={!isHost}
                            data-active={s.hostMode === 'custom-host'}
                            onClick={() => onUpdateSettings({ hostMode: 'custom-host' })}
                            className="hd-option-btn px-2.5 py-2 text-xs font-bold"
                            style={
                              s.hostMode === 'custom-host'
                                ? { color: 'var(--accent-court)' }
                                : undefined
                            }
                          >
                            Human Host + Clues
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Sealed-Bid Table Talk Toggle */}
                    {s.mode === 'sealed-bid' && (
                      <button
                        type="button"
                        disabled={!isHost}
                        data-active={Boolean(s.allowSealedTableTalk)}
                        onClick={() =>
                          onUpdateSettings({
                            allowSealedTableTalk: !s.allowSealedTableTalk,
                          })
                        }
                        className="hd-option-btn flex items-start justify-between gap-3 p-4 text-left"
                      >
                        <div>
                          <div
                            className="text-xs font-extrabold uppercase tracking-wider"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            Allow table talk before bid reveal
                          </div>
                          <p
                            className="mt-1 text-[11px] leading-snug"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            Let managers chat and send reactions while sealed bids are still
                            hidden.
                          </p>
                        </div>
                        <span
                          data-on={Boolean(s.allowSealedTableTalk)}
                          className="hd-toggle-pill shrink-0 px-2.5 py-1 text-[10px] font-extrabold uppercase"
                        >
                          {s.allowSealedTableTalk ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    )}

                    {/* Spectator Chat Toggle (Online) */}
                    {room.playStyle === 'online' && (
                      <button
                        type="button"
                        disabled={!isHost}
                        data-active={Boolean(s.allowSpectatorChat)}
                        onClick={() =>
                          onUpdateSettings({
                            allowSpectatorChat: !s.allowSpectatorChat,
                          })
                        }
                        className="hd-option-btn flex items-start justify-between gap-3 p-4 text-left"
                      >
                        <div>
                          <div
                            className="text-xs font-extrabold uppercase tracking-wider"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            Spectator Chat
                          </div>
                          <p
                            className="mt-1 text-[11px] leading-snug"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            Let spectators send messages and reactions (stays muted during
                            hidden and sealed rounds).
                          </p>
                        </div>
                        <span
                          data-on={Boolean(s.allowSpectatorChat)}
                          className="hd-toggle-pill shrink-0 px-2.5 py-1 text-[10px] font-extrabold uppercase"
                        >
                          {s.allowSpectatorChat ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    )}
                  </div>
                )}
              </section>
            </details>
          )}
        </div>

        {/* Right: Sticky Managers Panel, Tip Off & Live Settings Summary */}
        <aside className="self-start lg:sticky lg:top-20 lg:col-span-4">
          <div className="lobby-seats">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2
                className="font-display text-xl font-bold uppercase sm:text-2xl"
                style={{ color: 'var(--text-primary)' }}
              >
                Seats ({room.managers.length}/6)
              </h2>
              {room.managers.length < 2 && (
                <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  Add one opponent
                </span>
              )}
            </div>

            <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
              {room.managers.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-2 py-2.5"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <div
                      data-role={m.isBot ? 'bot' : m.isHostSeat ? 'host' : 'human'}
                      className="hd-seat-avatar flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-sm font-bold"
                    >
                      {m.isBot ? (
                        <Bot className="h-4 w-4" />
                      ) : m.isHostSeat ? (
                        <Crown className="hd-gold-text h-4 w-4" />
                      ) : (
                        m.name[0]?.toUpperCase()
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      {room.playStyle === 'local' && isHost && !m.isBot ? (
                        <input
                          type="text"
                          maxLength={20}
                          value={m.name}
                          onChange={(e) => onRenameManager(m.id, e.target.value)}
                          className="hd-input w-full border-transparent bg-transparent px-1 py-0.5 text-sm font-bold"
                        />
                      ) : (
                        <div
                          className="truncate text-sm font-bold"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {m.name}{' '}
                          {m.isYou && room.playStyle === 'online' && (
                            <span
                              className="hd-accent-text text-[10px] font-bold uppercase"
                            >
                              (You)
                            </span>
                          )}
                        </div>
                      )}
                      <div
                        className="text-[10px] font-semibold uppercase tracking-wider"
                        style={{ color: 'var(--text-tertiary)' }}
                      >
                        {m.isBot
                          ? `CPU • ${m.botPersonality}`
                          : m.isHostSeat &&
                              s.hostMode === 'custom-host' &&
                              room.playStyle === 'online' &&
                              supportsCustomHost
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

                  {isHost &&
                    (room.playStyle === 'local' || m.isBot || !m.isHostSeat) &&
                    room.managers.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onRemoveManager(m.id)}
                        className="hd-icon-btn flex h-9 w-9 shrink-0 items-center justify-center border-transparent bg-transparent"
                        title="Remove manager"
                        aria-label={`Remove ${m.name}`}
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
                  onAddLocalManager(
                    newFriend.trim() || `Player ${room.managers.length + 1}`
                  );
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
                  className="hd-input min-w-0 flex-1 px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  className="hd-btn-secondary flex shrink-0 items-center gap-1 px-3 py-2 text-xs font-bold"
                >
                  <UserPlus className="h-4 w-4" /> Add
                </button>
              </form>
            )}

            {/* Add CPU Bot */}
            {isHost && room.managers.length < 6 && (
              <button
                type="button"
                onClick={onAddBot}
                className="hd-btn-secondary mt-3 flex w-full items-center justify-center gap-1.5 py-2.5 text-xs font-medium"
              >
                <Plus className="h-3.5 w-3.5" /> Add CPU bot
              </button>
            )}

            {error && (
              <div className="hd-alert-error mt-3 rounded-md px-3 py-2 text-xs font-medium">
                {error}
              </div>
            )}

            {/* Start Draft CTA */}
            {isHost ? (
              <button
                type="button"
                disabled={!canStart}
                onPointerEnter={() => preloadDraftStart(s.mode)}
                onFocus={() => preloadDraftStart(s.mode)}
                onClick={onStart}
                className="hd-btn-primary mt-3 flex w-full items-center justify-center gap-2 py-3.5 font-display text-xl font-bold uppercase tracking-wide"
              >
                <Play className="h-5 w-5 fill-current" />
                Start draft
              </button>
            ) : (
              <div
                className="hd-lobby-subcard mt-3 p-4 text-center text-sm font-semibold"
                style={{ color: 'var(--text-secondary)' }}
              >
                Waiting for host to start the draft...
              </div>
            )}

            {/* Compact Live Settings Summary beneath START DRAFT */}
            <div
              className="mt-3.5 border-t pt-3"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <div
                className="mb-2 font-mono-num text-[10px] font-semibold uppercase tracking-wider"
                style={{ color: 'var(--text-tertiary)' }}
              >
                Current setup
              </div>
              <div className="flex flex-wrap gap-1.5">
                {summaryItems.map((item) => (
                  <span
                    key={item}
                    className="hd-summary-chip px-2 py-1 font-mono-num text-[10.5px] font-medium"
                  >
                    {item}
                  </span>
                ))}
              </div>
            </div>

            {/* Optional Friend League Code (collapsed unless set) */}
            <div
              className="mt-4 border-t pt-3"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              {!showLeague && !s.leagueCode ? (
                <button
                  type="button"
                  onClick={() => setShowLeague(true)}
                  className="text-xs font-medium transition-opacity hover:opacity-80"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  + Friend league code (optional)
                </button>
              ) : (
                <div className="hd-lobby-subcard p-3">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span
                      className="text-[11px] font-medium"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      Friend league code
                    </span>
                    {!s.leagueCode && (
                      <button
                        type="button"
                        onClick={() => setShowLeague(false)}
                        className="text-[10px] hover:underline"
                        style={{ color: 'var(--text-tertiary)' }}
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
                        leagueCode: e.target.value
                          .toUpperCase()
                          .replace(/[^A-Z0-9]/g, ''),
                      })
                    }
                    placeholder="Optional (e.g. SQUAD26)"
                    className="hd-input min-h-[36px] w-full px-2.5 py-1.5 font-mono-num text-xs font-semibold uppercase tracking-widest placeholder:font-sans placeholder:font-normal placeholder:tracking-normal"
                  />
                  {room.leagueStandings && room.leagueStandings.length > 0 && (
                    <div
                      className="mt-2.5 space-y-1 border-t pt-2"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <div
                        className="font-mono-num text-[9px] font-semibold uppercase"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        Standings ({s.leagueCode})
                      </div>
                      {room.leagueStandings.slice(0, 6).map((st, idx) => (
                        <div
                          key={st.playerKey}
                          className="flex items-center justify-between rounded px-2 py-1 text-[11px]"
                          style={{ background: 'var(--surface-card)' }}
                        >
                          <span
                            className="font-medium"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            #{idx + 1} {st.name}
                          </span>
                          <span
                            className="font-mono-num text-[10px]"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            {st.titles}W / {st.draftsPlayed}G
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Session Leaderboard (persists across rematches) */}
            {room.sessionLeaderboard && room.sessionLeaderboard.length > 0 && (
              <div className="hd-lobby-subcard mt-4 p-3.5">
                <div
                  className="mb-2 flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.2em]"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <Trophy className="hd-gold-text h-3.5 w-3.5" />
                  Room Leaderboard
                </div>
                <div className="space-y-1.5">
                  {room.sessionLeaderboard.map((entry, idx) => (
                    <div
                      key={`${entry.name}-${idx}`}
                      className="flex items-center justify-between rounded-md px-2.5 py-1.5 text-xs"
                      style={{ background: 'var(--surface-card)' }}
                    >
                      <span
                        className="flex items-center gap-1.5 font-semibold"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {idx === 0 && <Crown className="hd-gold-text h-3 w-3" />}
                        {entry.name}
                      </span>
                      <span
                        className="font-mono-num text-[11px] font-bold"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {entry.titles}W
                        {s.showRatings !== false ? ` • Best ${entry.bestTeamOvr}` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Mobile Sticky Bottom Tip-Off Bar */}
      <div className="hd-mobile-lobby-bar fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-3 px-4 py-2.5 lg:hidden">
        <div
          className="min-w-0 font-mono-num text-[11px] font-bold uppercase"
          style={{ color: 'var(--text-primary)' }}
        >
          <div className="truncate">
            {activeDrafterCount}/6 GMs •{' '}
            {s.mode === 'deep-cut-duel'
              ? '7 Prompts'
              : `${s.rosterSize}P • $${s.startingBudget}`}
          </div>
          <div
            className="truncate text-[10px] font-medium"
            style={{ color: 'var(--text-secondary)' }}
          >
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
            className="hd-btn-primary flex min-h-[40px] shrink-0 items-center gap-1.5 px-4 py-2 font-display text-sm font-bold uppercase tracking-wide"
          >
            <Play className="h-4 w-4 fill-current" />
            Start draft
          </button>
        ) : (
          <span
            className="hd-summary-chip shrink-0 px-3 py-2 font-mono-num text-[10px] font-bold uppercase"
          >
            Waiting...
          </span>
        )}
      </div>
    </div>
  );
}
