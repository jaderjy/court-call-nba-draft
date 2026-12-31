import { useEffect, useRef, useState } from 'react';
import { ChevronRight, Info, X } from 'lucide-react';
import { canCompleteDynastyRoster, dynastyIdentity, DYNASTY_POSITIONS, dynastyV3RosterAllowed, slotDynastyPlayers } from '../../../shared/dynastyLineup.js';
import { PlayerAvatar } from '../PlayerCard';
import type { Attempt, Board, Boss, BracketPreviewItem, DynastyPlayer } from './types';

function shortSeason(label?: string) {
  if (!label) return '';
  return label;
}

export function DynastyScout({ boss, preview = [], expanded = true }: { boss: Boss; preview?: BracketPreviewItem[]; expanded?: boolean }) {
  return (
    <details className="dv-scout" open={expanded || undefined}>
      <summary>
        <span className="dv-meta">Next opponent</span>
        <strong>{boss.stage || 'First Round'}</strong>
        {boss.styleLabel && <span className="dv-style-pill">{boss.styleLabel}</span>}
        <ChevronRight size={16} aria-hidden="true" />
      </summary>
      <ul className="dv-scout-five">
        {boss.squad.map(player => (
          <li key={player.id}>
            <PlayerAvatar player={player} size="xs" />
            <span className="dv-meta">{player.slot || player.primaryPos}</span>
            <strong>{player.name}</strong>
            <small>{shortSeason(player.seasonLabel || player.team)}</small>
          </li>
        ))}
      </ul>
      {boss.signature && (
        <div className="dv-scout-info">
          <p><strong>{boss.signature.name}</strong> · {boss.signature.desc}</p>
        </div>
      )}
      {preview.length > 0 && (
        <div className="dv-bracket-peek" aria-label="Upcoming opponents">
          <span className="dv-meta">Ahead</span>
          {preview.map(item => (
            <div key={item.round} className="dv-peek-chip">
              <strong>{item.stage}</strong>
              <span>{item.styleLabel}</span>
              <small>{item.keyPlayers.map(k => k.name.split(' ').at(-1)).join(' · ')}</small>
            </div>
          ))}
        </div>
      )}
    </details>
  );
}

export function DynastyDraftBoard({
  board, attempt, selected, sixthMan, systemNotice, onDismissSystemNotice, onSelect, onSelectSixth, busy, syncPending = false, onSubmit,
}: {
  board: Board;
  attempt: Attempt | null;
  selected: DynastyPlayer[];
  sixthMan: DynastyPlayer | null;
  systemNotice?: string;
  onDismissSystemNotice?: () => void;
  onSelect: (players: DynastyPlayer[]) => void;
  onSelectSixth: (player: DynastyPlayer | null) => void;
  busy: boolean;
  syncPending?: boolean;
  onSubmit: (starters: DynastyPlayer[], sixth: DynastyPlayer | null) => void;
}) {
  const [position, setPosition] = useState<string>('PG');
  const [inspect, setInspect] = useState<DynastyPlayer | null>(null);
  const [notice, setNotice] = useState('');
  const [addingSixth, setAddingSixth] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);

  const cap = attempt?.cap ?? board.rule.budget;
  const activeSystems = (attempt?.systems || []).map(s => s.id);
  const sixthUnlocked = Boolean(attempt?.sixthUnlocked);
  const effectiveSixth = sixthUnlocked ? sixthMan : null;
  const spent = selected.reduce((sum, p) => sum + p.capCost, 0) + (effectiveSixth ? effectiveSixth.capCost : 0);
  const remaining = cap - spent;
  const alternatives = board.rows.flatMap(row => row.players).concat(attempt?.recruited || []);
  const slotted = slotDynastyPlayers(selected, board.rule, 0, activeSystems) || [];
  const continuity = attempt?.continuity || {};

  useEffect(() => {
    if (!sixthUnlocked) {
      setAddingSixth(false);
      if (sixthMan) onSelectSixth(null);
    }
  }, [sixthUnlocked, sixthMan, onSelectSixth]);

  useEffect(() => {
    if (inspect && !dialog.current?.open) dialog.current?.showModal();
  }, [inspect]);

  function toggle(player: DynastyPlayer) {
    const id = dynastyIdentity(player);
    onDismissSystemNotice?.();
    if (addingSixth && sixthUnlocked) {
      if (selected.some(p => dynastyIdentity(p) === id)) {
        setNotice('That player is already starting.');
        return;
      }
      if (effectiveSixth && dynastyIdentity(effectiveSixth) === id) {
        onSelectSixth(null);
        setNotice('');
        return;
      }
      if (selected.length === 5 && !dynastyV3RosterAllowed(selected, player, board.rule, cap, activeSystems)) {
        setNotice('Not enough cap room for that 6th Man.');
        return;
      }
      if (player.capCost > cap - selected.reduce((s, p) => s + p.capCost, 0)) {
        setNotice('Not enough cap room left.');
        return;
      }
      onSelectSixth(player);
      setAddingSixth(false);
      setNotice('');
      return;
    }

    if (effectiveSixth && dynastyIdentity(effectiveSixth) === id) {
      onSelectSixth(null);
      setNotice('');
      return;
    }
    const present = selected.find(p => dynastyIdentity(p) === id);
    const next = present ? selected.filter(p => p.id !== present.id) : [...selected, player];
    if (present || canCompleteDynastyRoster(next, alternatives, board.rule, cap - (effectiveSixth ? effectiveSixth.capCost : 0))) {
      onSelect(next);
      setNotice('');
    } else {
      setNotice(next.length > 5 ? 'Swap a starter out first.' : 'No legal five fits under the cap with that pick.');
    }
  }

  function card(player: DynastyPlayer) {
    const chosen = selected.some(p => p.id === player.id);
    const isSixth = effectiveSixth?.id === player.id;
    const unavailable = !chosen && !isSixth && (
      ((!addingSixth || !sixthUnlocked) && selected.length >= 5) || player.capCost > remaining
    );
    const cont = continuity[dynastyIdentity(player)] || 0;
    const dual = player.eligiblePos && player.eligiblePos.length > 1 ? `${player.eligiblePos[0]}/${player.eligiblePos[1]}` : null;

    return (
      <div
        key={player.id}
        className="dv-player"
        data-position={player.boardPos || player.primaryPos}
        data-selected={chosen || isSixth}
        data-sixth={isSixth}
        data-premium={player.capCost === 6}
      >
        <button
          type="button"
          className="dv-player-pick"
          aria-pressed={chosen || isSixth}
          aria-label={`${player.name}, ${player.seasonLabel || player.team}, $${player.capCost}`}
          aria-disabled={unavailable}
          onClick={() => toggle(player)}
        >
          <PlayerAvatar player={player} size="sm" />
          <span className="dv-player-copy">
            <strong>{player.name}</strong>
            <small className="dv-card-season">
              {player.seasonLabel || player.team}
              {dual && <span className="dv-dual-tag">{dual}</span>}
              {cont > 0 && <span className="dv-cont-tag" title={`${cont} round continuity`}>🔥{cont}</span>}
              {isSixth && <span className="dv-sixth-tag">6TH</span>}
            </small>
          </span>
          <span className="dv-price">${player.capCost}</span>
        </button>
        <button className="dv-card-info" type="button" aria-label={`Stats for ${player.name}`} onClick={() => setInspect(player)}>
          <Info size={14} aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <section className="dv-draft" aria-label="Draft board">
      <div className="dv-section-head">
        <h2>{attempt?.round && attempt.round > 1 ? `Round ${attempt.round} Roster` : 'Build your five'}</h2>
        <p>{attempt?.round && attempt.round > 1 ? 'Swap dollar-for-dollar, or fill your optional 6th Man.' : 'Pick five players under the cap. Every card is a real season.'}</p>
      </div>

      <div className="dv-fit-banner" role="note">
        <strong>Ratings stay hidden.</strong> Team fit, spacing, and usage clash beat five random stars.
      </div>
      <p className="dv-notice" role="status" aria-live="polite">{systemNotice || '\u00A0'}</p>

      <div className="dv-position-tabs" aria-label="Board positions">
        {DYNASTY_POSITIONS.map(pos => (
          <button key={pos} type="button" aria-pressed={position === pos} onClick={() => setPosition(pos)}>{pos}</button>
        ))}
      </div>

      <div className="dv-card-grid" data-position={position}>
        {DYNASTY_POSITIONS.map(pos => <span className="dv-column" key={pos}>{pos}</span>)}
        {board.rows.flatMap(row => row.players.map(card))}
      </div>

      {!!attempt?.recruited.length && (
        <section className="dv-recruits">
          <h3>Free Agent Shelf</h3>
          <div className="dv-recruits-grid">{attempt.recruited.map(card)}</div>
        </section>
      )}

      <div className="dv-dock">
        <div className="dv-dock-inner">
          <ul aria-label="Selected lineup" data-has-sixth={sixthUnlocked}>
            {board.rule.slots.map((slot, index) => {
              const assigned = slotted[index];
              const lastName = assigned ? assigned.player.name.split(' ').at(-1) : '';
              return (
                <li key={index}>
                  <span>{slot}</span>
                  {assigned ? (
                    <button
                      type="button"
                      onClick={() => toggle(assigned.player)}
                      aria-label={`Remove ${assigned.player.name}`}
                      title={assigned.player.name}
                      data-fit-warning={assigned.penalty >= 5}
                    >
                      {lastName}
                      <X size={11} aria-hidden="true" />
                    </button>
                  ) : <small>Open</small>}
                </li>
              );
            })}
            {sixthUnlocked && (
              <li className="dv-dock-sixth" data-picking={addingSixth}>
                <span>6TH</span>
                {effectiveSixth ? (
                  <button type="button" onClick={() => onSelectSixth(null)} title={effectiveSixth.name}>
                    {effectiveSixth.name.split(' ').at(-1)} <X size={11} aria-hidden="true" />
                  </button>
                ) : (
                  <button type="button" className="dv-sixth-add" onClick={() => setAddingSixth(v => !v)}>
                    {addingSixth ? 'Cancel' : '+ Add'}
                  </button>
                )}
              </li>
            )}
          </ul>
          <div className="dv-dock-action">
            <strong aria-live="polite" className="dv-money">
              ${remaining} <small>{selected.length}/5{effectiveSixth ? '+1' : ''}</small>
            </strong>
            <button
              type="button"
              className="dv-primary"
              disabled={busy || syncPending || selected.length !== 5}
              aria-busy={busy || syncPending || undefined}
              onClick={() => onSubmit(selected, effectiveSixth)}
            >
              {busy ? 'Locking…' : syncPending ? 'Syncing run…' : 'Lock five'}
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
        <p className="dv-notice" role="status" aria-live="polite">{notice || '\u00A0'}</p>
      </div>

      <dialog className="dv-player-dialog" ref={dialog} onClose={() => setInspect(null)} aria-labelledby="dv-player-dialog-title">
        {inspect && (
          <>
            <button type="button" className="dv-dialog-close" aria-label="Close card" onClick={() => dialog.current?.close()}><X size={20} /></button>
            <PlayerAvatar player={inspect} size="lg" />
            <p className="dv-meta">{inspect.seasonLabel || inspect.team} · {inspect.eligiblePos?.join('/') || inspect.primaryPos}</p>
            <h2 id="dv-player-dialog-title">{inspect.name}</h2>
            <p><span className="dv-price">${inspect.capCost}</span></p>
            {!!inspect.traits?.length && <p className="dv-dialog-traits">{inspect.traits.join(' · ')}</p>}
            {inspect.statLine && (
              <dl>
                {inspect.statLine.points != null && <div><dt>PPG</dt><dd>{inspect.statLine.points.toFixed(1)}</dd></div>}
                {inspect.statLine.rebounds != null && <div><dt>RPG</dt><dd>{inspect.statLine.rebounds.toFixed(1)}</dd></div>}
                {inspect.statLine.assists != null && <div><dt>APG</dt><dd>{inspect.statLine.assists.toFixed(1)}</dd></div>}
              </dl>
            )}
          </>
        )}
      </dialog>
    </section>
  );
}
