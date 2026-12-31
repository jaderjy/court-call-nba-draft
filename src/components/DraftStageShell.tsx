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
  const strokeId = isRight ? 'hd-chev-gold-r' : 'hd-chev-gold-l';
  const dimStrokeId = isRight ? 'hd-chev-dim-r' : 'hd-chev-dim-l';

  return (
    <svg
      className={`hd-stage-wing-chevrons hd-stage-wing-chevrons--${side}`}
      viewBox="0 0 64 200"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={strokeId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#B8832A" stopOpacity="0.25" />
          <stop offset="55%" stopColor="#F0C766" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#FFF0C4" stopOpacity="0.88" />
        </linearGradient>
        <linearGradient id={dimStrokeId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#8A611C" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#E5B54F" stopOpacity="0.45" />
        </linearGradient>
      </defs>
      <g transform={isRight ? 'translate(64 0) scale(-1 1)' : undefined}>
        {/* Primary outer chevron */}
        <path
          d="M-6 2 L46 100 L-6 198"
          fill="none"
          stroke={`url(#${strokeId})`}
          strokeWidth="3.2"
          strokeLinejoin="round"
        />
        {/* Inner parallel chevron */}
        <path
          d="M-16 14 L30 100 L-16 186"
          fill="none"
          stroke={`url(#${dimStrokeId})`}
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        {/* Outer diagonal trim glow */}
        <path
          d="M8 -2 L60 100 L8 202"
          fill="none"
          stroke="#E5B54F"
          strokeOpacity="0.22"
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
          <stop offset="0%" stopColor="#261F19" />
          <stop offset="16%" stopColor="#171310" />
          <stop offset="100%" stopColor="#0D0A08" />
        </linearGradient>
        <linearGradient id={railId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#9C6F22" />
          <stop offset="50%" stopColor="#F5CF74" />
          <stop offset="100%" stopColor="#9C6F22" />
        </linearGradient>
      </defs>
      <g transform={isRight ? 'translate(360 0) scale(-1 1)' : undefined}>
        {/* Angled top desk surface */}
        <polygon points="10,4 344,12 354,19 4,11" fill="#322820" stroke="#C99A3E" strokeOpacity="0.65" strokeWidth="1.2" />
        {/* Front dark cabinet body */}
        <polygon points="4,11 354,19 348,67 12,61" fill={`url(#${fillId})`} stroke="#E5B54F" strokeOpacity="0.45" strokeWidth="1.4" />
        {/* Glowing gold inner bezel frame */}
        <polygon points="14,19 344,26 340,60 20,54" fill="none" stroke={`url(#${railId})`} strokeOpacity="0.72" strokeWidth="1.6" />
        {/* Lower ground trim */}
        <line x1="12" y1="64" x2="348" y2="70" stroke="#E5B54F" strokeOpacity="0.28" strokeWidth="2" />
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
            <stop offset="0%" stopColor="#2A211B" />
            <stop offset="45%" stopColor="#16120F" />
            <stop offset="100%" stopColor="#0C0907" />
          </linearGradient>
          <linearGradient id="hd-pod-gold" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#F8D882" />
            <stop offset="52%" stopColor="#D8A23A" />
            <stop offset="100%" stopColor="#8E631D" />
          </linearGradient>
        </defs>
        {/* Floor contact shadow */}
        <ellipse cx="58" cy="94" rx="44" ry="4" fill="#000000" fillOpacity="0.58" />
        {/* Angled top lectern shelf */}
        <polygon points="14,6 102,6 108,16 8,16" fill="#352B23" stroke="url(#hd-pod-gold)" strokeWidth="1.6" strokeLinejoin="round" />
        {/* Tapered front body */}
        <polygon points="12,16 104,16 90,89 26,89" fill="url(#hd-pod-body)" stroke="url(#hd-pod-gold)" strokeWidth="1.8" strokeLinejoin="round" />
        {/* Outer diagonal gold accent chevrons */}
        <path d="M21 24 L32 82 M95 24 L84 82" stroke="#E5B54F" strokeOpacity="0.58" strokeWidth="1.5" />
        {/* Inner shield medallion recess */}
        <polygon points="32,27 84,27 76,75 40,75" fill="#0E0B09" stroke="#E5B54F" strokeOpacity="0.34" strokeWidth="1.2" />
        {/* Base plinth */}
        <rect x="20" y="88" width="76" height="6" rx="2" fill="#1F1914" stroke="#C99A3E" strokeOpacity="0.55" strokeWidth="1.1" />
      </svg>
      <HoopBrandMark className="hd-stage-podium-mark" />
    </div>
  );
}

export function DraftStageShell({
  marqueeTitle,
  teamAccentColor = '#D24B0C',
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
      {/* Layer 1: Pure empty auditorium atmosphere backdrop (no baked-in UI furniture) */}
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
          {/* Row 1: Curved overhead marquee */}
          <div className="hd-stage-marquee">
            <svg
              className="hd-stage-marquee-svg"
              viewBox="0 0 560 66"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="hd-marq-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#2A221A" />
                  <stop offset="48%" stopColor="#17120E" />
                  <stop offset="100%" stopColor="#0E0B09" />
                </linearGradient>
                <linearGradient id="hd-marq-gold" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#9E7124" stopOpacity="0.65" />
                  <stop offset="22%" stopColor="#F5CF74" />
                  <stop offset="50%" stopColor="#FFF0C4" />
                  <stop offset="78%" stopColor="#F5CF74" />
                  <stop offset="100%" stopColor="#9E7124" stopOpacity="0.65" />
                </linearGradient>
              </defs>
              {/* Rigging suspension rods */}
              <line x1="150" y1="0" x2="150" y2="18" stroke="#6B5B45" strokeOpacity="0.55" strokeWidth="2.4" />
              <line x1="410" y1="0" x2="410" y2="18" stroke="#6B5B45" strokeOpacity="0.55" strokeWidth="2.4" />
              {/* Arched marquee housing */}
              <path
                d="M16 24 Q280 2 544 24 L536 58 Q280 38 24 58 Z"
                fill="url(#hd-marq-fill)"
                stroke="#E5B54F"
                strokeOpacity="0.52"
                strokeWidth="1.5"
              />
              {/* Top glowing arch rail */}
              <path
                d="M16 24 Q280 2 544 24"
                fill="none"
                stroke="url(#hd-marq-gold)"
                strokeWidth="2.8"
              />
              {/* Bottom glowing arch rail */}
              <path
                d="M24 58 Q280 38 536 58"
                fill="none"
                stroke="url(#hd-marq-gold)"
                strokeWidth="2.2"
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
                    : 'linear-gradient(90deg, #D24B0C 0%, #EA580C 48%, #E5B54F 100%)',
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
