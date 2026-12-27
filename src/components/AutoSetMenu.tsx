import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Clock, LayoutGrid, Wand2 } from 'lucide-react';
import { AutoSetScope } from '../types';

interface AutoSetMenuProps {
  canSetMinutes: boolean;
  onSelect: (scope: AutoSetScope) => void;
  size?: 'sm' | 'md';
}

export function AutoSetMenu({ canSetMinutes, onSelect, size = 'md' }: AutoSetMenuProps) {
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
      ? 'min-h-[34px] px-2.5 py-1 text-[10px]'
      : 'min-h-[38px] px-3 py-1.5 text-[11px]';

  return (
    <div ref={rootRef} className="relative inline-block">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={handleToggle}
        title="Auto-set lineup, minutes, or both"
        className={`inline-flex items-center gap-1 rounded-none border-2 border-[#0E0E0E] bg-[#DCFCE7] font-extrabold uppercase tracking-wider text-[#15803D] transition hover:bg-[#BBF7D0] ${btnCls}`}
      >
        <Wand2 className="h-3 w-3" />
        <span>Auto-Set</span>
        <ChevronDown className={`h-3 w-3 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          role="menu"
          className={`absolute ${alignLeft ? 'left-0' : 'right-0'} z-30 mt-1.5 min-w-[215px] divide-y-2 divide-[#0E0E0E] rounded-none border-2 border-[#0E0E0E] bg-[#FFFFFF] shadow-[4px_4px_0_#0E0E0E]`}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => handlePick('lineup')}
            className="flex w-full items-start gap-2.5 px-3 py-2.5 text-left transition hover:bg-[#FACC15]"
          >
            <LayoutGrid className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0E0E0E]" />
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-extrabold uppercase tracking-wide text-[#0E0E0E]">
                Lineup Only
              </div>
              <div className="text-[10px] font-medium text-[#52525B]">
                Best PG–C &amp; bench slots
              </div>
            </div>
          </button>

          <button
            type="button"
            role="menuitem"
            disabled={!canSetMinutes}
            onClick={() => handlePick('minutes')}
            className="flex w-full items-start gap-2.5 px-3 py-2.5 text-left transition hover:bg-[#FACC15] disabled:cursor-not-allowed disabled:bg-[#FAF7F0] disabled:opacity-55"
          >
            <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0E0E0E]" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2 text-[11px] font-extrabold uppercase tracking-wide text-[#0E0E0E]">
                <span>Minutes Only</span>
                {!canSetMinutes && (
                  <span className="border border-[#0E0E0E] bg-[#E7E0D0] px-1 text-[8px] font-bold text-[#52525B]">
                    Minutes OFF
                  </span>
                )}
              </div>
              <div className="text-[10px] font-medium text-[#52525B]">
                Smart rotation &amp; fatigue split
              </div>
            </div>
          </button>

          <button
            type="button"
            role="menuitem"
            disabled={!canSetMinutes}
            onClick={() => handlePick('both')}
            className="flex w-full items-start gap-2.5 bg-[#DCFCE7]/50 px-3 py-2.5 text-left transition hover:bg-[#FACC15] disabled:cursor-not-allowed disabled:bg-[#FAF7F0] disabled:opacity-55"
          >
            <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#15803D]" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2 text-[11px] font-extrabold uppercase tracking-wide text-[#0E0E0E]">
                <span>Lineup + Minutes</span>
                {!canSetMinutes && (
                  <span className="border border-[#0E0E0E] bg-[#E7E0D0] px-1 text-[8px] font-bold text-[#52525B]">
                    Minutes OFF
                  </span>
                )}
              </div>
              <div className="text-[10px] font-medium text-[#52525B]">
                Optimize both together
              </div>
            </div>
          </button>
        </div>
      )}
    </div>
  );
}
