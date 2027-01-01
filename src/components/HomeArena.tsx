import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import type { PublicPlayer } from '../types';
import { HOME_BOARD, type BoardPlayer } from '../utils/homeBoard';
import { useAvatarMode } from '../utils/avatarPrefs';
import { PlayerAvatar } from './PlayerCard';

const BUDGET = 20;
const CONFETTI = ['#FF5A1F', '#FFD27A', '#FFFFFF', '#2F6DF2', '#D21F38'];
const COLUMNS = [0, 1, 2, 3, 4];
const ROWS = 4;

interface Bit { x: number; y: number; vx: number; vy: number; angle: number; spin: number; color: string }

const prefersStill = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

const shortName = (name: string) => {
  const [first, ...rest] = name.split(' ');
  return `${first[0]}. ${rest.join(' ')}`;
};

const teamVar = (color: string) => ({ '--team': color }) as CSSProperties;

const asPlayer = (p: BoardPlayer): PublicPlayer => ({
  id: p.id,
  name: p.name,
  primaryPos: p.pos,
  team: p.team,
  teamColor: p.color,
  secondaryColor: p.accent,
  jersey: p.jersey,
});

/** Draft night backdrop for the homepage: tap a name on the board to bring that player on stage. */
export function HomeArena({ children }: { children: ReactNode }) {
  const [selected, setSelected] = useState(0);
  const [bid, setBid] = useState(5);
  const [avatarMode] = useAvatarMode();
  const rootRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const bitsRef = useRef<Bit[]>([]);
  const frameRef = useRef(0);

  useEffect(() => () => cancelAnimationFrame(frameRef.current), []);

  const player = HOME_BOARD[selected];

  const burst = () => {
    const root = rootRef.current;
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!root || !stage || !canvas || !ctx || prefersStill()) return;

    if (!frameRef.current) {
      canvas.width = root.clientWidth;
      canvas.height = root.clientHeight;
    }
    const origin = root.getBoundingClientRect();
    const box = stage.getBoundingClientRect();
    for (const side of [0.12, 0.88]) {
      for (let i = 0; i < 22; i++) {
        bitsRef.current.push({
          x: box.left - origin.left + box.width * side,
          y: box.top - origin.top,
          vx: (Math.random() - 0.5) * 12,
          vy: -3 - Math.random() * 6,
          angle: i,
          spin: (Math.random() - 0.5) * 0.3,
          color: CONFETTI[i % CONFETTI.length],
        });
      }
    }
    if (frameRef.current) return;

    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const b of bitsRef.current) {
        b.vy += 0.16;
        b.vx *= 0.985;
        b.x += b.vx;
        b.y += b.vy;
        b.angle += b.spin;
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.angle);
        ctx.fillStyle = b.color;
        ctx.fillRect(-4, -7, 8, 14);
        ctx.restore();
      }
      bitsRef.current = bitsRef.current.filter((b) => b.y < canvas.height);
      frameRef.current = bitsRef.current.length ? requestAnimationFrame(draw) : 0;
    };
    frameRef.current = requestAnimationFrame(draw);
  };

  const pick = (index: number) => {
    setSelected(index);
    setBid(5);
    burst();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>, rowStep: number, colStep: number) => {
    const step = { ArrowDown: rowStep, ArrowUp: -rowStep, ArrowRight: colStep, ArrowLeft: -colStep }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = (selected + step + HOME_BOARD.length) % HOME_BOARD.length;
    pick(next);
    e.currentTarget.querySelector<HTMLButtonElement>(`[data-index="${next}"]`)?.focus();
  };

  const onPointerMove = (e: PointerEvent<HTMLElement>) => {
    const root = rootRef.current;
    if (e.pointerType === 'touch' || !root) return;
    const box = root.getBoundingClientRect();
    root.style.setProperty('--spot-x', `${e.clientX - box.left}px`);
    root.style.setProperty('--spot-y', `${e.clientY - box.top}px`);
  };

  const nameButton = (index: number) => {
    const p = HOME_BOARD[index];
    const label = shortName(p.name);
    return (
      <button
        key={p.id}
        type="button"
        data-index={index}
        aria-label={p.name}
        aria-pressed={index === selected}
        tabIndex={index === selected ? 0 : -1}
        className={label.length > 13 ? 'is-long' : undefined}
        style={teamVar(p.color)}
        onClick={() => pick(index)}
      >
        <i aria-hidden="true">{index + 1}</i>
        <span>{label}</span>
      </button>
    );
  };

  return (
    <section ref={rootRef} className="hd-arena" aria-labelledby="draft-heading" onPointerMove={onPointerMove}>
      <div className="hd-arena-blur" aria-hidden="true" />
      <div className="hd-arena-scene">
        <img className="hd-arena-img" src="/night-court/draft-day-stage.jpg" alt="" width={1920} height={1092} fetchPriority="high" />
        <div
          className="hd-arena-board"
          role="group"
          aria-label="Draft board. Pick a player to bring them on stage."
          onKeyDown={(e) => onKeyDown(e, 1, ROWS)}
        >
          {COLUMNS.map((c) => (
            <div key={c}>{Array.from({ length: ROWS }, (_, r) => nameButton(c * ROWS + r))}</div>
          ))}
        </div>
        <div ref={stageRef} className="hd-arena-screens" aria-live="polite">
          <div className="hd-arena-face">
            <div key={player.id} className="hd-arena-in">
              {avatarMode === 'caricatures'
                ? <img src={`/caricatures/${player.id}.jpg`} alt="" />
                : <PlayerAvatar player={asPlayer(player)} size="lg" />}
            </div>
          </div>
          <div className="hd-arena-stats" style={teamVar(player.color)}>
            <div key={player.id} className="hd-arena-in">
              <h2>{player.name}</h2>
              <p className="font-mono-num">{player.team} · {player.pos}</p>
              <p>{player.ppg} points, {player.rpg} rebounds, {player.apg} assists</p>
            </div>
          </div>
        </div>
      </div>

      <div
        className="hd-arena-chips"
        role="group"
        aria-label="Pick a player to bring them on stage"
        onKeyDown={(e) => onKeyDown(e, 1, 1)}
      >
        {HOME_BOARD.map((_, i) => nameButton(i))}
      </div>

      <div className="hd-arena-front">
        {children}
        <div className="hd-arena-pay">
          <strong id="arena-pay-label">What would you pay for {player.name}?</strong>
          <div className="hd-arena-bid" role="group" aria-labelledby="arena-pay-label">
            <button type="button" aria-label="Lower bid" disabled={bid <= 1} onClick={() => setBid((b) => b - 1)}>−</button>
            <output className="eb-display">${bid}</output>
            <button type="button" aria-label="Raise bid" disabled={bid >= BUDGET} onClick={() => setBid((b) => b + 1)}>+</button>
          </div>
          <p>
            {bid === BUDGET
              ? 'All in. Nothing left for your other four spots.'
              : `Leaves $${BUDGET - bid} for four more players.`}
          </p>
        </div>
      </div>

      <div className="hd-arena-spot" aria-hidden="true" />
      <canvas ref={canvasRef} className="hd-arena-confetti" aria-hidden="true" />
    </section>
  );
}
