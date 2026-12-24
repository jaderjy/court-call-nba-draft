import { useState, useEffect, useMemo, useRef } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  Check,
  Copy,
  Flame,
  HelpCircle,
  Infinity as InfinityIcon,
  RefreshCw,
  Search,
  Sparkles,
  Timer,
  Trophy,
} from 'lucide-react';
import {
  ALL_NBA_DIRECTORY,
  searchAllPlayers,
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
  points: number;
  multiplier: number;
  pickPct: number;
  rarityTier: string;
  rarityTone: string;
  bestDeepCut: {
    id: string;
    name: string;
    team: string;
    pos: string;
    years?: string;
    points: number;
    multiplier: number;
    pickPct: number;
  } | null;
  matchCount: number;
}

interface SavedDailyDeepCut {
  dateKey: string;
  streak: number;
  lastPlayedDate: string;
  bestPoints: number;
  todayPoints?: number;
  todayHits?: number;
}

const STORAGE_KEY = 'hd_deepcut_v2';

function loadStats(): SavedDailyDeepCut {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return { dateKey: '', streak: 0, lastPlayedDate: '', bestPoints: 0 };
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
  const [triesLeft, setTriesLeft] = useState(3);
  const [triedWrongIds, setTriedWrongIds] = useState<string[]>([]);
  const [incorrectBanner, setIncorrectBanner] = useState<{ playerName: string; message: string } | null>(null);
  const [showScoringHelp, setShowScoringHelp] = useState(false);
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

  const totalPoints = useMemo(
    () => results.reduce((sum, r) => sum + (r.valid ? r.points : 0), 0),
    [results]
  );

  const totalMultiplier = useMemo(
    () => results.reduce((acc, r) => (r.valid ? acc * Math.max(1, r.multiplier) : acc), 1),
    [results]
  );

  const hits = results.filter((r) => r.valid).length;
  const rank = getDeepCutRank(totalPoints, hits);

  // Open-recall search across ALL 5,200+ players (never hides wrong guesses!)
  const suggestions = useMemo(() => {
    if (!query.trim()) return [];
    return searchAllPlayers(query, [...usedIds, ...triedWrongIds], 10);
  }, [query, usedIds, triedWrongIds]);

  useEffect(() => {
    setHighlightIdx(0);
  }, [query]);

  // 25s shot clock per prompt
  useEffect(() => {
    if (isFinished || lockedResult || !currentPrompt) return;
    if (timeLeft <= 0) {
      lockMiss(null);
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

  const lockMiss = (playerId: string | null) => {
    if (!currentPrompt || lockedResult) return;
    const evalRes = evaluateDeepCutAnswer(currentPrompt, playerId, usedIds) as Omit<DeepCutResult, 'prompt'>;
    setLockedResult({ prompt: currentPrompt, ...evalRes });
    setResults((prev) => [...prev, { prompt: currentPrompt, ...evalRes }]);
    setIncorrectBanner(null);
    setQuery('');
  };

  const handleSubmit = (playerId: string | null) => {
    if (!currentPrompt || lockedResult) return;
    if (!playerId) {
      lockMiss(null);
      return;
    }
    const evalRes = evaluateDeepCutAnswer(currentPrompt, playerId, usedIds) as Omit<DeepCutResult, 'prompt'>;

    if (evalRes.valid) {
      setLockedResult({ prompt: currentPrompt, ...evalRes });
      setResults((prev) => [...prev, { prompt: currentPrompt, ...evalRes }]);
      setIncorrectBanner(null);
      setQuery('');
      return;
    }

    // Incorrect guess! Show exact mismatch stat message & allow retry if tries remain.
    if (triesLeft > 1) {
      const nextTries = triesLeft - 1;
      setTriesLeft(nextTries);
      setTriedWrongIds((prev) => [...prev, playerId]);
      setIncorrectBanner({
        playerName: evalRes.player?.name || 'Player',
        message: `${evalRes.reason} ${nextTries} ${nextTries === 1 ? 'try' : 'tries'} left!`,
      });
      setQuery('');
      inputRef.current?.focus();
    } else {
      // Out of tries — lock as missed
      setTriesLeft(0);
      setLockedResult({ prompt: currentPrompt, ...evalRes });
      setResults((prev) => [...prev, { prompt: currentPrompt, ...evalRes }]);
      setIncorrectBanner(null);
      setQuery('');
    }
  };

  const handleNext = () => {
    const nextIdx = roundIdx + 1;
    setLockedResult(null);
    setIncorrectBanner(null);
    setTriedWrongIds([]);
    if (nextIdx >= 7) {
      if (mode === 'daily') {
        const finalPoints = results.reduce((sum, r) => sum + (r.valid ? r.points : 0), 0);
        const finalHits = results.filter((r) => r.valid).length;
        const prev = loadStats();
        const alreadyToday = prev.lastPlayedDate === todayKey;
        const updated: SavedDailyDeepCut = {
          dateKey: todayKey,
          lastPlayedDate: todayKey,
          streak: alreadyToday ? prev.streak : prev.streak + 1,
          bestPoints: Math.max(prev.bestPoints || 0, finalPoints),
          todayPoints: finalPoints,
          todayHits: finalHits,
        };
        saveStats(updated);
        setStats(updated);
      }
      return;
    }
    setRoundIdx(nextIdx);
    setTimeLeft(25);
    setTriesLeft(3);
  };

  const startRun = (nextMode: 'daily' | 'endless') => {
    setMode(nextMode);
    setRunSeed(Math.floor(Math.random() * 1e9));
    setRoundIdx(0);
    setResults([]);
    setLockedResult(null);
    setIncorrectBanner(null);
    setTriedWrongIds([]);
    setTriesLeft(3);
    setQuery('');
    setTimeLeft(25);
    setCopied(false);
  };

  const copyShare = () => {
    const text = buildDeepCutShareText({
      mode,
      challengeNum,
      results,
      totalPoints,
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
      <div className="mx-auto max-w-3xl space-y-4">
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-violet-500/35 bg-[#12162A]/95 p-4 shadow-2xl">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.2em] text-violet-300">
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
              All {ALL_NBA_DIRECTORY.length.toLocaleString('en-US')} players (1946–2026) searchable • 3 tries &amp; 25s per prompt
            </p>
          </div>

          <div className="flex flex-col items-end gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowScoringHelp((v) => !v)}
                className={`flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-bold transition ${
                  showScoringHelp
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                    : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-amber-400/50'
                }`}
              >
                <HelpCircle className="h-3.5 w-3.5" /> Scoring
              </button>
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
            </div>

            <div className="flex items-center gap-3 font-mono-num text-xs font-extrabold">
              <span className="text-emerald-300">Score: {totalPoints} / 700 pts</span>
              <span className="text-amber-300">
                Combo: {hits > 0 ? formatRarityOdds(totalMultiplier) : '—'}
              </span>
            </div>
          </div>
        </div>

        {/* Collapsible Scoring Guide */}
        {showScoringHelp && (
          <div className="grid gap-2.5 rounded-2xl border border-amber-400/40 bg-amber-950/20 p-4 text-xs text-slate-200 sm:grid-cols-3">
            <div>
              <div className="font-extrabold uppercase tracking-wider text-emerald-300">1. Points (0–700)</div>
              <p className="mt-1 text-slate-300">
                Each right answer earns <strong>12–100 pts</strong>. Obvious stars = 12–37 pts • Solid = 38–61 pts • Deep Cuts = 62–85 pts • Mythic obscure pulls = 86–100 pts.
              </p>
            </div>
            <div>
              <div className="font-extrabold uppercase tracking-wider text-amber-300">2. Combo Odds (1 in X)</div>
              <p className="mt-1 text-slate-300">
                Each hit also carries a rarity multiplier (<strong>1.2x–100x</strong>). All 7 multiply together to show how rare your full combo is!
              </p>
            </div>
            <div>
              <div className="font-extrabold uppercase tracking-wider text-violet-300">3. Rules &amp; Retries</div>
              <p className="mt-1 text-slate-300">
                Every historical &amp; active player is searchable. Wrong picks show their real stat and cost <strong>1 of 3 tries</strong>. No repeats!
              </p>
            </div>
          </div>
        )}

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
                {res ? (res.valid ? `+${res.points}` : '✕') : `#${idx + 1}`}
              </div>
            );
          })}
        </div>

        {/* Active Round Card */}
        {!isFinished && currentPrompt && (
          <div className="rounded-3xl border border-slate-800 bg-[#111726]/95 p-5 shadow-2xl sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-violet-400/40 bg-violet-500/15 px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.2em] text-violet-200">
                  Prompt {roundIdx + 1} of 7 • {currentPrompt.badge}
                </span>
                {!lockedResult && (
                  <span className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 text-[10px] font-bold uppercase text-slate-300">
                    {triesLeft} {triesLeft === 1 ? 'Try' : 'Tries'} Left
                  </span>
                )}
              </div>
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
                  placeholder={`Search all ${ALL_NBA_DIRECTORY.length.toLocaleString('en-US')} players...`}
                  className="w-full rounded-2xl border border-slate-700 bg-slate-950/90 py-3.5 pl-12 pr-4 text-base font-semibold text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-400/20"
                />

                {/* Inline Incorrect Banner (keeps round open with remaining tries!) */}
                {incorrectBanner && (
                  <div className="mt-2.5 flex items-start gap-2 rounded-2xl border border-rose-500/60 bg-rose-950/60 px-4 py-3 text-xs font-bold text-rose-100 animate-slide-up">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                    <div>
                      <span className="uppercase tracking-wider text-rose-300">Incorrect!</span>{' '}
                      {incorrectBanner.message}
                    </div>
                  </div>
                )}

                {suggestions.length > 0 && (
                  <div className="mt-2 max-h-72 overflow-y-auto rounded-2xl border border-slate-700 bg-slate-950 shadow-2xl">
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
                            {p.team} • {p.pos}
                            {p.fromYear ? ` • ${p.fromYear}–${p.toYear || ''}` : ''}
                            {p.active ? ' (Active)' : ''}
                          </div>
                        </div>
                        <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[10px] font-bold uppercase text-violet-300">
                          Guess
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {query.trim().length >= 2 && suggestions.length === 0 && (
                  <div className="mt-2 rounded-xl border border-slate-800 bg-slate-950/75 px-4 py-2.5 text-center text-xs text-slate-400">
                    No player found matching “{query}”. Try another spelling or nickname.
                  </div>
                )}

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                  <span>
                    <span className="text-amber-300">■</span> Star 12–37 •{' '}
                    <span className="text-sky-300">■</span> Solid 38–61 •{' '}
                    <span className="text-emerald-300">■</span> Deep Cut 62–85 •{' '}
                    <span className="text-violet-300">■</span> Mythic 86–100 pts
                  </span>
                  <button
                    type="button"
                    onClick={() => lockMiss(null)}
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
                            ? `~${lockedResult.pickPct}% pick rate • ${lockedResult.multiplier}x rarity • ${lockedResult.matchCount} valid answers`
                            : lockedResult.reason}
                        </div>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono-num text-3xl font-extrabold text-white">
                        {lockedResult.valid ? `+${lockedResult.points}` : '0'}
                      </div>
                      <div className="text-[10px] font-bold uppercase opacity-80">Points</div>
                    </div>
                  </div>
                </div>

                {lockedResult.bestDeepCut && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/75 px-4 py-2.5 text-xs">
                    <span className="text-slate-400">
                      Sample ultra-rare answer:{' '}
                      <strong className="text-emerald-300">{lockedResult.bestDeepCut.name}</strong>{' '}
                      ({lockedResult.bestDeepCut.team} • {lockedResult.bestDeepCut.pos}
                      {lockedResult.bestDeepCut.years ? ` • ${lockedResult.bestDeepCut.years}` : ''})
                    </span>
                    <span className="font-mono-num font-extrabold text-violet-300">
                      {lockedResult.bestDeepCut.points} pts ({lockedResult.bestDeepCut.multiplier}x)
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
                {totalPoints} <span className="text-2xl text-slate-400">/ 700 pts</span>
              </div>
              <p className="mt-1 text-sm font-semibold text-amber-300">
                {hits}/7 Hit • Combo Odds: {hits > 0 ? formatRarityOdds(totalMultiplier) : '—'}
                {stats.bestPoints > 0 ? ` • Daily Best: ${stats.bestPoints} pts` : ''}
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
                      {r.valid
                        ? `${r.player.name} (${r.multiplier}x)`
                        : `Missed — ${r.reason || ''} (${r.bestDeepCut?.name || '—'} was ultra-rare)`}
                    </div>
                  </div>
                  <span className={`shrink-0 rounded-lg border px-2.5 py-1 font-mono-num font-extrabold ${toneClass(r.rarityTone)}`}>
                    {r.valid ? `+${r.points}` : '0 pts'}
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
