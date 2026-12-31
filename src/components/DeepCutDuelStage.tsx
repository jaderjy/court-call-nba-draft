import { ShotclockBackboard, type ShotEvent, type ShotEventKind } from './ShotclockBackboard';
import { sfx, type ShotSwishTier } from '../utils/sound';
import { DigitalReadout } from './DigitalReadout';
import { useState, useEffect, useRef } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bot,
  CheckCircle2,
  Crown,
  Lock,
  Search,
  Swords,
  Timer,
  Trophy,
} from 'lucide-react';
import { DeepCutDuelRoundEntry, RoomState } from '../types';
import { PlayerAvatar } from './PlayerCard';
import { RematchControls } from './RematchControls';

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
  onRematch: (accept: boolean) => Promise<void>;
  onReturnToLobby: () => Promise<void>;
  onLeave: () => void;
}

function toneClass(tone: string) {
  if (tone === 'violet') return 'border-[#ff7900] bg-[#2a1d11] text-[#fff6e7]';
  if (tone === 'emerald') return 'border-[#55f5c4] bg-[#132922] text-[#fff6e7]';
  if (tone === 'sky') return 'border-[#739e97] bg-[#162223] text-[#fff6e7]';
  if (tone === 'amber') return 'border-[#ffb65f] bg-[#2b2214] text-[#fff6e7]';
  return 'border-[#ff8c87] bg-[#2e1817] text-[#fff6e7]';
}

export function DeepCutDuelStage({
  room,
  onGuess,
  onSkip,
  onNextRound,
  onRematch,
  onReturnToLobby,
  onLeave,
}: DeepCutDuelStageProps) {
  const dc = room.deepCut;
  const [query, setQuery] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'red' | 'amber'; title: string; message: string } | null>(null);
  const [localActiveId, setLocalActiveId] = useState<string>('');
  const [shakeNonce, setShakeNonce] = useState(0);
  const [shotEvent, setShotEvent] = useState<ShotEvent | null>(null);
  const [inFlightPlayerName, setInFlightPlayerName] = useState<string | null>(null);
  const shotNonceRef = useRef(0);
  const lastTickSecRef = useRef<number | null>(null);
  const lastRoundLockRef = useRef<string>('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  const tierKindForPoints = (points: number): ShotSwishTier =>
    points >= 90 ? 'mythic' : points >= 70 ? 'deep-cut' : points >= 40 ? 'solid' : 'common';

  const emitShot = (kind: ShotEventKind, opts?: { buzzerBeater?: boolean; quick?: boolean; shooterName?: string | null }) => {
    shotNonceRef.current += 1;
    setInFlightPlayerName(opts?.shooterName ?? null);
    setShotEvent({ nonce: shotNonceRef.current, kind, buzzerBeater: opts?.buzzerBeater, quick: opts?.quick });
  };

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
    setShotEvent(null);
    lastTickSecRef.current = null;
    lastRoundLockRef.current = '';
    if (dc?.status === 'playing' && activePlayer && !activePlayer.locked) {
      inputRef.current?.focus();
    }
  }, [dc?.roundIdx, dc?.status]);

  useEffect(() => {
    if (!dc || dc.status !== 'playing' || room.clockPaused || activePlayer?.locked) {
      lastTickSecRef.current = null;
      return;
    }
    const sec = Math.max(0, Math.ceil(dc.timeLeft));
    if (sec >= 1 && sec <= 5 && sec !== lastTickSecRef.current) {
      lastTickSecRef.current = sec;
      sfx.shotTick(sec);
    } else if (sec === 0 && lastTickSecRef.current !== 0) {
      lastTickSecRef.current = 0;
      emitShot('timeout');
    } else if (sec > 5) {
      lastTickSecRef.current = null;
    }
  }, [dc?.timeLeft, dc?.status, room.clockPaused, activePlayer?.locked]);

  useEffect(() => {
    if (!dc || isLocal || !activePlayer?.locked || !activePlayer.myRoundResult) return;
    const key = `${dc.roundIdx}:${activePlayer.id}`;
    if (lastRoundLockRef.current === key) return;
    lastRoundLockRef.current = key;
    const res = activePlayer.myRoundResult;
    if (res.valid) emitShot(tierKindForPoints(res.points), { buzzerBeater: dc.timeLeft <= 3, shooterName: res.player?.name || null });
    else if (dc.timeLeft <= 0) emitShot('timeout');
    else emitShot('skip');
  }, [dc?.roundIdx, dc?.timeLeft, activePlayer?.id, activePlayer?.locked, activePlayer?.myRoundResult, isLocal]);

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
    (a, b) => b.totalPoints - a.totalPoints || b.hits - a.hits
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePlayer || activePlayer.locked || submitting || room.clockPaused) return;
    const raw = query.trim();
    if (!raw) return;

    setSubmitting(true);
    setFeedback(null);
    const res = await onGuess(activePlayer.id, raw);
    setSubmitting(false);

    if (!res.ok) {
      setShakeNonce((n) => n + 1);
      emitShot(res.feedbackTone === 'red' ? 'wrong' : 'invalid', { quick: res.feedbackTone === 'red', shooterName: raw });
      try { navigator.vibrate?.(35); } catch {}
      if (res.feedbackTone === 'red') {
        setFeedback({
          tone: 'red',
          title: '',
          message: res.error || 'Try again.',
        });
        setQuery('');
      } else if (/not found/i.test(res.error || '') || /not found/i.test(res.feedbackTitle || '')) {
        setFeedback(null);
      } else {
        setFeedback({
          tone: 'amber',
          title: '',
          message: res.error || 'Could not submit answer.',
        });
      }
      inputRef.current?.focus();
      return;
    }

    setQuery('');
    setFeedback(null);
  };

  const rankColor = (rank: number) => {
    if (rank === 1) return 'text-[#D9480F]';
    if (rank === 2) return 'text-[#141413]';
    if (rank === 3) return 'text-[#B45309]';
    return 'text-[#52525B]';
  };

  const renderEntryCard = (entry: DeepCutDuelRoundEntry) => (
    <div
      key={`${entry.managerId}-${entry.roundIdx ?? dc.roundIdx}`}
      className={`rounded-md border p-3.5 ${toneClass(entry.rarityTone)}`}
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#141413]">
          {entry.isBot && <Bot className="h-3.5 w-3.5 text-[#52525B]" />}
          <span>{entry.managerName}</span>
          {entry.duplicatePick && (
            <span className="rounded bg-[#E85D22] px-1.5 py-0.5 text-[9px] font-bold uppercase text-[#0E1015]">
              Same pick
            </span>
          )}
        </div>
        <span className="font-mono-num text-base font-bold text-[#141413]">
          {entry.valid ? `+${entry.points}` : '0'} <span className="text-[10px] font-normal opacity-75">pts</span>
        </span>
      </div>

      <div className="flex items-center gap-3">
        {entry.player && <PlayerAvatar player={entry.player as any} size="sm" />}
        <div className="min-w-0 flex-1">
          <div className="truncate font-display text-xl font-bold uppercase text-[#141413]">
            {entry.player ? entry.player.name : 'No answer'}
          </div>
          <div className="text-[11px] opacity-85">
            {entry.valid
              ? `${entry.rarityTier}`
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
        {room.clockPaused && (
          <div role="status" className="rounded-md border border-[#D97706]/50 bg-[#FEF3C7] px-3.5 py-2 font-mono-num text-xs font-semibold uppercase text-[#141413]">
            Clock paused by host — answers are preserved until play resumes.
          </div>
        )}
        <div className="rounded-md border border-[#D6D3CB] bg-[#FFFFFF] p-4 shadow-xs">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#52525B]">
              <Swords className="h-3.5 w-3.5 text-[#D9480F]" />
              Shotclock Duel • Round {Math.min(dc.roundIdx + 1, dc.totalRounds)} of {dc.totalRounds}
            </div>
            {dc.status !== 'finished' && dc.status !== 'playing' && (
              <span
                className={`flex items-center gap-1 font-mono-num text-sm font-bold ${
                  dc.timeLeft <= 5 ? 'text-[#B91C1C]' : 'text-[#141413]'
                }`}
              >
                <DigitalReadout seconds={dc.timeLeft}/>
              </span>
            )}
          </div>

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {sortedLive.map((p, idx) => (
              <div
                key={p.id}
                className={`flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs ${
                  p.isYou && !isLocal
                    ? 'border-[#141413] bg-[#FFEDD5]'
                    : 'border-[#D6D3CB] bg-[#F4F3EE]'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span className={`font-mono-num text-xs font-bold ${rankColor(idx + 1)}`}>
                    {idx === 0 && p.totalPoints > 0 ? <Crown className="h-3.5 w-3.5" /> : idx + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1 truncate font-semibold text-[#141413]">
                      {p.isBot && <Bot className="h-3 w-3 shrink-0 text-[#52525B]" />}
                      <span className="truncate">{p.name}</span>
                      {p.isYou && !isLocal && (
                        <span className="text-[10px] font-medium text-[#D9480F]">(you)</span>
                      )}
                    </div>
                    <div className="text-[10px] text-[#52525B]">
                      {p.locked && dc.status === 'playing' ? 'Locked' : `${p.hits} correct`}
                    </div>
                  </div>
                </div>

                <div className="text-right">
                  <div className="font-mono-num text-sm font-bold text-[#141413]">{p.totalPoints}</div>
                  {dc.status === 'playing' && (
                    <div className={`text-[10px] font-medium ${p.locked ? 'text-[#15803D]' : 'text-[#52525B]'}`}>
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
                className={`rounded-md border py-1.5 text-center font-mono-num text-[11px] font-bold ${
                  isCurr
                    ? 'border-[#ff7900] bg-[#2d1e10] text-[#ff9e48]'
                    : done && myHist
                    ? myHist.valid
                      ? toneClass(myHist.rarityTone)
                      : 'border-[#a34744] bg-[#2e1817] text-[#ff9590]'
                    : done
                    ? 'border-[#34403d] bg-[#1b2222] text-[#b7bdbb]'
                    : 'border-[#34403d] bg-[#141a1b] text-[#b7bdbb]'
                }`}
              >
                {done && myHist ? (myHist.valid ? `+${myHist.points}` : '✕') : `${idx + 1}`}
              </div>
            );
          })}
        </div>

        {/* PLAYING */}
        {dc.status === 'playing' && dc.currentPrompt && (
          <div className="rounded-md border border-[#D6D3CB] bg-[#FFFFFF] p-5 sm:p-6 shadow-xs">
            <ShotclockBackboard
              compact
              secondsLeft={dc.timeLeft}
              maxSeconds={dc.maxTime || 25}
              phase={activePlayer?.locked ? 'review' : 'live'}
              shotEvent={shotEvent}
              shooterName={inFlightPlayerName}
            />

            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#52525B]">
              <span>
                {dc.roundIdx + 1} / {dc.totalRounds} • {dc.currentPrompt.badge}
              </span>
              {activePlayer && !activePlayer.locked && (
                <span className="rounded-md bg-[#E8E6DF] px-2 py-0.5 text-[11px] text-[#27272A]">
                  {activePlayer.triesLeft} {activePlayer.triesLeft === 1 ? 'try' : 'tries'} left
                </span>
              )}
            </div>

            <div className="text-center">
              <h2 className="font-display text-3xl font-bold uppercase text-[#141413] sm:text-5xl">
                {dc.currentPrompt.title}
              </h2>
              <p className="mt-2 text-sm text-[#52525B]">{dc.currentPrompt.subtitle}</p>
            </div>

            {isLocal && unlockedLocalHumans.length > 0 && (
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                <span className="text-xs text-[#52525B]">Turn:</span>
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
                    className={`rounded-md border px-3 py-1.5 text-xs font-semibold transition ${
                      p.locked
                        ? 'border-[#328c6f] bg-[#143027] text-[#55f5c4] opacity-80'
                        : activePlayer?.id === p.id
                        ? 'border-[#ff7900] bg-[#ff7900] text-[#070b0c]'
                        : 'border-[#414d49] bg-[#141a1b] text-[#fff6e7] hover:border-[#55f5c4]'
                    }`}
                  >
                    {p.name}
                  </button>
                ))}
              </div>
            )}

            {activePlayer && !activePlayer.locked ? (
              <form onSubmit={handleSubmit} className="mt-6 space-y-2.5">
                <div key={shakeNonce} className={`flex gap-2 ${shakeNonce > 0 ? 'eb-input-invalid' : ''}`}>
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-[#b7bdbb]" />
                    <input
                      ref={inputRef}
                      type="text"
                      autoComplete="off"
                      autoCorrect="off"
                      spellCheck={false}
                      aria-label="Player name"
                      enterKeyHint="send"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder={
                        isLocal
                          ? `${activePlayer.name}: player name`
                          : 'Player name (hidden until reveal)'
                      }
                      style={{ paddingLeft: '2.5rem' }}
                      className="eb-sc-input w-full rounded-md border py-3 pr-4 text-base font-medium focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={!query.trim() || submitting || Boolean(room.clockPaused)}
                    className="ledger-button ledger-primary shrink-0"
                  >
                    Lock
                  </button>
                </div>

                <div className="flex min-h-[40px] items-center">
                  {feedback && (
                    <div
                      role="alert"
                      className={`flex w-full items-start gap-2 rounded-md border px-3.5 py-2 text-xs font-medium animate-slide-up ${
                        feedback.tone === 'red'
                          ? 'border-[#B91C1C]/40 bg-[#FEE2E2] text-[#B91C1C]'
                          : 'border-[#D97706]/40 bg-[#FEF3C7] text-[#141413]'
                      }`}
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <div>
                        {feedback.title ? <span className="font-semibold">{feedback.title}: </span> : null}
                        {feedback.message}
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-[#52525B]">
                  <span className="inline-flex items-center gap-1">
                    <Lock className="h-3 w-3" /> Hidden until everyone locks or time runs out.
                  </span>
                  <button
                    type="button"
                    disabled={Boolean(room.clockPaused) || submitting}
                    onClick={() => {
                      if (room.clockPaused) return;
                      emitShot('skip');
                      void onSkip(activePlayer.id);
                    }}
                    className="font-medium text-[#52525B] hover:text-[#141413] disabled:opacity-40"
                  >
                    Skip
                  </button>
                </div>
              </form>
            ) : (
              <div className="mt-6 space-y-3">
                {activePlayer?.myRoundResult && !isLocal && renderEntryCard(activePlayer.myRoundResult)}
                <div className="flex items-center justify-center gap-2 rounded-md border border-[#D6D3CB] bg-[#F4F3EE] py-4 text-xs font-medium text-[#52525B]">
                  <CheckCircle2 className="h-4 w-4 text-[#15803D]" />
                  Waiting ({dc.players.filter((p) => p.locked).length}/{dc.players.length} locked)
                </div>
              </div>
            )}
          </div>
        )}

        {/* ROUND REVEAL */}
        {dc.status === 'round-reveal' && dc.lastRoundReveal && (
          <div className="space-y-4 rounded-md border border-[#D6D3CB] bg-[#FFFFFF] p-5 sm:p-6 animate-slide-up shadow-xs">
            <div className="text-center">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#52525B]">
                Round {dc.lastRoundReveal.roundIdx + 1} reveal
              </div>
              <h2 className="font-display text-3xl font-bold uppercase text-[#141413] sm:text-4xl">
                {dc.lastRoundReveal.prompt.title}
              </h2>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              {dc.lastRoundReveal.entries.map((entry) => renderEntryCard(entry))}
            </div>

            {dc.lastRoundReveal.bestDeepCut && (
              <div className="rounded-md border border-[#D97706]/50 bg-[#FEF3C7] px-3.5 py-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-mono-num text-[10px] font-bold uppercase tracking-wider text-[#141413]">
                      Rarest Possible Answer
                    </div>
                    <div className="font-display text-base uppercase text-[#141413]">
                      {dc.lastRoundReveal.bestDeepCut.name}{' '}
                      <span className="font-sans text-[11px] font-semibold normal-case text-[#27272A]">
                        ({dc.lastRoundReveal.bestDeepCut.team}, {dc.lastRoundReveal.bestDeepCut.pos}
                        {dc.lastRoundReveal.bestDeepCut.years ? `, ${dc.lastRoundReveal.bestDeepCut.years}` : ''})
                      </span>
                    </div>
                    {dc.lastRoundReveal.bestDeepCut.statSummary && (
                      <div className="font-mono-num text-[10px] text-[#27272A]">
                        {dc.lastRoundReveal.bestDeepCut.statSummary}
                      </div>
                    )}
                  </div>
                  <div className="border border-[#141413] bg-[#141413] px-2.5 py-1 text-right font-mono-num text-[#FDE68A]">
                    <div className="text-[9px] text-[#F7F6F2]">
                      {dc.lastRoundReveal.bestDeepCut.points} pts
                    </div>
                  </div>
                </div>
              </div>
            )}

            {(isLocal ? room.isHost : room.managers.some(manager => manager.isYou && !manager.isBot && !manager.isHostOnly)) && <button
              type="button"
              disabled={Boolean(room.clockPaused)}
              onClick={() => { if (!room.clockPaused) void onNextRound(); }}
              className="flex w-full items-center justify-center gap-2 rounded-md bg-[#ff7900] py-3 font-display text-lg font-bold uppercase tracking-wide text-[#070b0c] transition hover:bg-[#ff9a3c] disabled:opacity-45"
            >
              {dc.roundIdx + 1 >= dc.totalRounds
                ? `Final standings (${dc.timeLeft}s)`
                : `Next (${dc.roundIdx + 2}/${dc.totalRounds}) • ${dc.timeLeft}s`}
              <ArrowRight className="h-4 w-4" />
            </button>}
          </div>
        )}

        {/* FINISHED */}
        {dc.status === 'finished' && (
          <div className="space-y-5 rounded-md border border-[#D6D3CB] bg-[#FFFFFF] p-6 animate-slide-up shadow-xs">
            {dc.standings[0] && (
              <div className="text-center">
                <div className="text-xs font-semibold uppercase tracking-wider text-[#52525B]">
                  {dc.winnerId ? 'Winner' : 'Draw'}
                </div>
                <h2 className="font-display text-4xl font-bold uppercase text-[#141413] sm:text-5xl">
                  {dc.winnerId ? dc.standings[0].name : dc.standings[0].hits === 0 ? 'No correct answers' : 'Tied at the buzzer'}
                </h2>
                <p className="mt-2 font-mono-num text-xs text-[#52525B]">
                  {dc.standings[0].totalPoints} pts · {dc.standings[0].hits}/7 correct
                </p>
              </div>
            )}

            <div className="space-y-1.5">
              {dc.standings.map((st) => (
                <div
                  key={st.managerId}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-md border px-4 py-3 text-sm ${
                    st.rank === 1
                      ? 'border-[#141413] bg-[#FFEDD5]'
                      : 'border-[#D6D3CB] bg-[#F4F3EE]'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className={`font-mono-num text-sm font-bold ${rankColor(st.rank)}`}>
                      {st.rank}
                    </span>
                    <div>
                      <div className="flex items-center gap-1.5 font-semibold text-[#141413]">
                        {st.isBot && <Bot className="h-3.5 w-3.5 text-[#52525B]" />}
                        {st.name}
                      </div>
                      <div className="text-[11px] text-[#52525B]">
                        {st.hits}/7 correct
                      </div>
                    </div>
                  </div>
                  <div className="font-mono-num text-xl font-bold text-[#141413]">
                    {st.totalPoints} <span className="text-xs font-normal text-[#52525B]">pts</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#52525B]">
                <Trophy className="h-3.5 w-3.5 text-[#D9480F]" /> Breakdown
              </div>
              {Array.from({ length: dc.totalRounds }).map((_, rIdx) => {
                const title = dc.standings[0]?.history?.[rIdx]?.promptTitle || `Prompt ${rIdx + 1}`;
                const rarest = dc.roundRarestAnswers?.[rIdx] || null;
                return (
                  <div key={rIdx} className="rounded-md border border-[#D6D3CB] bg-[#F4F3EE] p-3">
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#27272A]">
                        {rIdx + 1}. {title}
                      </span>
                      {rarest && (
                        <span className="font-mono-num text-[10px] font-bold text-[#52525B]">
                          Rarest: <span className="text-[#141413]">{rarest.name}</span> ({rarest.points} pts)
                        </span>
                      )}
                    </div>
                    <div className="grid gap-1.5 sm:grid-cols-2">
                      {dc.standings.map((st) => {
                        const h = st.history?.[rIdx];
                        return (
                          <div
                            key={`${st.managerId}-${rIdx}`}
                            className="flex items-center justify-between rounded-md bg-[#FFFFFF] px-2.5 py-1.5 text-xs"
                          >
                            <span className="truncate text-[#27272A]">
                              <strong className="text-[#141413]">{st.name}:</strong>{' '}
                              {h?.valid && h.player ? `${h.player.name}` : 'Missed'}
                            </span>
                            <span
                              className={`ml-2 shrink-0 rounded px-1.5 py-0.5 font-mono-num text-[10px] font-bold ${
                                h?.valid ? toneClass(h.rarityTone) : 'bg-[#FEE2E2] text-[#B91C1C]'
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
              <RematchControls room={room} onRematch={onRematch} />
              {room.isHost && (
                  <button
                    type="button"
                    onClick={onReturnToLobby}
                    className="zine-btn bg-[#FEF3C7] px-5 py-3 font-mono-num text-xs font-bold uppercase text-[#141413]"
                  >
                    Return to Lobby
                  </button>
              )}
              <button
                type="button"
                onClick={onLeave}
                className="zine-btn bg-[#141413] px-6 py-3 font-mono-num text-xs font-bold uppercase text-[#F7F6F2]"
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
