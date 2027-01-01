import { memo, type ReactNode } from 'react';
import { GameplanId } from '../types';

/** Court markings seen from above, in tenths of a foot: 94 by 50 feet. */
function CourtLines() {
  const end = (
    <>
      <path d="M0 170H190V330H0" />
      <path d="M190 190A60 60 0 0 1 190 310" />
      <path d="M190 190A60 60 0 0 0 190 310" strokeDasharray="12 10" />
      <path d="M0 30H140A237.5 237.5 0 0 1 140 470H0" />
      <path d="M52 210A40 40 0 0 1 52 290" />
      <path d="M40 220V280" />
      <circle cx="52" cy="250" r="8" />
    </>
  );
  return (
    <g className="scene-lines">
      <rect width="940" height="500" />
      <path d="M470 0V500" />
      <circle cx="470" cy="250" r="60" />
      <circle cx="470" cy="250" r="20" />
      {end}
      <g transform="translate(940 0) scale(-1 1)">{end}</g>
    </g>
  );
}

type Spot = [number, number];
interface Play {
  offense: Spot[];
  defense: Spot[];
  runs: string[];
  passes: string[];
  screens?: [number, number, number][];
}

/** One drawn play per game plan, attacking the right-hand basket. */
const PLAYS: Record<GameplanId, Play> = {
  balanced: {
    offense: [[585, 250], [680, 42], [680, 422], [770, 155], [765, 335]],
    defense: [[635, 262], [722, 112], [722, 388], [808, 192], [805, 300]],
    runs: ['M770 155C735 185 690 200 655 212', 'M680 422C760 450 850 410 862 300'],
    passes: ['M600 235L672 62'],
    screens: [[650, 214, 62]],
  },
  'pace-and-space': {
    offense: [[590, 250], [655, 42], [655, 430], [870, 45], [870, 455]],
    defense: [[650, 250], [725, 120], [725, 380], [830, 110], [830, 390]],
    runs: ['M590 250C670 205 750 215 830 240', 'M655 430C640 380 620 340 600 300'],
    passes: ['M836 226L868 66', 'M836 256L868 434'],
  },
  lockdown: {
    offense: [[690, 250], [750, 120], [750, 380], [835, 175], [835, 325]],
    defense: [[590, 250], [655, 85], [655, 415], [770, 250], [890, 120]],
    runs: ['M690 250L618 250', 'M750 120L682 96', 'M750 380L682 404', 'M835 175C820 205 805 225 790 240'],
    passes: [],
  },
  'paint-bully': {
    offense: [[610, 180], [660, 42], [660, 430], [765, 320], [845, 165]],
    defense: [[655, 200], [705, 110], [700, 395], [805, 290], [862, 205]],
    runs: ['M765 320C800 270 830 240 850 195', 'M845 165C872 185 882 205 884 226'],
    passes: ['M628 180L826 166'],
    screens: [[798, 274, -55]],
  },
  'feed-star': {
    offense: [[600, 250], [700, 42], [870, 450], [870, 50], [700, 250]],
    defense: [[738, 215], [755, 100], [835, 415], [835, 90], [770, 275]],
    runs: ['M600 250C655 330 760 350 850 275'],
    passes: ['M842 288L868 430', 'M842 262L714 60'],
    screens: [[680, 285, 30]],
  },
};

const Tactics = memo(function Tactics({ plan }: { plan: GameplanId }) {
  const play = PLAYS[plan] || PLAYS.balanced;
  return (
    <svg className="scene-art" viewBox="-20 -20 980 540" preserveAspectRatio="xMidYMid slice">
      <defs>
        <marker id="scene-arrow" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M1 1L8 5L1 9" />
        </marker>
      </defs>
      <CourtLines />
      <g className="scene-play">
        {play.runs.map((d) => <path key={d} d={d} className="scene-run" markerEnd="url(#scene-arrow)" />)}
        {play.passes.map((d) => <path key={d} d={d} className="scene-pass" markerEnd="url(#scene-arrow)" />)}
        {play.screens?.map(([x, y, turn]) => <path key={`${x}-${y}`} d="M0 -16V16" className="scene-run" transform={`translate(${x} ${y}) rotate(${turn})`} />)}
        {play.defense.map(([x, y]) => <path key={`${x}-${y}`} d="M-9 -9L9 9M9 -9L-9 9" className="scene-x" transform={`translate(${x} ${y})`} />)}
        {play.offense.map(([x, y], i) => (
          <g key={`${x}-${y}`} transform={`translate(${x} ${y})`}>
            <circle r="15" className="scene-magnet" />
            <text className="scene-upright" textAnchor="middle" dominantBaseline="central">{i + 1}</text>
          </g>
        ))}
      </g>
    </svg>
  );
});

const PLANKS = Array.from({ length: 27 }, (_, i) => ({ y: -20 + i * 20, tone: [0, 0.05, 0.02, 0.08, 0.03][(i * 7) % 5] }));

const GameDay = memo(function GameDay() {
  return (
    <svg className="scene-art" viewBox="-20 -20 980 540" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id="scene-sides">
          <stop offset="0" stopColor="#1d4ed8" stopOpacity=".62" />
          <stop offset=".46" stopColor="#1e3a8a" stopOpacity=".12" />
          <stop offset=".54" stopColor="#7f1d1d" stopOpacity=".12" />
          <stop offset="1" stopColor="#b91c1c" stopOpacity=".62" />
        </linearGradient>
      </defs>
      <rect x="-20" y="-20" width="980" height="540" fill="#6d4426" />
      {PLANKS.map((p) => (
        <g key={p.y}>
          <rect x="-20" y={p.y} width="980" height="20" fill="#000" opacity={p.tone * 2} />
          <path d={`M-20 ${p.y}H960`} stroke="#000" strokeOpacity=".22" strokeWidth="1" />
        </g>
      ))}
      <rect x="-20" y="-20" width="980" height="540" fill="url(#scene-sides)" />
      <rect x="0" y="170" width="190" height="160" fill="#1d4ed8" opacity=".45" />
      <rect x="750" y="170" width="190" height="160" fill="#b91c1c" opacity=".45" />
      <CourtLines />
    </svg>
  );
});

function Scene({ kind, art, children }: { kind: 'tactics' | 'gameday'; art: ReactNode; children: ReactNode }) {
  return (
    <div className="scene" data-scene={kind}>
      <div className="scene-bg" aria-hidden="true">
        <div>{art}</div>
      </div>
      {children}
    </div>
  );
}

export function TacticsScene({ plan, children }: { plan: GameplanId; children: ReactNode }) {
  return <Scene kind="tactics" art={<Tactics plan={plan} />}>{children}</Scene>;
}

export function GameDayScene({ children }: { children: ReactNode }) {
  return <Scene kind="gameday" art={<GameDay />}>{children}</Scene>;
}
