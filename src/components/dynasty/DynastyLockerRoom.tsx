import { useState } from 'react';
import { Trophy } from 'lucide-react';
import { PlayerAvatar } from '../PlayerCard';
import { DynastyScout } from './DynastyDraftBoard';
import type { Attempt } from './types';

export function DynastyLockerRoom({ attempt, busy, onAction }: {
  attempt: Attempt;
  busy: boolean;
  onAction: (fields: Record<string, unknown>) => void;
}) {
  const locker = attempt.locker;
  const [replaceSys, setReplaceSys] = useState('');
  const [keysTarget, setKeysTarget] = useState(locker?.eligibleKeysIds?.[0] || '');
  if (!locker) return null;

  const isChampion = attempt.status === 'champion';
  const systems = attempt.systems || [];
  const lastRound = attempt.roundResults.at(-1);

  return (
    <section className="dv-locker" aria-label="Locker room">
      {isChampion && (
        <div className="dv-champ-banner">
          <Trophy size={28} aria-hidden="true" />
          <div>
            <p className="dv-meta">Act I Complete</p>
            <h2>Ring #1 is yours</h2>
            <p>Defend your title against sharper Act II adaptations, or bank your ring now.</p>
          </div>
          <div className="dv-champ-actions">
            <button type="button" className="dv-primary" disabled={busy} onClick={() => onAction({ type: 'locker-pick', defend: true })}>
              Defend your title →
            </button>
            <button type="button" className="dv-secondary" disabled={busy} onClick={() => onAction({ type: 'finish' })}>
              Bank Ring #1
            </button>
          </div>
        </div>
      )}

      {lastRound?.evolved && (
        <div className="dv-evolved-banner">
          <span className="dv-meta">Keys paid off</span>
          <strong>{lastRound.evolved.name} evolved: {lastRound.evolved.from} → {lastRound.evolved.to}</strong>
          <small>Kept at original ${lastRound.evolved.cost} contract.</small>
        </div>
      )}

      <div className="dv-locker-head">
        <div>
          <p className="dv-meta dv-accent">Locker Room · Cap now ${attempt.cap}</p>
          <h2>{isChampion ? 'Prep for Title Defense #1' : `Prep for ${locker.boss.stage || `Round ${locker.nextRound}`}`}</h2>
        </div>
        {attempt.rings > 0 && !isChampion && (
          <button type="button" className="dv-secondary" disabled={busy} onClick={() => onAction({ type: 'finish' })}>
            Bank {attempt.rings === 1 ? '1 ring' : `${attempt.rings} rings`}
          </button>
        )}
      </div>

      {/* Active Coach & Systems bar */}
      <div className="dv-active-mods">
        <div>
          <span className="dv-meta">Head Coach ({attempt.coach ? '1/1' : '0/1'})</span>
          <strong>{attempt.coach ? attempt.coach.name : 'None yet'}</strong>
        </div>
        <div>
          <span className="dv-meta">Systems ({systems.length}/2)</span>
          <strong>{systems.length ? systems.map(s => s.name).join(' · ') : 'None yet'}</strong>
        </div>
      </div>

      {!isChampion && !locker.cardPicked && (
        <div className="dv-locker-step">
          <h3>Pick 1 Coach or System card</h3>
          {systems.length >= 2 && (
            <label className="dv-select">
              Replace if full:
              <select value={replaceSys} onChange={e => setReplaceSys(e.target.value)}>
                <option value="">Choose held System</option>
                {systems.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
          )}
          <div className="dv-choice-grid">
            {locker.cardOffers.map(card => {
              const isKeys = card.id === 'hand-him-the-keys';
              const needsReplace = card.kind === 'scheme' && systems.length >= 2 && !systems.some(s => s.id === card.id) && !replaceSys;
              return (
                <div key={card.id} className="dv-mod-card" data-kind={card.kind}>
                  <span className="dv-meta">{card.kind === 'coach' ? 'Head Coach' : isKeys ? 'Rare Gamble' : 'System'}</span>
                  <strong>{card.name}</strong>
                  <p>{card.desc || card.tagline}</p>
                  {isKeys && locker.eligibleKeysIds.length > 0 && (
                    <label className="dv-keys-select">
                      Target:
                      <select value={keysTarget} onChange={e => setKeysTarget(e.target.value)}>
                        {locker.eligibleKeysIds.map(id => {
                          const p = attempt.activeStarters?.find(s => s.id === id);
                          return <option key={id} value={id}>{p ? `${p.name} (${p.seasonLabel})` : id}</option>;
                        })}
                      </select>
                    </label>
                  )}
                  <button
                    type="button"
                    className={isKeys ? 'dv-primary' : 'dv-secondary'}
                    disabled={busy || needsReplace || (isKeys && !keysTarget)}
                    onClick={() => onAction({
                      type: 'locker-pick',
                      cardId: card.id,
                      replaceSystemId: replaceSys || undefined,
                      keysPlayerId: isKeys ? keysTarget : undefined,
                    })}
                  >
                    {isKeys ? 'Lock gamble' : 'Select'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {!isChampion && locker.cardPicked && !locker.faPicked && (
        <div className="dv-locker-step">
          <div className="dv-locker-subhead">
            <h3>Recruit 1 Free Agent <small>(adds to your shelf)</small></h3>
            <button type="button" className="dv-secondary" disabled={busy} onClick={() => onAction({ type: 'locker-pick', skipFa: true })}>
              Skip free agents →
            </button>
          </div>
          <div className="dv-choice-grid">
            {locker.freeAgents.map(p => (
              <button
                key={p.id}
                type="button"
                className="dv-market-player"
                disabled={busy}
                onClick={() => onAction({ type: 'locker-pick', faId: p.id })}
              >
                <PlayerAvatar player={p} size="sm" />
                <div>
                  <strong>{p.name} <span className="dv-price">${p.capCost}</span></strong>
                  <small>{p.seasonLabel}</small>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      <DynastyScout boss={locker.boss} preview={attempt.bracketPreview} expanded />
    </section>
  );
}
