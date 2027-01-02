import { ChevronDown, Lock } from 'lucide-react';
import { ROLE_TIP, type TeamRole, type TeamRoles } from '../../shared/teamRoles.js';
import { PlayerAvatar } from './PlayerCard';

interface RolePlayer {
  id: string;
  name?: string;
  headshotUrl?: string;
  position?: string;
  stats?: { ppg?: number };
}

const SLOTS: { role: TeamRole; key: keyof TeamRoles; label: string }[] = [
  { role: 'primary', key: 'primaryId', label: '#1 Option' },
  { role: 'secondary', key: 'secondaryId', label: '#2 Option' },
  { role: 'stopper', key: 'stopperId', label: 'Main Stopper' },
];

// The three player jobs. Used by the Draft setup screen and $15 Dynasty.
export function RoleSlots<P extends RolePlayer>({ players, roles, disabled = false, lockedPrimaryId = null, twoWayNote, onSetRole }: {
  players: P[];
  roles: TeamRoles;
  disabled?: boolean;
  lockedPrimaryId?: string | null;
  twoWayNote: string;
  onSetRole: (role: TeamRole, playerId: string) => void;
}) {
  const twoWay = roles.stopperId && (roles.stopperId === roles.primaryId || roles.stopperId === roles.secondaryId);
  return (
    <section className="role-slots" aria-label="Player roles">
      <div className="role-slots-head">
        <span className="role-slots-title">Player roles</span>
      </div>
      <div className="role-slots-body">
        <div className="role-slots-row">
          {SLOTS.map(({ role, key, label }) => {
            const player = players.find((p) => p.id === roles[key]);
            const locked = role === 'primary' && Boolean(lockedPrimaryId);
            const options = role === 'secondary' ? players.filter((p) => p.id !== roles.primaryId) : players;
            return (
              <label key={role} className="role-slot" data-disabled={disabled || locked} data-two-way={role === 'stopper' && Boolean(twoWay) ? 'true' : undefined} title={role === 'stopper' ? ROLE_TIP : undefined}>
                <span className="role-slot-label">{label}</span>
                <span className="role-slot-player">
                  {player && <PlayerAvatar player={player as never} size="xs" />}
                  <span className="role-slot-name">{player?.name?.split(' ').slice(1).join(' ') || player?.name || 'Empty'}</span>
                  {locked ? <Lock className="h-3 w-3" aria-hidden="true" /> : <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />}
                </span>
                <select value={roles[key] || ''} disabled={disabled || locked} aria-label={label} onChange={(e) => onSetRole(role, e.target.value)}>
                  {options.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}{p.stats?.ppg != null ? ` · ${p.stats.ppg} PPG` : ''}</option>
                  ))}
                </select>
              </label>
            );
          })}
        </div>
        <p className="role-slots-note"><strong>Main Stopper:</strong> {ROLE_TIP}{twoWay ? ` ${twoWayNote}` : ''}</p>
      </div>
    </section>
  );
}
