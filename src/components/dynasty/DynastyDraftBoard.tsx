import { useEffect, useRef, useState } from 'react';
import { ChevronRight, Info, X } from 'lucide-react';
import { canCompleteDynastyRoster, dynastyIdentity, DYNASTY_POSITIONS, slotDynastyPlayers } from '../../../shared/dynastyLineup.js';
import { PlayerAvatar } from '../PlayerCard';
import type { Attempt, Board, Boss, DynastyPlayer } from './types';

export function DynastyScout({ boss, expanded = false }: { boss: Boss; expanded?: boolean }) {
  return (
    <details className="dv-scout" open={expanded || undefined}>
      <summary><span className="dv-meta">Opponent scouting</span><strong>{boss.name}</strong>{boss.stage && <small>{boss.stage}</small>}<ChevronRight size={16} aria-hidden="true" /></summary>
      <ul className="dv-scout-five">
        {boss.squad.map(player => <li key={player.id}>
          <PlayerAvatar player={player} size="xs" />
          <span className="dv-meta">{player.slot || player.primaryPos}</span><strong>{player.name}</strong>
          <small>{player.seasonLabel || player.team} · {player.role || player.primaryPos}</small>
        </li>)}
      </ul>
      <div className="dv-scout-info">
        <p>{boss.strength}</p>
        {boss.weakness && <p>{boss.weakness}</p>}
        {boss.signature && <p><strong>{boss.signature.name}</strong> · {boss.signature.desc}</p>}
      </div>
    </details>
  );
}

export function DynastyDraftBoard({ board, attempt, selected, onSelect, busy, onSubmit }: {
  board: Board;
  attempt: Attempt | null;
  selected: DynastyPlayer[];
  onSelect: (players: DynastyPlayer[]) => void;
  busy: boolean;
  onSubmit: (selected: DynastyPlayer[], schemeId: string) => void;
}) {
  const [position, setPosition] = useState<string>('PG');
  const [inspect, setInspect] = useState<DynastyPlayer | null>(null);
  const [scheme, setScheme] = useState('grit-and-grind');
  const [notice, setNotice] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const cap = attempt?.cap ?? board.rule.budget;
  const remaining = cap - selected.reduce((total, player) => total + player.capCost, 0);
  const alternatives = board.rows.flatMap(row => row.players).concat(attempt?.recruited || []);
  const slotted = slotDynastyPlayers(selected, board.rule, attempt?.perks.find(p => p.id === 'draft-wire')?.tier || 0) || [];
  const size = selected.length;
  useEffect(() => {
    if (inspect && !dialog.current?.open) dialog.current?.showModal();
  }, [inspect]);

  function toggle(player: DynastyPlayer) {
    const present = selected.find(p => dynastyIdentity(p) === dynastyIdentity(player));
    const next = present ? selected.filter(p => p.id !== present.id) : [...selected, player];
    if (present || canCompleteDynastyRoster(next, alternatives, board.rule, cap)) {
      onSelect(next);
      setNotice('');
    } else {
      setNotice(next.length > 5 ? 'Move a starter out first.' : 'That pick would leave no legal five under this cap.');
    }
  }

  function card(player: DynastyPlayer) {
    const chosen = selected.some(p => p.id === player.id);
    const unavailable = !chosen && (size >= 5 || player.capCost > remaining);
    return (
      <div key={player.id} className="dv-player" data-position={player.boardPos || player.primaryPos} data-selected={chosen} data-premium={player.capCost === 6}>
        <button type="button" className="dv-player-pick" aria-pressed={chosen}
          aria-label={`${player.name}, ${player.seasonLabel || player.team || player.primaryPos}, $${player.capCost}`}
          aria-disabled={unavailable} onClick={() => toggle(player)}>
          <PlayerAvatar player={player} size="sm" />
          <span className="dv-player-copy"><strong>{player.name}</strong><small>{player.seasonLabel || player.team} · {player.role || player.primaryPos}</small></span>
          <span className="dv-price">${player.capCost}</span>
        </button>
        <button className="dv-card-info" type="button" aria-label={`Scout ${player.name}`} onClick={() => setInspect(player)}>
          <Info size={15} aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <section className="dv-draft" aria-label="Draft board">
      <div className="dv-section-head"><h2>{attempt?.round ? 'Set your five' : 'Build your five'}</h2><p>Fit five players under the cap.</p></div>
      <div className="dv-position-tabs" aria-label="Board positions">
        {DYNASTY_POSITIONS.map(pos => <button key={pos} type="button" aria-pressed={position === pos} onClick={() => setPosition(pos)}>{pos}</button>)}
      </div>
      <div className="dv-card-grid" data-position={position}>
        {DYNASTY_POSITIONS.map(pos => <span className="dv-column" key={pos}>{pos}</span>)}
        {board.rows.flatMap(row => row.players.map(card))}
      </div>
      {!!attempt?.recruited.length && <section className="dv-recruits">
        <h2>Free agent shelf</h2><div className="dv-recruits-grid">{attempt.recruited.map(card)}</div>
      </section>}
      {board.rule.preScheme && <label className="dv-select">Pre-series scheme
        <select value={scheme} onChange={event => setScheme(event.target.value)}>
          <option value="grit-and-grind">Grit &amp; Grind</option>
          <option value="seven-seconds">7 Seconds or Less</option>
          <option value="switch-iso">Switch-Everything Iso</option>
        </select>
      </label>}
      <div className="dv-dock">
        <div className="dv-dock-inner">
          <ul aria-label="Selected lineup">
            {board.rule.slots.map((slot, index) => {
              const assigned = slotted[index];
              return <li key={index}><span>{slot}</span>{assigned ? <button type="button" onClick={() => toggle(assigned.player)}
                aria-label={`Remove ${assigned.player.name}`} title={assigned.player.name}
                data-fit-warning={assigned.penalty >= 5}>{assigned.player.name}<X size={12} aria-hidden="true" /></button> : <small>Open</small>}</li>;
            })}
          </ul>
          <div className="dv-dock-action">
            <strong aria-live="polite" className="dv-money">${remaining} left <small>{size}/5</small></strong>
            <button type="button" className="dv-primary" disabled={busy || size !== 5}
              onClick={() => onSubmit(selected, scheme)}>{busy ? 'Joining…' : 'Tip off'}<ChevronRight size={17} aria-hidden="true" /></button>
          </div>
        </div>
        {!!notice && <p className="dv-notice" role="status">{notice}</p>}
      </div>
      <dialog className="dv-player-dialog" ref={dialog} onClose={() => setInspect(null)} aria-labelledby="dv-player-dialog-title">
        {inspect && <>
          <button type="button" className="dv-dialog-close" aria-label="Close scout report" onClick={() => dialog.current?.close()}><X size={20}/></button>
          <PlayerAvatar player={inspect} size="lg" />
          <p className="dv-meta">{inspect.seasonLabel || inspect.team} · {inspect.eligiblePos?.join('/') || inspect.primaryPos}</p>
          <h2 id="dv-player-dialog-title">{inspect.name}</h2>
          <p>{inspect.role} · <span className="dv-price">${inspect.capCost}</span></p>
          {!!inspect.traits?.length && <p>{inspect.traits.join(' · ')}</p>}
          {inspect.statLine && <dl>{Object.entries(inspect.statLine).map(([key,value]) => value != null &&
            <div key={key}><dt>{key}</dt><dd>{value.toFixed(1)}</dd></div>)}</dl>}
        </>}
      </dialog>
    </section>
  );
}
