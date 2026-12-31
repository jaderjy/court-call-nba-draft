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
      {/* Physical Draft Night Auditorium Canvas (locked 1600x801 plate on desktop) */}
      <div className="hd-stage-canvas">
        <img
          src="/night-court/draft-stage-shell.jpg"
          alt=""
          aria-hidden="true"
          className="hd-stage-plate-img"
          loading="eager"
          decoding="async"
        />

        {/* Dynamic team-color spotlight wash across the center screen */}
        <div className="hd-stage-center-wash" aria-hidden="true" />

        {/* Curved upper marquee text overlay */}
        <div className="hd-stage-marquee">
          <span className="hd-stage-marquee-title eb-display">{marqueeTitle}</span>
        </div>

        {/* Left angled LED wall */}
        <aside className="hd-stage-wing hd-stage-wing--left">
          <div className="hd-stage-wing-title">{leftWingTitle}</div>
          <div className="hd-stage-wing-body">{leftWingContent}</div>
        </aside>

        {/* Center main jumbotron screen */}
        <div className="hd-stage-center">
          <div className="hd-stage-center-body">{centerContent}</div>
        </div>

        {/* Right angled LED wall */}
        <aside className="hd-stage-wing hd-stage-wing--right">
          <div className="hd-stage-wing-title">{rightWingTitle}</div>
          <div className="hd-stage-wing-body">{rightWingContent}</div>
        </aside>

        {/* Physical left broadcast desk overlay */}
        <div className="hd-stage-desk hd-stage-desk--left">{leftDesk}</div>

        {/* Physical center podium logo overlay */}
        <div className="hd-stage-podium" aria-hidden="true">
          <HoopBrandMark className="hd-stage-podium-mark" />
        </div>

        {/* Physical right broadcast desk overlay */}
        <div className="hd-stage-desk hd-stage-desk--right">{rightDesk}</div>

        {/* Single countdown progress bar embedded along the physical front stage lip */}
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

      {footerBar && <div className="hd-stage-footer">{footerBar}</div>}
    </section>
  );
}
