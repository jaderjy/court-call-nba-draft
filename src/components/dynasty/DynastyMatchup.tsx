import { ChevronDown } from 'lucide-react';
import { sortByCourtPosition } from '../../../shared/dynastyLineup.js';
import { PlayerAvatar } from '../PlayerCard';
import type { Boss, DynastyPlayer } from './types';

const pos = (p: DynastyPlayer) => p.slot && /^(PG|SG|SF|PF|C)$/.test(p.slot) ? p.slot : p.boardPos || p.primaryPos;

function Side({ player, mine }: { player: DynastyPlayer; mine: boolean }) {
  return (
    <div className="dv-matchup-side" data-mine={mine}>
      <PlayerAvatar player={player} size="xs" />
      <span>{mine ? (player.boardPos || player.primaryPos) : pos(player)}</span>
      <strong title={player.name}>{player.name}</strong>
      {mine && <small>${player.capCost}</small>}
    </div>
  );
}

// Your five against theirs, one pair per position, in place of two separate lineup panels.
export function DynastyMatchup({ starters, sixth, boss }: { starters: DynastyPlayer[]; sixth?: DynastyPlayer | null; boss: Boss }) {
  const mine = sortByCourtPosition(starters);
  return (
    <details className="dv-matchup" open>
      <summary>
        <strong>You vs current opponent</strong>
        {boss.styleLabel && <span className="dv-style-pill">{boss.styleLabel}</span>}
        <ChevronDown size={16} aria-hidden="true" />
      </summary>
      <ul>
        {mine.map((player, i) => (
          <li key={player.id}>
            <Side player={player} mine />
            <em>vs</em>
            {boss.squad[i] && <Side player={boss.squad[i]} mine={false} />}
          </li>
        ))}
      </ul>
      {sixth && <p>6th Man: <strong>{sixth.name}</strong> · ${sixth.capCost}</p>}
    </details>
  );
}
