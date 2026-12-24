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

interface HomeScreenProps {
  onCreateOnline: (name: string, defaultMode?: DraftMode) => Promise<void>;
  onCreateLocal: (name: string, defaultMode?: DraftMode) => Promise<void>;
  onJoinRoom: (code: string, name: string) => Promise<void>;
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
  onOpenDeepCut,
  onOpenDailyCap,
  error,
  busy,
}: HomeScreenProps) {
  const [name, setName] = useState(() => localStorage.getItem('cc_name') || '');
  const [joinCode, setJoinCode] = useState('');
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

  return (
    <div className="min-h-[calc(100vh-56px)] px-4 pb-14 pt-6 sm:pt-8">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Compact Game Hub Header */}
        <div className="flex flex-col justify-between gap-4 border-b border-zinc-800 pb-5 sm:flex-row sm:items-end">
          <div>
            <h1 className="font-display text-4xl font-bold uppercase leading-none text-white sm:text-5xl">
              Hoop<span className="text-[#F97316]">Duel</span>
            </h1>
            <p className="mt-1.5 text-sm text-zinc-400">
              Live basketball draft rooms and daily solo games.
            </p>
          </div>

          <div className="flex items-center gap-2.5 sm:w-72">
            <label className="shrink-0 text-xs font-medium text-zinc-400">Name</label>
            <input
              type="text"
              maxLength={20}
              value={name}
              onChange={(e) => persistName(e.target.value)}
              placeholder="Display name"
              className="w-full rounded-lg border border-zinc-800 bg-[#121419] px-3 py-2 text-sm font-medium text-white placeholder:text-zinc-600 focus:border-[#F97316] focus:outline-none"
            />
          </div>
        </div>

        {/* Invite Banner when joining via link */}
        {hasInviteCode && joinCode && (
          <div className="rounded-xl border border-[#F97316]/50 bg-orange-500/10 px-4 py-3 text-sm font-medium text-orange-100">
            Invited to room{' '}
            <span className="font-mono-num font-bold tracking-widest text-[#F97316]">{joinCode}</span>.
            Enter your name and click Join Room below.
          </div>
        )}

        {/* Daily Solo Games (Above the Fold) */}
        <section>
          <h2 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">
            Daily Games
          </h2>
          <div className="grid gap-3 md:grid-cols-2">
            <button
              type="button"
              onClick={onOpenDeepCut}
              className="group flex flex-col justify-between rounded-xl border border-zinc-800 bg-[#121419] p-5 text-left transition hover:border-[#F97316]/70"
            >
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="rounded-md bg-zinc-800 px-2 py-0.5 text-[11px] font-semibold text-zinc-300">
                    Daily + Endless
                  </span>
                  {deepCutMeta.streak > 0 && (
                    <span className="inline-flex items-center gap-1 font-mono-num text-xs font-semibold text-amber-400">
                      <Flame className="h-3.5 w-3.5" /> {deepCutMeta.streak}d
                    </span>
                  )}
                </div>
                <div className="font-display text-3xl font-bold uppercase text-white">
                  Deep Cut 7
                </div>
                <p className="mt-1 text-sm text-zinc-400">
                  7 prompts across 5,200+ players. No autocomplete. Global and friend leaderboards.
                </p>
              </div>
              <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#F97316]">
                {deepCutMeta.doneToday ? 'Play endless' : 'Play today'}
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
              </div>
            </button>

            <button
              type="button"
              onClick={onOpenDailyCap}
              className="group flex flex-col justify-between rounded-xl border border-zinc-800 bg-[#121419] p-5 text-left transition hover:border-[#F97316]/70"
            >
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="rounded-md bg-zinc-800 px-2 py-0.5 text-[11px] font-semibold text-zinc-300">
                    Daily + Random
                  </span>
                  {dailyCapMeta.streak > 0 && (
                    <span className="inline-flex items-center gap-1 font-mono-num text-xs font-semibold text-amber-400">
                      <Flame className="h-3.5 w-3.5" /> {dailyCapMeta.streak}d
                    </span>
                  )}
                </div>
                <div className="font-display text-3xl font-bold uppercase text-white">
                  $15 Endless Dynasty
                </div>
                <p className="mt-1 text-sm text-zinc-400">
                  Build PG–C under $15. Earn +$1 per ring and defend until you lose.
                </p>
              </div>
              <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#F97316]">
                {dailyCapMeta.doneToday ? 'Play random' : 'Start run'}
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
              </div>
            </button>
          </div>
        </section>

        {/* Multiplayer Room Actions */}
        <section>
          <h2 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">
            Multiplayer Rooms
          </h2>
          <div className="grid gap-3 md:grid-cols-3">
            <button
              disabled={busy}
              onClick={() => onCreateOnline(displayName, 'blind-clue')}
              className="flex items-center justify-between gap-3 rounded-xl border border-[#F97316]/40 bg-[#F97316] p-4 text-left text-zinc-950 transition hover:bg-orange-400 disabled:opacity-60"
            >
              <div>
                <div className="flex items-center gap-2 font-display text-xl font-bold uppercase">
                  <Users className="h-4 w-4" /> Create Online Room
                </div>
                <p className="mt-0.5 text-xs font-medium text-zinc-900">
                  2–6 players via invite link
                </p>
              </div>
              <ArrowRight className="h-4 w-4 shrink-0" />
            </button>

            <button
              disabled={busy}
              onClick={() => onCreateLocal(displayName, 'blind-clue')}
              className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-[#121419] p-4 text-left text-white transition hover:border-zinc-600 disabled:opacity-60"
            >
              <div>
                <div className="flex items-center gap-2 font-display text-xl font-bold uppercase">
                  <Monitor className="h-4 w-4 text-zinc-300" /> Local / Vs Bots
                </div>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Same screen or solo vs CPU
                </p>
              </div>
              <ArrowRight className="h-4 w-4 shrink-0 text-zinc-500" />
            </button>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!busy && joinCode.length >= 3) onJoinRoom(joinCode, displayName);
              }}
              className={`flex items-center gap-2 rounded-xl border bg-[#121419] p-3 ${
                hasInviteCode ? 'border-[#F97316]' : 'border-zinc-800'
              }`}
            >
              <input
                type="text"
                maxLength={6}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                placeholder="ROOM CODE"
                className="min-w-0 flex-1 rounded-lg border border-zinc-800 bg-[#0D0F13] px-3 py-2 text-center font-mono-num text-sm font-bold tracking-[0.2em] text-white placeholder:tracking-normal placeholder:text-zinc-600 focus:border-[#F97316] focus:outline-none"
              />
              <button
                type="submit"
                disabled={busy || joinCode.length < 3}
                className="shrink-0 rounded-lg bg-zinc-100 px-3.5 py-2 text-xs font-bold uppercase tracking-wider text-zinc-950 transition hover:bg-white disabled:bg-zinc-800 disabled:text-zinc-500"
              >
                Join
              </button>
            </form>
          </div>

          {error && (
            <div className="mt-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-xs font-medium text-rose-300">
              {error}
            </div>
          )}
        </section>

        {/* Clickable 9 Multiplayer Modes Grid */}
        <section>
          <h2 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">
            Quick-Launch a Mode
          </h2>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {(Object.keys(MODE_META) as DraftMode[]).map((modeKey) => {
              const meta = MODE_META[modeKey];
              const Icon = MODE_ICONS[modeKey];
              return (
                <button
                  key={modeKey}
                  type="button"
                  disabled={busy}
                  onClick={() => onCreateOnline(displayName, modeKey)}
                  className={`group flex flex-col rounded-xl border p-4 text-left transition disabled:opacity-60 ${meta.accent}`}
                >
                  <div className="mb-2 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Icon className="h-4 w-4 text-zinc-400 transition group-hover:text-[#F97316]" />
                      <span className="font-display text-lg font-bold uppercase text-white">
                        {meta.title}
                      </span>
                    </div>
                    <span className="rounded-md bg-zinc-800/90 px-2 py-0.5 text-[10px] font-semibold text-zinc-400">
                      {meta.badge}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-zinc-400">{meta.desc}</p>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
