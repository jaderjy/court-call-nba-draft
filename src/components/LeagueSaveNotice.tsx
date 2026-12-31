import type { RoomState } from '../types';

export function LeagueSaveNotice({ room, onRetry }: { room: RoomState; onRetry: (matchId: string) => Promise<void> }) {
  const receipts = room.leagueReceipts || [];
  const canRetry = room.isHost || room.managers.some(manager => manager.isYou && !manager.isBot && !manager.isHostOnly);
  if (!receipts.length) return null;
  return (
    <div className="mx-auto w-full max-w-7xl divide-y divide-[#D6D3CB] px-4 text-sm">
      {receipts.map(receipt => (
        <div key={receipt.matchId} role="status" className="flex flex-wrap items-center justify-between gap-x-4 border-b border-[#D6D3CB] py-2">
          <span>
            <strong className="text-[#141413]">{receipt.leagueCode} league</strong>
            {' · '}
            {receipt.status === 'pending' ? 'Saving match result…' : receipt.status === 'saved' ? 'Match result saved'
              : receipt.retryScheduled ? 'Match result pending. We’ll retry automatically.' : 'Match result still needs to be saved.'}
            {receipts.length > 1 && <time className="ml-2 font-mono-num text-xs" dateTime={new Date(receipt.createdAt).toISOString()}>
              {new Date(receipt.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
            </time>}
          </span>
          {receipt.status === 'failed' && canRetry && (
            <button type="button" className="ledger-link min-h-11" onClick={() => void onRetry(receipt.matchId)}>Retry league save</button>
          )}
        </div>
      ))}
    </div>
  );
}
