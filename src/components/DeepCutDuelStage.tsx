import { useState, useEffect, useRef } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bot,
  CheckCircle2,
  Crown,
  Lock,
  RotateCcw,
  Search,
  Swords,
  Timer,
  Trophy,
} from 'lucide-react';
import { DeepCutDuelRoundEntry, RoomState } from '../types';
import { PlayerAvatar } from './PlayerCard';

interface GuessResponse {
  ok: boolean;
  error?: string;
  feedbackTone?: string;
  feedbackTitle?: string;
  locked?: boolean;
  valid?: boolean;
}

interface DeepCutDuelStageProps {
  room: RoomState;
  onGuess: (managerId: string, guess: string) => Promise<GuessResponse>;
  onSkip: (managerId: string) => Promise<void>;
  onNextRound: () => Promise<void>;
  onRematch: () => Promise<void>;
  onLeave: () => void;
}

function toneClass(tone: string) {
  if (tone === 'violet') return 'border-orange-400/60 bg-orange-500/15 text-orange-200';
  if (tone === 'emerald') return 'border-emerald-500/50 bg-emerald-500/10 text-emerald-200';
  if (tone === 'sky') return 'border-zinc-600 bg-zinc-800/80 text-zinc-200';
  if (tone === 'amber') return 'border-amber-500/50 bg-amber-500/10 text-amber-200';
  return 'border-rose-500/50 bg-rose-500/10 text-rose-200';
}

export function DeepCutDuelStage({
  room,
  onGuess,
  onSkip,
  onNextRound,
  onRematch,
  onLeave,
}: DeepCutDuelStageProps) {
  const dc = room.deepCut;
  const [query, setQuery] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'red' | 'amber'; title: string; message: string } | null>(null);
  const [localActiveId, setLocalActiveId] = useState<string>('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  const isLocal = room.playStyle === 'local';
  const myOnlinePlayer = !isLocal ? dc?.players.find((p) => p.isYou && !p.isBot) || null : null;
  const unlockedLocalHumans = isLocal ? (dc?.players || []).filter((p) => !p.isBot && !p.locked) : [];

  const activePlayer = isLocal
    ? dc?.players.find((p) => p.id === localActiveId && !p.isBot) ||
      unlockedLocalHumans[0] ||
      dc?.players.find((p) => !p.isBot) ||
      null
    : myOnlinePlayer;

  useEffect(() => {
    setQuery('');
    setFeedback(null);
    if (dc?.status === 'playing' && activePlayer && !activePlayer.locked) {
      inputRef.current?.focus();
    }
  }, [dc?.roundIdx, dc?.status]);

  useEffect(() => {
    if (!isLocal || !dc || dc.status !== 'playing') return;
    if (unlockedLocalHumans.length > 0 && !unlockedLocalHumans.some((p) => p.id === localActiveId)) {
      setLocalActiveId(unlockedLocalHumans[0].id);
      setQuery('');
      setFeedback(null);
    }
  }, [isLocal, dc?.roundIdx, dc?.status, unlockedLocalHumans.map((p) => p.id).join(',')]);

  if (!dc) return null;

  const sortedLive = [...dc.players].sort(
    (a, b) => b.totalPoints - a.totalPoints || b.totalMultiplier - a.totalMultiplier
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePlayer || activePlayer.locked || submitting) return;
    const raw = query.trim();
    if (!raw) return;

    setSubmitting(true);
    setFeedback(null);
    const res = await onGuess(activePlayer.id, raw);
    setSubmitting(false);

    if (!res.ok) {
      setFeedback({
        tone: res.feedbackTone === 'red' ? 'red' : 'amber',
        title: res.feedbackTitle || 'Try again',
        message: res.error || 'Could not submit answer.',
      });
      if (res.feedbackTone === 'red') setQuery('');
      inputRef.current?.focus();
      return;
    }

    setQuery('');
    setFeedback(null);
  };

  const rankColor = (rank: number) => {
    if (rank === 1) return 'text-amber-400';
    if (rank === 2) return 'text-zinc-200';
    if (rank === 3) return 'text-orange-400';
    return 'text-zinc-500';
  };

  const renderEntryCard = (entry: DeepCutDuelRoundEntry) => (
    <div
      key={`${entry.managerId}-${entry.roundIdx ?? dc.roundIdx}`}
      className={`rounded-lg border p-3.5 ${toneClass(entry.rarityTone)}`}
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
          {entry.isBot && <Bot className="h-3.5 w-3.5 text-zinc-400" />}
          <span>{entry.managerName}</span>
          {entry.duplicatePick && (
            <span className="rounded bg-[#F97316] px-1.5 py-0.5 text-[9px] font-bold uppercase text-zinc-950">
              Same pick
            </span>
          )}
          {entry.autocorrected && entry.player && (
            <span className="rounded bg-black/40 px-1.5 py-0.5 text-[10px]">
              autocorrected
            </span>
          )}
        </div>
        <span className="font-mono-num text-base font-bold text-white">
          {entry.valid ? `+${entry.points}` : '0'} <span className="text-[10px] font-normal opacity-75">pts</span>
        </span>
      </div>

      <div className="flex items-center gap-3">
        {entry.player && <PlayerAvatar player={entry.player as any} size="sm" />}
        <div className="min-w-0 flex-1">
          <div className="truncate font-display text-xl font-bold uppercase text-white">
            {entry.player ? entry.player.name : 'No answer'}
          </div>
          <div className="text-[11px] opacity-85">
            {entry.valid
              ? `${entry.rarityTier} • ${entry.multiplier}x (~${entry.pickPct}% pick)`
              : entry.reason || 'Missed'}
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <main className="min-h-[calc(100vh-56px)] px-4 pb-16 pt-5">
      <div className="mx-auto max-w-4xl space-y-4">
        {/* Live Scoreboard Strip */}
        <div className="rounded-xl border border-zinc-800 bg-[#121419] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
              <Swords className="h-3.5 w-3.5 text-[#F97316]" />
              Deep Cut Duel • Round {Math.min(dc.roundIdx + 1, dc.totalRounds)} of {dc.totalRounds}
            </div>
            {dc.status !== 'finished' && (
              <span
                className={`flex items-center gap-1 font-mono-num text-sm font-bold ${
                  dc.timeLeft <= 5 ? 'text-rose-400' : 'text-zinc-200'
                }`}
              >
                <Timer className="h-3.5 w-3.5" /> {dc.timeLeft}s
              </span>
            )}
          </div>

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {sortedLive.map((p, idx) => (
              <div
                key={p.id}
                className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                  p.isYou && !isLocal
                    ? 'border-[#F97316]/60 bg-orange-500/10'
                    : 'border-zinc-800 bg-[#0D0F13]'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span className={`font-mono-num text-xs font-bold ${rankColor(idx + 1)}`}>
                    {idx === 0 && p.totalPoints > 0 ? <Crown className="h-3.5 w-3.5" /> : idx + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1 truncate font-semibold text-white">
                      {p.isBot && <Bot className="h-3 w-3 shrink-0 text-zinc-500" />}
                      <span className="truncate">{p.name}</span>
                      {p.isYou && !isLocal && (
                        <span className="text-[10px] font-medium text-[#F97316]">(you)</span>
                      )}
                    </div>
                    <div className="text-[10px] text-zinc-500">
                      {p.hits}/{dc.status === 'finished' ? dc.totalRounds : dc.roundIdx + (dc.status === 'round-reveal' ? 1 : 0)} hit • {p.comboOddsText}
                    </div>
                  </div>
                </div>

                <div className="text-right">
                  <div className="font-mono-num text-sm font-bold text-white">{p.totalPoints}</div>
                  {dc.status === 'playing' && (
                    <div className={`text-[10px] font-medium ${p.locked ? 'text-emerald-400' : 'text-zinc-500'}`}>
                      {p.locked ? 'Locked' : 'Typing'}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Progress Strip */}
        <div className="grid grid-cols-7 gap-1.5">
          {Array.from({ length: dc.totalRounds }).map((_, idx) => {
            const done =
              idx < dc.roundIdx || (idx === dc.roundIdx && dc.status !== 'playing') || dc.status === 'finished';
            const isCurr = idx === dc.roundIdx && dc.status === 'playing';
            const myHist = activePlayer?.history?.[idx];
            return (
              <div
                key={idx}
                className={`rounded-lg border py-1.5 text-center font-mono-num text-[11px] font-bold ${
                  isCurr
                    ? 'border-[#F97316] bg-orange-500/10 text-[#F97316]'
                    : done && myHist
                    ? myHist.valid
                      ? toneClass(myHist.rarityTone)
                      : 'border-rose-500/50 bg-rose-500/10 text-rose-300'
                    : done
                    ? 'border-zinc-700 bg-zinc-800 text-zinc-400'
                    : 'border-zinc-800 bg-[#0D0F13] text-zinc-600'
                }`}
              >
                {done && myHist ? (myHist.valid ? `+${myHist.points}` : '✕') : `${idx + 1}`}
              </div>
            );
          })}
        </div>

        {/* PLAYING */}
        {dc.status === 'playing' && dc.currentPrompt && (
          <div className="rounded-xl border border-zinc-800 bg-[#121419] p-5 sm:p-6">
            <div className="mb-4 h-1 w-full overflow-hidden rounded-full bg-zinc-800">
              <div
                className={`h-full transition-all duration-700 ease-linear ${
                  dc.timeLeft <= 5 ? 'bg-rose-500' : 'bg-[#F97316]'
                }`}
                style={{ width: `${Math.max(0, (dc.timeLeft / Math.max(1, dc.maxTime)) * 100)}%` }}
              />
            </div>

            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
              <span>
                {dc.roundIdx + 1} / {dc.totalRounds} • {dc.currentPrompt.badge}
              </span>
              {activePlayer && !activePlayer.locked && (
                <span className="rounded-md bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-300">
                  {activePlayer.triesLeft} {activePlayer.triesLeft === 1 ? 'try' : 'tries'} left
                </span>
              )}
            </div>

            <div className="text-center">
              <h2 className="font-display text-3xl font-bold uppercase text-white sm:text-5xl">
                {dc.currentPrompt.title}
              </h2>
              <p className="mt-1.5 text-sm text-zinc-400">{dc.currentPrompt.subtitle}</p>
            </div>

            {isLocal && unlockedLocalHumans.length > 0 && (
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                <span className="text-xs text-zinc-500">Turn:</span>
                {dc.players.filter((p) => !p.isBot).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    disabled={p.locked}
                    onClick={() => {
                      setLocalActiveId(p.id);
                      setQuery('');
                      setFeedback(null);
                      inputRef.current?.focus();
                    }}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                      p.locked
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300 opacity-70'
                        : activePlayer?.id === p.id
                        ? 'border-[#F97316] bg-[#F97316] text-zinc-950'
                        : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-zinc-500'
                    }`}
                  >
                    {p.name}
                  </button>
                ))}
              </div>
            )}

            {activePlayer && !activePlayer.locked ? (
              <form onSubmit={handleSubmit} className="mt-6 space-y-2.5">
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Search className="absolute left-3.5 top-3.5 h-4 w-4 text-zinc-500" />
                    <input
                      ref={inputRef}
                      type="text"
                      autoComplete="off"
                      autoCorrect="off"
                      spellCheck={false}
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder={
                        isLocal
                          ? `${activePlayer.name}: player name`
                          : 'Player name (hidden until reveal)'
                      }
                      className="w-full rounded-lg border border-zinc-700 bg-[#0D0F13] py-3 pl-10 pr-4 text-sm font-medium text-white placeholder:text-zinc-600 focus:border-[#F97316] focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={!query.trim() || submitting}
                    className="rounded-lg bg-[#F97316] px-6 font-display text-lg font-bold uppercase tracking-wide text-zinc-950 transition hover:bg-orange-400 disabled:opacity-35"
                  >
                    Lock
                  </button>
                </div>

                {feedback && (
                  <div
                    className={`flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-xs font-medium animate-slide-up ${
                      feedback.tone === 'red'
                        ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                        : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                    }`}
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      <span className="font-semibold">{feedback.title}:</span> {feedback.message}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-zinc-500">
                  <span className="inline-flex items-center gap-1">
                    <Lock className="h-3 w-3" /> Hidden until everyone locks or time runs out.
                  </span>
                  <button
                    type="button"
                    onClick={() => onSkip(activePlayer.id)}
                    className="font-medium text-zinc-400 hover:text-zinc-200"
                  >
                    Skip
                  </button>
                </div>
              </form>
            ) : (
              <div className="mt-6 space-y-3">
                {activePlayer?.myRoundResult && !isLocal && renderEntryCard(activePlayer.myRoundResult)}
                <div className="flex items-center justify-center gap-2 rounded-lg border border-zinc-800 bg-[#0D0F13] py-4 text-xs font-medium text-zinc-400">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  Waiting ({dc.players.filter((p) => p.locked).length}/{dc.players.length} locked)
                </div>
              </div>
            )}
          </div>
        )}

        {/* ROUND REVEAL */}
        {dc.status === 'round-reveal' && dc.lastRoundReveal && (
          <div className="space-y-4 rounded-xl border border-zinc-800 bg-[#121419] p-5 sm:p-6 animate-slide-up">
            <div className="text-center">
              <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                Round {dc.lastRoundReveal.roundIdx + 1} reveal
              </div>
              <h2 className="font-display text-3xl font-bold uppercase text-white sm:text-4xl">
                {dc.lastRoundReveal.prompt.title}
              </h2>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              {dc.lastRoundReveal.entries.map((entry) => renderEntryCard(entry))}
            </div>

            {dc.lastRoundReveal.bestDeepCut && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-[#0D0F13] px-3.5 py-2 text-xs">
                <span className="text-zinc-400">
                  Rarer option:{' '}
                  <strong className="text-zinc-100">{dc.lastRoundReveal.bestDeepCut.name}</strong>{' '}
                  ({dc.lastRoundReveal.bestDeepCut.team}, {dc.lastRoundReveal.bestDeepCut.pos}
                  {dc.lastRoundReveal.bestDeepCut.years ? `, ${dc.lastRoundReveal.bestDeepCut.years}` : ''})
                </span>
                <span className="font-mono-num font-semibold text-zinc-200">
                  {dc.lastRoundReveal.bestDeepCut.points} pts ({dc.lastRoundReveal.bestDeepCut.multiplier}x)
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={onNextRound}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#F97316] py-3 font-display text-lg font-bold uppercase tracking-wide text-zinc-950 transition hover:bg-orange-400"
            >
              {dc.roundIdx + 1 >= dc.totalRounds
                ? `Final standings (${dc.timeLeft}s)`
                : `Next (${dc.roundIdx + 2}/${dc.totalRounds}) • ${dc.timeLeft}s`}
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* FINISHED */}
        {dc.status === 'finished' && (
          <div className="space-y-5 rounded-xl border border-zinc-800 bg-[#121419] p-6 animate-slide-up">
            {dc.standings[0] && (
              <div className="text-center">
                <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Winner
                </div>
                <h2 className="font-display text-4xl font-bold uppercase text-white sm:text-5xl">
                  {dc.standings[0].name}
                </h2>
                <p className="mt-1 font-mono-num text-xs text-zinc-400">
                  {dc.standings[0].totalPoints} / 700 pts • {dc.standings[0].hits}/7 hit • {dc.standings[0].comboOddsText}
                </p>
              </div>
            )}

            <div className="space-y-1.5">
              {dc.standings.map((st) => (
                <div
                  key={st.managerId}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-4 py-3 text-sm ${
                    st.rank === 1
                      ? 'border-[#F97316]/50 bg-orange-500/10'
                      : 'border-zinc-800 bg-[#0D0F13]'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className={`font-mono-num text-sm font-bold ${rankColor(st.rank)}`}>
                      {st.rank}
                    </span>
                    <div>
                      <div className="flex items-center gap-1.5 font-semibold text-white">
                        {st.isBot && <Bot className="h-3.5 w-3.5 text-zinc-500" />}
                        {st.name}
                      </div>
                      <div className="text-[11px] text-zinc-500">
                        {st.hits}/7 hit • {st.comboOddsText}
                      </div>
                    </div>
                  </div>
                  <div className="font-mono-num text-xl font-bold text-white">
                    {st.totalPoints} <span className="text-xs font-normal text-zinc-500">pts</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">
                <Trophy className="h-3.5 w-3.5 text-[#F97316]" /> Breakdown
              </div>
              {Array.from({ length: dc.totalRounds }).map((_, rIdx) => {
                const title = dc.standings[0]?.history?.[rIdx]?.promptTitle || `Prompt ${rIdx + 1}`;
                return (
                  <div key={rIdx} className="rounded-lg border border-zinc-800 bg-[#0D0F13] p-3">
                    <div className="mb-1.5 text-xs font-semibold text-zinc-300">
                      {rIdx + 1}. {title}
                    </div>
                    <div className="grid gap-1.5 sm:grid-cols-2">
                      {dc.standings.map((st) => {
                        const h = st.history?.[rIdx];
                        return (
                          <div
                            key={`${st.managerId}-${rIdx}`}
                            className="flex items-center justify-between rounded-md bg-[#121419] px-2.5 py-1.5 text-xs"
                          >
                            <span className="truncate text-zinc-300">
                              <strong className="text-white">{st.name}:</strong>{' '}
                              {h?.valid && h.player ? `${h.player.name} (${h.multiplier}x)` : 'Missed'}
                            </span>
                            <span
                              className={`ml-2 shrink-0 rounded px-1.5 py-0.5 font-mono-num text-[10px] font-bold ${
                                h?.valid ? toneClass(h.rarityTone) : 'bg-rose-500/10 text-rose-300'
                              }`}
                            >
                              {h?.valid ? `+${h.points}` : '0'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              {room.isHost && (
                <button
                  type="button"
                  onClick={onRematch}
                  className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#F97316] px-5 py-3 font-display text-lg font-bold uppercase tracking-wide text-zinc-950 hover:bg-orange-400"
                >
                  <RotateCcw className="h-4 w-4" /> Rematch
                </button>
              )}
              <button
                type="button"
                onClick={onLeave}
                className="rounded-lg border border-zinc-700 bg-zinc-900 px-6 py-3 text-xs font-semibold text-zinc-300 hover:text-white"
              >
                Exit
              </button>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
