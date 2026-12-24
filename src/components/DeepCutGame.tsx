import { useState, useEffect, useMemo, useRef } from 'react';
import {
  Check,
  Copy,
  Flame,
  Infinity as InfinityIcon,
  RefreshCw,
  Search,
  Sparkles,
  Timer,
  Trophy,
  ArrowRight,
  Calendar,
} from 'lucide-react';
import { PLAYERS } from '../../shared/players.js';
import {
  getTodayDateKey,
  getDailyChallengeNumber,
  getDeepCutRoundPrompts,
  evaluateDeepCutAnswer,
  formatRarityOdds,
  getDeepCutRank,
  buildDeepCutShareText,
} from '../../shared/soloEngine.js';
import { PlayerAvatar } from './PlayerCard';

interface DeepCutPrompt {
  id: string;
  category: string;
  title: string;
  subtitle: string;
  badge: string;
  matches: (p: any) => boolean;
}

interface DeepCutResult {
  prompt: DeepCutPrompt;
  valid: boolean;
  reason: string | null;
  player: any;
  multiplier: number;
  pickPct: number;
  rarityTier: string;
  rarityTone: string;
  bestDeepCut: {
    id: string;
    name: string;
    team: string;
    primaryPos: string;
    multiplier: number;
    pickPct: number;
  } | null;
  matchCount: number;
}

interface SavedDailyDeepCut {
  dateKey: string;
  streak: number;
  lastPlayedDate: string;
  bestOdds: number;
  todayTotal?: number;
  todayHits?: number;
}

const STORAGE_KEY = 'hd_deepcut_v1';

function loadStats(): SavedDailyDeepCut {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return { dateKey: '', streak: 0, lastPlayedDate: '', bestOdds: 1 };
}

function saveStats(stats: SavedDailyDeepCut) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
  } catch {}
}

export function DeepCutGame({ onBackHome }: { onBackHome: () => void }) {
  const todayKey = useMemo(() => getTodayDateKey(), []);
  const challengeNum = useMemo(() => getDailyChallengeNumber(todayKey), [todayKey]);

  const [mode, setMode] = useState<'daily' | 'endless'>('daily');
  const [runSeed, setRunSeed] = useState<number>(() => Math.floor(Math.random() * 1e9));
  const [roundIdx, setRoundIdx] = useState(0);
  const [timeLeft, setTimeLeft] = useState(25);
  const [query, setQuery] = useState('');
  const [highlightIdx, setHighlightIdx] = useState(0);
  const [results, setResults] = useState<DeepCutResult[]>([]);
  const [lockedResult, setLockedResult] = useState<DeepCutResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [stats, setStats] = useState<SavedDailyDeepCut>(() => loadStats());
  const inputRef = useRef<HTMLInputElement | null>(null);

  const prompts: DeepCutPrompt[] = useMemo(
    () => getDeepCutRoundPrompts({ mode, dateKey: todayKey, seed: runSeed }),
    [mode, todayKey, runSeed]
  );

  const isFinished = results.length >= 7 && !lockedResult;
  const currentPrompt = prompts[roundIdx] || null;
  const usedIds = useMemo(
    () => results.filter((r) => r.valid && r.player).map((r) => r.player.id as string),
    [results]
  );

  const totalMultiplier = useMemo(
    () => results.reduce((acc, r) => (r.valid ? acc * Math.max(1, r.multiplier) : acc), 1),
    [results]
  );

  const hits = results.filter((r) => r.valid).length;
  const rank = getDeepCutRank(totalMultiplier, hits);

  // Filter open-recall search results (intentionally hides OVR/Tier so it's pure ball knowledge!)
  const suggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return (PLAYERS as any[])
      .filter((p) => {
        if (usedIds.includes(p.id)) return false;
        return (
          p.name.toLowerCase().includes(q) ||
          (p.nickname && p.nickname.toLowerCase().includes(q)) ||
          p.team.toLowerCase() === q
        );
      })
      .slice(0, 8);
  }, [query, usedIds]);

  useEffect(() => {
    setHighlightIdx(0);
  }, [query]);

  // 25s shot clock per prompt
  useEffect(() => {
    if (isFinished || lockedResult || !currentPrompt) return;
    if (timeLeft <= 0) {
      handleSubmit(null);
      return;
    }
    const id = setTimeout(() => setTimeLeft((t) => Math.max(0, t - 1)), 1000);
    return () => clearTimeout(id);
  }, [timeLeft, isFinished, lockedResult, currentPrompt]);

  useEffect(() => {
    if (!lockedResult && !isFinished) {
      inputRef.current?.focus();
    }
  }, [roundIdx, lockedResult, isFinished]);

  const handleSubmit = (playerId: string | null) => {
    if (!currentPrompt || lockedResult) return;
    const evalRes = evaluateDeepCutAnswer(currentPrompt, playerId, usedIds) as Omit<DeepCutResult, 'prompt'>;
    const full: DeepCutResult = { prompt: currentPrompt, ...evalRes };
    setLockedResult(full);
    setResults((prev) => [...prev, full]);
    setQuery('');
  };

  const handleNext = () => {
    const nextIdx = roundIdx + 1;
    setLockedResult(null);
    if (nextIdx >= 7) {
      // Finished run — save daily stats
      if (mode === 'daily') {
        const finalMult = results.reduce((acc, r) => (r.valid ? acc * Math.max(1, r.multiplier) : acc), 1);
        const finalHits = results.filter((r) => r.valid).length;
        const prev = loadStats();
        const alreadyToday = prev.lastPlayedDate === todayKey;
        const updated: SavedDailyDeepCut = {
          dateKey: todayKey,
          lastPlayedDate: todayKey,
          streak: alreadyToday ? prev.streak : prev.streak + 1,
          bestOdds: Math.max(prev.bestOdds || 1, Math.round(finalMult)),
          todayTotal: Math.round(finalMult),
          todayHits: finalHits,
        };
        saveStats(updated);
        setStats(updated);
      }
      return;
    }
    setRoundIdx(nextIdx);
    setTimeLeft(25);
  };

  const startRun = (nextMode: 'daily' | 'endless') => {
    setMode(nextMode);
    setRunSeed(Math.floor(Math.random() * 1e9));
    setRoundIdx(0);
    setResults([]);
    setLockedResult(null);
    setQuery('');
    setTimeLeft(25);
    setCopied(false);
  };

  const copyShare = () => {
    const text = buildDeepCutShareText({
      mode,
      challengeNum,
      results,
      totalMultiplier,
    });
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const toneClass = (tone: string) => {
    if (tone === 'violet') return 'border-violet-400/60 bg-violet-500/20 text-violet-200';
    if (tone === 'emerald') return 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200';
    if (tone === 'sky') return 'border-sky-400/60 bg-sky-500/20 text-sky-200';
    if (tone === 'amber') return 'border-amber-400/60 bg-amber-500/20 text-amber-200';
    return 'border-rose-400/60 bg-rose-500/20 text-rose-200';
  };

  return (
    <main className="arena-grid min-h-[calc(100vh-58px)] px-4 pb-16 pt-6 sm:pt-8">
      <div className="mx-auto max-w-3xl space-y-5">
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-violet-500/35 bg-[#12162A]/95 p-4 shadow-2xl">
          <div>
            <div className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.2em] text-violet-300">
              <Sparkles className="h-3.5 w-3.5" />
              {mode === 'daily' ? `Daily Deep Cut #${challengeNum}` : 'Endless Deep Cut Run'}
              {stats.streak > 0 && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] text-amber-300">
                  <Flame className="h-3 w-3" /> {stats.streak}d
                </span>
              )}
            </div>
            <h1 className="font-display text-3xl font-bold uppercase text-white sm:text-4xl">
              Deep Cut <span className="text-violet-400">7</span>
            </h1>
            <p className="text-xs text-slate-400">
              7 prompts. Open recall. Rarer players multiply your odds exponentially!
            </p>
          </div>

          <div className="flex flex-col items-end gap-2">
            <div className="flex gap-1 rounded-xl border border-slate-700 bg-slate-950/90 p-1">
              <button
                type="button"
                onClick={() => startRun('daily')}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-extrabold uppercase ${
                  mode === 'daily' ? 'bg-violet-500 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Calendar className="h-3 w-3" /> Daily
              </button>
              <button
                type="button"
                onClick={() => startRun('endless')}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-extrabold uppercase ${
                  mode === 'endless' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                <InfinityIcon className="h-3 w-3" /> Endless
              </button>
            </div>
            <div className="font-mono-num text-sm font-extrabold text-amber-300">
              Odds: {formatRarityOdds(totalMultiplier)}
            </div>
          </div>
        </div>

        {/* 7-Round Progress Strip */}
        <div className="grid grid-cols-7 gap-1.5">
          {prompts.map((pr, idx) => {
            const res = results[idx];
            const isCurrent = idx === roundIdx && !isFinished && !lockedResult;
            return (
              <div
                key={pr.id}
                className={`rounded-xl border py-2 text-center font-mono-num text-[11px] font-extrabold transition ${
                  res
                    ? res.valid
                      ? toneClass(res.rarityTone)
                      : 'border-rose-500/60 bg-rose-950/50 text-rose-300'
                    : isCurrent
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/50'
                    : 'border-slate-800 bg-slate-950/60 text-slate-600'
                }`}
              >
                {res ? (res.valid ? `${res.multiplier}x` : '✕') : `#${idx + 1}`}
              </div>
            );
          })}
        </div>

        {/* Active Round Card */}
        {!isFinished && currentPrompt && (
          <div className="rounded-3xl border border-slate-800 bg-[#111726]/95 p-5 shadow-2xl sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-2">
              <span className="rounded-full border border-violet-400/40 bg-violet-500/15 px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.2em] text-violet-200">
                Prompt {roundIdx + 1} of 7 • {currentPrompt.badge}
              </span>
              {!lockedResult && (
                <span
                  className={`flex items-center gap-1 font-mono-num text-xl font-extrabold ${
                    timeLeft <= 5 ? 'text-rose-400 animate-pulse' : 'text-amber-300'
                  }`}
                >
                  <Timer className="h-4 w-4" /> {timeLeft}s
                </span>
              )}
            </div>

            {!lockedResult && (
              <div className="mb-5 h-1.5 w-full overflow-hidden rounded-full bg-slate-950">
                <div
                  className={`h-full transition-all duration-700 ease-linear ${
                    timeLeft <= 5
                      ? 'bg-gradient-to-r from-rose-600 to-red-400'
                      : 'bg-gradient-to-r from-violet-500 to-amber-400'
                  }`}
                  style={{ width: `${(timeLeft / 25) * 100}%` }}
                />
              </div>
            )}

            <div className="text-center">
              <h2 className="font-display text-3xl font-bold uppercase text-white sm:text-5xl">
                {currentPrompt.title}
              </h2>
              <p className="mt-1.5 text-sm text-slate-300">{currentPrompt.subtitle}</p>
            </div>

            {/* Search Input */}
            {!lockedResult ? (
              <div className="relative mt-6">
                <Search className="absolute left-4 top-4 h-5 w-5 text-slate-500" />
                <input
                  ref={inputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown' && suggestions.length > 0) {
                      e.preventDefault();
                      setHighlightIdx((i) => (i + 1) % suggestions.length);
                    } else if (e.key === 'ArrowUp' && suggestions.length > 0) {
                      e.preventDefault();
                      setHighlightIdx((i) => (i - 1 + suggestions.length) % suggestions.length);
                    } else if (e.key === 'Enter' && suggestions[highlightIdx]) {
                      e.preventDefault();
                      handleSubmit(suggestions[highlightIdx].id);
                    }
                  }}
                  placeholder={`Type any player from ${PLAYERS.length} legends & deep cuts...`}
                  className="w-full rounded-2xl border border-slate-700 bg-slate-950/90 py-3.5 pl-12 pr-4 text-base font-semibold text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-400/20"
                />

                {suggestions.length > 0 && (
                  <div className="mt-2 overflow-hidden rounded-2xl border border-slate-700 bg-slate-950 shadow-2xl">
                    {suggestions.map((p, idx) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleSubmit(p.id)}
                        className={`flex w-full items-center gap-3 border-b border-slate-900 px-3.5 py-2.5 text-left last:border-0 transition ${
                          idx === highlightIdx ? 'bg-violet-500/20' : 'hover:bg-slate-900'
                        }`}
                      >
                        <PlayerAvatar player={p} size="xs" />
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-bold text-white">{p.name}</div>
                          <div className="text-[11px] text-slate-400">
                            {p.team} • {p.primaryPos}
                          </div>
                        </div>
                        <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[10px] font-bold uppercase text-violet-300">
                          Lock In
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500">
                  <span>Obscure role players score way higher than superstars!</span>
                  <button
                    type="button"
                    onClick={() => handleSubmit(null)}
                    className="font-bold text-slate-400 hover:text-rose-300"
                  >
                    Skip →
                  </button>
                </div>
              </div>
            ) : (
              /* Round Result Reveal */
              <div className="mt-6 space-y-4 animate-slide-up">
                <div className={`rounded-2xl border p-4 ${toneClass(lockedResult.rarityTone)}`}>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      {lockedResult.player && <PlayerAvatar player={lockedResult.player} size="md" />}
                      <div>
                        <div className="text-[10px] font-extrabold uppercase tracking-[0.2em] opacity-90">
                          {lockedResult.rarityTier}
                        </div>
                        <div className="font-display text-2xl font-bold uppercase text-white">
                          {lockedResult.player ? lockedResult.player.name : 'No Answer'}
                        </div>
                        <div className="text-xs opacity-90">
                          {lockedResult.valid
                            ? `Picked by ~${lockedResult.pickPct}% of fans • ${lockedResult.matchCount} valid answers`
                            : lockedResult.reason}
                        </div>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono-num text-3xl font-extrabold text-white">
                        {lockedResult.valid ? `${lockedResult.multiplier}x` : '0x'}
                      </div>
                      <div className="text-[10px] font-bold uppercase opacity-80">Multiplier</div>
                    </div>
                  </div>
                </div>

                {lockedResult.bestDeepCut && (
                  <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/75 px-4 py-2.5 text-xs">
                    <span className="text-slate-400">
                      Rarest deep cut for this prompt:{' '}
                      <strong className="text-emerald-300">{lockedResult.bestDeepCut.name}</strong>{' '}
                      ({lockedResult.bestDeepCut.team} • {lockedResult.bestDeepCut.primaryPos})
                    </span>
                    <span className="font-mono-num font-extrabold text-violet-300">
                      {lockedResult.bestDeepCut.multiplier}x
                    </span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleNext}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-500 to-amber-400 py-3.5 font-display text-xl font-bold uppercase tracking-wider text-slate-950 shadow-lg transition hover:brightness-110"
                >
                  {roundIdx >= 6 ? 'See Final Scorecard' : `Next Prompt (${roundIdx + 2}/7)`}
                  <ArrowRight className="h-5 w-5" />
                </button>
              </div>
            )}
          </div>
        )}

        {/* Final 7-Round Scorecard */}
        {isFinished && (
          <div className="space-y-4 rounded-3xl border border-amber-400/50 bg-gradient-to-br from-[#1C1628] via-[#111726] to-[#0A0D14] p-6 shadow-2xl animate-slide-up">
            <div className="text-center">
              <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-1 text-[11px] font-extrabold uppercase tracking-[0.2em] text-amber-300">
                <Trophy className="h-3.5 w-3.5" /> {rank.label}
              </div>
              <div className="font-display text-5xl font-bold uppercase text-white sm:text-6xl">
                {formatRarityOdds(totalMultiplier)}
              </div>
              <p className="mt-1 text-sm font-semibold text-slate-300">
                {hits}/7 Prompts Hit • Best Daily: {formatRarityOdds(stats.bestOdds || totalMultiplier)}
              </p>
            </div>

            <div className="space-y-2">
              {results.map((r, i) => (
                <div
                  key={r.prompt.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/75 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-slate-400">
                      #{i + 1} • {r.prompt.title}
                    </div>
                    <div className="truncate font-semibold text-white">
                      {r.valid ? r.player.name : `Missed (${r.bestDeepCut?.name || '—'} was rarest)`}
                    </div>
                  </div>
                  <span className={`shrink-0 rounded-lg border px-2.5 py-1 font-mono-num font-extrabold ${toneClass(r.rarityTone)}`}>
                    {r.valid ? `${r.multiplier}x` : '0x'}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-2.5 pt-2">
              <button
                type="button"
                onClick={copyShare}
                className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-amber-400 px-5 py-3 text-xs font-extrabold uppercase tracking-wider text-slate-950 transition hover:bg-amber-300"
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied ? 'Copied Score!' : 'Copy Shareable Grid'}
              </button>
              <button
                type="button"
                onClick={() => startRun('endless')}
                className="flex flex-1 items-center justify-center gap-2 rounded-2xl border border-emerald-400/50 bg-emerald-500/15 px-5 py-3 text-xs font-extrabold uppercase tracking-wider text-emerald-200 hover:bg-emerald-500/25"
              >
                <RefreshCw className="h-4 w-4" /> Play Endless Run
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
      </div>
    </main>
  );
}
