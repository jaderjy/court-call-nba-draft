import { useState, useEffect } from 'react';
import {
  Gavel,
  Users,
  Monitor,
  HelpCircle,
  ArrowRight,
  Lock,
  Shuffle,
  BarChart3,
  Disc3,
  Calendar,
  Wallet,
  Flame,
  Swords,
} from 'lucide-react';
import { DraftMode, MODE_META } from '../types';
import { getTodayDateKey } from '../../shared/soloEngine.js';
import { AdSlot } from './AdSlot';

interface HomeScreenProps {
  onCreateOnline: (name: string, defaultMode?: DraftMode) => Promise<void>;
  onCreateLocal: (name: string, defaultMode?: DraftMode) => Promise<void>;
  onJoinRoom: (code: string, name: string) => Promise<void>;
  onFindMatch: (name: string, mode: 'open-auction' | 'blind-clue') => void;
  onCancelMatch: () => void;
  quickMatchMode: 'open-auction' | 'blind-clue' | null;
  onOpenDeepCut: () => void;
  onOpenDailyCap: () => void;
  error: string | null;
  busy: boolean;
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

function getSavedStreak(key: string, fallbackKey?: string) {
  try {
    const raw = localStorage.getItem(key) || (fallbackKey ? localStorage.getItem(fallbackKey) : null);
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
  onOpenDeepCut,
  onOpenDailyCap,
  error,
  busy,
}: HomeScreenProps) {
  const [name, setName] = useState(() => localStorage.getItem('cc_name') || '');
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
    typeof window !== 'undefined' && Boolean(new URLSearchParams(window.location.search).get('room'));
  const modes = Object.keys(MODE_META) as DraftMode[];

  return (
    <div className="min-h-[calc(100vh-56px)] overflow-x-hidden bg-[#F2EDE2] px-4 pb-16 pt-4 text-[#0E0E0E] sm:pt-8">
      <div className="mx-auto max-w-6xl space-y-5 sm:space-y-6">
        {/* 90s Hoops Zine Masthead */}
        <header className="border-b-4 border-[#0E0E0E] pb-4 sm:pb-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <span className="inline-block border-2 border-[#0E0E0E] bg-[#FACC15] px-2.5 py-0.5 font-mono-num text-[11px] font-bold uppercase tracking-wider text-[#0E0E0E] shadow-[2px_2px_0_#0E0E0E]">
              Issue 01 • Live Drafts + Daily Trivia
            </span>
            <span className="font-mono-num text-[11px] font-bold uppercase tracking-wider text-[#0E0E0E]">
              5,200+ Players • Real 2026–27 Stats
            </span>
          </div>

          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <h1 className="font-display text-5xl uppercase leading-[0.9] tracking-tight text-[#0E0E0E] sm:text-7xl">
                HOOP<span className="text-[#FF4D00]">DUEL</span>
              </h1>
              <p className="mt-2 max-w-xl text-sm font-medium text-[#27272A] sm:text-base">
                Auction drafts, team-spin wars, open-recall trivia, and simulated playoff series.
              </p>
            </div>

            <div className="w-full md:w-72">
              <label className="mb-1 block font-mono-num text-[10px] font-bold uppercase tracking-wider text-[#0E0E0E]">
                Your Handle
              </label>
              <input
                type="text"
                maxLength={20}
                value={name}
                onChange={(e) => persistName(e.target.value)}
                placeholder="Display name"
                className="w-full border-2 border-[#0E0E0E] bg-[#FFFFFF] px-3 py-2 text-sm font-bold text-[#0E0E0E] shadow-[3px_3px_0_#0E0E0E] placeholder:text-[#71717A] focus:bg-[#FAF7F0] focus:outline-none"
              />
            </div>
          </div>
        </header>

        {/* Invite Banner */}
        {hasInviteCode && joinCode && (
          <div className="border-2 border-[#0E0E0E] bg-[#FACC15] px-4 py-3 text-sm font-bold text-[#0E0E0E] shadow-[4px_4px_0_#0E0E0E]">
            Invited to room{' '}
            <span className="border-2 border-[#0E0E0E] bg-[#0E0E0E] px-2 py-0.5 font-mono-num tracking-widest text-[#FACC15]">
              {joinCode}
            </span>{' '}
            — hit Join below to jump in.
          </div>
        )}

        {/* Asymmetric 7/5 Zine Layout */}
        <div className="grid gap-6 lg:grid-cols-12">
          {/* LEFT (7 cols): Dominant Multiplayer Launch + Daily Posters */}
          <div className="min-w-0 space-y-6 lg:col-span-7">
            {/* Multiplayer Control Deck */}
            <section className="border-2 border-[#0E0E0E] bg-[#FFFFFF] p-5 shadow-[4px_4px_0_#0E0E0E]">
              <div className="mb-4 flex items-center justify-between border-b-2 border-[#0E0E0E] pb-2">
                <h2 className="font-display text-xl uppercase text-[#0E0E0E]">
                  Start a Room
                </h2>
                <span className="border border-[#0E0E0E] bg-[#0E0E0E] px-2 py-0.5 font-mono-num text-[10px] font-bold uppercase text-[#F2EDE2]">
                  2–6 Players
                </span>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <button
                  disabled={busy}
                  onClick={() => onCreateOnline(displayName, 'blind-clue')}
                  className="zine-btn flex items-center justify-between gap-2 bg-[#FF4D00] p-4 text-left text-white disabled:opacity-60"
                >
                  <div>
                    <div className="flex items-center gap-2 font-display text-lg uppercase leading-tight">
                      <Users className="h-4 w-4 shrink-0" /> Create Online
                    </div>
                    <p className="mt-1 text-xs font-bold text-white">
                      Invite friends with one link
                    </p>
                  </div>
                  <ArrowRight className="h-5 w-5 shrink-0" />
                </button>

                <button
                  disabled={busy}
                  onClick={() => onCreateLocal(displayName, 'blind-clue')}
                  className="zine-btn flex items-center justify-between gap-2 bg-[#FACC15] p-4 text-left text-[#0E0E0E] disabled:opacity-60"
                >
                  <div>
                    <div className="flex items-center gap-2 font-display text-lg uppercase leading-tight">
                      <Monitor className="h-4 w-4 shrink-0" /> Local / Vs Bots
                    </div>
                    <p className="mt-1 text-xs font-semibold text-[#0E0E0E]">
                      Same screen or solo vs CPU
                    </p>
                  </div>
                  <ArrowRight className="h-5 w-5 shrink-0" />
                </button>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!busy && joinCode.length >= 3) onJoinRoom(joinCode, displayName);
                }}
                className="mt-4 flex flex-col gap-2 border-t-2 border-[#0E0E0E] pt-4 sm:flex-row"
              >
                <input
                  type="text"
                  maxLength={6}
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                  placeholder="ENTER ROOM CODE"
                  className="min-w-0 flex-1 border-2 border-[#0E0E0E] bg-[#FAF7F0] px-3 py-2.5 text-center font-mono-num text-sm font-bold tracking-[0.25em] text-[#0E0E0E] placeholder:tracking-wider placeholder:text-[#71717A] focus:bg-[#FFFFFF] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busy || joinCode.length < 3}
                  className="zine-btn shrink-0 bg-[#0E0E0E] px-6 py-2.5 font-mono-num text-xs font-bold uppercase tracking-wider text-[#FACC15] disabled:cursor-not-allowed disabled:bg-[#D4CFC4] disabled:text-[#52525B]"
                >
                  Join Room →
                </button>
              </form>

              {/* 1v1 Public Quick-Match Queue */}
              <div className="mt-4 flex flex-col gap-2 border-t-2 border-[#0E0E0E] pt-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-1.5">
                  <span className="font-mono-num text-[10px] font-bold uppercase text-[#52525B]">
                    Quick 1v1:
                  </span>
                  {(['open-auction', 'blind-clue'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      disabled={Boolean(quickMatchMode)}
                      onClick={() => setQmPick(m)}
                      className={`min-h-[36px] border-2 border-[#0E0E0E] px-3 py-1.5 font-mono-num text-[10px] font-bold uppercase transition ${
                        qmPick === m
                          ? 'bg-[#0E0E0E] text-[#FACC15]'
                          : 'bg-[#FAF7F0] text-[#0E0E0E] hover:bg-[#FACC15]'
                      } disabled:opacity-50`}
                    >
                      {m === 'open-auction' ? 'Open' : 'Blind'}
                    </button>
                  ))}
                </div>
                {quickMatchMode ? (
                  <button
                    type="button"
                    onClick={onCancelMatch}
                    className="zine-btn inline-flex items-center justify-center gap-2 bg-[#FACC15] px-4 py-2 font-mono-num text-xs font-bold uppercase text-[#0E0E0E]"
                  >
                    <span className="h-2 w-2 rounded-full bg-[#FF4D00] animate-pulse" />
                    Searching {quickMatchMode === 'open-auction' ? 'Open' : 'Blind'}... Cancel
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onFindMatch(displayName, qmPick)}
                    className="zine-btn inline-flex items-center justify-center gap-1.5 bg-[#16A34A] px-4 py-2 font-mono-num text-xs font-bold uppercase text-white disabled:opacity-60"
                  >
                    <Swords className="h-3.5 w-3.5" /> Find 1v1 Match
                  </button>
                )}
              </div>

              {error && (
                <div className="mt-3 border-2 border-[#0E0E0E] bg-[#DC2626] px-3 py-2 text-xs font-bold text-white">
                  {error}
                </div>
              )}
            </section>

            {/* Daily Solo Posters */}
            <section>
              <div className="mb-2.5 flex items-center gap-2">
                <span className="h-2.5 w-2.5 bg-[#FF4D00] border border-[#0E0E0E]" />
                <h2 className="font-mono-num text-xs font-bold uppercase tracking-wider text-[#0E0E0E]">
                  Daily Solo Games
                </h2>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={onOpenDeepCut}
                  className="zine-btn group flex flex-col justify-between bg-[#FAF7F0] p-5 text-left"
                >
                  <div>
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <span className="border border-[#0E0E0E] bg-[#0E0E0E] px-2 py-0.5 font-mono-num text-[10px] font-bold uppercase text-[#F2EDE2]">
                        Daily + Endless
                      </span>
                      {deepCutMeta.streak > 0 && (
                        <span className="inline-flex items-center gap-1 border border-[#0E0E0E] bg-[#FACC15] px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-[#0E0E0E]">
                          <Flame className="h-3 w-3" /> {deepCutMeta.streak}d
                        </span>
                      )}
                    </div>
                    <div className="font-display text-2xl uppercase leading-none text-[#0E0E0E]">
                      Deep Cut 7
                    </div>
                    <p className="mt-2 text-xs font-medium leading-relaxed text-[#3F3F46]">
                      7 prompts across 5,200+ players. No autocomplete. Daily global &amp; friend boards.
                    </p>
                  </div>
                  <div className="mt-4 inline-flex items-center gap-1.5 border-t-2 border-[#0E0E0E] pt-2.5 font-mono-num text-[11px] font-bold uppercase text-[#FF4D00]">
                    {deepCutMeta.doneToday ? 'Play Endless' : 'Play Today'}
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={onOpenDailyCap}
                  className="zine-btn group flex flex-col justify-between bg-[#FAF7F0] p-5 text-left"
                >
                  <div>
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <span className="border border-[#0E0E0E] bg-[#16A34A] px-2 py-0.5 font-mono-num text-[10px] font-bold uppercase text-white">
                        Daily + Random
                      </span>
                      {dailyCapMeta.streak > 0 && (
                        <span className="inline-flex items-center gap-1 border border-[#0E0E0E] bg-[#FACC15] px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-[#0E0E0E]">
                          <Flame className="h-3 w-3" /> {dailyCapMeta.streak}d
                        </span>
                      )}
                    </div>
                    <div className="font-display text-2xl uppercase leading-none text-[#0E0E0E]">
                      $15 Endless Dynasty
                    </div>
                    <p className="mt-2 text-xs font-medium leading-relaxed text-[#3F3F46]">
                      Draft PG–C under $15. Earn +$1 per ring and defend until you lose.
                    </p>
                  </div>
                  <div className="mt-4 inline-flex items-center gap-1.5 border-t-2 border-[#0E0E0E] pt-2.5 font-mono-num text-[11px] font-bold uppercase text-[#15803D]">
                    {dailyCapMeta.doneToday ? 'Play Random' : 'Start Run'}
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
                  </div>
                </button>
              </div>
            </section>

            {/* Compact Zine House Notes balancing the 7/5 split */}
            <section className="grid grid-cols-3 divide-x-2 divide-[#0E0E0E] border-2 border-[#0E0E0E] bg-[#0E0E0E] text-[#F2EDE2] shadow-[4px_4px_0_#FF4D00]">
              <div className="p-3.5 text-center sm:p-4">
                <div className="font-mono-num text-xl font-bold text-[#FACC15] sm:text-2xl">5–10</div>
                <div className="mt-0.5 font-mono-num text-[10px] font-bold uppercase tracking-wider text-[#F2EDE2]">
                  Man Rosters
                </div>
              </div>
              <div className="p-3.5 text-center sm:p-4">
                <div className="font-mono-num text-xl font-bold text-[#FACC15] sm:text-2xl">1x–8x</div>
                <div className="mt-0.5 font-mono-num text-[10px] font-bold uppercase tracking-wider text-[#F2EDE2]">
                  Live Sim Speed
                </div>
              </div>
              <div className="p-3.5 text-center sm:p-4">
                <div className="font-mono-num text-xl font-bold text-[#FACC15] sm:text-2xl">BO7</div>
                <div className="mt-0.5 font-mono-num text-[10px] font-bold uppercase tracking-wider text-[#F2EDE2]">
                  Playoff Series
                </div>
              </div>
            </section>
          </div>

          {/* RIGHT (5 cols): Tight Hairline-Divided 9-Mode Zine Index */}
          <aside className="min-w-0 border-2 border-[#0E0E0E] bg-[#FFFFFF] shadow-[4px_4px_0_#0E0E0E] lg:col-span-5">
            <div className="flex items-center justify-between border-b-2 border-[#0E0E0E] bg-[#0E0E0E] px-4 py-3 text-[#F2EDE2]">
              <h2 className="font-display text-lg uppercase">All 9 Modes</h2>
              <span className="font-mono-num text-[10px] font-bold uppercase text-[#FACC15]">
                Click to host
              </span>
            </div>
            <div className="divide-y-2 divide-[#0E0E0E]">
              {modes.map((mode, idx) => {
                const Icon = MODE_ICONS[mode];
                const meta = MODE_META[mode];
                return (
                  <button
                    key={mode}
                    type="button"
                    disabled={busy}
                    onClick={() => onCreateOnline(displayName, mode)}
                    className="group flex w-full items-center gap-3 px-4 py-2.5 text-left transition hover:bg-[#FACC15] disabled:opacity-60"
                  >
                    <span className="w-6 shrink-0 font-mono-num text-xs font-bold text-[#71717A] group-hover:text-[#0E0E0E]">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <Icon className="h-4 w-4 shrink-0 text-[#FF4D00] group-hover:text-[#0E0E0E]" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-display text-sm uppercase leading-tight text-[#0E0E0E]">
                        {meta.title}
                      </div>
                      <div className="line-clamp-2 text-[11px] font-medium leading-snug text-[#52525B] group-hover:text-[#0E0E0E]">
                        {meta.desc}
                      </div>
                    </div>
                    <span className="shrink-0 border border-[#0E0E0E] bg-[#FAF7F0] px-1.5 py-0.5 font-mono-num text-[9px] font-bold uppercase text-[#0E0E0E] group-hover:bg-[#0E0E0E] group-hover:text-[#FACC15]">
                      {meta.badge}
                    </span>
                  </button>
                );
              })}
            </div>
          </aside>
        </div>

        <AdSlot slotKey="homeBanner" className="mt-6" />
      </div>
    </div>
  );
}
