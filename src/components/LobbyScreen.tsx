import { useState } from 'react';
import {
  Bot,
  Calendar,
  Check,
  Clock,
  Copy,
  Crown,
  Disc3,
  EyeOff,
  Flame,
  Gavel,
  HeartPulse,
  HelpCircle,
  Lock,
  Package,
  Play,
  Plus,
  ShieldAlert,
  Shuffle,
  Swords,
  Trash2,
  Trophy,
  UserPlus,
  Users,
  Wallet,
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

const MODE_ICONS: Record<DraftMode, typeof HelpCircle> = {
  'blind-clue': HelpCircle,
  'open-auction': Gavel,
  'team-auction': Disc3,
  'draft-class-auction': Calendar,
  'mystery-stats': BarChart3,
  'sealed-bid': Lock,
  'salary-cap': Wallet,
  'random-team-snake': Shuffle,
  'deep-cut-duel': Swords,
};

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
  const [copied, setCopied] = useState(false);
  const [streamerMode] = useStreamerMode();

  const s = room.settings;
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

  const copyLink = () => {
    navigator.clipboard?.writeText(inviteUrl).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-5 pb-28 lg:py-6 lg:pb-20">
      {/* Top Invite Banner */}
      <div className="mb-6 flex flex-col justify-between gap-4 rounded-none border-2 border-[#0E0E0E] bg-[#FFFFFF] p-5 lg:flex-row lg:items-center shadow-[4px_4px_0_#0E0E0E]">
        <div>
          <div className="mb-1 flex items-center gap-2 text-xs font-medium text-[#52525B]">
            <Users className="h-3.5 w-3.5 text-[#FF4D00]" />
            {room.playStyle === 'online' ? 'Online Lobby' : 'Local / Vs Bots Lobby'}
          </div>
          <h1 className="font-display text-3xl font-bold uppercase text-[#0E0E0E] sm:text-4xl">
            Draft Lobby
          </h1>
          <p className="mt-1 text-sm text-[#52525B]">
            {isHost
              ? 'Pick a mode, configure rules, and share the link.'
              : `Waiting for ${room.hostName} to start.`}
          </p>
        </div>

        <div className="flex flex-col items-start gap-2 lg:items-end">
          <div className="flex flex-wrap items-center gap-2.5 rounded-none border-2 border-[#0E0E0E] bg-[#FAF7F0] px-4 py-2.5">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-widest text-[#52525B]">
                Room Code
              </div>
              <div className="font-mono-num text-2xl font-extrabold tracking-[0.25em] text-[#0E0E0E]">
                {streamerMode ? '••••' : room.code}
              </div>
            </div>
            <button
              onClick={copyLink}
              className="flex min-h-[38px] items-center gap-1.5 rounded-none bg-[#FACC15] px-3 py-2 text-xs font-extrabold uppercase tracking-wider text-[#0E0E0E] transition hover:bg-[#FDE047]"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied!' : 'Copy Invite'}
            </button>
          </div>
          {hasPublicInternetUrl && (
            <div className="flex max-w-full items-center gap-1.5 rounded-none border-2 border-[#0E0E0E] bg-[#DCFCE7] px-2.5 py-1 text-[11px] font-medium text-[#15803D]">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#16A34A]" />
              <span className="truncate">
                {room.playStyle === 'local' ? 'Spectator link' : 'Invite link'}:{' '}
                {streamerMode ? `${shareBaseUrl}/?room=••••` : inviteUrl}
              </span>
            </div>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Mode & Rules Configurator */}
        <div className="space-y-6 lg:col-span-8">
          {/* 1. Draft Mode */}
          <section className="rounded-none border-2 border-[#0E0E0E] bg-[#FFFFFF] p-5 shadow-[4px_4px_0_#0E0E0E]">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-xl font-bold uppercase text-[#0E0E0E]">
                1. Draft Mode
              </h2>
              {!isHost && (
                <span className="text-[11px] font-semibold text-[#52525B]">Host controls rules</span>
              )}
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {(Object.keys(MODE_META) as DraftMode[]).map((key) => {
                const meta = MODE_META[key];
                const Icon = MODE_ICONS[key];
                const active = s.mode === key;
                return (
                  <button
                    key={key}
                    disabled={!isHost}
                    onClick={() => onUpdateSettings({ mode: key })}
                    className={`flex flex-col rounded-none border-2 p-3.5 text-left transition ${
                      active
                        ? 'border-[#0E0E0E] bg-[#FEF08A] ring-1 ring-amber-400/50'
                        : 'border-[#0E0E0E] bg-[#FAF7F0] hover:border-[#0E0E0E]'
                    } ${!isHost ? 'cursor-default opacity-80' : ''}`}
                  >
                    <div className="mb-1.5 flex items-center justify-between">
                      <Icon className={`h-4 w-4 ${active ? 'text-[#0E0E0E]' : 'text-[#52525B]'}`} />
                      <span className="text-[9px] font-extrabold uppercase tracking-wider text-[#0E0E0E]">
                        {meta.badge}
                      </span>
                    </div>
                    <div className="font-display text-base font-bold uppercase text-[#0E0E0E]">
                      {meta.title}
                    </div>
                    <div className="mt-1 text-[11px] leading-snug text-[#52525B]">
                      {meta.inspiration}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. Roster Format & Player Pool (hidden in Deep Cut Duel) */}
          {s.mode === 'deep-cut-duel' ? (
            <section className="rounded-none border-2 border-[#0E0E0E] bg-[#FFFFFF] p-5 shadow-[4px_4px_0_#0E0E0E]">
              <div className="mb-1.5 flex items-center gap-2 text-xs font-medium text-[#52525B]">
                <Swords className="h-3.5 w-3.5 text-[#FF4D00]" /> Live Trivia Duel
              </div>
              <h2 className="font-display text-2xl font-bold uppercase text-[#0E0E0E]">
                Deep Cut Duel Rules
              </h2>
              <p className="mt-1 text-sm text-[#27272A]">
                Everyone races the exact same <strong>7 prompts</strong> from all <strong>5,200+ NBA players</strong>. No autocomplete list — pure ball knowledge with fuzzy typo autocorrect! Answers stay hidden until everyone locks in.
              </p>
              <div className="mt-4 rounded-none border-2 border-[#0E0E0E] bg-[#FAF7F0] p-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#27272A]">
                    Shot Clock Timer per Prompt
                  </span>
                  <span className="font-mono-num text-xl font-extrabold text-[#0E0E0E]">
                    {s.shotClockSeconds}s
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {[15, 20, 25, 30].map((sec) => (
                    <button
                      key={sec}
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ shotClockSeconds: sec })}
                      className={`rounded-none border-2 py-2 font-mono-num text-xs font-bold transition ${
                        s.shotClockSeconds === sec
                          ? 'border-[#0E0E0E] bg-[#FACC15] text-[#0E0E0E]'
                          : 'border-[#0E0E0E] bg-[#FFFFFF] text-[#52525B] hover:border-[#0E0E0E]'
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
          <section className="grid gap-4 sm:grid-cols-2">
            {/* Roster Size */}
            <div className="rounded-none border-2 border-[#0E0E0E] bg-[#FFFFFF] p-5 shadow-[4px_4px_0_#0E0E0E]">
              <h2 className="mb-1 font-display text-xl font-bold uppercase text-[#0E0E0E]">
                2. Roster Size (5–{maxRosterSize})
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
                            ? `Max ${maxRosterSize}P in this Salary Cap setup`
                            : `Max ${maxRosterSize}P with ${effDrafters} managers`
                          : undefined
                      }
                      onClick={() => onUpdateSettings({ rosterSize: val })}
                      className={`rounded-none border-2 p-2.5 text-left transition ${
                        blocked
                          ? 'cursor-not-allowed border-[#0E0E0E] bg-[#E7E0D0] opacity-35'
                          : s.rosterSize === val
                          ? 'border-[#0E0E0E] bg-[#FEF08A]'
                          : 'border-[#0E0E0E] bg-[#FAF7F0] hover:border-[#0E0E0E]'
                      }`}
                    >
                      <div
                        className={`font-display text-lg font-bold uppercase leading-tight text-[#0E0E0E] ${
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
                      className={`rounded-none border-2 px-3 py-2 text-xs font-bold transition ${
                        s.positionMode === opt.val
                          ? 'border-[#0E0E0E] bg-[#DCFCE7] text-[#15803D]'
                          : 'border-[#0E0E0E] bg-[#FAF7F0] text-[#52525B] hover:border-[#0E0E0E]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Player Pool */}
            <div className="rounded-none border-2 border-[#0E0E0E] bg-[#FFFFFF] p-5 shadow-[4px_4px_0_#0E0E0E]">
              <h2 className="mb-3 font-display text-xl font-bold uppercase text-[#0E0E0E]">
                3. Player Pool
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
                      className={`rounded-none border-2 p-2.5 text-left transition ${
                        poolTooSmall
                          ? 'cursor-not-allowed border-[#0E0E0E] bg-[#E7E0D0] text-[#52525B] opacity-40'
                          : active
                          ? 'border-[#0E0E0E] bg-[#FACC15] text-[#0E0E0E]'
                          : 'border-[#0E0E0E] bg-[#FAF7F0] text-[#27272A] hover:border-[#0E0E0E]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate text-xs font-bold">{info.label}</span>
                        {count !== undefined && (
                          <span
                            className={`shrink-0 border border-[#0E0E0E] px-1 font-mono-num text-[9px] font-bold ${
                              poolTooSmall
                                ? 'bg-[#FEE2E2] text-[#B91C1C]'
                                : 'bg-[#FFFFFF] text-[#0E0E0E]'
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

          {/* 3. Budget, Force-Dump & Auction Rules */}
          <section className="rounded-none border-2 border-[#0E0E0E] bg-[#FFFFFF] p-5 shadow-[4px_4px_0_#0E0E0E]">
            <h2 className="mb-4 font-display text-xl font-bold uppercase text-[#0E0E0E]">
              4. Budget &amp; House Rules
            </h2>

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
                  <div className="rounded-none border-2 border-[#0E0E0E] bg-[#FAF7F0] p-4">
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-[#27272A]">
                        {s.mode === 'salary-cap' ? 'Salary Cap Limit' : 'Starting Budget'}
                      </span>
                      <span className="font-mono-num text-xl font-extrabold text-[#15803D]">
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
                          className="rounded border-2 border-[#0E0E0E] bg-[#DCFCE7] px-2 py-0.5 text-[10px] font-bold text-[#15803D] hover:bg-[#BBF7D0]"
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
                          className={`min-h-[36px] flex-1 rounded-none border-2 py-1.5 font-mono-num text-[11px] font-bold transition ${
                            s.startingBudget === v
                              ? 'border-[#0E0E0E] bg-[#DCFCE7] text-[#15803D]'
                              : 'border-[#0E0E0E] bg-[#FFFFFF] text-[#52525B] hover:border-[#0E0E0E]'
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
                <div className="rounded-none border-2 border-[#0E0E0E] bg-[#FAF7F0] p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#27272A]">
                      Shot Clock Timer
                    </span>
                    <span className="font-mono-num text-xl font-extrabold text-[#0E0E0E]">
                      {s.shotClockSeconds}s
                    </span>
                  </div>
                  <div className="mt-3 grid grid-cols-5 gap-1.5">
                    {[10, 15, 20, 25, 30].map((sec) => (
                      <button
                        key={sec}
                        disabled={!isHost}
                        onClick={() => onUpdateSettings({ shotClockSeconds: sec })}
                        className={`rounded-none border-2 py-2 font-mono-num text-xs font-bold transition ${
                          s.shotClockSeconds === sec
                            ? 'border-[#0E0E0E] bg-[#FEF08A] text-[#0E0E0E]'
                            : 'border-[#0E0E0E] bg-[#FFFFFF] text-[#52525B] hover:border-[#0E0E0E]'
                        }`}
                      >
                        {sec}s
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Spend to $0 vs $1 reserve */}
              {s.mode !== 'random-team-snake' && s.mode !== 'salary-cap' && (
                <div className="rounded-none border-2 border-[#0E0E0E] bg-[#FAF7F0] p-4">
                  <div className="mb-2 text-xs font-bold uppercase tracking-wider text-[#27272A]">
                    Low-Cash Rule
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ budgetRule: 'shorts-zero' })}
                      className={`rounded-none border-2 p-2.5 text-left transition ${
                        s.budgetRule === 'shorts-zero'
                          ? 'border-[#0E0E0E] bg-[#DCFCE7]'
                          : 'border-[#0E0E0E] bg-[#FFFFFF] text-[#52525B]'
                      }`}
                    >
                      <div className="text-xs font-bold text-[#0E0E0E]">Spend to $0</div>
                      <div className="text-[10px] text-[#52525B]">Leftover deals fill empty spots</div>
                    </button>
                    <button
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ budgetRule: 'reserve-one' })}
                      className={`rounded-none border-2 p-2.5 text-left transition ${
                        s.budgetRule === 'reserve-one'
                          ? 'border-[#0E0E0E] bg-[#FEF08A]'
                          : 'border-[#0E0E0E] bg-[#FFFFFF] text-[#52525B]'
                      }`}
                    >
                      <div className="text-xs font-bold text-[#0E0E0E]">$1 Reserve</div>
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
                  className={`flex items-start justify-between gap-3 rounded-none border-2 p-4 text-left transition ${
                    s.salaryCapExclusive
                      ? 'border-[#0E0E0E] bg-[#FEF08A]'
                      : 'border-[#0E0E0E] bg-[#FAF7F0]'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#0E0E0E]">
                      Exclusive-Pick Snake Draft
                    </div>
                    <p className="mt-1 text-[11px] leading-snug text-[#27272A]">
                      Take turns drafting off the shared board — once picked, nobody else can take that player!
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase ${
                      s.salaryCapExclusive ? 'bg-[#0E0E0E] text-[#FACC15]' : 'bg-[#E7E0D0] text-[#52525B]'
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
                  className={`flex items-start justify-between gap-3 rounded-none border-2 p-4 text-left transition ${
                    s.allowForceDump
                      ? 'border-[#0E0E0E] from-rose-500/20 to-orange-500/10'
                      : 'border-[#0E0E0E] bg-[#FAF7F0]'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#0E0E0E]">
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
                        ? 'bg-[#DC2626] text-white'
                        : 'bg-[#E7E0D0] text-[#52525B]'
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
                  className={`flex items-start justify-between gap-3 rounded-none border-2 p-4 text-left transition ${
                    s.powerUpsEnabled
                      ? 'border-[#0E0E0E] bg-[#FACC15]'
                      : 'border-[#0E0E0E] bg-[#FAF7F0]'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#0E0E0E]">
                      <Zap className={`h-4 w-4 ${s.powerUpsEnabled ? 'text-[#0E0E0E]' : 'text-[#52525B]'}`} />
                      1-Per-Game Power-Ups
                    </div>
                    <p className="mt-1 text-[11px] text-[#27272A]">
                      Each GM gets 1 Re-Spin, Freeze (6s), or Blind Swap!
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase ${
                      s.powerUpsEnabled ? 'bg-sky-400 text-[#0E0E0E]' : 'bg-[#E7E0D0] text-[#52525B]'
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
                  className={`flex items-start justify-between gap-3 rounded-none border-2 p-4 text-left transition ${
                    s.packageDealsEnabled
                      ? 'border-[#0E0E0E] bg-[#FACC15]'
                      : 'border-[#0E0E0E] bg-[#FAF7F0]'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#0E0E0E]">
                      <Package className={`h-4 w-4 ${s.packageDealsEnabled ? 'text-[#0E0E0E]' : 'text-[#52525B]'}`} />
                      Package Deal Lots
                    </div>
                    <p className="mt-1 text-[11px] text-[#27272A]">
                      Random 2-player bundles (Star + Trap) filling 2 spots at once!
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase ${
                      s.packageDealsEnabled ? 'bg-[#FACC15] text-[#0E0E0E]' : 'bg-[#E7E0D0] text-[#52525B]'
                    }`}
                  >
                    {s.packageDealsEnabled ? 'ON' : 'OFF'}
                  </span>
                </button>
              )}

              {/* Pure Ball Knowledge Mode */}
              <button
                disabled={!isHost}
                onClick={() => onUpdateSettings({ pureBallKnowledge: !s.pureBallKnowledge })}
                className={`flex items-start justify-between gap-3 rounded-none border-2 p-4 text-left transition sm:col-span-2 ${
                  s.pureBallKnowledge
                    ? 'border-[#0E0E0E] bg-[#0E0E0E] text-[#F2EDE2]'
                    : 'border-[#0E0E0E] bg-[#FAF7F0] text-[#0E0E0E]'
                }`}
              >
                <div>
                  <div className={`flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider ${s.pureBallKnowledge ? 'text-[#FACC15]' : 'text-[#0E0E0E]'}`}>
                    <EyeOff className="h-4 w-4" />
                    Pure Ball Knowledge Mode
                  </div>
                  <p className={`mt-1 text-[11px] leading-snug ${s.pureBallKnowledge ? 'text-[#D4CFC4]' : 'text-[#52525B]'}`}>
                    Hides OVR, Tiers, Stats, Archetypes &amp; live Team OVR during draft &amp; prep — judge players and build your lineup strictly off hoops IQ!
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase ${
                    s.pureBallKnowledge ? 'bg-[#FACC15] text-[#0E0E0E]' : 'bg-[#E7E0D0] text-[#52525B]'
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
                  className={`flex items-start justify-between gap-3 rounded-none border-2 p-4 text-left transition ${
                    s.seasonVariantsEnabled
                      ? 'border-[#0E0E0E] bg-[#FEF08A]'
                      : 'border-[#0E0E0E] bg-[#FAF7F0]'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#0E0E0E]">
                      Peak vs. Washed Season Cards
                    </div>
                    <p className="mt-1 text-[11px] text-[#27272A]">
                      Mixes exact years (e.g. 2016–17 OKC vs. 2021–22 LAL Westbrook) &amp; low-PPG glue sleepers!
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase ${
                      s.seasonVariantsEnabled ? 'bg-[#0E0E0E] text-[#FACC15]' : 'bg-[#E7E0D0] text-[#52525B]'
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
                className={`flex items-start justify-between gap-3 rounded-none border-2 p-4 text-left transition ${
                  s.showRatings !== false
                    ? 'border-[#0E0E0E] bg-[#DCFCE7]'
                    : 'border-[#0E0E0E] bg-[#FAF7F0]'
                }`}
              >
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#0E0E0E]">
                    <BarChart3 className={`h-4 w-4 ${s.showRatings !== false ? 'text-[#15803D]' : 'text-[#52525B]'}`} />
                    Show Tiers &amp; OVR
                  </div>
                  <p className="mt-1 text-[11px] text-[#52525B]">
                    Turn OFF to hide Tier badges &amp; OVR ratings — judge purely off ball knowledge!
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase ${
                    s.showRatings !== false ? 'bg-[#16A34A] text-white' : 'bg-[#E7E0D0] text-[#52525B]'
                  }`}
                >
                  {s.showRatings !== false ? 'ON' : 'OFF'}
                </span>
              </button>

              {/* Show Player Stats */}
              <button
                disabled={!isHost}
                onClick={() => onUpdateSettings({ showStats: s.showStats === false })}
                className={`flex items-start justify-between gap-3 rounded-none border-2 p-4 text-left transition ${
                  s.showStats !== false
                    ? 'border-[#0E0E0E] bg-[#FACC15]'
                    : 'border-[#0E0E0E] bg-[#FAF7F0]'
                }`}
              >
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#0E0E0E]">
                    <EyeOff className={`h-4 w-4 ${s.showStats !== false ? 'text-[#0E0E0E]' : 'text-[#52525B]'}`} />
                    Show Player Stats
                  </div>
                  <p className="mt-1 text-[11px] text-[#52525B]">
                    Turn OFF to hide PPG, RPG, APG &amp; accolades — draft purely off names!
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase ${
                    s.showStats !== false ? 'bg-sky-400 text-[#0E0E0E]' : 'bg-[#E7E0D0] text-[#52525B]'
                  }`}
                >
                  {s.showStats !== false ? 'ON' : 'OFF'}
                </span>
              </button>

              {/* OOP Penalty */}
              <button
                disabled={!isHost}
                onClick={() => onUpdateSettings({ oopPenaltyEnabled: !s.oopPenaltyEnabled })}
                className={`flex items-start justify-between gap-3 rounded-none border-2 p-4 text-left transition ${
                  s.oopPenaltyEnabled
                    ? 'border-[#0E0E0E] bg-[#FEF08A]'
                    : 'border-[#0E0E0E] bg-[#FAF7F0]'
                }`}
              >
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#0E0E0E]">
                    <ShieldAlert className={`h-4 w-4 ${s.oopPenaltyEnabled ? 'text-[#0E0E0E]' : 'text-[#52525B]'}`} />
                    Out-of-Position Penalty
                  </div>
                  <p className="mt-1 text-[11px] text-[#52525B]">
                    Playing a PG at Center costs -3 OVR (can swap slots anytime).
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase ${
                    s.oopPenaltyEnabled ? 'bg-[#FACC15] text-[#0E0E0E]' : 'bg-[#E7E0D0] text-[#52525B]'
                  }`}
                >
                  {s.oopPenaltyEnabled ? 'ON' : 'OFF'}
                </span>
              </button>

              {/* Minutes Allocation Toggle */}
              <button
                disabled={!isHost}
                onClick={() => onUpdateSettings({ minutesAllocationEnabled: s.minutesAllocationEnabled === false })}
                className={`flex items-start justify-between gap-3 rounded-none border-2 p-4 text-left transition ${
                  s.minutesAllocationEnabled !== false
                    ? 'border-[#0E0E0E] bg-[#FACC15]'
                    : 'border-[#0E0E0E] bg-[#FAF7F0]'
                }`}
              >
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#0E0E0E]">
                    <Clock className={`h-4 w-4 ${s.minutesAllocationEnabled !== false ? 'text-[#FF4D00]' : 'text-[#52525B]'}`} />
                    Minutes Allocation
                  </div>
                  <p className="mt-1 text-[11px] text-[#52525B]">
                    ON lets you edit rotation minutes (heavy load &gt;38m adds fatigue). OFF uses balanced auto-rotations.
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase ${
                    s.minutesAllocationEnabled !== false ? 'bg-[#FF4D00] text-white' : 'bg-[#E7E0D0] text-[#52525B]'
                  }`}
                >
                  {s.minutesAllocationEnabled !== false ? 'ON' : 'OFF'}
                </span>
              </button>

              {/* Injury Simulation (Opt-In) */}
              <button
                disabled={!isHost}
                onClick={() => onUpdateSettings({ injuriesEnabled: !s.injuriesEnabled })}
                className={`flex items-start justify-between gap-3 rounded-none border-2 p-4 text-left transition ${
                  s.injuriesEnabled
                    ? 'border-[#0E0E0E] bg-[#FEE2E2]'
                    : 'border-[#0E0E0E] bg-[#FAF7F0]'
                }`}
              >
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#0E0E0E]">
                    <HeartPulse className={`h-4 w-4 ${s.injuriesEnabled ? 'text-[#B91C1C]' : 'text-[#52525B]'}`} />
                    Injury Simulation
                  </div>
                  <p className="mt-1 text-[11px] text-[#52525B]">
                    Players can suffer mid-game or series injuries based on durability &amp; heavy minutes (&gt;42m).
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase ${
                    s.injuriesEnabled ? 'bg-[#DC2626] text-white' : 'bg-[#E7E0D0] text-[#52525B]'
                  }`}
                >
                  {s.injuriesEnabled ? 'ON' : 'OFF'}
                </span>
              </button>

              {/* Playoff / Finals Series Format */}
              <div className="rounded-none border-2 border-[#0E0E0E] bg-[#FAF7F0] p-4">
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
                      className={`rounded-none border-2 py-2 text-[11px] font-bold transition ${
                        s.seriesLength === opt.val
                          ? 'border-[#0E0E0E] bg-[#FEF08A] text-[#0E0E0E]'
                          : 'border-[#0E0E0E] bg-[#FFFFFF] text-[#52525B] hover:border-[#0E0E0E]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Blind Reveal Timing */}
              {isBlindFamily && (
                <div className="rounded-none border-2 border-[#0E0E0E] bg-[#FAF7F0] p-4">
                  <div className="mb-2 text-xs font-bold uppercase tracking-wider text-[#27272A]">
                    Blind Reveal Timing
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ blindRevealTiming: 'end' })}
                      className={`rounded-none border-2 px-2.5 py-2 text-xs font-bold ${
                        s.blindRevealTiming === 'end'
                          ? 'border-[#0E0E0E] bg-[#FEF08A] text-[#0E0E0E]'
                          : 'border-[#0E0E0E] bg-[#FFFFFF] text-[#52525B]'
                      }`}
                    >
                      Grand Reveal at End
                    </button>
                    <button
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ blindRevealTiming: 'on-win' })}
                      className={`rounded-none border-2 px-2.5 py-2 text-xs font-bold ${
                        s.blindRevealTiming === 'on-win'
                          ? 'border-[#0E0E0E] bg-[#FACC15] text-[#0E0E0E]'
                          : 'border-[#0E0E0E] bg-[#FFFFFF] text-[#52525B]'
                      }`}
                    >
                      Reveal on Win
                    </button>
                  </div>
                </div>
              )}

              {/* Auctioneer Mode (Online) */}
              {room.playStyle === 'online' && supportsCustomHost && (
                <div className="rounded-none border-2 border-[#0E0E0E] bg-[#FAF7F0] p-4">
                  <div className="mb-2 text-xs font-bold uppercase tracking-wider text-[#27272A]">
                    Auctioneer
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ hostMode: 'auto' })}
                      className={`rounded-none border-2 px-2.5 py-2 text-xs font-bold ${
                        s.hostMode === 'auto'
                          ? 'border-[#0E0E0E] bg-[#DCFCE7] text-[#15803D]'
                          : 'border-[#0E0E0E] bg-[#FFFFFF] text-[#52525B]'
                      }`}
                    >
                      Auto (All Play)
                    </button>
                    <button
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ hostMode: 'custom-host' })}
                      className={`rounded-none border-2 px-2.5 py-2 text-xs font-bold ${
                        s.hostMode === 'custom-host'
                          ? 'border-[#0E0E0E] bg-[#FACC15] text-[#0E0E0E]'
                          : 'border-[#0E0E0E] bg-[#FFFFFF] text-[#52525B]'
                      }`}
                    >
                      Human Host + Clues
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>
          </>
          )}
        </div>

        {/* Right: Managers Panel & Tip Off */}
        <div className="lg:col-span-4">
          <div className="sticky top-20 rounded-none border-2 border-[#0E0E0E] bg-[#FFFFFF] p-5 shadow-[4px_4px_0_#0E0E0E]">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h2 className="font-display text-xl font-bold uppercase text-[#0E0E0E] sm:text-2xl">
                Managers ({room.managers.length}/6)
              </h2>
              <span className="shrink-0 whitespace-nowrap rounded-full bg-[#E7E0D0] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#27272A]">
                Min 2 to Start
              </span>
            </div>

            <div className="space-y-2.5">
              {room.managers.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-2 rounded-none border-2 border-[#0E0E0E] bg-[#FAF7F0] px-3.5 py-2.5"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-none text-sm font-bold ${
                        m.isBot
                          ? 'bg-[#FACC15] text-[#0E0E0E]'
                          : m.isHostSeat
                          ? 'bg-[#FEF08A] text-[#0E0E0E]'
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
                          className="w-full rounded-none border-2 border-transparent bg-transparent px-1 py-0.5 text-sm font-bold text-[#0E0E0E] hover:border-[#0E0E0E] focus:border-[#FF4D00] focus:bg-[#FAF7F0] focus:outline-none"
                        />
                      ) : (
                        <div className="truncate text-sm font-bold text-[#0E0E0E]">
                          {m.name}{' '}
                          {m.isYou && room.playStyle === 'online' && (
                            <span className="text-[10px] font-bold uppercase text-[#0E0E0E]">(You)</span>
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
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-none text-[#52525B] transition hover:bg-[#FECACA] hover:text-red-400"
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
                  className="min-w-0 flex-1 rounded-none border-2 border-[#0E0E0E] bg-[#FAF7F0] px-3 py-2 text-sm text-[#0E0E0E] placeholder:text-[#71717A] focus:border-emerald-400 focus:outline-none"
                />
                <button
                  type="submit"
                  className="flex shrink-0 items-center gap-1 rounded-none bg-[#DCFCE7] px-3 py-2 text-xs font-bold text-[#15803D] transition hover:bg-[#BBF7D0]"
                >
                  <UserPlus className="h-4 w-4" /> Add
                </button>
              </form>
            )}

            {/* Add CPU Bot */}
            {isHost && room.managers.length < 6 && (
              <button
                onClick={onAddBot}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-none border-2 border-dashed border-[#0E0E0E] bg-[#FACC15] py-2.5 text-xs font-bold uppercase tracking-wider text-[#0E0E0E] transition hover:border-[#0E0E0E] hover:bg-[#FDE047]"
              >
                <Plus className="h-4 w-4" /> Add CPU Bot GM
              </button>
            )}

            {error && (
              <div className="mt-3 rounded-none border-2 border-[#0E0E0E] bg-[#FEE2E2] px-3 py-2 text-xs font-medium text-[#B91C1C]">
                {error}
              </div>
            )}

            {/* Tip Off CTA */}
            {isHost ? (
              <button
                disabled={!canStart}
                onClick={onStart}
                className="mt-5 flex w-full items-center justify-center gap-2 rounded-none border-2 border-[#0E0E0E] bg-[#FF4D00] py-3.5 font-display text-xl font-bold uppercase tracking-wide text-white transition hover:bg-[#E04400] disabled:cursor-not-allowed disabled:bg-[#D4CFC4] disabled:text-[#52525B]"
              >
                <Play className="h-6 w-6 fill-current" />
                {s.mode === 'deep-cut-duel' ? 'Tip Off Duel' : 'Tip Off Draft'}
              </button>
            ) : (
              <div className="mt-5 rounded-none border-2 border-[#0E0E0E] bg-[#FAF7F0] p-4 text-center text-sm font-semibold text-[#27272A]">
                Waiting for host to start the draft...
              </div>
            )}

            {/* Friend League Code (Persistent in Neon Postgres) */}
            <div className="mt-4 rounded-none border-2 border-[#0E0E0E] bg-[#FAF7F0] p-3">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="font-mono-num text-[10px] font-bold uppercase tracking-wider text-[#0E0E0E]">
                  Friend League Code
                </span>
                <span className="font-mono-num text-[9px] font-bold uppercase text-[#15803D]">
                  All-Time DB
                </span>
              </div>
              <input
                type="text"
                maxLength={12}
                disabled={!isHost}
                value={s.leagueCode || ''}
                onChange={(e) =>
                  onUpdateSettings({
                    leagueCode: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''),
                  })
                }
                placeholder="Optional (e.g. SQUAD26)"
                className="min-h-[38px] w-full rounded-none border-2 border-[#0E0E0E] bg-[#FFFFFF] px-2.5 py-2 font-mono-num text-xs font-bold uppercase tracking-widest text-[#0E0E0E] placeholder:font-sans placeholder:font-normal placeholder:tracking-normal placeholder:text-[#71717A] focus:border-[#FF4D00] focus:outline-none disabled:opacity-60"
              />
              {room.leagueStandings && room.leagueStandings.length > 0 && (
                <div className="mt-2.5 space-y-1 border-t border-[#0E0E0E] pt-2">
                  <div className="font-mono-num text-[9px] font-bold uppercase text-[#52525B]">
                    All-Time Standings ({s.leagueCode})
                  </div>
                  {room.leagueStandings.slice(0, 6).map((st, idx) => (
                    <div key={st.playerKey} className="flex items-center justify-between bg-[#FFFFFF] px-2 py-1 text-[11px]">
                      <span className="font-bold text-[#0E0E0E]">
                        #{idx + 1} {st.name}
                      </span>
                      <span className="font-mono-num text-[10px] font-bold text-[#0E0E0E]">
                        {st.titles}W / {st.draftsPlayed}G
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Session Leaderboard (persists across rematches!) */}
            {room.sessionLeaderboard && room.sessionLeaderboard.length > 0 && (
              <div className="mt-5 rounded-none border-2 border-[#0E0E0E] bg-[#FAF7F0] p-3.5">
                <div className="mb-2 flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#0E0E0E]">
                  <Trophy className="h-3.5 w-3.5" />
                  Room Leaderboard
                </div>
                <div className="space-y-1.5">
                  {room.sessionLeaderboard.map((entry, idx) => (
                    <div
                      key={`${entry.name}-${idx}`}
                      className="flex items-center justify-between rounded-none bg-[#FFFFFF] px-2.5 py-1.5 text-xs"
                    >
                      <span className="flex items-center gap-1.5 font-semibold text-[#0E0E0E]">
                        {idx === 0 && <Crown className="h-3 w-3 text-[#0E0E0E]" />}
                        {entry.name}
                      </span>
                      <span className="font-mono-num text-[11px] font-bold text-[#0E0E0E]">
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
      <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-3 border-t-2 border-[#0E0E0E] bg-[#FAF7F0] px-3 py-2.5 shadow-[0_-3px_0_#0E0E0E] lg:hidden">
        <div className="min-w-0 font-mono-num text-[11px] font-bold uppercase text-[#0E0E0E]">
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
            onClick={onStart}
            className="zine-btn flex min-h-[40px] shrink-0 items-center gap-1.5 bg-[#FF4D00] px-4 py-2 font-display text-sm font-bold uppercase tracking-wide text-white disabled:cursor-not-allowed disabled:bg-[#D4CFC4] disabled:text-[#52525B]"
          >
            <Play className="h-4 w-4 fill-current" />
            {s.mode === 'deep-cut-duel' ? 'Tip Off' : 'Tip Off Draft'}
          </button>
        ) : (
          <span className="shrink-0 border-2 border-[#0E0E0E] bg-[#FFFFFF] px-3 py-2 font-mono-num text-[10px] font-bold uppercase text-[#52525B]">
            Waiting...
          </span>
        )}
      </div>
    </div>
  );
}
