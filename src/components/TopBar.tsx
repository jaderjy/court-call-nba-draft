import { useState } from 'react';
import { Check, Copy, Home, Volume2, VolumeX, Gavel, Users } from 'lucide-react';
import { MODE_META, RoomState } from '../types';

interface TopBarProps {
  room: RoomState | null;
  muted: boolean;
  onToggleMute: () => void;
  onLeave: () => void;
}

export function TopBar({ room, muted, onToggleMute, onLeave }: TopBarProps) {
  const [copied, setCopied] = useState(false);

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
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#0A0D14]/88 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-2.5">
        {/* Brand */}
        <button
          onClick={onLeave}
          className="group flex items-center gap-2.5 text-left focus:outline-none"
          title="Return Home"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-600 text-slate-950 shadow-lg shadow-amber-500/20 transition-transform group-hover:scale-105">
            <Gavel className="h-5 w-5" />
          </div>
          <div className="leading-none">
            <div className="font-display text-lg font-bold tracking-wider text-white sm:text-xl">
              COURT <span className="text-amber-400">CALL</span>
            </div>
            <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-400">
              NBA Draft Arena
            </div>
          </div>
        </button>

        {/* Active Room Info */}
        {room && (
          <div className="hidden items-center gap-2 md:flex">
            <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-300">
              {MODE_META[room.settings.mode].short}
            </span>
            <span className="rounded-full border border-slate-700 bg-slate-800/70 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-300">
              {room.settings.rosterSize === 7 ? '7-Man + Bench' : '5-Man Lineup'} •{' '}
              {room.settings.positionMode === 'flex' ? 'G/G/F/F/C' : 'PG–C'}
            </span>
            {room.spectatorsCount > 0 && (
              <span className="flex items-center gap-1 rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 text-[11px] font-semibold text-sky-300">
                <Users className="h-3 w-3" /> {room.spectatorsCount}
              </span>
            )}
          </div>
        )}

        {/* Right Controls */}
        <div className="flex items-center gap-2">
          {room && (
            <button
              onClick={handleCopyInvite}
              className="flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/90 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-amber-400/60 hover:text-amber-300"
              title="Copy shareable invite link"
            >
              <span className="hidden text-[10px] uppercase tracking-wider text-slate-400 sm:inline">
                Code
              </span>
              <span className="font-mono-num text-sm font-extrabold tracking-widest text-amber-400">
                {room.code}
              </span>
              {copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-slate-400" />
              )}
            </button>
          )}

          <button
            onClick={onToggleMute}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-900/90 text-slate-300 transition hover:border-slate-500 hover:text-white"
            aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
          >
            {muted ? <VolumeX className="h-4 w-4 text-slate-500" /> : <Volume2 className="h-4 w-4 text-amber-400" />}
          </button>

          {room && (
            <button
              onClick={onLeave}
              className="flex h-9 items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/90 px-2.5 text-xs font-semibold text-slate-300 transition hover:border-red-500/50 hover:text-red-300"
              title="Leave Room"
            >
              <Home className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Exit</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
