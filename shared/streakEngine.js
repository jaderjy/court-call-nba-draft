import { getEasternGraceDate, getTodayDateKey } from './dailyCalendar.js';

export const TIMEOUT_START = 1;
export const TIMEOUT_MAX = 2;
export const TIMEOUT_THRESHOLD = 7;
export const PLAY_IN_MIN_STREAK = 4;

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function addDays(dateKey, deltaDays) {
  const [y, m, d] = String(dateKey || '').split('-').map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

export function isDynastyR1Won(attemptState) {
  if (!attemptState || typeof attemptState !== 'object') return false;
  if (Number(attemptState.rings || 0) >= 1) return true;
  if (Number(attemptState.round || 1) >= 2) return true;
  if (Array.isArray(attemptState.roundResults)) {
    return attemptState.roundResults.some((r) => Boolean(r?.won));
  }
  return false;
}

export function computeUnifiedStreak(activityRows = [], options = {}) {
  const now = options.now instanceof Date ? options.now : new Date();
  const todayDate = DATE_KEY_RE.test(options.todayDate || '') ? options.todayDate : getTodayDateKey(now);
  const graceDate = DATE_KEY_RE.test(options.graceDate || '') ? options.graceDate : getEasternGraceDate(now);

  const byDate = new Map();
  for (const row of Array.isArray(activityRows) ? activityRows : []) {
    const dk = String(row?.dateKey || row?.date_key || '').trim();
    if (!DATE_KEY_RE.test(dk) || dk > todayDate) continue;
    const final24 = Boolean(row.didFinal24 ?? row.did_final24 ?? row.final24);
    const dynasty = Boolean(row.didDynasty ?? row.did_dynasty ?? row.dynasty);
    const liveDraft = Boolean(row.didLiveDraft ?? row.did_live_draft ?? row.liveDraft);
    if (!final24 && !dynasty && !liveDraft) continue;
    const prev = byDate.get(dk);
    const mergedFinal24 = Boolean(prev?.final24 || final24);
    const mergedDynasty = Boolean(prev?.dynasty || dynasty);
    const mergedLiveDraft = Boolean(prev?.liveDraft || liveDraft);
    byDate.set(dk, {
      final24: mergedFinal24,
      dynasty: mergedDynasty,
      liveDraft: mergedLiveDraft,
      dailyDouble: mergedFinal24 && mergedDynasty,
    });
  }

  const todayEntry = byDate.get(todayDate);
  const todayStatus = {
    final24: Boolean(todayEntry?.final24),
    dynasty: Boolean(todayEntry?.dynasty),
    liveDraft: Boolean(todayEntry?.liveDraft),
    dailyDouble: Boolean(todayEntry?.final24 && todayEntry?.dynasty),
  };

  const activeDates = Array.from(byDate.keys()).sort();
  const curMonth = todayDate.slice(0, 7);
  const totalActiveDays = activeDates.length;
  const monthlyActiveDays = activeDates.filter((d) => d.startsWith(curMonth)).length;

  let streak = 0;
  let maxStreak = 0;
  let timeoutsAvailable = TIMEOUT_START;
  let timeoutProgress = 0;
  const playInUsedMonths = new Set();
  let pendingPlayIn = null;
  let playInRedeemedOn = null;

  if (activeDates.length > 0) {
    let cursor = activeDates[0];
    let activeIdx = 0;

    while (cursor <= todayDate) {
      if (streak === 0 && !pendingPlayIn) {
        while (activeIdx < activeDates.length && activeDates[activeIdx] < cursor) activeIdx++;
        if (activeIdx >= activeDates.length) break;
        cursor = activeDates[activeIdx];
      }

      const entry = byDate.get(cursor);
      if (entry) {
        if (pendingPlayIn && pendingPlayIn.targetDate === cursor) {
          if (entry.dailyDouble) {
            playInUsedMonths.add(cursor.slice(0, 7));
            streak = pendingPlayIn.droppedStreak + 1;
            playInRedeemedOn = cursor;
            pendingPlayIn = null;
          } else if (cursor < graceDate) {
            pendingPlayIn = null;
            streak = 1;
          } else {
            // Still inside today / 3:00 AM ET grace window — keep Play-In armed while counting today
            streak = 1;
          }
        } else {
          if (pendingPlayIn && pendingPlayIn.targetDate < graceDate) {
            pendingPlayIn = null;
          }
          streak += 1;
        }

        if (streak > maxStreak) maxStreak = streak;

        const pts = entry.dailyDouble ? 2 : 1;
        if (timeoutsAvailable < TIMEOUT_MAX) {
          timeoutProgress += pts;
          while (timeoutProgress >= TIMEOUT_THRESHOLD && timeoutsAvailable < TIMEOUT_MAX) {
            timeoutProgress -= TIMEOUT_THRESHOLD;
            timeoutsAvailable += 1;
          }
          if (timeoutsAvailable >= TIMEOUT_MAX) {
            timeoutProgress = 0;
          }
        } else {
          timeoutProgress = 0;
        }
      } else if (cursor < graceDate) {
        // Strictly closed & missed day
        if (pendingPlayIn && pendingPlayIn.targetDate <= cursor) {
          pendingPlayIn = null;
          streak = 0;
        } else if (streak > 0) {
          if (timeoutsAvailable >= 1) {
            timeoutsAvailable -= 1;
          } else {
            const nextDay = addDays(cursor, 1);
            const nextMonth = nextDay.slice(0, 7);
            if (streak >= PLAY_IN_MIN_STREAK && !playInUsedMonths.has(nextMonth)) {
              pendingPlayIn = {
                droppedStreak: streak,
                missedDate: cursor,
                targetDate: nextDay,
                month: nextMonth,
              };
            }
            streak = 0;
          }
        }
      }

      cursor = addDays(cursor, 1);
    }
  }

  if (pendingPlayIn && pendingPlayIn.targetDate < graceDate) {
    pendingPlayIn = null;
  }

  let playIn;
  if (pendingPlayIn) {
    const targetEntry = byDate.get(pendingPlayIn.targetDate);
    playIn = {
      armed: true,
      redeemed: false,
      eligibleThisMonth: true,
      droppedStreak: pendingPlayIn.droppedStreak,
      targetDate: pendingPlayIn.targetDate,
      final24Done: Boolean(targetEntry?.final24),
      dynastyDone: Boolean(targetEntry?.dynasty),
    };
  } else {
    const redeemedRecently = Boolean(
      playInRedeemedOn && (playInRedeemedOn === todayDate || playInRedeemedOn === graceDate)
    );
    playIn = {
      armed: false,
      redeemed: redeemedRecently,
      eligibleThisMonth: !playInUsedMonths.has(curMonth),
      droppedStreak: 0,
      targetDate: null,
      final24Done: false,
      dynastyDone: false,
    };
  }

  return {
    currentStreak: streak,
    maxStreak,
    totalActiveDays,
    monthlyActiveDays,
    timeoutsAvailable,
    timeoutProgress,
    timeoutThreshold: TIMEOUT_THRESHOLD,
    playIn,
    todayStatus,
  };
}
