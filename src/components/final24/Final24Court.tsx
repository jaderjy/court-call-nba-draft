import { useEffect, useMemo, useState } from 'react';
import type { Final24DraftCard, Final24DraftCoverage } from './types';

export type CourtSpot = 'ball' | 'wing' | 'post' | 'corner' | 'slot';
export type PickSpot = 'ball' | 'corner' | 'slot';

export const PICK_SPOT_ORDER: readonly PickSpot[] = ['ball', 'corner', 'slot'];

export const SPOTS: Record<CourtSpot, readonly [number, number]> = {
  ball: [250, 328],
  wing: [46, 196],
  post: [206, 150],
  corner: [454, 196],
  slot: [392, 312],
};

// defense.players is ordered guard to center: index 0 guards the ball, index 4 is the big.
export const DEFENDERS: Record<Final24DraftCoverage, ReadonlyArray<readonly [number, number]>> = {
  blitz: [[200, 270], [300, 270], [366, 206], [134, 130], [300, 112]], // two on the ball
  drop: [[250, 262], [346, 254], [392, 138], [110, 138], [284, 120]],   // the big waits at the rim
  switch: [[250, 262], [346, 254], [392, 138], [110, 138], [312, 170]], // the big comes up to swap
};

const PLANK_COLORS = ['#B27A42', '#A9713B', '#B88149', '#A16A36'] as const;

export const courtHeight = (wide: boolean): number => (wide ? 404 : 360);
const shiftY = (y: number, wide: boolean): number => (wide && y > 240 ? y + 24 : y);

// "Michael Porter Jr." -> "Porter Jr.", "Gary Payton II" -> "Payton II"
export function surname(name: string): string {
  if (name === 'Yao Ming') return name; // family name comes first
  const parts = name.trim().split(/\s+/);
  return parts.length < 2 ? name.trim() : parts.slice(1).join(' ');
}

export function splitCardName(name: string): { first: string; last: string } {
  const trimmed = name.trim();
  if (trimmed === 'Yao Ming') return { first: '', last: 'Yao Ming' };
  const parts = trimmed.split(/\s+/);
  if (parts.length < 2) return { first: '', last: trimmed };
  return { first: parts[0], last: parts.slice(1).join(' ') };
}

// Two players with the same surname get an initial: "R. Wallace", "B. Wallace".
// Literal "Locked" labels stay unchanged on the homepage preview.
export function courtNames(names: string[]): string[] {
  const last = names.map(surname);
  return names.map((n, i) => {
    if (last[i] === 'Locked') return 'Locked';
    return last.filter((l) => l === last[i]).length > 1 ? `${n[0]}. ${last[i]}` : last[i];
  });
}

// "Forward-Center" -> "F-C"
export const shortPosition = (pos: string): string => pos.split('-').map((w) => w[0]).join('-');

// Full word, or "F-C" where the two-word version wouldn't fit
export const compactPosition = (pos: string): string => (pos.includes('-') ? shortPosition(pos) : pos);

export const labelSize = (t: string): number => (t.length > 12 ? 15 : 18);
export const labelWidth = (t: string): number => t.length * labelSize(t) * 0.48 + 14;

export function parseHeightInches(height: string): number {
  const m = /^(\d+)'(\d{1,2})"?/.exec(height.trim());
  if (!m) return 0;
  return Number(m[1]) * 12 + Number(m[2]);
}

export interface CourtPlayerPlacement {
  id: string;
  name: string;
  pos: string;
  spot: CourtSpot;
}

export function assignCourtSpots({
  locked,
  picks,
  pickSlots,
  shooterId = null,
}: {
  locked: Final24DraftCard[];
  picks: Final24DraftCard[];
  pickSlots?: Partial<Record<string, PickSpot>>;
  shooterId?: string | null;
}): { players: CourtPlayerPlacement[]; open: CourtSpot[]; shooting: boolean } {
  const players: CourtPlayerPlacement[] = [];

  if (locked.length >= 2) {
    const [a, b] = locked;
    const hA = parseHeightInches(a.height);
    const hB = parseHeightInches(b.height);
    const taller = hA > hB ? a : b;
    const other = hA > hB ? b : a;
    players.push({ id: taller.id, name: taller.name, pos: taller.position, spot: 'post' });
    players.push({ id: other.id, name: other.name, pos: other.position, spot: 'wing' });
  } else if (locked.length === 1) {
    players.push({ id: locked[0].id, name: locked[0].name, pos: locked[0].position, spot: 'post' });
  }

  const usedPickSpots = new Set<PickSpot>();
  // First assign any picks that already have an explicit slot from their draft round.
  const unassigned: Final24DraftCard[] = [];
  for (const pick of picks) {
    const mapped = pickSlots?.[pick.id];
    if (mapped && !usedPickSpots.has(mapped)) {
      usedPickSpots.add(mapped);
      players.push({ id: pick.id, name: pick.name, pos: pick.position, spot: mapped });
    } else {
      unassigned.push(pick);
    }
  }
  // Then fill any remaining picks into open round spots in order.
  for (const pick of unassigned) {
    const openSpot = PICK_SPOT_ORDER.find((s) => !usedPickSpots.has(s));
    if (!openSpot) break;
    usedPickSpots.add(openSpot);
    players.push({ id: pick.id, name: pick.name, pos: pick.position, spot: openSpot });
  }

  let shooting = false;
  if (shooterId) {
    const shooter = players.find((p) => p.id === shooterId);
    if (shooter) {
      shooting = true;
      if (shooter.spot !== 'ball') {
        const atBall = players.find((p) => p.spot === 'ball');
        const oldSpot = shooter.spot;
        shooter.spot = 'ball';
        if (atBall) {
          atBall.spot = oldSpot;
        }
      }
    }
  }

  const occupied = new Set(players.map((p) => p.spot));
  const open = PICK_SPOT_ORDER.filter((spot) => !occupied.has(spot));

  return { players, open, shooting };
}

function useWideCourt(override?: boolean): boolean {
  const [matches, setMatches] = useState<boolean>(() => {
    if (typeof override === 'boolean') return override;
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(min-width: 900px)').matches;
  });

  useEffect(() => {
    if (typeof override === 'boolean') return;
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(min-width: 900px)');
    const onChange = (ev: MediaQueryListEvent) => setMatches(ev.matches);
    setMatches(mq.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, [override]);

  return typeof override === 'boolean' ? override : matches;
}

export interface Final24CourtProps {
  teamColor: string;
  coverage: Final24DraftCoverage;
  defenders: string[];
  defenderPositions?: string[];
  players?: CourtPlayerPlacement[];
  open?: CourtSpot[];
  shooting?: boolean;
  shooterId?: string | null;
  wide?: boolean;
  quiet?: boolean;
  framed?: boolean;
  defendersAreShort?: boolean;
  className?: string;
}

function CourtLabel({
  text,
  x,
  y,
  fill,
  ink,
  className,
}: {
  text: string;
  x: number;
  y: number;
  fill: string;
  ink: string;
  className?: string;
}) {
  const w = labelWidth(text);
  const cx = Math.max(w / 2 + 4, Math.min(496 - w / 2, x));
  const fs = labelSize(text);
  return (
    <g
      className={className}
      style={{ transform: `translate(${cx}px, ${y}px)` }}
    >
      <rect x={-w / 2} y={-11} width={w} height={21} rx={3} fill={fill} />
      <text y={6} textAnchor="middle" fontSize={fs} fill={ink}>
        {text}
      </text>
    </g>
  );
}

export function Final24Court({
  teamColor,
  coverage,
  defenders,
  defenderPositions = [],
  players = [],
  open = [],
  shooting = false,
  shooterId = null,
  wide: wideProp,
  quiet = false,
  framed = true,
  defendersAreShort = false,
  className = '',
}: Final24CourtProps) {
  const wide = useWideCourt(wideProp);
  const H = courtHeight(wide);
  const by = shiftY(SPOTS.ball[1], wide);

  const shown = useMemo(() => {
    if (defendersAreShort) {
      return [...defenders, ...courtNames(players.map((p) => p.name))];
    }
    return courtNames([...defenders, ...players.map((p) => p.name)]);
  }, [defenders, defendersAreShort, players]);

  const ariaDescription = useMemo(() => {
    const covLabel = coverage === 'drop' ? 'Drop' : coverage === 'switch' ? 'Switch' : 'Blitz';
    const defText = defenders.length ? defenders.join(', ') : 'none';
    const offText = players.length
      ? players
          .map((p) => (p.name === 'Locked' ? 'Locked teammate' : `${p.name} (${p.pos})`))
          .join(', ')
      : 'none yet';
    const shooter = shooterId ? players.find((p) => p.id === shooterId) : null;
    const shotText = shooter ? ` ${shooter.name} has the ball for the final shot.` : '';
    return `Half-court diagram. ${covLabel} coverage. Defenders: ${defText}. Your players: ${offText}.${shotText}`;
  }, [coverage, defenders, players, shooterId]);

  const defenderCoords = DEFENDERS[coverage] ?? DEFENDERS.drop;

  const svg = (
      <svg
        className="f24d-court"
        viewBox={`0 0 500 ${H}`}
        aria-hidden="true"
        focusable="false"
      >
        {/* Hardwood planks */}
        {Array.from({ length: 25 }, (_, i) => (
          <rect
            key={i}
            x={i * 20}
            y={0}
            width={20}
            height={H}
            fill={PLANK_COLORS[(i * 7) % 4]}
          />
        ))}

        {/* Real NBA half court at 10 units per foot: 50 ft wide, hoop 5.25 ft from the baseline */}
        <rect x={170} y={0} width={160} height={190} fill={teamColor} />
        <g fill="none" stroke="#FFFFFF" strokeWidth={3}>
          <rect x={170} y={0} width={160} height={190} />
          <path d="M190 190A60 60 0 0 0 310 190" />
          <path d="M190 190A60 60 0 0 1 310 190" strokeDasharray="12 11" opacity={0.7} />
          <path d="M30 0V140A237.5 237.5 0 0 0 470 140V0" />
          <path d="M210 40V52.5A40 40 0 0 0 290 52.5V40" />
          <path d="M220 40H280" strokeWidth={5} />
          <circle cx={250} cy={52.5} r={8} />
        </g>

        {/* Shot line & shooter halo */}
        {shooting && (
          <g>
            <path
              d={`M250 ${by - 24}V64`}
              stroke="#FFFFFF"
              strokeWidth={4}
              strokeDasharray="3 9"
              strokeLinecap="round"
            />
            <circle className="f24d-shooter-ring" cx={250} cy={by} r={28} fill="none" stroke="#FFFFFF" strokeWidth={4} />
          </g>
        )}

        {/* Five defenders */}
        <g opacity={quiet ? 0.45 : 1}>
          {defenders.map((_, i) => {
            const coord = defenderCoords[i];
            if (!coord) return null;
            const [x, y0] = coord;
            const y = shiftY(y0, wide);
            return (
              <g key={`def-${i}`}>
                <circle cx={x} cy={y} r={19} fill="#0A1020" stroke="#FFFFFF" strokeWidth={2.5} />
                {defenderPositions[i] ? (
                  <text x={x} y={y + 7.5} textAnchor="middle" fontSize={21} fill="#FFFFFF">
                    {defenderPositions[i]}
                  </text>
                ) : null}
                <CourtLabel text={shown[i]} x={x} y={y - 30} fill="#0A1020" ink="#FFFFFF" />
              </g>
            );
          })}
        </g>

        {/* Empty spots as dashed rings */}
        {open.map((spot) => {
          const [x, y0] = SPOTS[spot];
          const y = shiftY(y0, wide);
          return (
            <circle
              key={`open-${spot}`}
              cx={x}
              cy={y}
              r={21}
              fill="rgba(10,16,32,.30)"
              stroke="#FFFFFF"
              strokeWidth={3}
              strokeDasharray="6 5"
            />
          );
        })}

        {/* Your players (circles animate smoothly on shooter swap) */}
        {players.map((p) => {
          const [x, y0] = SPOTS[p.spot];
          const y = shiftY(y0, wide);
          return (
            <g
              key={p.id}
              className="f24d-court-player"
              style={{ transform: `translate(${x}px, ${y}px)` }}
            >
              <circle r={21} fill="#FFFFFF" stroke="#0A1020" strokeWidth={2.5} />
              <text y={p.pos.includes('-') ? 6 : 8} textAnchor="middle" fontSize={p.pos.includes('-') ? 17 : 24} fill="#0A1020">
                {shortPosition(p.pos)}
              </text>
            </g>
          );
        })}

        {/* Player labels on top so circles never cover a label */}
        {players.map((p, i) => {
          const [x, y0] = SPOTS[p.spot];
          const y = shiftY(y0, wide);
          const t = shown[defenders.length + i];
          const lx = p.spot === 'ball' ? x - 27 - labelWidth(t) / 2 : x;
          const ly = p.spot === 'ball' ? y : y + 33;
          return (
            <CourtLabel
              key={`lbl-${p.id}`}
              text={t}
              x={lx}
              y={ly}
              fill="#FFFFFF"
              ink="#0A1020"
              className="f24d-court-player"
            />
          );
        })}
      </svg>
  );

  return (
    <div
      className={`f24d-court-wrap${framed ? ' is-framed' : ''}${className ? ` ${className}` : ''}`}
      role="img"
      aria-label={ariaDescription}
    >
      {framed ? (
        <div className="f24d-court-bb">
          <div className="f24d-court-gl">{svg}</div>
        </div>
      ) : (
        svg
      )}
    </div>
  );
}
