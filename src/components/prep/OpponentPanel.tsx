import { useState } from 'react';
import { Check } from 'lucide-react';
import { ManagerState } from '../../types';
import { PlayerAvatar } from '../PlayerCard';

interface OpponentPanelProps {
  teams: ManagerState[];
  planLabel: (team: ManagerState) => string;
  minutesFor: (team: ManagerState) => number[];
  minutesEnabled: boolean;
  showRatings: boolean;
  showTeamRating: boolean;
}

// Read-only look at every other team, one at a time.
export function OpponentPanel({ teams, planLabel, minutesFor, minutesEnabled, showRatings, showTeamRating }: OpponentPanelProps) {
  const [openId, setOpenId] = useState('');
  const team = teams.find((t) => t.id === openId) || teams[0];
  if (!team) return null;
  const minutes = minutesFor(team);
  const closers = team.roster.length > 5 ? team.closingSlots || [] : [];
  const status = team.isBot || team.prepReady ? 'Ready' : team.connected ? 'Setting lineup' : 'Reconnecting';

  return (
    <section className="prep-team prep-opponents" aria-label="Opponents">
      <div className="prep-tabs" role="tablist" aria-label="Opponent teams">
        {teams.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`prep-tab-${t.id}`}
            aria-selected={t.id === team.id}
            aria-controls="prep-opponent-panel"
            onClick={() => setOpenId(t.id)}
            title={t.name}
          >
            <span className="prep-name">{t.name}</span>
            {(t.isBot || t.prepReady) && <Check className="h-3 w-3 shrink-0" aria-label="Ready" />}
          </button>
        ))}
      </div>
      <div id="prep-opponent-panel" role="tabpanel" aria-labelledby={`prep-tab-${team.id}`}>
        <p className="prep-opponent-meta">
          <span>{team.isBot ? (team.isChallengeTeam ? 'Challenge team' : 'CPU') : status}</span>
          <span>{planLabel(team)}</span>
          {showTeamRating && team.metrics && <span className="prep-num">{team.metrics.teamOvr.toFixed(1)} OVR</span>}
        </p>
        <ul>
          {team.roster.map((slot) => {
            const player = slot.pick?.player;
            return (
              <li key={slot.slotIndex} className="prep-opponent-row">
                <span className="prep-slot-type">{slot.slotType}</span>
                {player ? <PlayerAvatar player={player} size="xs" /> : <span />}
                <span className="prep-name" title={player?.name}>{player?.name || 'Empty'}</span>
                {showRatings && player?.ovr !== undefined && <span className="prep-num">{player.ovr}</span>}
                {minutesEnabled && (
                  <span
                    className="prep-num prep-opponent-min"
                    data-closer={closers.includes(slot.slotIndex)}
                    title={closers.includes(slot.slotIndex) ? 'In their Closing 5' : undefined}
                  >
                    {minutes[slot.slotIndex] ?? 0}m
                  </span>
                )}
              </li>
            );
          })}
        </ul>
        {minutesEnabled && closers.length > 0 && <p className="prep-opponent-key">Underlined minutes: Closing 5</p>}
      </div>
    </section>
  );
}
