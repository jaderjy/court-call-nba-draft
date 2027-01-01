import { useEffect, useRef, type ReactNode } from 'react';
import { MessageSquare, X } from 'lucide-react';
import { ManagerState, RoomState } from '../types';
import { getAuctionTurn } from '../utils/draftTurn';

/** Every manager on one small grid: cash, filled spots and whose turn it is. Tap for the full roster. */
export function ManagerRail({
  room,
  managers,
  onOpen,
}: {
  room: RoomState;
  managers: ManagerState[];
  onOpen: (managerId: string) => void;
}) {
  const turn = getAuctionTurn(room);
  const auction = room.auction;
  const isOpen = auction?.status === 'open';
  return (
    <div className="hd-rail" style={{ gridTemplateColumns: `repeat(${Math.min(managers.length, 3)}, minmax(0, 1fr))` }}>
      {managers.map((m) => {
        const onClock = turn?.managerId === m.id;
        const leading = isOpen && auction?.highBidderId === m.id;
        const forcing = leading && auction?.bidIntent === 'force';
        const passed = isOpen && (m.passedCurrent || m.autoPassStatus === 'auto-passed');
        const filled = m.roster.length - m.openSlots;
        const isYou = room.playStyle === 'online' && m.isYou;
        const status = onClock ? 'on the clock' : forcing ? 'forcing' : leading ? 'leading' : passed ? 'passed' : '';
        return (
          <button
            key={m.id}
            type="button"
            onClick={() => onOpen(m.id)}
            className={`hd-rail-chip ${onClock ? 'is-clock' : forcing ? 'is-forcing' : leading ? 'is-leading' : ''} ${
              passed ? 'is-passed' : ''
            }`}
            aria-label={`${isYou ? 'You' : m.name}, $${m.budget}, ${filled} of ${m.roster.length} filled${
              status ? `, ${status}` : ''
            }. Open roster`}
          >
            <span className="hd-rail-top">
              <span className="hd-rail-name">{isYou ? 'You' : m.name}</span>
              <span className="hd-rail-cash font-mono-num">${m.budget}</span>
            </span>
            <span className="hd-rail-pips" aria-hidden="true">
              {m.roster.map((s) => (
                <i key={s.slotIndex} className={s.pick ? 'is-filled' : ''} />
              ))}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** One line of the latest action plus the chat button, both opening the same drawer. */
export function PhoneTicker({ latest, unread, onOpen }: { latest?: string; unread: number; onOpen: () => void }) {
  return (
    <button type="button" className="hd-ticker" onClick={onOpen} aria-label={`Open bid log and chat${unread ? `, ${unread} new` : ''}`}>
      <span className="hd-ticker-text">{latest || 'Waiting for first bid…'}</span>
      <span className="hd-ticker-chat">
        <MessageSquare className="h-4 w-4" aria-hidden="true" />
        {unread > 0 && <b>{unread > 9 ? '9+' : unread}</b>}
      </span>
    </button>
  );
}

export function PhoneSheet({
  title,
  turnNote,
  onClose,
  children,
}: {
  title: string;
  /** Shown while it is the viewer's turn, since the sheet covers the bid controls. */
  turnNote?: string | null;
  onClose: () => void;
  children: ReactNode;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      opener?.focus?.();
    };
  }, []);

  return (
    <div className="hd-sheet-wrap">
      <div className="hd-sheet-scrim" onClick={onClose} aria-hidden="true" />
      <div className="hd-sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="hd-sheet-head">
          <span className="eb-display">{title}</span>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>
        {turnNote && (
          <button type="button" className="hd-sheet-turn" onClick={onClose}>
            {turnNote}
          </button>
        )}
        <div className="hd-sheet-body">{children}</div>
      </div>
    </div>
  );
}

/** Thumb-sized replacement for the stepper chips: slide to set the bid, then tap the bid button. */
export function BidSlider({
  value,
  min,
  max,
  disabled,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  disabled?: boolean;
  onChange: (amount: number) => void;
}) {
  const pct = max > min ? ((value - min) / (max - min)) * 100 : 100;
  const locked = disabled || max <= min;
  return (
    <div className="hd-slide">
      <button type="button" disabled={locked || value <= min} onClick={() => onChange(value - 1)} aria-label="Decrease bid">
        −
      </button>
      <input
        type="range"
        min={min}
        max={Math.max(min, max)}
        step={1}
        value={value}
        disabled={locked}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ '--fill': `${pct}%` } as React.CSSProperties}
        aria-label="Bid amount"
        aria-valuetext={`$${value}`}
      />
      <button type="button" disabled={locked || value >= max} onClick={() => onChange(value + 1)} aria-label="Increase bid">
        +
      </button>
      <button type="button" className="hd-slide-max font-mono-num" disabled={locked} onClick={() => onChange(max)}>
        Max ${max}
      </button>
    </div>
  );
}
