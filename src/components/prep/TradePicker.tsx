import { useState } from 'react';
import { Check } from 'lucide-react';
import { ManagerState, RosterSlot } from '../../types';

const MIN_ROSTER = 5;
const MAX_ROSTER = 15;

export interface TradeOffer {
  fromManagerId: string;
  toManagerId: string;
  fromPickIds: string[];
  toPickIds: string[];
}

interface TradePickerProps {
  fromTeams: ManagerState[];
  teams: ManagerState[];
  showRatings: boolean;
  onPropose: (offer: TradeOffer) => void | Promise<unknown>;
}

function TeamPlayers({ team, chosen, showRatings, title, onToggle }: {
  team: ManagerState;
  chosen: string[];
  showRatings: boolean;
  title: string;
  onToggle: (pickId: string) => void;
}) {
  const slots = team.roster.filter((slot): slot is RosterSlot & { pick: NonNullable<RosterSlot['pick']> } =>
    Boolean(slot.pick?.player && slot.pick.revealed !== false));
  return (
    <fieldset className="prep-trade-side">
      <legend>{title}</legend>
      {slots.map(({ slotIndex, slotType, pick }) => {
        const on = chosen.includes(pick.pickId);
        return (
          <label key={slotIndex} className="prep-trade-player" data-on={on}>
            <input type="checkbox" checked={on} onChange={() => onToggle(pick.pickId)} />
            <span className="prep-trade-box" aria-hidden="true">{on && <Check className="h-3 w-3" />}</span>
            <span className="prep-slot-type">{slotType}</span>
            <span className="prep-name" title={pick.player.name}>{pick.player.name}</span>
            {showRatings && pick.player.ovr !== undefined && <span className="prep-num">{pick.player.ovr}</span>}
          </label>
        );
      })}
    </fieldset>
  );
}

export function TradePicker({ fromTeams, teams, showRatings, onPropose }: TradePickerProps) {
  const [fromId, setFromId] = useState('');
  const [toId, setToId] = useState('');
  const [picked, setPicked] = useState<string[]>([]);

  const from = fromTeams.find((team) => team.id === fromId) || fromTeams[0];
  const partners = teams.filter((team) => team.id !== from?.id);
  const to = partners.find((team) => team.id === toId) || partners[0];
  if (!from || !to) return null;

  // Selections are held by pick, so anyone who changes teams simply drops out of the offer.
  const chosenFrom = (team: ManagerState) =>
    team.roster.flatMap((slot) => (slot.pick && picked.includes(slot.pick.pickId) ? [slot.pick] : []));
  const sending = chosenFrom(from);
  const receiving = chosenFrom(to);
  const toggle = (pickId: string) =>
    setPicked((prev) => (prev.includes(pickId) ? prev.filter((id) => id !== pickId) : [...prev, pickId]));

  const sizes = [
    { team: from, size: from.roster.length - sending.length + receiving.length },
    { team: to, size: to.roster.length - receiving.length + sending.length },
  ];
  // Shared salary cap boards can put the same player on both teams.
  const twice = [[from, receiving], [to, sending]].flatMap(([team, incoming]) => {
    const kept = (team as ManagerState).roster.flatMap((slot) => (slot.pick && !picked.includes(slot.pick.pickId) ? [slot.pick.player.name] : []));
    const copy = (incoming as typeof sending).find((pick) => kept.includes(pick.player.name));
    return copy ? [`${(team as ManagerState).name} would have ${copy.player.name} twice.`] : [];
  })[0];
  const ready = sending.length > 0 && receiving.length > 0;
  const short = sizes.find(({ size }) => size < MIN_ROSTER);
  const full = sizes.find(({ size }) => size > MAX_ROSTER);
  const problem = !ready
    ? 'Pick at least one player from each team.'
    : short
    ? `${short.team.name} would have ${short.size} players. Every team needs at least ${MIN_ROSTER}.`
    : full
    ? `${full.team.name} would have ${full.size} players. Teams can hold up to ${MAX_ROSTER}.`
    : twice || null;

  return (
    <div className="prep-trade-picker">
      <div className="prep-trade-teams">
        {fromTeams.length > 1 && (
          <label>
            Sending team
            <select className="ledger-input" value={from.id} onChange={(e) => setFromId(e.target.value)}>
              {fromTeams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
            </select>
          </label>
        )}
        <label>
          Trade with
          <select className="ledger-input" value={to.id} onChange={(e) => setToId(e.target.value)}>
            {partners.map((team) => <option key={team.id} value={team.id}>{team.name}{team.isBot ? ' (CPU)' : ''}</option>)}
          </select>
        </label>
      </div>
      <div className="prep-trade-sides">
        <TeamPlayers team={from} title={`${from.name} sends (${sending.length})`} chosen={picked} showRatings={showRatings} onToggle={toggle} />
        <TeamPlayers team={to} title={`${to.name} sends (${receiving.length})`} chosen={picked} showRatings={showRatings} onToggle={toggle} />
      </div>
      <div className="prep-trade-footer">
        <p aria-live="polite" data-problem={Boolean(ready && problem)}>
          {problem || `${sending.length}-for-${receiving.length}. ${sizes.map(({ team, size }) => `${team.name} will have ${size} players`).join(', ')}.`}
        </p>
        <button
          type="button"
          className="ledger-button ledger-primary"
          disabled={Boolean(problem)}
          onClick={() => {
            void onPropose({
              fromManagerId: from.id,
              toManagerId: to.id,
              fromPickIds: sending.map((pick) => pick.pickId),
              toPickIds: receiving.map((pick) => pick.pickId),
            });
            setPicked([]);
          }}
        >
          Send offer
        </button>
      </div>
    </div>
  );
}
