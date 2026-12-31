import { useEffect, useRef } from 'react';
import { sfx } from '../utils/sound';

export type ShotEventKind =
  | 'common'
  | 'solid'
  | 'deep-cut'
  | 'mythic'
  | 'wrong'
  | 'timeout'
  | 'skip'
  | 'invalid';

export interface ShotEvent {
  nonce: number;
  kind: ShotEventKind;
  buzzerBeater?: boolean;
  quick?: boolean;
}

export interface TierFlashEvent {
  nonce: number;
  tier: 'deep-cut' | 'mythic';
}

export interface ShotclockBackboardProps {
  secondsLeft: number;
  maxSeconds?: number;
  deadlineMs?: number | null;
  paused?: boolean;
  phase: 'live' | 'review' | 'idle';
  shotEvent?: ShotEvent | null;
  shooterName?: string | null;
  tierFlash?: TierFlashEvent | null;
  onShotResolve?: (nonce: number) => void;
  onRimImpact?: (strength: 'soft' | 'hard') => void;
  onSkipFlight?: () => void;
  compact?: boolean;
  speedScale?: number;
}

// Tight close-up broadcast rim camera coordinate space
const LW = 440;
const LH = 172;
const RIM_CX = 284;
const RIM_CY = 96;
const RIM_RX = 34;
const RIM_RY = 7.4;
const NET_ROWS = 4;
const NET_COLS = 7;
const NET_LEN = 46;
const GRAVITY = 560;
const BALL_R = 13.4;

interface ThemeColors {
  bg: string;
  card: string;
  border: string;
  borderStrong: string;
  textPrimary: string;
  textSecondary: string;
  textTertiary: string;
  court: string;
  gold: string;
  red: string;
  isLight: boolean;
}

function readTheme(): ThemeColors {
  if (typeof window === 'undefined') {
    return {
      bg: '#0A0C10',
      card: '#161922',
      border: '#272C3A',
      borderStrong: '#343B4D',
      textPrimary: '#F0F2F5',
      textSecondary: '#9BA3B0',
      textTertiary: '#788292',
      court: '#E85D22',
      gold: '#E5A93C',
      red: '#EF4444',
      isLight: false,
    };
  }
  const s = getComputedStyle(document.documentElement);
  const get = (name: string, fb: string) => s.getPropertyValue(name).trim() || fb;
  return {
    bg: get('--surface-input', '#0A0C10'),
    card: get('--surface-card', '#161922'),
    border: get('--border-subtle', '#272C3A'),
    borderStrong: get('--border-strong', '#343B4D'),
    textPrimary: get('--text-primary', '#F0F2F5'),
    textSecondary: get('--text-secondary', '#9BA3B0'),
    textTertiary: get('--text-tertiary', '#788292'),
    court: get('--accent-court', '#E85D22'),
    gold: get('--accent-gold', '#E5A93C'),
    red: get('--accent-led-red', '#EF4444'),
    isLight: document.documentElement.getAttribute('data-theme') === 'light',
  };
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
  }
  return hex;
}

function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}

function seededRand(seed: number) {
  let x = (seed * 1664525 + 1013904223) >>> 0;
  return () => {
    x = (x * 1664525 + 1013904223) >>> 0;
    return x / 4294967296;
  };
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// 7-segment LED digits with dim ghost 88 backing
const SEG_MAP: Record<string, string> = {
  '0': 'abcdef',
  '1': 'bc',
  '2': 'abdeg',
  '3': 'abcdg',
  '4': 'bcfg',
  '5': 'acdfg',
  '6': 'acdefg',
  '7': 'abc',
  '8': 'abcdefg',
  '9': 'abcdfg',
};

function drawSevenSegDigit(
  ctx: CanvasRenderingContext2D,
  ch: string,
  x: number,
  y: number,
  w: number,
  h: number,
  t: number,
  color: string,
  ghostColor: string,
  glowBlur: number
) {
  const lit = SEG_MAP[ch] || '';
  const half = h / 2;
  const g = t * 0.4;
  const segs: Record<string, [number, number, number, number]> = {
    a: [x + g, y, w - g * 2, t],
    b: [x + w - t, y + g, t, half - g * 1.4],
    c: [x + w - t, y + half + g * 0.4, t, half - g * 1.4],
    d: [x + g, y + h - t, w - g * 2, t],
    e: [x, y + half + g * 0.4, t, half - g * 1.4],
    f: [x, y + g, t, half - g * 1.4],
    g: [x + g, y + half - t / 2, w - g * 2, t],
  };
  for (const key of ['a', 'b', 'c', 'd', 'e', 'f', 'g']) {
    const [sx, sy, sw, sh] = segs[key];
    const on = lit.includes(key);
    ctx.save();
    ctx.fillStyle = on ? color : ghostColor;
    if (on && glowBlur > 0) {
      ctx.shadowColor = color;
      ctx.shadowBlur = glowBlur;
    }
    ctx.beginPath();
    ctx.roundRect(sx, sy, Math.max(1, sw), Math.max(1, sh), Math.min(sw, sh) * 0.42);
    ctx.fill();
    ctx.restore();
  }
}

interface NetNode {
  x: number;
  y: number;
  px: number;
  py: number;
  pinned: boolean;
}

interface NetLink {
  a: number;
  b: number;
  len: number;
}

function createNet(): { nodes: NetNode[]; links: NetLink[] } {
  const nodes: NetNode[] = [];
  const links: NetLink[] = [];
  for (let r = 0; r < NET_ROWS; r++) {
    const frac = r / (NET_ROWS - 1);
    const halfW = (RIM_RX - 3) * (1 - frac * 0.44);
    const y = RIM_CY + 3.5 + frac * NET_LEN;
    for (let c = 0; c < NET_COLS; c++) {
      const u = c / (NET_COLS - 1);
      const x = RIM_CX - halfW + halfW * 2 * u;
      nodes.push({ x, y, px: x, py: y, pinned: r === 0 });
    }
  }
  const idx = (r: number, c: number) => r * NET_COLS + c;
  const addLink = (i: number, j: number) => {
    const a = nodes[i];
    const b = nodes[j];
    links.push({ a: i, b: j, len: Math.hypot(b.x - a.x, b.y - a.y) });
  };
  for (let r = 0; r < NET_ROWS; r++) {
    for (let c = 0; c < NET_COLS; c++) {
      if (r < NET_ROWS - 1) addLink(idx(r, c), idx(r + 1, c));
      if (c < NET_COLS - 1 && r > 0) addLink(idx(r, c), idx(r, c + 1));
      if (r < NET_ROWS - 1 && c < NET_COLS - 1) {
        addLink(idx(r, c), idx(r + 1, c + 1));
        addLink(idx(r, c + 1), idx(r + 1, c));
      }
    }
  }
  return { nodes, links };
}

function stepNet(
  net: { nodes: NetNode[]; links: NetLink[] },
  dt: number,
  timeSec: number,
  recoilX: number,
  recoilY: number,
  ball?: { x: number; y: number; vx: number; vy: number; active: boolean; tierBoost: number }
) {
  const { nodes, links } = net;
  const drag = 0.915;
  const gStep = 760 * dt * dt;
  const breeze = Math.sin(timeSec * 1.45) * 32 * dt * dt + Math.sin(timeSec * 2.6) * 12 * dt * dt;

  for (let c = 0; c < NET_COLS; c++) {
    const u = c / (NET_COLS - 1);
    const n = nodes[c];
    n.x = RIM_CX - (RIM_RX - 3) + (RIM_RX - 3) * 2 * u + recoilX;
    n.y = RIM_CY + 3.5 + Math.sin(u * Math.PI) * 3.8 + recoilY;
    n.px = n.x;
    n.py = n.y;
  }

  for (let i = NET_COLS; i < nodes.length; i++) {
    const n = nodes[i];
    const vx = (n.x - n.px) * drag;
    const vy = (n.y - n.py) * drag;
    n.px = n.x;
    n.py = n.y;
    n.x += vx + breeze * (0.28 + Math.floor(i / NET_COLS) * 0.25);
    n.y += vy + gStep;
  }

  if (ball?.active) {
    for (let i = NET_COLS; i < nodes.length; i++) {
      const n = nodes[i];
      const dx = n.x - ball.x;
      const dy = n.y - ball.y;
      const dist = Math.hypot(dx, dy);
      const radius = BALL_R + 7.5;
      if (dist < radius && dist > 0.01) {
        const push = (radius - dist) * 0.68;
        const nx = dx / dist;
        const ny = dy / dist;
        n.x += nx * push + ball.vx * dt * 0.085 * ball.tierBoost;
        n.y += ny * push * 0.42 + ball.vy * dt * 0.055 * ball.tierBoost;
        if (ball.tierBoost >= 1.35 && i >= NET_COLS * 2 && ball.vy > 40) {
          n.y -= 2.4 * ball.tierBoost;
          n.x += nx * 2.0 * ball.tierBoost;
        }
      }
    }
  }

  for (let iter = 0; iter < 4; iter++) {
    for (const l of links) {
      const a = nodes[l.a];
      const b = nodes[l.b];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 0.0001;
      const diff = (d - l.len) / d;
      if (a.pinned && b.pinned) continue;
      if (a.pinned) {
        b.x -= dx * diff;
        b.y -= dy * diff;
      } else if (b.pinned) {
        a.x += dx * diff;
        a.y += dy * diff;
      } else {
        a.x += dx * diff * 0.5;
        a.y += dy * diff * 0.5;
        b.x -= dx * diff * 0.5;
        b.y -= dy * diff * 0.5;
      }
    }
  }
}

function drawNet(
  ctx: CanvasRenderingContext2D,
  net: { nodes: NetNode[] },
  colors: ThemeColors,
  sheenAlpha: number,
  sheenColor: string
) {
  const { nodes } = net;
  const idx = (r: number, c: number) => r * NET_COLS + c;
  ctx.save();
  ctx.strokeStyle = colors.isLight ? 'rgba(55, 65, 81, 0.78)' : 'rgba(226, 232, 240, 0.68)';
  ctx.lineWidth = 1.55;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let c = 0; c < NET_COLS; c++) {
    const p0 = nodes[idx(0, c)];
    const p1 = nodes[idx(1, c)];
    const p2 = nodes[idx(2, c)];
    const p3 = nodes[idx(3, c)];
    ctx.moveTo(p0.x, p0.y);
    ctx.bezierCurveTo(p1.x, p1.y, p2.x, p2.y, p3.x, p3.y);
  }
  for (let r = 0; r < NET_ROWS - 1; r++) {
    for (let c = 0; c < NET_COLS - 1; c++) {
      const a = nodes[idx(r, c)];
      const b = nodes[idx(r, c + 1)];
      const d = nodes[idx(r + 1, c)];
      const e = nodes[idx(r + 1, c + 1)];
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo((a.x + e.x) * 0.5, (a.y + e.y) * 0.5 + 1.5, e.x, e.y);
      ctx.moveTo(b.x, b.y);
      ctx.quadraticCurveTo((b.x + d.x) * 0.5, (b.y + d.y) * 0.5 + 1.5, d.x, d.y);
    }
  }
  ctx.moveTo(nodes[idx(NET_ROWS - 1, 0)].x, nodes[idx(NET_ROWS - 1, 0)].y);
  for (let c = 1; c < NET_COLS; c++) {
    const p = nodes[idx(NET_ROWS - 1, c)];
    ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();

  if (sheenAlpha > 0.04) {
    ctx.globalAlpha = sheenAlpha * 0.7;
    ctx.strokeStyle = sheenColor;
    ctx.lineWidth = 2.0;
    ctx.stroke();
  }
  ctx.restore();
}

interface ActiveShot {
  nonce: number;
  kind: ShotEventKind;
  buzzerBeater: boolean;
  resolved: boolean;
  stage: 'flight' | 'rim-bounce' | 'lip-dip' | 'drop' | 'rim-out' | 'skip-flash' | 'rattle';
  elapsed: number;
  stageDuration: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  scale: number;
  rot: number;
  omega: number;
  g: number;
  bouncesLeft: number;
  totalBounces: number;
  currentSide: 'front' | 'back';
  willBankGlass: boolean;
  isLipOut: boolean;
  tierBoost: number;
  trail: { x: number; y: number; a: number; r: number }[];
  flashKind: 'none' | 'red';
  buzzerLitAt: number;
  totalElapsed: number;
  frozenSec: number;
  shooterName: string | null;
  rng: () => number;
}

function solveBallistic(sx: number, sy: number, tx: number, ty: number, g: number, duration: number) {
  const vx = (tx - sx) / duration;
  const vy = (ty - sy - 0.5 * g * duration * duration) / duration;
  return { vx, vy };
}

function rimSideX(side: 'front' | 'back') {
  return side === 'front' ? RIM_CX - RIM_RX + 6.5 : RIM_CX + RIM_RX - 6.5;
}

function createShot(event: ShotEvent, frozenSec: number, shooterName?: string | null): ActiveShot {
  const rng = seededRand(event.nonce * 7919 + 47);
  // Large foreground entry from lower-left (never gives away make/miss!)
  const sx = 30 + rng() * 80;
  const sy = 142 + rng() * 24;
  const kind = event.kind;

  if (kind === 'skip') {
    return {
      nonce: event.nonce, kind, buzzerBeater: false, resolved: false, stage: 'skip-flash',
      elapsed: 0, stageDuration: 0.34, x: -60, y: 0, vx: 0, vy: 0, scale: 1, rot: 0, omega: 0,
      g: GRAVITY, bouncesLeft: 0, totalBounces: 0, currentSide: 'front', willBankGlass: false,
      isLipOut: false, tierBoost: 0, trail: [], flashKind: 'red', buzzerLitAt: 0, totalElapsed: 0,
      frozenSec, shooterName: null, rng,
    };
  }
  if (kind === 'invalid') {
    return {
      nonce: event.nonce, kind, buzzerBeater: false, resolved: false, stage: 'rattle',
      elapsed: 0, stageDuration: 0.24, x: -60, y: 0, vx: 0, vy: 0, scale: 1, rot: 0, omega: 0,
      g: GRAVITY, bouncesLeft: 0, totalBounces: 0, currentSide: 'front', willBankGlass: false,
      isLipOut: false, tierBoost: 0, trail: [], flashKind: 'none', buzzerLitAt: 99, totalElapsed: 0,
      frozenSec, shooterName: null, rng,
    };
  }

  let stageDuration = 0.72 + rng() * 0.12;
  let g = GRAVITY;
  let totalBounces = 0;
  let willBankGlass = false;
  let isLipOut = false;
  let currentSide: 'front' | 'back' = rng() < 0.5 ? 'front' : 'back';
  let tierBoost = 1.0;

  if (kind === 'common') {
    stageDuration = 0.66 + rng() * 0.1;
    totalBounces = rng() < 0.6 ? 2 : 0;
    willBankGlass = totalBounces === 0 && rng() < 0.55;
    tierBoost = 0.9;
  } else if (kind === 'solid') {
    stageDuration = 0.72 + rng() * 0.1;
    totalBounces = rng() < 0.48 ? 2 : 0;
    tierBoost = 1.15;
  } else if (kind === 'deep-cut') {
    stageDuration = 0.8 + rng() * 0.12;
    g = 600;
    totalBounces = rng() < 0.3 ? (rng() < 0.5 ? 2 : 3) : 0;
    tierBoost = 1.5;
  } else if (kind === 'mythic') {
    stageDuration = 0.88 + rng() * 0.12;
    g = 640;
    totalBounces = rng() < 0.25 ? 3 : 0;
    tierBoost = 1.95;
  } else if (kind === 'wrong') {
    if (event.quick) {
      stageDuration = 0.48 + rng() * 0.06;
      totalBounces = 1;
    } else {
      stageDuration = 0.68 + rng() * 0.1;
      isLipOut = rng() < 0.32;
      totalBounces = isLipOut ? 1 : 2;
    }
    tierBoost = 0.55;
  } else if (kind === 'timeout') {
    stageDuration = 0.56 + rng() * 0.08;
    currentSide = 'front';
    totalBounces = 1;
    tierBoost = 0.45;
  }

  let tx = RIM_CX;
  let ty = RIM_CY - 4;
  if (totalBounces > 0) {
    tx = rimSideX(currentSide);
    ty = RIM_CY - 7;
  } else if (willBankGlass) {
    tx = RIM_CX + 38;
    ty = RIM_CY - 22;
  }

  const { vx, vy } = solveBallistic(sx, sy, tx, ty, g, stageDuration);
  return {
    nonce: event.nonce,
    kind,
    buzzerBeater: Boolean(event.buzzerBeater),
    resolved: false,
    stage: 'flight',
    elapsed: 0,
    stageDuration,
    x: sx,
    y: sy,
    vx,
    vy,
    scale: 1.24,
    rot: rng() * Math.PI * 2,
    omega: -(8.5 + rng() * 4),
    g,
    bouncesLeft: totalBounces,
    totalBounces,
    currentSide,
    willBankGlass,
    isLipOut,
    tierBoost,
    trail: [],
    flashKind: kind === 'timeout' ? 'red' : 'none',
    buzzerLitAt: kind === 'timeout' ? 0 : event.buzzerBeater ? stageDuration * 0.52 : 99,
    totalElapsed: 0,
    frozenSec,
    shooterName: shooterName || null,
    rng,
  };
}

export function ShotclockBackboard({
  secondsLeft,
  maxSeconds = 25,
  deadlineMs = null,
  paused = false,
  phase,
  shotEvent,
  shooterName = null,
  tierFlash = null,
  onShotResolve,
  onRimImpact,
  onSkipFlight,
  compact = false,
  speedScale = 1,
}: ShotclockBackboardProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({ secondsLeft, maxSeconds, deadlineMs, paused, phase, shooterName, onShotResolve, onRimImpact, speedScale });
  propsRef.current = { secondsLeft, maxSeconds, deadlineMs, paused, phase, shooterName, onShotResolve, onRimImpact, speedScale };

  const shotRef = useRef<ActiveShot | null>(null);
  const netRef = useRef(createNet());
  const themeRef = useRef<ThemeColors>(readTheme());
  const lastNonceRef = useRef<number>(0);
  const lastTierFlashRef = useRef<number>(0);
  const lastTickIntRef = useRef<number | null>(null);
  const redBloomRef = useRef(0);
  const goldWashRef = useRef(0);
  const orangeWashRef = useRef(0);
  const recoilRef = useRef({ x: 0, vx: 0, y: 0, vy: 0 });
  const frozenDisplayRef = useRef<number>(secondsLeft);
  const reducedRef = useRef<boolean>(false);

  useEffect(() => {
    const sync = () => { themeRef.current = readTheme(); };
    sync();
    const obs = new MutationObserver(sync);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    reducedRef.current = prefersReducedMotion();
    return () => obs.disconnect();
  }, []);

  // React to Stage-2 rolling rarity tier crossings (70 -> orange, 90 -> gold)
  useEffect(() => {
    if (!tierFlash || tierFlash.nonce === lastTierFlashRef.current) return;
    lastTierFlashRef.current = tierFlash.nonce;
    if (tierFlash.tier === 'mythic') {
      goldWashRef.current = 1.0;
      recoilRef.current.vy = 22;
      recoilRef.current.vx = 14;
    } else {
      orangeWashRef.current = 0.95;
      recoilRef.current.vy = 10;
    }
  }, [tierFlash]);

  useEffect(() => {
    if (!shotEvent) {
      shotRef.current = null;
      goldWashRef.current = 0;
      orangeWashRef.current = 0;
      lastTickIntRef.current = null;
      return;
    }
    if (shotEvent.nonce === lastNonceRef.current) return;
    lastNonceRef.current = shotEvent.nonce;

    const p = propsRef.current;
    const now = performance.now();
    const remSec =
      p.deadlineMs != null && !p.paused
        ? Math.max(0, (p.deadlineMs - now) / 1000)
        : Math.max(0, p.secondsLeft);
    frozenDisplayRef.current = remSec;

    if (reducedRef.current) {
      goldWashRef.current = shotEvent.kind === 'mythic' ? 1 : 0;
      orangeWashRef.current = shotEvent.kind === 'deep-cut' ? 0.9 : 0;
      redBloomRef.current = shotEvent.kind === 'timeout' || shotEvent.kind === 'skip' || shotEvent.buzzerBeater ? 0.95 : 0;
      shotRef.current = null;
      p.onShotResolve?.(shotEvent.nonce);
      return;
    }

    const active = createShot(shotEvent, remSec, p.shooterName);
    shotRef.current = active;
    if (shotEvent.kind === 'invalid') {
      recoilRef.current.vx = 68;
      recoilRef.current.vy = -18;
      p.onRimImpact?.('soft');
      active.resolved = true;
      p.onShotResolve?.(shotEvent.nonce);
    } else if (shotEvent.kind === 'skip') {
      redBloomRef.current = 0.72;
      active.resolved = true;
      p.onShotResolve?.(shotEvent.nonce);
    } else if (shotEvent.kind === 'timeout') {
      redBloomRef.current = 1;
      sfx.buzzer();
    } else {
      sfx.shotRelease();
    }
  }, [shotEvent]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTime = performance.now();
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(1, Math.round(rect.width * dpr));
      const h = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const resolveShot = (shot: ActiveShot) => {
      if (!shot.resolved) {
        shot.resolved = true;
        propsRef.current.onShotResolve?.(shot.nonce);
      }
    };

    const triggerSplash = (shot: ActiveShot) => {
      shot.stage = 'drop';
      shot.elapsed = 0;
      shot.vx *= 0.12;
      shot.vy = Math.max(135, shot.vy * 0.65);
      shot.scale = 1;
      if (shot.kind === 'mythic') {
        goldWashRef.current = 1;
        recoilRef.current.vy = 42;
        recoilRef.current.vx = 28;
        sfx.swish('mythic');
        sfx.crowdPop('mythic');
      } else if (shot.kind === 'deep-cut') {
        orangeWashRef.current = 1;
        recoilRef.current.vy = 24;
        sfx.swish('deep-cut');
        sfx.crowdPop('deep-cut');
      } else if (shot.kind === 'solid') {
        sfx.swish('solid');
      } else {
        sfx.swish('common');
      }
      resolveShot(shot);
    };

    const frame = (now: number) => {
      const p = propsRef.current;
      const dt = clamp((now - lastTime) / 1000, 0.001, 0.04) * clamp(p.speedScale ?? 1, 0.25, 2);
      lastTime = now;
      const c = themeRef.current;
      const shot = shotRef.current;

      let liveSec = Math.max(0, p.secondsLeft);
      if (p.phase === 'live' && !p.paused && p.deadlineMs != null) {
        liveSec = Math.max(0, (p.deadlineMs - now) / 1000);
        frozenDisplayRef.current = liveSec;
      } else if (shot && shot.stage !== 'rattle') {
        liveSec = shot.frozenSec;
      } else if (p.paused || p.phase === 'review') {
        liveSec = frozenDisplayRef.current;
      }

      const displayCeil = Math.ceil(liveSec);
      const isUrgent = p.phase === 'live' && !p.paused && liveSec > 0 && liveSec <= 5.0;
      const isExpired = liveSec <= 0.01 || shot?.kind === 'timeout';

      if (isUrgent && displayCeil >= 1 && displayCeil <= 5 && displayCeil !== lastTickIntRef.current) {
        lastTickIntRef.current = displayCeil;
        redBloomRef.current = 0.88 + (5 - displayCeil) * 0.03;
      } else if (!isUrgent) {
        lastTickIntRef.current = null;
      }

      if (!isExpired && !(shot && shot.buzzerBeater && shot.totalElapsed >= shot.buzzerLitAt)) {
        redBloomRef.current = Math.max(0, redBloomRef.current - dt * 2.15);
      }
      goldWashRef.current = Math.max(0, goldWashRef.current - dt * 1.35);
      orangeWashRef.current = Math.max(0, orangeWashRef.current - dt * 1.8);

      const rec = recoilRef.current;
      rec.vx += (-235 * rec.x - 15.5 * rec.vx) * dt;
      rec.x += rec.vx * dt;
      rec.vy += (-235 * rec.y - 15.5 * rec.vy) * dt;
      rec.y += rec.vy * dt;

      let ballForNet: { x: number; y: number; vx: number; vy: number; active: boolean; tierBoost: number } | undefined;

      if (shot) {
        shot.elapsed += dt;
        shot.totalElapsed += dt;

        if (shot.buzzerBeater && shot.totalElapsed >= shot.buzzerLitAt && shot.flashKind !== 'red') {
          shot.flashKind = 'red';
          redBloomRef.current = 1.0;
          if (!shot.resolved) sfx.buzzer();
        }

        if (shot.stage === 'flight') {
          shot.vy += shot.g * dt;
          shot.x += shot.vx * dt;
          shot.y += shot.vy * dt;
          shot.rot += shot.omega * dt;
          const prog = clamp(shot.elapsed / shot.stageDuration, 0, 1);
          shot.scale = 1.24 - 0.24 * prog;
          shot.trail.push({ x: shot.x, y: shot.y, a: 1, r: BALL_R * shot.scale });
          if (shot.trail.length > 9) shot.trail.shift();

          if (shot.elapsed >= shot.stageDuration) {
            shot.scale = 1;
            if (shot.bouncesLeft > 0) {
              // First Kawhi rim hit!
              const isHard = true;
              sfx.rimBounce(!isHard);
              sfx.crowdHush();
              propsRef.current.onRimImpact?.('hard');
              rec.vx = shot.currentSide === 'front' ? 68 : -62;
              rec.vy = 22;

              shot.bouncesLeft -= 1;
              if (shot.isLipOut && shot.bouncesLeft === 0) {
                // Dip halfway into the cylinder, graze the net, then kick OUT!
                shot.stage = 'lip-dip';
                shot.elapsed = 0;
                shot.stageDuration = 0.26;
                const sol = solveBallistic(shot.x, shot.y, RIM_CX + 4, RIM_CY + 10, 480, shot.stageDuration);
                shot.vx = sol.vx;
                shot.vy = sol.vy;
                shot.g = 480;
                shot.omega = -4;
              } else {
                const nextSide: 'front' | 'back' = shot.currentSide === 'front' ? 'back' : 'front';
                const hasMore = shot.bouncesLeft > 0;
                const isMake = shot.kind !== 'wrong' && shot.kind !== 'timeout';
                const tx = !hasMore && isMake ? RIM_CX : rimSideX(nextSide);
                const ty = !hasMore && isMake ? RIM_CY - 4 : RIM_CY - 7;
                const popDur = 0.36;
                shot.currentSide = nextSide;
                shot.stage = 'rim-bounce';
                shot.elapsed = 0;
                shot.stageDuration = popDur;
                const sol = solveBallistic(shot.x, shot.y, tx, ty, 490, popDur);
                shot.vx = sol.vx;
                shot.vy = sol.vy;
                shot.g = 490;
                shot.omega = nextSide === 'back' ? -5.5 : 5.5;
              }
            } else if (shot.willBankGlass) {
              sfx.rimBounce(true);
              propsRef.current.onRimImpact?.('soft');
              rec.vx = 36;
              shot.stage = 'drop';
              shot.elapsed = 0;
              shot.vx = -96;
              shot.vy = 52;
              shot.g = 540;
              shot.omega = 3.2;
            } else {
              triggerSplash(shot);
            }
          }
        } else if (shot.stage === 'rim-bounce') {
          shot.vy += shot.g * dt;
          shot.x += shot.vx * dt;
          shot.y += shot.vy * dt;
          shot.rot += shot.omega * dt;
          shot.trail.push({ x: shot.x, y: shot.y, a: 0.6, r: BALL_R * 0.96 });
          if (shot.trail.length > 7) shot.trail.shift();

          if (shot.elapsed >= shot.stageDuration) {
            const isMake = shot.kind !== 'wrong' && shot.kind !== 'timeout';
            if (shot.bouncesLeft > 0) {
              sfx.rimBounce(true);
              propsRef.current.onRimImpact?.('soft');
              rec.vx = shot.currentSide === 'front' ? 40 : -36;
              rec.vy = 12;
              shot.bouncesLeft -= 1;
              const nextSide: 'front' | 'back' = shot.currentSide === 'front' ? 'back' : 'front';
              const hasMore = shot.bouncesLeft > 0;
              const tx = !hasMore && isMake ? RIM_CX : rimSideX(nextSide);
              const ty = !hasMore && isMake ? RIM_CY - 4 : RIM_CY - 7;
              const popDur = 0.30;
              shot.currentSide = nextSide;
              shot.elapsed = 0;
              shot.stageDuration = popDur;
              const sol = solveBallistic(shot.x, shot.y, tx, ty, 510, popDur);
              shot.vx = sol.vx;
              shot.vy = sol.vy;
              shot.g = 510;
              shot.omega = nextSide === 'back' ? -4.2 : 4.2;
            } else if (isMake) {
              // Final bounce falls cleanly IN!
              triggerSplash(shot);
            } else {
              // Final bounce kicks OUT off the iron!
              sfx.rimBounce(false);
              propsRef.current.onRimImpact?.('hard');
              rec.vx = shot.currentSide === 'front' ? -52 : 34;
              shot.stage = 'rim-out';
              shot.elapsed = 0;
              shot.vx = shot.currentSide === 'front' ? -(128 + shot.rng() * 44) : -(88 + shot.rng() * 34);
              shot.vy = -(96 + shot.rng() * 28);
              shot.omega = 8.5;
              shot.g = 540;
              resolveShot(shot);
            }
          }
        } else if (shot.stage === 'lip-dip') {
          shot.vy += shot.g * dt;
          shot.x += shot.vx * dt;
          shot.y += shot.vy * dt;
          shot.rot += shot.omega * dt;
          ballForNet = { x: shot.x, y: shot.y, vx: shot.vx, vy: shot.vy, active: true, tierBoost: 0.65 };
          if (shot.elapsed >= shot.stageDuration) {
            // Heartbreaking lip-out: pops back up and away!
            sfx.rimBounce(false);
            propsRef.current.onRimImpact?.('hard');
            rec.vx = -44;
            shot.stage = 'rim-out';
            shot.elapsed = 0;
            shot.vx = -(118 + shot.rng() * 32);
            shot.vy = -(132 + shot.rng() * 22);
            shot.omega = 9.0;
            shot.g = 540;
            resolveShot(shot);
          }
        } else if (shot.stage === 'drop') {
          shot.vy += shot.g * dt;
          shot.x += shot.vx * dt;
          shot.y += shot.vy * dt;
          shot.rot += shot.omega * dt;
          ballForNet = {
            x: shot.x,
            y: shot.y,
            vx: shot.vx,
            vy: shot.vy,
            active: shot.y >= RIM_CY - 8 && shot.y <= RIM_CY + NET_LEN + 16,
            tierBoost: shot.tierBoost,
          };
          if (shot.willBankGlass && shot.y >= RIM_CY - 2 && !shot.resolved) {
            sfx.swish(shot.kind === 'common' ? 'common' : 'solid');
            resolveShot(shot);
          }
          if (shot.y > LH + 50) shotRef.current = null;
        } else if (shot.stage === 'rim-out') {
          shot.vy += shot.g * dt;
          shot.x += shot.vx * dt;
          shot.y += shot.vy * dt;
          shot.rot += shot.omega * dt;
          if (shot.elapsed > 0.78 || shot.y > LH + 60 || shot.x < -60) shotRef.current = null;
        } else if (shot.stage === 'skip-flash' || shot.stage === 'rattle') {
          if (shot.elapsed >= shot.stageDuration) shotRef.current = null;
        }

        for (const tp of shot.trail) tp.a = Math.max(0, tp.a - dt * 4.2);
      }

      stepNet(netRef.current, dt, now / 1000, rec.x, rec.y, ballForNet);

      // ==== RENDER CLOSE-UP STAGE ====
      const w = canvas.width;
      const h = canvas.height;
      const scale = Math.min(w / LW, h / LH);
      const offsetX = (w - LW * scale) / 2;
      const offsetY = (h - LH * scale) / 2;

      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = c.bg;
      ctx.fillRect(0, 0, w, h);

      // Full-bleed depth gradient (no vertical letterbox seam on wide desktop stages!)
      const fullBgGrad = ctx.createLinearGradient(0, 0, 0, h);
      if (c.isLight) {
        fullBgGrad.addColorStop(0, 'rgba(20,23,31,0.035)');
        fullBgGrad.addColorStop(1, 'rgba(20,23,31,0.065)');
      } else {
        fullBgGrad.addColorStop(0, 'rgba(240,242,245,0.04)');
        fullBgGrad.addColorStop(0.55, 'rgba(14,16,21,0)');
        fullBgGrad.addColorStop(1, 'rgba(0,0,0,0.32)');
      }
      ctx.fillStyle = fullBgGrad;
      ctx.fillRect(0, 0, w, h);

      ctx.save();
      ctx.translate(offsetX, offsetY);
      ctx.scale(scale, scale);

      const spotGrad = ctx.createRadialGradient(RIM_CX + 18, 8, 12, RIM_CX + 8, 88, 220);
      spotGrad.addColorStop(0, c.isLight ? 'rgba(217,78,20,0.055)' : 'rgba(240,242,245,0.11)');
      spotGrad.addColorStop(0.55, c.isLight ? 'rgba(217,78,20,0.015)' : 'rgba(229,169,60,0.025)');
      spotGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = spotGrad;
      ctx.fillRect(-offsetX / scale, 0, w / scale, LH);

      // Final-10s arena tension vignette + red LED spill
      const tension = p.phase === 'live' && liveSec < 10 ? clamp((10 - liveSec) / 10, 0, 1) : 0;
      const redAura = Math.max(redBloomRef.current, isExpired ? 0.92 : tension * 0.45);
      if (redAura > 0.02) {
        const vig = ctx.createRadialGradient(RIM_CX + 10, RIM_CY, 55, RIM_CX - 30, RIM_CY, 380);
        vig.addColorStop(0, hexToRgba(c.red, redAura * (c.isLight ? 0.1 : 0.19)));
        vig.addColorStop(0.65, hexToRgba(c.red, redAura * (c.isLight ? 0.035 : 0.075)));
        vig.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = vig;
        ctx.fillRect(-offsetX / scale, 0, w / scale, LH);
      }

      if (goldWashRef.current > 0.02) {
        const gw = ctx.createRadialGradient(RIM_CX + 10, RIM_CY - 8, 12, RIM_CX, RIM_CY, 260);
        gw.addColorStop(0, hexToRgba(c.gold, goldWashRef.current * 0.4));
        gw.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = gw;
        ctx.fillRect(-offsetX / scale, 0, w / scale, LH);
      }
      if (orangeWashRef.current > 0.02) {
        const ow = ctx.createRadialGradient(RIM_CX + 10, RIM_CY - 8, 12, RIM_CX, RIM_CY, 220);
        ow.addColorStop(0, hexToRgba(c.court, orangeWashRef.current * 0.34));
        ow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = ow;
        ctx.fillRect(-offsetX / scale, 0, w / scale, LH);
      }

      // ==== CLOSE-UP BACKBOARD & STANCHION RIG ====
      ctx.save();
      ctx.translate(rec.x, rec.y);

      // Heavy steel stanchion boom arm
      ctx.fillStyle = c.isLight ? '#9CA3AF' : '#262B38';
      ctx.beginPath();
      ctx.moveTo(364, 72);
      ctx.lineTo(LW + 6, 60);
      ctx.lineTo(LW + 6, 86);
      ctx.lineTo(364, 92);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = c.isLight ? '#B6BCC6' : '#1E222E';
      ctx.beginPath();
      ctx.moveTo(364, 102);
      ctx.lineTo(LW + 2, 82);
      ctx.lineTo(LW + 2, 94);
      ctx.lineTo(364, 112);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = c.isLight ? '#6B7280' : '#343B4D';
      ctx.fillRect(356, 68, 11, 46);

      // Strut connecting shot clock box
      ctx.fillStyle = c.isLight ? '#6B7280' : '#2B3140';
      ctx.fillRect(317, 38, 10, 12);

      // Mounted 7-segment LED Shot-Clock Box
      const boxX = 272;
      const boxY = 6;
      const boxW = 98;
      const boxH = 34;
      ctx.fillStyle = c.isLight ? '#14171F' : '#090B0F';
      ctx.strokeStyle = isUrgent || isExpired ? hexToRgba(c.red, 0.78) : '#303749';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, boxW, boxH, 6);
      ctx.fill();
      ctx.stroke();

      const useTenths = (isUrgent || (liveSec < 5.0 && liveSec > 0)) && !isExpired;
      const digitsColor = isUrgent || isExpired || (shot && shot.buzzerBeater && shot.totalElapsed >= shot.buzzerLitAt) ? c.red : c.gold;
      const ghostColor = isUrgent || isExpired ? 'rgba(239,68,68,0.14)' : 'rgba(229,169,60,0.12)';
      const glowBlur = isUrgent || isExpired ? 9 : 6;

      if (useTenths) {
        const clampedT = Math.max(0, liveSec);
        const whole = Math.floor(clampedT);
        const tenth = Math.floor((clampedT - whole) * 10);
        drawSevenSegDigit(ctx, String(whole), boxX + 20, boxY + 5, 20, 24, 3.2, digitsColor, ghostColor, glowBlur);
        ctx.save();
        ctx.fillStyle = digitsColor;
        ctx.shadowColor = digitsColor;
        ctx.shadowBlur = glowBlur;
        ctx.beginPath();
        ctx.arc(boxX + 49, boxY + 26, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        drawSevenSegDigit(ctx, String(tenth), boxX + 58, boxY + 5, 20, 24, 3.2, digitsColor, ghostColor, glowBlur);
      } else {
        const s = String(Math.max(0, Math.ceil(liveSec))).padStart(2, '0');
        drawSevenSegDigit(ctx, s[0], boxX + 22, boxY + 5, 21, 24, 3.4, digitsColor, ghostColor, glowBlur);
        drawSevenSegDigit(ctx, s[1], boxX + 55, boxY + 5, 21, 24, 3.4, digitsColor, ghostColor, glowBlur);
      }

      // Close-up tempered glass backboard
      const gbPts = [
        [286, 48],
        [364, 41],
        [364, 134],
        [286, 127],
      ];
      ctx.beginPath();
      ctx.moveTo(gbPts[0][0], gbPts[0][1]);
      for (let i = 1; i < 4; i++) ctx.lineTo(gbPts[i][0], gbPts[i][1]);
      ctx.closePath();
      const glassGrad = ctx.createLinearGradient(286, 48, 364, 134);
      if (c.isLight) {
        glassGrad.addColorStop(0, 'rgba(255,255,255,0.88)');
        glassGrad.addColorStop(0.5, 'rgba(232,236,244,0.68)');
        glassGrad.addColorStop(1, 'rgba(220,226,236,0.84)');
      } else {
        glassGrad.addColorStop(0, 'rgba(226,232,240,0.16)');
        glassGrad.addColorStop(0.5, 'rgba(30,34,46,0.58)');
        glassGrad.addColorStop(1, 'rgba(226,232,240,0.12)');
      }
      ctx.fillStyle = glassGrad;
      ctx.fill();
      ctx.strokeStyle = c.borderStrong;
      ctx.lineWidth = 2.6;
      ctx.stroke();

      // Diagonal glass sheen
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(298, 47);
      ctx.lineTo(324, 44);
      ctx.lineTo(302, 129);
      ctx.lineTo(290, 128);
      ctx.closePath();
      ctx.fillStyle = c.isLight ? 'rgba(255,255,255,0.48)' : 'rgba(255,255,255,0.065)';
      ctx.fill();
      ctx.restore();

      // Inner shooter's square
      ctx.strokeStyle = hexToRgba(c.court, 0.8);
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(308, 80);
      ctx.lineTo(342, 77);
      ctx.lineTo(342, 104);
      ctx.lineTo(308, 103);
      ctx.closePath();
      ctx.stroke();

      // Glass shadow cast by ball
      if (shot && shot.x > 215 && shot.x < 370) {
        const prox = clamp((shot.x - 215) / 110, 0, 1);
        ctx.save();
        ctx.fillStyle = `rgba(0,0,0,${(prox * 0.26).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(clamp(shot.x + 18, 296, 354), clamp(shot.y + 6, 56, 120), 11, 11.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // LED Perimeter Strip
      const activeRed = isExpired ? 1 : redBloomRef.current;
      const drawLedFrame = (col: string, alpha: number, blur: number, lw: number) => {
        if (alpha <= 0.02) return;
        ctx.save();
        ctx.strokeStyle = col;
        ctx.globalAlpha = clamp(alpha, 0, 1);
        ctx.lineWidth = lw;
        if (!c.isLight) {
          ctx.shadowColor = col;
          ctx.shadowBlur = blur;
        }
        ctx.beginPath();
        ctx.moveTo(gbPts[0][0], gbPts[0][1]);
        for (let i = 1; i < 4; i++) ctx.lineTo(gbPts[i][0], gbPts[i][1]);
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
      };
      if (activeRed > 0.02 && (isExpired || isUrgent || (shot && shot.flashKind === 'red'))) {
        drawLedFrame(c.red, activeRed, 16, isExpired ? 4.4 : 3.4);
      }
      drawLedFrame(c.court, orangeWashRef.current, 16, 4.0);
      drawLedFrame(c.gold, goldWashRef.current, 20, 4.6);

      // Rim mounting bracket + Back half of iron
      ctx.fillStyle = hexToRgba(c.court, 0.88);
      ctx.fillRect(318, RIM_CY - 3.5, 14, 7);
      ctx.strokeStyle = goldWashRef.current > 0.25 ? c.gold : c.court;
      ctx.lineWidth = 4.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.ellipse(RIM_CX, RIM_CY, RIM_RX, RIM_RY, 0, Math.PI, Math.PI * 2);
      ctx.stroke();

      // Ball trail & basketball
      if (shot && shot.stage !== 'skip-flash' && shot.stage !== 'rattle') {
        for (let i = 0; i < shot.trail.length; i++) {
          const tp = shot.trail[i];
          const frac = (i + 1) / shot.trail.length;
          ctx.fillStyle = hexToRgba(goldWashRef.current > 0.2 ? c.gold : c.court, tp.a * frac * 0.2);
          ctx.beginPath();
          ctx.arc(tp.x, tp.y, tp.r * (0.45 + frac * 0.42), 0, Math.PI * 2);
          ctx.fill();
        }

        const ballAlpha =
          shot.stage === 'drop' && shot.y > RIM_CY + NET_LEN
            ? clamp(1 - (shot.y - (RIM_CY + NET_LEN)) / 38, 0, 1)
            : shot.stage === 'rim-out'
            ? clamp(1 - shot.elapsed / 0.7, 0, 1)
            : 1;

        const rNow = BALL_R * shot.scale;
        ctx.save();
        ctx.translate(shot.x, shot.y);
        ctx.rotate(shot.rot);
        ctx.globalAlpha = ballAlpha;
        const bGrad = ctx.createRadialGradient(-rNow * 0.3, -rNow * 0.32, rNow * 0.16, 0, 0, rNow);
        bGrad.addColorStop(0, '#FB923C');
        bGrad.addColorStop(0.55, '#E85D22');
        bGrad.addColorStop(1, '#7C2D12');
        ctx.fillStyle = bGrad;
        ctx.beginPath();
        ctx.arc(0, 0, rNow, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(14,16,21,0.74)';
        ctx.lineWidth = 1.45;
        ctx.beginPath();
        ctx.moveTo(-rNow + 0.8, 0);
        ctx.lineTo(rNow - 0.8, 0);
        ctx.moveTo(0, -rNow + 0.8);
        ctx.quadraticCurveTo(rNow * 0.44, 0, 0, rNow - 0.8);
        ctx.moveTo(0, -rNow + 0.8);
        ctx.quadraticCurveTo(-rNow * 0.44, 0, 0, rNow - 0.8);
        ctx.stroke();
        ctx.restore();
      }

      // Verlet cloth net (in front of dropping ball)
      const sheenAlpha = Math.max(goldWashRef.current, orangeWashRef.current);
      const sheenColor = goldWashRef.current >= orangeWashRef.current ? c.gold : c.court;
      drawNet(ctx, netRef.current, c, sheenAlpha, sheenColor);

      // Front half of iron rim
      ctx.strokeStyle = goldWashRef.current > 0.25 ? c.gold : c.court;
      ctx.lineWidth = 5.0;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.ellipse(RIM_CX, RIM_CY, RIM_RX, RIM_RY, 0, 0, Math.PI);
      ctx.stroke();

      ctx.restore(); // end recoil

      // Broadcast shooter chyron pill stamped bottom-left during active flight!
      const stampName = shot && shot.shooterName && shot.stage !== 'skip-flash' && shot.stage !== 'rattle'
        ? shot.shooterName.toUpperCase()
        : null;
      if (stampName) {
        ctx.save();
        ctx.font = '700 10.5px "IBM Plex Mono", monospace';
        const labelText = stampName.length > 22 ? `${stampName.slice(0, 21)}…` : stampName;
        const tw = ctx.measureText(labelText).width;
        const px = 14;
        const py = 132;
        const pw = tw + 20;
        const ph = 22;
        ctx.fillStyle = c.isLight ? 'rgba(255,255,255,0.92)' : 'rgba(22,25,34,0.88)';
        ctx.strokeStyle = c.borderStrong;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(px, py, pw, ph, 5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = c.court;
        ctx.fillRect(px, py + 4, 3, ph - 8);
        ctx.fillStyle = c.textPrimary;
        ctx.textBaseline = 'middle';
        ctx.fillText(labelText, px + 11, py + ph / 2 + 0.5);
        ctx.restore();
      }

      // Bottom linear countdown rail
      const pct = clamp(liveSec / Math.max(1, p.maxSeconds), 0, 1);
      ctx.fillStyle = hexToRgba(c.border, 0.9);
      ctx.beginPath();
      ctx.roundRect(14, 163, LW - 28, 3.6, 1.8);
      ctx.fill();
      if (pct > 0) {
        ctx.fillStyle = isUrgent || isExpired ? c.red : c.court;
        ctx.beginPath();
        ctx.roundRect(14, 163, (LW - 28) * pct, 3.6, 1.8);
        ctx.fill();
      }

      ctx.restore();
      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  const clampedDisplay = Math.max(0, Math.ceil(secondsLeft));
  const label = clampedDisplay <= 0
    ? 'Shot clock expired, 00 seconds remaining'
    : `${String(clampedDisplay).padStart(2, '0')} seconds remaining`;

  return (
    <div
      className={`eb-bb-stage${compact ? ' is-compact' : ''}${secondsLeft <= 0 || shotEvent?.kind === 'timeout' ? ' is-expired' : ''}`}
      data-flight={Boolean(onSkipFlight)}
      role="img"
      aria-label={label}
      onClick={onSkipFlight}
    >
      <canvas ref={canvasRef} className="eb-bb-canvas" aria-hidden="true" />
    </div>
  );
}
