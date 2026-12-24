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
    <div className="mx-auto max-w-7xl px-4 py-6 pb-20">
      {/* Top Invite Banner */}
      <div className="mb-6 flex flex-col justify-between gap-4 rounded-xl border border-zinc-800 bg-[#121419] p-5 lg:flex-row lg:items-center">
        <div>
          <div className="mb-1 flex items-center gap-2 text-xs font-medium text-zinc-400">
            <Users className="h-3.5 w-3.5 text-[#F97316]" />
            {room.playStyle === 'online' ? 'Online Lobby' : 'Local / Vs Bots Lobby'}
          </div>
          <h1 className="font-display text-3xl font-bold uppercase text-white sm:text-4xl">
            Draft Lobby
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            {isHost
              ? 'Pick a mode, configure rules, and share the link.'
              : `Waiting for ${room.hostName} to start.`}
          </p>
        </div>

        <div className="flex flex-col items-start gap-2 lg:items-end">
          <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-slate-700 bg-slate-950/90 px-4 py-2.5">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                Room Code
              </div>
              <div className="font-mono-num text-2xl font-extrabold tracking-[0.25em] text-amber-400">
                {streamerMode ? '••••' : room.code}
              </div>
            </div>
            <button
              onClick={copyLink}
              className="flex items-center gap-1.5 rounded-xl bg-amber-400 px-3 py-2 text-xs font-extrabold uppercase tracking-wider text-slate-950 transition hover:bg-amber-300"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied!' : 'Copy Invite'}
            </button>
          </div>
          {hasPublicInternetUrl && (
            <div className="flex max-w-full items-center gap-1.5 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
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
          <section className="rounded-xl border border-zinc-800 bg-[#121419] p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-xl font-bold uppercase text-white">
                1. Draft Mode
              </h2>
              {!isHost && (
                <span className="text-[11px] font-semibold text-slate-400">Host controls rules</span>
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
                    className={`flex flex-col rounded-2xl border p-3.5 text-left transition ${
                      active
                        ? 'border-amber-400 bg-amber-500/15 ring-1 ring-amber-400/50'
                        : 'border-slate-800 bg-slate-950/60 hover:border-slate-600'
                    } ${!isHost ? 'cursor-default opacity-80' : ''}`}
                  >
                    <div className="mb-1.5 flex items-center justify-between">
                      <Icon className={`h-4 w-4 ${active ? 'text-amber-300' : 'text-slate-400'}`} />
                      <span className="text-[9px] font-extrabold uppercase tracking-wider text-amber-300/90">
                        {meta.badge}
                      </span>
                    </div>
                    <div className="font-display text-base font-bold uppercase text-white">
                      {meta.title}
                    </div>
                    <div className="mt-1 text-[11px] leading-snug text-slate-400">
                      {meta.inspiration}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. Roster Format & Player Pool (hidden in Deep Cut Duel) */}
          {s.mode === 'deep-cut-duel' ? (
            <section className="rounded-xl border border-zinc-800 bg-[#121419] p-5">
              <div className="mb-1.5 flex items-center gap-2 text-xs font-medium text-zinc-400">
                <Swords className="h-3.5 w-3.5 text-[#F97316]" /> Live Trivia Duel
              </div>
              <h2 className="font-display text-2xl font-bold uppercase text-white">
                Deep Cut Duel Rules
              </h2>
              <p className="mt-1 text-sm text-slate-300">
                Everyone races the exact same <strong>7 prompts</strong> from all <strong>5,200+ NBA players</strong>. No autocomplete list — pure ball knowledge with fuzzy typo autocorrect! Answers stay hidden until everyone locks in.
              </p>
              <div className="mt-4 rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                    Shot Clock Timer per Prompt
                  </span>
                  <span className="font-mono-num text-xl font-extrabold text-amber-400">
                    {s.shotClockSeconds}s
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {[15, 20, 25, 30].map((sec) => (
                    <button
                      key={sec}
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ shotClockSeconds: sec })}
                      className={`rounded-xl border py-2 font-mono-num text-xs font-bold transition ${
                        s.shotClockSeconds === sec
                          ? 'border-violet-400 bg-violet-500/25 text-violet-200'
                          : 'border-slate-800 bg-slate-900 text-slate-400 hover:border-slate-600'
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
            <div className="rounded-xl border border-zinc-800 bg-[#121419] p-5">
              <h2 className="mb-3 font-display text-xl font-bold uppercase text-white">
                2. Roster Size (5–10)
              </h2>
              <div className="grid grid-cols-3 gap-2">
                {([5, 6, 7, 8, 9, 10] as const).map((val) => {
                  const bench = val - 5;
                  const sub = bench === 0 ? 'Starting 5' : `5 + ${bench} Bench`;
                  return (
                    <button
                      key={val}
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ rosterSize: val })}
                      className={`rounded-xl border p-2.5 text-left transition ${
                        s.rosterSize === val
                          ? 'border-amber-400 bg-amber-500/15'
                          : 'border-slate-800 bg-slate-950/60 hover:border-slate-600'
                      }`}
                    >
                      <div className="font-display text-lg font-bold uppercase leading-tight text-white">
                        {val} Players
                      </div>
                      <div className="text-[10px] font-medium text-slate-400">{sub}</div>
                    </button>
                  );
                })}
              </div>

              <div className="mt-3">
                <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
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
                      className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                        s.positionMode === opt.val
                          ? 'border-emerald-400 bg-emerald-500/15 text-emerald-200'
                          : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-600'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Player Pool */}
            <div className="rounded-xl border border-zinc-800 bg-[#121419] p-5">
              <h2 className="mb-3 font-display text-xl font-bold uppercase text-white">
                3. Player Pool
              </h2>
              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(POOL_LABELS) as PoolPreset[]).map((key) => {
                  const info = POOL_LABELS[key];
                  const active = s.poolPreset === key;
                  return (
                    <button
                      key={key}
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ poolPreset: key })}
                      className={`rounded-xl border p-2.5 text-left transition ${
                        active
                          ? 'border-sky-400 bg-sky-500/15 text-white'
                          : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <div className="text-xs font-bold">{info.label}</div>
                      <div className="mt-0.5 line-clamp-1 text-[10px] text-slate-400">{info.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* 3. Budget, Force-Dump & Auction Rules */}
          <section className="rounded-xl border border-zinc-800 bg-[#121419] p-5">
            <h2 className="mb-4 font-display text-xl font-bold uppercase text-white">
              4. Budget &amp; House Rules
            </h2>

            <div className="grid gap-4 sm:grid-cols-2">
              {/* Starting Budget */}
              {s.mode !== 'random-team-snake' && (() => {
                const recBudget = s.mode === 'salary-cap' ? s.rosterSize * 3 : 20 + (s.rosterSize - 5) * 2;
                const presets = Array.from(
                  new Set([
                    Math.max(10, recBudget - (s.mode === 'salary-cap' ? 3 : 4)),
                    recBudget,
                    recBudget + (s.mode === 'salary-cap' ? 3 : 4),
                    recBudget + (s.mode === 'salary-cap' ? 6 : 8),
                  ])
                ).sort((a, b) => a - b);
                return (
                  <div className="rounded-2xl border border-slate-800 bg-slate-950/65 p-4">
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                        {s.mode === 'salary-cap' ? 'Salary Cap Limit' : 'Starting Budget'}
                      </span>
                      <span className="font-mono-num text-xl font-extrabold text-emerald-400">
                        ${s.startingBudget}
                      </span>
                    </div>
                    <div className="mb-2 flex items-center justify-between text-[11px]">
                      <span className="text-zinc-400">
                        Recommended for {s.rosterSize}P:{' '}
                        <strong className="font-mono-num text-emerald-300">${recBudget}</strong>
                      </span>
                      {s.startingBudget !== recBudget && isHost && (
                        <button
                          type="button"
                          onClick={() => onUpdateSettings({ startingBudget: recBudget })}
                          className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300 hover:bg-emerald-500/25"
                        >
                          Use ${recBudget}
                        </button>
                      )}
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={80}
                      disabled={!isHost}
                      value={s.startingBudget}
                      onChange={(e) => onUpdateSettings({ startingBudget: Number(e.target.value) })}
                      className="w-full accent-emerald-400"
                    />
                    <div className="mt-2 flex gap-1.5">
                      {presets.map((v) => (
                        <button
                          key={v}
                          disabled={!isHost}
                          onClick={() => onUpdateSettings({ startingBudget: v })}
                          className={`flex-1 rounded-lg border py-1 font-mono-num text-[11px] font-bold transition ${
                            s.startingBudget === v
                              ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                              : 'border-slate-800 bg-slate-900 text-slate-400 hover:border-slate-600'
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
                <div className="rounded-2xl border border-slate-800 bg-slate-950/65 p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                      Shot Clock Timer
                    </span>
                    <span className="font-mono-num text-xl font-extrabold text-amber-400">
                      {s.shotClockSeconds}s
                    </span>
                  </div>
                  <div className="mt-3 grid grid-cols-5 gap-1.5">
                    {[10, 15, 20, 25, 30].map((sec) => (
                      <button
                        key={sec}
                        disabled={!isHost}
                        onClick={() => onUpdateSettings({ shotClockSeconds: sec })}
                        className={`rounded-lg border py-2 font-mono-num text-xs font-bold transition ${
                          s.shotClockSeconds === sec
                            ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                            : 'border-slate-800 bg-slate-900 text-slate-400 hover:border-slate-600'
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
                <div className="rounded-2xl border border-slate-800 bg-slate-950/65 p-4">
                  <div className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-300">
                    Low-Cash Rule
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ budgetRule: 'shorts-zero' })}
                      className={`rounded-xl border p-2.5 text-left transition ${
                        s.budgetRule === 'shorts-zero'
                          ? 'border-emerald-400 bg-emerald-500/15'
                          : 'border-slate-800 bg-slate-900 text-slate-400'
                      }`}
                    >
                      <div className="text-xs font-bold text-white">Spend to $0</div>
                      <div className="text-[10px] text-slate-400">Leftover deals fill empty spots</div>
                    </button>
                    <button
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ budgetRule: 'reserve-one' })}
                      className={`rounded-xl border p-2.5 text-left transition ${
                        s.budgetRule === 'reserve-one'
                          ? 'border-amber-400 bg-amber-500/15'
                          : 'border-slate-800 bg-slate-900 text-slate-400'
                      }`}
                    >
                      <div className="text-xs font-bold text-white">$1 Reserve</div>
                      <div className="text-[10px] text-slate-400">Keep $1 per open spot</div>
                    </button>
                  </div>
                </div>
              )}

              {/* NEW: Pay to Give Opponent the Player */}
              {isAuctionStyle && (
                <button
                  disabled={!isHost}
                  onClick={() => onUpdateSettings({ allowForceDump: !s.allowForceDump })}
                  className={`flex items-start justify-between gap-3 rounded-2xl border p-4 text-left transition ${
                    s.allowForceDump
                      ? 'border-rose-500/60 bg-gradient-to-br from-rose-500/20 to-orange-500/10'
                      : 'border-slate-800 bg-slate-950/65'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-white">
                      <Flame className={`h-4 w-4 ${s.allowForceDump ? 'text-rose-400' : 'text-slate-500'}`} />
                      Pay to Force on Opponent
                    </div>
                    <p className="mt-1 text-[11px] leading-snug text-slate-300">
                      Spend cash to dump a bad/trap player onto an opponent’s open roster spot!
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase ${
                      s.allowForceDump
                        ? 'bg-rose-500 text-white'
                        : 'bg-slate-800 text-slate-400'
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
                  className={`flex items-start justify-between gap-3 rounded-2xl border p-4 text-left transition ${
                    s.powerUpsEnabled
                      ? 'border-sky-500/50 bg-sky-500/12'
                      : 'border-slate-800 bg-slate-950/65'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-white">
                      <Zap className={`h-4 w-4 ${s.powerUpsEnabled ? 'text-sky-400' : 'text-slate-500'}`} />
                      1-Per-Game Power-Ups
                    </div>
                    <p className="mt-1 text-[11px] text-slate-300">
                      Each GM gets 1 Re-Spin, Freeze (6s), or Blind Swap!
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase ${
                      s.powerUpsEnabled ? 'bg-sky-400 text-slate-950' : 'bg-slate-800 text-slate-400'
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
                  className={`flex items-start justify-between gap-3 rounded-2xl border p-4 text-left transition ${
                    s.packageDealsEnabled
                      ? 'border-violet-500/50 bg-violet-500/12'
                      : 'border-slate-800 bg-slate-950/65'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-white">
                      <Package className={`h-4 w-4 ${s.packageDealsEnabled ? 'text-violet-400' : 'text-slate-500'}`} />
                      Package Deal Lots
                    </div>
                    <p className="mt-1 text-[11px] text-slate-300">
                      Random 2-player bundles (Star + Trap) filling 2 spots at once!
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase ${
                      s.packageDealsEnabled ? 'bg-violet-400 text-slate-950' : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {s.packageDealsEnabled ? 'ON' : 'OFF'}
                  </span>
                </button>
              )}

              {/* Show Tiers & OVR */}
              <button
                disabled={!isHost}
                onClick={() => onUpdateSettings({ showRatings: s.showRatings === false })}
                className={`flex items-start justify-between gap-3 rounded-2xl border p-4 text-left transition ${
                  s.showRatings !== false
                    ? 'border-emerald-500/45 bg-emerald-500/10'
                    : 'border-slate-800 bg-slate-950/65'
                }`}
              >
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-white">
                    <BarChart3 className={`h-4 w-4 ${s.showRatings !== false ? 'text-emerald-400' : 'text-slate-500'}`} />
                    Show Tiers &amp; OVR
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Turn OFF to hide Tier badges &amp; OVR ratings — judge purely off ball knowledge!
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase ${
                    s.showRatings !== false ? 'bg-emerald-400 text-slate-950' : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {s.showRatings !== false ? 'ON' : 'OFF'}
                </span>
              </button>

              {/* Show Player Stats */}
              <button
                disabled={!isHost}
                onClick={() => onUpdateSettings({ showStats: s.showStats === false })}
                className={`flex items-start justify-between gap-3 rounded-2xl border p-4 text-left transition ${
                  s.showStats !== false
                    ? 'border-sky-500/45 bg-sky-500/10'
                    : 'border-slate-800 bg-slate-950/65'
                }`}
              >
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-white">
                    <EyeOff className={`h-4 w-4 ${s.showStats !== false ? 'text-sky-400' : 'text-slate-500'}`} />
                    Show Player Stats
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Turn OFF to hide PPG, RPG, APG &amp; accolades — draft purely off names!
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase ${
                    s.showStats !== false ? 'bg-sky-400 text-slate-950' : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {s.showStats !== false ? 'ON' : 'OFF'}
                </span>
              </button>

              {/* OOP Penalty */}
              <button
                disabled={!isHost}
                onClick={() => onUpdateSettings({ oopPenaltyEnabled: !s.oopPenaltyEnabled })}
                className={`flex items-start justify-between gap-3 rounded-2xl border p-4 text-left transition ${
                  s.oopPenaltyEnabled
                    ? 'border-amber-500/40 bg-amber-500/10'
                    : 'border-slate-800 bg-slate-950/65'
                }`}
              >
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-white">
                    <ShieldAlert className={`h-4 w-4 ${s.oopPenaltyEnabled ? 'text-amber-400' : 'text-slate-500'}`} />
                    Out-of-Position Penalty
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Playing a PG at Center costs -3 OVR (can swap slots anytime).
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase ${
                    s.oopPenaltyEnabled ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {s.oopPenaltyEnabled ? 'ON' : 'OFF'}
                </span>
              </button>

              {/* Minutes Allocation Toggle */}
              <button
                disabled={!isHost}
                onClick={() => onUpdateSettings({ minutesAllocationEnabled: s.minutesAllocationEnabled === false })}
                className={`flex items-start justify-between gap-3 rounded-2xl border p-4 text-left transition ${
                  s.minutesAllocationEnabled !== false
                    ? 'border-[#F97316]/50 bg-[#F97316]/10'
                    : 'border-slate-800 bg-slate-950/65'
                }`}
              >
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-white">
                    <Clock className={`h-4 w-4 ${s.minutesAllocationEnabled !== false ? 'text-[#F97316]' : 'text-slate-500'}`} />
                    Minutes Allocation
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    ON lets you edit rotation minutes (heavy load &gt;38m adds fatigue). OFF uses balanced auto-rotations.
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase ${
                    s.minutesAllocationEnabled !== false ? 'bg-[#F97316] text-zinc-950' : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {s.minutesAllocationEnabled !== false ? 'ON' : 'OFF'}
                </span>
              </button>

              {/* Injury Simulation (Opt-In) */}
              <button
                disabled={!isHost}
                onClick={() => onUpdateSettings({ injuriesEnabled: !s.injuriesEnabled })}
                className={`flex items-start justify-between gap-3 rounded-2xl border p-4 text-left transition ${
                  s.injuriesEnabled
                    ? 'border-rose-500/50 bg-rose-500/12'
                    : 'border-slate-800 bg-slate-950/65'
                }`}
              >
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-white">
                    <HeartPulse className={`h-4 w-4 ${s.injuriesEnabled ? 'text-rose-400' : 'text-slate-500'}`} />
                    Injury Simulation
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Players can suffer mid-game or series injuries based on durability &amp; heavy minutes (&gt;42m).
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase ${
                    s.injuriesEnabled ? 'bg-rose-500 text-white' : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {s.injuriesEnabled ? 'ON' : 'OFF'}
                </span>
              </button>

              {/* Playoff / Finals Series Format */}
              <div className="rounded-2xl border border-slate-800 bg-slate-950/65 p-4">
                <div className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-300">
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
                      className={`rounded-xl border py-2 text-[11px] font-bold transition ${
                        s.seriesLength === opt.val
                          ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                          : 'border-slate-800 bg-slate-900 text-slate-400 hover:border-slate-600'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Blind Reveal Timing */}
              {isBlindFamily && (
                <div className="rounded-2xl border border-slate-800 bg-slate-950/65 p-4">
                  <div className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-300">
                    Blind Reveal Timing
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ blindRevealTiming: 'end' })}
                      className={`rounded-xl border px-2.5 py-2 text-xs font-bold ${
                        s.blindRevealTiming === 'end'
                          ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                          : 'border-slate-800 bg-slate-900 text-slate-400'
                      }`}
                    >
                      Grand Reveal at End
                    </button>
                    <button
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ blindRevealTiming: 'on-win' })}
                      className={`rounded-xl border px-2.5 py-2 text-xs font-bold ${
                        s.blindRevealTiming === 'on-win'
                          ? 'border-sky-400 bg-sky-500/15 text-sky-200'
                          : 'border-slate-800 bg-slate-900 text-slate-400'
                      }`}
                    >
                      Reveal on Win
                    </button>
                  </div>
                </div>
              )}

              {/* Auctioneer Mode (Online) */}
              {room.playStyle === 'online' && supportsCustomHost && (
                <div className="rounded-2xl border border-slate-800 bg-slate-950/65 p-4">
                  <div className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-300">
                    Auctioneer
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ hostMode: 'auto' })}
                      className={`rounded-xl border px-2.5 py-2 text-xs font-bold ${
                        s.hostMode === 'auto'
                          ? 'border-emerald-400 bg-emerald-500/15 text-emerald-200'
                          : 'border-slate-800 bg-slate-900 text-slate-400'
                      }`}
                    >
                      Auto (All Play)
                    </button>
                    <button
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ hostMode: 'custom-host' })}
                      className={`rounded-xl border px-2.5 py-2 text-xs font-bold ${
                        s.hostMode === 'custom-host'
                          ? 'border-violet-400 bg-violet-500/15 text-violet-200'
                          : 'border-slate-800 bg-slate-900 text-slate-400'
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
          <div className="sticky top-20 rounded-xl border border-zinc-800 bg-[#121419] p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-2xl font-bold uppercase text-white">
                Managers ({room.managers.length}/6)
              </h2>
              <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-300">
                Min 2 to Start
              </span>
            </div>

            <div className="space-y-2.5">
              {room.managers.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-950/75 px-3.5 py-2.5"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-bold ${
                        m.isBot
                          ? 'bg-sky-500/20 text-sky-300'
                          : m.isHostSeat
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-emerald-500/20 text-emerald-300'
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
                          className="w-full rounded-lg border border-transparent bg-transparent px-1 py-0.5 text-sm font-bold text-white hover:border-slate-700 focus:border-amber-400 focus:bg-slate-900 focus:outline-none"
                        />
                      ) : (
                        <div className="truncate text-sm font-bold text-white">
                          {m.name}{' '}
                          {m.isYou && room.playStyle === 'online' && (
                            <span className="text-[10px] font-bold uppercase text-amber-400">(You)</span>
                          )}
                        </div>
                      )}
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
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
                      className="rounded-lg p-1.5 text-slate-500 transition hover:bg-red-500/15 hover:text-red-400"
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
                  className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                />
                <button
                  type="submit"
                  className="flex shrink-0 items-center gap-1 rounded-xl bg-emerald-500/20 px-3 py-2 text-xs font-bold text-emerald-300 transition hover:bg-emerald-500/30"
                >
                  <UserPlus className="h-4 w-4" /> Add
                </button>
              </form>
            )}

            {/* Add CPU Bot */}
            {isHost && room.managers.length < 6 && (
              <button
                onClick={onAddBot}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-sky-500/45 bg-sky-500/10 py-2.5 text-xs font-bold uppercase tracking-wider text-sky-300 transition hover:border-sky-400 hover:bg-sky-500/20"
              >
                <Plus className="h-4 w-4" /> Add CPU Bot GM
              </button>
            )}

            {error && (
              <div className="mt-3 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-300">
                {error}
              </div>
            )}

            {/* Tip Off CTA */}
            {isHost ? (
              <button
                disabled={!canStart}
                onClick={onStart}
                className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-[#F97316] py-3.5 font-display text-xl font-bold uppercase tracking-wide text-zinc-950 transition hover:bg-orange-400 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Play className="h-6 w-6 fill-slate-950" />
                {s.mode === 'deep-cut-duel' ? 'Tip Off Duel' : 'Tip Off Draft'}
              </button>
            ) : (
              <div className="mt-5 rounded-2xl border border-slate-700 bg-slate-950/70 p-4 text-center text-sm font-semibold text-slate-300">
                Waiting for host to start the draft...
              </div>
            )}

            {/* Session Leaderboard (persists across rematches!) */}
            {room.sessionLeaderboard && room.sessionLeaderboard.length > 0 && (
              <div className="mt-5 rounded-2xl border border-amber-500/30 bg-slate-950/75 p-3.5">
                <div className="mb-2 flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.2em] text-amber-300">
                  <Trophy className="h-3.5 w-3.5" />
                  Room Leaderboard
                </div>
                <div className="space-y-1.5">
                  {room.sessionLeaderboard.map((entry, idx) => (
                    <div
                      key={`${entry.name}-${idx}`}
                      className="flex items-center justify-between rounded-lg bg-slate-900/90 px-2.5 py-1.5 text-xs"
                    >
                      <span className="flex items-center gap-1.5 font-semibold text-white">
                        {idx === 0 && <Crown className="h-3 w-3 text-amber-400" />}
                        {entry.name}
                      </span>
                      <span className="font-mono-num text-[11px] font-bold text-amber-300">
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
    </div>
  );
}
