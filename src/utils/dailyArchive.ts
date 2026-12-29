import { getDailyChallengeNumber } from '../../shared/dailyCalendar.js';

export interface ArchiveDateEntry {
  dateKey: string;
  challengeNum: number;
  label: string;
  isToday: boolean;
}

const EPOCH_DATE_KEY = '2026-12-20';
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function getRecentArchiveDates(todayKey: string, maxDays = 30): ArchiveDateEntry[] {
  const [y, m, d] = todayKey.split('-').map(Number);
  if (!y || !m || !d) return [];
  const entries: ArchiveDateEntry[] = [];
  const cur = new Date(Date.UTC(y, m - 1, d));

  for (let i = 0; i < maxDays; i++) {
    const yy = cur.getUTCFullYear();
    const mm = String(cur.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(cur.getUTCDate()).padStart(2, '0');
    const key = `${yy}-${mm}-${dd}`;
    if (key < EPOCH_DATE_KEY) break;
    const challengeNum = getDailyChallengeNumber(key);
    const isToday = key === todayKey;
    const shortDate = `${MONTH_NAMES[cur.getUTCMonth()]} ${cur.getUTCDate()}`;
    entries.push({
      dateKey: key,
      challengeNum,
      label: isToday ? `Today (#${challengeNum})` : `${shortDate} (#${challengeNum})`,
      isToday,
    });
    cur.setUTCDate(cur.getUTCDate() - 1);
  }
  return entries;
}
