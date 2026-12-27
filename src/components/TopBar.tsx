import { useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  Home,
  LayoutGrid,
  Pause,
  Play,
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
  onReturnToLobby?: () => void;
  onTogglePause?: () => void;
  inSoloView?: boolean;
  soloView?: string;
  onNavigateSolo?: (view: 'home' | 'deep-cut' | 'daily-cap' | 'how-to-play') => void;
}

function HoopLogoMark() {
  return (
    <svg viewBox="0 0 32 32" className="h-8 w-8 shrink-0 border-2 border-[#0E0E0E]" aria-hidden="true">
      <rect width="32" height="32" fill="#FF4D00" />
      <circle cx="16" cy="16" r="9.5" fill="none" stroke="#0E0E0E" strokeWidth="2.6" />
      <path
        d="M6.5 16h19M16 6.5v19M9.3 9.4c4 3.6 4 9.6 0 13.2M22.7 9.4c-4 3.6-4 9.6 0 13.2"
        fill="none"
        stroke="#0E0E0E"
        strokeWidth="2"
      />
    </svg>
  );
}

export function TopBar({
  room,
  muted,
  onToggleMute,
  onLeave,
  onReturnToLobby,
  onTogglePause,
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
    <header className="sticky top-0 z-40 border-b-2 border-[#0E0E0E] bg-[#FAF7F0]">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-1.5 px-3 sm:gap-4 sm:px-4">
        {/* Brand + Mode Tabs */}
        <div className="flex min-w-0 items-center gap-3 sm:gap-4">
          <button
            onClick={onLeave}
            className="flex shrink-0 items-center gap-1.5 text-left focus:outline-none sm:gap-2"
            title="HoopDuel Home"
          >
            <HoopLogoMark />
            <span
              className={`${
                room ? 'hidden sm:inline' : ''
              } font-display text-lg uppercase leading-none tracking-tight text-[#0E0E0E] sm:text-xl`}
            >
              HOOP<span className="text-[#FF4D00]">DUEL</span>
            </span>
          </button>

          {!room && onNavigateSolo && (
            <nav className="hidden items-center gap-1 sm:flex">
              {([
                { id: 'home' as const, label: 'Play' },
                { id: 'deep-cut' as const, label: 'Deep Cut 7' },
                { id: 'daily-cap' as const, label: '$15 Dynasty' },
                { id: 'how-to-play' as const, label: 'Guide' },
              ]).map((tab) => {
                const active = soloView === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => onNavigateSolo(tab.id)}
                    className={`border-2 border-[#0E0E0E] px-3 py-1 font-mono-num text-[11px] font-bold uppercase transition ${
                      active
                        ? 'bg-[#0E0E0E] text-[#FACC15]'
                        : 'bg-[#FFFFFF] text-[#0E0E0E] hover:bg-[#FACC15]'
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
            <span className="border-2 border-[#0E0E0E] bg-[#0E0E0E] px-2.5 py-0.5 font-mono-num text-[11px] font-bold uppercase text-[#F2EDE2]">
              {MODE_META[room.settings.mode].short}
            </span>
            {room.settings.mode !== 'deep-cut-duel' && (
              <span className="border-2 border-[#0E0E0E] bg-[#FFFFFF] px-2.5 py-0.5 font-mono-num text-[11px] font-bold text-[#0E0E0E]">
                {room.settings.rosterSize}-MAN •{' '}
                {room.settings.positionMode === 'flex' ? 'G/G/F/F/C' : 'PG–C'}
              </span>
            )}
            {room.spectatorsCount > 0 && (
              <span className="flex items-center gap-1 border-2 border-[#0E0E0E] bg-[#FACC15] px-2 py-0.5 font-mono-num text-[11px] font-bold text-[#0E0E0E]">
                <Users className="h-3 w-3" /> {room.spectatorsCount}
              </span>
            )}
          </div>
        )}

        {/* Right Controls */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          {room && (
            <button
              onClick={handleCopyInvite}
              className="flex h-9 items-center gap-1 border-2 border-[#0E0E0E] bg-[#FACC15] px-2 font-mono-num text-[11px] font-bold text-[#0E0E0E] shadow-[2px_2px_0_#0E0E0E] transition hover:bg-[#FDE047] sm:gap-1.5 sm:px-2.5 sm:text-xs"
              title="Copy invite link"
            >
              <span className="hidden text-[10px] uppercase sm:inline">Code</span>
              <span className="tracking-wider sm:tracking-widest">{streamerMode ? '••••' : room.code}</span>
              {copied ? (
                <Check className="h-3.5 w-3.5 text-[#15803D]" />
              ) : (
                <Copy className="hidden h-3.5 w-3.5 sm:inline" />
              )}
            </button>
          )}

          {room && onTogglePause && (
            <button
              onClick={onTogglePause}
              className={`flex h-9 min-w-[36px] items-center justify-center gap-1 border-2 border-[#0E0E0E] px-2 font-mono-num text-[11px] font-bold uppercase shadow-[2px_2px_0_#0E0E0E] transition sm:px-2.5 ${
                room.clockPaused
                  ? 'bg-[#FACC15] text-[#0E0E0E] hover:bg-[#FDE047]'
                  : 'bg-[#FFFFFF] text-[#0E0E0E] hover:bg-[#FEF08A]'
              }`}
              title={room.clockPaused ? 'Resume draft clock' : 'Pause draft clock'}
              aria-label={room.clockPaused ? 'Resume draft clock' : 'Pause draft clock'}
            >
              {room.clockPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{room.clockPaused ? 'Resume' : 'Pause'}</span>
            </button>
          )}

          {room && onReturnToLobby && (
            <button
              onClick={onReturnToLobby}
              className="flex h-9 min-w-[36px] items-center justify-center gap-1 border-2 border-[#0E0E0E] bg-[#FFFFFF] px-2 font-mono-num text-[11px] font-bold uppercase text-[#0E0E0E] shadow-[2px_2px_0_#0E0E0E] transition hover:bg-[#FF4D00] hover:text-white sm:px-2.5"
              title="Return everyone to Lobby"
              aria-label="Return to Lobby"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Lobby</span>
            </button>
          )}

          {room && (
            <button
              onClick={() => setStreamerMode(!streamerMode)}
              className={`hidden h-9 w-9 items-center justify-center border-2 border-[#0E0E0E] transition sm:flex ${
                streamerMode
                  ? 'bg-[#FF4D00] text-white'
                  : 'bg-[#FFFFFF] text-[#0E0E0E] hover:bg-[#FACC15]'
              }`}
              title={streamerMode ? 'Room code hidden' : 'Hide room code'}
              aria-label="Toggle Streamer Mode"
            >
              {streamerMode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          )}

          <button
            onClick={() => setAvatarMode(avatarMode === 'headshots' ? 'jerseys' : 'headshots')}
            className={`flex h-9 min-w-[36px] items-center justify-center gap-1 border-2 border-[#0E0E0E] px-2 font-mono-num text-[10px] font-bold uppercase transition ${
              avatarMode === 'jerseys'
                ? 'bg-[#0E0E0E] text-[#F2EDE2]'
                : 'bg-[#FFFFFF] text-[#0E0E0E] hover:bg-[#FACC15]'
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
            className="flex h-9 w-9 items-center justify-center border-2 border-[#0E0E0E] bg-[#FFFFFF] text-[#0E0E0E] transition hover:bg-[#FACC15]"
            aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
          >
            {muted ? <VolumeX className="h-4 w-4 text-[#DC2626]" /> : <Volume2 className="h-4 w-4" />}
          </button>

          {room && (
            <button
              onClick={onLeave}
              className="flex h-9 min-w-[36px] items-center justify-center gap-1 border-2 border-[#0E0E0E] bg-[#0E0E0E] px-2 font-mono-num text-[11px] font-bold uppercase text-[#F2EDE2] transition hover:bg-[#DC2626] hover:text-white sm:px-2.5"
              title="Leave room"
              aria-label="Leave room"
            >
              <Home className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Exit</span>
            </button>
          )}
        </div>
      </div>

      {/* Compact Mobile Solo Navigation Strip */}
      {!room && onNavigateSolo && (
        <nav className="grid grid-cols-3 gap-1 border-t-2 border-[#0E0E0E] bg-[#F2EDE2] px-3 py-1.5 sm:hidden">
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
                className={`min-h-[36px] border-2 border-[#0E0E0E] py-1.5 font-mono-num text-[11px] font-bold uppercase transition ${
                  active ? 'bg-[#0E0E0E] text-[#FACC15]' : 'bg-[#FFFFFF] text-[#0E0E0E]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>
      )}
    </header>
  );
}
