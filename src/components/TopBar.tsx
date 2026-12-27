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
  Smile,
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
    <svg viewBox="0 0 32 32" className="h-7 w-7 shrink-0" aria-hidden="true">
      <rect width="32" height="32" rx="5" fill="#D9480F" />
      <circle cx="16" cy="16" r="8.8" fill="none" stroke="#FFFFFF" strokeWidth="2" />
      <path
        d="M7.2 16h17.6M16 7.2v17.6M9.6 9.8c3.6 3.3 3.6 9.1 0 12.4M22.4 9.8c-3.6 3.3-3.6 9.1 0 12.4"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="1.5"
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
    <header className="sticky top-0 z-40 border-b border-[#E2DFD7] bg-[#FFFFFF]">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 px-3 sm:gap-4 sm:px-4">
        {/* Brand + Mode Tabs */}
        <div className="flex min-w-0 items-center gap-4 sm:gap-6">
          <button
            onClick={onLeave}
            className="flex shrink-0 items-center gap-2 text-left focus:outline-none"
            title="HoopDuel Home"
          >
            <HoopLogoMark />
            <span
              className={`${
                room ? 'hidden sm:inline' : ''
              } font-display text-xl font-bold uppercase leading-none tracking-tight text-[#141413]`}
            >
              Hoop<span className="text-[#D9480F]">Duel</span>
            </span>
          </button>

          {!room && onNavigateSolo && (
            <nav className="hidden h-14 items-center gap-5 sm:flex">
              {([
                { id: 'home' as const, label: 'Play' },
                { id: 'deep-cut' as const, label: 'Deep Cut 7' },
                { id: 'daily-cap' as const, label: '$15 Dynasty' },
                { id: 'how-to-play' as const, label: 'Rules' },
              ]).map((tab) => {
                const active = soloView === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => onNavigateSolo(tab.id)}
                    className={`flex h-full items-center border-b-2 px-0.5 text-[13px] font-medium transition ${
                      active
                        ? 'border-[#D9480F] text-[#141413]'
                        : 'border-transparent text-[#64625D] hover:text-[#141413]'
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
            <span className="rounded bg-[#141413] px-2 py-0.5 text-[11px] font-medium text-white">
              {MODE_META[room.settings.mode].short}
            </span>
            {room.settings.mode !== 'deep-cut-duel' && (
              <span className="rounded border border-[#D6D3CB] bg-[#F4F3EE] px-2 py-0.5 font-mono-num text-[11px] font-medium text-[#141413]">
                {room.settings.rosterSize}P •{' '}
                {room.settings.positionMode === 'flex' ? 'G/G/F/F/C' : 'PG–C'}
              </span>
            )}
            {room.spectatorsCount > 0 && (
              <span className="flex items-center gap-1 rounded border border-[#D97706]/40 bg-[#FEF3C7] px-2 py-0.5 font-mono-num text-[11px] font-medium text-[#141413]">
                <Users className="h-3 w-3" /> {room.spectatorsCount}
              </span>
            )}
          </div>
        )}

        {/* Right Controls */}
        <div className="flex shrink-0 items-center gap-1.5">
          {room && (
            <button
              onClick={handleCopyInvite}
              className="flex h-9 items-center gap-1.5 rounded-md border border-[#D97706]/40 bg-[#FEF3C7] px-2.5 font-mono-num text-[11px] font-semibold text-[#141413] transition hover:bg-[#FDE68A] sm:text-xs"
              title="Copy invite link"
            >
              <span className="hidden text-[10px] font-medium uppercase text-[#57534E] sm:inline">
                Code
              </span>
              <span className="tracking-wider sm:tracking-widest">
                {streamerMode ? '••••' : room.code}
              </span>
              {copied ? (
                <Check className="h-3.5 w-3.5 text-[#15803D]" />
              ) : (
                <Copy className="hidden h-3.5 w-3.5 text-[#57534E] sm:inline" />
              )}
            </button>
          )}

          {room && onTogglePause && (
            <button
              onClick={onTogglePause}
              className={`flex h-9 min-w-[36px] items-center justify-center gap-1 rounded-md border px-2 text-[11px] font-medium transition sm:px-2.5 ${
                room.clockPaused
                  ? 'border-[#D97706]/50 bg-[#FEF3C7] text-[#141413]'
                  : 'border-[#D6D3CB] bg-[#FFFFFF] text-[#141413] hover:bg-[#F4F3EE]'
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
              className="flex h-9 min-w-[36px] items-center justify-center gap-1 rounded-md border border-[#D6D3CB] bg-[#FFFFFF] px-2 text-[11px] font-medium text-[#141413] transition hover:border-[#141413] hover:bg-[#F4F3EE] sm:px-2.5"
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
              className={`hidden h-9 w-9 items-center justify-center rounded-md border transition sm:flex ${
                streamerMode
                  ? 'border-[#D9480F] bg-[#D9480F] text-white'
                  : 'border-[#D6D3CB] bg-[#FFFFFF] text-[#57534E] hover:border-[#141413] hover:text-[#141413]'
              }`}
              title={streamerMode ? 'Room code hidden' : 'Hide room code'}
              aria-label="Toggle Streamer Mode"
            >
              {streamerMode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          )}

          <button
            onClick={() =>
              setAvatarMode(
                avatarMode === 'caricatures'
                  ? 'jerseys'
                  : avatarMode === 'jerseys'
                  ? 'headshots'
                  : 'caricatures'
              )
            }
            className={`flex h-9 min-w-[36px] items-center justify-center gap-1.5 rounded-md border px-2 text-[11px] font-medium transition sm:px-2.5 ${
              avatarMode === 'headshots'
                ? 'border-[#141413] bg-[#141413] text-white'
                : 'border-[#D6D3CB] bg-[#F4F3EE] text-[#141413] hover:border-[#141413]'
            }`}
            title={
              avatarMode === 'caricatures'
                ? 'Switch to jersey icons'
                : avatarMode === 'jerseys'
                ? 'Switch to player photos'
                : 'Switch to caricature portraits'
            }
            aria-label="Cycle avatar style"
          >
            {avatarMode === 'caricatures' ? (
              <>
                <Smile className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Art</span>
              </>
            ) : avatarMode === 'jerseys' ? (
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
            className="flex h-9 w-9 items-center justify-center rounded-md border border-[#D6D3CB] bg-[#FFFFFF] text-[#141413] transition hover:bg-[#F4F3EE]"
            aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
          >
            {muted ? <VolumeX className="h-4 w-4 text-[#B91C1C]" /> : <Volume2 className="h-4 w-4" />}
          </button>

          {room && (
            <button
              onClick={onLeave}
              className="flex h-9 min-w-[36px] items-center justify-center gap-1 rounded-md border border-[#141413] bg-[#141413] px-2 text-[11px] font-medium text-white transition hover:bg-[#B91C1C] hover:border-[#B91C1C] sm:px-2.5"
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
        <nav className="grid grid-cols-3 gap-1 border-t border-[#E2DFD7] bg-[#F7F6F2] px-3 py-1.5 sm:hidden">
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
                className={`min-h-[36px] rounded-md border py-1.5 text-xs font-medium transition ${
                  active
                    ? 'border-[#141413] bg-[#141413] text-white'
                    : 'border-[#D6D3CB] bg-[#FFFFFF] text-[#141413]'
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
