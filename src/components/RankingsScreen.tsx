import { useState } from 'react';
import { DailyLeaderboardPanel } from './DailyLeaderboardPanel';
import { useEasternDate } from '../utils/useEasternDate';
import { getDailyChallengeNumber } from '../../shared/dailyCalendar.js';

export function RankingsScreen() {
  const today = useEasternDate();
  const [game, setGame] = useState<'final24' | 'dynasty'>(() =>
    new URLSearchParams(location.search).get('game') === 'dynasty' ? 'dynasty' : 'final24'
  );
  return (
    <main className="nc-rankings">
      <div className="nc-section-heading">
        <h1 className="nc-display">Daily Rankings / #{getDailyChallengeNumber(today)}</h1>
        <span />
      </div>
      <div className="nc-match-options">
        <button className="nc-match-option" aria-pressed={game === 'final24'} onClick={() => setGame('final24')}>Final 24</button>
        <button className="nc-match-option" aria-pressed={game === 'dynasty'} onClick={() => setGame('dynasty')}>$15 Dynasty</button>
      </div>
      <DailyLeaderboardPanel key={game} mode={game} dateKey={today} />
    </main>
  );
}
