import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { dynastyIdentity } from '../../../shared/dynastyLineup.js';
import { PlayerAvatar } from '../PlayerCard';
import type { Attempt } from './types';

export function DynastyPreTip({ attempt, busy, onTipOff }: {
  attempt: Attempt;
  busy: boolean;
  onTipOff: (payload: { primaryId: string; stopperId: string; coverage: 'drop' | 'switch' | 'blitz'; closingSwapOutId: string | null }) => void;
}) {
  const starters = attempt.activeStarters || [];
  const initial = attempt.hierarchy || {
    primaryId: starters[0]?.id || '',
    stopperId: starters[0]?.id || '',
    secondaryId: starters[1]?.id || '',
    coverage: 'switch' as const,
  };
  const [primaryId, setPrimaryId] = useState(initial.primaryId);
  const [stopperId, setStopperId] = useState(initial.stopperId);
  const [coverage, setCoverage] = useState<'drop' | 'switch' | 'blitz'>(initial.coverage);
  const [closingOutId, setClosingOutId] = useState<string | null>(attempt.closingSwapOutId || null);
  const keysLockId = attempt.keysActive?.playerId || null;
  const coverages = attempt.coverages || [
    { id: 'drop', label: 'DROP', subtitle: 'Protects the rim, gives up pull-up threes' },
    { id: 'switch', label: 'SWITCH', subtitle: 'Denies threes, opens post mismatches' },
    { id: 'blitz', label: 'BLITZ', subtitle: 'Traps #1 for turnovers; beaten by short-roll bigs or 4+ shooters' },
  ];
  const activeCov = coverages.find(c => c.id === coverage) || coverages[1];
  const sixth = attempt.sixthMan || null;

  return (
    <section className="dv-pretip" aria-label="Pre-tip setup">
      <div className="dv-pretip-head">
        <div>
          <p className="dv-meta dv-accent">{attempt.boss.stage || `Round ${attempt.round}`} · Pre-tip</p>
          <h2>Set roles &amp; coverage</h2>
        </div>
        <span className="dv-style-pill">{attempt.boss.styleLabel || 'Balanced Five'}</span>
      </div>

      {attempt.boss.squad?.length > 0 && (
        <div className="dv-locker-roster dv-opp-strip" aria-label="Opponent starting five">
          <div className="dv-locker-roster-head">
            <span className="dv-meta">Opponent five · {attempt.boss.stage || `Round ${attempt.round}`}</span>
            {attempt.boss.signature?.name && <span className="dv-keys-pill">{attempt.boss.signature.name}</span>}
          </div>
          <ul className="dv-locker-roster-grid">
            {attempt.boss.squad.map(p => (
              <li key={p.id} className="dv-locker-player">
                <PlayerAvatar player={p} size="xs" />
                <div>
                  <span className="dv-locker-pos">{p.slot || p.boardPos || p.primaryPos || '—'}</span>
                  <strong>{p.name}</strong>
                  <small>{p.seasonLabel || p.team || ''}</small>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {keysLockId && (
        <p className="dv-keys-banner">
          <strong>Hand Him the Keys active:</strong> #1 Option is locked this series. Win and he jumps to his prime season.
        </p>
      )}

      <ul className="dv-role-strip">
        {starters.map(player => {
          const isPrimary = player.id === primaryId;
          const isStopper = player.id === stopperId;
          const isSecondary = player.id === initial.secondaryId && !isPrimary;
          const cont = attempt.continuity?.[dynastyIdentity(player)] || 0;
          const locked = keysLockId === player.id;
          return (
            <li key={player.id} className="dv-role-card" data-primary={isPrimary} data-stopper={isStopper}>
              <div className="dv-role-top">
                <PlayerAvatar player={player} size="xs" />
                <div>
                  <strong>{player.name.split(' ').at(-1)}</strong>
                  <small>{player.seasonLabel} · ${player.capCost}{cont > 0 ? ` · 🔥${cont}` : ''}</small>
                </div>
                {isSecondary && <span className="dv-auto-two" title="Auto second option">②</span>}
              </div>
              <div className="dv-role-btns">
                <button
                  type="button"
                  aria-pressed={isPrimary}
                  disabled={Boolean(keysLockId) && !locked}
                  onClick={() => setPrimaryId(player.id)}
                >
                  👑 #1{locked ? ' 🔒' : ''}
                </button>
                <button
                  type="button"
                  aria-pressed={isStopper}
                  onClick={() => setStopperId(player.id)}
                >
                  🛡️ Stop
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      {sixth && (
        <div className="dv-closer-pill">
          <span className="dv-meta">Closing 5</span>
          <label>
            Swap out for {sixth.name.split(' ').at(-1)}:
            <select value={closingOutId || ''} onChange={e => setClosingOutId(e.target.value || null)}>
              <option value="">Keep starters</option>
              {starters.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        </div>
      )}

      <div className="dv-cov-block">
        <div className="dv-cov-pills" role="group" aria-label="Defensive coverage">
          {coverages.map(c => (
            <button key={c.id} type="button" aria-pressed={coverage === c.id} onClick={() => setCoverage(c.id)}>
              {c.label}
            </button>
          ))}
        </div>
        <p className="dv-cov-sub">{activeCov.subtitle}</p>
      </div>

      <button
        type="button"
        className="dv-primary dv-cta-full"
        disabled={busy}
        onClick={() => onTipOff({ primaryId, stopperId, coverage, closingSwapOutId: closingOutId })}
      >
        {busy ? 'Tipping off…' : 'Tip off series'}
        <ChevronRight size={18} aria-hidden="true" />
      </button>
    </section>
  );
}
