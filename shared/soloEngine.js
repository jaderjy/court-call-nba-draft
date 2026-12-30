// Shared Solo Challenges Engine for HoopDuel:
//   1. Deep Cut 7 (5,203-player full NBA history open-recall rarity challenge)
//   2. Daily $15 Salary Cap Challenge (deterministic 5x5 board + 82-game season sim + percentile)

import {
  PLAYERS,
  hashDateSeed,
  mulberry32,
  seededShuffle,
  buildDailySalaryCapBoard,
  getTeamInfo,
} from './players.js';
import { ALL_PLAYERS_RAW } from './allPlayers.js';
import {
  createEmptyRoster,
  optimizeRosterPositions,
  calculateTeamMetrics,
} from './gameEngine.js';

import { daysBetween, getTodayDateKey, getDailyChallengeNumber } from './dailyCalendar.js';
export { getTodayDateKey, getDailyChallengeNumber };

export function parseHeightInches(h = '') {
  const m = String(h).match(/(\d+)['-]\s*(\d+)/);
  if (!m) return 0;
  return Number(m[1]) * 12 + Number(m[2]);
}

function formatHeight(inches) {
  if (!inches || inches <= 0) return 'Unknown height';
  return `${Math.floor(inches / 12)}'${inches % 12}"`;
}

// Build complete 5,203-player directory enriched with curated PLAYERS metadata (nicknames, awards, colors)
const CURATED_BY_NBA_ID = new Map();
for (const p of PLAYERS) {
  if (p.nbaId) CURATED_BY_NBA_ID.set(Number(p.nbaId), p);
}

export const ALL_NBA_DIRECTORY = ALL_PLAYERS_RAW.map((row) => {
  const [
    nbaId, name, team, jersey, pos, heightInches, country, college,
    draftYear, draftRound, draftPick, ppg, rpg, apg, fromYear, toYear, activeFlag,
  ] = row;
  const curated = CURATED_BY_NBA_ID.get(Number(nbaId)) || null;
  const teamInfo = getTeamInfo(team);
  const displayPos = pos || curated?.primaryPos || '—';
  const hi = heightInches || (curated?.stats?.height ? parseHeightInches(curated.stats.height) : null);

  return {
    id: `nba_${nbaId}`,
    nbaId,
    name,
    nickname: curated?.nickname || '',
    searchKey: `${name} ${curated?.nickname || ''}`.toLowerCase(),
    team: team || curated?.team || 'NBA',
    teamColor: curated?.teamColor || teamInfo.color || '#334155',
    secondaryColor: curated?.secondaryColor || teamInfo.accent || '#F59E0B',
    jersey: jersey || curated?.jersey || '',
    pos: displayPos,
    primaryPos: curated?.primaryPos || displayPos.split('-')[0] || 'G',
    heightInches: hi,
    heightDisplay: formatHeight(hi),
    country: country || 'USA',
    college: college || '',
    draftYear: draftYear ?? null,
    draftRound: draftRound ?? null,
    draftPick: draftPick ?? null,
    ppg: ppg ?? curated?.stats?.ppg ?? null,
    rpg: rpg ?? curated?.stats?.rpg ?? null,
    apg: apg ?? curated?.stats?.apg ?? null,
    fromYear: fromYear ?? null,
    toYear: toYear ?? null,
    active: Boolean(activeFlag),
    curated: Boolean(curated),
    ovr: curated?.ovr ?? null,
    tier: curated?.tier ?? null,
    rings: curated?.stats?.rings ?? 0,
    allStars: curated?.stats?.allStars ?? 0,
    mvps: curated?.stats?.mvps ?? 0,
    dpoys: curated?.stats?.dpoys ?? 0,
  };
});

const DIRECTORY_BY_ID = new Map(ALL_NBA_DIRECTORY.map((p) => [p.id, p]));

function getPopularityWeight(p) {
  let w = 2;
  const ppg = p.ppg ?? 0;
  const rpg = p.rpg ?? 0;
  const apg = p.apg ?? 0;
  if (p.curated) {
    w += 140;
    w += (p.mvps || 0) * 220;
    w += (p.allStars || 0) * 32;
    w += (p.rings || 0) * 26;
    w += (p.dpoys || 0) * 30;
    if (p.tier === 'S') w += 320;
    else if (p.tier === 'A') w += 150;
    else if (p.tier === 'B') w += 85;
    if (p.ovr && p.ovr >= 80) w += (p.ovr - 78) * 14;
    if (p.active) w += 55 + Math.max(0, ppg - 10) * 10;
  } else {
    if (p.active) w += 10;
    if (p.toYear && p.toYear >= 2015) w += 4;
  }
  w += Math.pow(Math.max(0, ppg), 1.35) * 0.9;
  w += rpg * 1.8 + apg * 2.4;

  if (p.draftPick === 1) w += 70;
  else if (p.draftPick && p.draftPick <= 5) w += 30;
  else if (p.draftPick && p.draftPick <= 14) w += 10;

  const years = p.fromYear && p.toYear ? Math.max(1, p.toYear - p.fromYear + 1) : 1;
  w += years * 2.0;
  return Math.max(6.5, w);
}

const POP_WEIGHT_BY_ID = new Map(ALL_NBA_DIRECTORY.map((p) => [p.id, getPopularityWeight(p)]));
const weightOf = (p) => POP_WEIGHT_BY_ID.get(p.id) ?? getPopularityWeight(p);

// Fast open-recall search across ALL 5,203 historical & active NBA players (never filters out wrong answers!)
export function searchAllPlayers(query, excludeIds = [], limit = 10) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return [];
  const excluded = new Set(excludeIds);
  const scored = [];
  for (const p of ALL_NBA_DIRECTORY) {
    if (excluded.has(p.id)) continue;
    const nameLower = p.name.toLowerCase();
    const parts = nameLower.split(/\s+/);
    let rank = -1;
    if (nameLower === q) rank = 0;
    else if (nameLower.startsWith(q)) rank = 1;
    else if (parts.some((part) => part.startsWith(q))) rank = 2;
    else if (nameLower.includes(q)) rank = 3;
    else if (p.nickname && p.nickname.toLowerCase().includes(q)) rank = 4;
    if (rank === -1) continue;
    scored.push({ p, rank, pop: getPopularityWeight(p) });
  }
  scored.sort((a, b) => a.rank - b.rank || b.pop - a.pop);
  return scored.slice(0, limit).map((x) => x.p);
}

// === PURE BALL-KNOWLEDGE FUZZY AUTOCORRECT RESOLVER ===
function normalizeName(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripSuffix(norm) {
  return norm.replace(/\s+(jr|sr|ii|iii|iv|v)$/, '').trim();
}

function damerauLevenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 4) return 99;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + 1);
      }
      dp[i][j] = val;
    }
  }
  return dp[m][n];
}

const COMMON_ALIASES = {
  mj: 'michael jordan',
  lebron: 'lebron james',
  bron: 'lebron james',
  kobe: 'kobe bryant',
  shaq: 'shaquille o neal',
  kd: 'kevin durant',
  steph: 'stephen curry',
  'steph curry': 'stephen curry',
  curry: 'stephen curry',
  ai: 'allen iverson',
  cp3: 'chris paul',
  sga: 'shai gilgeous alexander',
  shai: 'shai gilgeous alexander',
  wemby: 'victor wembanyama',
  giannis: 'giannis antetokounmpo',
  jokic: 'nikola jokic',
  luka: 'luka doncic',
  dame: 'damian lillard',
  kat: 'karl anthony towns',
  kcp: 'kentavious caldwell pope',
  mpj: 'michael porter jr',
  jjj: 'jaren jackson jr',
  dlo: 'd angelo russell',
  ad: 'anthony davis',
  pg13: 'paul george',
  kg: 'kevin garnett',
  tmac: 'tracy mcgrady',
  't mac': 'tracy mcgrady',
  dirk: 'dirk nowitzki',
  kawhi: 'kawhi leonard',
  hakeem: 'hakeem olajuwon',
  kareem: 'kareem abdul jabbar',
  magic: 'magic johnson',
  wilt: 'wilt chamberlain',
  kyrie: 'kyrie irving',
  westbrook: 'russell westbrook',
  melo: 'carmelo anthony',
  drose: 'derrick rose',
  'd rose': 'derrick rose',
};

// Precomputed normalized index for instant fuzzy lookup across all 5,203 players
const NORM_INDEX = ALL_NBA_DIRECTORY.map((p) => {
  const norm = normalizeName(p.name);
  const noSuf = stripSuffix(norm);
  const tokens = noSuf.split(' ');
  return {
    p,
    norm,
    noSuf,
    first: tokens[0] || '',
    last: tokens[tokens.length - 1] || '',
    pop: getPopularityWeight(p),
  };
});

export function resolveTypedPlayer(rawInput, excludeIds = []) {
  const qualified = String(rawInput || '').match(/^(.*?)\s*\((\d{4})(?:[–-](\d{4}))?\)\s*$/);
  const cleaned = normalizeName(qualified?.[1] ?? rawInput);
  if (cleaned.length < 2) return { status: 'not-found', query: rawInput };

  const excluded = new Set(excludeIds);
  const aliased = COMMON_ALIASES[cleaned] || null;
  const target = aliased ? normalizeName(aliased) : cleaned;
  const targetNoSuf = stripSuffix(target);

  // 1. Exact full-name or alias match
  const fullMatches = NORM_INDEX.filter(entry => entry.norm === cleaned);
  if (fullMatches.length > 1 && !qualified) {
    return { status: 'ambiguous', query: rawInput, count: fullMatches.length, options: fullMatches.map(entry => entry.p) };
  }
  if (qualified) {
    const selected = fullMatches.filter(entry => entry.p.fromYear === Number(qualified[2]) &&
      (!qualified[3] || entry.p.toYear === Number(qualified[3])));
    if (selected.length !== 1) return { status: 'not-found', query: rawInput };
    const player = selected[0].p;
    return { status: excluded.has(player.id) ? 'duplicate' : 'matched', player, autocorrected: false };
  }
  const exactMatches = (fullMatches.length ? fullMatches : NORM_INDEX.filter(entry => entry.norm === target))
    .sort((a, b) => b.pop - a.pop);

  if (exactMatches.length > 0) {
    const picked = exactMatches.find((e) => !excluded.has(e.p.id)) || exactMatches[0];
    if (excluded.has(picked.p.id)) {
      return { status: 'duplicate', player: picked.p, autocorrected: false };
    }
    return { status: 'matched', player: picked.p, autocorrected: false };
  }

  // 2. Single-word surname check (unique match wins; multiple -> ambiguous, never costs a try!)
  const inputTokens = targetNoSuf.split(' ');
  if (inputTokens.length === 1 && targetNoSuf.length >= 4) {
    const byLast = NORM_INDEX.filter((e) => e.last === targetNoSuf).sort((a, b) => b.pop - a.pop);
    if (byLast.length === 1) {
      const only = byLast[0].p;
      if (excluded.has(only.id)) return { status: 'duplicate', player: only, autocorrected: true };
      return { status: 'matched', player: only, autocorrected: true };
    }
    if (byLast.length > 1) {
      return { status: 'ambiguous', count: byLast.length, query: rawInput };
    }
  }

  // 3. Damerau-Levenshtein fuzzy autocorrect across all 5,203 players
  const maxDist = targetNoSuf.length <= 7 ? 1 : targetNoSuf.length <= 13 ? 2 : 3;
  const inFirst = inputTokens[0] || '';
  const inLast = inputTokens[inputTokens.length - 1] || '';

  let best = null;
  for (const entry of NORM_INDEX) {
    let dist = damerauLevenshtein(targetNoSuf, entry.noSuf);
    let ok = dist <= maxDist;

    if (!ok && inputTokens.length >= 2 && entry.first && entry.last) {
      const dF = damerauLevenshtein(inFirst, entry.first);
      const dL = damerauLevenshtein(inLast, entry.last);
      const maxF = Math.max(1, entry.first.length <= 5 ? 1 : 2);
      const maxL = Math.max(1, entry.last.length <= 5 ? 1 : 2);
      if (dF <= maxF && dL <= maxL && dF + dL <= 3) {
        dist = dF + dL;
        ok = true;
      }
    }

    if (!ok) continue;
    const score = dist * 1000 - Math.log10(Math.max(1, entry.pop)) * 20;
    if (!best || score < best.score) {
      best = { entry, dist, score };
    }
  }

  if (best) {
    const p = best.entry.p;
    if (excluded.has(p.id)) {
      return { status: 'duplicate', player: p, autocorrected: true };
    }
    return { status: 'matched', player: p, autocorrected: true, distance: best.dist };
  }

  return { status: 'not-found', query: rawInput };
}

const fmtStatMiss = (p, v, label, shortfall) =>
  v !== null && v !== undefined
    ? `${p.name} averaged ${v} ${label}, ${shortfall}.`
    : `No recorded ${label} for ${p.name}.`;
const fmtDraft = (p) => {
  if (!p.draftYear && !p.draftRound && !p.draftPick) return 'went undrafted';
  if (!p.draftPick) {
    return p.draftRound
      ? `taken in Round ${p.draftRound} in ${p.draftYear || 'the NBA Draft'}`
      : `drafted in ${p.draftYear || 'the NBA Draft'}`;
  }
  return p.draftRound === 1
    ? `drafted #${p.draftPick} overall in ${p.draftYear}`
    : `taken in Round ${p.draftRound || '?'} (#${p.draftPick}) in ${p.draftYear}`;
};
const POS_NAMES = {
  G: 'Guard',
  F: 'Forward',
  C: 'Center',
  'G-F': 'Guard-Forward',
  'F-G': 'Forward-Guard',
  'F-C': 'Forward-Center',
  'C-F': 'Center-Forward',
};
const fmtPos = (pos) => POS_NAMES[pos] || pos || 'another position';
const fmtCollegeMiss = (p, school) =>
  p.college ? `${p.name} attended ${p.college}, not ${school}.` : `${p.name} didn't attend ${school}.`;
const fmtCountryMiss = (p, target) =>
  p.country ? `${p.name} is from ${p.country}, not ${target}.` : `${p.name} isn't from ${target}.`;

export const DEEP_CUT_PROMPTS = [
  {
    id: 'apg-6',
    category: 'stats',
    title: '6+ APG',
    subtitle: 'Averaged at least 6.0 assists per game (career, or current season for active players)',
    badge: 'Playmaker',
    matches: (p) => p.apg !== null && p.apg >= 6.0,
    explainMismatch: (p) => fmtStatMiss(p, p.apg, 'APG', 'short of 6.0'),
  },
  {
    id: 'ppg-20',
    category: 'stats',
    title: '20+ PPG Scorer',
    subtitle: 'Averaged at least 20.0 points per game',
    badge: 'Bucket Getter',
    matches: (p) => p.ppg !== null && p.ppg >= 20.0,
    explainMismatch: (p) => fmtStatMiss(p, p.ppg, 'PPG', 'under 20.0'),
  },
  {
    id: 'ppg-15-19',
    category: 'stats',
    title: '15.0 – 19.9 PPG',
    subtitle: 'Solid scorer right between 15.0 and 19.9 PPG',
    badge: 'Scoring Range',
    matches: (p) => p.ppg !== null && p.ppg >= 15.0 && p.ppg < 20.0,
    explainMismatch: (p) => fmtStatMiss(p, p.ppg, 'PPG', 'outside 15.0–19.9'),
  },
  {
    id: 'rpg-9',
    category: 'stats',
    title: '9+ RPG Rebounder',
    subtitle: 'Averaged at least 9.0 rebounds per game',
    badge: 'Glass Cleaner',
    matches: (p) => p.rpg !== null && p.rpg >= 9.0,
    explainMismatch: (p) => fmtStatMiss(p, p.rpg, 'RPG', 'under 9.0'),
  },
  {
    id: 'ppg-under-5',
    category: 'stats',
    title: 'Under 5.0 PPG Role Player',
    subtitle: 'Averaged fewer than 5.0 points per game (above 0.0)',
    badge: 'Deep Bench',
    matches: (p) => p.ppg !== null && p.ppg > 0 && p.ppg < 5.0,
    explainMismatch: (p) => fmtStatMiss(p, p.ppg, 'PPG', 'not under 5.0'),
  },
  {
    id: 'undrafted',
    category: 'draft',
    title: 'Undrafted Player',
    subtitle: 'Name any player who went undrafted',
    badge: 'Undrafted',
    matches: (p) => !p.draftYear && !p.draftRound && !p.draftPick,
    explainMismatch: (p) => `${p.name} wasn't undrafted — ${fmtDraft(p)}.`,
  },
  {
    id: 'second-round',
    category: 'draft',
    title: '2nd Round Draft Pick',
    subtitle: 'Selected in Round 2 of the Draft',
    badge: '2nd Rounder',
    matches: (p) => p.draftRound === 2,
    explainMismatch: (p) => `${p.name} wasn't a 2nd-round pick — ${fmtDraft(p)}.`,
  },
  {
    id: 'pick-1',
    category: 'draft',
    title: '#1 Overall Pick',
    subtitle: 'Selected 1st overall in any NBA Draft',
    badge: 'Top Pick',
    matches: (p) => p.draftPick === 1,
    explainMismatch: (p) => `${p.name} wasn't drafted #1 overall — ${fmtDraft(p)}.`,
  },
  {
    id: 'top-5-pick',
    category: 'draft',
    title: 'Top 5 Draft Pick',
    subtitle: 'Selected between #1 and #5 overall',
    badge: 'Top 5 Pick',
    matches: (p) => p.draftPick !== null && p.draftPick >= 1 && p.draftPick <= 5,
    explainMismatch: (p) => `${p.name} wasn't a top-5 pick — ${fmtDraft(p)}.`,
  },
  {
    id: 'late-first',
    category: 'draft',
    title: 'Late 1st Round (#20–#30)',
    subtitle: 'Drafted in Round 1 at pick #20 or later',
    badge: 'Late 1st',
    matches: (p) => p.draftRound === 1 && p.draftPick !== null && p.draftPick >= 20,
    explainMismatch: (p) => `${p.name} wasn't a late 1st-round pick — ${fmtDraft(p)}.`,
  },
  {
    id: 'draft-1990s',
    category: 'draft',
    title: 'Drafted in the 1990s',
    subtitle: 'Drafted between 1990 and 1999',
    badge: '90s Draft',
    matches: (p) => p.draftYear !== null && p.draftYear >= 1990 && p.draftYear <= 1999,
    explainMismatch: (p) => `${p.name} wasn't drafted in the 1990s — ${fmtDraft(p)}.`,
  },
  {
    id: 'draft-2000s',
    category: 'draft',
    title: 'Drafted in the 2000s',
    subtitle: 'Drafted between 2000 and 2009',
    badge: '2000s Draft',
    matches: (p) => p.draftYear !== null && p.draftYear >= 2000 && p.draftYear <= 2009,
    explainMismatch: (p) => `${p.name} wasn't drafted in the 2000s — ${fmtDraft(p)}.`,
  },
  {
    id: 'draft-2010s',
    category: 'draft',
    title: 'Drafted in the 2010s',
    subtitle: 'Drafted between 2010 and 2019',
    badge: '2010s Draft',
    matches: (p) => p.draftYear !== null && p.draftYear >= 2010 && p.draftYear <= 2019,
    explainMismatch: (p) => `${p.name} wasn't drafted in the 2010s — ${fmtDraft(p)}.`,
  },
  {
    id: 'draft-2020s',
    category: 'draft',
    title: 'Drafted in the 2020s',
    subtitle: 'Drafted in 2020 or later',
    badge: '2020s Draft',
    matches: (p) => p.draftYear !== null && p.draftYear >= 2020,
    explainMismatch: (p) => `${p.name} wasn't drafted in the 2020s — ${fmtDraft(p)}.`,
  },
  {
    id: 'seven-footer',
    category: 'size',
    title: "7-Footer (7'0\"+)",
    subtitle: "Listed at 7'0\" or taller",
    badge: '7-Footer',
    matches: (p) => p.heightInches !== null && p.heightInches >= 84,
    explainMismatch: (p) => `${p.name} is listed at ${p.heightDisplay || "under 7'0\""}, shy of 7 feet.`,
  },
  {
    id: 'short-guard',
    category: 'size',
    title: "6'1\" or Shorter",
    subtitle: "Listed at 6'1\" or under",
    badge: 'Small Guard',
    matches: (p) => p.heightInches !== null && p.heightInches > 0 && p.heightInches <= 73,
    explainMismatch: (p) => `${p.name} is listed at ${p.heightDisplay || "over 6'1\""}, taller than 6'1".`,
  },
  {
    id: 'pos-center',
    category: 'pos',
    title: 'Center (C)',
    subtitle: 'Listed with Center eligibility (C)',
    badge: 'Big Man',
    matches: (p) => String(p.pos || '').includes('C'),
    explainMismatch: (p) => `${p.name} played ${fmtPos(p.pos)}, not Center.`,
  },
  {
    id: 'pos-forward',
    category: 'pos',
    title: 'Forward (F)',
    subtitle: 'Listed with Forward eligibility (F)',
    badge: 'Forward',
    matches: (p) => String(p.pos || '').includes('F'),
    explainMismatch: (p) => `${p.name} played ${fmtPos(p.pos)}, not Forward.`,
  },
  {
    id: 'pos-guard',
    category: 'pos',
    title: 'Guard (G)',
    subtitle: 'Listed with Guard eligibility (G)',
    badge: 'Guard',
    matches: (p) => String(p.pos || '').includes('G'),
    explainMismatch: (p) => `${p.name} played ${fmtPos(p.pos)}, not Guard.`,
  },
  {
    id: 'international',
    category: 'origin',
    title: 'International (Non-USA)',
    subtitle: 'Country listed as outside the United States',
    badge: 'Global Hoops',
    matches: (p) => Boolean(p.country && p.country !== 'USA'),
    explainMismatch: (p) => `${p.name} is from ${p.country || 'the USA'}, not international.`,
  },
  {
    id: 'canada',
    category: 'origin',
    title: 'Canadian Hooper',
    subtitle: 'Listed country: Canada',
    badge: 'Canada',
    matches: (p) => p.country === 'Canada',
    explainMismatch: (p) => fmtCountryMiss(p, 'Canada'),
  },
  {
    id: 'france',
    category: 'origin',
    title: 'French Hooper',
    subtitle: 'Listed country: France',
    badge: 'France',
    matches: (p) => p.country === 'France',
    explainMismatch: (p) => fmtCountryMiss(p, 'France'),
  },
  {
    id: 'college-duke',
    category: 'college',
    title: 'Duke Blue Devil',
    subtitle: 'Attended Duke University',
    badge: 'College',
    matches: (p) => p.college === 'Duke',
    explainMismatch: (p) => fmtCollegeMiss(p, 'Duke'),
  },
  {
    id: 'college-kentucky',
    category: 'college',
    title: 'Kentucky Wildcat',
    subtitle: 'Attended the University of Kentucky',
    badge: 'College',
    matches: (p) => p.college === 'Kentucky',
    explainMismatch: (p) => fmtCollegeMiss(p, 'Kentucky'),
  },
  {
    id: 'college-unc',
    category: 'college',
    title: 'North Carolina Tar Heel',
    subtitle: 'Attended UNC Chapel Hill',
    badge: 'College',
    matches: (p) => p.college === 'North Carolina',
    explainMismatch: (p) => fmtCollegeMiss(p, 'North Carolina'),
  },
  {
    id: 'college-ucla',
    category: 'college',
    title: 'UCLA Bruin',
    subtitle: 'Attended UCLA',
    badge: 'College',
    matches: (p) => p.college === 'UCLA',
    explainMismatch: (p) => fmtCollegeMiss(p, 'UCLA'),
  },
  {
    id: 'college-kansas',
    category: 'college',
    title: 'Kansas Jayhawk',
    subtitle: 'Attended the University of Kansas',
    badge: 'College',
    matches: (p) => p.college === 'Kansas',
    explainMismatch: (p) => fmtCollegeMiss(p, 'Kansas'),
  },
  {
    id: 'active-2026',
    category: 'era',
    title: 'Active Player (2025–26)',
    subtitle: 'Currently on an active roster this season',
    badge: 'Active Now',
    matches: (p) => Boolean(p.active),
    explainMismatch: (p) =>
      `${p.name} isn't active this season${p.fromYear ? ` (played ${p.fromYear}–${p.toYear || '?'})` : ''}.`,
  },
  {
    id: 'vet-15-seasons',
    category: 'era',
    title: '15+ Season Veteran',
    subtitle: 'Played across at least 15 seasons',
    badge: 'Ironman',
    matches: (p) => p.fromYear !== null && p.toYear !== null && p.toYear - p.fromYear >= 14,
    explainMismatch: (p) =>
      `${p.name} played ${
        p.fromYear && p.toYear ? `${p.toYear - p.fromYear + 1} seasons (${p.fromYear}–${p.toYear})` : 'fewer than 15 seasons'
      }, shy of 15.`,
  },
  {
    id: 'played-1990s',
    category: 'era',
    title: 'Played in the 1990s',
    subtitle: 'Active during at least one season between 1990 and 1999',
    badge: '90s Era',
    matches: (p) => p.fromYear !== null && p.toYear !== null && p.fromYear <= 1999 && p.toYear >= 1990,
    explainMismatch: (p) => `${p.name} played ${p.fromYear || '?'}–${p.toYear || '?'}, outside the 1990s.`,
  },
  {
    id: 'played-2000s',
    category: 'era',
    title: 'Played in the 2000s',
    subtitle: 'Active during at least one season between 2000 and 2009',
    badge: '2000s Era',
    matches: (p) => p.fromYear !== null && p.toYear !== null && p.fromYear <= 2009 && p.toYear >= 2000,
    explainMismatch: (p) => `${p.name} played ${p.fromYear || '?'}–${p.toYear || '?'}, outside the 2000s.`,
  },
];

export const SHOTCLOCK_V3_START = '2026-12-29';
const ELIGIBLE_PROMPTS = DEEP_CUT_PROMPTS.filter(
  prompt => ALL_NBA_DIRECTORY.filter(player => prompt.matches(player)).length >= 20
);
const ROTATING_PROMPTS = seededShuffle(ELIGIBLE_PROMPTS, mulberry32(hashDateSeed('shotclock-v3-cycle')));

export function getDeepCutRoundPrompts({ mode = 'daily', dateKey = getTodayDateKey(), seed = null } = {}) {
  const updated = mode !== 'daily' || dateKey >= SHOTCLOCK_V3_START;
  const versioned = prompt => ({
    ...prompt,
    scoreVersion: 3,
    dateKey: mode === 'daily' ? dateKey : String(seed ?? 'endless'),
    ...(prompt.title === 'Active Player (2025–26)' ? {
      title: 'Active Player (2026–27)',
      explainMismatch: (p) =>
        `${p.name} isn't active this season${p.fromYear ? ` (played ${p.fromYear}–${p.toYear || '?'})` : ''}.`,
    } : {}),
  });
  if (mode === 'daily' && updated) {
    const start = daysBetween(SHOTCLOCK_V3_START, dateKey) * 7;
    return Array.from({ length: 7 }, (_, index) => versioned(ROTATING_PROMPTS[(start + index) % ROTATING_PROMPTS.length]));
  }
  const rng =
    mode === 'daily'
      ? mulberry32(hashDateSeed(`deepcut-v2:${dateKey}`))
      : mulberry32(seed ?? Math.floor(Math.random() * 1e9));

  const shuffled = seededShuffle(ELIGIBLE_PROMPTS, rng);

  // Pick 7 distinct prompts, preferring 7 different categories
  const chosen = [];
  const usedCategories = new Set();
  for (const pr of shuffled) {
    if (chosen.length >= 7) break;
    if (usedCategories.has(pr.category)) continue;
    usedCategories.add(pr.category);
    chosen.push(pr);
  }
  for (const pr of shuffled) {
    if (chosen.length >= 7) break;
    if (chosen.some((c) => c.id === pr.id)) continue;
    chosen.push(pr);
  }
  return updated ? chosen.map(versioned) : chosen;
}

function rarityFromBounds(myWeight, minW, maxW) {
  const logMin = Math.log10(Math.max(1, minW));
  const logMax = Math.log10(Math.max(logMin + 0.5, maxW));
  const logMy = Math.log10(Math.max(1, myWeight));
  const fameFrac = logMax === logMin ? 0 : Math.max(0, Math.min(1, (logMy - logMin) / (logMax - logMin)));

  // Clean 10–100 integer points (max 700 across 7 prompts)
  const points = Math.round(10 + Math.pow(1 - fameFrac, 1.05) * 90);
  // Exponential combo rarity multiplier (1x – 100x)
  const multiplier = Number((1 + Math.pow(1 - fameFrac, 2.15) * 99).toFixed(1));
  const pickPct = Number(Math.max(0.1, Math.min(45, (100 / multiplier) * 0.65)).toFixed(1));

  let rarityTier = 'COMMON';
  let rarityTone = 'amber';
  if (points >= 90) {
    rarityTier = 'MYTHIC';
    rarityTone = 'violet';
  } else if (points >= 70) {
    rarityTier = 'DEEP CUT';
    rarityTone = 'emerald';
  } else if (points >= 40) {
    rarityTier = 'SOLID';
    rarityTone = 'sky';
  }

  return { points, multiplier, pickPct, rarityTier, rarityTone };
}

export function computePlayerRarity(player, matchingPlayers, scoreVersion = 2) {
  const list = Array.isArray(matchingPlayers) && matchingPlayers.length > 0
    ? matchingPlayers
    : [player];
  let minW = Infinity;
  let maxW = -Infinity;
  for (const p of list) {
    const w = weightOf(p);
    if (w < minW) minW = w;
    if (w > maxW) maxW = w;
  }
  if (scoreVersion !== 3) {
    maxW = Math.max(maxW, 10);
    minW = Math.min(minW, 1);
  }
  return rarityFromBounds(weightOf(player), minW, maxW);
}

export function getRarestValidPlayer(prompt) {
  const matchingPlayers = ALL_NBA_DIRECTORY.filter((p) => prompt.matches(p));
  if (matchingPlayers.length === 0) {
    return { rarestAnswer: null, topRarest: [], matchCount: 0 };
  }
  let minW = Infinity;
  let maxW = -Infinity;
  let familiar = matchingPlayers[0];
  for (const p of matchingPlayers) {
    const w = weightOf(p);
    if (w < minW) minW = w;
    if (w > maxW) { maxW = w; familiar = p; }
  }
  if (prompt.scoreVersion !== 3) {
    maxW = Math.max(maxW, 10);
    minW = Math.min(minW, 1);
  }

  const scored = matchingPlayers.map((p) => ({
    player: p,
    rarity: rarityFromBounds(weightOf(p), minW, maxW),
  }));
  let maxPts = -1;
  for (const entry of scored) {
    if (entry.rarity.points > maxPts) maxPts = entry.rarity.points;
  }
  const topBand = scored.filter((entry) => entry.rarity.points === maxPts);
  const withStats = topBand.filter((entry) => (entry.player.ppg ?? 0) > 0 || (entry.player.rpg ?? 0) > 0 || (entry.player.apg ?? 0) > 0);
  const pool = withStats.length > 0 ? withStats : topBand;
  const hashKey = `rarest:${prompt.id}:${prompt.dateKey || ''}:`;
  pool.sort((a, b) => hashDateSeed(hashKey + a.player.id) - hashDateSeed(hashKey + b.player.id));

  const formatEntry = (cand, rarity) => {
    const statParts = [];
    if (cand.ppg !== null && cand.ppg !== undefined) statParts.push(`${cand.ppg} PPG`);
    if (cand.rpg !== null && cand.rpg !== undefined) statParts.push(`${cand.rpg} RPG`);
    if (cand.apg !== null && cand.apg !== undefined) statParts.push(`${cand.apg} APG`);
    const statSummary = statParts.length > 0 ? statParts.join(' • ') : `${cand.team || 'NBA'} • ${cand.pos || '—'}`;
    return {
      id: cand.id,
      name: cand.name,
      team: cand.team,
      pos: cand.pos,
      years: cand.fromYear ? `${cand.fromYear}–${cand.toYear || ''}` : '',
      statSummary,
      ...rarity,
    };
  };
  const topRarest = pool.slice(0, 3).map((entry) => formatEntry(entry.player, entry.rarity));
  return {
    rarestAnswer: topRarest[0] || null,
    topRarest,
    familiarAnswer: formatEntry(familiar, rarityFromBounds(weightOf(familiar), minW, maxW)),
    matchCount: matchingPlayers.length,
  };
}

export function evaluateDeepCutAnswer(prompt, playerId, usedPlayerIds = []) {
  const matchingPlayers = ALL_NBA_DIRECTORY.filter((p) => prompt.matches(p));
  const { rarestAnswer: bestDeepCut, familiarAnswer } = getRarestValidPlayer(prompt);

  if (!playerId) {
    return {
      valid: false,
      reason: 'Time ran out.',
      player: null,
      points: 0,
      multiplier: 0,
      pickPct: 0,
      rarityTier: 'MISSED',
      rarityTone: 'red',
      bestDeepCut,
      familiarAnswer,
      matchCount: matchingPlayers.length,
    };
  }

  const player = DIRECTORY_BY_ID.get(playerId) || null;
  if (!player) {
    return {
      valid: false,
      reason: 'Player not found.',
      player: null,
      points: 0,
      multiplier: 0,
      pickPct: 0,
      rarityTier: 'INVALID',
      rarityTone: 'red',
      bestDeepCut,
      familiarAnswer,
      matchCount: matchingPlayers.length,
    };
  }

  if (usedPlayerIds.includes(player.id)) {
    return {
      valid: false,
      reason: `Already picked ${player.name} earlier.`,
      player,
      points: 0,
      multiplier: 0,
      pickPct: 0,
      rarityTier: 'DUPLICATE',
      rarityTone: 'red',
      bestDeepCut,
      familiarAnswer,
      matchCount: matchingPlayers.length,
    };
  }

  if (!prompt.matches(player)) {
    const mismatchMsg = typeof prompt.explainMismatch === 'function'
      ? prompt.explainMismatch(player)
      : `${player.name} does not match "${prompt.title}".`;
    return {
      valid: false,
      reason: mismatchMsg,
      player,
      points: 0,
      multiplier: 0,
      pickPct: 0,
      rarityTier: 'INCORRECT',
      rarityTone: 'red',
      bestDeepCut,
      familiarAnswer,
      matchCount: matchingPlayers.length,
    };
  }

  const rarity = computePlayerRarity(player, matchingPlayers, prompt.scoreVersion);
  return {
    valid: true,
    reason: null,
    player,
    ...rarity,
    bestDeepCut,
    familiarAnswer,
    matchCount: matchingPlayers.length,
  };
}

export function formatRarityOdds(totalMultiplier) {
  const n = Math.max(1, Math.round(totalMultiplier));
  if (n >= 1_000_000_000) return `1 in ${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `1 in ${(n / 1_000_000).toFixed(2)}M`;
  return `1 in ${n.toLocaleString('en-US')}`;
}

export function getDeepCutRank(totalPoints, hits) {
  if (hits === 0) return { label: 'Airball', tone: 'red' };
  if (totalPoints >= 600) return { label: '1-in-a-Million Historian', tone: 'violet' };
  if (totalPoints >= 480) return { label: 'Shotclock Demon', tone: 'emerald' };
  if (totalPoints >= 340) return { label: 'Ball Knower', tone: 'sky' };
  if (totalPoints >= 180) return { label: 'League Pass Watcher', tone: 'amber' };
  return { label: 'Casual Fan', tone: 'slate' };
}

export function buildDeepCutShareText({ mode, challengeNum, results, totalPoints, totalMultiplier, challengeUrl }) {
  const squares = results
    .map((r) => {
      if (!r.valid) return '🟥';
      if (r.points >= 90) return '🟪';
      if (r.points >= 70) return '🟩';
      if (r.points >= 40) return '🟦';
      return '🟨';
    })
    .join('');
  const hits = results.filter((r) => r.valid).length;
  const header = mode === 'daily'
    ? `HOOPDUEL SHOTCLOCK #${challengeNum}`
    : `HOOPDUEL SHOTCLOCK (ENDLESS)`;
  return [
    header,
    `${squares} (${hits}/7)`,
    `Score: ${totalPoints} pts`,
    challengeUrl || 'Play at HoopDuel',
  ].join('\n');
}

// ====================== DAILY $15 SALARY CAP CHALLENGE ======================

export { buildDailySalaryCapBoard };

function evalTeamOvrForIds(players) {
  const roster = createEmptyRoster(5, 'strict');
  players.forEach((p, idx) => {
    roster[idx].pick = { pickId: `dc_${idx}`, player: p, pricePaid: p.capCost ?? 3, revealed: true };
  });
  const opt = optimizeRosterPositions(roster, true);
  return { roster: opt, metrics: calculateTeamMetrics(opt, true) };
}

export function simulateDailyCapSeason(selectedPlayers, boardTiers, dateKey = getTodayDateKey(), cap = 15) {
  const { roster, metrics } = evalTeamOvrForIds(selectedPlayers);
  const keyIds = selectedPlayers.map((p) => p.id).sort().join(',');
  const rng = mulberry32(hashDateSeed(`dailycap:${dateKey}:${keyIds}`));

  const expectedWins = 49 + (metrics.teamOvr - 87) * 2.55 + (metrics.chemistry - 84) * 0.25 - metrics.oopCount * 2.8;
  const noise = (rng() - 0.5) * 8;
  const wins = Math.max(22, Math.min(77, Math.round(expectedWins + noise)));
  const losses = 82 - wins;

  let seed = null;
  let playoffResult = 'Missed Playoffs';
  let wonTitle = false;

  if (wins >= 42) {
    if (wins >= 63) seed = 1;
    else if (wins >= 58) seed = 2;
    else if (wins >= 54) seed = 3;
    else if (wins >= 50) seed = 4;
    else if (wins >= 47) seed = 5;
    else if (wins >= 45) seed = 6;
    else if (wins >= 43) seed = 7;
    else seed = 8;

    const roundOdds = Math.max(0.28, Math.min(0.92, (wins - 32) / 48));
    let roundsWon = 0;
    for (let r = 0; r < 4; r++) {
      if (rng() < roundOdds - r * 0.05) roundsWon += 1;
      else break;
    }
    if (roundsWon === 4) {
      playoffResult = 'Finals Champions!';
      wonTitle = true;
    } else if (roundsWon === 3) playoffResult = 'Finals Runner-Up';
    else if (roundsWon === 2) playoffResult = 'Conf. Finals';
    else if (roundsWon === 1) playoffResult = '2nd Round';
    else playoffResult = '1st Round';
  }

  const flatByCost = (boardTiers || []).map((t) => ({ cost: t.cost, players: t.players }));
  let worseOrEqual = 0;
  const sampleCount = 120;
  const benchRng = mulberry32(hashDateSeed(`bench:${dateKey}`));

  if (flatByCost.length === 5) {
    for (let s = 0; s < sampleCount; s++) {
      const picked = [];
      const used = new Set();
      let left = cap;
      for (let slot = 0; slot < 5; slot++) {
        const remainingSlots = 4 - slot;
        const maxC = left - remainingSlots;
        const legalTiers = flatByCost.filter((t) => t.cost <= maxC);
        const tier = legalTiers[Math.floor(benchRng() * legalTiers.length)] || flatByCost[flatByCost.length - 1];
        const choices = tier.players.filter((p) => !used.has(p.id));
        const p = choices[Math.floor(benchRng() * choices.length)] || tier.players[0];
        if (p) {
          used.add(p.id);
          picked.push(p);
          left -= tier.cost;
        }
      }
      if (picked.length === 5) {
        const bm = evalTeamOvrForIds(picked).metrics;
        if (bm.teamOvr <= metrics.teamOvr) worseOrEqual += 1;
      }
    }
  }
  const percentile = Math.max(1, Math.min(99, Math.round((worseOrEqual / sampleCount) * 100)));
  const topPct = Math.max(1, 100 - percentile);

  const sortedStars = [...selectedPlayers].sort(
    (a, b) => ((b.ovr ?? 80) + (b.ratings?.clutch ?? 80) * 0.2) - ((a.ovr ?? 80) + (a.ratings?.clutch ?? 80) * 0.2)
  );
  const star = sortedStars[0] || selectedPlayers[0];
  const mvp = star
    ? {
        id: star.id,
        name: star.name,
        nbaId: star.nbaId ?? null,
        team: star.team,
        teamColor: star.teamColor,
        secondaryColor: star.secondaryColor,
        jersey: star.jersey,
        statLine: `${(star.stats.ppg * (0.96 + rng() * 0.14)).toFixed(1)} PPG • ${(star.stats.rpg * (0.94 + rng() * 0.14)).toFixed(1)} RPG • ${(star.stats.apg * (0.94 + rng() * 0.14)).toFixed(1)} APG`,
      }
    : null;

  const costSquares = selectedPlayers
    .slice()
    .sort((a, b) => (b.capCost ?? 0) - (a.capCost ?? 0))
    .map((p) => {
      const c = p.capCost ?? 3;
      const emoji = (p.ovr ?? 80) >= 94 ? '🟪' : (p.ovr ?? 80) >= 90 ? '🟩' : (p.ovr ?? 80) >= 85 ? '🟦' : '🟨';
      return `$${c}${emoji}`;
    })
    .join(' ');

  const challengeNum = getDailyChallengeNumber(dateKey);
  const emojiGrid = [
    `HOOPDUEL DAILY $${cap} CAP #${challengeNum}`,
    costSquares,
    `Record: ${wins}-${losses} • ${playoffResult}`,
    `Top ${topPct}% Today • ${metrics.teamOvr} Team OVR`,
    'Play at HoopDuel',
  ].join('\n');

  return {
    wins,
    losses,
    seed,
    playoffResult,
    wonTitle,
    percentile,
    topPct,
    metrics,
    optimizedRoster: roster,
    mvp,
    emojiGrid,
  };
}

// ====================== $15 PLAYOFF GAUNTLET (4 ESCALATING BOSS TEAMS) ======================

const GAUNTLET_POS_ORDER = ['PG', 'SG', 'SF', 'PF', 'C'];

export function buildGauntletBosses(dateKey = getTodayDateKey()) {
  const rng = mulberry32(hashDateSeed(`gauntlet-bosses:${dateKey}`));
  const usedIds = new Set();

  const specs = [
    { round: 1, stage: '1st Round', name: 'Play-In Spoilers', badge: 'ROUND 1', lo: 82, hi: 86, accent: 'sky' },
    { round: 2, stage: 'Conf. Semis', name: 'Gritty Contenders', badge: 'ROUND 2', lo: 86, hi: 89, accent: 'emerald' },
    { round: 3, stage: 'Conf. Finals', name: 'Title Heavyweights', badge: 'ROUND 3', lo: 89, hi: 93, accent: 'amber' },
    { round: 4, stage: 'Finals Boss', name: 'All-Time Dynasty', badge: 'FINALS', lo: 93, hi: 99, accent: 'rose' },
  ];

  return specs.map((spec) => {
    const squad = [];
    const roster = createEmptyRoster(5, 'strict');
    GAUNTLET_POS_ORDER.forEach((pos, idx) => {
      const exact = seededShuffle(
        PLAYERS.filter((p) => !usedIds.has(p.id) && p.primaryPos === pos && p.ovr >= spec.lo && p.ovr <= spec.hi),
        rng
      );
      const fallback = PLAYERS
        .filter((p) => !usedIds.has(p.id) && p.primaryPos === pos)
        .sort((a, b) => Math.abs(a.ovr - (spec.lo + spec.hi) / 2) - Math.abs(b.ovr - (spec.lo + spec.hi) / 2));
      const pick = exact[0] || fallback[0] || PLAYERS.find((p) => p.primaryPos === pos);
      if (pick) {
        usedIds.add(pick.id);
        squad.push({ ...pick, slotPos: pos });
        roster[idx].pick = { pickId: `b_${spec.round}_${idx}`, player: pick, pricePaid: 0, revealed: true };
      }
    });
    const metrics = calculateTeamMetrics(roster, true);
    return {
      ...spec,
      squad,
      roster,
      metrics,
    };
  });
}

const CLUTCH_LINES = [
  (n, r) => `${n} hits a pull-up three from the wing with ${Math.floor(1 + r() * 5)}.${Math.floor(r() * 10)}s left.`,
  (n, r) => `${n} finishes with ${28 + Math.floor(r() * 15)} points to swing the series.`,
  (n, _r) => `Late stop and transition layup by ${n} puts it out of reach.`,
  (n, r) => `${n} scores ${9 + Math.floor(r() * 7)} in the fourth to close out the game.`,
  (n, _r) => `${n} knocks down a baseline turnaround off one leg.`,
  (n, r) => `${n} goes ${4 + Math.floor(r() * 3)}-for-${6 + Math.floor(r() * 3)} from deep to break it open.`,
  (n, r) => `${n} racks up ${10 + Math.floor(r() * 5)} assists and controls the tempo late.`,
  (n, r) => `${n} grabs ${12 + Math.floor(r() * 6)} boards and scores twice on second-chance tips.`,
  (n, _r) => `${n} blocks the game-tying attempt at the rim with seconds left.`,
  (n, r) => `${n} gets to the line for ${8 + Math.floor(r() * 6)} free throws down the stretch.`,
  (n, _r) => `${n} strips the ball at halfcourt and finishes the break.`,
  (n, _r) => `${n} buries a catch-and-shoot corner three off the kickout.`,
  (n, r) => `${n} scores the final ${5 + Math.floor(r() * 4)} points of the night to ice it.`,
  (n, _r) => `${n} draws the double and finds the weak-side cutter for the winner.`,
  (n, _r) => `${n} gets inside for an and-one finish through contact.`,
  (n, r) => `${n} stays calm late, dropping ${24 + Math.floor(r() * 10)} on efficient shooting.`,
];

export function simulateGauntletSeries(userSquadByPos, boss, roundIdx = 0, seedKey = getTodayDateKey()) {
  const userRoster = createEmptyRoster(5, 'strict');
  const bossRoster = createEmptyRoster(5, 'strict');

  GAUNTLET_POS_ORDER.forEach((pos, idx) => {
    const up = userSquadByPos[pos];
    if (up) {
      userRoster[idx].pick = { pickId: `u_${pos}`, player: up, pricePaid: up.capCost ?? 0, revealed: true };
    }
    const bp = boss.squad[idx];
    if (bp) {
      bossRoster[idx].pick = { pickId: `b_${pos}`, player: bp, pricePaid: 0, revealed: true };
    }
  });

  const userMetrics = calculateTeamMetrics(userRoster, true);
  const bossMetrics = calculateTeamMetrics(bossRoster, true);
  const idSig = GAUNTLET_POS_ORDER.map((pos) => userSquadByPos[pos]?.id || 'x').join(',');
  const rng = mulberry32(hashDateSeed(`gauntlet-sim:${seedKey}:r${roundIdx}:${idSig}`));

  let userWins = 0;
  let bossWins = 0;
  const games = [];
  const diff = userMetrics.teamOvr - bossMetrics.teamOvr;
  const lineDeck = seededShuffle(CLUTCH_LINES, rng);

  for (let g = 1; g <= 7 && userWins < 4 && bossWins < 4; g++) {
    const baseU = 108 + (userMetrics.offense - 84) * 0.55 - (bossMetrics.defense - 82) * 0.3 + diff * 0.72;
    const baseB = 108 + (bossMetrics.offense - 84) * 0.55 - (userMetrics.defense - 82) * 0.3 - diff * 0.72;
    let userScore = Math.round(baseU + (rng() * 20 - 10));
    let bossScore = Math.round(baseB + (rng() * 20 - 10));
    let ot = false;
    if (userScore === bossScore) {
      ot = true;
      if ((userMetrics.clutch - bossMetrics.clutch) * 0.25 + (rng() - 0.5) * 6 >= 0) userScore += 4;
      else bossScore += 4;
    }
    const userWon = userScore > bossScore;
    if (userWon) userWins += 1;
    else bossWins += 1;

    const actorPool = (userWon ? userRoster : bossRoster).filter((s) => s.pick?.player).map((s) => s.pick.player);
    const actor = actorPool[Math.floor(rng() * actorPool.length)];
    const lineFn = lineDeck[(g - 1) % lineDeck.length];
    games.push({
      game: g,
      userScore,
      bossScore,
      userWon,
      ot,
      highlight: actor ? lineFn(actor.name, rng) : `${userWon ? 'You take' : boss.name + ' takes'} Game ${g}.`,
    });
  }

  const won = userWins === 4;
  const seriesScore = `${userWins}-${bossWins}`;
  const winPlayers = (won ? userRoster : bossRoster).filter((s) => s.pick?.player).map((s) => s.pick.player);
  const topStar = [...winPlayers].sort((a, b) => (b.ovr ?? 80) - (a.ovr ?? 80))[0] || null;
  const mvp = topStar
    ? {
        name: topStar.name,
        team: topStar.team,
        nbaId: topStar.nbaId,
        teamColor: topStar.teamColor,
        secondaryColor: topStar.secondaryColor,
        jersey: topStar.jersey,
        statLine: `${(topStar.stats.ppg * (0.98 + rng() * 0.16)).toFixed(1)} PPG • ${(topStar.stats.rpg * (0.95 + rng() * 0.15)).toFixed(1)} RPG • ${(topStar.stats.apg * (0.95 + rng() * 0.15)).toFixed(1)} APG`,
      }
    : null;

  return {
    round: boss.round,
    stage: boss.stage,
    bossName: boss.name,
    won,
    userWins,
    bossWins,
    seriesScore,
    games,
    userOvr: userMetrics.teamOvr,
    bossOvr: bossMetrics.teamOvr,
    mvp,
    rewardCash: won && boss.round < 4 ? 2 : 0,
  };
}

export function buildGauntletShareText({ mode, challengeNum, roundResults, wonAll }) {
  const badges = ['R1', 'R2', 'CF', 'FINALS'].map((lbl, idx) => {
    const res = roundResults[idx];
    if (!res) return `${lbl} ⬜`;
    if (res.won) return `${lbl} ${idx === 3 ? '🏆' : '✅'}(${res.seriesScore})`;
    return `${lbl} ❌(${res.seriesScore})`;
  });
  const header = mode === 'daily'
    ? `HOOPDUEL $15 GAUNTLET #${challengeNum}`
    : 'HOOPDUEL $15 GAUNTLET (RANDOM)';
  return [
    header,
    badges.join(' • '),
    wonAll ? 'UNDISPUTED CHAMPION!' : `Eliminated in Round ${roundResults.length}`,
    'Play at HoopDuel',
  ].join('\n');
}

// ====================== $15 ENDLESS DYNASTY RUN (UNCAPPED RING STREAK) ======================

export function buildDynastyBoss(roundNumber = 1, seedKey = getTodayDateKey(), excludeIds = []) {
  const r = Math.max(1, Math.floor(Number(roundNumber) || 1));
  const rng = mulberry32(hashDateSeed(`dynasty-boss:${seedKey}:r${r}`));

  let stage;
  let name;
  let lo;
  let hi;
  let boost;

  if (r === 1) {
    stage = '1st Round';
    name = 'Play-In Spoilers';
    lo = 81;
    hi = 85;
    boost = 0;
  } else if (r === 2) {
    stage = 'Conf. Semis';
    name = 'Gritty Contenders';
    lo = 85;
    hi = 88;
    boost = 0;
  } else if (r === 3) {
    stage = 'Conf. Finals';
    name = 'Title Heavyweights';
    lo = 88;
    hi = 91;
    boost = 0;
  } else if (r === 4) {
    stage = 'Finals';
    name = 'Championship Superteam';
    lo = 91;
    hi = 94;
    boost = 0.4;
  } else if (r === 5) {
    stage = 'Title Defense #1';
    name = 'Hall of Fame Squad';
    lo = 93;
    hi = 97;
    boost = 1.0;
  } else {
    stage = `Title Defense #${r - 4}`;
    name = `Mythic Dynasty Lv.${r - 5}`;
    lo = 95;
    hi = 99;
    boost = Number((1.4 + (r - 6) * 1.15).toFixed(1));
  }

  const usedIds = new Set(Array.isArray(excludeIds) ? excludeIds.filter(Boolean) : []);
  const squad = [];
  const roster = createEmptyRoster(5, 'strict');
  GAUNTLET_POS_ORDER.forEach((pos, idx) => {
    const exact = seededShuffle(
      PLAYERS.filter((p) => !usedIds.has(p.id) && p.primaryPos === pos && p.ovr >= lo && p.ovr <= hi),
      rng
    );
    const fallback = PLAYERS
      .filter((p) => !usedIds.has(p.id) && p.primaryPos === pos)
      .sort((a, b) => Math.abs(a.ovr - (lo + hi) / 2) - Math.abs(b.ovr - (lo + hi) / 2));
    const pick = exact[0] || fallback[0] || PLAYERS.find((p) => !usedIds.has(p.id) && p.primaryPos === pos);
    if (pick) {
      usedIds.add(pick.id);
      squad.push({ ...pick, slotPos: pos });
      roster[idx].pick = { pickId: `dy_${r}_${idx}`, player: pick, pricePaid: 0, revealed: true };
    }
  });

  const metrics = calculateTeamMetrics(roster, true);
  return {
    round: r,
    stage,
    name,
    badge: `ROUND ${r}`,
    boost,
    squad,
    roster,
    metrics,
  };
}

export function simulateDynastySeries(
  userSquadByPos,
  boss,
  roundNumber = 1,
  seedKey = getTodayDateKey(),
  userChemBonus = 0
) {
  const userRoster = createEmptyRoster(5, 'strict');
  const bossRoster = createEmptyRoster(5, 'strict');

  GAUNTLET_POS_ORDER.forEach((pos, idx) => {
    const up = userSquadByPos[pos];
    if (up) {
      userRoster[idx].pick = { pickId: `u_${pos}`, player: up, pricePaid: up.capCost ?? 0, revealed: true };
    }
    const bp = boss.squad[idx];
    if (bp) {
      bossRoster[idx].pick = { pickId: `b_${pos}`, player: bp, pricePaid: 0, revealed: true };
    }
  });

  const userMetrics = calculateTeamMetrics(userRoster, true);
  const bossMetrics = calculateTeamMetrics(bossRoster, true);
  const bossBoost = Number(boss.boost || 0);
  const userBoost = Number(userChemBonus || 0);

  const effUserOvr = Number((userMetrics.teamOvr + userBoost).toFixed(1));
  const effBossOvr = Number((bossMetrics.teamOvr + bossBoost).toFixed(1));
  const effUserOff = userMetrics.offense + userBoost;
  const effUserDef = userMetrics.defense + userBoost;
  const effUserClutch = userMetrics.clutch + userBoost;
  const effBossOff = bossMetrics.offense + bossBoost;
  const effBossDef = bossMetrics.defense + bossBoost;
  const effBossClutch = bossMetrics.clutch + bossBoost;

  const idSig = GAUNTLET_POS_ORDER.map((pos) => userSquadByPos[pos]?.id || 'x').join(',');
  const rng = mulberry32(hashDateSeed(`dynasty-sim:${seedKey}:r${roundNumber}:${idSig}:${userBoost.toFixed(1)}`));

  let userWins = 0;
  let bossWins = 0;
  const games = [];
  const diff = effUserOvr - effBossOvr;
  const lineDeck = seededShuffle(CLUTCH_LINES, rng);

  for (let g = 1; g <= 7 && userWins < 4 && bossWins < 4; g++) {
    const baseU = 108 + (effUserOff - 84) * 0.55 - (effBossDef - 82) * 0.3 + diff * 0.72;
    const baseB = 108 + (effBossOff - 84) * 0.55 - (effUserDef - 82) * 0.3 - diff * 0.72;
    let userScore = Math.round(baseU + (rng() * 20 - 10));
    let bossScore = Math.round(baseB + (rng() * 20 - 10));
    let ot = false;
    if (userScore === bossScore) {
      ot = true;
      if ((effUserClutch - effBossClutch) * 0.25 + (rng() - 0.5) * 6 >= 0) userScore += 4;
      else bossScore += 4;
    }
    const userWon = userScore > bossScore;
    if (userWon) userWins += 1;
    else bossWins += 1;

    const actorPool = (userWon ? userRoster : bossRoster).filter((s) => s.pick?.player).map((s) => s.pick.player);
    const actor = actorPool[Math.floor(rng() * actorPool.length)];
    const lineFn = lineDeck[(g - 1) % lineDeck.length];
    // Keep the original seeded score sequence for existing daily links.
    if (actor) lineFn(actor.name, rng);
    games.push({
      game: g,
      userScore,
      bossScore,
      userWon,
      ot,
      highlight: `${userWon ? 'You won' : 'You lost'} by ${Math.abs(userScore - bossScore)}${ot ? ' in overtime' : ''}.`,
    });
  }

  const won = userWins === 4;
  const seriesScore = `${userWins}-${bossWins}`;
  const breakdown = [
    { stat: 'defense', gap: effUserDef - effBossDef, copy: 'Your defense rated below this opponent’s. Look for a stronger defender at your weakest position.' },
    { stat: 'offense', gap: effUserOff - effBossOff, copy: 'This opponent had the better offense. Look for more scoring without losing a creator.' },
    { stat: 'clutch', gap: effUserClutch - effBossClutch, copy: 'The opponent had the better late-game rating. Consider a closer for the next run.' },
  ].sort((a, b) => a.gap - b.gap);
  const weakness = breakdown[0];
  const weakestPosition = GAUNTLET_POS_ORDER.reduce((weakest, position) => {
    const rating = slot => userSquadByPos[slot]?.ratings?.[weakness.stat] ?? 0;
    return rating(position) < rating(weakest) ? position : weakest;
  });
  const fit = won
    ? 'Your five won the series. You can keep it together and carry the extra dollar.'
    : weakness.gap < 0 ? weakness.copy : 'Your five was competitive on paper. The game scores show where the series swung.';

  return {
    round: roundNumber,
    stage: boss.stage,
    bossName: boss.name,
    won,
    userWins,
    bossWins,
    seriesScore,
    games,
    userOvr: effUserOvr,
    bossOvr: effBossOvr,
    bossBoost,
    mvp: null,
    fit,
    weakestPosition: weakness.gap < 0 ? weakestPosition : null,
    fitStat: weakness.stat,
    rewardCash: won ? 1 : 0,
  };
}

export function buildDynastyShareText({
  mode,
  challengeNum,
  rings,
  totalWins,
  totalLosses,
  finalOvr,
  challengeUrl,
}) {
  const header = mode === 'daily'
    ? `HOOPDUEL $15 ENDLESS DYNASTY #${challengeNum}`
    : 'HOOPDUEL $15 ENDLESS DYNASTY (RANDOM)';
  const ringEmojis = rings === 0
    ? '❌'
    : rings <= 10
      ? `${'🏆'.repeat(rings)}❌`
      : `🏆x${rings} ❌`;
  return [
    header,
    ringEmojis,
    `${rings} ${rings === 1 ? 'series win' : 'series wins'} · Games ${totalWins}–${totalLosses}`,
    challengeUrl || 'Play at HoopDuel',
  ].join('\n');
}
