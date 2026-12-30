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

export interface ShotclockBackboardProps {
  secondsLeft: number;
  maxSeconds?: number;
  deadlineMs?: number | null;
  paused?: boolean;
  phase: 'live' | 'review' | 'idle';
  shotEvent?: ShotEvent | null;
  onShotResolve?: (nonce: number) => void;
  onSkipFlight?: () => void;
  compact?: boolean;
}

// Logical coordinate space (responsive fit inside DPR-scaled canvas)
const LW = 560;
const LH = 148;
const RIM_CX = 414;
const RIM_CY = 82;
const RIM_RX = 21;
const RIM_RY = 4.6;
const NET_ROWS = 4;
const NET_COLS = 6;
const NET_LEN = 31;
const GRAVITY = 520;
const BALL_R = 8.4;

interface ThemeColors {
  bg: string;
  card: string;
  border: string;
  borderStrong: string;
  textPrimary: string;
  textTertiary: string;
  court: string;
  courtHi: string;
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
      textTertiary: '#788292',
      court: '#E85D22',
      courtHi: '#F4733B',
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
    textTertiary: get('--text-tertiary', '#788292'),
    court: get('--accent-court', '#E85D22'),
    courtHi: get('--accent-court-hi', '#F4733B'),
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

// 7-segment LED helper (drawn directly on canvas with dim ghost segments)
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
  glowAlpha: number
) {
  const lit = SEG_MAP[ch] || '';
  const half = h / 2;
  const g = t * 0.42;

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
    if (on && glowAlpha > 0) {
      ctx.shadowColor = color;
      ctx.shadowBlur = glowAlpha;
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
    const halfW = (RIM_RX - 2) * (1 - frac * 0.46);
    const y = RIM_CY + 2.5 + frac * NET_LEN;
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
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    links.push({ a: i, b: j, len: Math.hypot(dx, dy) });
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
  const drag = 0.92;
  const gStep = 640 * dt * dt;
  const breeze = Math.sin(timeSec * 1.45) * 24 * dt * dt + Math.sin(timeSec * 2.7) * 9 * dt * dt;

  // Update pinned top rim hooks with recoil
  for (let c = 0; c < NET_COLS; c++) {
    const u = c / (NET_COLS - 1);
    const n = nodes[c];
    n.x = RIM_CX - (RIM_RX - 2) + (RIM_RX - 2) * 2 * u + recoilX;
    n.y = RIM_CY + 2.5 + Math.sin(u * Math.PI) * 2.4 + recoilY;
    n.px = n.x;
    n.py = n.y;
  }

  // Verlet integration
  for (let i = NET_COLS; i < nodes.length; i++) {
    const n = nodes[i];
    const vx = (n.x - n.px) * drag;
    const vy = (n.y - n.py) * drag;
    n.px = n.x;
    n.py = n.y;
    n.x += vx + breeze * (0.3 + Math.floor(i / NET_COLS) * 0.28);
    n.y += vy + gStep;
  }

  // Ball-to-net radial collision wave
  if (ball?.active) {
    for (let i = NET_COLS; i < nodes.length; i++) {
      const n = nodes[i];
      const dx = n.x - ball.x;
      const dy = n.y - ball.y;
      const dist = Math.hypot(dx, dy);
      const radius = BALL_R + 5.5;
      if (dist < radius && dist > 0.01) {
        const push = (radius - dist) * 0.62;
        const nx = dx / dist;
        const ny = dy / dist;
        n.x += nx * push + ball.vx * dt * 0.09 * ball.tierBoost;
        n.y += ny * push * 0.45 + ball.vy * dt * 0.05 * ball.tierBoost;
        // Swish flare pushes hem gently outward/upward for deep cuts & mythics
        if (ball.tierBoost >= 1.4 && i >= NET_COLS * 2 && ball.vy > 40) {
          n.y -= 1.6 * ball.tierBoost;
          n.x += nx * 1.4 * ball.tierBoost;
        }
      }
    }
  }

  // Distance constraints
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

function drawNet(ctx: CanvasRenderingContext2D, net: { nodes: NetNode[] }, colors: ThemeColors, sheenAlpha: number, sheenColor: string) {
  const { nodes } = net;
  const idx = (r: number, c: number) => r * NET_COLS + c;
  ctx.save();
  ctx.strokeStyle = colors.isLight ? 'rgba(60, 68, 82, 0.72)' : 'rgba(226, 232, 240, 0.62)';
  ctx.lineWidth = 1.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.beginPath();
  // Vertical curved strands
  for (let c = 0; c < NET_COLS; c++) {
    const p0 = nodes[idx(0, c)];
    const p1 = nodes[idx(1, c)];
    const p2 = nodes[idx(2, c)];
    const p3 = nodes[idx(3, c)];
    ctx.moveTo(p0.x, p0.y);
    ctx.bezierCurveTo(p1.x, p1.y, p2.x, p2.y, p3.x, p3.y);
  }
  // Diamond mesh crossings
  for (let r = 0; r < NET_ROWS - 1; r++) {
    for (let c = 0; c < NET_COLS - 1; c++) {
      const a = nodes[idx(r, c)];
      const b = nodes[idx(r, c + 1)];
      const d = nodes[idx(r + 1, c)];
      const e = nodes[idx(r + 1, c + 1)];
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo((a.x + e.x) * 0.5, (a.y + e.y) * 0.5 + 1.2, e.x, e.y);
      ctx.moveTo(b.x, b.y);
      ctx.quadraticCurveTo((b.x + d.x) * 0.5, (b.y + d.y) * 0.5 + 1.2, d.x, d.y);
    }
  }
  // Bottom hem
  ctx.moveTo(nodes[idx(NET_ROWS - 1, 0)].x, nodes[idx(NET_ROWS - 1, 0)].y);
  for (let c = 1; c < NET_COLS; c++) {
    const p = nodes[idx(NET_ROWS - 1, c)];
    ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();

  if (sheenAlpha > 0.04) {
    ctx.globalAlpha = sheenAlpha * 0.65;
    ctx.strokeStyle = sheenColor;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
  ctx.restore();
}

interface ActiveShot {
  nonce: number;
  kind: ShotEventKind;
  buzzerBeater: boolean;
  resolved: boolean;
  stage: 'flight' | 'rim-hang' | 'drop' | 'rim-out' | 'skip-flash' | 'rattle';
  elapsed: number;
  flightTime: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  omega: number;
  g: number;
  willKissRim: boolean;
  willBankGlass: boolean;
  hitSide: 'front' | 'back';
  tierBoost: number;
  trail: { x: number; y: number; a: number }[];
  flashKind: 'none' | 'orange' | 'gold' | 'red';
  buzzerLitAt: number;
  frozenSec: number;
  recoilImpulse: number;
  rng: () => number;
}

function solveBallistic(sx: number, sy: number, tx: number, ty: number, g: number, duration: number) {
  const vx = (tx - sx) / duration;
  const vy = (ty - sy - 0.5 * g * duration * duration) / duration;
  return { vx, vy };
}

function createShot(event: ShotEvent, frozenSec: number): ActiveShot {
  const rng = seededRand(event.nonce * 7919 + 31);
  // Ambiguous launch pocket on the left — players can't read outcome from spawn X!
  const sx = 54 + rng() * 116;
  const sy = 96 + rng() * 24;
  const kind = event.kind;

  if (kind === 'skip') {
    return {
      nonce: event.nonce, kind, buzzerBeater: false, resolved: false, stage: 'skip-flash',
      elapsed: 0, flightTime: 0.34, x: -40, y: 0, vx: 0, vy: 0, rot: 0, omega: 0, g: GRAVITY,
      willKissRim: false, willBankGlass: false, hitSide: 'front', tierBoost: 0, trail: [],
      flashKind: 'red', buzzerLitAt: 0, frozenSec, recoilImpulse: 0, rng,
    };
  }
  if (kind === 'invalid') {
    return {
      nonce: event.nonce, kind, buzzerBeater: false, resolved: false, stage: 'rattle',
      elapsed: 0, flightTime: 0.24, x: -40, y: 0, vx: 0, vy: 0, rot: 0, omega: 0, g: GRAVITY,
      willKissRim: false, willBankGlass: false, hitSide: 'front', tierBoost: 0, trail: [],
      flashKind: 'none', buzzerLitAt: 99, frozenSec, recoilImpulse: 1.8, rng,
    };
  }

  let flightTime = 0.88 + rng() * 0.14;
  let g = GRAVITY;
  let willKissRim = false;
  let willBankGlass = false;
  let hitSide: 'front' | 'back' = rng() < 0.5 ? 'front' : 'back';
  let tierBoost = 1.0;

  if (kind === 'common') {
    flightTime = 0.82 + rng() * 0.12;
    willKissRim = rng() < 0.58;
    willBankGlass = !willKissRim && rng() < 0.55;
    tierBoost = 0.9;
  } else if (kind === 'solid') {
    flightTime = 0.9 + rng() * 0.14;
    willKissRim = rng() < 0.44;
    tierBoost = 1.15;
  } else if (kind === 'deep-cut') {
    flightTime = 1.04 + rng() * 0.14;
    g = 560;
    willKissRim = rng() < 0.24;
    tierBoost = 1.5;
  } else if (kind === 'mythic') {
    flightTime = 1.18 + rng() * 0.16;
    g = 590;
    willKissRim = false;
    tierBoost = 1.95;
  } else if (kind === 'wrong') {
    flightTime = event.quick ? 0.56 + rng() * 0.08 : 0.78 + rng() * 0.14;
    hitSide = rng() < 0.55 ? 'front' : 'back';
    tierBoost = 0.5;
  } else if (kind === 'timeout') {
    flightTime = 0.62 + rng() * 0.08;
    hitSide = 'front';
    tierBoost = 0.45;
  }

  let targetX = RIM_CX;
  let targetY = RIM_CY - 3;
  if (kind === 'wrong' || kind === 'timeout') {
    targetX = hitSide === 'front' ? RIM_CX - RIM_RX + 2.5 : RIM_CX + RIM_RX - 3;
    targetY = RIM_CY - 5;
  } else if (willKissRim) {
    targetX = hitSide === 'front' ? RIM_CX - RIM_RX + 4 : RIM_CX + RIM_RX - 4;
    targetY = RIM_CY - 5;
  } else if (willBankGlass) {
    targetX = RIM_CX + 22;
    targetY = RIM_CY - 18;
  }

  const { vx, vy } = solveBallistic(sx, sy, targetX, targetY, g, flightTime);
  return {
    nonce: event.nonce,
    kind,
    buzzerBeater: Boolean(event.buzzerBeater),
    resolved: false,
    stage: 'flight',
    elapsed: 0,
    flightTime,
    x: sx,
    y: sy,
    vx,
    vy,
    rot: rng() * Math.PI * 2,
    omega: -(8.5 + rng() * 4.5), // authentic backspin
    g,
    willKissRim,
    willBankGlass,
    hitSide,
    tierBoost,
    trail: [],
    flashKind: kind === 'timeout' ? 'red' : 'none',
    buzzerLitAt: kind === 'timeout' ? 0 : event.buzzerBeater ? flightTime * 0.55 : 99,
    frozenSec,
    recoilImpulse: 0,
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
  onShotResolve,
  onSkipFlight,
  compact = false,
}: ShotclockBackboardProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({ secondsLeft, maxSeconds, deadlineMs, paused, phase, onShotResolve });
  propsRef.current = { secondsLeft, maxSeconds, deadlineMs, paused, phase, onShotResolve };

  const shotRef = useRef<ActiveShot | null>(null);
  const netRef = useRef(createNet());
  const themeRef = useRef<ThemeColors>(readTheme());
  const lastNonceRef = useRef<number>(0);
  const lastTickIntRef = useRef<number | null>(null);
  const redBloomRef = useRef(0);
  const goldWashRef = useRef(0);
  const orangeWashRef = useRef(0);
  const recoilRef = useRef({ x: 0, vx: 0, y: 0, vy: 0 });
  const frozenDisplayRef = useRef<number>(secondsLeft);
  const reducedRef = useRef<boolean>(false);

  // React to theme toggles smoothly
  useEffect(() => {
    const sync = () => { themeRef.current = readTheme(); };
    sync();
    const obs = new MutationObserver(sync);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    reducedRef.current = prefersReducedMotion();
    return () => obs.disconnect();
  }, []);

  // Trigger new shotEvent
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

    const active = createShot(shotEvent, remSec);
    shotRef.current = active;
    if (shotEvent.kind === 'invalid') {
      recoilRef.current.vx = 48;
      recoilRef.current.vy = -12;
      if (!active.resolved) {
        active.resolved = true;
        p.onShotResolve?.(shotEvent.nonce);
      }
    } else if (shotEvent.kind === 'skip') {
      redBloomRef.current = 0.7;
      if (!active.resolved) {
        active.resolved = true;
        p.onShotResolve?.(shotEvent.nonce);
      }
    } else {
      if (shotEvent.kind !== 'timeout') {
        sfx.shotRelease();
      } else {
        redBloomRef.current = 1;
        sfx.buzzer();
      }
    }
  }, [shotEvent]);

  // Main 60fps Canvas loop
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

    const frame = (now: number) => {
      const dt = clamp((now - lastTime) / 1000, 0.001, 0.04);
      lastTime = now;
      const p = propsRef.current;
      const c = themeRef.current;
      const shot = shotRef.current;

      // Compute exact live clock for 60fps tenths under 5.0s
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

      // Beat-synced red LED bloom on 5, 4, 3, 2, 1
      if (isUrgent && displayCeil >= 1 && displayCeil <= 5 && displayCeil !== lastTickIntRef.current) {
        lastTickIntRef.current = displayCeil;
        redBloomRef.current = 0.85 + (5 - displayCeil) * 0.04;
      } else if (!isUrgent) {
        lastTickIntRef.current = null;
      }

      // Decay flashes
      if (!isExpired && !(shot && shot.buzzerBeater && shot.elapsed >= shot.buzzerLitAt)) {
        redBloomRef.current = Math.max(0, redBloomRef.current - dt * 2.2);
      }
      goldWashRef.current = Math.max(0, goldWashRef.current - dt * 1.45);
      orangeWashRef.current = Math.max(0, orangeWashRef.current - dt * 1.9);

      // Recoil spring
      const rec = recoilRef.current;
      rec.vx += (-240 * rec.x - 16 * rec.vx) * dt;
      rec.x += rec.vx * dt;
      rec.vy += (-240 * rec.y - 16 * rec.vy) * dt;
      rec.y += rec.vy * dt;

      // Advance active shot physics
      let ballForNet: { x: number; y: number; vx: number; vy: number; active: boolean; tierBoost: number } | undefined;
      if (shot) {
        shot.elapsed += dt;
        if (shot.buzzerBeater && shot.elapsed >= shot.buzzerLitAt && shot.flashKind !== 'red') {
          shot.flashKind = 'red';
          redBloomRef.current = 1.0;
          if (!shot.resolved) sfx.buzzer();
        }

        if (shot.stage === 'flight') {
          shot.vy += shot.g * dt;
          shot.x += shot.vx * dt;
          shot.y += shot.vy * dt;
          shot.rot += shot.omega * dt;
          shot.trail.push({ x: shot.x, y: shot.y, a: 1 });
          if (shot.trail.length > 10) shot.trail.shift();

          if (shot.elapsed >= shot.flightTime) {
            if (shot.kind === 'wrong' || shot.kind === 'timeout') {
              // Dramatic rim bounce that hangs upward first so you don't know if it'll fall in!
              sfx.rimBounce(false);
              rec.vx = shot.hitSide === 'front' ? 42 : -36;
              rec.vy = 14;
              shot.stage = 'rim-hang';
              shot.elapsed = 0;
              shot.vx = shot.hitSide === 'front' ? -18 + shot.rng() * 34 : -24 + shot.rng() * 20;
              shot.vy = -(138 + shot.rng() * 22);
              shot.omega = shot.hitSide === 'front' ? 5 : -6;
              shot.g = 470;
            } else if (shot.willKissRim) {
              // Identical suspenseful rim pop-up that drops IN!
              sfx.rimBounce(true);
              rec.vx = shot.hitSide === 'front' ? 28 : -24;
              rec.vy = 8;
              shot.stage = 'rim-hang';
              shot.elapsed = 0;
              const popDur = 0.42;
              const sol = solveBallistic(shot.x, shot.y, RIM_CX, RIM_CY - 2, 470, popDur);
              shot.vx = sol.vx;
              shot.vy = sol.vy;
              shot.flightTime = popDur;
              shot.omega = -3.5;
              shot.g = 470;
            } else if (shot.willBankGlass) {
              // Soft kiss off the shooter's square into the cylinder
              sfx.rimBounce(true);
              rec.vx = 22;
              shot.stage = 'drop';
              shot.elapsed = 0;
              shot.vx = -62;
              shot.vy = 45;
              shot.g = 520;
              shot.omega = 2.5;
            } else {
              // Clean splash straight through the net
              shot.stage = 'drop';
              shot.elapsed = 0;
              shot.vx *= 0.14;
              shot.vy = Math.max(115, shot.vy * 0.65);
              if (shot.kind === 'mythic') {
                goldWashRef.current = 1;
                rec.vy = 32;
                rec.vx = 20;
                sfx.swish('mythic');
              } else if (shot.kind === 'deep-cut') {
                orangeWashRef.current = 1;
                rec.vy = 18;
                sfx.swish('deep-cut');
              } else if (shot.kind === 'solid') {
                sfx.swish('solid');
              } else {
                sfx.swish('common');
              }
              resolveShot(shot);
            }
          }
        } else if (shot.stage === 'rim-hang') {
          shot.vy += shot.g * dt;
          shot.x += shot.vx * dt;
          shot.y += shot.vy * dt;
          shot.rot += shot.omega * dt;
          shot.trail.push({ x: shot.x, y: shot.y, a: 0.7 });
          if (shot.trail.length > 8) shot.trail.shift();

          if (shot.kind === 'wrong' || shot.kind === 'timeout') {
            // At the apex/descent, kick OUT off the rim
            if (shot.vy > 22) {
              sfx.rimBounce(true);
              rec.vx = -22;
              shot.stage = 'rim-out';
              shot.elapsed = 0;
              shot.vx = shot.hitSide === 'front' ? -(92 + shot.rng() * 38) : -(64 + shot.rng() * 30);
              shot.vy = -(72 + shot.rng() * 24);
              shot.omega = 7.5;
              resolveShot(shot);
            }
          } else if (shot.elapsed >= shot.flightTime) {
            // Friendly bounce drops in!
            shot.stage = 'drop';
            shot.elapsed = 0;
            shot.vx = 0;
            shot.vy = 128;
            if (shot.kind === 'deep-cut') {
              orangeWashRef.current = 1;
              sfx.swish('deep-cut');
            } else if (shot.kind === 'solid') {
              sfx.swish('solid');
            } else {
              sfx.swish('common');
            }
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
            active: shot.y >= RIM_CY - 6 && shot.y <= RIM_CY + NET_LEN + 10,
            tierBoost: shot.tierBoost,
          };
          if (shot.willBankGlass && shot.y >= RIM_CY - 2 && !shot.resolved) {
            sfx.swish(shot.kind === 'common' ? 'common' : 'solid');
            resolveShot(shot);
          }
          if (shot.y > LH + 36) {
            shotRef.current = null;
          }
        } else if (shot.stage === 'rim-out') {
          shot.vy += shot.g * dt;
          shot.x += shot.vx * dt;
          shot.y += shot.vy * dt;
          shot.rot += shot.omega * dt;
          if (shot.elapsed > 0.72 || shot.y > LH + 40) {
            shotRef.current = null;
          }
        } else if (shot.stage === 'skip-flash' || shot.stage === 'rattle') {
          if (shot.elapsed >= shot.flightTime) shotRef.current = null;
        }
      }

      // Decay trail alpha
      if (shot) {
        for (const tp of shot.trail) tp.a = Math.max(0, tp.a - dt * 4.5);
      }

      stepNet(netRef.current, dt, now / 1000, rec.x, rec.y, ballForNet);

      // ==== RENDER STAGE ====
      const w = canvas.width;
      const h = canvas.height;
      const scale = Math.min(w / LW, h / LH);
      const offsetX = (w - LW * scale) / 2;
      const offsetY = (h - LH * scale) / 2;

      ctx.clearRect(0, 0, w, h);

      // Full-bleed background fill
      ctx.fillStyle = c.bg;
      ctx.fillRect(0, 0, w, h);

      ctx.save();
      ctx.translate(offsetX, offsetY);
      ctx.scale(scale, scale);

      // Subtle arena depth / overhead rafters
      const bgGrad = ctx.createLinearGradient(0, 0, 0, LH);
      if (c.isLight) {
        bgGrad.addColorStop(0, 'rgba(20, 23, 31, 0.04)');
        bgGrad.addColorStop(0.7, 'rgba(20, 23, 31, 0.01)');
        bgGrad.addColorStop(1, 'rgba(20, 23, 31, 0.06)');
      } else {
        bgGrad.addColorStop(0, 'rgba(240, 242, 245, 0.035)');
        bgGrad.addColorStop(0.55, 'rgba(14, 16, 21, 0)');
        bgGrad.addColorStop(1, 'rgba(0, 0, 0, 0.25)');
      }
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, LW, LH);

      // Faint rafter lines (no CAD ruler ticks!)
      ctx.strokeStyle = c.isLight ? 'rgba(20, 23, 31, 0.045)' : 'rgba(255, 255, 255, 0.03)';
      ctx.lineWidth = 1;
      for (const rx of [95, 210, 325, 455]) {
        ctx.beginPath();
        ctx.moveTo(rx, 0);
        ctx.lineTo(rx - 14, 34);
        ctx.stroke();
      }

      // Soft overhead volumetric spotlight aimed at hoop
      const spotGrad = ctx.createRadialGradient(RIM_CX + 12, 10, 6, RIM_CX + 8, 72, 175);
      const spotAlpha = c.isLight ? 0.05 : 0.095;
      spotGrad.addColorStop(0, c.isLight ? `rgba(217, 78, 20, ${spotAlpha})` : `rgba(240, 242, 245, ${spotAlpha})`);
      spotGrad.addColorStop(0.55, c.isLight ? 'rgba(217, 78, 20, 0.015)' : 'rgba(229, 169, 60, 0.02)');
      spotGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = spotGrad;
      ctx.fillRect(0, 0, LW, LH);

      // Final-10s arena tension vignette (escalates gently toward red at <=5s)
      const tension = p.phase === 'live' && liveSec < 10 ? clamp((10 - liveSec) / 10, 0, 1) : 0;
      const redAura = Math.max(redBloomRef.current, isExpired ? 0.92 : tension * 0.45);
      if (redAura > 0.02) {
        const vig = ctx.createRadialGradient(RIM_CX, RIM_CY, 55, RIM_CX - 60, RIM_CY, 420);
        vig.addColorStop(0, hexToRgba(c.red, redAura * (c.isLight ? 0.09 : 0.16)));
        vig.addColorStop(0.6, hexToRgba(c.red, redAura * (c.isLight ? 0.03 : 0.06)));
        vig.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, LW, LH);
      }

      // Gold / Orange celebration wash on backboard splash
      if (goldWashRef.current > 0.02) {
        const gw = ctx.createRadialGradient(RIM_CX, RIM_CY - 8, 8, RIM_CX, RIM_CY, 190);
        gw.addColorStop(0, hexToRgba(c.gold, goldWashRef.current * 0.34));
        gw.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = gw;
        ctx.fillRect(0, 0, LW, LH);
      }
      if (orangeWashRef.current > 0.02) {
        const ow = ctx.createRadialGradient(RIM_CX, RIM_CY - 8, 8, RIM_CX, RIM_CY, 160);
        ow.addColorStop(0, hexToRgba(c.court, orangeWashRef.current * 0.28));
        ow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = ow;
        ctx.fillRect(0, 0, LW, LH);
      }

      // Subtle horizon baseline
      ctx.strokeStyle = hexToRgba(c.borderStrong, c.isLight ? 0.7 : 0.55);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(14, 134);
      ctx.lineTo(LW - 14, 134);
      ctx.stroke();

      // ==== BACKBOARD & STANCHION RIG ====
      ctx.save();
      ctx.translate(rec.x, rec.y);

      // Boom arm & hydraulic strut extending to right edge
      ctx.fillStyle = c.isLight ? '#9CA3AF' : '#262B38';
      ctx.beginPath();
      ctx.moveTo(466, 62);
      ctx.lineTo(LW + 4, 52);
      ctx.lineTo(LW + 4, 72);
      ctx.lineTo(466, 78);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = c.isLight ? '#B6BCC6' : '#1E222E';
      ctx.beginPath();
      ctx.moveTo(466, 86);
      ctx.lineTo(LW - 14, 68);
      ctx.lineTo(LW - 14, 78);
      ctx.lineTo(466, 94);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = c.isLight ? '#6B7280' : '#32394B';
      ctx.fillRect(460, 58, 9, 36);

      // Connecting strut up to shot-clock box
      ctx.fillStyle = c.isLight ? '#6B7280' : '#2B3140';
      ctx.fillRect(435, 34, 8, 12);

      // Mounted 7-segment LED Shot-Clock Box
      const boxX = 401;
      const boxY = 6;
      const boxW = 76;
      const boxH = 31;
      ctx.fillStyle = c.isLight ? '#14171F' : '#090B0F';
      ctx.strokeStyle = isUrgent || isExpired ? hexToRgba(c.red, 0.72) : '#303749';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, boxW, boxH, 5);
      ctx.fill();
      ctx.stroke();

      // Acrylic sheen across clock box
      const acr = ctx.createLinearGradient(boxX, boxY, boxX + boxW * 0.6, boxY + boxH);
      acr.addColorStop(0, 'rgba(255,255,255,0.08)');
      acr.addColorStop(0.5, 'rgba(255,255,255,0)');
      ctx.fillStyle = acr;
      ctx.fillRect(boxX + 2, boxY + 2, boxW - 4, boxH - 4);

      const useTenths = (isUrgent || (liveSec < 5.0 && liveSec > 0)) && !isExpired;
      const digitsColor = isUrgent || isExpired || (shot && shot.buzzerBeater && shot.elapsed >= shot.buzzerLitAt) ? c.red : c.gold;
      const ghostColor = isUrgent || isExpired ? 'rgba(239,68,68,0.14)' : 'rgba(229,169,60,0.12)';
      const glowBlur = isUrgent || isExpired ? 8 : 5;

      if (useTenths) {
        const clampedT = Math.max(0, liveSec);
        const whole = Math.floor(clampedT);
        const tenth = Math.floor((clampedT - whole) * 10);
        drawSevenSegDigit(ctx, String(whole), boxX + 14, boxY + 5, 16, 21, 2.8, digitsColor, ghostColor, glowBlur);
        // Decimal dot
        ctx.save();
        ctx.fillStyle = digitsColor;
        ctx.shadowColor = digitsColor;
        ctx.shadowBlur = glowBlur;
        ctx.beginPath();
        ctx.arc(boxX + 38, boxY + 24, 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        drawSevenSegDigit(ctx, String(tenth), boxX + 46, boxY + 5, 16, 21, 2.8, digitsColor, ghostColor, glowBlur);
      } else {
        const s = String(Math.max(0, Math.ceil(liveSec))).padStart(2, '0');
        drawSevenSegDigit(ctx, s[0], boxX + 15, boxY + 5, 18, 21, 3.0, digitsColor, ghostColor, glowBlur);
        drawSevenSegDigit(ctx, s[1], boxX + 43, boxY + 5, 18, 21, 3.0, digitsColor, ghostColor, glowBlur);
      }

      // Tempered glass backboard (3/4 broadcast angle, ~40% larger)
      const gbPts = [
        [414, 44],
        [466, 38],
        [466, 108],
        [414, 102],
      ];
      ctx.beginPath();
      ctx.moveTo(gbPts[0][0], gbPts[0][1]);
      for (let i = 1; i < 4; i++) ctx.lineTo(gbPts[i][0], gbPts[i][1]);
      ctx.closePath();
      const glassGrad = ctx.createLinearGradient(414, 44, 466, 108);
      if (c.isLight) {
        glassGrad.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
        glassGrad.addColorStop(0.5, 'rgba(232, 236, 244, 0.65)');
        glassGrad.addColorStop(1, 'rgba(220, 226, 236, 0.82)');
      } else {
        glassGrad.addColorStop(0, 'rgba(226, 232, 240, 0.14)');
        glassGrad.addColorStop(0.5, 'rgba(30, 34, 46, 0.56)');
        glassGrad.addColorStop(1, 'rgba(226, 232, 240, 0.10)');
      }
      ctx.fillStyle = glassGrad;
      ctx.fill();
      ctx.strokeStyle = c.borderStrong;
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // Diagonal specular glass glint
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(422, 43);
      ctx.lineTo(440, 41);
      ctx.lineTo(425, 103);
      ctx.lineTo(416, 102);
      ctx.closePath();
      ctx.fillStyle = c.isLight ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.06)';
      ctx.fill();
      ctx.restore();

      // Inner shooter's square
      ctx.strokeStyle = hexToRgba(c.court, 0.78);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(428, 69);
      ctx.lineTo(452, 67);
      ctx.lineTo(452, 87);
      ctx.lineTo(428, 86);
      ctx.closePath();
      ctx.stroke();

      // Ball glass shadow as it nears the hoop
      if (shot && shot.x > 330 && shot.x < 475) {
        const prox = clamp((shot.x - 330) / 110, 0, 1);
        ctx.save();
        ctx.fillStyle = `rgba(0,0,0,${(prox * 0.22).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(clamp(shot.x + 12, 420, 458), clamp(shot.y + 4, 48, 98), 7, 7.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // LED Backboard Perimeter Frame (Red, Orange, or Gold light spill!)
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
        drawLedFrame(c.red, activeRed, 14, isExpired ? 3.8 : 3.0);
      }
      drawLedFrame(c.court, orangeWashRef.current, 14, 3.6);
      drawLedFrame(c.gold, goldWashRef.current, 18, 4.2);

      // Rim mounting bracket + Back half of iron
      ctx.fillStyle = hexToRgba(c.court, 0.85);
      ctx.fillRect(435, RIM_CY - 2.5, 10, 5);
      ctx.strokeStyle = goldWashRef.current > 0.25 ? c.gold : c.court;
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.ellipse(RIM_CX, RIM_CY, RIM_RX, RIM_RY, 0, Math.PI, Math.PI * 2);
      ctx.stroke();

      // Shot trail afterimages + basketball
      if (shot && shot.stage !== 'skip-flash' && shot.stage !== 'rattle') {
        for (let i = 0; i < shot.trail.length; i++) {
          const tp = shot.trail[i];
          const frac = (i + 1) / shot.trail.length;
          ctx.fillStyle = hexToRgba(goldWashRef.current > 0.2 ? c.gold : c.court, tp.a * frac * 0.2);
          ctx.beginPath();
          ctx.arc(tp.x, tp.y, BALL_R * (0.45 + frac * 0.42), 0, Math.PI * 2);
          ctx.fill();
        }

        const ballAlpha =
          shot.stage === 'drop' && shot.y > RIM_CY + NET_LEN
            ? clamp(1 - (shot.y - (RIM_CY + NET_LEN)) / 32, 0, 1)
            : shot.stage === 'rim-out'
            ? clamp(1 - shot.elapsed / 0.65, 0, 1)
            : 1;

        ctx.save();
        ctx.translate(shot.x, shot.y);
        ctx.rotate(shot.rot);
        ctx.globalAlpha = ballAlpha;
        const bGrad = ctx.createRadialGradient(-2.6, -2.8, 1.4, 0, 0, BALL_R);
        bGrad.addColorStop(0, '#FB923C');
        bGrad.addColorStop(0.55, '#E85D22');
        bGrad.addColorStop(1, '#7C2D12');
        ctx.fillStyle = bGrad;
        ctx.beginPath();
        ctx.arc(0, 0, BALL_R, 0, Math.PI * 2);
        ctx.fill();
        // Leather seams
        ctx.strokeStyle = 'rgba(14,16,21,0.72)';
        ctx.lineWidth = 1.05;
        ctx.beginPath();
        ctx.moveTo(-BALL_R + 0.5, 0);
        ctx.lineTo(BALL_R - 0.5, 0);
        ctx.moveTo(0, -BALL_R + 0.5);
        ctx.quadraticCurveTo(3.6, 0, 0, BALL_R - 0.5);
        ctx.stroke();
        ctx.restore();
      }

      // Multi-node Verlet cloth net (drawn in front of dropping ball)
      const sheenAlpha = Math.max(goldWashRef.current, orangeWashRef.current);
      const sheenColor = goldWashRef.current >= orangeWashRef.current ? c.gold : c.court;
      drawNet(ctx, netRef.current, c, sheenAlpha, sheenColor);

      // Front half of iron rim
      ctx.strokeStyle = goldWashRef.current > 0.25 ? c.gold : c.court;
      ctx.lineWidth = 3.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.ellipse(RIM_CX, RIM_CY, RIM_RX, RIM_RY, 0, 0, Math.PI);
      ctx.stroke();

      ctx.restore(); // end recoil transform

      // Bottom smooth linear countdown rail
      const pct = clamp(liveSec / Math.max(1, p.maxSeconds), 0, 1);
      ctx.fillStyle = hexToRgba(c.border, 0.9);
      ctx.beginPath();
      ctx.roundRect(14, 140, LW - 28, 3.2, 1.6);
      ctx.fill();
      if (pct > 0) {
        ctx.fillStyle = isUrgent || isExpired ? c.red : c.court;
        ctx.beginPath();
        ctx.roundRect(14, 140, (LW - 28) * pct, 3.2, 1.6);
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
