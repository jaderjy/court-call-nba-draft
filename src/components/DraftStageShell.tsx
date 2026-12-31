import type { CSSProperties, ReactNode } from 'react';
import { HoopBrandMark } from './EditorialGraphics';

export interface DraftStageShellProps {
  marqueeTitle: string;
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

function StageWingChevrons({ side }: { side: 'left' | 'right' }) {
  const isRight = side === 'right';
  const strokeId = isRight ? 'hd-chev-blue-r' : 'hd-chev-blue-l';
  const redStrokeId = isRight ? 'hd-chev-red-r' : 'hd-chev-red-l';

  return (
    <svg
      className={`hd-stage-wing-chevrons hd-stage-wing-chevrons--${side}`}
      viewBox="0 0 64 200"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={strokeId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#1D4ED8" stopOpacity="0.35" />
          <stop offset="55%" stopColor="#3B82F6" stopOpacity="0.98" />
          <stop offset="100%" stopColor="#DBEAFE" stopOpacity="0.92" />
        </linearGradient>
        <linearGradient id={redStrokeId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#991B1B" stopOpacity="0.35" />
          <stop offset="65%" stopColor="#EF4444" stopOpacity="0.92" />
          <stop offset="100%" stopColor="#FF6B7A" stopOpacity="0.88" />
        </linearGradient>
      </defs>
      <g transform={isRight ? 'translate(64 0) scale(-1 1)' : undefined}>
        {/* Primary outer royal-blue chevron */}
        <path
          d="M-6 2 L46 100 L-6 198"
          fill="none"
          stroke={`url(#${strokeId})`}
          strokeWidth="3.4"
          strokeLinejoin="round"
        />
        {/* Inner parallel crimson-red chevron */}
        <path
          d="M-16 14 L30 100 L-16 186"
          fill="none"
          stroke={`url(#${redStrokeId})`}
          strokeWidth="2.1"
          strokeLinejoin="round"
        />
        {/* Subtle ice-blue outer rim */}
        <path
          d="M8 -2 L60 100 L8 202"
          fill="none"
          stroke="#60A5FA"
          strokeOpacity="0.28"
          strokeWidth="1.2"
        />
      </g>
    </svg>
  );
}

function StageDeskCabinet({ side }: { side: 'left' | 'right' }) {
  const isRight = side === 'right';
  const fillId = isRight ? 'hd-desk-face-r' : 'hd-desk-face-l';
  const railId = isRight ? 'hd-desk-rail-r' : 'hd-desk-rail-l';

  return (
    <svg
      className="hd-stage-desk-svg"
      viewBox="0 0 360 72"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#162138" />
          <stop offset="18%" stopColor="#0E1526" />
          <stop offset="100%" stopColor="#070B14" />
        </linearGradient>
        <linearGradient id={railId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#2563EB" />
          <stop offset="48%" stopColor="#93C5FD" />
          <stop offset="100%" stopColor="#EF4444" />
        </linearGradient>
      </defs>
      <g transform={isRight ? 'translate(360 0) scale(-1 1)' : undefined}>
        {/* Angled top chrome-blue desk surface */}
        <polygon points="10,4 344,12 354,19 4,11" fill="#1E2E4D" stroke="#60A5FA" strokeOpacity="0.72" strokeWidth="1.2" />
        {/* Front dark navy-obsidian cabinet body */}
        <polygon points="4,11 354,19 348,67 12,61" fill={`url(#${fillId})`} stroke="#3B82F6" strokeOpacity="0.58" strokeWidth="1.4" />
        {/* Glowing blue-to-red broadcast inner bezel frame */}
        <polygon points="14,19 344,26 340,60 20,54" fill="none" stroke={`url(#${railId})`} strokeOpacity="0.82" strokeWidth="1.7" />
        {/* Lower crimson/blue ground reflection trim */}
        <line x1="12" y1="64" x2="348" y2="70" stroke="#EF4444" strokeOpacity="0.45" strokeWidth="2" />
      </g>
    </svg>
  );
}

function StagePodiumGraphic() {
  return (
    <div className="hd-stage-podium-unit" aria-hidden="true">
      <svg className="hd-stage-podium-svg" viewBox="0 0 116 98" fill="none">
        <defs>
          <linearGradient id="hd-pod-body" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1A2844" />
            <stop offset="45%" stopColor="#0E1628" />
            <stop offset="100%" stopColor="#070B14" />
          </linearGradient>
          <linearGradient id="hd-pod-trim" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#DBEAFE" />
            <stop offset="48%" stopColor="#3B82F6" />
            <stop offset="100%" stopColor="#1D4ED8" />
          </linearGradient>
        </defs>
        {/* Floor contact shadow */}
        <ellipse cx="58" cy="94" rx="44" ry="4" fill="#000000" fillOpacity="0.62" />
        {/* Angled top lectern shelf */}
        <polygon points="14,6 102,6 108,16 8,16" fill="#223456" stroke="url(#hd-pod-trim)" strokeWidth="1.6" strokeLinejoin="round" />
        {/* Tapered front body */}
        <polygon points="12,16 104,16 90,89 26,89" fill="url(#hd-pod-body)" stroke="url(#hd-pod-trim)" strokeWidth="1.8" strokeLinejoin="round" />
        {/* Outer diagonal crimson-red inner accent strokes */}
        <path d="M21 24 L32 82 M95 24 L84 82" stroke="#EF4444" strokeOpacity="0.72" strokeWidth="1.8" />
        {/* Inner shield medallion recess */}
        <polygon points="32,27 84,27 76,75 40,75" fill="#070B14" stroke="#60A5FA" strokeOpacity="0.45" strokeWidth="1.2" />
        {/* Base plinth */}
        <rect x="20" y="88" width="76" height="6" rx="2" fill="#131E34" stroke="#3B82F6" strokeOpacity="0.68" strokeWidth="1.1" />
      </svg>
      <HoopBrandMark className="hd-stage-podium-mark" />
    </div>
  );
}

export function DraftStageShell({
  marqueeTitle,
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
  const clampedPct =
    typeof progressPct === 'number' ? Math.max(0, Math.min(100, progressPct)) : undefined;

  const stageStyle = {
    '--stage-team-accent': teamAccentColor,
  } as CSSProperties;

  return (
    <section
      className={`hd-stage-shell ${compact ? 'hd-stage-shell--compact' : ''} ${className}`}
      style={stageStyle}
      aria-label={marqueeTitle}
    >
      {/* Layer 1: Pure empty NBA Draft Night auditorium atmosphere backdrop */}
      <div className="hd-stage-canvas">
        <img
          src="/night-court/draft-theater-bg.jpg"
          alt=""
          aria-hidden="true"
          className="hd-stage-bg-img"
          loading="eager"
          decoding="async"
        />
        <div className="hd-stage-ambient-glow" aria-hidden="true" />
        <div className="hd-stage-vignette" aria-hidden="true" />

        {/* Layer 2: Parametric SVG & CSS Grid physical draft stage hardware */}
        <div className="hd-stage-rig">
          {/* Row 1: Curved overhead marquee (Royal Blue top rail + Crimson bottom rail) */}
          <div className="hd-stage-marquee">
            <svg
              className="hd-stage-marquee-svg"
              viewBox="0 0 560 66"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="hd-marq-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#14223F" />
                  <stop offset="50%" stopColor="#0C1426" />
                  <stop offset="100%" stopColor="#070B14" />
                </linearGradient>
                <linearGradient id="hd-marq-blue" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#1D4ED8" stopOpacity="0.82" />
                  <stop offset="25%" stopColor="#3B82F6" />
                  <stop offset="50%" stopColor="#E0F2FE" />
                  <stop offset="75%" stopColor="#3B82F6" />
                  <stop offset="100%" stopColor="#1D4ED8" stopOpacity="0.82" />
                </linearGradient>
                <linearGradient id="hd-marq-red" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#991B1B" stopOpacity="0.78" />
                  <stop offset="50%" stopColor="#EF4444" />
                  <stop offset="100%" stopColor="#991B1B" stopOpacity="0.78" />
                </linearGradient>
              </defs>
              {/* Brushed steel suspension rods */}
              <line x1="150" y1="0" x2="150" y2="18" stroke="#64748B" strokeOpacity="0.65" strokeWidth="2.4" />
              <line x1="410" y1="0" x2="410" y2="18" stroke="#64748B" strokeOpacity="0.65" strokeWidth="2.4" />
              {/* Arched marquee housing */}
              <path
                d="M16 24 Q280 2 544 24 L536 58 Q280 38 24 58 Z"
                fill="url(#hd-marq-fill)"
                stroke="#3B82F6"
                strokeOpacity="0.58"
                strokeWidth="1.5"
              />
              {/* Top glowing royal-blue arch rail */}
              <path
                d="M16 24 Q280 2 544 24"
                fill="none"
                stroke="url(#hd-marq-blue)"
                strokeWidth="3"
              />
              {/* Bottom glowing crimson-red arch rail */}
              <path
                d="M24 58 Q280 38 536 58"
                fill="none"
                stroke="url(#hd-marq-red)"
                strokeWidth="2.4"
              />
            </svg>
            <span className="hd-stage-marquee-title eb-display">{marqueeTitle}</span>
          </div>

          {/* Row 2: 3-panel panoramic curved LED video wall */}
          <div className="hd-stage-wall">
            <aside className="hd-stage-wing hd-stage-wing--left">
              <StageWingChevrons side="left" />
              <div className="hd-stage-wing-inner">
                <div className="hd-stage-wing-title">{leftWingTitle}</div>
                <div className="hd-stage-wing-body">{leftWingContent}</div>
              </div>
            </aside>

            <div className="hd-stage-center">
              <div className="hd-stage-center-wash" aria-hidden="true" />
              <div className="hd-stage-center-scan" aria-hidden="true" />
              <div className="hd-stage-center-body">{centerContent}</div>
            </div>

            <aside className="hd-stage-wing hd-stage-wing--right">
              <StageWingChevrons side="right" />
              <div className="hd-stage-wing-inner">
                <div className="hd-stage-wing-title">{rightWingTitle}</div>
                <div className="hd-stage-wing-body">{rightWingContent}</div>
              </div>
            </aside>
          </div>

          {/* Row 3: Dual trapezoid broadcast desks + tapered center podium */}
          <div className="hd-stage-floor-row">
            <div className="hd-stage-desk-unit hd-stage-desk-unit--left">
              <StageDeskCabinet side="left" />
              <div className="hd-stage-desk-content">{leftDesk}</div>
            </div>

            <StagePodiumGraphic />

            <div className="hd-stage-desk-unit hd-stage-desk-unit--right">
              <StageDeskCabinet side="right" />
              <div className="hd-stage-desk-content">{rightDesk}</div>
            </div>
          </div>

          {/* Row 4: Single countdown progress bar embedded along the front stage apron */}
          {clampedPct !== undefined && (
            <div
              className={`hd-stage-lip ${urgent ? 'hd-urgent-pulse' : ''}`}
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(clampedPct)}
              aria-label="Stage countdown progress"
            >
              <div
                className="hd-stage-lip-fill"
                style={{
                  width: `${clampedPct}%`,
                  background: urgent
                    ? 'var(--accent-led-red)'
                    : 'linear-gradient(90deg, #2563EB 0%, #3B82F6 46%, #EF4444 100%)',
                }}
              />
            </div>
          )}
        </div>
      </div>

      {footerBar && <div className="hd-stage-footer">{footerBar}</div>}
    </section>
  );
}
