import { useState } from 'react';
import { Smile, X } from 'lucide-react';
import { ReactionEvent } from '../types';

const EMOJIS = ['🔥', '💀', '😂', '💸', '🧱', '👑'];

interface ReactionOverlayProps {
  reactions: ReactionEvent[];
  onSend: (emoji: string) => void;
  raisedMobile?: boolean;
  hideTrigger?: boolean;
  canReact?: boolean;
  disabledReason?: string | null;
}

export function ReactionOverlay({
  reactions,
  onSend,
  raisedMobile = false,
  hideTrigger = false,
  canReact = true,
  disabledReason = null,
}: ReactionOverlayProps) {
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
              <span className="mt-0.5 rounded border border-[#D6D3CB] bg-[#FFFFFF] px-2 py-0.5 font-mono-num text-[10px] font-medium text-[#141413] shadow-xs">
                {r.senderName}
              </span>
            )}
          </div>
        ))}
      </div>

      {/* Quiet hairline reaction toggle (hidden when stage utility bar provides its own trigger) */}
      {!hideTrigger && (
      <div
        className={`fixed left-3 z-40 flex items-center gap-1.5 ${
          raisedMobile ? 'bottom-[calc(4.25rem+env(safe-area-inset-bottom))] md:bottom-3' : 'bottom-3'
        }`}
      >
        <button
          type="button"
          disabled={!canReact}
          onClick={() => canReact && setOpen((v) => !v)}
          className="flex h-9 w-9 items-center justify-center rounded-md border border-[#D6D3CB] bg-[#FFFFFF] text-[#57534E] shadow-xs transition hover:border-[#141413] hover:text-[#141413] disabled:cursor-not-allowed disabled:opacity-50"
          title={!canReact ? disabledReason || 'Reactions muted' : open ? 'Close reactions' : 'Send reaction'}
          aria-label={!canReact ? disabledReason || 'Reactions muted' : open ? 'Close reactions' : 'Send reaction'}
        >
          {open && canReact ? <X className="h-4 w-4" /> : <Smile className="h-4 w-4" />}
        </button>
        {open && canReact && (
          <div className="flex items-center gap-1 rounded-md border border-[#D6D3CB] bg-[#FFFFFF] p-1 shadow-sm">
            {EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => {
                  onSend(emoji);
                  setOpen(false);
                }}
                className="flex h-8 w-8 items-center justify-center rounded border border-transparent text-base transition hover:border-[#D6D3CB] hover:bg-[#F4F3EE] active:scale-90"
                title={`React ${emoji}`}
              >
                {emoji}
              </button>
            ))}
          </div>
        )}
      </div>
      )}
    </>
  );
}
