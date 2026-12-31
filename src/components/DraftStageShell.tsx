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
      {/* Overhead truss rigging */}
      <div className="hd-stage-truss" aria-hidden="true" />

      {/* Warm spotlight cones */}
      <div className="hd-stage-spotlights" aria-hidden="true">
        <span className="hd-stage-spot hd-stage-spot--left" />
        <span className="hd-stage-spot hd-stage-spot--center" />
        <span className="hd-stage-spot hd-stage-spot--right" />
      </div>

      {/* Vertical gold architectural pillars */}
      <span className="hd-stage-pillar hd-stage-pillar--left" aria-hidden="true" />
      <span className="hd-stage-pillar hd-stage-pillar--right" aria-hidden="true" />

      {/* Curved marquee header */}
      <div className="hd-stage-marquee">
        <div className="hd-stage-marquee-arch">
          <span className="hd-stage-marquee-title eb-display">{marqueeTitle}</span>
        </div>
      </div>

      {/* Angled 3-zone curved LED backdrop */}
      <div className="hd-stage-backdrop">
        <aside className="hd-stage-wing hd-stage-wing--left">
          <div className="hd-stage-wing-title">{leftWingTitle}</div>
          <div className="hd-stage-wing-body">{leftWingContent}</div>
        </aside>

        <div className="hd-stage-center">
          <div className="hd-stage-center-wash" aria-hidden="true" />
          <div className="hd-stage-center-body">{centerContent}</div>
        </div>

        <aside className="hd-stage-wing hd-stage-wing--right">
          <div className="hd-stage-wing-title">{rightWingTitle}</div>
          <div className="hd-stage-wing-body">{rightWingContent}</div>
        </aside>
      </div>

      {/* Dual gold-trimmed desks + physical center HoopDuel podium */}
      <div className="hd-stage-desks-wrap">
        <div className="hd-stage-desks">
          <div className="hd-stage-desk hd-stage-desk--left">{leftDesk}</div>
          <div className="hd-stage-podium" aria-hidden="true">
            <HoopBrandMark className="hd-stage-podium-mark" />
          </div>
          <div className="hd-stage-desk hd-stage-desk--right">{rightDesk}</div>
        </div>
        <div className="hd-stage-floor-reflection" aria-hidden="true" />
      </div>

      {/* Single countdown progress bar embedded along the front stage lip */}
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
              background: urgent ? 'var(--accent-led-red)' : 'var(--accent-gold)',
            }}
          />
        </div>
      )}

      {footerBar && <div className="hd-stage-footer">{footerBar}</div>}
    </section>
  );
}
