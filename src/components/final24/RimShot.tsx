import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';

export type RimShotOutcome = 'miss' | 'bank' | 'roll' | 'swish';

export interface RimShotProps {
  score: number;
  initialDone?: boolean;
  onDone?: () => void;
  children?: ReactNode;
}

export interface RimShotFrame {
  ballX: number;
  ballY: number;
  ballScale: number;
  ballRotate: number;
  ballOpacity: number;
  ballInFront: boolean;
  dimOpacity: number;
  netScaleX: number;
  netScaleY: number;
  netSkewX: number;
  rimOffsetY: number;
  shownScore: number;
  done: boolean;
}

// Timing constants (ms) — unchanged from original Final 24 RimShot
export const PHASE1_END = 900;   // Normal-speed flight (0.9s)
export const CONTACT_MS = 2500;  // Slow-motion approach + arena dim (1.6s)
export const COUNT_START = 2950; // Light returns + score count-up begins
export const MISS_COUNT_START = 3100; // Miss text waits until ball falls & fades out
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
 * Pure deterministic animation frame sampler in the 620x420 front-hoop viewBox.
 * For all tMs < CONTACT_MS (2500ms), `score` is NEVER read — guaranteeing
 * frame-for-frame identity across every outcome until the ball reaches the rim.
 */
export function sampleRimShotFrame(tMs: number, score: number): RimShotFrame {
  const t = Math.max(0, Math.min(TOTAL_MS, tMs));

  // Phase 1: Normal-speed arc rising from bottom-left toward the rim (0 -> 900ms)
  if (t <= PHASE1_END) {
    const p = t / PHASE1_END;
    const x = lerp(80, 294, p);
    const y = (1 - p) * (1 - p) * 415 + 2 * (1 - p) * p * (-40) + p * p * 124;
    return {
      ballX: x,
      ballY: y,
      ballScale: lerp(1.18, 0.94, p),
      ballRotate: -p * 260,
      ballOpacity: 1,
      ballInFront: true,
      dimOpacity: 0,
      netScaleX: 1,
      netScaleY: 1,
      netSkewX: 0,
      rimOffsetY: 0,
      shownScore: 0,
      done: false,
    };
  }

  // Phase 2: Slow-motion drop onto the front rim while arena dims (900 -> 2500ms)
  // Strictly identical for every score!
  if (t < CONTACT_MS) {
    const p = (t - PHASE1_END) / (CONTACT_MS - PHASE1_END);
    const eased = easeInOutQuad(p);
    return {
      ballX: lerp(294, 308, eased),
      ballY: lerp(124, 178, eased) - Math.sin(p * Math.PI) * 8,
      ballScale: lerp(0.94, 0.98, eased),
      ballRotate: -260 - p * 100,
      ballOpacity: 1,
      ballInFront: true,
      dimOpacity: 0.42 * easeOutCubic(Math.min(1, p * 1.25)),
      netScaleX: 1,
      netScaleY: 1,
      netSkewX: 0,
      rimOffsetY: 0,
      shownScore: 0,
      done: false,
    };
  }

  // Phase 3 & 4: Contact & outcome (t >= 2500ms), branching by score.
  const outcome = getRimShotOutcome(score);
  const dt = t - CONTACT_MS; // 0 .. 1650ms
  const countStart = outcome === 'miss' ? MISS_COUNT_START : COUNT_START;
  const lightReturnP = clamp01((t - COUNT_START) / 600);
  const countP = clamp01((t - countStart) / (TOTAL_MS - countStart));
  const shownScore = Math.round(score * easeOutCubic(countP));
  const dimOpacity = 0.42 * (1 - easeOutCubic(lightReturnP));
  const done = t >= TOTAL_MS;

  let ballX = 312;
  let ballY = 262;
  let ballScale = 1;
  let ballRotate = -18;
  let ballOpacity = 1;
  let ballInFront = false;
  let netScaleX = 1;
  let netScaleY = 1;
  let netSkewX = 0;
  let rimOffsetY = 0;

  if (outcome === 'miss') {
    ballInFront = true;
    if (dt < 110) {
      const p = dt / 110;
      ballX = lerp(308, 304, p);
      ballY = lerp(178, 198, p);
      ballScale = 1;
      ballRotate = -360 - p * 18;
      rimOffsetY = Math.sin(p * Math.PI) * 5;
    } else {
      const p = clamp01((dt - 110) / 450);
      ballX = lerp(304, 168, p);
      ballY = (1 - p) * (1 - p) * 198 + 2 * (1 - p) * p * 130 + p * p * 440;
      ballScale = lerp(1, 0.85, p);
      ballRotate = -378 + p * 185;
      ballOpacity = p < 0.35 ? 1 : lerp(1, 0, clamp01((p - 0.35) / 0.65));
      rimOffsetY = p < 0.2 ? Math.sin((p / 0.2) * Math.PI) * -2 : 0;
    }
  } else if (outcome === 'bank') {
    if (dt < 260) {
      const p = dt / 260;
      ballInFront = true;
      ballX = lerp(308, 336, easeOutCubic(p));
      ballY = lerp(178, 128, easeOutCubic(p));
      ballScale = lerp(0.98, 0.9, p);
      ballRotate = -360 - p * 36;
    } else if (dt < 620) {
      const p = (dt - 260) / 360;
      ballInFront = p < 0.45;
      ballX = lerp(336, 312, easeInOutQuad(p));
      ballY = lerp(128, 258, p * p * 0.7 + p * 0.3);
      ballScale = lerp(0.9, 1, p);
      ballRotate = -396 + p * 60;
      netSkewX = p > 0.4 ? -5 * Math.sin(((p - 0.4) / 0.6) * Math.PI) : 0;
      netScaleY = p > 0.4 ? 1 + 0.05 * Math.sin(((p - 0.4) / 0.6) * Math.PI) : 1;
    } else {
      const p = clamp01((dt - 620) / 600);
      ballInFront = false;
      ballX = 312;
      ballY = lerp(258, 266, easeOutCubic(p));
      ballScale = 1;
      ballRotate = -18;
      netSkewX = -2.5 * (1 - p) * Math.cos(p * Math.PI * 2);
      netScaleY = 1 + 0.02 * (1 - p);
    }
  } else if (outcome === 'roll') {
    if (dt < 260) {
      const p = dt / 260;
      ballInFront = true;
      ballX = lerp(308, 350, easeInOutQuad(p));
      ballY = lerp(178, 184, p) - Math.sin(p * Math.PI) * 20;
      ballScale = 0.98;
      ballRotate = -360 - p * 90;
      rimOffsetY = Math.sin(p * Math.PI) * 3;
    } else if (dt < 600) {
      const p = (dt - 260) / 340;
      ballInFront = true;
      ballX = lerp(350, 312, easeInOutQuad(p));
      ballY = 186 - Math.sin(p * Math.PI) * 10;
      ballScale = 0.99;
      ballRotate = -450 + p * 60;
      rimOffsetY = Math.sin(p * Math.PI) * 1.5;
    } else if (dt < 960) {
      const p = (dt - 600) / 360;
      ballInFront = false;
      ballX = 312;
      ballY = lerp(186, 262, p * p);
      ballScale = 1;
      ballRotate = -390 + p * 12;
      netScaleX = 1 + 0.05 * Math.sin(p * Math.PI);
      netScaleY = 1 + 0.04 * Math.sin(p * Math.PI);
    } else {
      const p = clamp01((dt - 960) / 480);
      ballInFront = false;
      ballX = 312;
      ballY = 262;
      ballScale = 1;
      ballRotate = -18;
      netScaleY = 1 + 0.02 * (1 - p);
    }
  } else {
    // Swish (85+): clean through the center with crisp net whip, settles cleanly inside net
    if (dt < 260) {
      const p = dt / 260;
      ballInFront = p < 0.35;
      ballX = lerp(308, 310, easeOutCubic(p));
      ballY = lerp(178, 258, p * 0.45 + p * p * 0.55);
      ballScale = 1;
      ballRotate = -360 - p * 85;
      if (p > 0.38) {
        const np = (p - 0.38) / 0.62;
        netScaleX = 1 + 0.14 * np;
        netScaleY = 1 - 0.1 * np;
      }
    } else {
      const p = clamp01((dt - 260) / 720);
      ballInFront = false;
      ballX = 310;
      ballY = lerp(258, 264, easeOutCubic(p));
      ballScale = 1;
      ballRotate = -18;
      const decay = Math.exp(-p * 4.5);
      netScaleX = 1 + 0.14 * decay * Math.cos(p * Math.PI * 3.5);
      netScaleY = 1 - 0.1 * decay * Math.cos(p * Math.PI * 3.5);
    }
  }

  return {
    ballX,
    ballY,
    ballScale,
    ballRotate,
    ballOpacity,
    ballInFront,
    dimOpacity,
    netScaleX,
    netScaleY,
    netSkewX,
    rimOffsetY,
    shownScore,
    done,
  };
}

function buildNetPaths(): string[] {
  const paths: string[] = [];
  for (let i = 0; i <= 8; i++) {
    const a = 228 + i * 20.5;
    const y = 214 + 17 * Math.sqrt(Math.max(0, 1 - ((a - 310) / 86) ** 2));
    for (const d of [1, -1]) {
      const e = Math.max(246, Math.min(374, 310 + (a - 310) * 0.78 + d * 34));
      paths.push(
        `M${a} ${y}Q${(a + e) / 2 + d * 3} ${y + 50} ${e} ${y + 72}T${310 + (e - 310) * 0.72 + d * -16} 352`
      );
    }
  }
  return paths;
}

const NET_PATHS = buildNetPaths();

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function RimShot({ score, initialDone = false, onDone, children }: RimShotProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const ballGradId = `f24d-ball-${uid}`;
  const glassGradId = `f24d-glass-${uid}`;
  const reduced = useMemo(() => prefersReducedMotion(), []);
  const startDone = initialDone || reduced;

  const [elapsedMs, setElapsedMs] = useState<number>(startDone ? TOTAL_MS : 0);
  const doneCalledRef = useRef(startDone);
  const skippedRef = useRef(startDone);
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

  useLayoutEffect(() => {
    if (typeof window === 'undefined') return;
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [score, startDone]);

  useEffect(() => {
    if (startDone) {
      setElapsedMs(TOTAL_MS);
      if (!initialDone && reduced && !doneCalledRef.current) {
        doneCalledRef.current = true;
        onDoneRef.current?.();
      }
      return;
    }

    doneCalledRef.current = false;
    skippedRef.current = false;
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
  }, [score, startDone, initialDone, reduced]);

  // Allow Enter or Space anywhere to skip while in flight
  useEffect(() => {
    if (startDone) return;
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
  }, [startDone, finishNow]);

  const frame = sampleRimShotFrame(elapsedMs, score);
  const outcome = getRimShotOutcome(score);
  const textStart = outcome === 'miss' ? MISS_COUNT_START : COUNT_START;
  const showScoreNumber = elapsedMs >= textStart || frame.done;
  const caption = getRimShotCaption(score);
  const announcement = frame.done ? getRimShotAnnouncement(score) : '';

  const ballElement = (
    <g
      style={{
        transform: `translate(${frame.ballX}px, ${frame.ballY}px) scale(${frame.ballScale}) rotate(${frame.ballRotate}deg)`,
        opacity: frame.ballOpacity,
      }}
    >
      <circle r={52} fill={`url(#${ballGradId})`} />
      <path
        d="M-52 0Q0-14 52 0M0-52Q14 0 0 52M-38-36Q-8 0-38 36M38-36Q8 0 38 36"
        stroke="#2A170C"
        strokeWidth={3.4}
        fill="none"
      />
    </g>
  );

  return (
    <div className={`f24d-shot-stage f24d-rimshot${frame.done ? ' is-done' : ''}`}>
      <div className="f24d-shot-bg" aria-hidden="true" />
      {frame.dimOpacity > 0 && (
        <div
          className="f24d-shot-dim"
          aria-hidden="true"
          style={{ opacity: frame.dimOpacity }}
        />
      )}

      {/* Large close-up backboard, rim, and woven net — no box around it */}
      <svg
        className="f24d-hoop"
        viewBox="0 0 620 420"
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <radialGradient id={ballGradId} cx="38%" cy="30%">
            <stop offset="0%" stopColor="#CF8A52" />
            <stop offset="100%" stopColor="#7A4423" />
          </radialGradient>
          <linearGradient id={glassGradId} x2="0" y2="1">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity={0.34} />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity={0.12} />
          </linearGradient>
        </defs>

        {/* Glass backboard & shooter's square */}
        <rect
          x={110}
          y={-60}
          width={400}
          height={268}
          rx={6}
          fill={`url(#${glassGradId})`}
          stroke="#F5F1EA"
          strokeWidth={7}
        />
        <rect
          x={235}
          y={54}
          width={150}
          height={116}
          fill="none"
          stroke="#F5F1EA"
          strokeWidth={7}
        />

        {/* Back rim */}
        <g style={{ transform: `translateY(${frame.rimOffsetY}px)` }}>
          <ellipse cx={310} cy={214} rx={86} ry={20} fill="none" stroke="#8E2A1B" strokeWidth={9} />
        </g>

        {/* Ball inside the net (on make) */}
        {!frame.ballInFront && ballElement}

        {/* Woven front net */}
        <g
          stroke="#F8F3E8"
          strokeWidth={3.6}
          fill="none"
          strokeLinecap="round"
          style={{
            transformOrigin: '310px 214px',
            transform: `translateY(${frame.rimOffsetY}px) skewX(${frame.netSkewX}deg) scale(${frame.netScaleX}, ${frame.netScaleY})`,
          }}
        >
          {NET_PATHS.map((d, i) => (
            <path key={i} d={d} />
          ))}
        </g>

        {/* Front rim arc */}
        <g style={{ transform: `translateY(${frame.rimOffsetY}px)` }}>
          <path
            d="M224 214A86 20 0 0 0 396 214"
            fill="none"
            stroke="#C4432B"
            strokeWidth={10}
            strokeLinecap="round"
          />
        </g>

        {/* Ball in flight or bouncing off front rim */}
        {frame.ballInFront && ballElement}
      </svg>

      {/* Content area beside hoop on desktop, underneath hoop on phone */}
      <div className="f24d-shot-wrap">
        <div className="f24d-shot-in">
          {showScoreNumber ? (
            <>
              <div className="f24d-shot-caption">{caption}</div>
              <div className="f24d-shot-num f24d-score-num" data-outcome={outcome}>
                {frame.shownScore}
              </div>
              {frame.done && children}
            </>
          ) : (
            <div className="f24d-shot-skip">Tap or press Space to skip</div>
          )}
        </div>
      </div>

      {/* Transparent skip overlay only while shot is in flight — never covers result buttons */}
      {!frame.done && (
        <button
          type="button"
          className="f24d-shot-skip-layer"
          aria-label="Shot in flight. Tap or press Space to skip to score."
          onClick={finishNow}
        />
      )}

      {/* Screen reader single-line announcement after the shot ends */}
      <span className="sr-only" role="status" aria-live="polite">
        {announcement}
      </span>
    </div>
  );
}
