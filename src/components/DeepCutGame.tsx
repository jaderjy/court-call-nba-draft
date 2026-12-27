import { useState, useEffect, useMemo, useRef } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  Check,
  Copy,
  Download,
  Flame,
  HelpCircle,
  Infinity as InfinityIcon,
  RefreshCw,
  Search,
  Swords,
  Timer,
  Trophy,
} from 'lucide-react';
import {
  ALL_NBA_DIRECTORY,
  resolveTypedPlayer,
  getTodayDateKey,
  getDailyChallengeNumber,
  getDeepCutRoundPrompts,
  evaluateDeepCutAnswer,
  formatRarityOdds,
  getDeepCutRank,
  buildDeepCutShareText,
} from '../../shared/soloEngine.js';
import { PlayerAvatar } from './PlayerCard';
import { DailyLeaderboardPanel } from './DailyLeaderboardPanel';
import { AdSlot } from './AdSlot';
import { downloadDeepCutCard } from '../utils/matchupCard';
import {
  DeepCutChallenge,
  buildChallengeUrl,
  readChallengeFromUrl,
} from '../utils/challengeLink';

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
  autocorrected?: boolean;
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
    statSummary?: string;
    rarityTier?: string;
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

export function DeepCutGame({
  onBackHome,
  onHostLiveDuel,
}: {
  onBackHome: () => void;
  onHostLiveDuel?: () => void;
}) {
  const todayKey = useMemo(() => getTodayDateKey(), []);
  const challenge = useMemo(() => readChallengeFromUrl<DeepCutChallenge>(), []);
  const effectiveDateKey =
    challenge?.d && /^\d{4}-\d{2}-\d{2}$/.test(challenge.d) ? challenge.d : todayKey;
  const challengeNum = useMemo(() => getDailyChallengeNumber(effectiveDateKey), [effectiveDateKey]);

  const [mode, setMode] = useState<'daily' | 'endless'>('daily');
  const [runSeed, setRunSeed] = useState<number>(() => Math.floor(Math.random() * 1e9));
  const [roundIdx, setRoundIdx] = useState(0);
  const [timeLeft, setTimeLeft] = useState(25);
  const [triesLeft, setTriesLeft] = useState(3);
  const [triedWrongIds, setTriedWrongIds] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<{ tone: 'red' | 'amber'; title: string; message: string } | null>(null);
  const [showScoringHelp, setShowScoringHelp] = useState(false);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<DeepCutResult[]>([]);
  const [lockedResult, setLockedResult] = useState<DeepCutResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedChallenge, setCopiedChallenge] = useState(false);
  const [stats, setStats] = useState<SavedDailyDeepCut>(() => loadStats());
  const inputRef = useRef<HTMLInputElement | null>(null);

  const prompts: DeepCutPrompt[] = useMemo(
    () => getDeepCutRoundPrompts({ mode, dateKey: effectiveDateKey, seed: runSeed }),
    [mode, effectiveDateKey, runSeed]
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

  const lockMiss = (playerId: string | null, autocorrected = false) => {
    if (!currentPrompt || lockedResult) return;
    const evalRes = evaluateDeepCutAnswer(currentPrompt, playerId, usedIds) as Omit<DeepCutResult, 'prompt'>;
    const entry: DeepCutResult = { prompt: currentPrompt, ...evalRes, autocorrected };
    setLockedResult(entry);
    setResults((prev) => [...prev, entry]);
    setFeedback(null);
    setQuery('');
  };

  const handleGuessSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPrompt || lockedResult) return;
    const raw = query.trim();
    if (!raw) return;

    const resolved = resolveTypedPlayer(raw, [...usedIds, ...triedWrongIds]);

    if (resolved.status === 'not-found') {
      setFeedback({
        tone: 'amber',
        title: 'Not found',
        message: `"${raw}" isn't in the ${ALL_NBA_DIRECTORY.length.toLocaleString('en-US')}-player list. No try used.`,
      });
      return;
    }

    if (resolved.status === 'ambiguous') {
      setFeedback({
        tone: 'amber',
        title: 'Full name needed',
        message: `${resolved.count} players share that last name. No try used.`,
      });
      return;
    }

    if (resolved.status === 'duplicate' && resolved.player) {
      setFeedback({
        tone: 'amber',
        title: 'Already used',
        message: `${resolved.player.name} was already submitted. No try used.`,
      });
      setQuery('');
      return;
    }

    const player = resolved.player;
    if (!player) return;

    const evalRes = evaluateDeepCutAnswer(currentPrompt, player.id, usedIds) as Omit<DeepCutResult, 'prompt'>;
    if (evalRes.valid) {
      const entry: DeepCutResult = {
        prompt: currentPrompt,
        ...evalRes,
        autocorrected: Boolean(resolved.autocorrected),
      };
      setLockedResult(entry);
      setResults((prev) => [...prev, entry]);
      setFeedback(null);
      setQuery('');
      return;
    }

    const autoNote = resolved.autocorrected ? ` (matched "${player.name}")` : '';
    if (triesLeft > 1) {
      const nextTries = triesLeft - 1;
      setTriesLeft(nextTries);
      setTriedWrongIds((prev) => [...prev, player.id]);
      setFeedback({
        tone: 'red',
        title: 'Wrong',
        message: `${evalRes.reason}${autoNote} ${nextTries} ${nextTries === 1 ? 'try' : 'tries'} left.`,
      });
      setQuery('');
      inputRef.current?.focus();
    } else {
      setTriesLeft(0);
      lockMiss(player.id, Boolean(resolved.autocorrected));
    }
  };

  const handleNext = () => {
    const nextIdx = roundIdx + 1;
    setLockedResult(null);
    setFeedback(null);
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
    setFeedback(null);
    setTriedWrongIds([]);
    setTriesLeft(3);
    setQuery('');
    setTimeLeft(25);
    setCopied(false);
    setCopiedChallenge(false);
  };

  const buildCurrentChallengeUrl = () => {
    const sq = results
      .map((r) => {
        if (!r.valid) return '🟥';
        if (r.points >= 90) return '🟪';
        if (r.points >= 70) return '🟩';
        if (r.points >= 40) return '🟦';
        return '🟨';
      })
      .join('');
    const myName = (() => {
      try {
        return localStorage.getItem('cc_name') || 'Hooper';
      } catch {
        return 'Hooper';
      }
    })();
    const payload: DeepCutChallenge = {
      n: myName.trim().slice(0, 20) || 'Hooper',
      d: effectiveDateKey,
      pts: totalPoints,
      hits,
      mult: Math.max(1, Math.round(totalMultiplier)),
      sq,
    };
    return buildChallengeUrl('/deep-cut', payload);
  };

  const copyShare = () => {
    const text = buildDeepCutShareText({
      mode,
      challengeNum,
      results,
      totalPoints,
      totalMultiplier,
      challengeUrl: mode === 'daily' ? buildCurrentChallengeUrl() : undefined,
    });
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const copyChallengeLink = () => {
    const url = buildCurrentChallengeUrl();
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedChallenge(true);
    setTimeout(() => setCopiedChallenge(false), 2000);
  };

  const myLeaderboardSubmission = useMemo(() => {
    if (!isFinished || mode !== 'daily' || effectiveDateKey !== todayKey) return null;
    return {
      score: totalPoints,
      tiebreaker: Math.round(totalMultiplier),
      meta: {
        hits,
        comboOddsText: hits > 0 ? formatRarityOdds(totalMultiplier) : '—',
      },
    };
  }, [isFinished, mode, effectiveDateKey, todayKey, totalPoints, totalMultiplier, hits]);

  const toneClass = (tone: string) => {
    if (tone === 'violet') return 'border-orange-400/60 bg-orange-500/15 text-orange-200';
    if (tone === 'emerald') return 'border-[#0E0E0E] bg-[#16A34A] text-white';
    if (tone === 'sky') return 'border-[#0E0E0E] bg-[#0E0E0E] text-[#F2EDE2]';
    if (tone === 'amber') return 'border-[#0E0E0E] bg-[#FACC15] text-[#0E0E0E]';
    return 'border-[#0E0E0E] bg-[#FEE2E2] text-[#B91C1C]';
  };

  return (
    <main className="min-h-[calc(100vh-56px)] px-4 pb-16 pt-6 sm:pt-8">
      <div className="mx-auto max-w-3xl space-y-4">
        {/* Header Bar */}
        <div className="flex flex-wrap items-start justify-between gap-3 rounded-none border-2 border-[#0E0E0E] bg-[#FFFFFF] p-4 sm:items-center sm:p-5 shadow-[4px_4px_0_#0E0E0E]">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-[#52525B]">
              <span>{mode === 'daily' ? `Daily #${challengeNum}` : 'Endless'}</span>
              {stats.streak > 0 && (
                <span className="inline-flex items-center gap-1 font-mono-num text-[#0E0E0E]">
                  <Flame className="h-3 w-3" /> {stats.streak}d
                </span>
              )}
            </div>
            <h1 className="font-display text-3xl font-bold uppercase text-[#0E0E0E] sm:text-4xl">
              Deep Cut 7
            </h1>
            <p className="text-xs text-[#52525B]">
              7 prompts. No autocomplete. Minor typos autocorrect across {ALL_NBA_DIRECTORY.length.toLocaleString('en-US')} players.
            </p>
          </div>

          <div className="flex flex-col items-start gap-2 sm:items-end">
            <div className="flex flex-wrap items-center gap-1.5">
              {onHostLiveDuel && (
                <button
                  type="button"
                  onClick={onHostLiveDuel}
                  className="flex min-h-[36px] items-center gap-1 rounded-none bg-[#FF4D00] px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#E04400]"
                >
                  <Swords className="h-3.5 w-3.5" /> 1v1 Duel
                </button>
              )}
              {mode === 'daily' && (
                <button
                  type="button"
                  onClick={() => setShowLeaderboard((v) => !v)}
                  className={`flex min-h-[36px] items-center gap-1 rounded-none border-2 px-2.5 py-1.5 text-xs font-semibold transition ${
                    showLeaderboard
                      ? 'border-[#0E0E0E] bg-[#E7E0D0] text-[#0E0E0E]'
                      : 'border-[#0E0E0E] bg-[#FAF7F0] text-[#52525B] hover:border-[#0E0E0E] hover:text-[#0E0E0E]'
                  }`}
                >
                  <Trophy className="h-3.5 w-3.5" /> Board
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowScoringHelp((v) => !v)}
                className={`flex min-h-[36px] items-center gap-1 rounded-none border-2 px-2.5 py-1.5 text-xs font-semibold transition ${
                  showScoringHelp
                    ? 'border-[#0E0E0E] bg-[#E7E0D0] text-[#0E0E0E]'
                    : 'border-[#0E0E0E] bg-[#FAF7F0] text-[#52525B] hover:border-[#0E0E0E] hover:text-[#0E0E0E]'
                }`}
              >
                <HelpCircle className="h-3.5 w-3.5" /> Rules
              </button>
              <div className="flex gap-0.5 rounded-none border-2 border-[#0E0E0E] bg-[#FAF7F0] p-0.5">
                <button
                  type="button"
                  onClick={() => startRun('daily')}
                  className={`flex min-h-[32px] items-center gap-1 rounded-none px-2.5 py-1 text-[11px] font-semibold ${
                    mode === 'daily' ? 'bg-[#E7E0D0] text-[#0E0E0E]' : 'text-[#52525B] hover:text-[#0E0E0E]'
                  }`}
                >
                  <Calendar className="h-3 w-3" /> Daily
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowLeaderboard(false);
                    startRun('endless');
                  }}
                  className={`flex min-h-[32px] items-center gap-1 rounded-none px-2.5 py-1 text-[11px] font-semibold ${
                    mode === 'endless' ? 'bg-[#E7E0D0] text-[#0E0E0E]' : 'text-[#52525B] hover:text-[#0E0E0E]'
                  }`}
                >
                  <InfinityIcon className="h-3 w-3" /> Endless
                </button>
              </div>
            </div>

            <div className="flex items-center gap-3 font-mono-num text-xs font-semibold">
              <span className="text-[#0E0E0E]">{totalPoints} / 700 pts</span>
              {hits > 0 && (
                <span className="text-[#52525B]">Odds: {formatRarityOdds(totalMultiplier)}</span>
              )}
            </div>
          </div>
        </div>

        {/* Friend Challenge Banner */}
        {challenge && !isFinished && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-none border-2 border-[#0E0E0E] bg-[#FFEDD5] px-4 py-2.5 text-xs font-medium text-[#9A3412]">
            <div className="flex items-center gap-2">
              <Swords className="h-4 w-4 shrink-0 text-[#FF4D00]" />
              <span>
                Challenge from <strong className="text-[#0E0E0E]">{challenge.n}</strong>: beat{' '}
                <strong className="font-mono-num">{challenge.pts}/700</strong> ({challenge.hits}/7 • {formatRarityOdds(challenge.mult)})
              </span>
            </div>
            <span className="font-mono-num text-[#9A3412]">You: {totalPoints} pts</span>
          </div>
        )}

        {/* Header Leaderboard Peek */}
        {showLeaderboard && mode === 'daily' && !isFinished && (
          <DailyLeaderboardPanel
            mode="deep-cut"
            dateKey={effectiveDateKey}
            compact
          />
        )}

        {/* Collapsible Scoring Guide */}
        {showScoringHelp && (
          <div className="grid gap-3 rounded-none border-2 border-[#0E0E0E] bg-[#FAF7F0] p-4 text-xs text-[#52525B] sm:grid-cols-3">
            <div>
              <div className="font-semibold text-[#0E0E0E]">Points (0–700)</div>
              <p className="mt-1">
                Each hit scores 12–100 pts. Stars score low; obscure role players score high.
              </p>
            </div>
            <div>
              <div className="font-semibold text-[#0E0E0E]">Combo Odds</div>
              <p className="mt-1">
                Each hit carries a 1.2x–100x rarity multiplier. All 7 multiply together.
              </p>
            </div>
            <div>
              <div className="font-semibold text-[#0E0E0E]">No Dropdown</div>
              <p className="mt-1">
                Type names directly (small typos autocorrect). Wrong stats cost 1 of 3 tries; unrecognized names do not.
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
                className={`rounded-none border-2 py-2 text-center font-mono-num text-[11px] font-bold transition ${
                  res
                    ? res.valid
                      ? toneClass(res.rarityTone)
                      : 'border-[#0E0E0E] bg-[#FEE2E2] text-[#B91C1C]'
                    : isCurrent
                    ? 'border-[#0E0E0E] bg-[#FFEDD5] text-[#FF4D00]'
                    : 'border-[#0E0E0E] bg-[#FAF7F0] text-[#52525B]'
                }`}
              >
                {res ? (res.valid ? `+${res.points}` : '✕') : `${idx + 1}`}
              </div>
            );
          })}
        </div>

        {/* Active Round Card */}
        {!isFinished && currentPrompt && (
          <div className="rounded-none border-2 border-[#0E0E0E] bg-[#FFFFFF] p-5 sm:p-6 shadow-[4px_4px_0_#0E0E0E]">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#52525B]">
                <span>
                  {roundIdx + 1} / 7 • {currentPrompt.badge}
                </span>
                {!lockedResult && (
                  <span className="rounded-none bg-[#E7E0D0] px-2 py-0.5 text-[11px] text-[#27272A]">
                    {triesLeft} {triesLeft === 1 ? 'try' : 'tries'} left
                  </span>
                )}
              </div>
              {!lockedResult && (
                <span
                  className={`flex items-center gap-1 font-mono-num text-lg font-bold ${
                    timeLeft <= 5 ? 'text-[#B91C1C]' : 'text-[#0E0E0E]'
                  }`}
                >
                  <Timer className="h-4 w-4" /> {timeLeft}s
                </span>
              )}
            </div>

            {!lockedResult && (
              <div className="mb-6 h-1 w-full overflow-hidden rounded-full bg-[#E7E0D0]">
                <div
                  className={`h-full transition-all duration-700 ease-linear ${
                    timeLeft <= 5 ? 'bg-[#DC2626]' : 'bg-[#FF4D00]'
                  }`}
                  style={{ width: `${(timeLeft / 25) * 100}%` }}
                />
              </div>
            )}

            <div className="text-center">
              <h2 className="font-display text-3xl font-bold uppercase text-[#0E0E0E] sm:text-5xl">
                {currentPrompt.title}
              </h2>
              <p className="mt-1.5 text-sm text-[#52525B]">{currentPrompt.subtitle}</p>
            </div>

            {!lockedResult ? (
              <form onSubmit={handleGuessSubmit} className="mt-6 space-y-2.5">
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Search className="absolute left-3.5 top-3.5 h-4 w-4 text-[#52525B]" />
                    <input
                      ref={inputRef}
                      type="text"
                      autoComplete="off"
                      autoCorrect="off"
                      spellCheck={false}
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Player name"
                      className="w-full rounded-none border-2 border-[#0E0E0E] bg-[#FAF7F0] py-3 pl-10 pr-4 text-sm font-medium text-[#0E0E0E] placeholder:text-[#71717A] focus:border-[#FF4D00] focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={!query.trim()}
                    className="rounded-none border-2 border-[#0E0E0E] bg-[#FF4D00] px-6 font-display text-lg font-bold uppercase tracking-wide text-white transition hover:bg-[#E04400] disabled:cursor-not-allowed disabled:bg-[#D4CFC4] disabled:text-[#52525B]"
                  >
                    Submit
                  </button>
                </div>

                {feedback && (
                  <div
                    className={`flex items-start gap-2 rounded-none border-2 px-3.5 py-2.5 text-xs font-medium animate-slide-up ${
                      feedback.tone === 'red'
                        ? 'border-[#0E0E0E] bg-[#FEE2E2] text-[#B91C1C]'
                        : 'border-[#0E0E0E] bg-[#FEF08A] text-[#0E0E0E]'
                    }`}
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      <span className="font-semibold">{feedback.title}:</span> {feedback.message}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-[#52525B]">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="whitespace-nowrap">Star 12–37</span>
                    <span className="text-[#A1A1AA]">•</span>
                    <span className="whitespace-nowrap">Solid 38–61</span>
                    <span className="text-[#A1A1AA]">•</span>
                    <span className="whitespace-nowrap">Deep Cut 62–85</span>
                    <span className="text-[#A1A1AA]">•</span>
                    <span className="whitespace-nowrap">Mythic 86–100</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => lockMiss(null)}
                    className="min-h-[36px] border-2 border-[#0E0E0E] bg-[#FAF7F0] px-3 py-1.5 font-mono-num text-xs font-bold uppercase text-[#0E0E0E] transition hover:bg-[#FEE2E2] hover:text-[#B91C1C]"
                  >
                    Skip
                  </button>
                </div>
              </form>
            ) : (
              <div className="mt-6 space-y-3 animate-slide-up">
                <div className={`rounded-none border-2 p-4 ${toneClass(lockedResult.rarityTone)}`}>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      {lockedResult.player && <PlayerAvatar player={lockedResult.player} size="md" />}
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider opacity-85">
                          <span>{lockedResult.rarityTier}</span>
                          {lockedResult.autocorrected && lockedResult.player && (
                            <span className="rounded bg-[#0E0E0E]/10 px-1.5 py-0.5 text-[10px]">
                              autocorrected
                            </span>
                          )}
                        </div>
                        <div className="font-display text-2xl font-bold uppercase text-[#0E0E0E]">
                          {lockedResult.player ? lockedResult.player.name : 'No answer'}
                        </div>
                        <div className="text-xs opacity-85">
                          {lockedResult.valid
                            ? `~${lockedResult.pickPct}% pick rate • ${lockedResult.multiplier}x • ${lockedResult.matchCount} valid`
                            : lockedResult.reason}
                        </div>
                      </div>
                    </div>
                    <div className="shrink-0 pr-1 text-right">
                      <div className="font-mono-num text-3xl font-bold text-[#0E0E0E]">
                        {lockedResult.valid ? `+${lockedResult.points}` : '0'}
                      </div>
                      <div className="text-[10px] font-medium uppercase opacity-75">pts</div>
                    </div>
                  </div>
                </div>

                {lockedResult.bestDeepCut && (
                  <div className="rounded-none border-2 border-[#0E0E0E] bg-[#FEF08A] px-3.5 py-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-mono-num text-[10px] font-bold uppercase tracking-wider text-[#0E0E0E]">
                          Rarest Possible Answer
                        </div>
                        <div className="font-display text-base uppercase text-[#0E0E0E]">
                          {lockedResult.bestDeepCut.name}{' '}
                          <span className="font-sans text-[11px] font-semibold normal-case text-[#27272A]">
                            ({lockedResult.bestDeepCut.team}, {lockedResult.bestDeepCut.pos}
                            {lockedResult.bestDeepCut.years ? `, ${lockedResult.bestDeepCut.years}` : ''})
                          </span>
                        </div>
                        {lockedResult.bestDeepCut.statSummary && (
                          <div className="font-mono-num text-[10px] text-[#27272A]">
                            {lockedResult.bestDeepCut.statSummary}
                          </div>
                        )}
                      </div>
                      <div className="border-2 border-[#0E0E0E] bg-[#0E0E0E] px-2.5 py-1 text-right font-mono-num text-[#FACC15]">
                        <div className="text-xs font-bold">{lockedResult.bestDeepCut.multiplier}x</div>
                        <div className="text-[9px] text-[#F2EDE2]">
                          {lockedResult.bestDeepCut.points} pts • ~{lockedResult.bestDeepCut.pickPct}%
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleNext}
                  className="flex w-full items-center justify-center gap-2 rounded-none bg-[#FF4D00] py-3 font-display text-lg font-bold uppercase tracking-wide text-white transition hover:bg-[#E04400]"
                >
                  {roundIdx >= 6 ? 'See scorecard' : `Next (${roundIdx + 2}/7)`}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        )}

        {/* Final Scorecard */}
        {isFinished && (
          <div className="space-y-4 rounded-none border-2 border-[#0E0E0E] bg-[#FFFFFF] p-5 sm:p-6 animate-slide-up shadow-[4px_4px_0_#0E0E0E]">
            <div className="text-center">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#52525B]">
                {rank.label}
              </div>
              <div className="font-display text-5xl font-bold uppercase text-[#0E0E0E] sm:text-6xl">
                {totalPoints} <span className="text-2xl text-[#52525B]">/ 700</span>
              </div>
              <p className="mt-1 font-mono-num text-xs text-[#52525B]">
                {hits}/7 hit • {hits > 0 ? formatRarityOdds(totalMultiplier) : '—'}
                {stats.bestPoints > 0 ? ` • Best ${stats.bestPoints}` : ''}
              </p>
            </div>

            {challenge && (
              <div
                className={`rounded-none border-2 p-4 text-center ${
                  totalPoints > challenge.pts
                    ? 'border-[#0E0E0E] bg-[#DCFCE7]'
                    : totalPoints < challenge.pts
                    ? 'border-[#0E0E0E] bg-[#FEE2E2]'
                    : 'border-[#0E0E0E] bg-[#FAF7F0]'
                }`}
              >
                <div className="text-xs font-semibold uppercase tracking-wider text-[#52525B]">
                  Head-to-Head
                </div>
                <div className="font-display text-2xl font-bold uppercase text-[#0E0E0E]">
                  {totalPoints > challenge.pts
                    ? `You beat ${challenge.n}`
                    : totalPoints < challenge.pts
                    ? `${challenge.n} won`
                    : `Tie with ${challenge.n}`}
                </div>
                <div className="mt-1 flex items-center justify-center gap-5 font-mono-num text-xs font-semibold text-[#27272A]">
                  <span>You: {totalPoints} ({hits}/7)</span>
                  <span className="text-[#52525B]">vs</span>
                  <span>{challenge.n}: {challenge.pts} ({challenge.hits}/7)</span>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              {results.map((r, i) => (
                <div
                  key={r.prompt.id}
                  className="flex items-center justify-between gap-2 rounded-none border-2 border-[#0E0E0E] bg-[#FAF7F0] px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="text-[#52525B]">
                      {i + 1}. {r.prompt.title}
                    </div>
                    <div className="truncate font-medium text-[#0E0E0E]">
                      {r.valid
                        ? `${r.player.name} (${r.multiplier}x)`
                        : 'Missed'}
                    </div>
                    {r.bestDeepCut && (
                      <div className="truncate font-mono-num text-[10px] text-[#52525B]">
                        Rarest possible: {r.bestDeepCut.name} ({r.bestDeepCut.multiplier}x)
                      </div>
                    )}
                  </div>
                  <span className={`shrink-0 rounded-none border-2 px-2 py-0.5 font-mono-num font-bold ${toneClass(r.rarityTone)}`}>
                    {r.valid ? `+${r.points}` : '0'}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={copyChallengeLink}
                className="flex flex-1 min-w-[155px] items-center justify-center gap-1.5 rounded-none bg-[#FF4D00] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#E04400]"
              >
                {copiedChallenge ? <Check className="h-3.5 w-3.5" /> : <Swords className="h-3.5 w-3.5" />}
                {copiedChallenge ? 'Link copied' : 'Challenge friend'}
              </button>
              <button
                type="button"
                onClick={copyShare}
                className="flex flex-1 min-w-[140px] items-center justify-center gap-1.5 rounded-none bg-[#0E0E0E] px-4 py-2.5 text-xs font-semibold text-[#F2EDE2] transition hover:bg-[#FF4D00] hover:text-white"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy grid'}
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadDeepCutCard({
                    mode,
                    challengeNum,
                    totalPoints,
                    hits,
                    totalRounds: 7,
                    comboOddsText: hits > 0 ? formatRarityOdds(totalMultiplier) : '—',
                    results,
                  })
                }
                className="flex items-center justify-center gap-1.5 rounded-none border-2 border-[#0E0E0E] bg-[#FACC15] px-4 py-2.5 text-xs font-bold uppercase text-[#0E0E0E] transition hover:bg-[#FDE047]"
                title="Download shareable PNG scorecard"
              >
                <Download className="h-3.5 w-3.5" /> PNG
              </button>
              {onHostLiveDuel && (
                <button
                  type="button"
                  onClick={onHostLiveDuel}
                  className="flex flex-1 min-w-[130px] items-center justify-center gap-1.5 rounded-none border-2 border-[#0E0E0E] bg-[#FFFFFF] px-4 py-2.5 text-xs font-semibold text-[#0E0E0E] hover:border-[#0E0E0E]"
                >
                  <Swords className="h-3.5 w-3.5" /> Live 1v1
                </button>
              )}
              <button
                type="button"
                onClick={() => startRun('endless')}
                className="flex items-center justify-center gap-1.5 rounded-none border-2 border-[#0E0E0E] bg-[#FFFFFF] px-4 py-2.5 text-xs font-semibold text-[#0E0E0E] hover:border-[#0E0E0E]"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Endless
              </button>
              <button
                type="button"
                onClick={onBackHome}
                className="rounded-none border-2 border-[#0E0E0E] bg-[#FAF7F0] px-4 py-2.5 text-xs font-semibold text-[#52525B] hover:text-[#0E0E0E]"
              >
                Home
              </button>
            </div>

            <DailyLeaderboardPanel
              mode="deep-cut"
              dateKey={effectiveDateKey}
              mySubmission={myLeaderboardSubmission}
            />

            <AdSlot slotKey="deepCutSummary" />
          </div>
        )}
      </div>
    </main>
  );
}
