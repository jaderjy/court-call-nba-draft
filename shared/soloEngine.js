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

export function getTodayDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDailyChallengeNumber(dateKey = getTodayDateKey()) {
  const epoch = Date.UTC(2026, 11, 20); // Dec 20, 2026 = #1
  const [y, m, d] = dateKey.split('-').map(Number);
  const current = Date.UTC(y || 2026, (m || 12) - 1, d || 24);
  return Math.max(1, Math.floor((current - epoch) / 86400000) + 1);
}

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
  if (p.curated) {
    w += 40;
    w += (p.mvps || 0) * 180;
    w += (p.allStars || 0) * 26;
    w += (p.rings || 0) * 24;
    w += (p.dpoys || 0) * 28;
    if (p.tier === 'S') w += 260;
    else if (p.tier === 'A') w += 85;
    else if (p.tier === 'B') w += 24;
  }
  const ppg = p.ppg ?? 0;
  const rpg = p.rpg ?? 0;
  const apg = p.apg ?? 0;
  w += Math.pow(Math.max(0, ppg), 1.45) * 1.1;
  w += rpg * 2.2 + apg * 3.0;

  if (p.draftPick === 1) w += 65;
  else if (p.draftPick && p.draftPick <= 5) w += 28;
  else if (p.draftPick && p.draftPick <= 14) w += 10;

  const years = p.fromYear && p.toYear ? Math.max(1, p.toYear - p.fromYear + 1) : 1;
  w += years * 2.5;
  if (p.active) w += 12;
  if (p.toYear && p.toYear >= 2015) w += 6;
  return w;
}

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

const fmtStat = (v, label) => (v !== null && v !== undefined ? `${v} ${label}` : `no recorded ${label}`);
const fmtDraft = (p) =>
  p.draftYear && p.draftPick
    ? `drafted #${p.draftPick} overall (Rd ${p.draftRound || '?'}) in ${p.draftYear}`
    : 'undrafted';

export const DEEP_CUT_PROMPTS = [
  {
    id: 'apg-6',
    category: 'stats',
    title: '6+ APG',
    subtitle: 'Averaged at least 6.0 assists per game (career, or current season for active players)',
    badge: 'Playmaker',
    matches: (p) => p.apg !== null && p.apg >= 6.0,
    explainMismatch: (p) => `${p.name} averages ${fmtStat(p.apg, 'APG')} (need 6.0+ APG).`,
  },
  {
    id: 'ppg-20',
    category: 'stats',
    title: '20+ PPG Scorer',
    subtitle: 'Averaged at least 20.0 points per game',
    badge: 'Bucket Getter',
    matches: (p) => p.ppg !== null && p.ppg >= 20.0,
    explainMismatch: (p) => `${p.name} averages ${fmtStat(p.ppg, 'PPG')} (need 20.0+ PPG).`,
  },
  {
    id: 'ppg-15-19',
    category: 'stats',
    title: '15.0 – 19.9 PPG',
    subtitle: 'Solid scorer right between 15.0 and 19.9 PPG',
    badge: 'Scoring Range',
    matches: (p) => p.ppg !== null && p.ppg >= 15.0 && p.ppg < 20.0,
    explainMismatch: (p) => `${p.name} averages ${fmtStat(p.ppg, 'PPG')} (need 15.0–19.9 PPG).`,
  },
  {
    id: 'rpg-9',
    category: 'stats',
    title: '9+ RPG Rebounder',
    subtitle: 'Averaged at least 9.0 rebounds per game',
    badge: 'Glass Cleaner',
    matches: (p) => p.rpg !== null && p.rpg >= 9.0,
    explainMismatch: (p) => `${p.name} averages ${fmtStat(p.rpg, 'RPG')} (need 9.0+ RPG).`,
  },
  {
    id: 'ppg-under-5',
    category: 'stats',
    title: 'Under 5.0 PPG Role Player',
    subtitle: 'Averaged fewer than 5.0 points per game (above 0.0)',
    badge: 'Deep Bench',
    matches: (p) => p.ppg !== null && p.ppg > 0 && p.ppg < 5.0,
    explainMismatch: (p) => `${p.name} averages ${fmtStat(p.ppg, 'PPG')} (need 0.1–4.9 PPG).`,
  },
  {
    id: 'undrafted',
    category: 'draft',
    title: 'Undrafted Player',
    subtitle: 'Name any player who went undrafted',
    badge: 'Undrafted',
    matches: (p) => !p.draftYear || !p.draftPick,
    explainMismatch: (p) => `${p.name} was ${fmtDraft(p)} (need an undrafted player).`,
  },
  {
    id: 'second-round',
    category: 'draft',
    title: '2nd Round Draft Pick',
    subtitle: 'Selected in Round 2 of the Draft',
    badge: '2nd Rounder',
    matches: (p) => p.draftRound === 2,
    explainMismatch: (p) => `${p.name} was ${fmtDraft(p)} (need a Round 2 pick).`,
  },
  {
    id: 'pick-1',
    category: 'draft',
    title: '#1 Overall Pick',
    subtitle: 'Selected 1st overall in any NBA Draft',
    badge: 'Top Pick',
    matches: (p) => p.draftPick === 1,
    explainMismatch: (p) => `${p.name} was ${fmtDraft(p)} (need a #1 overall pick).`,
  },
  {
    id: 'top-5-pick',
    category: 'draft',
    title: 'Top 5 Draft Pick',
    subtitle: 'Selected between #1 and #5 overall',
    badge: 'Top 5 Pick',
    matches: (p) => p.draftPick !== null && p.draftPick >= 1 && p.draftPick <= 5,
    explainMismatch: (p) => `${p.name} was ${fmtDraft(p)} (need picks #1–#5).`,
  },
  {
    id: 'late-first',
    category: 'draft',
    title: 'Late 1st Round (#20–#30)',
    subtitle: 'Drafted in Round 1 at pick #20 or later',
    badge: 'Late 1st',
    matches: (p) => p.draftRound === 1 && p.draftPick !== null && p.draftPick >= 20,
    explainMismatch: (p) => `${p.name} was ${fmtDraft(p)} (need Rd 1, pick #20+).`,
  },
  {
    id: 'draft-1990s',
    category: 'draft',
    title: 'Drafted in the 1990s',
    subtitle: 'Drafted between 1990 and 1999',
    badge: '90s Draft',
    matches: (p) => p.draftYear !== null && p.draftYear >= 1990 && p.draftYear <= 1999,
    explainMismatch: (p) => `${p.name} was ${fmtDraft(p)} (need 1990–1999).`,
  },
  {
    id: 'draft-2000s',
    category: 'draft',
    title: 'Drafted in the 2000s',
    subtitle: 'Drafted between 2000 and 2009',
    badge: '2000s Draft',
    matches: (p) => p.draftYear !== null && p.draftYear >= 2000 && p.draftYear <= 2009,
    explainMismatch: (p) => `${p.name} was ${fmtDraft(p)} (need 2000–2009).`,
  },
  {
    id: 'draft-2010s',
    category: 'draft',
    title: 'Drafted in the 2010s',
    subtitle: 'Drafted between 2010 and 2019',
    badge: '2010s Draft',
    matches: (p) => p.draftYear !== null && p.draftYear >= 2010 && p.draftYear <= 2019,
    explainMismatch: (p) => `${p.name} was ${fmtDraft(p)} (need 2010–2019).`,
  },
  {
    id: 'draft-2020s',
    category: 'draft',
    title: 'Drafted in the 2020s',
    subtitle: 'Drafted in 2020 or later',
    badge: '2020s Draft',
    matches: (p) => p.draftYear !== null && p.draftYear >= 2020,
    explainMismatch: (p) => `${p.name} was ${fmtDraft(p)} (need 2020+).`,
  },
  {
    id: 'seven-footer',
    category: 'size',
    title: "7-Footer (7'0\"+)",
    subtitle: "Listed at 7'0\" or taller",
    badge: '7-Footer',
    matches: (p) => p.heightInches !== null && p.heightInches >= 84,
    explainMismatch: (p) => `${p.name} is listed at ${p.heightDisplay} (need 7'0" or taller).`,
  },
  {
    id: 'short-guard',
    category: 'size',
    title: "6'1\" or Shorter",
    subtitle: "Listed at 6'1\" or under",
    badge: 'Small Guard',
    matches: (p) => p.heightInches !== null && p.heightInches > 0 && p.heightInches <= 73,
    explainMismatch: (p) => `${p.name} is listed at ${p.heightDisplay} (need 6'1" or shorter).`,
  },
  {
    id: 'pos-center',
    category: 'pos',
    title: 'Center (C)',
    subtitle: 'Listed with Center eligibility (C)',
    badge: 'Big Man',
    matches: (p) => String(p.pos || '').includes('C'),
    explainMismatch: (p) => `${p.name} is listed as ${p.pos || 'unknown'} (need C).`,
  },
  {
    id: 'pos-forward',
    category: 'pos',
    title: 'Forward (F)',
    subtitle: 'Listed with Forward eligibility (F)',
    badge: 'Forward',
    matches: (p) => String(p.pos || '').includes('F'),
    explainMismatch: (p) => `${p.name} is listed as ${p.pos || 'unknown'} (need F).`,
  },
  {
    id: 'pos-guard',
    category: 'pos',
    title: 'Guard (G)',
    subtitle: 'Listed with Guard eligibility (G)',
    badge: 'Guard',
    matches: (p) => String(p.pos || '').includes('G'),
    explainMismatch: (p) => `${p.name} is listed as ${p.pos || 'unknown'} (need G).`,
  },
  {
    id: 'international',
    category: 'origin',
    title: 'International (Non-USA)',
    subtitle: 'Country listed as outside the United States',
    badge: 'Global Hoops',
    matches: (p) => Boolean(p.country && p.country !== 'USA'),
    explainMismatch: (p) => `${p.name}'s listed country is ${p.country || 'USA'} (need non-USA).`,
  },
  {
    id: 'canada',
    category: 'origin',
    title: 'Canadian Hooper',
    subtitle: 'Listed country: Canada',
    badge: 'Canada',
    matches: (p) => p.country === 'Canada',
    explainMismatch: (p) => `${p.name}'s listed country is ${p.country || 'unknown'} (need Canada).`,
  },
  {
    id: 'france',
    category: 'origin',
    title: 'French Hooper',
    subtitle: 'Listed country: France',
    badge: 'France',
    matches: (p) => p.country === 'France',
    explainMismatch: (p) => `${p.name}'s listed country is ${p.country || 'unknown'} (need France).`,
  },
  {
    id: 'college-duke',
    category: 'college',
    title: 'Duke Blue Devil',
    subtitle: 'Attended Duke University',
    badge: 'College',
    matches: (p) => p.college === 'Duke',
    explainMismatch: (p) => `${p.name} attended ${p.college || 'no listed college'} (need Duke).`,
  },
  {
    id: 'college-kentucky',
    category: 'college',
    title: 'Kentucky Wildcat',
    subtitle: 'Attended the University of Kentucky',
    badge: 'College',
    matches: (p) => p.college === 'Kentucky',
    explainMismatch: (p) => `${p.name} attended ${p.college || 'no listed college'} (need Kentucky).`,
  },
  {
    id: 'college-unc',
    category: 'college',
    title: 'North Carolina Tar Heel',
    subtitle: 'Attended UNC Chapel Hill',
    badge: 'College',
    matches: (p) => p.college === 'North Carolina',
    explainMismatch: (p) => `${p.name} attended ${p.college || 'no listed college'} (need North Carolina).`,
  },
  {
    id: 'college-ucla',
    category: 'college',
    title: 'UCLA Bruin',
    subtitle: 'Attended UCLA',
    badge: 'College',
    matches: (p) => p.college === 'UCLA',
    explainMismatch: (p) => `${p.name} attended ${p.college || 'no listed college'} (need UCLA).`,
  },
  {
    id: 'college-kansas',
    category: 'college',
    title: 'Kansas Jayhawk',
    subtitle: 'Attended the University of Kansas',
    badge: 'College',
    matches: (p) => p.college === 'Kansas',
    explainMismatch: (p) => `${p.name} attended ${p.college || 'no listed college'} (need Kansas).`,
  },
  {
    id: 'active-2026',
    category: 'era',
    title: 'Active Player (2025–26)',
    subtitle: 'Currently on an active roster this season',
    badge: 'Active Now',
    matches: (p) => Boolean(p.active),
    explainMismatch: (p) => `${p.name} is not active in 2025–26 (played ${p.fromYear || '?'}–${p.toYear || '?'}).`,
  },
  {
    id: 'vet-15-seasons',
    category: 'era',
    title: '15+ Season Veteran',
    subtitle: 'Played across at least 15 seasons',
    badge: 'Ironman',
    matches: (p) => p.fromYear !== null && p.toYear !== null && p.toYear - p.fromYear >= 14,
    explainMismatch: (p) =>
      `${p.name} played ${p.fromYear || '?'}–${p.toYear || '?'} (${
        p.fromYear && p.toYear ? p.toYear - p.fromYear + 1 : '?'
      } yrs, need 15+).`,
  },
  {
    id: 'played-1990s',
    category: 'era',
    title: 'Played in the 1990s',
    subtitle: 'Active during at least one season between 1990 and 1999',
    badge: '90s Era',
    matches: (p) => p.fromYear !== null && p.toYear !== null && p.fromYear <= 1999 && p.toYear >= 1990,
    explainMismatch: (p) => `${p.name} played ${p.fromYear || '?'}–${p.toYear || '?'} (need overlap with 1990–99).`,
  },
  {
    id: 'played-2000s',
    category: 'era',
    title: 'Played in the 2000s',
    subtitle: 'Active during at least one season between 2000 and 2009',
    badge: '2000s Era',
    matches: (p) => p.fromYear !== null && p.toYear !== null && p.fromYear <= 2009 && p.toYear >= 2000,
    explainMismatch: (p) => `${p.name} played ${p.fromYear || '?'}–${p.toYear || '?'} (need overlap with 2000–09).`,
  },
];

export function getDeepCutRoundPrompts({ mode = 'daily', dateKey = getTodayDateKey(), seed = null } = {}) {
  const rng =
    mode === 'daily'
      ? mulberry32(hashDateSeed(`deepcut-v2:${dateKey}`))
      : mulberry32(seed ?? Math.floor(Math.random() * 1e9));

  const validPrompts = DEEP_CUT_PROMPTS.filter(
    (pr) => ALL_NBA_DIRECTORY.filter((p) => pr.matches(p)).length >= 20
  );
  const shuffled = seededShuffle(validPrompts, rng);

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
  return chosen;
}

export function computePlayerRarity(player, matchingPlayers) {
  const list = Array.isArray(matchingPlayers) && matchingPlayers.length > 0
    ? matchingPlayers
    : [player];
  const weights = list.map((p) => getPopularityWeight(p));
  const myWeight = getPopularityWeight(player);
  const maxW = Math.max(...weights, 10);
  const minW = Math.min(...weights, 1);

  // Log-scaled fame score (0 = true deep cut / obscure player, 1 = household superstar)
  // Keeps active role players like Daniss Jenkins in the rewarding "DEEP CUT" zone instead of punishing them against 1,000 1940s players!
  const logMin = Math.log10(Math.max(1, minW));
  const logMax = Math.log10(Math.max(logMin + 0.5, maxW));
  const logMy = Math.log10(Math.max(1, myWeight));
  const fameFrac = Math.max(0, Math.min(1, (logMy - logMin) / (logMax - logMin)));

  // Intuitive 12–100 integer points (max 700 across 7 prompts)
  const points = Math.round(12 + Math.pow(1 - fameFrac, 0.72) * 88);
  // Exponential combo rarity multiplier (1.2x – 100.0x)
  const multiplier = Number((1.2 + Math.pow(1 - fameFrac, 2.15) * 98.8).toFixed(1));
  const pickPct = Number(Math.max(0.1, Math.min(45, (100 / multiplier) * 0.65)).toFixed(1));

  let rarityTier = 'OBVIOUS PICK';
  let rarityTone = 'amber';
  if (points >= 86) {
    rarityTier = 'MYTHIC DEEP CUT';
    rarityTone = 'violet';
  } else if (points >= 62) {
    rarityTier = 'DEEP CUT';
    rarityTone = 'emerald';
  } else if (points >= 38) {
    rarityTier = 'SOLID PULL';
    rarityTone = 'sky';
  }

  return { points, multiplier, pickPct, rarityTier, rarityTone };
}

export function evaluateDeepCutAnswer(prompt, playerId, usedPlayerIds = []) {
  const matchingPlayers = ALL_NBA_DIRECTORY.filter((p) => prompt.matches(p));
  const sortedByRarity = [...matchingPlayers].sort(
    (a, b) => getPopularityWeight(a) - getPopularityWeight(b)
  );
  // Pick a recognizable-enough deep cut or rarest example
  const bestCandidate = sortedByRarity[0] || null;
  const bestDeepCut = bestCandidate
    ? {
        id: bestCandidate.id,
        name: bestCandidate.name,
        team: bestCandidate.team,
        pos: bestCandidate.pos,
        years: bestCandidate.fromYear ? `${bestCandidate.fromYear}–${bestCandidate.toYear || ''}` : '',
        ...computePlayerRarity(bestCandidate, matchingPlayers),
      }
    : null;

  if (!playerId) {
    return {
      valid: false,
      reason: 'Time expired — no answer locked in!',
      player: null,
      points: 0,
      multiplier: 0,
      pickPct: 0,
      rarityTier: 'MISSED',
      rarityTone: 'red',
      bestDeepCut,
      matchCount: matchingPlayers.length,
    };
  }

  const player = DIRECTORY_BY_ID.get(playerId) || null;
  if (!player) {
    return {
      valid: false,
      reason: 'Player not found in directory.',
      player: null,
      points: 0,
      multiplier: 0,
      pickPct: 0,
      rarityTier: 'INVALID',
      rarityTone: 'red',
      bestDeepCut,
      matchCount: matchingPlayers.length,
    };
  }

  if (usedPlayerIds.includes(player.id)) {
    return {
      valid: false,
      reason: `You already used ${player.name} in an earlier round!`,
      player,
      points: 0,
      multiplier: 0,
      pickPct: 0,
      rarityTier: 'DUPLICATE',
      rarityTone: 'red',
      bestDeepCut,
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
      matchCount: matchingPlayers.length,
    };
  }

  const rarity = computePlayerRarity(player, matchingPlayers);
  return {
    valid: true,
    reason: null,
    player,
    ...rarity,
    bestDeepCut,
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
  if (totalPoints >= 480) return { label: 'Deep Cut Demon', tone: 'emerald' };
  if (totalPoints >= 340) return { label: 'Ball Knower', tone: 'sky' };
  if (totalPoints >= 180) return { label: 'League Pass Watcher', tone: 'amber' };
  return { label: 'Casual Fan', tone: 'slate' };
}

export function buildDeepCutShareText({ mode, challengeNum, results, totalPoints, totalMultiplier }) {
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
    ? `HOOPDUEL DEEP CUT 7 #${challengeNum}`
    : `HOOPDUEL DEEP CUT 7 (ENDLESS)`;
  return [
    header,
    `${squares} (${hits}/7)`,
    `Score: ${totalPoints}/700 pts • Combo: ${hits > 0 ? formatRarityOdds(totalMultiplier) : '—'}`,
    'Play at HoopDuel',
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
