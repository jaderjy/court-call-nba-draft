import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Clock, LayoutGrid, Wand2 } from 'lucide-react';
import { AutoSetScope } from '../types';

interface AutoSetMenuProps {
  canSetMinutes: boolean;
  onSelect: (scope: AutoSetScope) => void;
  size?: 'sm' | 'md';
  confirmedLabel?: string | null;
}

export function AutoSetMenu({ canSetMinutes, onSelect, size = 'md', confirmedLabel = null }: AutoSetMenuProps) {
  const [open, setOpen] = useState(false);
  const [alignLeft, setAlignLeft] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const handleToggle = () => {
    if (!open && rootRef.current) {
      const rect = rootRef.current.getBoundingClientRect();
      // If right-aligning a 215px menu would overflow the left viewport edge, anchor left-0 instead.
      setAlignLeft(rect.right < 230);
    }
    setOpen((v) => !v);
  };

  const handlePick = (scope: AutoSetScope) => {
    setOpen(false);
    onSelect(scope);
  };

  const btnCls =
    size === 'sm'
      ? 'min-h-[34px] min-w-[108px] justify-center px-2.5 py-1 text-[11px]'
      : 'min-h-[38px] min-w-[126px] justify-center px-3 py-1.5 text-[11px]';

  return (
    <div ref={rootRef} className="relative inline-block">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={handleToggle}
        title="Auto-set lineup, minutes, or both"
        className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-[#D6D3CB] bg-[#DCFCE7] font-extrabold uppercase tracking-wider text-[#15803D] transition hover:bg-[#BBF7D0] ${btnCls}`}
      >
        {confirmedLabel ? (
          <>
            <Check className="h-3 w-3 shrink-0" />
            <span>{confirmedLabel}</span>
          </>
        ) : (
          <>
            <Wand2 className="h-3 w-3 shrink-0" />
            <span>Auto-Set</span>
            <ChevronDown className={`h-3 w-3 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
          </>
        )}
      </button>

      {open && (
        <div
          role="menu"
          className={`absolute ${alignLeft ? 'left-0' : 'right-0'} z-30 mt-1.5 min-w-[225px] divide-y divide-[var(--border-subtle)] overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--surface-card)] shadow-xl`}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => handlePick('lineup')}
            className="flex w-full items-start gap-2.5 bg-[var(--surface-card)] px-3 py-2.5 text-left transition hover:bg-[var(--surface-hover)]"
          >
            <LayoutGrid className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--text-primary)]" />
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-extrabold uppercase tracking-wide text-[var(--text-primary)]">
                Lineup Only
              </div>
              <div className="text-[11px] font-medium text-[var(--text-secondary)]">
                Best PG–C &amp; bench slots
              </div>
            </div>
          </button>

          <button
            type="button"
            role="menuitem"
            disabled={!canSetMinutes}
            onClick={() => handlePick('minutes')}
            className="flex w-full items-start gap-2.5 bg-[var(--surface-card)] px-3 py-2.5 text-left transition hover:bg-[var(--surface-hover)] disabled:cursor-not-allowed disabled:bg-[var(--surface-input)] disabled:opacity-60"
          >
            <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2 text-[11px] font-extrabold uppercase tracking-wide text-[var(--text-primary)]">
                <span>Minutes Only</span>
                {!canSetMinutes && (
                  <span className="shrink-0 whitespace-nowrap rounded border border-[var(--border-strong)] bg-[var(--surface-hover)] px-1.5 py-0.5 font-mono-num text-[11px] font-semibold uppercase text-[var(--text-tertiary)]">
                    Minutes Off
                  </span>
                )}
              </div>
              <div className="text-[11px] font-medium text-[var(--text-secondary)]">
                Smart rotation &amp; fatigue split
              </div>
            </div>
          </button>

          <button
            type="button"
            role="menuitem"
            disabled={!canSetMinutes}
            onClick={() => handlePick('both')}
            className="flex w-full items-start gap-2.5 bg-[var(--surface-card)] px-3 py-2.5 text-left transition hover:bg-[var(--surface-hover)] disabled:cursor-not-allowed disabled:bg-[var(--surface-input)] disabled:opacity-60"
          >
            <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-success)]" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2 text-[11px] font-extrabold uppercase tracking-wide text-[var(--text-primary)]">
                <span>Lineup + Minutes</span>
                {!canSetMinutes && (
                  <span className="shrink-0 whitespace-nowrap rounded border border-[var(--border-strong)] bg-[var(--surface-hover)] px-1.5 py-0.5 font-mono-num text-[11px] font-semibold uppercase text-[var(--text-tertiary)]">
                    Minutes Off
                  </span>
                )}
              </div>
              <div className="text-[11px] font-medium text-[var(--text-secondary)]">
                Optimize both together
              </div>
            </div>
          </button>
        </div>
      )}
    </div>
  );
}
