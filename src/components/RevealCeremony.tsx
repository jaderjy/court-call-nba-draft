import { useState, useEffect, type CSSProperties } from 'react';
import { Eye, FastForward, Flame, Play, Shuffle, Trophy } from 'lucide-react';
import { shouldIgnoreGlobalShortcut } from '../../shared/keyboardGuards.js';
import { AutoSetScope, RoomState } from '../types';
import { formatPositions } from '../utils/positions';
import { PlayerAvatar } from './PlayerCard';
import { RosterBoard } from './RosterBoard';

/** One still-hidden pick from each of the first two managers who have any, shown as face-down cards. */
function hiddenPicks(room: RoomState) {
  return room.managers
    .filter((m) => !m.isHostOnly)
    .flatMap((m) => {
      const slot = m.roster.find((s) => s.pick && !s.pick.revealed);
      return slot?.pick ? [{ key: m.id, manager: m.name, slot: slot.slotType, clue: slot.pick.clueShown, price: slot.pick.pricePaid }] : [];
    })
    .slice(0, 2);
}

function HiddenCard({ pick, side }: { pick: ReturnType<typeof hiddenPicks>[number]; side: 'left' | 'right' }) {
  return (
    <div className={`hd-reveal-clue is-${side}`}>
      <strong className="eb-display">{pick.slot}</strong>
      <span>{pick.clue}</span>
      <em className="font-mono-num">{pick.manager} ${pick.price}</em>
    </div>
  );
}

interface RevealCeremonyProps {
  room: RoomState;
  onRevealNext: () => void;
  onRevealAll: () => void;
  onSwapSlots: (managerId: string, idxA: number, idxB: number) => void;
  onAutoOptimize: (managerId: string, scope?: AutoSetScope) => void;
  onUsePowerUp: (payload: { managerId: string; type: 'blind-swap'; targetManagerId: string }) => void;
}

export function RevealCeremony({
  room,
  onRevealNext,
  onRevealAll,
  onSwapSlots,
  onAutoOptimize,
  onUsePowerUp,
}: RevealCeremonyProps) {
  const [autoPlaying, setAutoPlaying] = useState(false);
  const [swapActorId, setSwapActorId] = useState('');
  const [swapTargetId, setSwapTargetId] = useState('');
  const showRatings = room.settings.showRatings !== false;
  const showStats = room.settings.showStats !== false;

  const eligibleLocalActors =
    room.playStyle === 'local'
      ? room.managers.filter(
          (m) =>
            !m.isBot &&
            !m.isHostOnly &&
            !m.powerUpUsed &&
            m.roster.some((s) => s.pick && !s.pick.revealed)
        )
      : [];

  const myManager =
    room.playStyle === 'online'
      ? room.managers.find((m) => m.isYou && !m.isBot && !m.isHostOnly)
      : eligibleLocalActors.find((m) => m.id === swapActorId) || eligibleLocalActors[0];

  const swapOpps = myManager
    ? room.managers.filter(
        (m) =>
          m.id !== myManager.id &&
          !m.isHostOnly &&
          m.roster.some((s) => s.pick && !s.pick.revealed)
      )
    : [];
  const myHasUnrevealed = Boolean(myManager?.roster.some((s) => s.pick && !s.pick.revealed));
  const canBlindSwap =
    room.settings.powerUpsEnabled &&
    Boolean(myManager && !myManager.powerUpUsed && myHasUnrevealed && swapOpps.length > 0);
  const chosenSwapTarget = swapOpps.find((o) => o.id === swapTargetId) || swapOpps[0];

  const canReveal = Boolean(room.isHost);

  useEffect(() => {
    if (!canReveal && autoPlaying) {
      setAutoPlaying(false);
    }
  }, [canReveal, autoPlaying]);

  useEffect(() => {
    if (!autoPlaying || !canReveal) return;
    if (room.revealRemaining === 0 && room.currentReveal) {
      const doneTimer = setTimeout(() => {
        setAutoPlaying(false);
        onRevealNext();
      }, 2200);
      return () => clearTimeout(doneTimer);
    }
    const id = setTimeout(() => {
      onRevealNext();
    }, 2400);
    return () => clearTimeout(id);
  }, [autoPlaying, canReveal, room.revealRemaining, room.currentReveal?.id, onRevealNext]);

  const current = room.currentReveal;
  const totalPicks = room.managers
    .filter((m) => !m.isHostOnly)
    .reduce((sum, m) => sum + m.roster.filter((s) => Boolean(s.pick)).length, 0);
  const revealedCount = Math.max(0, totalPicks - room.revealRemaining);
  const revealPct = totalPicks > 0 ? Math.min(100, Math.round((revealedCount / totalPicks) * 100)) : 0;

  const [leftHidden, rightHidden] = hiddenPicks(room);
  const stats = current?.player.stats;

  useEffect(() => {
    if (!canReveal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      if (shouldIgnoreGlobalShortcut(e)) return;
      e.preventDefault();
      onRevealNext();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canReveal, onRevealNext]);

  return (
    <div className="hd-draft-arena">
    <div className="hd-draft-arena-bg" aria-hidden="true"><div /></div>
    <main className="animate-page-in mx-auto w-full max-w-7xl px-4 py-6 pb-24">
      <section className="hd-reveal" aria-labelledby="reveal-heading">
        <p className="hd-reveal-count font-mono-num">
          Grand Reveal · {revealedCount}/{totalPicks || revealedCount}
        </p>
        <h1 id="reveal-heading" className="eb-display">Who did everyone actually draft?</h1>
        {totalPicks > 0 && (
          <div className="hd-reveal-bar" aria-hidden="true"><div style={{ width: `${revealPct}%` }} /></div>
        )}

        <div className="hd-reveal-cards">
          {leftHidden && <HiddenCard pick={leftHidden} side="left" />}
          {current ? (
            <article
              key={current.id}
              className="hd-reveal-hero is-flipping"
              style={{ '--team': current.player.teamColor || '#334155' } as CSSProperties}
              aria-live="polite"
            >
              <div className="hd-reveal-face"><PlayerAvatar player={current.player} size="lg" /></div>
              <div className="hd-reveal-info">
                <div>
                  <p className="hd-reveal-meta font-mono-num">
                    {current.player.team} #{current.player.jersey} · {formatPositions(current.player)}
                    {current.player.seasonLabel ? ` · ${current.player.seasonLabel}` : ''}
                  </p>
                  <h2
                    className="eb-display"
                    style={{ '--len': Math.max(7, ...(current.player.name || '').split(/[\s-]/).map((w) => w.length)) } as CSSProperties}
                  >
                    {current.player.name}
                  </h2>
                  {showStats && stats && (
                    <p className="hd-reveal-meta font-mono-num">{stats.ppg} PPG · {stats.rpg} RPG · {stats.apg} APG</p>
                  )}
                </div>
                <p className="hd-reveal-quote">“{current.clueShown}”</p>
                <div>
                  {current.forcedByName && (
                    <p className="hd-reveal-forced">
                      <Flame className="h-3.5 w-3.5" aria-hidden="true" /> Forced by {current.forcedByName} (${current.forcedCost})
                    </p>
                  )}
                  <p className="hd-reveal-paid font-mono-num">
                    {current.managerName} paid ${current.pricePaid}
                    {showRatings && current.player.ovr != null && <span> · {current.player.ovr} OVR</span>}
                  </p>
                  {showRatings && current.grade.tag && <p className="hd-reveal-grade">{current.grade.tag}</p>}
                </div>
              </div>
            </article>
          ) : (
            <div className="hd-reveal-hero is-back">
              <strong className="eb-display">?</strong>
              <p>{canReveal ? 'Flip the first card when everyone is ready.' : 'The host flips the first card.'}</p>
            </div>
          )}
          {rightHidden && <HiddenCard pick={rightHidden} side="right" />}
        </div>

        {/* Reveal Controls */}
        <div className="hd-reveal-controls">
          {canReveal ? (
            room.revealRemaining > 0 ? (
              <>
                <button
                  onClick={onRevealNext}
                  className="hd-reveal-btn is-primary"
                >
                  <Eye className="h-4 w-4" />
                  Reveal Next ({room.revealRemaining})
                  <span className="hidden font-mono-num text-[11px] font-normal opacity-80 sm:inline">
                    (Enter)
                  </span>
                </button>

                <button
                  onClick={() => setAutoPlaying((a) => !a)}
                  className={`hd-reveal-btn ${autoPlaying ? 'is-on' : ''}`}
                  aria-pressed={autoPlaying}
                >
                  <Play className="h-4 w-4" />
                  {autoPlaying ? 'Pause Auto-Reveal' : 'Auto-Play'}
                </button>

                <button
                  onClick={onRevealAll}
                  className="hd-reveal-btn"
                >
                  <FastForward className="h-4 w-4" /> Reveal All
                </button>
              </>
            ) : (
              <button
                onClick={onRevealNext}
                className="hd-reveal-btn is-primary"
              >
                <Trophy className="h-6 w-6" /> Go To Finals Showdown
              </button>
            )
          ) : (
            <p
              role="status"
              aria-live="polite"
              className="hd-reveal-wait"
            >
              {room.revealRemaining > 0
                ? `Waiting for the host · ${room.revealRemaining} ${room.revealRemaining === 1 ? 'pick' : 'picks'} left`
                : 'Waiting for the host to start the Finals Showdown…'}
            </p>
          )}
        </div>

        {/* Blind Swap Power-Up */}
        {canBlindSwap && myManager && chosenSwapTarget && (
          <div className="mx-auto mt-4 flex max-w-xl flex-wrap items-center justify-center gap-2 rounded-md border border-[#7C3AED]/30 bg-[#EDE9FE] px-4 py-2.5">
            <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#5B21B6]">
              <Shuffle className="h-4 w-4 text-[#7C3AED]" />
              {myManager.name}’s 1x Blind Swap
            </span>
            {room.playStyle === 'local' && eligibleLocalActors.length > 1 && (
              <select
                value={myManager.id}
                onChange={(e) => setSwapActorId(e.target.value)}
                className="rounded-md border border-[#D6D3CB] bg-[#FFFFFF] px-2.5 py-1 text-xs font-medium text-[#141413]"
              >
                {eligibleLocalActors.map((a) => (
                  <option key={a.id} value={a.id}>From: {a.name}</option>
                ))}
              </select>
            )}
            {swapOpps.length > 1 && (
              <select
                value={chosenSwapTarget.id}
                onChange={(e) => setSwapTargetId(e.target.value)}
                className="rounded-md border border-[#D6D3CB] bg-[#FFFFFF] px-2.5 py-1 text-xs font-medium text-[#141413]"
              >
                {swapOpps.map((o) => (
                  <option key={o.id} value={o.id}>{o.name}</option>
                ))}
              </select>
            )}
            <button
              onClick={() =>
                onUsePowerUp({
                  managerId: myManager.id,
                  type: 'blind-swap',
                  targetManagerId: chosenSwapTarget.id,
                })
              }
              className="rounded-md bg-[#7C3AED] px-3.5 py-1.5 text-xs font-semibold uppercase text-white transition hover:bg-[#6D28D9]"
            >
              Swap Mystery Pick w/ {chosenSwapTarget.name}
            </button>
          </div>
        )}
      </section>

      {/* Live Updating Rosters */}
      <RosterBoard room={room} onSwapSlots={onSwapSlots} onAutoOptimize={onAutoOptimize} />
    </main>
    </div>
  );
}
