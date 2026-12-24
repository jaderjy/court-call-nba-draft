import { useState, useMemo } from 'react';
import {
  Calendar,
  Check,
  Copy,
  Eye,
  EyeOff,
  Flame,
  Infinity as InfinityIcon,
  RefreshCw,
  Trophy,
  Wallet,
} from 'lucide-react';
import { buildSalaryCapBoard } from '../../shared/players.js';
import {
  getTodayDateKey,
  getDailyChallengeNumber,
  buildDailySalaryCapBoard,
  simulateDailyCapSeason,
} from '../../shared/soloEngine.js';
import { PlayerAvatar } from './PlayerCard';

interface SavedDailyCap {
  streak: number;
  lastPlayedDate: string;
  bestWins: number;
  titles: number;
}

const STORAGE_KEY = 'hd_dailycap_v1';

function loadStats(): SavedDailyCap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return { streak: 0, lastPlayedDate: '', bestWins: 0, titles: 0 };
}

function saveStats(s: SavedDailyCap) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {}
}

export function DailyCapGame({ onBackHome }: { onBackHome: () => void }) {
  const todayKey = useMemo(() => getTodayDateKey(), []);
  const challengeNum = useMemo(() => getDailyChallengeNumber(todayKey), [todayKey]);

  const [mode, setMode] = useState<'daily' | 'random'>('daily');
  const [boardSeed, setBoardSeed] = useState(0);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [hideOvr, setHideOvr] = useState(false);
  const [result, setResult] = useState<any | null>(null);
  const [copied, setCopied] = useState(false);
  const [stats, setStats] = useState<SavedDailyCap>(() => loadStats());

  const cap = 15;
  const tiers: any[] = useMemo(() => {
    if (mode === 'daily') return buildDailySalaryCapBoard(todayKey);
    return buildSalaryCapBoard('all-time');
  }, [mode, todayKey, boardSeed]);

  const playerMap = useMemo(() => {
    const map = new Map<string, any>();
    tiers.forEach((t) => t.players.forEach((p: any) => map.set(p.id, { ...p, capCost: t.cost })));
    return map;
  }, [tiers]);

  const spent = selectedIds.reduce((sum, id) => sum + (playerMap.get(id)?.capCost || 0), 0);
  const remaining = cap - spent;

  const togglePick = (pid: string, cost: number) => {
    if (result) return;
    if (selectedIds.includes(pid)) {
      setSelectedIds((prev) => prev.filter((id) => id !== pid));
    } else if (selectedIds.length < 5 && spent + cost <= cap) {
      setSelectedIds((prev) => [...prev, pid]);
    }
  };

  const handleSimulate = () => {
    if (selectedIds.length !== 5 || spent > cap) return;
    const picked = selectedIds.map((id) => playerMap.get(id)).filter(Boolean);
    const sim = simulateDailyCapSeason(picked, tiers, mode === 'daily' ? todayKey : `rand-${boardSeed}`, cap);
    setResult(sim);

    if (mode === 'daily') {
      const prev = loadStats();
      const alreadyToday = prev.lastPlayedDate === todayKey;
      const updated: SavedDailyCap = {
        streak: alreadyToday ? prev.streak : prev.streak + 1,
        lastPlayedDate: todayKey,
        bestWins: Math.max(prev.bestWins || 0, sim.wins),
        titles: (prev.titles || 0) + (sim.wonTitle && !alreadyToday ? 1 : 0),
      };
      saveStats(updated);
      setStats(updated);
    }
  };

  const switchMode = (next: 'daily' | 'random') => {
    setMode(next);
    setBoardSeed((s) => s + 1);
    setSelectedIds([]);
    setResult(null);
    setCopied(false);
  };

  const copyShare = () => {
    if (!result?.emojiGrid) return;
    navigator.clipboard?.writeText(result.emojiGrid).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <main className="arena-grid min-h-[calc(100vh-58px)] px-4 pb-16 pt-6 sm:pt-8">
      <div className="mx-auto max-w-5xl space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-lime-500/35 bg-[#111920]/95 p-4 shadow-2xl">
          <div>
            <div className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.2em] text-lime-300">
              <Wallet className="h-3.5 w-3.5" />
              {mode === 'daily' ? `Daily Challenge #${challengeNum}` : 'Random $15 Board'}
              {stats.streak > 0 && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] text-amber-300">
                  <Flame className="h-3 w-3" /> {stats.streak}d
                </span>
              )}
            </div>
            <h1 className="font-display text-3xl font-bold uppercase text-white sm:text-4xl">
              $15 Salary <span className="text-lime-400">Cap</span>
            </h1>
            <p className="text-xs text-slate-400">
              Pick 5 players under $15 and simulate an 82-game season + playoffs.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setHideOvr((v) => !v)}
              className={`flex items-center gap-1 rounded-xl border px-3 py-1.5 text-[11px] font-extrabold uppercase ${
                hideOvr
                  ? 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                  : 'border-slate-700 bg-slate-900 text-slate-300'
              }`}
            >
              {hideOvr ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              {hideOvr ? 'OVR Hidden' : 'Show OVR'}
            </button>

            <div className="flex gap-1 rounded-xl border border-slate-700 bg-slate-950/90 p-1">
              <button
                type="button"
                onClick={() => switchMode('daily')}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-extrabold uppercase ${
                  mode === 'daily' ? 'bg-lime-400 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Calendar className="h-3 w-3" /> Daily
              </button>
              <button
                type="button"
                onClick={() => switchMode('random')}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-extrabold uppercase ${
                  mode === 'random' ? 'bg-amber-400 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                <InfinityIcon className="h-3 w-3" /> Random
              </button>
            </div>
          </div>
        </div>

        {/* Season Simulation Result */}
        {result && (
          <div className="space-y-4 rounded-3xl border border-amber-400/55 bg-gradient-to-br from-[#1C1A0E] via-[#111726] to-[#0A0D14] p-6 shadow-2xl animate-slide-up">
            <div className="flex flex-col items-center justify-between gap-4 text-center sm:flex-row sm:text-left">
              <div>
                <div className="mb-1.5 inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-1 text-[11px] font-extrabold uppercase tracking-[0.2em] text-amber-300">
                  <Trophy className="h-3.5 w-3.5" /> {result.playoffResult}
                  {result.seed ? ` • #${result.seed} Seed` : ''}
                </div>
                <div className="font-display text-5xl font-bold uppercase text-white sm:text-6xl">
                  {result.wins}–{result.losses}
                </div>
                <div className="mt-1 text-xs font-bold uppercase tracking-wider text-emerald-300">
                  Top {result.topPct}% {mode === 'daily' ? 'Today' : 'On This Board'}
                  {!hideOvr ? ` • ${result.metrics.teamOvr} Team OVR` : ''}
                  {result.metrics.oopCount > 0 ? ` • ${result.metrics.oopCount} OOP` : ' • 0 OOP Penalty!'}
                </div>
              </div>

              {result.mvp && (
                <div className="flex items-center gap-3 rounded-2xl border border-slate-700 bg-slate-950/85 px-4 py-3 text-left">
                  <PlayerAvatar player={result.mvp} size="sm" />
                  <div>
                    <div className="text-[10px] font-extrabold uppercase tracking-widest text-amber-400">
                      Season MVP
                    </div>
                    <div className="font-display text-xl font-bold uppercase text-white">
                      {result.mvp.name}
                    </div>
                    <div className="font-mono-num text-[11px] text-slate-300">{result.mvp.statLine}</div>
                  </div>
                </div>
              )}
            </div>

            {/* Auto-Optimized Starting Five */}
            <div className="grid gap-2 sm:grid-cols-5">
              {result.optimizedRoster.map((slot: any) => (
                <div
                  key={slot.slotIndex}
                  className="flex flex-col items-center rounded-2xl border border-slate-800 bg-slate-950/80 p-3 text-center"
                >
                  <span className="mb-1.5 rounded bg-slate-800 px-2 py-0.5 text-[9px] font-extrabold uppercase text-amber-300">
                    {slot.slotType}
                  </span>
                  {slot.pick?.player && (
                    <>
                      <PlayerAvatar player={slot.pick.player} size="sm" />
                      <div className="mt-1.5 line-clamp-1 text-xs font-bold text-white">
                        {slot.pick.player.name}
                      </div>
                      <div className="text-[10px] text-emerald-400">
                        ${slot.pick.pricePaid}
                        {!hideOvr ? ` • ${slot.pick.player.ovr} OVR` : ''}
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={copyShare}
                className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-amber-400 px-5 py-3 text-xs font-extrabold uppercase tracking-wider text-slate-950 hover:bg-amber-300"
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied ? 'Copied Grid!' : 'Copy Shareable Result'}
              </button>
              <button
                type="button"
                onClick={() => switchMode('random')}
                className="flex flex-1 items-center justify-center gap-2 rounded-2xl border border-lime-400/50 bg-lime-500/15 px-5 py-3 text-xs font-extrabold uppercase tracking-wider text-lime-200 hover:bg-lime-500/25"
              >
                <RefreshCw className="h-4 w-4" /> New Random Board
              </button>
              <button
                type="button"
                onClick={onBackHome}
                className="rounded-2xl border border-slate-700 bg-slate-900 px-5 py-3 text-xs font-extrabold uppercase tracking-wider text-slate-300 hover:text-white"
              >
                Home
              </button>
            </div>
          </div>
        )}

        {/* 5x5 Salary Cap Board */}
        {!result && (
          <div className="space-y-3 rounded-3xl border border-slate-800 bg-[#111726]/95 p-4 shadow-2xl sm:p-5">
            {tiers.map((tier) => (
              <div key={tier.cost} className="rounded-2xl border border-slate-800 bg-slate-950/75 p-2.5">
                <div className="mb-2 flex items-center justify-between px-1">
                  <span className="rounded-md bg-amber-500/20 px-2 py-0.5 font-mono-num text-xs font-extrabold text-amber-300">
                    ${tier.cost} TIER
                  </span>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {tier.label}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
                  {tier.players.map((p: any) => {
                    const picked = selectedIds.includes(p.id);
                    const disabled = !picked && (selectedIds.length >= 5 || spent + tier.cost > cap);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        disabled={disabled}
                        onClick={() => togglePick(p.id, tier.cost)}
                        className={`flex flex-col items-center rounded-xl border p-2 text-center transition ${
                          picked
                            ? 'border-lime-400 bg-lime-500/20 ring-1 ring-lime-400'
                            : 'border-slate-800 bg-slate-900/80 hover:border-slate-600'
                        } disabled:opacity-35`}
                      >
                        <PlayerAvatar player={p} size="sm" />
                        <div className="mt-1 line-clamp-1 text-[11px] font-bold text-white">{p.name}</div>
                        <div className="text-[9px] font-semibold text-slate-400">
                          {p.primaryPos}
                          {!hideOvr && (
                            <>
                              {' '}• <span className="text-amber-300">{p.ovr}</span>
                            </>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}

            {/* Sticky Bottom Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-700 bg-slate-950/90 p-3.5">
              <div className="flex items-center gap-3 text-xs font-bold text-slate-300">
                <span>
                  Squad: <strong className="text-white">{selectedIds.length}/5</strong>
                </span>
                <span className="rounded-lg border border-emerald-500/40 bg-emerald-950/50 px-2.5 py-1 font-mono-num text-sm font-extrabold text-emerald-300">
                  ${remaining} Left
                </span>
                {selectedIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedIds([])}
                    className="text-[11px] text-slate-400 hover:text-rose-300"
                  >
                    Clear
                  </button>
                )}
              </div>

              <button
                type="button"
                disabled={selectedIds.length !== 5 || spent > cap}
                onClick={handleSimulate}
                className="rounded-xl bg-gradient-to-r from-lime-400 to-emerald-400 px-6 py-2.5 font-display text-lg font-bold uppercase tracking-wider text-slate-950 shadow-lg transition hover:brightness-110 disabled:opacity-35"
              >
                Sim 82-Game Season ({selectedIds.length}/5)
              </button>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
