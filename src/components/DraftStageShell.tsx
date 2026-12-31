import { useId, type CSSProperties, type ReactNode } from 'react';
import { HoopBrandMark } from './EditorialGraphics';

export interface DraftStageShellProps {
  marqueeTitle: string;
  lotLabel?: string;
  teamAccentColor?: string;
  compact?: boolean;
  leftWingTitle: string;
  leftWingContent: ReactNode;
  centerContent: ReactNode;
  rightWingTitle: string;
  rightWingContent: ReactNode;
  leftDesk: ReactNode;
  rightDesk: ReactNode;
  progressPct?: number;
  urgent?: boolean;
  footerBar?: ReactNode;
  className?: string;
}

const RING_RADIUS = 28;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export function DraftStageShell({
  marqueeTitle,
  lotLabel,
  teamAccentColor = '#2563EB',
  compact = false,
  leftWingTitle,
  leftWingContent,
  centerContent,
  rightWingTitle,
  rightWingContent,
  leftDesk,
  rightDesk,
  progressPct,
  urgent = false,
  footerBar,
  className = '',
}: DraftStageShellProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const ringGradId = `hd-ring-grad-${uid}`;
  const clampedPct =
    typeof progressPct === 'number' ? Math.max(0, Math.min(100, progressPct)) : undefined;
  const ringPct = clampedPct ?? 100;
  const ringOffset = RING_CIRCUMFERENCE * (1 - ringPct / 100);
  const ariaLabel = lotLabel ? `${marqueeTitle} · ${lotLabel}` : marqueeTitle;

  const stageStyle = {
    '--stage-team-accent': teamAccentColor,
  } as CSSProperties;

  return (
    <section
      className={`hd-stage-shell ${compact ? 'hd-stage-shell--compact' : ''} ${className}`}
      style={stageStyle}
      aria-label={ariaLabel}
    >
      <div className="hd-stage-backdrop" aria-hidden="true">
        <img
          src="/night-court/draft-theater-bg.jpg"
          alt=""
          className="hd-stage-bg-img"
          loading="eager"
          decoding="async"
        />
        <div className="hd-stage-beams" />
        <div className="hd-stage-pillars" />
        <div className="hd-stage-floor" />
      </div>

      <div className="hd-stage-inner">
        <header className="hd-stage-header">
          <span className="hd-stage-live">
            <span className="hd-stage-live-dot" aria-hidden="true" />
            LIVE
          </span>
          <span className="hd-stage-title eb-display">{marqueeTitle}</span>
          {lotLabel && <span className="hd-stage-lot font-mono-num">{lotLabel}</span>}
        </header>

        <div className="hd-stage-grid">
          <aside className="hd-stage-feed hd-stage-feed--left">
            <div className="hd-stage-feed-title">{leftWingTitle}</div>
            <div className="hd-stage-feed-body">{leftWingContent}</div>
          </aside>

          <div className="hd-stage-main">
            <div className="hd-stage-screen">
              <div className="hd-stage-center-wash" aria-hidden="true" />
              <div className="hd-stage-center-scan" aria-hidden="true" />
              <div className="hd-stage-center-body">{centerContent}</div>
            </div>

            <div className={`hd-stage-scorebug ${urgent ? 'is-urgent' : ''}`}>
              <div className="hd-stage-bug-seg hd-stage-bug-seg--left">{leftDesk}</div>

              <div
                className={`hd-stage-medallion ${urgent ? 'hd-urgent-pulse' : ''}`}
                aria-hidden="true"
              >
                <svg className="hd-stage-ring" viewBox="0 0 64 64">
                  <defs>
                    <linearGradient id={ringGradId} x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#3B82F6" />
                      <stop offset="100%" stopColor="#EF4444" />
                    </linearGradient>
                  </defs>
                  <circle
                    cx="32"
                    cy="32"
                    r={RING_RADIUS}
                    fill="none"
                    stroke="rgba(148, 163, 184, 0.22)"
                    strokeWidth="4"
                  />
                  <circle
                    cx="32"
                    cy="32"
                    r={RING_RADIUS}
                    fill="none"
                    stroke={urgent ? '#EF4444' : `url(#${ringGradId})`}
                    strokeWidth="4"
                    strokeLinecap="round"
                    strokeDasharray={RING_CIRCUMFERENCE}
                    strokeDashoffset={ringOffset}
                    transform="rotate(-90 32 32)"
                    className="hd-stage-ring-fg"
                  />
                </svg>
                <HoopBrandMark className="hd-stage-medallion-mark" />
              </div>

              <div className="hd-stage-bug-seg hd-stage-bug-seg--right">{rightDesk}</div>

              {clampedPct !== undefined && (
                <div
                  className="hd-stage-lip"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(clampedPct)}
                  aria-label="Stage countdown progress"
                >
                  <div className="hd-stage-lip-fill" style={{ width: `${clampedPct}%` }} />
                </div>
              )}
            </div>
          </div>

          <aside className="hd-stage-feed hd-stage-feed--right">
            <div className="hd-stage-feed-title">{rightWingTitle}</div>
            <div className="hd-stage-feed-body">{rightWingContent}</div>
          </aside>
        </div>
      </div>

      {footerBar && <div className="hd-stage-footer">{footerBar}</div>}
    </section>
  );
}
