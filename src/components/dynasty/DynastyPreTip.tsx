import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { sortByCourtPosition } from '../../../shared/dynastyLineup.js';
import { normalizeSeasonLabel, normalizeTeamCode } from '../../utils/teamCode';
import { PlayerAvatar } from '../PlayerCard';
import { DynastyCoverageSelector } from './DynastyCoverageSelector';
import { DynastyRoleStrip } from './DynastyRoleStrip';
import type { Attempt } from './types';
import { firstNameOf, lastNameOf } from '../../utils/playerName';

export function DynastyPreTip({ attempt, busy, moveError = '', onTipOff }: {
  attempt: Attempt;
  busy: boolean;
  moveError?: string;
  onTipOff: (payload: { primaryId: string; stopperId: string; coverage: 'drop' | 'switch' | 'blitz'; closingSwapOutId: string | null; simSeries: boolean }) => void;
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
  const sixth = attempt.sixthMan || null;

  // Mirror server secondary-role fallback (server/dynastyRun30.js) so promoting the 2nd option never hides the badge.
  const effectiveSecondaryId = initial.secondaryId === primaryId
    ? (starters.find((p) => p.id !== primaryId)?.id || primaryId)
    : initial.secondaryId;

  return (
    <section className="dv-pretip" aria-label="Pre-tip setup">
      <div className="dv-pretip-head">
        <div>
          <p className="dv-meta dv-accent">{attempt.boss.stage || `Round ${attempt.round}`} · Pre-tip</p>
          <h2 data-phase-heading tabIndex={-1}>Set roles &amp; coverage</h2>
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
            {attempt.boss.squad.map((p) => (
              <li key={p.id} className="dv-locker-player">
                <PlayerAvatar player={p} size="xs" />
                <div>
                  <span className="dv-locker-pos">{p.slot || p.boardPos || p.primaryPos || '—'}</span>
                  <strong title={p.name}><span>{firstNameOf(p.name)} </span>{lastNameOf(p.name)}</strong>
                  <small>{normalizeSeasonLabel(p.seasonLabel || normalizeTeamCode(p.team))}</small>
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

      <DynastyRoleStrip
        starters={sortByCourtPosition(starters)}
        primaryId={primaryId}
        stopperId={stopperId}
        secondaryId={effectiveSecondaryId}
        continuity={attempt.continuity}
        keysLockId={keysLockId}
        onSelectPrimary={setPrimaryId}
        onSelectStopper={setStopperId}
      />

      {sixth && (
        <div className="dv-closer-pill">
          <span className="dv-meta">Closing 5</span>
          <label>
            Swap out for {lastNameOf(sixth.name)}:
            <select value={closingOutId || ''} onChange={(e) => setClosingOutId(e.target.value || null)}>
              <option value="">Keep starters</option>
              {starters.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        </div>
      )}

      <DynastyCoverageSelector
        coverage={coverage}
        options={attempt.coverages}
        boss={attempt.boss}
        onChange={setCoverage}
      />

      <p className="dv-inline-alert" role={moveError ? 'alert' : undefined} aria-live="polite">
        {moveError || '\u00A0'}
      </p>

      <div className="dv-action-bar">
        {([[false, 'dv-secondary', 'Tip off'], [true, 'dv-primary', 'Sim Series']] as const).map(([simSeries, className, label]) => (
          <button
            key={label}
            type="button"
            className={className}
            disabled={busy}
            title={simSeries ? 'Play the whole series with these calls' : 'Pause at turning points to adjust'}
            onClick={() => onTipOff({ primaryId, stopperId, coverage, closingSwapOutId: closingOutId, simSeries })}
          >
            {busy ? 'Simulating…' : label}
            {simSeries && <ChevronRight size={18} aria-hidden="true" />}
          </button>
        ))}
      </div>
    </section>
  );
}
