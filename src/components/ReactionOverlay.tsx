import { useState } from 'react';
import { Smile, X } from 'lucide-react';
import { ReactionEvent } from '../types';

const EMOJIS = ['🔥', '💀', '😂', '💸', '🧱', '👑'];

interface ReactionOverlayProps {
  reactions: ReactionEvent[];
  onSend: (emoji: string) => void;
}

export function ReactionOverlay({ reactions, onSend }: ReactionOverlayProps) {
  const [open, setOpen] = useState(false);

  return (
    <>
      {/* Floating Rising Bubbles */}
      <div className="pointer-events-none fixed inset-0 z-50 overflow-hidden">
        {reactions.map((r) => (
          <div
            key={r.id}
            className="animate-float-reaction fixed bottom-16 flex flex-col items-center"
            style={{ left: `${r.x}%` }}
          >
            <span className="text-4xl drop-shadow-[0_6px_12px_rgba(0,0,0,0.65)]">{r.emoji}</span>
            {r.senderName && (
              <span className="mt-0.5 rounded-full bg-zinc-950/85 px-2 py-0.5 text-[10px] font-bold text-white shadow">
                {r.senderName}
              </span>
            )}
          </div>
        ))}
      </div>

      {/* Collapsible Reaction Button so it never clutters controls */}
      <div className="fixed bottom-3 right-3 z-40 flex items-center gap-1.5">
        {open && (
          <div className="flex items-center gap-1 rounded-full border border-zinc-700 bg-[#121419] p-1 shadow-xl">
            {EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => {
                  onSend(emoji);
                  setOpen(false);
                }}
                className="flex h-8 w-8 items-center justify-center rounded-full text-base transition hover:bg-zinc-800 active:scale-90"
                title={`React ${emoji}`}
              >
                {emoji}
              </button>
            ))}
          </div>
        )}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex h-10 w-10 items-center justify-center rounded-full border border-zinc-700 bg-[#121419] text-zinc-300 shadow-lg transition hover:border-zinc-500 hover:text-white"
          title={open ? 'Close reactions' : 'Send reaction'}
        >
          {open ? <X className="h-4 w-4" /> : <Smile className="h-4 w-4" />}
        </button>
      </div>
    </>
  );
}
