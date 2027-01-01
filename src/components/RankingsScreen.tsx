import { useState } from 'react';
import { DailyLeaderboardPanel } from './DailyLeaderboardPanel';
import { SegmentedToggle } from './SegmentedToggle';
import { useEasternDate } from '../utils/useEasternDate';
import { CONTAINER } from '../utils/layout';
import { getDailyChallengeNumber } from '../../shared/dailyCalendar.js';

interface RankingsScreenProps {
  onNavigateSolo?: (view: 'final-24' | 'daily-cap') => void;
}

export function RankingsScreen({ onNavigateSolo }: RankingsScreenProps) {
  const today = useEasternDate();
  const [game, setGame] = useState<'final24' | 'dynasty'>(() =>
    new URLSearchParams(location.search).get('game') === 'dynasty' ? 'dynasty' : 'final24'
  );

  // Keep the picked game in the URL so refreshing or sharing opens the same board.
  const selectGame = (next: 'final24' | 'dynasty') => {
    setGame(next);
    const url = new URL(location.href);
    url.searchParams.set('game', next);
    history.replaceState(history.state, '', url);
  };

  const targetView: 'final-24' | 'daily-cap' = game === 'dynasty' ? 'daily-cap' : 'final-24';

  return (
    <main className={`${CONTAINER} flex-1 py-8 pb-16`}>
      <div className="nc-section-heading">
        <h1 className="nc-display" style={{ color: 'var(--text-primary)' }}>
          Daily Rankings / #{getDailyChallengeNumber(today)}
        </h1>
        <span />
      </div>

      <div className="my-5 flex flex-wrap items-center justify-between gap-3">
        <SegmentedToggle
          ariaLabel="Select daily leaderboard game"
          value={game}
          onChange={(id) => selectGame(id === 'dynasty' ? 'dynasty' : 'final24')}
          options={[
            { id: 'final24', label: 'Final 24' },
            { id: 'dynasty', label: '$15 Dynasty' },
          ]}
        />
        <span className="font-mono-num text-xs" style={{ color: 'var(--text-tertiary)' }}>
          Resets at midnight ET
        </span>
      </div>

      <DailyLeaderboardPanel
        key={game}
        mode={game}
        dateKey={today}
        onPlayToday={onNavigateSolo ? () => onNavigateSolo(targetView) : undefined}
      />
    </main>
  );
}
