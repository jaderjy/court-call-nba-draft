import { useState } from 'react';
import { Smile, X } from 'lucide-react';
import { ReactionEvent } from '../types';

const EMOJIS = ['🔥', '💀', '😂', '💸', '🧱', '👑'];

interface ReactionOverlayProps {
  reactions: ReactionEvent[];
  onSend: (emoji: string) => void;
  raisedMobile?: boolean;
}

export function ReactionOverlay({ reactions, onSend, raisedMobile = false }: ReactionOverlayProps) {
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
            <span className="text-4xl">{r.emoji}</span>
            {r.senderName && (
              <span className="mt-0.5 border border-[#0E0E0E] bg-[#FACC15] px-2 py-0.5 font-mono-num text-[10px] font-bold text-[#0E0E0E]">
                {r.senderName}
              </span>
            )}
          </div>
        ))}
      </div>

      {/* Collapsible Brutalist Reaction Stamp (bottom-left so it never covers right-side $price / OVR / MIN) */}
      <div
        className={`fixed left-3 z-40 flex items-center gap-1.5 ${
          raisedMobile ? 'bottom-16 lg:bottom-3' : 'bottom-3'
        }`}
      >
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="zine-btn flex h-10 w-10 items-center justify-center bg-[#FACC15] text-[#0E0E0E]"
          title={open ? 'Close reactions' : 'Send reaction'}
          aria-label={open ? 'Close reactions' : 'Send reaction'}
        >
          {open ? <X className="h-4 w-4" /> : <Smile className="h-4 w-4" />}
        </button>
        {open && (
          <div className="flex items-center gap-1 border-2 border-[#0E0E0E] bg-[#FAF7F0] p-1 shadow-[3px_3px_0_#0E0E0E]">
            {EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => {
                  onSend(emoji);
                  setOpen(false);
                }}
                className="flex h-9 w-9 items-center justify-center border border-transparent text-base transition hover:border-[#0E0E0E] hover:bg-[#FACC15] active:scale-90"
                title={`React ${emoji}`}
              >
                {emoji}
              </button>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
