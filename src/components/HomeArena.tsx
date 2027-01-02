import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import type { PublicPlayer } from '../types';
import { HOME_BOARD, type BoardPlayer } from '../utils/homeBoard';
import { useAvatarMode } from '../utils/avatarPrefs';
import { PlayerAvatar } from './PlayerCard';

const CONFETTI = ['#FF5A1F', '#FFD27A', '#FFFFFF', '#2F6DF2', '#D21F38'];
const COLUMNS = [0, 1, 2, 3, 4];
const ROWS = 4;
const NARROW_BOARD_MQ = '(max-width: 639px)';
const PHONE_VISIBLE_PLAYERS = 12;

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
  const [avatarMode] = useAvatarMode();
  const rootRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const bitsRef = useRef<Bit[]>([]);
  const frameRef = useRef(0);

  useEffect(() => () => cancelAnimationFrame(frameRef.current), []);

  useEffect(() => {
    const mq = window.matchMedia?.(NARROW_BOARD_MQ);
    if (!mq) return;
    const onChange = () => {
      if (mq.matches) {
        setSelected((cur) => (cur >= PHONE_VISIBLE_PLAYERS ? 0 : cur));
      }
    };
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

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
    burst();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowDown: 1, ArrowUp: -1, ArrowRight: ROWS, ArrowLeft: -ROWS }[e.key];
    if (!step) return;
    e.preventDefault();
    const count = window.matchMedia?.(NARROW_BOARD_MQ).matches
      ? PHONE_VISIBLE_PLAYERS
      : HOME_BOARD.length;
    const current = selected >= count ? 0 : selected;
    const next = (current + step + count) % count;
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
    return (
      <button
        key={p.id}
        type="button"
        data-index={index}
        aria-label={p.name}
        aria-pressed={index === selected}
        tabIndex={index === selected ? 0 : -1}
        style={teamVar(p.color)}
        onClick={() => pick(index)}
      >
        <i aria-hidden="true">{index + 1}</i>
        <span>{p.label ?? shortName(p.name)}</span>
      </button>
    );
  };

  return (
    <section ref={rootRef} className="hd-arena" aria-labelledby="draft-heading" onPointerMove={onPointerMove}>
      <div className="hd-arena-scene">
        <div className="hd-arena-far is-outer" aria-hidden="true" />
        <div className="hd-arena-far is-near" aria-hidden="true" />
        <div className="hd-arena-sign" aria-hidden="true" />
        <img className="hd-arena-img" src="/night-court/draft-day-stage-v2.jpg" alt="" width={1920} height={1092} fetchPriority="high" />
        <div
          className="hd-arena-board"
          role="group"
          aria-label="Draft board. Pick a player to bring them on stage."
          onKeyDown={onKeyDown}
        >
          {COLUMNS.map((c) => (
            <div key={c}>{Array.from({ length: ROWS }, (_, r) => nameButton(c * ROWS + r))}</div>
          ))}
        </div>
        <div ref={stageRef} className="hd-arena-screens" aria-live="polite">
          <div className="hd-arena-face" style={teamVar(player.color)}>
            <div key={player.id} className="hd-arena-in">
              <strong aria-hidden="true">{player.jersey}</strong>
              {avatarMode === 'caricatures'
                ? <img src={`/caricatures/${player.id}.jpg`} alt="" />
                : <PlayerAvatar player={asPlayer(player)} size="lg" />}
            </div>
          </div>
          <div className="hd-arena-stats" style={teamVar(player.color)}>
            <div key={player.id} className="hd-arena-in">
              <div className="hd-arena-name" style={{ '--len': Math.max(...player.name.split(' ').map((w) => w.length)) } as CSSProperties}>{player.name}</div>
              <p className="font-mono-num">{player.team} · {player.pos}</p>
              <p>{player.ppg} pts, {player.rpg} reb, {player.apg} ast</p>
            </div>
          </div>
        </div>
      </div>

      <div className="hd-arena-front">
        {children}
      </div>

      <div className="hd-arena-spot" aria-hidden="true" />
      <canvas ref={canvasRef} className="hd-arena-confetti" aria-hidden="true" />
    </section>
  );
}
