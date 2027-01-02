import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export type RimShotOutcome = 'miss' | 'bank' | 'roll' | 'swish';

export interface RimShotProps {
  score: number;
  onDone?: () => void;
}

export interface RimShotFrame {
  ballX: number;
  ballY: number;
  ballRotate: number;
  ballOpacity: number;
  dimOpacity: number;
  warmOpacity: number;
  quietOpacity: number;
  netScaleX: number;
  netScaleY: number;
  netSkewX: number;
  netOffsetY: number;
  rimOffsetY: number;
  shownScore: number;
  done: boolean;
}

// Timing constants (ms)
export const PHASE1_END = 900;   // Normal-speed flight (0.9s)
export const CONTACT_MS = 2500;  // Slow-motion approach + arena dim (1.6s)
export const COUNT_START = 2950; // Light returns + score count-up begins
export const TOTAL_MS = 4150;    // Count-up finishes (1.2s)

export function getRimShotOutcome(score: number): RimShotOutcome {
  if (score < 50) return 'miss';
  if (score <= 64) return 'bank';
  if (score <= 84) return 'roll';
  return 'swish';
}

export function getRimShotCaption(score: number): string {
  const outcome = getRimShotOutcome(score);
  if (outcome === 'miss') return 'Off the front rim';
  if (outcome === 'bank') return 'Off the glass';
  if (outcome === 'roll') return 'Rolled in';
  return 'Swish';
}

export function getRimShotAnnouncement(score: number): string {
  const outcome = getRimShotOutcome(score);
  if (outcome === 'miss') return `Off the front rim. Score ${score}.`;
  if (outcome === 'bank') return `Banked in. Score ${score}.`;
  if (outcome === 'roll') return `Rolled in. Score ${score}.`;
  return `Swish. Score ${score}.`;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeOutCubic(t: number): number {
  const u = clamp01(t);
  return 1 - (1 - u) ** 3;
}

function easeInOutQuad(t: number): number {
  const u = clamp01(t);
  return u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2;
}

/**
 * Pure deterministic animation frame sampler.
 * For all tMs < CONTACT_MS (2500ms), `score` is never read — guaranteeing
 * frame-for-frame identity across every outcome until contact.
 */
export function sampleRimShotFrame(tMs: number, score: number): RimShotFrame {
  const t = Math.max(0, Math.min(TOTAL_MS, tMs));

  // Phase 1: Normal-speed flight (0 -> 900ms), identical for every score.
  if (t <= PHASE1_END) {
    const p = t / PHASE1_END;
    const x = lerp(44, 246, p);
    // Parabolic basketball arc peaking at y=30 near p=0.58, arriving at y=66
    const y = (1 - p) * (1 - p) * 168 + 2 * (1 - p) * p * (-4) + p * p * 66;
    return {
      ballX: x,
      ballY: y,
      ballRotate: -p * 300,
      ballOpacity: 1,
      dimOpacity: 0,
      warmOpacity: 0,
      quietOpacity: 0,
      netScaleX: 1,
      netScaleY: 1,
      netSkewX: 0,
      netOffsetY: 0,
      rimOffsetY: 0,
      shownScore: 0,
      done: false,
    };
  }

  // Phase 2: Slow-motion approach to the rim while the arena smoothly dims (900 -> 2500ms).
  // Still strictly identical for every score!
  if (t < CONTACT_MS) {
    const p = (t - PHASE1_END) / (CONTACT_MS - PHASE1_END);
    const eased = easeInOutQuad(p);
    const x = lerp(246, 268, eased);
    const y = lerp(66, 98, eased) - Math.sin(p * Math.PI) * 5;
    const dimOpacity = 0.72 * easeOutCubic(Math.min(1, p * 1.25));
    return {
      ballX: x,
      ballY: y,
      ballRotate: -300 - p * 110,
      ballOpacity: 1,
      dimOpacity,
      warmOpacity: 0,
      quietOpacity: 0,
      netScaleX: 1,
      netScaleY: 1,
      netSkewX: 0,
      netOffsetY: 0,
      rimOffsetY: 0,
      shownScore: 0,
      done: false,
    };
  }

  // Phase 3 & 4: Contact & outcome (t >= 2500ms), branching by score.
  const outcome = getRimShotOutcome(score);
  const dt = t - CONTACT_MS; // 0 .. 1650ms
  const lightReturnP = clamp01((t - COUNT_START) / 600);
  const countP = clamp01((t - COUNT_START) / (TOTAL_MS - COUNT_START));
  const shownScore = Math.round(score * easeOutCubic(countP));
  const dimOpacity = 0.72 * (1 - easeOutCubic(lightReturnP));
  const warmOpacity = outcome === 'miss' ? 0 : 0.28 * easeOutCubic(lightReturnP);
  const quietOpacity = outcome === 'miss' ? 0.24 * easeOutCubic(lightReturnP) : 0;
  const done = t >= TOTAL_MS;

  let ballX = 268;
  let ballY = 98;
  let ballRotate = -410;
  let ballOpacity = 1;
  let netScaleX = 1;
  let netScaleY = 1;
  let netSkewX = 0;
  let netOffsetY = 0;
  let rimOffsetY = 0;

  if (outcome === 'miss') {
    // Hits front rim and bounces away to the left
    if (dt < 120) {
      const p = dt / 120;
      ballX = lerp(268, 263, p);
      ballY = lerp(98, 102, p);
      ballRotate = -410 - p * 20;
      rimOffsetY = Math.sin(p * Math.PI) * 2.5;
    } else {
      const p = clamp01((dt - 120) / 860);
      ballX = lerp(263, 132, p);
      // Rebound arc up then falling left
      ballY = (1 - p) * (1 - p) * 102 + 2 * (1 - p) * p * 42 + p * p * 176;
      ballRotate = -430 + p * 260;
      ballOpacity = p > 0.72 ? lerp(1, 0.45, (p - 0.72) / 0.28) : 1;
      rimOffsetY = p < 0.2 ? Math.sin((p / 0.2) * Math.PI) * -1.2 : 0;
    }
  } else if (outcome === 'bank') {
    // Carries to the glass backboard, banks cleanly down and in
    if (dt < 250) {
      const p = dt / 250;
      ballX = lerp(268, 310, p);
      ballY = lerp(98, 82, easeOutCubic(p));
      ballRotate = -410 - p * 40;
    } else if (dt < 560) {
      const p = (dt - 250) / 310;
      ballX = lerp(310, 287, easeInOutQuad(p));
      ballY = lerp(82, 132, p * p * 0.75 + p * 0.25);
      ballRotate = -450 + p * 90;
      if (p > 0.55) {
        const np = (p - 0.55) / 0.45;
        netSkewX = -6 * Math.sin(np * Math.PI);
        netScaleY = 1 + 0.08 * Math.sin(np * Math.PI);
      }
    } else {
      const p = clamp01((dt - 560) / 560);
      ballX = 287;
      ballY = lerp(132, 186, easeOutCubic(p));
      ballRotate = -360 + p * 60;
      ballOpacity = p > 0.6 ? lerp(1, 0.55, (p - 0.6) / 0.4) : 1;
      netSkewX = -3 * (1 - p) * Math.cos(p * Math.PI * 2);
      netScaleY = 1 + 0.04 * (1 - p);
    }
  } else if (outcome === 'roll') {
    // Kisses front rim, rolls once around to back rim, short hang, then drops through
    if (dt < 220) {
      const p = dt / 220;
      ballX = lerp(268, 299, easeInOutQuad(p));
      ballY = 100 - Math.sin(p * Math.PI) * 14;
      ballRotate = -410 - p * 80;
      rimOffsetY = Math.sin(p * Math.PI) * 1.8;
    } else if (dt < 520) {
      // Short dramatic hang rolling back to center of rim
      const p = (dt - 220) / 300;
      ballX = lerp(299, 286, easeInOutQuad(p));
      ballY = 100 - Math.sin(p * Math.PI) * 6;
      ballRotate = -490 + p * 55;
      rimOffsetY = Math.sin(p * Math.PI) * 1;
    } else if (dt < 820) {
      // Drops softly through the cylinder
      const p = (dt - 520) / 300;
      ballX = 287;
      ballY = lerp(100, 148, p * p);
      ballRotate = -435 + p * 25;
      if (p > 0.4) {
        const np = (p - 0.4) / 0.6;
        netScaleX = 1 + 0.07 * Math.sin(np * Math.PI);
        netScaleY = 1 + 0.08 * Math.sin(np * Math.PI);
      }
    } else {
      const p = clamp01((dt - 820) / 480);
      ballX = 287;
      ballY = lerp(148, 186, easeOutCubic(p));
      ballRotate = -410 + p * 20;
      ballOpacity = p > 0.55 ? lerp(1, 0.55, (p - 0.55) / 0.45) : 1;
      netScaleY = 1 + 0.03 * (1 - p);
    }
  } else {
    // Swish (85+): straight through center with full net snap
    if (dt < 260) {
      const p = dt / 260;
      ballX = lerp(268, 287, easeOutCubic(p));
      ballY = lerp(98, 142, p * 0.5 + p * p * 0.5);
      ballRotate = -410 - p * 90;
      if (p > 0.45) {
        const np = (p - 0.45) / 0.55;
        netScaleX = 1 + 0.24 * np;
        netScaleY = 1 - 0.16 * np;
        netOffsetY = -5 * np;
      }
    } else {
      const p = clamp01((dt - 260) / 680);
      ballX = 287;
      ballY = lerp(142, 192, easeOutCubic(p));
      ballRotate = -500 - p * 70;
      ballOpacity = p > 0.58 ? lerp(1, 0.5, (p - 0.58) / 0.42) : 1;
      // Full net snap whip & settle
      const decay = Math.exp(-p * 4.5);
      netScaleX = 1 + 0.22 * decay * Math.cos(p * Math.PI * 3.5);
      netScaleY = 1 - 0.16 * decay * Math.cos(p * Math.PI * 3.5);
      netOffsetY = -4.5 * decay * Math.cos(p * Math.PI * 3.5);
    }
  }

  return {
    ballX,
    ballY,
    ballRotate,
    ballOpacity,
    dimOpacity,
    warmOpacity,
    quietOpacity,
    netScaleX,
    netScaleY,
    netSkewX,
    netOffsetY,
    rimOffsetY,
    shownScore,
    done,
  };
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function RimShot({ score, onDone }: RimShotProps) {
  const reduced = useMemo(() => prefersReducedMotion(), []);
  const [elapsedMs, setElapsedMs] = useState<number>(reduced ? TOTAL_MS : 0);
  const doneCalledRef = useRef(false);
  const skippedRef = useRef(reduced);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const finishNow = useCallback(() => {
    skippedRef.current = true;
    setElapsedMs(TOTAL_MS);
    if (!doneCalledRef.current) {
      doneCalledRef.current = true;
      onDoneRef.current?.();
    }
  }, []);

  useEffect(() => {
    doneCalledRef.current = false;
    skippedRef.current = reduced;
    if (reduced) {
      setElapsedMs(TOTAL_MS);
      doneCalledRef.current = true;
      onDoneRef.current?.();
      return;
    }

    setElapsedMs(0);
    let rafId = 0;
    const startAt = performance.now();

    const tick = (now: number) => {
      if (skippedRef.current) return;
      const dt = now - startAt;
      if (dt >= TOTAL_MS) {
        setElapsedMs(TOTAL_MS);
        if (!doneCalledRef.current) {
          doneCalledRef.current = true;
          onDoneRef.current?.();
        }
        return;
      }
      setElapsedMs(dt);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [score, reduced]);

  // Allow Enter or Space anywhere to skip to the score
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        if (!doneCalledRef.current) {
          ev.preventDefault();
          finishNow();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [finishNow]);

  const frame = sampleRimShotFrame(elapsedMs, score);
  const outcome = getRimShotOutcome(score);
  const showScoreNumber = elapsedMs >= COUNT_START || frame.done;
  const trailOpacity = elapsedMs >= COUNT_START ? clamp01((elapsedMs - COUNT_START) / 450) * 0.42 : 0;
  const announcement = frame.done ? getRimShotAnnouncement(score) : '';
  const caption = getRimShotCaption(score);

  return (
    <div
      className="f24d-rimshot"
      role="button"
      tabIndex={0}
      aria-label={frame.done ? announcement : 'Shot in flight. Press Enter or Space to skip to score.'}
      onClick={() => {
        if (!frame.done) finishNow();
      }}
      onKeyDown={(ev) => {
        if ((ev.key === 'Enter' || ev.key === ' ') && !frame.done) {
          ev.preventDefault();
          finishNow();
        }
      }}
    >
      <svg
        className="f24d-rimshot-svg"
        viewBox="0 0 400 220"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id="f24d-arena-bg" cx="72%" cy="48%" r="70%">
            <stop offset="0%" stopColor="#26201B" />
            <stop offset="100%" stopColor="#120F0D" />
          </radialGradient>
          <radialGradient id="f24d-warm-glow" cx="72%" cy="50%" r="55%">
            <stop offset="0%" stopColor="#E6C57B" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#E6C57B" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="f24d-quiet-glow" cx="55%" cy="58%" r="60%">
            <stop offset="0%" stopColor="#7A7268" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#120F0D" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Base arena backdrop */}
        <rect x="0" y="0" width="400" height="220" fill="url(#f24d-arena-bg)" />

        {/* Subtle distant arena rafters & court horizon */}
        <g opacity="0.22">
          <line x1="0" y1="196" x2="400" y2="196" stroke="#D9CBB8" strokeWidth="1" />
          <line x1="0" y1="36" x2="400" y2="36" stroke="#D9CBB8" strokeWidth="0.6" strokeDasharray="3 9" />
          <line x1="0" y1="168" x2="400" y2="168" stroke="#D9CBB8" strokeWidth="0.6" />
        </g>

        {/* Arena dim overlay during slow-mo — sits behind rim and ball so they stay lit */}
        <rect
          x="0"
          y="0"
          width="400"
          height="220"
          fill="#070605"
          style={{ opacity: frame.dimOpacity }}
        />

        {/* Post-contact warm or quiet light wash */}
        <rect
          x="0"
          y="0"
          width="400"
          height="220"
          fill="url(#f24d-warm-glow)"
          style={{ opacity: frame.warmOpacity }}
        />
        <rect
          x="0"
          y="0"
          width="400"
          height="220"
          fill="url(#f24d-quiet-glow)"
          style={{ opacity: frame.quietOpacity }}
        />

        {/* Stanchion & glass backboard (stays lit) */}
        <g>
          {/* Support arm */}
          <rect x="328" y="88" width="52" height="8" rx="2" fill="#3B352F" />
          <rect x="366" y="88" width="12" height="108" fill="#2E2924" />
          {/* Glass backboard side-on */}
          <rect
            x="320"
            y="48"
            width="8"
            height="86"
            rx="1.5"
            fill="rgba(236, 232, 224, 0.2)"
            stroke="#DFD8CC"
            strokeWidth="1.5"
          />
          {/* Target mark on glass */}
          <line x1="320" y1="90" x2="320" y2="112" stroke="#F5F1EA" strokeWidth="2.5" />
          {/* Rim mount plate */}
          <rect x="311" y="109" width="9" height="8" rx="1" fill="#8C7E6E" />
        </g>

        {/* Subtle post-contact trajectory trace (opacity 0 before COUNT_START -> zero hint before contact) */}
        {trailOpacity > 0 && (
          <g style={{ opacity: trailOpacity }}>
            {outcome === 'miss' && (
              <path
                d="M268 98 L263 102 Q204 56 132 176"
                fill="none"
                stroke="#B8AEA0"
                strokeWidth="1.6"
                strokeDasharray="4 5"
                strokeLinecap="round"
              />
            )}
            {outcome === 'bank' && (
              <path
                d="M268 98 Q290 88 310 82 Q294 96 287 132 L287 186"
                fill="none"
                stroke="#E6C57B"
                strokeWidth="1.6"
                strokeDasharray="4 5"
                strokeLinecap="round"
              />
            )}
            {outcome === 'roll' && (
              <path
                d="M268 98 Q284 82 299 100 Q293 92 287 100 L287 186"
                fill="none"
                stroke="#E6C57B"
                strokeWidth="1.6"
                strokeDasharray="4 5"
                strokeLinecap="round"
              />
            )}
            {outcome === 'swish' && (
              <path
                d="M268 98 Q283 106 287 142 L287 192"
                fill="none"
                stroke="#F5F1EA"
                strokeWidth="1.8"
                strokeDasharray="4 5"
                strokeLinecap="round"
              />
            )}
          </g>
        )}

        {/* Back layer of net */}
        <g
          style={{
            transformOrigin: '287px 113px',
            transform: `translateY(${frame.netOffsetY}px) skewX(${frame.netSkewX}deg) scale(${frame.netScaleX}, ${frame.netScaleY})`,
          }}
        >
          <path
            d="M266 114 L274 156 L300 156 L308 114"
            fill="none"
            stroke="rgba(245, 241, 234, 0.42)"
            strokeWidth="1.2"
          />
          <path
            d="M269 114 L283 156 M277 114 L292 156 M287 114 L299 156 M305 114 L291 156 M297 114 L282 156 M287 114 L275 156"
            stroke="rgba(245, 241, 234, 0.52)"
            strokeWidth="1.15"
            strokeLinecap="round"
          />
          <path
            d="M268 126 L306 126 M271 138 L303 138 M273 149 L301 149"
            stroke="rgba(245, 241, 234, 0.38)"
            strokeWidth="1"
          />
        </g>

        {/* Basketball (muted warm leather, NOT bright orange) */}
        <g
          style={{
            transform: `translate(${frame.ballX}px, ${frame.ballY}px) rotate(${frame.ballRotate}deg)`,
            opacity: frame.ballOpacity,
          }}
        >
          <circle r="11.5" fill="#B57A4B" stroke="#301F13" strokeWidth="1.2" />
          <path d="M-11 0 Q0 -4 11 0" fill="none" stroke="#301F13" strokeWidth="1" />
          <path d="M0 -11 Q4 0 0 11" fill="none" stroke="#301F13" strokeWidth="1" />
          <circle cx="-3.5" cy="-4" r="3" fill="rgba(255, 245, 232, 0.2)" />
        </g>

        {/* Front rim bar (drawn over ball when ball passes inside cylinder) */}
        <g style={{ transform: `translateY(${frame.rimOffsetY}px)` }}>
          <line
            x1="263"
            y1="112"
            x2="311"
            y2="112"
            stroke="#C9B08A"
            strokeWidth="3.6"
            strokeLinecap="round"
          />
          <circle cx="263" cy="112" r="2.2" fill="#EFE7D8" />
        </g>
      </svg>

      <div className="f24d-rimshot-overlay">
        {showScoreNumber ? (
          <div className="f24d-rimshot-score-wrap" style={{ opacity: 1 }}>
            <span className="f24d-rimshot-caption">{caption}</span>
            <span className="f24d-rimshot-score" data-outcome={outcome}>
              {frame.shownScore}
            </span>
          </div>
        ) : (
          <span className="f24d-rimshot-skip">Tap or press Space to skip</span>
        )}
      </div>

      {/* Screen reader single-line announcement after the shot ends */}
      <span className="sr-only" role="status" aria-live="polite">
        {announcement}
      </span>
    </div>
  );
}
