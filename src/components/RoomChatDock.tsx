import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MessageSquare, Send, Shield, X } from 'lucide-react';
import type { RoomState } from '../types';

export interface ChatSendResult {
  ok: boolean;
  hiddenFromLaterViewers?: boolean;
  error?: string;
}

interface RoomChatDockProps {
  room: RoomState;
  onSendChat: (text: string) => Promise<ChatSendResult>;
  reactionButtonShown?: boolean;
  raisedMobile?: boolean;
}

export function RoomChatDock({
  room,
  onSendChat,
  reactionButtonShown = true,
  raisedMobile = false,
}: RoomChatDockProps) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [senderNote, setSenderNote] = useState<string | null>(null);
  const [unread, setUnread] = useState(0);
  const seenIdsRef = useRef<Set<string>>(new Set((room.chat || []).map((m) => m.id)));
  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const noteTimerRef = useRef<number | null>(null);

  const chat = room.chat || [];
  const policy = room.chatPolicy ?? { canChat: true, canReact: true, reason: null };
  const hiddenLater = room.hiddenLaterChatCount || 0;

  // Reset seen tracker on room or match change so fresh match chat starts clean
  useEffect(() => {
    seenIdsRef.current = new Set((room.chat || []).map((m) => m.id));
    setUnread(0);
    setError(null);
    setSenderNote(null);
  }, [room.code]);

  // Track unread visible messages when closed (silent-hold messages never arrive here)
  useEffect(() => {
    if (open) {
      for (const m of chat) seenIdsRef.current.add(m.id);
      if (unread !== 0) setUnread(0);
      return;
    }
    let added = 0;
    for (const m of chat) {
      if (!seenIdsRef.current.has(m.id)) {
        seenIdsRef.current.add(m.id);
        if (!m.isYou) added += 1;
      }
    }
    if (added > 0) setUnread((n) => Math.min(99, n + added));
  }, [chat, open, unread]);

  // Auto-scroll to latest visible message when drawer opens or new message lands
  useEffect(() => {
    if (!open || !listRef.current) return;
    listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [open, chat.length, hiddenLater]);

  // Close with Escape
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  useEffect(() => {
    return () => {
      if (noteTimerRef.current) window.clearTimeout(noteTimerRef.current);
    };
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = text.trim();
    if (!cleaned || sending || !policy.canChat) return;
    setSending(true);
    setError(null);
    try {
      const res = await onSendChat(cleaned.slice(0, 120));
      if (!res.ok) {
        setError(res.error || 'Could not send message.');
        return;
      }
      setText('');
      if (res.hiddenFromLaterViewers) {
        setSenderNote('Sent · hidden from viewers on earlier games');
        if (noteTimerRef.current) window.clearTimeout(noteTimerRef.current);
        noteTimerRef.current = window.setTimeout(() => setSenderNote(null), 3200);
      }
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  };

  const leftClass = reactionButtonShown ? 'left-14' : 'left-3';
  const bottomClass = raisedMobile
    ? 'bottom-[calc(4.25rem+env(safe-area-inset-bottom))] md:bottom-3'
    : 'bottom-3';

  return (
    <div className={`fixed ${leftClass} ${bottomClass} z-40 flex flex-col items-start gap-2`}>
      {open && (
        <section
          aria-label="Room chat"
          className="flex w-[min(320px,calc(100vw-4.5rem))] flex-col overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] shadow-lg"
        >
          <header className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3 py-2">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-3.5 w-3.5 text-[var(--accent-court)]" aria-hidden="true" />
              <span className="font-mono-num text-[11px] font-semibold uppercase tracking-wider text-[var(--text-primary)]">
                Room Chat
              </span>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close room chat"
              className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </header>

          <div
            ref={listRef}
            className="flex max-h-60 min-h-[120px] flex-col gap-1.5 overflow-y-auto px-3 py-2.5 text-xs"
          >
            {chat.length === 0 ? (
              <p className="my-auto text-center text-[11px] text-[var(--text-tertiary)]">
                No messages yet.
              </p>
            ) : (
              chat.map((msg) => (
                <div
                  key={msg.id}
                  className={`rounded-lg border px-2.5 py-1.5 ${
                    msg.isYou
                      ? 'self-end border-[var(--accent-court)]/30 bg-[var(--accent-court)]/10 text-[var(--text-primary)]'
                      : 'self-start border-[var(--border-subtle)] bg-[var(--surface-pill)] text-[var(--text-primary)]'
                  } max-w-[92%]`}
                >
                  <div className="mb-0.5 flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                    <span className={msg.isYou ? 'text-[var(--accent-court)]' : undefined}>
                      {msg.senderName}
                    </span>
                    {msg.isSpectator && (
                      <span className="rounded bg-[var(--surface-hover)] px-1 py-px font-mono-num text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                        SPEC
                      </span>
                    )}
                  </div>
                  <p className="break-words leading-snug">{msg.text}</p>
                </div>
              ))
            )}

            {hiddenLater > 0 && (
              <div
                role="status"
                aria-live="polite"
                className="mt-1 flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-input)] px-2.5 py-1.5 text-[11px] text-[var(--text-secondary)]"
              >
                <Shield className="h-3.5 w-3.5 shrink-0 text-[var(--accent-court)]" aria-hidden="true" />
                <span>
                  {hiddenLater} spoiler-protected {hiddenLater === 1 ? 'message' : 'messages'} from later in the series — hidden until you catch up.
                </span>
              </div>
            )}
          </div>

          {(error || senderNote) && (
            <div
              role={error ? 'alert' : 'status'}
              className={`border-t border-[var(--border-subtle)] px-3 py-1.5 text-[11px] ${
                error ? 'text-[#EF4444]' : 'text-[var(--text-secondary)]'
              }`}
            >
              {error || senderNote}
            </div>
          )}

          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-1.5 border-t border-[var(--border-subtle)] p-2"
          >
            <input
              ref={inputRef}
              type="text"
              maxLength={120}
              value={text}
              disabled={!policy.canChat || sending}
              onChange={(e) => {
                setText(e.target.value);
                if (error) setError(null);
              }}
              placeholder={policy.canChat ? 'Message room...' : policy.reason || 'Chat muted'}
              title={policy.canChat ? undefined : policy.reason || 'Chat muted'}
              aria-label="Message room"
              className="h-9 min-w-0 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-input)] px-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--accent-court)] focus:outline-none disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={!policy.canChat || sending || !text.trim()}
              aria-label="Send message"
              className="inline-flex h-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-court)] px-2.5 text-white transition hover:bg-[var(--accent-court-hi)] disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </section>
      )}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={open ? 'Close room chat' : 'Open room chat'}
        title={policy.canChat ? 'Room chat' : policy.reason || 'Room chat'}
        className="relative flex h-9 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-card)] px-2.5 text-xs font-medium text-[var(--text-secondary)] shadow-xs transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
      >
        <MessageSquare className="h-4 w-4" aria-hidden="true" />
        <span className="hidden sm:inline">Chat</span>
        {unread > 0 && !open && (
          <span className="inline-flex min-w-[18px] items-center justify-center rounded-full bg-[var(--accent-court)] px-1 font-mono-num text-[11px] font-semibold text-white">
            {unread}
          </span>
        )}
      </button>
    </div>
  );
}
