import { useState } from 'react';
import type { RoomState } from '../types';
import { copyText } from '../utils/copyText';
import { local } from '../utils/browserStorage';

/** Creates and copies a "Beat My Draft" link for a team this device drafted. */
export function ShareChallengeButton({ room }: { room: RoomState }) {
  const [status, setStatus] = useState<'idle' | 'saving' | 'copied'>('idle');
  const [error, setError] = useState<string | null>(null);
  const mine = room.managers.filter((manager) => manager.isYou && !manager.isBot && !manager.isHostOnly);
  // Pass-and-play seats share one screen, so send the team that won.
  const team = mine.find((manager) => manager.id === room.simulation?.championId) || mine[0];
  if (!team || room.showdownPlayback?.stage !== 'final' || room.settings.mode === 'deep-cut-duel') return null;

  const share = async () => {
    setStatus('saving');
    setError(null);
    try {
      const res = await fetch('/api/challenge', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomCode: room.code,
          matchId: room.showdownPlayback?.matchId,
          managerId: team.id,
          clientToken: local.getItem(`cc_tok_${room.code}`),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.id) throw new Error(data.error || 'Could not create a challenge link.');
      if (await copyText(`${window.location.origin}/challenge/${data.id}`)) {
        setStatus('copied');
        window.setTimeout(() => setStatus('idle'), 2600);
      } else setStatus('idle');
    } catch (err) {
      setStatus('idle');
      setError(err instanceof Error ? err.message : 'Could not create a challenge link.');
    }
  };

  return (
    <>
      <button type="button" className="ledger-link min-h-11" disabled={status === 'saving'} onClick={() => void share()}>
        {status === 'copied' ? 'Challenge link copied' : status === 'saving' ? 'Creating link…'
          : mine.length > 1 ? `Challenge a friend with ${team.name}’s draft` : 'Challenge a friend with this draft'}
      </button>
      {error && <p role="alert" className="basis-full text-sm text-[var(--accent-led-red)]">{error}</p>}
    </>
  );
}

/** Keeps the goal of a challenge visible while the player drafts against CPUs, then reports the result. */
export function ChallengeBanner({ room, onOpen }: { room: RoomState; onOpen: (id: string) => void }) {
  const challenge = room.challenge;
  if (!challenge) return null;
  const final = room.showdownPlayback?.stage === 'final';
  const won = final && room.managers.some((manager) => manager.isYou && !manager.isBot && manager.id === room.simulation?.championId);
  const text = final
    ? won ? `You beat ${challenge.senderName}’s draft.` : `${challenge.senderName}’s draft holds up.`
    : room.phase === 'drafting' || room.phase === 'revealing'
      ? `Same board ${challenge.senderName} drafted from. Draft against the CPUs, then your team plays theirs.`
      : `Your team against ${challenge.senderName}’s.`;
  return (
    <div role="status" className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-x-4 border-b border-[var(--border-subtle)] px-4 py-2 text-sm text-[var(--text-primary)]">
      <span>
        <strong>Draft challenge</strong>{' · '}{text}
        {final && challenge.save === 'failed' && ' Your result could not be saved.'}
      </span>
      {final && challenge.save === 'saved' && (
        <a className="ledger-link ml-auto inline-flex min-h-11 items-center" href={`/match/${room.showdownPlayback?.matchId}`}>Match page</a>
      )}
      {final && (
        <button type="button" className="ledger-link min-h-11" disabled={challenge.save === 'pending'} onClick={() => onOpen(challenge.id)}>
          {challenge.save === 'pending' ? 'Saving result…' : 'See challenge results'}
        </button>
      )}
    </div>
  );
}
