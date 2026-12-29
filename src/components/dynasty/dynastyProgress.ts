import { local } from '../../utils/browserStorage';
import { daysBetween } from '../../../shared/dailyCalendar.js';
import type { Attempt, Board, SavedResult } from './types';

const STATS = 'hd_dynasty_v1';
const RUNS = 'hd_dynasty_runs_v1';
interface Stats {
  streak: number;
  lastPlayedDate: string;
  bestRings: number;
  totalRings: number;
  highestRound?: number;
  qualified?: number;
  freezes?: number;
  days?: string[];
  mastery?: string[];
}
export function getDynastyRuns(): Record<string, SavedResult> {
  try { return JSON.parse(local.getItem(RUNS) || '{}') || {}; } catch { return {}; }
}
export function loadDynastyStats(): Stats {
  try {
    const old = JSON.parse(local.getItem('hd_gauntlet_v1') || '{}') || {};
    return { streak: Number(old.streak) || 0, lastPlayedDate: old.lastPlayedDate || '',
      bestRings: Number(old.titles || old.bestRound) || 0, totalRings: Number(old.titles) || 0,
      ...JSON.parse(local.getItem(STATS) || '{}') };
  } catch { return { streak: 0, lastPlayedDate: '', bestRings: 0, totalRings: 0 }; }
}
export function qualifyingWeek(today: string, days: string[]) {
  const sundayBased = new Date(`${today}T00:00:00Z`).getUTCDay();
  const offset = (sundayBased + 6) % 7;
  return new Set(days.filter(day => daysBetween(day, today) >= offset - 6 && daysBetween(day, today) <= offset)).size;
}
export function saveOfficialDynasty(attempt: Attempt, board: Board, now = new Date()) {
  const date = attempt.dateKey;
  if (!date || attempt.status !== 'complete' || attempt.mode !== 'daily') return loadDynastyStats();
  const runs = getDynastyRuns();
  const stats = loadDynastyStats();
  if (runs[date]) return stats;
  const { version, rings, round, totalWins, totalLosses, roundResults, report } = attempt;
  runs[date] = { version, rings, furthestRound: round, totalWins, totalLosses, roundResults, completedAt: +now,
    snapshot: { version, rings, round, totalWins, totalLosses, roundResults, report }, board };
  const dates = Object.keys(runs).sort();
  for (const day of dates.slice(0, Math.max(0, dates.length - 35))) delete runs[day];
  local.setItem(RUNS, JSON.stringify(runs));
  const gap = daysBetween(stats.lastPlayedDate, date);
  const days = [...new Set([...(stats.days || []), date])].sort().slice(-63);
  const qualifying = (stats.qualified || 0) + 1;
  const missed = Math.max(0, gap - 1);
  const freezes = stats.freezes ?? 0;
  const kept = gap >= 1 && missed <= freezes;
  const updated: Stats = {
    ...stats, days, qualified: qualifying,
    streak: gap > 0 ? kept ? stats.streak + 1 : 1 : Math.max(1, stats.streak),
    freezes: Math.min(2, freezes - (kept ? missed : 0) + Number(qualifying % 5 === 0)),
    lastPlayedDate: date > stats.lastPlayedDate ? date : stats.lastPlayedDate,
    bestRings: Math.max(stats.bestRings, rings), totalRings: stats.totalRings + rings,
    highestRound: Math.max(stats.highestRound || 0, round),
    mastery: [...new Set([...(stats.mastery || []), ...(rings > 0 && report?.style ? [report.style] : [])])],
  };
  local.setItem(STATS, JSON.stringify(updated));
  return updated;
}
