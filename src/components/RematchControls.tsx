import { useState } from 'react';
import type { RoomState } from '../types';

export function RematchControls({ room, onRematch }: {
  room: RoomState;
  onRematch: (accept: boolean) => Promise<void>;
}) {
  const [sending, setSending] = useState(false);
  const offer = room.rematch;
  if (!offer?.canAct) return null;
  const waiting = offer.waiting.filter(manager => !room.managers.some(seat => seat.id === manager.id && seat.isYou));
  const request = async (accept: boolean) => {
    setSending(true);
    try {
      await onRematch(accept);
    } finally {
      setSending(false);
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      {(!offer.accepted || !waiting.length) && (
        <button type="button" className="ledger-button ledger-primary min-w-[116px] justify-center" onClick={() => void request(true)} disabled={sending}>
          {offer.expiresSeats && !waiting.length ? 'Rematch with CPU' : room.rematchVotes?.length ? 'Accept rematch' : 'Rematch'}
        </button>
      )}
      {offer.accepted && (
        <button type="button" className="ledger-link min-h-11" onClick={() => void request(false)} disabled={sending}>
          Cancel rematch request
        </button>
      )}
      <p role="status" className="basis-full min-h-[20px] text-sm text-[#57534E]">
        {offer.accepted && waiting.length > 0
          ? `Waiting for ${waiting.map(manager => manager.connected ? manager.name : `${manager.name} to reconnect`).join(', ')}.`
          : waiting.some(manager => !manager.connected) ? 'A manager is reconnecting.' : '\u00A0'}
      </p>
    </div>
  );
}
