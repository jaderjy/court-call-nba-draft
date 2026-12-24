import { useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  Home,
  Shirt,
  User,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { MODE_META, RoomState } from '../types';
import { useAvatarMode, useStreamerMode } from '../utils/avatarPrefs';

interface TopBarProps {
  room: RoomState | null;
  muted: boolean;
  onToggleMute: () => void;
  onLeave: () => void;
  inSoloView?: boolean;
  soloView?: string;
  onNavigateSolo?: (view: 'home' | 'deep-cut' | 'daily-cap') => void;
}

function HoopLogoMark() {
  return (
    <svg
      viewBox="0 0 32 32"
      className="h-8 w-8 shrink-0"
      aria-hidden="true"
    >
      <rect width="32" height="32" rx="8" fill="#F97316" />
      <circle cx="16" cy="16" r="9.5" fill="none" stroke="#0A0B0D" strokeWidth="2.4" />
      <path
        d="M6.5 16h19M16 6.5v19M9.3 9.4c4 3.6 4 9.6 0 13.2M22.7 9.4c-4 3.6-4 9.6 0 13.2"
        fill="none"
        stroke="#0A0B0D"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function TopBar({
  room,
  muted,
  onToggleMute,
  onLeave,
  inSoloView = false,
  soloView = 'home',
  onNavigateSolo,
}: TopBarProps) {
  const [copied, setCopied] = useState(false);
  const [avatarMode, setAvatarMode] = useAvatarMode();
  const [streamerMode, setStreamerMode] = useStreamerMode();

  const handleCopyInvite = () => {
    if (!room) return;
    const baseUrl = room.publicUrl || window.location.origin;
    const url = `${baseUrl}/?room=${room.code}`;
    navigator.clipboard?.writeText(url).catch(() => {
      navigator.clipboard?.writeText(room.code).catch(() => {});
    });
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-zinc-800 bg-[#0A0B0D]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 px-4 sm:gap-4">
        {/* Brand + Mode Tabs */}
        <div className="flex items-center gap-5">
          <button
            onClick={onLeave}
            className="flex items-center gap-2 text-left focus:outline-none"
            title="HoopDuel Home"
          >
            <HoopLogoMark />
            <span className="font-display text-xl font-bold tracking-wide text-white">
              HOOP<span className="text-[#F97316]">DUEL</span>
            </span>
          </button>

          {!room && onNavigateSolo && (
            <nav className="hidden items-center gap-1 sm:flex">
              {([
                { id: 'home' as const, label: 'Play' },
                { id: 'deep-cut' as const, label: 'Deep Cut 7' },
                { id: 'daily-cap' as const, label: '$15 Dynasty' },
              ]).map((tab) => {
                const active = soloView === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => onNavigateSolo(tab.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? 'bg-zinc-800 text-white'
                        : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </nav>
          )}
        </div>

        {/* Active Room Info */}
        {room && (
          <div className="hidden items-center gap-2 md:flex">
            <span className="rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-semibold text-zinc-200">
              {MODE_META[room.settings.mode].short}
            </span>
            {room.settings.mode !== 'deep-cut-duel' && (
              <span className="rounded-md border border-zinc-800 bg-[#121419] px-2.5 py-1 text-[11px] font-medium text-zinc-400">
                {room.settings.rosterSize === 7 ? '7-Man' : '5-Man'} •{' '}
                {room.settings.positionMode === 'flex' ? 'G/G/F/F/C' : 'PG–C'}
              </span>
            )}
            {room.spectatorsCount > 0 && (
              <span className="flex items-center gap-1 rounded-md border border-zinc-800 bg-[#121419] px-2 py-1 text-[11px] font-medium text-zinc-300">
                <Users className="h-3 w-3" /> {room.spectatorsCount}
              </span>
            )}
          </div>
        )}

        {/* Right Controls */}
        <div className="flex items-center gap-1.5">
          {room && (
            <button
              onClick={handleCopyInvite}
              className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-[#121419] px-2.5 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-zinc-500 hover:text-white"
              title="Copy invite link"
            >
              <span className="hidden text-[10px] uppercase tracking-wider text-zinc-500 sm:inline">
                Code
              </span>
              <span className="font-mono-num text-sm font-bold tracking-widest text-[#F97316]">
                {streamerMode ? '••••' : room.code}
              </span>
              {copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-zinc-400" />
              )}
            </button>
          )}

          {room && (
            <button
              onClick={() => setStreamerMode(!streamerMode)}
              className={`flex h-8 w-8 items-center justify-center rounded-lg border transition ${
                streamerMode
                  ? 'border-[#F97316]/60 bg-orange-500/15 text-[#F97316]'
                  : 'border-zinc-800 bg-[#121419] text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
              }`}
              title={streamerMode ? 'Room code hidden' : 'Hide room code'}
              aria-label="Toggle Streamer Mode"
            >
              {streamerMode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          )}

          <button
            onClick={() => setAvatarMode(avatarMode === 'headshots' ? 'jerseys' : 'headshots')}
            className={`flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold transition ${
              avatarMode === 'jerseys'
                ? 'border-zinc-600 bg-zinc-800 text-white'
                : 'border-zinc-800 bg-[#121419] text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
            }`}
            title={avatarMode === 'headshots' ? 'Switch to jersey icons' : 'Switch to player photos'}
            aria-label="Toggle jersey or headshot avatars"
          >
            {avatarMode === 'jerseys' ? (
              <>
                <Shirt className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Jerseys</span>
              </>
            ) : (
              <>
                <User className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Photos</span>
              </>
            )}
          </button>

          <button
            onClick={onToggleMute}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-[#121419] text-zinc-400 transition hover:border-zinc-600 hover:text-zinc-200"
            aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
          >
            {muted ? <VolumeX className="h-4 w-4 text-zinc-600" /> : <Volume2 className="h-4 w-4 text-zinc-200" />}
          </button>

          {(room || inSoloView) && (
            <button
              onClick={onLeave}
              className="flex h-8 items-center gap-1.5 rounded-lg border border-zinc-800 bg-[#121419] px-2.5 text-xs font-semibold text-zinc-300 transition hover:border-zinc-600 hover:text-white"
              title={room ? 'Leave room' : 'Home'}
            >
              <Home className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{room ? 'Exit' : 'Home'}</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
