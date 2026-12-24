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
  Sparkles,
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
  if (tone === 'violet') return 'border-violet-400/60 bg-violet-500/20 text-violet-200';
  if (tone === 'emerald') return 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200';
  if (tone === 'sky') return 'border-sky-400/60 bg-sky-500/20 text-sky-200';
  if (tone === 'amber') return 'border-amber-400/60 bg-amber-500/20 text-amber-200';
  return 'border-rose-500/60 bg-rose-500/20 text-rose-200';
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
    ? dc?.players.find((p) => p.id === localActiveId && !p.isBot) || unlockedLocalHumans[0] || dc?.players.find((p) => !p.isBot) || null
    : myOnlinePlayer;

  // Reset input & feedback when round advances
  useEffect(() => {
    setQuery('');
    setFeedback(null);
    if (dc?.status === 'playing' && activePlayer && !activePlayer.locked) {
      inputRef.current?.focus();
    }
  }, [dc?.roundIdx, dc?.status]);

  // Keep localActiveId pointing at an unlocked human turn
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
        title: res.feedbackTitle || 'Try Again',
        message: res.error || 'Could not submit answer.',
      });
      if (res.feedbackTone === 'red') {
        setQuery('');
      }
      inputRef.current?.focus();
      return;
    }

    setQuery('');
    setFeedback(null);
  };

  const renderEntryCard = (entry: DeepCutDuelRoundEntry) => (
    <div
      key={`${entry.managerId}-${entry.roundIdx ?? dc.roundIdx}`}
      className={`rounded-2xl border p-3.5 ${toneClass(entry.rarityTone)}`}
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-white">
          {entry.isBot && <Bot className="h-3.5 w-3.5 text-sky-300" />}
          <span>{entry.managerName}</span>
          {entry.duplicatePick && (
            <span className="rounded bg-amber-400 px-1.5 py-0.5 text-[9px] font-extrabold text-slate-950">
              SAME PICK!
            </span>
          )}
          {entry.autocorrected && entry.player && (
            <span className="rounded bg-slate-950/60 px-1.5 py-0.5 text-[9px] text-amber-200">
              Autocorrected
            </span>
          )}
        </div>
        <span className="font-mono-num text-lg font-extrabold text-white">
          {entry.valid ? `+${entry.points}` : '0'} <span className="text-[10px] opacity-80">pts</span>
        </span>
      </div>

      <div className="flex items-center gap-3">
        {entry.player && <PlayerAvatar player={entry.player as any} size="sm" />}
        <div className="min-w-0 flex-1">
          <div className="truncate font-display text-xl font-bold uppercase text-white">
            {entry.player ? entry.player.name : 'No Answer'}
          </div>
          <div className="text-[11px] font-medium opacity-90">
            {entry.valid
              ? `${entry.rarityTier} • ${entry.multiplier}x rarity (~${entry.pickPct}% pick)`
              : entry.reason || 'Missed'}
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <main className="arena-grid min-h-[calc(100vh-58px)] px-4 pb-16 pt-5">
      <div className="mx-auto max-w-4xl space-y-4">
        {/* Live Scoreboard Strip */}
        <div className="rounded-3xl border border-violet-500/35 bg-[#12162A]/95 p-4 shadow-2xl">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-[0.2em] text-violet-300">
              <Swords className="h-4 w-4 text-amber-400" />
              Live Deep Cut Duel • Round {Math.min(dc.roundIdx + 1, dc.totalRounds)} of {dc.totalRounds}
            </div>
            <div className="flex items-center gap-2">
              {dc.status !== 'finished' && (
                <span
                  className={`flex items-center gap-1 rounded-full border px-3 py-1 font-mono-num text-sm font-extrabold ${
                    dc.timeLeft <= 5
                      ? 'border-rose-500/60 bg-rose-950/60 text-rose-300 animate-pulse'
                      : 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                  }`}
                >
                  <Timer className="h-3.5 w-3.5" /> {dc.timeLeft}s
                </span>
              )}
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {sortedLive.map((p, idx) => (
              <div
                key={p.id}
                className={`flex items-center justify-between gap-2 rounded-2xl border px-3 py-2 text-xs transition ${
                  p.isYou && !isLocal
                    ? 'border-violet-400/70 bg-violet-500/15'
                    : 'border-slate-800 bg-slate-950/75'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span className="font-mono-num text-xs font-extrabold text-amber-300">
                    {idx === 0 && p.totalPoints > 0 ? '👑' : `#${idx + 1}`}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1 truncate font-bold text-white">
                      {p.isBot && <Bot className="h-3 w-3 shrink-0 text-sky-300" />}
                      <span className="truncate">{p.name}</span>
                      {p.isYou && !isLocal && (
                        <span className="text-[9px] font-extrabold uppercase text-violet-300">(You)</span>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {p.hits}/{dc.status === 'finished' ? dc.totalRounds : dc.roundIdx + (dc.status === 'round-reveal' ? 1 : 0)} hit • {p.comboOddsText}
                    </div>
                  </div>
                </div>

                <div className="text-right">
                  <div className="font-mono-num text-sm font-extrabold text-white">{p.totalPoints}</div>
                  {dc.status === 'playing' && (
                    <div
                      className={`text-[9px] font-extrabold uppercase ${
                        p.locked ? 'text-emerald-300' : 'text-amber-300'
                      }`}
                    >
                      {p.locked ? 'Locked ✓' : 'Thinking…'}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 7-Round Progress Strip */}
        <div className="grid grid-cols-7 gap-1.5">
          {Array.from({ length: dc.totalRounds }).map((_, idx) => {
            const done = idx < dc.roundIdx || (idx === dc.roundIdx && dc.status !== 'playing') || dc.status === 'finished';
            const isCurr = idx === dc.roundIdx && dc.status === 'playing';
            const myHist = activePlayer?.history?.[idx];
            return (
              <div
                key={idx}
                className={`rounded-xl border py-1.5 text-center font-mono-num text-[11px] font-extrabold ${
                  isCurr
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/40'
                    : done && myHist
                    ? myHist.valid
                      ? toneClass(myHist.rarityTone)
                      : 'border-rose-500/50 bg-rose-950/40 text-rose-300'
                    : done
                    ? 'border-slate-700 bg-slate-900 text-slate-400'
                    : 'border-slate-800 bg-slate-950/60 text-slate-600'
                }`}
              >
                {done && myHist ? (myHist.valid ? `+${myHist.points}` : '✕') : `#${idx + 1}`}
              </div>
            );
          })}
        </div>

        {/* PLAYING PHASE */}
        {dc.status === 'playing' && dc.currentPrompt && (
          <div className="rounded-3xl border border-slate-800 bg-[#111726]/95 p-5 shadow-2xl sm:p-6">
            <div className="mb-4 h-1.5 w-full overflow-hidden rounded-full bg-slate-950">
              <div
                className={`h-full transition-all duration-700 ease-linear ${
                  dc.timeLeft <= 5
                    ? 'bg-gradient-to-r from-rose-600 to-red-400'
                    : 'bg-gradient-to-r from-violet-500 to-amber-400'
                }`}
                style={{ width: `${Math.max(0, (dc.timeLeft / Math.max(1, dc.maxTime)) * 100)}%` }}
              />
            </div>

            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <span className="rounded-full border border-violet-400/40 bg-violet-500/15 px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.2em] text-violet-200">
                Prompt {dc.roundIdx + 1} of {dc.totalRounds} • {dc.currentPrompt.badge}
              </span>
              {activePlayer && !activePlayer.locked && (
                <span className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 text-[10px] font-bold uppercase text-slate-300">
                  {activePlayer.triesLeft} {activePlayer.triesLeft === 1 ? 'Try' : 'Tries'} Left
                </span>
              )}
            </div>

            <div className="text-center">
              <h2 className="font-display text-3xl font-bold uppercase text-white sm:text-5xl">
                {dc.currentPrompt.title}
              </h2>
              <p className="mt-1.5 text-sm text-slate-300">{dc.currentPrompt.subtitle}</p>
            </div>

            {/* Local Mode Turn Switcher */}
            {isLocal && unlockedLocalHumans.length > 0 && (
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Answering:
                </span>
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
                    className={`rounded-xl border px-3 py-1.5 text-xs font-extrabold transition ${
                      p.locked
                        ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300 opacity-70'
                        : activePlayer?.id === p.id
                        ? 'border-amber-400 bg-amber-400 text-slate-950'
                        : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-amber-400/50'
                    }`}
                  >
                    {p.name} {p.locked ? '✓' : ''}
                  </button>
                ))}
              </div>
            )}

            {/* Input or Waiting Card */}
            {activePlayer && !activePlayer.locked ? (
              <form onSubmit={handleSubmit} className="mt-6 space-y-2.5">
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Search className="absolute left-4 top-4 h-5 w-5 text-slate-500" />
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
                          ? `${activePlayer.name}: type full player name...`
                          : 'Type full player name & hit Enter (secret lock-in)...'
                      }
                      className="w-full rounded-2xl border border-slate-700 bg-slate-950/90 py-3.5 pl-12 pr-4 text-base font-semibold text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-400/20"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={!query.trim() || submitting}
                    className="rounded-2xl bg-gradient-to-r from-violet-500 to-amber-400 px-6 font-display text-lg font-bold uppercase tracking-wider text-slate-950 shadow-lg transition hover:brightness-110 disabled:opacity-35"
                  >
                    Lock In
                  </button>
                </div>

                {feedback && (
                  <div
                    className={`flex items-start gap-2 rounded-2xl border px-4 py-3 text-xs font-bold animate-slide-up ${
                      feedback.tone === 'red'
                        ? 'border-rose-500/60 bg-rose-950/60 text-rose-100'
                        : 'border-amber-400/60 bg-amber-950/50 text-amber-100'
                    }`}
                  >
                    <AlertCircle
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        feedback.tone === 'red' ? 'text-rose-400' : 'text-amber-300'
                      }`}
                    />
                    <div>
                      <span
                        className={`uppercase tracking-wider ${
                          feedback.tone === 'red' ? 'text-rose-300' : 'text-amber-300'
                        }`}
                      >
                        {feedback.title}
                      </span>{' '}
                      {feedback.message}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <Lock className="h-3 w-3 text-violet-300" />
                    Answers stay hidden until everyone locks in or the clock hits 0!
                  </span>
                  <button
                    type="button"
                    onClick={() => onSkip(activePlayer.id)}
                    className="font-bold text-slate-400 hover:text-rose-300"
                  >
                    Skip →
                  </button>
                </div>
              </form>
            ) : (
              <div className="mt-6 space-y-3">
                {activePlayer?.myRoundResult && !isLocal && (
                  renderEntryCard(activePlayer.myRoundResult)
                )}
                <div className="flex items-center justify-center gap-2 rounded-2xl border border-violet-500/35 bg-violet-950/25 py-4 text-sm font-bold text-violet-200 animate-pulse">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  Waiting for opponents to lock in ({dc.players.filter((p) => p.locked).length}/{dc.players.length})...
                </div>
              </div>
            )}
          </div>
        )}

        {/* ROUND REVEAL PHASE */}
        {dc.status === 'round-reveal' && dc.lastRoundReveal && (
          <div className="space-y-4 rounded-3xl border border-amber-400/45 bg-[#111726]/95 p-5 shadow-2xl sm:p-6 animate-slide-up">
            <div className="text-center">
              <div className="mb-1 inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.2em] text-amber-300">
                <Sparkles className="h-3.5 w-3.5" /> Round {dc.lastRoundReveal.roundIdx + 1} Reveal
              </div>
              <h2 className="font-display text-3xl font-bold uppercase text-white sm:text-4xl">
                {dc.lastRoundReveal.prompt.title}
              </h2>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              {dc.lastRoundReveal.entries.map((entry) => renderEntryCard(entry))}
            </div>

            {dc.lastRoundReveal.bestDeepCut && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/80 px-4 py-2.5 text-xs">
                <span className="text-slate-400">
                  Sample ultra-rare answer:{' '}
                  <strong className="text-emerald-300">{dc.lastRoundReveal.bestDeepCut.name}</strong>{' '}
                  ({dc.lastRoundReveal.bestDeepCut.team} • {dc.lastRoundReveal.bestDeepCut.pos}
                  {dc.lastRoundReveal.bestDeepCut.years ? ` • ${dc.lastRoundReveal.bestDeepCut.years}` : ''})
                </span>
                <span className="font-mono-num font-extrabold text-violet-300">
                  {dc.lastRoundReveal.bestDeepCut.points} pts ({dc.lastRoundReveal.bestDeepCut.multiplier}x)
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={onNextRound}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-500 to-amber-400 py-3.5 font-display text-xl font-bold uppercase tracking-wider text-slate-950 shadow-lg transition hover:brightness-110"
            >
              {dc.roundIdx + 1 >= dc.totalRounds
                ? `See Final Standings (${dc.timeLeft}s)`
                : `Next Prompt (${dc.roundIdx + 2}/${dc.totalRounds}) • ${dc.timeLeft}s`}
              <ArrowRight className="h-5 w-5" />
            </button>
          </div>
        )}

        {/* FINISHED / PODIUM PHASE */}
        {dc.status === 'finished' && (
          <div className="space-y-5 rounded-3xl border border-amber-400/50 bg-gradient-to-br from-[#1C1628] via-[#111726] to-[#0A0D14] p-6 shadow-2xl animate-slide-up">
            {dc.standings[0] && (
              <div className="text-center">
                <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-1 text-[11px] font-extrabold uppercase tracking-[0.2em] text-amber-300">
                  <Crown className="h-3.5 w-3.5" /> Deep Cut Duel Champion
                </div>
                <h2 className="font-display text-4xl font-bold uppercase text-white sm:text-6xl">
                  {dc.standings[0].name}
                </h2>
                <p className="mt-1 text-sm font-bold text-amber-300">
                  {dc.standings[0].totalPoints} / 700 pts • {dc.standings[0].hits}/7 Hit • Combo: {dc.standings[0].comboOddsText}
                </p>
              </div>
            )}

            {/* Final Standings Table */}
            <div className="space-y-2">
              {dc.standings.map((st) => (
                <div
                  key={st.managerId}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-sm ${
                    st.rank === 1
                      ? 'border-amber-400/60 bg-amber-500/15'
                      : 'border-slate-800 bg-slate-950/75'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono-num text-base font-extrabold text-amber-300">
                      {st.rank === 1 ? '🥇' : st.rank === 2 ? '🥈' : st.rank === 3 ? '🥉' : `#${st.rank}`}
                    </span>
                    <div>
                      <div className="flex items-center gap-1.5 font-bold text-white">
                        {st.isBot && <Bot className="h-3.5 w-3.5 text-sky-300" />}
                        {st.name}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {st.hits}/7 Hit • Combo Odds: {st.comboOddsText}
                      </div>
                    </div>
                  </div>
                  <div className="font-mono-num text-2xl font-extrabold text-white">
                    {st.totalPoints} <span className="text-xs text-slate-400">pts</span>
                  </div>
                </div>
              ))}
            </div>

            {/* 7-Round Pick-by-Pick Breakdown */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.2em] text-slate-400">
                <Trophy className="h-3.5 w-3.5 text-violet-300" /> 7-Round Breakdown
              </div>
              {Array.from({ length: dc.totalRounds }).map((_, rIdx) => {
                const title = dc.standings[0]?.history?.[rIdx]?.promptTitle || `Prompt #${rIdx + 1}`;
                return (
                  <div key={rIdx} className="rounded-2xl border border-slate-800 bg-slate-950/70 p-3">
                    <div className="mb-1.5 text-xs font-extrabold uppercase text-violet-300">
                      #{rIdx + 1} • {title}
                    </div>
                    <div className="grid gap-1.5 sm:grid-cols-2">
                      {dc.standings.map((st) => {
                        const h = st.history?.[rIdx];
                        return (
                          <div
                            key={`${st.managerId}-${rIdx}`}
                            className="flex items-center justify-between rounded-xl bg-slate-900/90 px-2.5 py-1.5 text-xs"
                          >
                            <span className="truncate font-semibold text-slate-200">
                              <strong className="text-white">{st.name}:</strong>{' '}
                              {h?.valid && h.player ? `${h.player.name} (${h.multiplier}x)` : 'Missed'}
                            </span>
                            <span
                              className={`ml-2 shrink-0 rounded px-1.5 py-0.5 font-mono-num text-[10px] font-extrabold ${
                                h?.valid ? toneClass(h.rarityTone) : 'bg-rose-950/60 text-rose-300'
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

            <div className="flex flex-wrap gap-2.5 pt-2">
              {room.isHost && (
                <button
                  type="button"
                  onClick={onRematch}
                  className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-500 to-amber-400 px-5 py-3.5 font-display text-xl font-bold uppercase tracking-wider text-slate-950 shadow-lg hover:brightness-110"
                >
                  <RotateCcw className="h-5 w-5" /> Rematch (Back to Lobby)
                </button>
              )}
              <button
                type="button"
                onClick={onLeave}
                className="rounded-2xl border border-slate-700 bg-slate-900 px-6 py-3.5 text-xs font-extrabold uppercase tracking-wider text-slate-300 hover:text-white"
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
