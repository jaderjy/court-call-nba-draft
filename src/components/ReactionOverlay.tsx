import { ReactionEvent } from '../types';

const EMOJIS = ['🔥', '💀', '😂', '💸', '🧱', '👑'];

interface ReactionOverlayProps {
  reactions: ReactionEvent[];
  onSend: (emoji: string) => void;
}

export function ReactionOverlay({ reactions, onSend }: ReactionOverlayProps) {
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
              <span className="mt-0.5 rounded-full bg-slate-950/80 px-2 py-0.5 text-[10px] font-bold text-white shadow">
                {r.senderName}
              </span>
            )}
          </div>
        ))}
      </div>

      {/* Compact Floating Emoji Bar */}
      <div className="fixed bottom-3 right-3 z-40 flex items-center gap-1 rounded-2xl border border-slate-700/90 bg-slate-950/88 p-1.5 shadow-2xl backdrop-blur-md">
        {EMOJIS.map((emoji) => (
          <button
            key={emoji}
            type="button"
            onClick={() => onSend(emoji)}
            className="flex h-9 w-9 items-center justify-center rounded-xl text-lg transition hover:-translate-y-1 hover:bg-slate-800 active:scale-90"
            title={`React ${emoji}`}
          >
            {emoji}
          </button>
        ))}
      </div>
    </>
  );
}
