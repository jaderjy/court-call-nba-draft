import { useState, useEffect } from 'react';
import {
  Gavel,
  Users,
  Monitor,
  HelpCircle,
  Trophy,
  Sparkles,
  ArrowRight,
  Lock,
  Shuffle,
  BarChart3,
  Disc3,
  Calendar,
  Wallet,
  Flame,
  Zap,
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
  'deep-cut-duel': Sparkles,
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
  const hasInviteCode = typeof window !== 'undefined' && Boolean(new URLSearchParams(window.location.search).get('room'));

  return (
    <div className="arena-grid min-h-[calc(100vh-58px)] px-4 pb-14 pt-8 sm:pt-12">
      <div className="mx-auto max-w-6xl">
        {/* Hero */}
        <div className="mx-auto max-w-3xl text-center">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-amber-500/35 bg-amber-500/10 px-4 py-1.5 text-xs font-bold uppercase tracking-[0.2em] text-amber-300">
            <Sparkles className="h-3.5 w-3.5" />
            1v1 Auction Drafts • Daily Trivia • 360+ Hoopers
          </div>

          <h1 className="font-display text-5xl font-bold uppercase leading-[0.95] tracking-tight text-white sm:text-7xl">
            Draft Blind. <span className="text-amber-400">Bid Bold.</span>
            <br />
            Win The Duel.
          </h1>

          <p className="mx-auto mt-4 max-w-2xl text-base text-slate-300 sm:text-lg">
            Go head-to-head in live basketball auctions with friends, survive sneaky trap picks, or jump straight into today’s solo{' '}
            <span className="font-bold text-violet-300">Deep Cut 7</span> &amp;{' '}
            <span className="font-bold text-lime-300">$15 Endless Dynasty</span> challenges.
          </p>
        </div>

        {/* Name + Multiplayer Room Actions */}
        <div className="mx-auto mt-8 max-w-4xl rounded-3xl border border-slate-800/90 bg-[#111726]/90 p-5 shadow-2xl backdrop-blur-sm sm:p-6">
          {hasInviteCode && joinCode && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-400/50 bg-amber-500/15 px-4 py-3 text-sm font-bold text-amber-200">
              <span>
                You were invited to room <span className="font-mono-num text-base font-extrabold tracking-widest text-amber-300">{joinCode}</span>! Enter your name below and click <strong className="text-white">Join Draft Room</strong>.
              </span>
            </div>
          )}

          <div className="mb-5 flex flex-col items-center gap-3 sm:flex-row">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-400 sm:w-36">
              Your GM Name
            </label>
            <input
              type="text"
              maxLength={20}
              value={name}
              onChange={(e) => persistName(e.target.value)}
              placeholder="Enter your GM name..."
              className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-4 py-3 text-base font-semibold text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/20"
            />
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            {/* Create Online */}
            <button
              disabled={busy}
              onClick={() => onCreateOnline(displayName, 'blind-clue')}
              className="group flex flex-col justify-between rounded-2xl border border-amber-500/45 bg-gradient-to-br from-amber-500/20 via-amber-600/10 to-slate-950 p-4 text-left transition hover:-translate-y-0.5 hover:border-amber-400 hover:shadow-lg hover:shadow-amber-500/15 disabled:opacity-60"
            >
              <div>
                <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl bg-amber-400 text-slate-950">
                  <Users className="h-5 w-5" />
                </div>
                <div className="font-display text-xl font-bold uppercase text-white">
                  Create Online Room
                </div>
                <p className="mt-1 text-xs text-slate-300">
                  Share a 4-letter code so 2–6 friends bid live from their phones or PCs.
                </p>
              </div>
              <div className="mt-4 flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-amber-300">
                Host Room <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
              </div>
            </button>

            {/* Local / Same-Screen */}
            <button
              disabled={busy}
              onClick={() => onCreateLocal(displayName, 'blind-clue')}
              className="group flex flex-col justify-between rounded-2xl border border-emerald-500/40 bg-gradient-to-br from-emerald-500/20 via-teal-600/10 to-slate-950 p-4 text-left transition hover:-translate-y-0.5 hover:border-emerald-400 hover:shadow-lg hover:shadow-emerald-500/15 disabled:opacity-60"
            >
              <div>
                <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-400 text-slate-950">
                  <Monitor className="h-5 w-5" />
                </div>
                <div className="font-display text-xl font-bold uppercase text-white">
                  Local / Same-Screen
                </div>
                <p className="mt-1 text-xs text-slate-300">
                  Perfect for couch nights, Discord screen-share, or quick solo play vs CPU bots.
                </p>
              </div>
              <div className="mt-4 flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-emerald-300">
                Start Instantly <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
              </div>
            </button>

            {/* Join Room */}
            <div className={`flex flex-col justify-between rounded-2xl border bg-slate-950/75 p-4 ${hasInviteCode ? 'border-amber-400 ring-2 ring-amber-400/40' : 'border-slate-700'}`}>
              <div>
                <div className="mb-2 font-display text-xl font-bold uppercase text-white">
                  Join Room Code
                </div>
                <p className="mb-3 text-xs text-slate-400">
                  Got an invite code from a friend? Jump right in.
                </p>
                <input
                  type="text"
                  maxLength={6}
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                  placeholder="EX: DUNK"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-center font-mono-num text-lg font-extrabold tracking-[0.3em] text-amber-400 placeholder:tracking-normal placeholder:text-slate-600 focus:border-amber-400 focus:outline-none"
                />
              </div>
              <button
                disabled={busy || joinCode.length < 3}
                onClick={() => onJoinRoom(joinCode, displayName)}
                className="mt-3 w-full rounded-xl bg-slate-100 py-2.5 text-xs font-extrabold uppercase tracking-wider text-slate-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
              >
                Join Draft Room
              </button>
            </div>
          </div>

          {error && (
            <div className="mt-4 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-sm font-medium text-red-300">
              {error}
            </div>
          )}
        </div>

        {/* Instant Solo Challenges (No Lobby Needed!) */}
        <div className="mx-auto mt-10 max-w-4xl">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 font-display text-2xl font-bold uppercase text-white">
                <Zap className="h-5 w-5 text-amber-400" /> Instant Solo Challenges
              </h2>
              <p className="text-xs text-slate-400">
                No room code needed — daily seeded boards, streaks &amp; shareable scorecards.
              </p>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {/* Deep Cut 7 */}
            <button
              type="button"
              onClick={onOpenDeepCut}
              className="group flex flex-col justify-between rounded-3xl border border-violet-500/45 bg-gradient-to-br from-violet-600/20 via-[#15152A] to-slate-950 p-5 text-left transition hover:-translate-y-0.5 hover:border-violet-400 hover:shadow-xl hover:shadow-violet-500/15"
            >
              <div>
                <div className="mb-2.5 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/25 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-widest text-violet-200">
                    Daily + Endless
                  </span>
                  {deepCutMeta.streak > 0 && (
                    <span className="inline-flex items-center gap-0.5 text-[11px] font-extrabold text-amber-300">
                      <Flame className="h-3.5 w-3.5" /> {deepCutMeta.streak}d {deepCutMeta.doneToday ? '✓' : ''}
                    </span>
                  )}
                </div>
                <div className="font-display text-3xl font-bold uppercase text-white">
                  Deep Cut <span className="text-violet-400">7</span>
                </div>
                <p className="mt-1.5 text-sm leading-snug text-slate-300">
                  Pure ball knowledge — no autocomplete list! Global &amp; Friends Daily Leaderboards plus 1-click Beat-My-Score challenge links.
                </p>
              </div>
              <div className="mt-4 flex items-center gap-1 text-xs font-extrabold uppercase tracking-wider text-violet-300">
                {deepCutMeta.doneToday ? 'Play Endless Run' : 'Play Daily Deep Cut'}
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
              </div>
            </button>

            {/* Daily $15 Salary Cap */}
            <button
              type="button"
              onClick={onOpenDailyCap}
              className="group flex flex-col justify-between rounded-3xl border border-lime-500/45 bg-gradient-to-br from-lime-500/20 via-[#121D1A] to-slate-950 p-5 text-left transition hover:-translate-y-0.5 hover:border-lime-400 hover:shadow-xl hover:shadow-lime-500/15"
            >
              <div>
                <div className="mb-2.5 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1 rounded-full bg-lime-500/20 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-widest text-lime-200">
                    Daily + Random
                  </span>
                  {dailyCapMeta.streak > 0 && (
                    <span className="inline-flex items-center gap-0.5 text-[11px] font-extrabold text-amber-300">
                      <Flame className="h-3.5 w-3.5" /> {dailyCapMeta.streak}d {dailyCapMeta.doneToday ? '✓' : ''}
                    </span>
                  )}
                </div>
                <div className="font-display text-3xl font-bold uppercase text-white">
                  $15 Endless <span className="text-lime-400">Dynasty</span>
                </div>
                <p className="mt-1.5 text-sm leading-snug text-slate-300">
                  Balanced PG–C board under $15. Earn +$1 per ring endlessly, climb Today’s Ring Streak Leaderboard &amp; challenge friends!
                </p>
              </div>
              <div className="mt-4 flex items-center gap-1 text-xs font-extrabold uppercase tracking-wider text-lime-300">
                {dailyCapMeta.doneToday ? 'Play Random Dynasty' : 'Play Endless Dynasty'}
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
              </div>
            </button>
          </div>
        </div>

        {/* Mode Preview Strip */}
        <div className="mt-12">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="font-display text-2xl font-bold uppercase text-white">
                9 Multiplayer Modes
              </h2>
              <p className="text-xs text-slate-400">
                Switch between all 9 draft &amp; trivia duel modes anytime inside your room lobby.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
              <Trophy className="h-4 w-4" /> Includes 5-Man &amp; 7-Man Bench Mode + 10 Theme Pools
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {(Object.keys(MODE_META) as DraftMode[]).map((modeKey) => {
              const meta = MODE_META[modeKey];
              const Icon = MODE_ICONS[modeKey];
              return (
                <div
                  key={modeKey}
                  className={`flex flex-col rounded-2xl border bg-gradient-to-br p-4 text-left ${meta.accent}`}
                >
                  <div className="mb-2 flex items-center justify-between">
                    <Icon className="h-5 w-5 text-white" />
                    <span className="rounded-md bg-slate-950/70 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-amber-300">
                      {meta.badge}
                    </span>
                  </div>
                  <div className="font-display text-lg font-bold uppercase leading-tight text-white">
                    {meta.title}
                  </div>
                  <p className="mt-1.5 flex-1 text-xs leading-relaxed text-slate-300">
                    {meta.desc}
                  </p>
                  <div className="mt-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {meta.inspiration}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
