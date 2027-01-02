import { addDays } from '../shared/streakEngine.js';
import { isFinal24DraftDay } from './final24Draft.js';

// Crew standings built from saved results: the Weekly Front Office Cup and head-to-head records.
// Points come from where you place, never from raw scores, so a Final 24 scoring change cannot tilt a week.
const PLACE_POINTS = [10, 7, 5];
const FINISH_POINTS = 3;
const BEST_OF = { final24: 5, dynasty: 3, drafts: 3 };

/** Monday of the week that holds dateKey. */
export function weekStartOf(dateKey) {
  const day = new Date(`${dateKey}T00:00:00Z`).getUTCDay();
  return addDays(dateKey, -((day + 6) % 7));
}

/** One identity per person: every browser linked to an account counts as that account. */
function createIdentities({ final24, dynasty, drafts, links }) {
  const userOf = new Map(links.map((link) => [link.clientId, link.userId]));
  const rows = [...final24, ...dynasty, ...drafts];
  for (const row of rows) if (row.userId && !userOf.has(row.clientId)) userOf.set(row.clientId, row.userId);
  const keyOf = ({ clientId, userId }) => {
    const user = userId || userOf.get(clientId);
    return user ? `u:${user}` : `c:${clientId}`;
  };
  const names = new Map();
  for (const row of [...rows].sort((a, b) => a.at - b.at)) {
    const key = keyOf(row);
    if (row.name !== 'Anonymous' || !names.has(key)) names.set(key, row.name);
  }
  return { keyOf, names };
}

/** Groups rows into contests, keeps each person's best row, and gives equal results the same place. */
function rankContests(rows, contestOf, keyOf, compare) {
  const contests = new Map();
  for (const row of rows) {
    const contest = contests.get(contestOf(row)) || new Map();
    contests.set(contestOf(row), contest);
    const key = keyOf(row);
    if (!contest.has(key) || compare(row, contest.get(key)) < 0) contest.set(key, row);
  }
  return [...contests.values()].map((contest) => {
    const places = new Map();
    for (const [key, row] of contest) {
      places.set(key, 1 + [...contest.values()].filter((other) => compare(other, row) < 0).length);
    }
    return { dateKey: contest.values().next().value.dateKey, places };
  });
}

/**
 * activity: { final24, dynasty, drafts, links } from LeaderboardStore.getCrewActivity.
 * openDate: the day still being played. Its daily scores stay out until it closes, which also keeps them unspoiled.
 */
export function buildFrontOffice(activity, { openDate, clientIds = [], userId = null }) {
  const { keyOf, names } = createIdentities(activity);
  const byScore = (a, b) => b.score - a.score || b.tiebreaker - a.tiebreaker;
  const byFinal24Score = (a, b) => b.score - a.score || (isFinal24DraftDay(a.dateKey) ? 0 : b.tiebreaker - a.tiebreaker);
  const settled = (rows) => rows.filter((row) => row.dateKey < openDate);
  const contests = {
    final24: rankContests(settled(activity.final24), (row) => row.dateKey, keyOf, byFinal24Score),
    dynasty: rankContests(settled(activity.dynasty), (row) => row.dateKey, keyOf, byScore),
    // A draft against only CPUs is practice, so it needs a second crew member to count.
    drafts: rankContests(activity.drafts, (row) => row.matchId, keyOf, (a, b) => a.place - b.place)
      .filter((contest) => contest.places.size > 1),
  };
  const mine = new Set(clientIds.map((clientId) => keyOf({ clientId })));
  if (userId) mine.add(`u:${userId}`);

  const week = (start) => {
    const end = addDays(start, 6);
    const people = new Map();
    for (const [kind, list] of Object.entries(contests)) {
      for (const { dateKey, places } of list) {
        if (dateKey < start || dateKey > end) continue;
        for (const [key, place] of places) {
          const person = people.get(key) || { final24: [], dynasty: [], drafts: [] };
          person[kind].push(PLACE_POINTS[place - 1] ?? FINISH_POINTS);
          people.set(key, person);
        }
      }
    }
    const rows = [...people].map(([key, points]) => {
      const sums = Object.fromEntries(Object.entries(BEST_OF).map(([kind, count]) => [
        kind, points[kind].sort((a, b) => b - a).slice(0, count).reduce((sum, value) => sum + value, 0),
      ]));
      return { name: names.get(key), isYou: mine.has(key), ...sums, total: sums.final24 + sums.dynasty + sums.drafts };
    }).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
    return rows.map((row) => ({ rank: 1 + rows.filter((other) => other.total > row.total).length, ...row }));
  };

  const pairs = new Map();
  for (const { places } of Object.values(contests).flat()) {
    const keys = [...places.keys()].sort((a, b) => Number(mine.has(b)) - Number(mine.has(a)) || a.localeCompare(b));
    for (let i = 0; i < keys.length; i++) {
      for (let j = i + 1; j < keys.length; j++) {
        const id = JSON.stringify([keys[i], keys[j]]);
        const pair = pairs.get(id) || { name: names.get(keys[i]), rival: names.get(keys[j]), isYou: mine.has(keys[i]), wins: 0, losses: 0, ties: 0 };
        const gap = places.get(keys[i]) - places.get(keys[j]);
        pair[gap < 0 ? 'wins' : gap > 0 ? 'losses' : 'ties'] += 1;
        pairs.set(id, pair);
      }
    }
  }
  const played = (pair) => pair.wins + pair.losses + pair.ties;
  const rivals = [...pairs.values()].sort((a, b) => Number(b.isYou) - Number(a.isYou) || played(b) - played(a));

  const start = weekStartOf(openDate);
  const last = week(addDays(start, -7));
  return {
    cup: {
      weekStart: start,
      weekEnd: addDays(start, 6),
      rows: week(start).slice(0, 25),
      lastWinners: last.filter((row) => row.rank === 1).map((row) => row.name),
    },
    rivals: (rivals.some((pair) => pair.isYou) ? rivals.filter((pair) => pair.isYou) : rivals).slice(0, 10),
  };
}
