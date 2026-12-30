import { useEffect, useRef, useState } from 'react';

export type ShotEventKind =
  | 'star'
  | 'solid'
  | 'deep-cut'
  | 'mythic'
  | 'timeout'
  | 'skip'
  | 'invalid';

export interface ShotEvent {
  nonce: number;
  kind: ShotEventKind;
  buzzerBeater?: boolean;
}

interface ShotclockBackboardProps {
  secondsLeft: number;
  maxSeconds?: number;
  phase: 'live' | 'review' | 'idle';
  shotEvent?: ShotEvent | null;
  compact?: boolean;
}

interface AnimState {
  ballVisible: boolean;
  ballX: number;
  ballY: number;
  ballScale: number;
  ballRot: number;
  ballOpacity: number;
  trail: string;
  netDispY: number;
  netSwayX: number;
  netFlare: number;
  recoilX: number;
  recoilY: number;
  ledRedPulse: number;
  ledOrangePulse: number;
  ledGoldPulse: number;
  rimFlash: number;
  forceRedFrame: boolean;
}

const RIM_CX = 406;
const RIM_CY = 63;
const RIM_RX = 18;
const RIM_RY = 3.8;
const NET_H = 26;

const BASE_ANIM: AnimState = {
  ballVisible: false,
  ballX: -40,
  ballY: 60,
  ballScale: 1,
  ballRot: 0,
  ballOpacity: 0,
  trail: '',
  netDispY: 0,
  netSwayX: 0,
  netFlare: 0,
  recoilX: 0,
  recoilY: 0,
  ledRedPulse: 0,
  ledOrangePulse: 0,
  ledGoldPulse: 0,
  rimFlash: 0,
  forceRedFrame: false,
};

function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}

function quadBezier(p0: number, p1: number, p2: number, t: number) {
  const m = 1 - t;
  return m * m * p0 + 2 * m * t * p1 + t * t * p2;
}

function cubicBezier(p0: number, p1: number, p2: number, p3: number, t: number) {
  const m = 1 - t;
  return m * m * m * p0 + 3 * m * m * t * p1 + 3 * m * t * t * p2 + t * t * t * p3;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function buildNetPaths(dispY: number, swayX: number, flare: number) {
  const topLeft = RIM_CX - RIM_RX + 2;
  const topRight = RIM_CX + RIM_RX - 2;
  const topW = topRight - topLeft;
  const midY = RIM_CY + 13 + dispY * 0.65;
  const botY = RIM_CY + NET_H + dispY;
  const midHalf = RIM_RX * 0.66 + flare * 0.72;
  const botHalf = RIM_RX * 0.5 + flare * 0.95;

  const topPts = [0, 0.2, 0.4, 0.6, 0.8, 1].map((u) => ({
    x: topLeft + topW * u,
    y: RIM_CY + (u === 0 || u === 1 ? 1.5 : 3.2),
  }));
  const midPts = [0, 0.2, 0.4, 0.6, 0.8, 1].map((u) => ({
    x: RIM_CX - midHalf + midHalf * 2 * u + swayX * 0.48,
    y: midY,
  }));
  const botPts = [0, 0.2, 0.4, 0.6, 0.8, 1].map((u) => ({
    x: RIM_CX - botHalf + botHalf * 2 * u + swayX,
    y: botY,
  }));

  const strands: string[] = [];
  for (let i = 0; i < 6; i++) {
    const t = topPts[i];
    const m = midPts[i];
    const b = botPts[i];
    const c1x = t.x + (m.x - t.x) * 0.65 + (i < 3 ? -flare * 0.22 : flare * 0.22);
    const c1y = t.y + (m.y - t.y) * 0.55;
    strands.push(`M${t.x.toFixed(1)} ${t.y.toFixed(1)} C${c1x.toFixed(1)} ${c1y.toFixed(1)} ${m.x.toFixed(1)} ${m.y.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`);
  }

  // Diagonal diamond lattice strands
  for (let i = 0; i < 5; i++) {
    const t0 = topPts[i];
    const t1 = topPts[i + 1];
    const m0 = midPts[i];
    const m1 = midPts[i + 1];
    const b0 = botPts[i];
    const b1 = botPts[i + 1];
    strands.push(
      `M${t0.x.toFixed(1)} ${t0.y.toFixed(1)} L${m1.x.toFixed(1)} ${m1.y.toFixed(1)} L${b0.x.toFixed(1)} ${b0.y.toFixed(1)}`,
      `M${t1.x.toFixed(1)} ${t1.y.toFixed(1)} L${m0.x.toFixed(1)} ${m0.y.toFixed(1)} L${b1.x.toFixed(1)} ${b1.y.toFixed(1)}`
    );
  }

  // Lower horizontal tension ring
  strands.push(
    `M${botPts[0].x.toFixed(1)} ${botPts[0].y.toFixed(1)} Q${(RIM_CX + swayX).toFixed(1)} ${(botY + 2 + dispY * 0.15).toFixed(1)} ${botPts[5].x.toFixed(1)} ${botPts[5].y.toFixed(1)}`
  );

  return strands.join(' ');
}

interface ShotSpec {
  duration: number;
  startX: number;
  startY: number;
  ctrl1X: number;
  ctrl1Y: number;
  ctrl2X: number;
  ctrl2Y: number;
  impactT: number;
  isMake: boolean;
  isTimeout: boolean;
  hangApex: boolean;
  netImpulseY: number;
  netImpulseX: number;
  netImpulseFlare: number;
  recoilMag: number;
  goldFlash: boolean;
  orangeFlash: boolean;
}

function getShotSpec(kind: ShotEventKind): ShotSpec | null {
  switch (kind) {
    case 'star':
      return {
        duration: 460,
        startX: 300,
        startY: 74,
        ctrl1X: 332,
        ctrl1Y: 22,
        ctrl2X: 386,
        ctrl2Y: 16,
        impactT: 0.72,
        isMake: true,
        isTimeout: false,
        hangApex: false,
        netImpulseY: 5.5,
        netImpulseX: 3.0,
        netImpulseFlare: 4.5,
        recoilMag: 0,
        goldFlash: false,
        orangeFlash: false,
      };
    case 'solid':
      return {
        duration: 520,
        startX: 205,
        startY: 84,
        ctrl1X: 274,
        ctrl1Y: 8,
        ctrl2X: 374,
        ctrl2Y: 8,
        impactT: 0.72,
        isMake: true,
        isTimeout: false,
        hangApex: false,
        netImpulseY: 7.5,
        netImpulseX: 4.8,
        netImpulseFlare: 6.5,
        recoilMag: 0.6,
        goldFlash: false,
        orangeFlash: false,
      };
    case 'deep-cut':
      return {
        duration: 580,
        startX: 90,
        startY: 88,
        ctrl1X: 196,
        ctrl1Y: -18,
        ctrl2X: 360,
        ctrl2Y: -12,
        impactT: 0.73,
        isMake: true,
        isTimeout: false,
        hangApex: false,
        netImpulseY: -2.0, // brief snap/pop before downward ripple handled in impulse
        netImpulseX: 6.6,
        netImpulseFlare: 9.2,
        recoilMag: 1.1,
        goldFlash: false,
        orangeFlash: true,
      };
    case 'mythic':
      return {
        duration: 650,
        startX: -12,
        startY: 96,
        ctrl1X: 140,
        ctrl1Y: -36,
        ctrl2X: 356,
        ctrl2Y: -28,
        impactT: 0.76,
        isMake: true,
        isTimeout: false,
        hangApex: true,
        netImpulseY: -4.2,
        netImpulseX: 8.4,
        netImpulseFlare: 11.5,
        recoilMag: 2.1,
        goldFlash: true,
        orangeFlash: false,
      };
    case 'timeout':
      return {
        duration: 430,
        startX: 145,
        startY: 90,
        ctrl1X: 224,
        ctrl1Y: 22,
        ctrl2X: 334,
        ctrl2Y: 16,
        impactT: 0.6,
        isMake: false,
        isTimeout: true,
        hangApex: false,
        netImpulseY: 1.8,
        netImpulseX: -2.2,
        netImpulseFlare: 1.5,
        recoilMag: 1.6,
        goldFlash: false,
        orangeFlash: false,
      };
    default:
      return null;
  }
}

export function ShotclockBackboard({
  secondsLeft,
  maxSeconds = 25,
  phase,
  shotEvent,
  compact = false,
}: ShotclockBackboardProps) {
  const [anim, setAnim] = useState<AnimState>(BASE_ANIM);
  const rafRef = useRef<number | null>(null);
  const lastNonceRef = useRef<number>(0);

  const clampedSec = Math.max(0, Math.ceil(secondsLeft));
  const pct = clamp((Math.max(0, secondsLeft) / Math.max(1, maxSeconds)) * 100, 0, 100);
  const isUrgent = phase === 'live' && clampedSec <= 5 && clampedSec > 0;
  const isExpired = clampedSec <= 0 || shotEvent?.kind === 'timeout';

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!shotEvent) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      setAnim(BASE_ANIM);
      return;
    }
    if (shotEvent.nonce === lastNonceRef.current) return;
    lastNonceRef.current = shotEvent.nonce;

    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    const reduced = prefersReducedMotion();
    if (reduced) {
      setAnim({
        ...BASE_ANIM,
        forceRedFrame: shotEvent.kind === 'timeout' || shotEvent.kind === 'skip' || Boolean(shotEvent.buzzerBeater),
        ledRedPulse: shotEvent.kind === 'timeout' ? 1 : shotEvent.kind === 'skip' ? 0.55 : shotEvent.buzzerBeater ? 0.9 : 0,
        ledOrangePulse: shotEvent.kind === 'deep-cut' ? 0.9 : 0,
        ledGoldPulse: shotEvent.kind === 'mythic' ? 1 : 0,
        rimFlash: shotEvent.kind === 'deep-cut' || shotEvent.kind === 'mythic' ? 0.8 : 0,
      });
      return;
    }

    const kind = shotEvent.kind;
    if (kind === 'skip') {
      const start = performance.now();
      const dur = 380;
      const step = (now: number) => {
        const t = clamp((now - start) / dur, 0, 1);
        const env = t < 0.2 ? t / 0.2 : Math.max(0.32, 1 - (t - 0.2) * 0.85);
        setAnim({ ...BASE_ANIM, ledRedPulse: env * 0.65, forceRedFrame: true });
        if (t < 1) rafRef.current = requestAnimationFrame(step);
        else rafRef.current = null;
      };
      rafRef.current = requestAnimationFrame(step);
      return;
    }

    if (kind === 'invalid') {
      const start = performance.now();
      const dur = 240;
      const step = (now: number) => {
        const t = clamp((now - start) / dur, 0, 1);
        const damp = 1 - t;
        setAnim({
          ...BASE_ANIM,
          recoilX: Math.sin(t * Math.PI * 6) * 1.5 * damp,
          recoilY: Math.cos(t * Math.PI * 4) * 0.5 * damp,
          netSwayX: Math.sin(t * Math.PI * 5) * 2.2 * damp,
          rimFlash: damp * 0.35,
        });
        if (t < 1) rafRef.current = requestAnimationFrame(step);
        else {
          setAnim(BASE_ANIM);
          rafRef.current = null;
        }
      };
      rafRef.current = requestAnimationFrame(step);
      return;
    }

    const spec = getShotSpec(kind);
    if (!spec) return;

    const start = performance.now();
    let prevTime = start;
    let netY = 0;
    let velY = 0;
    let netX = 0;
    let velX = 0;
    let netFlare = 0;
    let velFlare = 0;
    let impacted = false;
    const trailPts: string[] = [];

    const step = (now: number) => {
      const dt = clamp((now - prevTime) / 1000, 0.001, 0.04);
      prevTime = now;
      const elapsed = now - start;
      const rawT = elapsed / spec.duration;
      const flightT = clamp(rawT, 0, 1);

      let u = flightT;
      if (spec.hangApex) {
        // Subtle ~120ms apex hang-time easing for Mythic rainbow shots
        u =
          flightT < 0.35
            ? (flightT / 0.35) * 0.42
            : flightT < 0.55
            ? 0.42 + ((flightT - 0.35) / 0.2) * 0.14
            : 0.56 + ((flightT - 0.55) / 0.45) * 0.44;
      }

      let bx = spec.startX;
      let by = spec.startY;
      let bScale = 1;
      let bOpacity = 1;
      let bRot = flightT * 620;

      if (flightT < spec.impactT) {
        const arcT = u / spec.impactT;
        const tC = clamp(arcT, 0, 1);
        const targetX = spec.isMake ? RIM_CX : RIM_CX - 17;
        const targetY = spec.isMake ? RIM_CY - 2 : RIM_CY - 3;
        bx = cubicBezier(spec.startX, spec.ctrl1X, spec.ctrl2X, targetX, tC);
        by = cubicBezier(spec.startY, spec.ctrl1Y, spec.ctrl2Y, targetY, tC);
        bScale = 1 - 0.12 * Math.sin(tC * Math.PI);
        if (elapsed % 14 < 16 || trailPts.length < 2) {
          trailPts.push(`${bx.toFixed(1)},${by.toFixed(1)}`);
          if (trailPts.length > 14) trailPts.shift();
        }
      } else {
        if (!impacted) {
          impacted = true;
          velY = spec.isMake ? (kind === 'mythic' ? -98 : kind === 'deep-cut' ? -58 : 74) : 22;
          velX = spec.netImpulseX * 14;
          velFlare = spec.netImpulseFlare * 11;
          netY = spec.isMake && kind === 'star' ? 2 : 0;
        }
        const postT = clamp((flightT - spec.impactT) / (1 - spec.impactT), 0, 1);
        if (spec.isMake) {
          // Ball drops cleanly through rim and net mesh
          bx = RIM_CX + Math.sin(postT * Math.PI) * 1.6;
          by = RIM_CY - 2 + postT * 42;
          bScale = 0.96 - postT * 0.12;
          bOpacity = 1 - Math.max(0, (postT - 0.45) / 0.55);
        } else {
          // Soft front-iron clank deflection away to the left
          bx = quadBezier(RIM_CX - 17, RIM_CX - 46, RIM_CX - 76, postT);
          by = quadBezier(RIM_CY - 3, RIM_CY - 24, RIM_CY + 34, postT);
          bRot = spec.impactT * 620 - postT * 260;
          bOpacity = 1 - Math.max(0, (postT - 0.55) / 0.45);
        }
      }

      // Spring-damper physics for nylon net
      const k = kind === 'mythic' ? 190 : 145;
      const c = kind === 'mythic' ? 10.5 : 11.5;
      velY += (-k * netY - c * velY) * dt;
      netY += velY * dt;
      velX += (-125 * netX - 10 * velX) * dt;
      netX += velX * dt;
      velFlare += (-150 * netFlare - 11.5 * velFlare) * dt;
      netFlare += velFlare * dt;

      // Recoil on stanchion after rim/net impact
      let recoilX = 0;
      let recoilY = 0;
      if (impacted && spec.recoilMag > 0) {
        const sinceImpact = clamp((elapsed - spec.duration * spec.impactT) / 360, 0, 1);
        const rEnv = 1 - sinceImpact;
        recoilX = Math.sin(sinceImpact * Math.PI * 5) * spec.recoilMag * rEnv;
        recoilY = Math.sin(sinceImpact * Math.PI * 3) * (spec.recoilMag * 0.35) * rEnv;
      }

      // LED perimeter flash envelopes
      const sinceImpactMs = Math.max(0, elapsed - spec.duration * spec.impactT);
      const hitGlow = impacted ? Math.exp(-sinceImpactMs / 320) : 0;
      const redBuzzer =
        spec.isTimeout
          ? 1
          : shotEvent.buzzerBeater && flightT >= 0.32
          ? 0.92
          : 0;
      const orangeGlow = spec.orangeFlash ? hitGlow : 0;
      const goldGlow = spec.goldFlash ? Math.min(1, hitGlow * 1.15) : 0;
      const rimFlash = impacted ? hitGlow * (kind === 'mythic' ? 1 : kind === 'deep-cut' ? 0.85 : 0.4) : 0;

      const settled =
        elapsed > spec.duration + 580 &&
        Math.abs(netY) < 0.08 &&
        Math.abs(netX) < 0.08 &&
        Math.abs(netFlare) < 0.08;

      setAnim({
        ballVisible: rawT < 1 && bOpacity > 0.02,
        ballX: bx,
        ballY: by,
        ballScale: bScale,
        ballRot: bRot,
        ballOpacity: bOpacity,
        trail: trailPts.length > 1 ? `M${trailPts.join(' L')}` : '',
        netDispY: netY,
        netSwayX: netX,
        netFlare,
        recoilX,
        recoilY,
        ledRedPulse: redBuzzer,
        ledOrangePulse: orangeGlow,
        ledGoldPulse: goldGlow,
        rimFlash,
        forceRedFrame: spec.isTimeout || Boolean(shotEvent.buzzerBeater && flightT >= 0.32),
      });

      if (!settled && elapsed < spec.duration + 850) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        setAnim((prev) => ({
          ...BASE_ANIM,
          forceRedFrame: spec.isTimeout,
          ledRedPulse: spec.isTimeout ? 0.95 : 0,
        }));
        rafRef.current = null;
      }
    };

    rafRef.current = requestAnimationFrame(step);
  }, [shotEvent]);

  const showRedFrame = isExpired || anim.forceRedFrame || anim.ledRedPulse > 0.02;
  const showGoldFrame = anim.ledGoldPulse > 0.02;
  const showOrangeFrame = anim.ledOrangePulse > 0.02;
  const clockColor = isUrgent || isExpired || anim.forceRedFrame ? 'var(--accent-led-red)' : 'var(--accent-gold)';
  const displayDigits = String(clampedSec).padStart(2, '0');
  const netPath = buildNetPaths(anim.netDispY, anim.netSwayX, anim.netFlare);

  const stageClass = [
    'eb-bb-stage',
    compact ? 'is-compact' : '',
    isUrgent ? 'is-urgent' : '',
    isExpired ? 'is-expired' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className={stageClass}
      role="img"
      aria-label={isExpired ? 'Shot clock expired, 00 seconds remaining' : `${displayDigits} seconds remaining`}
    >
      <svg
        className="eb-bb-svg"
        viewBox="0 0 560 112"
        preserveAspectRatio="xMidYMid meet"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="eb-glass-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--text-primary)" stopOpacity="0.14" />
            <stop offset="48%" stopColor="var(--text-primary)" stopOpacity="0.04" />
            <stop offset="100%" stopColor="var(--text-primary)" stopOpacity="0.11" />
          </linearGradient>
          <linearGradient id="eb-ball-grad" x1="0.25" y1="0.2" x2="0.85" y2="0.9">
            <stop offset="0%" stopColor="#F4733B" />
            <stop offset="60%" stopColor="#E85D22" />
            <stop offset="100%" stopColor="#9A3412" />
          </linearGradient>
        </defs>

        {/* Subtle arena horizon + distance ticks */}
        <line x1="16" y1="100" x2="544" y2="100" className="eb-bb-floor" strokeWidth="1.2" />
        {[88, 198, 304].map((tx) => (
          <line key={tx} x1={tx} y1="96" x2={tx} y2="104" className="eb-bb-tick" strokeWidth="1.2" />
        ))}
        <text x="88" y="93" className="eb-bb-dist" textAnchor="middle">3PT</text>
        <text x="198" y="93" className="eb-bb-dist" textAnchor="middle">MID</text>
        <text x="304" y="93" className="eb-bb-dist" textAnchor="middle">PAINT</text>

        {/* Backboard + stanchion rig */}
        <g transform={`translate(${anim.recoilX.toFixed(2)} ${anim.recoilY.toFixed(2)})`}>
          {/* Stanchion boom arm from right edge */}
          <path d="M446 46 L552 38 L552 54 L446 58 Z" className="eb-bb-stanchion" />
          <path d="M446 66 L526 52 L526 60 L446 72 Z" className="eb-bb-stanchion-dim" />
          <rect x="441" y="45" width="7" height="26" rx="1.5" className="eb-bb-stanchion" />

          {/* Mounted LED Shot-Clock Box */}
          <rect x="394" y="3" width="60" height="24" rx="4" className="eb-bb-clock-box" strokeWidth="1.4" />
          <text
            x="424"
            y="20.5"
            textAnchor="middle"
            className={`eb-bb-clock-digits${isUrgent ? ' is-urgent' : ''}`}
            style={{ fill: clockColor }}
          >
            {displayDigits}
          </text>
          {/* Strut connecting clock box to backboard top */}
          <rect x="421" y="27" width="6" height="6" className="eb-bb-stanchion" />

          {/* Tempered glass backboard (3/4 broadcast angle) */}
          <polygon
            points="406,33 444,29 444,81 406,77"
            className="eb-bb-glass"
            strokeWidth="1.8"
          />
          <polygon points="406,33 444,29 444,81 406,77" fill="url(#eb-glass-grad)" />
          {/* Diagonal glass specular reflection */}
          <polygon points="413,32 426,31 416,78 408,77" fill="var(--text-primary)" opacity="0.065" />

          {/* Shooter's inner square */}
          <polygon
            points="417,52 435,51 435,66 417,65"
            fill="none"
            className="eb-bb-square"
            strokeWidth="1.4"
          />

          {/* Perimeter LED strip (Red for <=5s/timeout/buzzer/skip, Gold for mythic, Orange for deep-cut) */}
          {(isUrgent || showRedFrame) && (
            <polygon
              points="406,33 444,29 444,81 406,77"
              className={`eb-bb-led-red${isUrgent && !isExpired ? ' is-pulse' : ''}`}
              style={{ opacity: isExpired ? 1 : anim.ledRedPulse > 0 ? anim.ledRedPulse : undefined }}
              strokeWidth={isExpired || anim.ledRedPulse > 0.7 ? '3.4' : '2.6'}
            />
          )}
          {showOrangeFrame && (
            <polygon
              points="406,33 444,29 444,81 406,77"
              className="eb-bb-led-orange"
              style={{ opacity: anim.ledOrangePulse }}
              strokeWidth="3.2"
            />
          )}
          {showGoldFrame && (
            <polygon
              points="406,33 444,29 444,81 406,77"
              className="eb-bb-led-gold"
              style={{ opacity: anim.ledGoldPulse }}
              strokeWidth="3.6"
            />
          )}

          {/* Rim bracket + back half of Hardwood Orange iron */}
          <rect x="421" y="61" width="9" height="4.5" rx="1" className="eb-bb-rim-bracket" />
          <path
            d={`M${RIM_CX - RIM_RX} ${RIM_CY} A${RIM_RX} ${RIM_RY} 0 0 1 ${RIM_CX + RIM_RX} ${RIM_CY}`}
            fill="none"
            stroke={anim.rimFlash > 0.15 ? 'var(--accent-gold)' : 'var(--accent-court)'}
            strokeWidth="3"
            strokeLinecap="round"
            opacity="0.88"
          />

          {/* Ball arc trail & ball when passing behind front iron / through net */}
          {anim.ballVisible && anim.trail && (
            <path
              d={anim.trail}
              fill="none"
              stroke={showGoldFrame ? 'var(--accent-gold)' : 'var(--accent-court)'}
              strokeWidth="2"
              strokeLinecap="round"
              strokeOpacity={clamp(anim.ballOpacity * 0.34, 0, 0.36)}
              strokeDasharray="4 4"
            />
          )}

          {anim.ballVisible && (
            <g
              transform={`translate(${anim.ballX.toFixed(1)} ${anim.ballY.toFixed(1)}) scale(${anim.ballScale.toFixed(2)}) rotate(${anim.ballRot.toFixed(1)})`}
              opacity={anim.ballOpacity}
            >
              <circle r="7.4" fill="url(#eb-ball-grad)" stroke="#0E1015" strokeWidth="1" />
              <line x1="-7.2" y1="0" x2="7.2" y2="0" stroke="#0E1015" strokeWidth="0.9" opacity="0.65" />
              <path d="M0 -7.2 C2.8 -3 2.8 3 0 7.2" fill="none" stroke="#0E1015" strokeWidth="0.9" opacity="0.65" />
            </g>
          )}

          {/* Physics-spring nylon net */}
          <path d={netPath} fill="none" className="eb-bb-net" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round" />

          {/* Front half of Hardwood Orange iron (drawn over ball drop-through) */}
          <path
            d={`M${RIM_CX - RIM_RX} ${RIM_CY} A${RIM_RX} ${RIM_RY} 0 0 0 ${RIM_CX + RIM_RX} ${RIM_CY}`}
            fill="none"
            stroke={anim.rimFlash > 0.25 && showGoldFrame ? 'var(--accent-gold)' : 'var(--accent-court)'}
            strokeWidth="3.4"
            strokeLinecap="round"
          />
        </g>

        {/* Bottom countdown rail */}
        <rect x="16" y="106" width="528" height="3" rx="1.5" className="eb-bb-rail-track" />
        <rect
          x="16"
          y="106"
          width={`${(528 * pct) / 100}`}
          height="3"
          rx="1.5"
          className="eb-bb-rail-fill"
          style={{
            fill: isUrgent || isExpired ? 'var(--accent-led-red)' : 'var(--accent-court)',
          }}
        />
      </svg>
    </div>
  );
}
