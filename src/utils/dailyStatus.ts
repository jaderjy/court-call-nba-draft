import { useEffect, useState } from 'react';
import { getDailyChallengeNumber } from '../../shared/dailyCalendar.js';
import { getDynastyRuns } from '../components/dynasty/dynastyProgress';
import { useAuth } from './authContext';
import { local } from './browserStorage';
import { useEasternDate } from './useEasternDate';

export type DynastyRoundEntry = {
  round?: number;
  wins?: number;
  losses?: number;
  userWins?: number;
  bossWins?: number;
  won?: boolean;
};

export type DynastyRunLocal = {
  rings: number;
  stageLabel?: string;
  totalWins?: number;
  totalLosses?: number;
  roundResults?: DynastyRoundEntry[];
  snapshot?: { roundResults?: DynastyRoundEntry[] };
  board?: { rule?: { name?: string }; archetype?: { name?: string } };
};

export type DailyStats = {
  streak?: number;
  lastPlayedDate?: string;
  todayPoints?: number;
  todayHits?: number;
};

export type Final24StatsLocal = {
  version?: string;
  streak?: number;
  todayScore?: number;
  todayBeats?: number;
  todayTries?: number;
  todayStatus?: string;
  lastPlayedDate?: string;
};

export type Final24RunLocal = {
  version?: string;
  score: number;
  beats?: number;
  status: string;
  winProb?: number;
  multiplierDisplay?: string;
  triesUsed: number;
  playName?: string;
};

export function isFinal24DraftActiveClient(teaserVersion?: string | null): boolean {
  if (teaserVersion === 'f24-draft-v1') return true;
  if (typeof window !== 'undefined') {
    const cfg = (window as Window & { __HOOPDUEL_CONFIG__?: { final24DraftActive?: boolean } }).__HOOPDUEL_CONFIG__;
    if (cfg?.final24DraftActive) return true;
  }
  return false;
}

function readLocal<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(local.getItem(key) || 'null') ?? fallback;
  } catch {
    return fallback;
  }
}

export function useDailyStatus() {
  const today = useEasternDate();
  const { streak: unifiedStreak, milestones } = useAuth();
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const bump = () => setTick((t) => t + 1);
    window.addEventListener('storage', bump);
    window.addEventListener('focus', bump);
    document.addEventListener('visibilitychange', bump);
    return () => {
      window.removeEventListener('storage', bump);
      window.removeEventListener('focus', bump);
      document.removeEventListener('visibilitychange', bump);
    };
  }, []);

  // Re-evaluate local state on date change, auth streak change, or storage/focus ticks.
  void tick;

  const dailyNumber = getDailyChallengeNumber(today);
  const dynastyStats = readLocal<DailyStats>('hd_dynasty_v1', readLocal('hd_gauntlet_v1', {}));
  const f24Stats = readLocal<Final24StatsLocal>('hd_final24_v1', {});
  const f24Runs = readLocal<Record<string, Final24RunLocal>>('hd_final24_runs_v1', {});
  const f24Run = f24Runs[today];
  const savedDynastyRuns = getDynastyRuns();
  const dynastyRun = savedDynastyRuns[today] as DynastyRunLocal | undefined;

  const f24Done =
    Boolean(unifiedStreak?.todayStatus.final24) ||
    f24Stats.lastPlayedDate === today ||
    Boolean(f24Run);
  const dynastyDone =
    Boolean(unifiedStreak?.todayStatus.dynasty) ||
    dynastyStats.lastPlayedDate === today ||
    Boolean(dynastyRun);

  const playedCount = Number(dynastyDone) + Number(f24Done);
  const allPlayed = playedCount === 2;
  const displayStreak = unifiedStreak
    ? unifiedStreak.currentStreak
    : (dynastyStats.streak ?? f24Stats.streak ?? 0);

  return {
    today,
    dailyNumber,
    dynastyDone,
    f24Done,
    playedCount,
    allPlayed,
    dynastyRun,
    savedDynastyRuns,
    f24Run,
    dynastyStats,
    f24Stats,
    displayStreak,
    unifiedStreak,
    milestones,
  };
}
