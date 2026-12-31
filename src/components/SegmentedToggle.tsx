export interface SegmentedToggleOption {
  id: string;
  label: string;
  disabled?: boolean;
}

export interface SegmentedToggleProps {
  options: SegmentedToggleOption[];
  value: string;
  onChange: (id: string) => void;
  ariaLabel: string;
  size?: 'sm' | 'md';
  className?: string;
}

export function SegmentedToggle({
  options,
  value,
  onChange,
  ariaLabel,
  size = 'md',
  className = '',
}: SegmentedToggleProps) {
  const heightClass = size === 'sm' ? 'h-8 text-[11.5px] px-2.5' : 'h-9 text-xs px-3.5';

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`inline-flex items-center gap-0.5 rounded-lg border p-0.5 ${className}`}
      style={{
        background: 'var(--surface-pill)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            type="button"
            disabled={opt.disabled}
            aria-pressed={active}
            onClick={() => {
              if (!opt.disabled && opt.id !== value) {
                onChange(opt.id);
              }
            }}
            className={`inline-flex items-center justify-center rounded-md font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 disabled:cursor-not-allowed disabled:opacity-50 ${heightClass}`}
            style={{
              background: active ? 'var(--accent-court)' : 'transparent',
              color: active ? 'var(--primary-ink)' : 'var(--text-secondary)',
              boxShadow: active ? '0 1px 2px rgba(28, 25, 23, 0.16)' : 'none',
            }}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
