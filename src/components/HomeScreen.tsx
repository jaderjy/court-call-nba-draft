import { useState, useEffect } from 'react';
import { DraftMode, MODE_META } from '../types';
import { getTodayDateKey, getDailyChallengeNumber } from '../../shared/soloEngine.js';
import { AdSlot } from './AdSlot';

export interface PresenceInfo {
  online: number;
  inRooms: number;
  queue: {
    'open-auction': number;
    'blind-clue': number;
  };
}

interface HomeScreenProps {
  onCreateOnline: (name: string, defaultMode?: DraftMode) => Promise<void>;
  onCreateLocal: (name: string, defaultMode?: DraftMode) => Promise<void>;
  onJoinRoom: (code: string, name: string) => Promise<void>;
  onFindMatch: (name: string, mode: 'open-auction' | 'blind-clue') => void;
  onCancelMatch: () => void;
  quickMatchMode: 'open-auction' | 'blind-clue' | null;
  presence?: PresenceInfo | null;
  onOpenDeepCut: () => void;
  onOpenDailyCap: () => void;
  error: string | null;
  busy: boolean;
}

function getSavedStreak(key: string, fallbackKey?: string) {
  try {
    const raw =
      localStorage.getItem(key) || (fallbackKey ? localStorage.getItem(fallbackKey) : null);
    if (!raw) return { streak: 0, doneToday: false };
    const parsed = JSON.parse(raw);
    const today = getTodayDateKey();
    return {
      streak: parsed.streak || 0,
      doneToday: parsed.lastPlayedDate === today,
    };
  } catch {
    return { streak: 0, doneToday: false };
  }
}

export function HomeScreen({
  onCreateOnline,
  onCreateLocal,
  onJoinRoom,
  onFindMatch,
  onCancelMatch,
  quickMatchMode,
  presence,
  onOpenDeepCut,
  onOpenDailyCap,
  error,
  busy,
}: HomeScreenProps) {
  const [name, setName] = useState(() => localStorage.getItem('cc_name') || '');
  const [selectedMode, setSelectedMode] = useState<DraftMode>('blind-clue');
  const [joinCode, setJoinCode] = useState('');
  const [qmPick, setQmPick] = useState<'open-auction' | 'blind-clue'>('open-auction');
  const [deepCutMeta, setDeepCutMeta] = useState({ streak: 0, doneToday: false });
  const [dailyCapMeta, setDailyCapMeta] = useState({ streak: 0, doneToday: false });

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get('room');
    if (roomParam) setJoinCode(roomParam.toUpperCase().slice(0, 6));
    setDeepCutMeta(getSavedStreak('hd_deepcut_v2'));
    setDailyCapMeta(getSavedStreak('hd_dynasty_v1', 'hd_gauntlet_v1'));
  }, []);

  const persistName = (val: string) => {
    setName(val);
    localStorage.setItem('cc_name', val);
  };

  const displayName = name.trim() || 'Hooper';
  const hasInviteCode =
    typeof window !== 'undefined' &&
    Boolean(new URLSearchParams(window.location.search).get('room'));
  const modes = Object.keys(MODE_META) as DraftMode[];
  const selectedMeta = MODE_META[selectedMode];
  const challengeNum = getDailyChallengeNumber(getTodayDateKey());
  const selectedQueueCount = presence?.queue?.[qmPick] || 0;
  const totalWaiting = presence ? presence.queue['open-auction'] + presence.queue['blind-clue'] : 0;

  return (
    <div className="min-h-[calc(100vh-56px)] overflow-x-hidden px-4 pb-16 pt-8 text-[#141413] sm:pt-10">
      <div className="animate-page-in mx-auto max-w-5xl space-y-6">
        {/* Quiet header with subtle half-court architectural line-art */}
        <header className="relative overflow-hidden py-1">
          <svg
            aria-hidden="true"
            viewBox="0 0 360 150"
            className="pointer-events-none absolute right-0 top-1/2 h-36 w-auto -translate-y-1/2 text-[#141413] opacity-[0.06] sm:h-44"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            {/* Three-point arc, key, restricted arc, backboard & rim */}
            <path d="M356 8 L250 8 A130 130 0 0 0 250 142 L356 142" />
            <rect x="236" y="45" width="120" height="60" />
            <circle cx="236" cy="75" r="26" />
            <path d="M236 49 A26 26 0 0 1 236 101" strokeDasharray="5 5" />
            <line x1="342" y1="60" x2="342" y2="90" strokeWidth="2.5" />
            <circle cx="332" cy="75" r="6" />
          </svg>
          <div className="relative space-y-1.5">
            <h1 className="font-display text-4xl font-bold uppercase tracking-tight text-[#141413] sm:text-5xl">
              Hoop<span className="text-[#D9480F]">Duel</span>
            </h1>
            <p className="text-sm text-[#57534E] sm:text-[15px]">
              Daily NBA games and live auction drafts with friends.
            </p>
          </div>
        </header>

        {/* Invite Banner */}
        {hasInviteCode && joinCode && (
          <div className="rounded-md border border-[#D97706]/40 bg-[#FEF3C7] px-4 py-3 text-sm text-[#141413]">
            Invited to room{' '}
            <span className="rounded bg-[#141413] px-1.5 py-0.5 font-mono-num text-xs font-semibold tracking-widest text-white">
              {joinCode}
            </span>{' '}
            — hit Join below to enter.
          </div>
        )}

        {/* Side-by-side Daily Games + Live Drafts */}
        <div className="grid items-start gap-6 lg:grid-cols-12">
          {/* Daily Solo Games */}
          <section
            className={`space-y-2.5 lg:col-span-5 ${
              hasInviteCode ? 'order-2 lg:order-1' : 'order-1'
            }`}
          >
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-xs font-medium uppercase tracking-wider text-[#64625D]">
                Today&apos;s daily games
              </h2>
              <span className="font-mono-num text-[11px] text-[#78716C]">
                Daily #{challengeNum} • Resets 12 AM ET
              </span>
            </div>

            <div className="space-y-3">
              <button
                type="button"
                onClick={onOpenDeepCut}
                className="card-lift group flex w-full flex-col justify-between rounded-md border border-[#D6D3CB] bg-[#FFFFFF] p-5 text-left hover:border-[#141413]"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-2xl font-bold uppercase text-[#141413]">
                      Shotclock
                    </span>
                    {deepCutMeta.streak > 0 && (
                      <span className="font-mono-num text-[11px] font-medium text-[#57534E]">
                        {deepCutMeta.streak}d streak
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#57534E]">
                    7 prompts, no autocomplete. Rarer picks score higher.
                  </p>
                </div>
                <div className="mt-3.5 text-xs font-semibold text-[#D9480F] group-hover:underline">
                  {deepCutMeta.doneToday
                    ? 'Play endless →'
                    : `Play today's #${challengeNum} →`}
                </div>
              </button>

              <button
                type="button"
                onClick={onOpenDailyCap}
                className="card-lift group flex w-full flex-col justify-between rounded-md border border-[#D6D3CB] bg-[#FFFFFF] p-5 text-left hover:border-[#141413]"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-2xl font-bold uppercase text-[#141413]">
                      $15 Dynasty
                    </span>
                    {dailyCapMeta.streak > 0 && (
                      <span className="font-mono-num text-[11px] font-medium text-[#57534E]">
                        {dailyCapMeta.streak}d streak
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#57534E]">
                    Build a PG–C five under $15 and defend the title round by round.
                  </p>
                </div>
                <div className="mt-3.5 text-xs font-semibold text-[#15803D] group-hover:underline">
                  {dailyCapMeta.doneToday
                    ? 'Random board →'
                    : `Play today's #${challengeNum} →`}
                </div>
              </button>
            </div>
          </section>

          {/* Live Drafts */}
          <div
            className={`space-y-2.5 lg:col-span-7 ${
              hasInviteCode ? 'order-1 lg:order-2' : 'order-2'
            }`}
          >
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-xs font-medium uppercase tracking-wider text-[#64625D]">
                Live drafts
              </h2>
              <span className="text-[11px] text-[#78716C]">
                2–6 players or vs bots
              </span>
            </div>

            <section className="rounded-md border border-[#D6D3CB] bg-[#FFFFFF] p-5 shadow-xs sm:p-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="hd-player-name"
                className="mb-1.5 block text-xs font-medium text-[#57534E]"
              >
                Your name
              </label>
              <input
                id="hd-player-name"
                type="text"
                maxLength={20}
                value={name}
                onChange={(e) => persistName(e.target.value)}
                placeholder="Display name"
                className="w-full rounded-md border border-[#D6D3CB] bg-[#FAF9F6] px-3 py-2 text-sm text-[#141413] placeholder:text-[#8C887E] focus:border-[#141413] focus:bg-[#FFFFFF] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="hd-starting-mode"
                className="mb-1.5 block text-xs font-medium text-[#57534E]"
              >
                Starting mode
              </label>
              <select
                id="hd-starting-mode"
                value={selectedMode}
                onChange={(e) => setSelectedMode(e.target.value as DraftMode)}
                className="w-full rounded-md border border-[#D6D3CB] bg-[#FAF9F6] px-3 py-2 text-sm text-[#141413] focus:border-[#141413] focus:bg-[#FFFFFF] focus:outline-none"
              >
                {modes.map((mode) => (
                  <option key={mode} value={mode}>
                    {MODE_META[mode].title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <p className="mt-2.5 text-xs leading-relaxed text-[#64625D]">
            {selectedMeta.desc} You can change modes and rules inside the lobby.
          </p>

          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => onCreateOnline(displayName, selectedMode)}
              className="rounded-md bg-[#D9480F] px-4 py-3 text-left text-white transition hover:bg-[#B83B0B] active:translate-y-px disabled:opacity-60"
            >
              <div className="text-sm font-semibold">Create Online Room</div>
              <div className="mt-0.5 text-xs text-white/85">Share a 4-letter link</div>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => onCreateLocal(displayName, selectedMode)}
              className="rounded-md border border-[#D6D3CB] bg-[#F4F3EE] px-4 py-3 text-left text-[#141413] transition hover:border-[#141413] hover:bg-[#ECEAE2] active:translate-y-px disabled:opacity-60"
            >
              <div className="text-sm font-semibold">Local / vs Bots</div>
              <div className="mt-0.5 text-xs text-[#57534E]">Same screen or solo vs CPU</div>
            </button>
          </div>

          {/* Join with code */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!busy && joinCode.length >= 3) onJoinRoom(joinCode, displayName);
            }}
            className="mt-5 flex flex-col gap-2 border-t border-[#E6E4DC] pt-4 sm:flex-row sm:items-center"
          >
            <label
              htmlFor="hd-join-code"
              className="shrink-0 text-xs font-medium text-[#57534E] sm:w-28"
            >
              Join with code
            </label>
            <input
              id="hd-join-code"
              type="text"
              maxLength={6}
              value={joinCode}
              onChange={(e) =>
                setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
              }
              placeholder="ABCD"
              className="min-w-0 flex-1 rounded-md border border-[#D6D3CB] bg-[#FAF9F6] px-3 py-2 text-center font-mono-num text-sm font-semibold tracking-[0.2em] text-[#141413] placeholder:tracking-wider placeholder:text-[#8C887E] focus:border-[#141413] focus:bg-[#FFFFFF] focus:outline-none sm:text-left"
            />
            <button
              type="submit"
              disabled={busy || joinCode.length < 3}
              className="shrink-0 rounded-md bg-[#141413] px-5 py-2 text-xs font-semibold text-white transition hover:bg-[#292826] disabled:cursor-not-allowed disabled:bg-[#E4E2DA] disabled:text-[#8C887E]"
            >
              Join
            </button>
          </form>

          {/* Quick 1v1 row */}
          <div className="mt-4 flex flex-col gap-2.5 border-t border-[#E6E4DC] pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-[#57534E]">Quick 1v1</span>
              <div className="inline-flex rounded-md border border-[#D6D3CB] bg-[#F4F3EE] p-0.5">
                {(['open-auction', 'blind-clue'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    disabled={Boolean(quickMatchMode)}
                    onClick={() => setQmPick(m)}
                    className={`min-h-[30px] rounded px-3 py-1 text-xs font-medium transition ${
                      qmPick === m
                        ? 'bg-[#FFFFFF] text-[#141413] shadow-xs'
                        : 'text-[#64625D] hover:text-[#141413]'
                    } disabled:opacity-50`}
                  >
                    {m === 'open-auction' ? 'Open' : 'Blind'}
                  </button>
                ))}
              </div>
              {presence && (
                <span className="inline-flex items-center gap-1.5 font-mono-num text-[11px] text-[#78716C]">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      selectedQueueCount > 0 ? 'bg-[#16A34A] animate-pulse' : 'bg-[#A8A29E]'
                    }`}
                  />
                  {selectedQueueCount > 0
                    ? `${selectedQueueCount} waiting`
                    : `${presence.online} online${totalWaiting > 0 ? ` • ${totalWaiting} queued` : ''}`}
                </span>
              )}
            </div>

            {quickMatchMode ? (
              <button
                type="button"
                onClick={onCancelMatch}
                className="inline-flex items-center justify-center gap-2 rounded-md border border-[#D97706]/50 bg-[#FEF3C7] px-4 py-2 text-xs font-medium text-[#141413] transition hover:bg-[#FDE68A]"
              >
                <span className="h-2 w-2 rounded-full bg-[#D9480F] animate-pulse" />
                Searching {quickMatchMode === 'open-auction' ? 'Open' : 'Blind'}… Cancel
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => onFindMatch(displayName, qmPick)}
                className="rounded-md border border-[#D6D3CB] bg-[#FFFFFF] px-4 py-2 text-xs font-medium text-[#141413] transition hover:border-[#141413] hover:bg-[#F4F3EE] disabled:opacity-60"
              >
                Find opponent
              </button>
            )}
          </div>

          {error && (
            <div className="mt-4 rounded-md border border-[#FCA5A5] bg-[#FEF2F2] px-3 py-2 text-xs font-medium text-[#B91C1C]">
              {error}
            </div>
          )}
            </section>
          </div>
        </div>

        <AdSlot slotKey="homeBanner" className="mt-6" />
      </div>
    </div>
  );
}
