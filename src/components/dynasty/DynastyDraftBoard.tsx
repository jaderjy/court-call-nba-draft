import { useEffect, useRef, useState } from 'react';
import { Check, ChevronRight, Info, X } from 'lucide-react';
import { canCompleteDynastyRoster, dynastyIdentity, DYNASTY_POSITIONS, dynastyV3RosterAllowed, slotDynastyPlayers } from '../../../shared/dynastyLineup.js';
import { capChangeNote } from '../../../shared/dynastyV3Catalog.js';
import { normalizeSeasonLabel, normalizeTeamCode } from '../../utils/teamCode';
import { PlayerAvatar } from '../PlayerCard';
import type { Attempt, Board, Boss, BracketPreviewItem, DynastyPlayer } from './types';
import { formatPositions } from '../../utils/positions';
import { lastNameOf } from '../../utils/playerName';

function shortSeason(label?: string) {
  if (!label) return '';
  return normalizeSeasonLabel(label);
}

export function DynastyScout({ boss, preview = [], expanded = true }: { boss: Boss; preview?: BracketPreviewItem[]; expanded?: boolean }) {
  return (
    <details className="dv-scout" open={expanded || undefined}>
      <summary>
        <span className="dv-meta">Current opponent</span>
        <strong>{boss.stage || 'First Round'}</strong>
        {boss.styleLabel && <span className="dv-style-pill">{boss.styleLabel}</span>}
        <ChevronRight size={16} aria-hidden="true" />
      </summary>
      <ul className="dv-scout-five">
        {boss.squad.map((player) => (
          <li key={player.id}>
            <PlayerAvatar player={player} size="xs" />
            <span className="dv-meta">{player.slot || player.primaryPos}</span>
            <strong>{player.name}</strong>
            <small>{shortSeason(player.seasonLabel || normalizeTeamCode(player.team))}</small>
          </li>
        ))}
      </ul>
      {boss.signature && (
        <div className="dv-scout-info">
          <p><strong>{boss.signature.name}</strong> · {boss.signature.desc}</p>
        </div>
      )}
      {preview.length > 0 && (
        <div className="dv-bracket-peek" aria-label="Upcoming provisional opponents">
          <div className="dv-bracket-peek-head">
            <span className="dv-meta">Upcoming (provisional)</span>
            <small>May change as you recruit</small>
          </div>
          <div className="dv-bracket-peek-list">
            {preview.map((item) => (
              <div key={item.round} className="dv-peek-chip">
                <strong>{item.stage}</strong>
                <span>{item.styleLabel}</span>
                <small>{item.keyPlayers.map((k) => lastNameOf(k.name)).join(' · ')}</small>
              </div>
            ))}
          </div>
        </div>
      )}
    </details>
  );
}

export function DynastyDraftBoard({
  board,
  attempt,
  selected: pickedStarters,
  sixthMan: pickedSixth,
  stageLabel,
  systemNotice,
  moveError = '',
  onDismissSystemNotice,
  onClearMoveError,
  onSelect,
  onSelectSixth,
  busy,
  syncPending = false,
  onSubmit,
}: {
  board: Board;
  attempt: Attempt | null;
  selected: DynastyPlayer[];
  sixthMan: DynastyPlayer | null;
  stageLabel?: string;
  systemNotice?: string;
  moveError?: string;
  onDismissSystemNotice?: () => void;
  onClearMoveError?: () => void;
  onSelect: (players: DynastyPlayer[]) => void;
  onSelectSixth: (player: DynastyPlayer | null) => void;
  busy: boolean;
  syncPending?: boolean;
  onSubmit: (starters: DynastyPlayer[], sixth: DynastyPlayer | null, simSeries: boolean) => void;
}) {
  const [position, setPosition] = useState<string>('PG');
  const [inspect, setInspect] = useState<DynastyPlayer | null>(null);
  const [notice, setNotice] = useState('');
  const [selectionStatus, setSelectionStatus] = useState('');
  const [addingSixth, setAddingSixth] = useState(false);
  const [dockHeight, setDockHeight] = useState(112);
  const [popId, setPopId] = useState<string | null>(null);
  const [shakeId, setShakeId] = useState<string | null>(null);
  const [budgetPulse, setBudgetPulse] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);
  const alertRef = useRef<HTMLParagraphElement>(null);
  const popTimerRef = useRef<number | null>(null);
  const shakeTimerRef = useRef<number | null>(null);
  const pulseTimerRef = useRef<number | null>(null);

  const cap = attempt?.cap ?? board.rule.budget;
  const alternatives = board.rows.flatMap((row) => row.players).concat(attempt?.recruited || []);
  // Always use today's price: Act II raises can land after a player was picked.
  const priced = (p: DynastyPlayer) => alternatives.find((a) => a.id === p.id) || p;
  const selected = pickedStarters.map(priced);
  const sixthMan = pickedSixth && priced(pickedSixth);
  const activeSystems = (attempt?.systems || []).map((s) => s.id);
  const sixthUnlocked = Boolean(attempt?.sixthUnlocked);
  const hasIronman = activeSystems.includes('thibs-ironman');
  const isRetool = Boolean(attempt && (attempt.status === 'locker' || attempt.round > 1));
  const effectiveSixth = sixthUnlocked ? sixthMan : null;
  const startersSpend = selected.reduce((sum, p) => sum + p.capCost, 0);
  const spent = startersSpend + (effectiveSixth ? effectiveSixth.capCost : 0);
  const remaining = cap - spent;
  const slotted = slotDynastyPlayers(selected, board.rule, 0, activeSystems) || [];
  const continuity = attempt?.continuity || {};
  const inlineAlert = moveError || notice;

  useEffect(() => {
    if (!sixthUnlocked) {
      setAddingSixth(false);
      if (sixthMan) onSelectSixth(null);
    }
  }, [sixthUnlocked, sixthMan, onSelectSixth]);

  useEffect(() => {
    if (inspect && !dialog.current?.open) dialog.current?.showModal();
  }, [inspect]);

  // Measure sticky dock height so bottom player rows and keyboard focus are never covered (#17).
  useEffect(() => {
    const el = dockRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const sync = () => {
      const h = Math.ceil(el.getBoundingClientRect().height);
      if (h > 0) setDockHeight(h);
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (moveError) {
      alertRef.current?.focus();
    }
  }, [moveError]);

  useEffect(() => () => {
    if (popTimerRef.current) window.clearTimeout(popTimerRef.current);
    if (shakeTimerRef.current) window.clearTimeout(shakeTimerRef.current);
    if (pulseTimerRef.current) window.clearTimeout(pulseTimerRef.current);
  }, []);

  function triggerPop(playerId: string) {
    setPopId(null);
    if (popTimerRef.current) window.clearTimeout(popTimerRef.current);
    window.requestAnimationFrame(() => {
      setPopId(playerId);
      popTimerRef.current = window.setTimeout(() => setPopId(null), 190);
    });
  }

  function triggerPriceShake(playerId: string) {
    setShakeId(null);
    if (shakeTimerRef.current) window.clearTimeout(shakeTimerRef.current);
    window.requestAnimationFrame(() => {
      setShakeId(playerId);
      shakeTimerRef.current = window.setTimeout(() => setShakeId(null), 260);
    });
  }

  function triggerBudgetPulse(nextRem: number, nextCount: number) {
    if (nextRem > 2 && nextCount < 5) return;
    setBudgetPulse(false);
    if (pulseTimerRef.current) window.clearTimeout(pulseTimerRef.current);
    window.requestAnimationFrame(() => {
      setBudgetPulse(true);
      pulseTimerRef.current = window.setTimeout(() => setBudgetPulse(false), 460);
    });
  }

  function isPlayerUnavailable(player: DynastyPlayer): boolean {
    const chosen = selected.some((p) => p.id === player.id);
    const isSixth = effectiveSixth?.id === player.id;
    if (chosen || isSixth) return false;
    if (addingSixth && sixthUnlocked) {
      if (selected.length === 5) {
        return !dynastyV3RosterAllowed(selected, player, board.rule, cap, activeSystems);
      }
      return player.capCost > cap - startersSpend;
    }
    if (selected.length >= 5) return true;
    const id = dynastyIdentity(player);
    if (selected.some((p) => dynastyIdentity(p) === id)) return true;
    return !canCompleteDynastyRoster(
      [...selected, player],
      alternatives,
      board.rule,
      cap - (effectiveSixth ? effectiveSixth.capCost : 0)
    );
  }

  function rejectWithFocus(msg: string) {
    setNotice(msg);
    window.requestAnimationFrame(() => alertRef.current?.focus());
  }

  function toggle(player: DynastyPlayer) {
    const id = dynastyIdentity(player);
    onDismissSystemNotice?.();
    onClearMoveError?.();
    if (addingSixth && sixthUnlocked) {
      if (selected.some((p) => dynastyIdentity(p) === id)) {
        rejectWithFocus('That player is already starting.');
        return;
      }
      if (effectiveSixth && dynastyIdentity(effectiveSixth) === id) {
        onSelectSixth(null);
        setNotice('');
        setSelectionStatus(`Removed ${player.name} from 6th Man. $${cap - startersSpend} left.`);
        return;
      }
      if (selected.length === 5 && !dynastyV3RosterAllowed(selected, player, board.rule, cap, activeSystems)) {
        triggerPriceShake(player.id);
        rejectWithFocus('Not enough cap room for that 6th Man.');
        return;
      }
      if (player.capCost > cap - startersSpend) {
        triggerPriceShake(player.id);
        rejectWithFocus('Not enough cap room left.');
        return;
      }
      onSelectSixth(player);
      triggerPop(player.id);
      triggerBudgetPulse(cap - startersSpend - player.capCost, selected.length);
      setAddingSixth(false);
      setNotice('');
      setSelectionStatus(`${player.name} added as 6th Man. $${cap - startersSpend - player.capCost} left.`);
      return;
    }

    if (effectiveSixth && dynastyIdentity(effectiveSixth) === id) {
      onSelectSixth(null);
      triggerPop(player.id);
      setNotice('');
      setSelectionStatus(`Removed ${player.name} from 6th Man. $${cap - startersSpend} left.`);
      return;
    }
    const present = selected.find((p) => dynastyIdentity(p) === id);
    const next = present ? selected.filter((p) => p.id !== present.id) : [...selected, player];
    if (present || canCompleteDynastyRoster(next, alternatives, board.rule, cap - (effectiveSixth ? effectiveSixth.capCost : 0))) {
      onSelect(next);
      triggerPop(player.id);
      setNotice('');
      const nextSpend = next.reduce((sum, p) => sum + p.capCost, 0) + (effectiveSixth ? effectiveSixth.capCost : 0);
      const nextRem = cap - nextSpend;
      triggerBudgetPulse(nextRem, next.length);
      const openCount = Math.max(0, 5 - next.length);
      if (present) {
        setSelectionStatus(`Removed ${player.name}. $${nextRem} left · ${openCount} open.`);
      } else {
        const nextSlots = slotDynastyPlayers(next, board.rule, 0, activeSystems) || [];
        const assignedSlot = nextSlots.findIndex((s) => s?.player.id === player.id);
        const slotName = assignedSlot >= 0 ? board.rule.slots[assignedSlot] : (player.boardPos || player.primaryPos);
        setSelectionStatus(`${player.name} placed at ${slotName}. $${nextRem} left · ${openCount} open.`);
        // Phones show one position at a time, so move on to the next one without a pick.
        const covered = new Set<string>(next.map((p) => p.boardPos || p.primaryPos));
        const start = DYNASTY_POSITIONS.findIndex((pos) => pos === position);
        const open = [1, 2, 3, 4].map((step) => DYNASTY_POSITIONS[(start + step) % 5]).find((pos) => !covered.has(pos));
        if (open && next.length < 5) setPosition(open);
      }
    } else {
      triggerPriceShake(player.id);
      rejectWithFocus(next.length > 5 ? 'Swap a starter out first.' : 'No legal five fits under the cap with that pick.');
    }
  }

  function card(player: DynastyPlayer) {
    const chosen = selected.some((p) => p.id === player.id);
    const isSixth = effectiveSixth?.id === player.id;
    const isPicked = chosen || isSixth;
    const unavailable = isPlayerUnavailable(player);
    const cont = continuity[dynastyIdentity(player)] || 0;
    const dual = player.eligiblePos && player.eligiblePos.length > 1 ? formatPositions({ eligiblePos: player.eligiblePos.slice(0, 2) }) : null;
    const seasonDisplay = shortSeason(player.seasonLabel || normalizeTeamCode(player.team));
    const isPopping = popId === player.id;
    const isShaking = shakeId === player.id;

    return (
      <div
        key={player.id}
        className={`dv-player min-w-0${isPopping ? ' dv-card-pop' : ''}`}
        data-position={player.boardPos || player.primaryPos}
        data-selected={isPicked}
        data-sixth={isSixth}
        data-cost={Math.min(6, player.capCost)}
        data-premium={player.capCost >= 5}
      >
        <button
          type="button"
          className="dv-player-pick min-w-0"
          aria-pressed={isPicked}
          aria-label={`${player.name}, ${seasonDisplay}, $${player.capCost}${unavailable ? ', unavailable' : ''}`}
          aria-disabled={unavailable}
          onClick={() => toggle(player)}
        >
          <span className="dv-player-avatar-wrap">
            <PlayerAvatar player={player} size="sm" />
          </span>
          <span className="dv-player-copy min-w-0">
            <strong className="truncate" title={player.name}>{player.name}</strong>
            <small className="dv-card-season">
              <span>{seasonDisplay}</span>
              {dual && <span className="dv-dual-tag">{dual}</span>}
              {cont > 0 && <span className="dv-cont-tag" title={`${cont} round continuity`}>+{cont}</span>}
              {isSixth && <span className="dv-sixth-tag">6TH</span>}
            </small>
          </span>
          <span className="dv-price-stack">
            <span className={`dv-price${isShaking ? ' hd-micro-shake' : ''}`}>${player.capCost}</span>
            {player.draftCost && <s className="dv-price-was">${player.draftCost}</s>}
            {isPicked && (
              <span className="dv-check-badge" aria-hidden="true">
                <Check size={10} strokeWidth={3} />
              </span>
            )}
          </span>
        </button>
        <button className="dv-card-info" type="button" aria-label={`Stats for ${player.name}`} onClick={() => setInspect(player)}>
          <Info size={13} aria-hidden="true" />
        </button>
      </div>
    );
  }

  const prepRound = attempt?.locker?.nextRound ?? attempt?.round ?? 1;
  const capNote = isRetool ? capChangeNote(prepRound, board.rule, board.curveId).note : '';
  const canSubmit = selected.length === 5 && remaining >= 0 && !busy && !syncPending;

  const headingText = isRetool
    ? `${stageLabel || `Round ${attempt?.round || 1}`} Lineup`
    : 'Build your five';

  const subtitleText = board.strategy && prepRound === 5
    ? 'Returning players cost more now: $3 to $4, $4 to $5, $5 to $7, $6 to $8.'
    : !isRetool
    ? 'Pick five players under the cap. Every card is a real season.'
    : sixthUnlocked
      ? 'Swap dollar-for-dollar, or add an optional 6th Man.'
      : hasIronman
        ? 'Swap dollar-for-dollar. Short Rotation locks the bench.'
        : 'Swap dollar-for-dollar. 6th Man unlocks after First Round.';

  return (
    <section
      className="dv-draft"
      aria-label="Draft board"
      style={{
        paddingBottom: `calc(${dockHeight}px + env(safe-area-inset-bottom) + 16px)`,
        scrollPaddingBottom: `calc(${dockHeight}px + env(safe-area-inset-bottom) + 16px)`,
      }}
    >
      <div className="dv-section-head">
        <h2 data-phase-heading tabIndex={-1}>{headingText}</h2>
        <p>{subtitleText}</p>
        {board.strategy && <p className="dv-touch-rule" data-retool={isRetool}>Two or more ball-dominant stars slow your offense unless you hold Spurs Motion.</p>}
        <span className="dv-fit-pill" role="note" data-cap={Boolean(capNote)}>
          {capNote ? `Cap $${cap} · ${capNote}` : 'Player ratings stay hidden · Team OVR shows after each round'}
        </span>
      </div>
      {(systemNotice || selectionStatus) && (
        <p className="dv-notice" role="status" aria-live="polite">{systemNotice || selectionStatus}</p>
      )}
      {!(systemNotice || selectionStatus) && (
        <p className="dv-notice dv-visually-hidden" role="status" aria-live="polite">{'\u00A0'}</p>
      )}

      <p className="dv-filter-helper dv-visually-hidden">
        Browse by position. We&rsquo;ll fit each pick into an open {board.rule.slots.join(' / ')} spot.
      </p>
      <div className="dv-position-tabs" aria-label="Board positions">
        {DYNASTY_POSITIONS.map((pos) => (
          <button key={pos} type="button" aria-pressed={position === pos} onClick={() => setPosition(pos)}>
            {pos}{selected.some((p) => (p.boardPos || p.primaryPos) === pos) && <Check size={12} aria-label="picked" />}
          </button>
        ))}
      </div>

      <div className="dv-card-grid" data-position={position}>
        {DYNASTY_POSITIONS.map((pos) => <span className="dv-column" key={pos}>{pos}</span>)}
        {board.rows.flatMap((row) => row.players.map(card))}
      </div>

      {!!attempt?.recruited.length && (
        <section className="dv-recruits">
          <h3>Free Agent Shelf</h3>
          <div className="dv-recruits-grid">{attempt.recruited.map(card)}</div>
        </section>
      )}

      <div ref={dockRef} className="dv-dock">
        <div className="dv-dock-inner">
          <ul aria-label="Selected lineup" data-has-sixth={sixthUnlocked}>
            {board.rule.slots.map((slot, index) => {
              const assigned = slotted[index];
              const lastName = assigned ? lastNameOf(assigned.player.name) : '';
              return (
                <li key={index} data-filled={Boolean(assigned)}>
                  <span>{slot}</span>
                  {assigned ? (
                    <button
                      type="button"
                      onClick={() => toggle(assigned.player)}
                      aria-label={`Remove ${assigned.player.name}`}
                      title={assigned.player.name}
                      data-fit-warning={assigned.penalty >= 5}
                    >
                      <span className="truncate">{lastName}</span>
                      <X size={11} aria-hidden="true" />
                    </button>
                  ) : <small>Open</small>}
                </li>
              );
            })}
            {sixthUnlocked && (
              <li className="dv-dock-sixth" data-picking={addingSixth} data-filled={Boolean(effectiveSixth)}>
                <span>6TH</span>
                {effectiveSixth ? (
                  <button type="button" onClick={() => onSelectSixth(null)} title={effectiveSixth.name}>
                    <span className="truncate">{lastNameOf(effectiveSixth.name)}</span>
                    <X size={11} aria-hidden="true" />
                  </button>
                ) : (
                  <button type="button" className="dv-sixth-add" onClick={() => setAddingSixth((v) => !v)}>
                    {addingSixth ? 'Cancel' : '+ Add'}
                  </button>
                )}
              </li>
            )}
          </ul>
          <div className="dv-dock-action">
            <strong
              aria-live="polite"
              className={`dv-money hd-tabular${budgetPulse ? ' dv-money-pulse' : ''}`}
              data-tight={remaining <= 2 || selected.length === 5}
            >
              {remaining < 0 ? `$${-remaining} OVER` : `$${remaining} LEFT`} <small>{selected.length}/5{effectiveSixth ? '+1' : ''}</small>
            </strong>
            <div className="dv-dock-buttons">
              <button
                type="button"
                className="dv-secondary hd-tactile-btn"
                disabled={!canSubmit}
                title="Set roles and coverage before tip-off"
                onClick={() => {
                  onClearMoveError?.();
                  onSubmit(selected, effectiveSixth, false);
                }}
              >
                Set Roles
              </button>
              <button
                type="button"
                className={`dv-primary hd-tactile-btn${canSubmit ? ' hd-cta-sheen' : ''}`}
                disabled={!canSubmit}
                aria-busy={busy || syncPending || undefined}
                title="Play the whole series now with suggested roles and coverage"
                onClick={() => {
                  onClearMoveError?.();
                  onSubmit(selected, effectiveSixth, true);
                }}
              >
                {busy ? 'Simulating…' : syncPending ? 'Syncing run…' : 'Sim Series'}
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
        <p
          ref={alertRef}
          tabIndex={-1}
          className="dv-notice dv-dock-alert"
          data-active={inlineAlert || canSubmit ? 'true' : undefined}
          data-hint={!inlineAlert && canSubmit ? 'true' : undefined}
          role={inlineAlert ? 'alert' : undefined}
          aria-live="polite"
        >
          {inlineAlert || (canSubmit ? 'Set Roles picks your scorer and coverage first. Sim Series plays it now.' : '\u00A0')}
        </p>
      </div>

      <dialog className="dv-player-dialog" ref={dialog} onClose={() => setInspect(null)} aria-labelledby="dv-player-dialog-title">
        {inspect && (
          <>
            <button type="button" className="dv-dialog-close" aria-label="Close card" onClick={() => dialog.current?.close()}><X size={20} /></button>
            <PlayerAvatar player={inspect} size="lg" />
            <p className="dv-meta">{shortSeason(inspect.seasonLabel || normalizeTeamCode(inspect.team))} · {formatPositions(inspect)}</p>
            <h2 id="dv-player-dialog-title">{inspect.name}</h2>
            <p><span className="dv-price">${inspect.capCost}</span>{inspect.draftCost ? ` Was $${inspect.draftCost} before your title.` : ''}</p>
            {!!inspect.traits?.length && <p className="dv-dialog-traits">{inspect.traits.join(' · ')}</p>}
            {inspect.statLine && (
              <dl>
                {inspect.statLine.points != null && <div><dt>PPG</dt><dd>{inspect.statLine.points.toFixed(1)}</dd></div>}
                {inspect.statLine.rebounds != null && <div><dt>RPG</dt><dd>{inspect.statLine.rebounds.toFixed(1)}</dd></div>}
                {inspect.statLine.assists != null && <div><dt>APG</dt><dd>{inspect.statLine.assists.toFixed(1)}</dd></div>}
                {inspect.statLine.usage != null && <div><dt>USG%</dt><dd>{inspect.statLine.usage.toFixed(1)}</dd></div>}
                {inspect.statLine.threesAttempted != null && <div><dt>3PA</dt><dd>{inspect.statLine.threesAttempted.toFixed(1)}</dd></div>}
              </dl>
            )}
          </>
        )}
      </dialog>
    </section>
  );
}
