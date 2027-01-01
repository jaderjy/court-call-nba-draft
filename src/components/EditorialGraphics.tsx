import { DraftMode, MODE_META } from '../types';
import { DigitalReadout } from './DigitalReadout';

export const FORMAT_PREVIEW_META: Record<DraftMode, { short: string; spec: string }> = {
  'open-auction': { short: 'Open Auction', spec: '$20 cap · 5 slots · Live timer' },
  'blind-clue': { short: 'Blind Auction', spec: '$20 cap · Clues first · Hidden name' },
  'mystery-stats': { short: 'Mystery Stats', spec: '$20 cap · Box stats · Blind pick' },
  'sealed-bid': { short: 'Sealed Bid', spec: '$20 cap · Simultaneous bids' },
  'team-auction': { short: 'Team Spin', spec: 'Random team · Bid to pick' },
  'draft-class-auction': { short: 'Draft Class', spec: 'Random class · Bid to pick' },
  'salary-cap': { short: 'Salary Cap', spec: '$15 cap · Tiered board' },
  'random-team-snake': { short: 'Snake Draft', spec: 'Spin team · Reversing picks' },
  'deep-cut-duel': { short: 'Trivia Duel', spec: '7 clues · 25s server clock' },
};

/** Single unified vector brand mark used in TopBar and LegalFooter. */
export function HoopBrandMark({ className = 'eb-brandmark' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <rect width="36" height="36" rx="9" fill="#E85D22" />
      <circle cx="18" cy="18" r="11" stroke="#0E1015" strokeWidth="2.4" />
      <path d="M18 7v22M7 18h22" stroke="#0E1015" strokeWidth="2" />
      <path d="M10.5 10.5c3 3 3 12 0 15M25.5 10.5c-3 3-3 12 0 15" stroke="#0E1015" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/** Custom arena buzzer dome icon with static symmetric sound-wave arcs (no animation). */
export function Final24BuzzerIcon({ className = '' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      {/* Static sound-wave arcs */}
      <path d="M5.2 8.2a6.8 6.8 0 0 0-.8 5.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" opacity="0.65" />
      <path d="M2.8 6.5a9.8 9.8 0 0 0-1 7.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" opacity="0.4" />
      <path d="M18.8 8.2a6.8 6.8 0 0 1 .8 5.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" opacity="0.65" />
      <path d="M21.2 6.5a9.8 9.8 0 0 1 1 7.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" opacity="0.4" />
      {/* Buzzer dome */}
      <path
        d="M7 15.5v-1.2a5 5 0 0 1 10 0v1.2"
        fill="currentColor"
        fillOpacity="0.28"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M9.6 11.4a2.9 2.9 0 0 1 2.4-1.3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" opacity="0.8" />
      {/* Base plate */}
      <rect x="4.5" y="15.5" width="15" height="3.2" rx="1.2" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth="1.7" />
      <path d="M8 18.7v1.1M16 18.7v1.1" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

/** Uniform Phosphor-spec Duotone SVGs (256x256 viewBox, strokeWidth 16, round caps/joins). */
export function FormatDuotoneIcon({ mode, className = '' }: { mode: DraftMode; className?: string }) {
  switch (mode) {
    case 'open-auction':
      return (
        <svg className={className} viewBox="0 0 256 256" fill="none" aria-hidden="true">
          <path d="M124 64L192 132L152 172L84 104Z" fill="currentColor" opacity="0.22" />
          <path d="M124 64L192 132L152 172L84 104Z" stroke="currentColor" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M156 32L224 100" stroke="currentColor" strokeWidth="16" strokeLinecap="round" />
          <path d="M52 136L120 204" stroke="currentColor" strokeWidth="16" strokeLinecap="round" />
          <path d="M104 124L40 188" stroke="currentColor" strokeWidth="16" strokeLinecap="round" />
          <path d="M32 224H168" stroke="currentColor" strokeWidth="16" strokeLinecap="round" />
        </svg>
      );
    case 'blind-clue':
      return (
        <svg className={className} viewBox="0 0 256 256" fill="none" aria-hidden="true">
          <path d="M128 56C64 56 24 128 24 128C24 128 64 200 128 200C192 200 232 128 232 128C232 128 192 56 128 56Z" fill="currentColor" opacity="0.18" />
          <path d="M48 40L208 216" stroke="currentColor" strokeWidth="16" strokeLinecap="round" />
          <path d="M155 158A40 40 0 0 1 98 101" stroke="currentColor" strokeWidth="16" strokeLinecap="round" />
          <path d="M108 60C114 58 121 56 128 56C192 56 232 128 232 128C225 140 215 155 201 168" stroke="currentColor" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M68 90C41 112 24 128 24 128C24 128 64 200 128 200C147 200 165 194 180 185" stroke="currentColor" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'mystery-stats':
      return (
        <svg className={className} viewBox="0 0 256 256" fill="none" aria-hidden="true">
          <rect x="44" y="136" width="44" height="72" rx="8" fill="currentColor" opacity="0.22" />
          <rect x="106" y="88" width="44" height="120" rx="8" fill="currentColor" opacity="0.22" />
          <rect x="168" y="48" width="44" height="160" rx="8" fill="currentColor" opacity="0.22" />
          <path d="M44 208V144a8 8 0 0 1 8-8h28a8 8 0 0 1 8 8v64" stroke="currentColor" strokeWidth="16" strokeLinejoin="round" />
          <path d="M106 208V96a8 8 0 0 1 8-8h28a8 8 0 0 1 8 8v112" stroke="currentColor" strokeWidth="16" strokeLinejoin="round" />
          <path d="M168 208V56a8 8 0 0 1 8-8h28a8 8 0 0 1 8 8v152" stroke="currentColor" strokeWidth="16" strokeLinejoin="round" />
          <path d="M28 208H228" stroke="currentColor" strokeWidth="16" strokeLinecap="round" />
        </svg>
      );
    case 'sealed-bid':
      return (
        <svg className={className} viewBox="0 0 256 256" fill="none" aria-hidden="true">
          <rect x="32" y="56" width="192" height="144" rx="12" fill="currentColor" opacity="0.20" />
          <rect x="32" y="56" width="192" height="144" rx="12" stroke="currentColor" strokeWidth="16" strokeLinejoin="round" />
          <path d="M36 64L128 140L220 64" stroke="currentColor" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="128" cy="144" r="20" fill="currentColor" opacity="0.35" />
          <circle cx="128" cy="144" r="14" stroke="currentColor" strokeWidth="16" />
        </svg>
      );
    case 'team-auction':
      return (
        <svg className={className} viewBox="0 0 256 256" fill="none" aria-hidden="true">
          <rect x="52" y="32" width="152" height="192" rx="20" fill="currentColor" opacity="0.16" />
          <rect x="52" y="32" width="152" height="192" rx="20" stroke="currentColor" strokeWidth="16" strokeLinejoin="round" />
          <rect x="76" y="100" width="104" height="56" rx="8" fill="currentColor" opacity="0.26" />
          <path d="M52 100H204" stroke="currentColor" strokeWidth="14" strokeLinecap="round" />
          <path d="M52 156H204" stroke="currentColor" strokeWidth="14" strokeLinecap="round" />
          <path d="M96 68H160" stroke="currentColor" strokeWidth="14" strokeLinecap="round" opacity="0.55" />
          <path d="M92 128H164" stroke="currentColor" strokeWidth="16" strokeLinecap="round" />
          <path d="M96 188H160" stroke="currentColor" strokeWidth="14" strokeLinecap="round" opacity="0.55" />
          <path d="M28 112L52 128L28 144Z" fill="currentColor" />
          <path d="M228 112L204 128L228 144Z" fill="currentColor" />
        </svg>
      );
    case 'draft-class-auction':
      return (
        <svg className={className} viewBox="0 0 256 256" fill="none" aria-hidden="true">
          <path d="M40 92H216V56a12 12 0 0 0-12-12H52a12 12 0 0 0-12 12Z" fill="currentColor" opacity="0.24" />
          <rect x="40" y="44" width="176" height="168" rx="12" stroke="currentColor" strokeWidth="16" strokeLinejoin="round" />
          <path d="M40 92H216" stroke="currentColor" strokeWidth="16" />
          <path d="M84 24V60" stroke="currentColor" strokeWidth="16" strokeLinecap="round" />
          <path d="M172 24V60" stroke="currentColor" strokeWidth="16" strokeLinecap="round" />
          <circle cx="92" cy="136" r="10" fill="currentColor" />
          <circle cx="128" cy="136" r="10" fill="currentColor" />
          <circle cx="164" cy="136" r="10" fill="currentColor" />
          <circle cx="92" cy="176" r="10" fill="currentColor" />
          <circle cx="128" cy="176" r="10" fill="currentColor" />
        </svg>
      );
    case 'salary-cap':
      return (
        <svg className={className} viewBox="0 0 256 256" fill="none" aria-hidden="true">
          <rect x="24" y="64" width="208" height="128" rx="12" fill="currentColor" opacity="0.20" />
          <rect x="24" y="64" width="208" height="128" rx="12" stroke="currentColor" strokeWidth="16" strokeLinejoin="round" />
          <circle cx="128" cy="128" r="28" stroke="currentColor" strokeWidth="16" />
          <path d="M64 128H68M188 128H192" stroke="currentColor" strokeWidth="16" strokeLinecap="round" />
          <path d="M128 90V166" stroke="currentColor" strokeWidth="14" strokeLinecap="round" />
        </svg>
      );
    case 'random-team-snake':
      return (
        <svg className={className} viewBox="0 0 256 256" fill="none" aria-hidden="true">
          <path d="M48 64H180a32 32 0 0 1 0 64H76a32 32 0 0 0 0 64H208" stroke="currentColor" strokeWidth="18" strokeLinecap="round" strokeLinejoin="round" opacity="0.24" />
          <path d="M48 64H180a32 32 0 0 1 0 64H76a32 32 0 0 0 0 64H208" stroke="currentColor" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M180 164L212 192L180 220" stroke="currentColor" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="48" cy="64" r="12" fill="currentColor" />
        </svg>
      );
    default:
      return (
        <svg className={className} viewBox="0 0 256 256" fill="none" aria-hidden="true">
          <circle cx="128" cy="128" r="88" fill="currentColor" opacity="0.20" />
          <circle cx="128" cy="128" r="88" stroke="currentColor" strokeWidth="16" />
          <path d="M128 76V132L166 154" stroke="currentColor" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
  }
}

/** Native HTML/CSS/SVG hero broadcast draft preview card. */
export function DraftBroadcastCard({ activeMode }: { activeMode: DraftMode }) {
  const preview = FORMAT_PREVIEW_META[activeMode] || FORMAT_PREVIEW_META['open-auction'];
  const label = preview.short || MODE_META[activeMode]?.short || 'Open Auction';

  return (
    <div className="eb-broadcast-card" aria-label="Live draft room preview">
      <svg className="eb-court-bg" viewBox="0 0 600 240" preserveAspectRatio="xMidYMid slice" fill="none" aria-hidden="true">
        <rect x="210" y="10" width="180" height="220" stroke="currentColor" strokeWidth="2" />
        <circle cx="300" cy="145" r="58" stroke="currentColor" strokeWidth="2" />
        <circle cx="300" cy="145" r="18" stroke="currentColor" strokeWidth="2" />
        <path d="M90 230 V140 A210 210 0 0 1 510 140 V230" stroke="currentColor" strokeWidth="2" />
      </svg>

      <div className="eb-bc-top">
        <span className="eb-pick-pill"><i aria-hidden="true" />Pick #1 · On the Clock</span>
        <span className="eb-bc-tag font-mono-num">Draft Room Preview</span>
      </div>

      <div className="eb-bc-center">
        <div>
          <div className="eb-bc-clock-label font-mono-num">Bid Clock</div>
          <div className="eb-bc-clock-val font-mono-num">00:25</div>
        </div>
        <div className="eb-bc-slot">
          <div className="eb-bc-lot-title eb-display">{label}</div>
          <div className="eb-bc-lot-sub font-mono-num">{preview.spec}</div>
        </div>
      </div>

      <div className="eb-bc-rail" aria-hidden="true"><span /></div>

      <div className="eb-bc-ticker font-mono-num">
        <span><strong>MODE</strong> {label}</span>
        <span><strong>PLAYERS</strong> 2–6</span>
        <span><strong>POOL</strong> 362 Legends</span>
        <span><strong>FORMATS</strong> 8</span>
      </div>
    </div>
  );
}

/** Native CSS 7-segment LED 25 mounted above a clean geometric SVG hoop. */
export function ShotclockScoreboard({ seconds = 25 }: { seconds?: number }) {
  return (
    <div className="eb-scoreboard" aria-hidden="true">
      <div className="eb-led-housing">
        <DigitalReadout seconds={seconds} />
      </div>
      <svg className="eb-hoop-svg" viewBox="0 0 220 210" fill="none">
        <rect className="eb-hoop-board" x="18" y="42" width="184" height="114" rx="8" strokeWidth="2.5" />
        <rect x="82" y="96" width="56" height="44" rx="2" stroke="#E85D22" strokeWidth="2.5" opacity="0.9" />
        <line className="eb-hoop-tick" x1="18" y1="54" x2="202" y2="54" strokeWidth="1" opacity="0.45" />
        <rect className="eb-hoop-bracket" x="101" y="138" width="18" height="8" rx="2" />
        <path
          className="eb-hoop-net"
          d="M84 148 L96 200 M100 148 L106 200 M120 148 L114 200 M136 148 L124 200
             M88 164 L132 164 M92 182 L128 182
             M84 148 L114 200 M136 148 L106 200 M99 148 L128 192 M121 148 L92 192"
          strokeWidth="1.6"
          opacity="0.46"
          strokeLinecap="round"
        />
        <ellipse cx="110" cy="147" rx="29" ry="5.5" stroke="#E85D22" strokeWidth="4.5" />
      </svg>
    </div>
  );
}
