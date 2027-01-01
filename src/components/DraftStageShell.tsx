import { useEffect, useId, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { HoopBrandMark } from './EditorialGraphics';

export interface StageCountdown {
  /** Whole seconds left, as last sent by the server. */
  timeLeft: number;
  maxTime: number;
  running: boolean;
  /** Changes whenever the server restarts the clock. */
  resetKey: string;
}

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
  /** Live clock. When set, the bar and ring animate every frame instead of stepping with progressPct. */
  countdown?: StageCountdown;
  urgent?: boolean;
  /** A force bid is standing: tints the scorebug red. */
  forced?: boolean;
  /** Leaves out both side feeds so the caller can place them elsewhere with StageFeed. */
  hideFeeds?: boolean;
  footerBar?: ReactNode;
  className?: string;
}

const RING_RADIUS = 28;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

const JITTER_MS = 300;

/**
 * Draws the clock straight to the DOM so the stage does not re-render every frame.
 * The server sends the time left rounded up to a whole second, so an update of 14 means anywhere
 * from 13 to 14 seconds. The local estimate starts when the clock restarts and is corrected only
 * when it falls outside that range.
 */
function useSmoothCountdown(countdown: StageCountdown | undefined) {
  const ringRef = useRef<SVGCircleElement>(null);
  const fillRef = useRef<HTMLDivElement>(null);
  const clockRef = useRef<{ key: string; endsAt: number; frozenMs?: number } | null>(null);
  const { timeLeft = 0, maxTime = 0, running = false, resetKey = '' } = countdown ?? {};
  const active = Boolean(countdown);

  const paint = (remainingMs: number) => {
    const frac = maxTime > 0 ? Math.max(0, Math.min(1, remainingMs / (maxTime * 1000))) : 0;
    if (ringRef.current) ringRef.current.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - frac));
    if (fillRef.current) fillRef.current.style.width = `${frac * 100}%`;
  };

  useLayoutEffect(() => {
    if (!active) return;
    const now = performance.now();
    const high = timeLeft * 1000;
    const low = Math.max(0, high - 1000);
    const cur = clockRef.current?.key === resetKey ? clockRef.current : null;
    let left = cur ? cur.frozenMs ?? cur.endsAt - now : high;
    if (left > high + JITTER_MS) left = high;
    else if (left < low - JITTER_MS) left = low;
    clockRef.current = { key: resetKey, endsAt: now + left, frozenMs: running ? undefined : left };
    paint(left);
  }, [active, running, resetKey, timeLeft, maxTime]);

  useEffect(() => {
    if (!active || !running) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    let frame = 0;
    const loop = () => {
      if (clockRef.current) paint(clockRef.current.endsAt - performance.now());
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [active, running, maxTime]);

  return { ringRef, fillRef };
}

export function StageFeed({ side, title, children }: { side: 'left' | 'right'; title: string; children: ReactNode }) {
  return (
    <aside className={`hd-stage-feed hd-stage-feed--${side}`}>
      <div className="hd-stage-feed-title">{title}</div>
      <div className="hd-stage-feed-body">{children}</div>
    </aside>
  );
}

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
  countdown,
  urgent = false,
  forced = false,
  hideFeeds = false,
  footerBar,
  className = '',
}: DraftStageShellProps) {
  const { ringRef, fillRef } = useSmoothCountdown(countdown);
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

        <div className={`hd-stage-grid ${hideFeeds ? 'hd-stage-grid--solo' : ''}`}>
          {!hideFeeds && (
            <StageFeed side="left" title={leftWingTitle}>{leftWingContent}</StageFeed>
          )}

          <div className="hd-stage-main">
            <div className="hd-stage-screen">
              <div className="hd-stage-center-wash" aria-hidden="true" />
              <div className="hd-stage-center-scan" aria-hidden="true" />
              <div className="hd-stage-center-body">{centerContent}</div>
            </div>

            <div className={`hd-stage-scorebug ${urgent ? 'is-urgent' : ''} ${forced ? 'is-forced' : ''}`}>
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
                    ref={ringRef}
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
                    className={`hd-stage-ring-fg ${countdown ? 'is-live' : ''}`}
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
                  <div
                    ref={fillRef}
                    className={`hd-stage-lip-fill ${countdown ? 'is-live' : ''}`}
                    style={countdown ? undefined : { width: `${clampedPct}%` }}
                  />
                </div>
              )}
            </div>
          </div>

          {!hideFeeds && (
            <StageFeed side="right" title={rightWingTitle}>{rightWingContent}</StageFeed>
          )}
        </div>
      </div>

      {footerBar && <div className="hd-stage-footer">{footerBar}</div>}
    </section>
  );
}
