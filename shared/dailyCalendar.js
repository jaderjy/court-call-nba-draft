export function getTodayDateKey(date = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // fallback below
  }
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDailyChallengeNumber(dateKey = getTodayDateKey()) {
  const epoch = Date.UTC(2026, 11, 20); // Dec 20, 2026 = #1
  const [y, m, d] = dateKey.split('-').map(Number);
  const current = Date.UTC(y || 2026, (m || 12) - 1, d || 24);
  return Math.max(1, Math.floor((current - epoch) / 86400000) + 1);
}

export function daysBetween(first, second) {
  return (Date.parse(second) - Date.parse(first)) / 86400000;
}

export function nextDailyStreak(streak, previous, today) {
  const gap = daysBetween(previous, today);
  if (gap === 0) return Math.max(1, streak || 0);
  return gap === 1 ? (streak || 0) + 1 : 1;
}

export function getEasternGraceDate(date = new Date()) {
  const hour = Number(new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', hour: '2-digit', hourCycle: 'h23',
  }).format(date));
  const today = getTodayDateKey(date);
  if (hour >= 3) return today;
  const previous = new Date(`${today}T00:00:00Z`);
  previous.setUTCDate(previous.getUTCDate() - 1);
  return previous.toISOString().slice(0,10);
}

export function nextEasternMidnight(now = new Date()) {
  const dateKey = getTodayDateKey(now);
  let min = Math.floor(+now / 1000) * 1000, max = min + 27 * 3600_000;
  while (max - min > 1000) {
    const middle = Math.floor((min + max) / 2000) * 1000;
    if (getTodayDateKey(new Date(middle)) === dateKey) min = middle;
    else max = middle;
  }
  return max;
}
