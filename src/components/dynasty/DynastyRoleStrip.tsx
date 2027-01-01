import { Lock } from 'lucide-react';
import { dynastyIdentity } from '../../../shared/dynastyLineup.js';
import { normalizeSeasonLabel, normalizeTeamCode } from '../../utils/teamCode';
import { PlayerAvatar } from '../PlayerCard';
import type { DynastyPlayer, PlayerChip } from './types';

function shortLast(name: string): string {
  const parts = String(name || '').trim().split(/\s+/);
  return parts[parts.length - 1] || name;
}

export function DynastyRoleStrip({
  starters,
  primaryId,
  stopperId,
  secondaryId,
  continuity = {},
  keysLockId = null,
  chips,
  onSelectPrimary,
  onSelectStopper,
  onSelectSecondary,
}: {
  starters: DynastyPlayer[];
  primaryId: string;
  stopperId: string;
  secondaryId: string;
  continuity?: Record<string, number>;
  keysLockId?: string | null;
  chips?: Record<string, PlayerChip>;
  onSelectPrimary: (id: string) => void;
  onSelectStopper: (id: string) => void;
  onSelectSecondary?: (id: string) => void;
}) {
  return (
    <ul className="dv-role-strip" aria-label="Starting five roles">
      {starters.map((player) => {
        const isPrimary = player.id === primaryId;
        const isStopper = player.id === stopperId;
        const isSecondary = player.id === secondaryId && !isPrimary;
        const locked = keysLockId === player.id;
        const primaryDisabled = Boolean(keysLockId) && !locked;
        const cont = continuity[dynastyIdentity(player)] || 0;
        const last = shortLast(player.name);
        const chip = chips?.[player.id];

        return (
          <li
            key={player.id}
            className="dv-role-card"
            data-primary={isPrimary}
            data-stopper={isStopper}
            data-hot={chip?.state || undefined}
          >
            <div className="dv-role-top">
              <PlayerAvatar player={player} size="xs" />
              <div className="dv-role-id">
                <strong title={player.name}>{player.name}</strong>
                <small>
                  {normalizeSeasonLabel(player.seasonLabel) || normalizeTeamCode(player.team) || ''} · ${player.capCost}
                  {cont > 0 ? ` · Continuity +${cont}` : ''}
                </small>
              </div>
            </div>

            <div className="dv-role-badges">
              {isPrimary && (
                <span className="dv-role-badge is-primary">
                  #1 Option{locked ? <Lock size={11} aria-hidden="true" /> : null}
                </span>
              )}
              {isStopper && <span className="dv-role-badge is-stopper">Stopper</span>}
              {isSecondary && <span className="dv-role-badge is-secondary">2nd Option</span>}
              {chip?.label && (
                <span className="dv-hc-chip" data-state={chip.state}>
                  {chip.label}
                </span>
              )}
              {chip?.wearBadge && <span className="dv-wear-chip">{chip.wearBadge}</span>}
            </div>

            {chip?.statLine && <small className="dv-role-stat">{chip.statLine}</small>}

            <div className="dv-role-btns" data-cols={onSelectSecondary ? '3' : '2'}>
              <button
                type="button"
                aria-pressed={isPrimary}
                aria-label={`Set ${player.name} as #1 option`}
                disabled={primaryDisabled}
                onClick={() => onSelectPrimary(player.id)}
              >
                #1 <span>{last}</span>
              </button>
              <button
                type="button"
                aria-pressed={isStopper}
                aria-label={`Set ${player.name} as defensive stopper`}
                onClick={() => onSelectStopper(player.id)}
              >
                Stopper <span>{last}</span>
              </button>
              {onSelectSecondary && (
                <button
                  type="button"
                  aria-pressed={isSecondary}
                  aria-label={`Set ${player.name} as 2nd option`}
                  disabled={isPrimary}
                  onClick={() => onSelectSecondary(player.id)}
                >
                  2nd <span>Option {last}</span>
                </button>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
