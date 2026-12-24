// Shared Solo Challenges Engine for HoopDuel:
//   1. Deep Cut 7 (Krillion-style 7-prompt rarity recall)
//   2. Daily $15 Salary Cap Challenge (deterministic 5x5 board + 82-game season sim + percentile)

import {
  PLAYERS,
  INTERNATIONAL_IDS,
  SNIPER_IDS,
  DUNKER_IDS,
  hashDateSeed,
  mulberry32,
  seededShuffle,
  buildDailySalaryCapBoard,
} from './players.js';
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
  const m = String(h).match(/(\d+)'\s*(\d+)/);
  if (!m) return 78;
  return Number(m[1]) * 12 + Number(m[2]);
}

export const DEEP_CUT_PROMPTS = [
  {
    id: 'zero-all-star',
    category: 'accolades',
    title: '0x All-Star',
    subtitle: 'Name a player who never made an All-Star Game',
    badge: 'No All-Stars',
    matches: (p) => (p.stats?.allStars ?? 0) === 0,
  },
  {
    id: 'ring-zero-mvp',
    category: 'chips',
    title: 'Champion, 0x MVP',
    subtitle: 'Won at least 1 ring, never won league MVP',
    badge: 'Title Winner',
    matches: (p) => (p.stats?.rings ?? 0) >= 1 && (p.stats?.mvps ?? 0) === 0,
  },
  {
    id: 'multi-ring',
    category: 'chips',
    title: '2+ Championship Rings',
    subtitle: 'Name a multiple-time champion',
    badge: '2+ Rings',
    matches: (p) => (p.stats?.rings ?? 0) >= 2,
  },
  {
    id: 'zero-rings-star',
    category: 'chips',
    title: 'Ringless Legend (20+ PPG)',
    subtitle: 'Career 20+ PPG scorer with 0 rings',
    badge: 'No Ring • 20+ PPG',
    matches: (p) => (p.stats?.rings ?? 0) === 0 && (p.stats?.ppg ?? 0) >= 20,
  },
  {
    id: 'draft-second-round',
    category: 'draft',
    title: 'Late / Non-Lottery Pick (#15+)',
    subtitle: 'Drafted 15th overall or later (or undrafted)',
    badge: 'Steal',
    matches: (p) => (p.stats?.draftPick ?? 0) === 0 || p.stats.draftPick >= 15,
  },
  {
    id: 'lottery-miss-allstar',
    category: 'draft',
    title: 'Top 5 Overall Pick',
    subtitle: 'Drafted inside the top 5 of their class',
    badge: 'Top 5 Pick',
    matches: (p) => (p.stats?.draftPick ?? 99) >= 1 && p.stats.draftPick <= 5,
  },
  {
    id: 'draft-2000s',
    category: 'draft',
    title: 'Drafted 2000–2009',
    subtitle: 'Entered the league in the 2000s decade',
    badge: '2000s Class',
    matches: (p) => (p.stats?.draftYear ?? 0) >= 2000 && p.stats.draftYear <= 2009,
  },
  {
    id: 'draft-2010s',
    category: 'draft',
    title: 'Drafted 2010–2019',
    subtitle: 'Entered the league in the 2010s decade',
    badge: '2010s Class',
    matches: (p) => (p.stats?.draftYear ?? 0) >= 2010 && p.stats.draftYear <= 2019,
  },
  {
    id: 'draft-90s',
    category: 'draft',
    title: 'Drafted in the 1990s',
    subtitle: 'Entered the league between 1990 and 1999',
    badge: '90s Class',
    matches: (p) => (p.stats?.draftYear ?? 0) >= 1990 && p.stats.draftYear <= 1999,
  },
  {
    id: 'height-short',
    category: 'size',
    title: "6'3\" or Shorter",
    subtitle: 'Undersized guard who made it in the league',
    badge: 'Small Guard',
    matches: (p) => parseHeightInches(p.stats?.height) <= 75,
  },
  {
    id: 'height-seven-footer',
    category: 'size',
    title: "6'11\" or Taller",
    subtitle: 'True big man or unicorn seven-footer',
    badge: 'Big Man',
    matches: (p) => parseHeightInches(p.stats?.height) >= 83,
  },
  {
    id: 'international',
    category: 'origin',
    title: 'International Star',
    subtitle: 'Born or raised outside the mainland US',
    badge: 'Global Hoops',
    matches: (p) => INTERNATIONAL_IDS.has(p.id),
  },
  {
    id: 'sniper-club',
    category: 'style',
    title: 'Elite Shooter / Spacer',
    subtitle: 'Known as a lethal floor-spacer or 3-point sniper',
    badge: 'Splash',
    matches: (p) => SNIPER_IDS.has(p.id),
  },
  {
    id: 'high-flyer',
    category: 'style',
    title: 'High-Flyer / Dunk Artist',
    subtitle: 'Above-the-rim finisher or Dunk Contest icon',
    badge: 'Rim Rocker',
    matches: (p) => DUNKER_IDS.has(p.id),
  },
  {
    id: 'lockdown-def',
    category: 'style',
    title: 'Lockdown Defender (88+ DEF)',
    subtitle: 'Elite perimeter stopper or rim protector',
    badge: 'All-Defense',
    matches: (p) => (p.ratings?.defense ?? 0) >= 88,
  },
  {
    id: 'floor-general',
    category: 'stats',
    title: '6+ Career APG',
    subtitle: 'Playmaker averaging at least 6.0 assists per game',
    badge: 'Playmaker',
    matches: (p) => (p.stats?.apg ?? 0) >= 6.0,
  },
  {
    id: 'glass-cleaner',
    category: 'stats',
    title: '9+ Career RPG',
    subtitle: 'Dominant rebounder averaging 9.0+ boards',
    badge: 'Rebounder',
    matches: (p) => (p.stats?.rpg ?? 0) >= 9.0,
  },
  {
    id: 'bucket-getter',
    category: 'stats',
    title: '22+ Career PPG',
    subtitle: 'High-volume bucket getter (22.0+ PPG career)',
    badge: 'Scorer',
    matches: (p) => (p.stats?.ppg ?? 0) >= 22.0,
  },
  {
    id: 'west-guard',
    category: 'pos',
    title: 'Point Guard (PG)',
    subtitle: 'Name any natural point guard in the pool',
    badge: 'PG Spot',
    matches: (p) => p.primaryPos === 'PG',
  },
  {
    id: 'wing-scorer',
    category: 'pos',
    title: 'Small Forward (SF)',
    subtitle: 'Name any primary small forward in the pool',
    badge: 'SF Spot',
    matches: (p) => p.primaryPos === 'SF',
  },
  {
    id: 'power-forward',
    category: 'pos',
    title: 'Power Forward (PF)',
    subtitle: 'Name any primary power forward in the pool',
    badge: 'PF Spot',
    matches: (p) => p.primaryPos === 'PF',
  },
  {
    id: 'five-allstar-no-ring',
    category: 'accolades',
    title: '3+ All-Stars, 0 Rings',
    subtitle: 'Multi-time All-Star still hunting a championship',
    badge: 'Ringless Star',
    matches: (p) => (p.stats?.allStars ?? 0) >= 3 && (p.stats?.rings ?? 0) === 0,
  },
  {
    id: 'dpoy-or-mvp',
    category: 'accolades',
    title: 'MVP or DPOY Winner',
    subtitle: 'Won at least one league MVP or DPOY trophy',
    badge: 'Hardware',
    matches: (p) => (p.stats?.mvps ?? 0) >= 1 || (p.stats?.dpoys ?? 0) >= 1,
  },
  {
    id: 'one-to-two-allstar',
    category: 'accolades',
    title: '1–3x All-Star',
    subtitle: 'Made between 1 and 3 All-Star Games total',
    badge: 'Cult Star',
    matches: (p) => (p.stats?.allStars ?? 0) >= 1 && p.stats.allStars <= 3,
  },
  {
    id: 'legends-era',
    category: 'era',
    title: '80s / 90s Icon',
    subtitle: 'Played in the classic 1980s or 1990s era',
    badge: 'Classic Era',
    matches: (p) => p.eras.includes('legends'),
  },
  {
    id: 'current-era',
    category: 'era',
    title: 'Modern / Current Era',
    subtitle: 'Active star or recent modern-era hooper',
    badge: 'Modern Era',
    matches: (p) => p.eras.includes('current'),
  },
];

export function getDeepCutRoundPrompts({ mode = 'daily', dateKey = getTodayDateKey(), seed = null } = {}) {
  const rng =
    mode === 'daily'
      ? mulberry32(hashDateSeed(`deepcut:${dateKey}`))
      : mulberry32(seed ?? Math.floor(Math.random() * 1e9));

  const validPrompts = DEEP_CUT_PROMPTS.filter(
    (pr) => PLAYERS.filter((p) => pr.matches(p)).length >= 8
  );
  const shuffled = seededShuffle(validPrompts, rng);

  // Pick 7 distinct prompts, preferring diverse categories first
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

function getPopularityWeight(player) {
  const ovrFactor = Math.pow(Math.max(1, (player.ovr ?? 80) - 68), 1.65);
  const accolades =
    (player.stats?.mvps ?? 0) * 140 +
    (player.stats?.rings ?? 0) * 28 +
    (player.stats?.allStars ?? 0) * 18 +
    (player.stats?.dpoys ?? 0) * 24;
  const tierBonus =
    player.tier === 'S' ? 220 :
    player.tier === 'A' ? 65 :
    player.tier === 'B' ? 18 : 6;
  return ovrFactor + accolades + tierBonus;
}

export function computePlayerRarity(player, matchingPlayers) {
  const list = Array.isArray(matchingPlayers) && matchingPlayers.length > 0
    ? matchingPlayers
    : [player];
  const weights = list.map((p) => getPopularityWeight(p));
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;
  const myWeight = getPopularityWeight(player);
  const rawPct = (myWeight / totalWeight) * 100;

  // Compute rank from rarest (0) to most obvious (1)
  const rarerCount = weights.filter((w) => w < myWeight).length;
  const rankFrac = list.length > 1 ? rarerCount / (list.length - 1) : 0; // 0 = rarest, 1 = most obvious

  // Exponential curve so true deep cuts feel HUGE (1.2x up to 22.0x)
  const multiplier = Number((1.2 + Math.pow(1 - rankFrac, 1.55) * 20.8).toFixed(1));
  const pickPct = Number(Math.max(0.2, Math.min(48, rawPct * 2.1)).toFixed(1));

  let rarityTier = 'OBVIOUS PICK';
  let rarityTone = 'amber';
  if (multiplier >= 14.0) {
    rarityTier = 'MYTHIC DEEP CUT';
    rarityTone = 'violet';
  } else if (multiplier >= 8.5) {
    rarityTier = 'DEEP CUT';
    rarityTone = 'emerald';
  } else if (multiplier >= 4.5) {
    rarityTier = 'SOLID PULL';
    rarityTone = 'sky';
  }

  return { multiplier, pickPct, rarityTier, rarityTone };
}

export function evaluateDeepCutAnswer(prompt, playerId, usedPlayerIds = []) {
  const matchingPlayers = PLAYERS.filter((p) => prompt.matches(p));
  const sortedByRarity = [...matchingPlayers].sort(
    (a, b) => getPopularityWeight(a) - getPopularityWeight(b)
  );
  const bestCandidate = sortedByRarity[0] || null;
  const bestDeepCut = bestCandidate
    ? {
        id: bestCandidate.id,
        name: bestCandidate.name,
        team: bestCandidate.team,
        primaryPos: bestCandidate.primaryPos,
        ...computePlayerRarity(bestCandidate, matchingPlayers),
      }
    : null;

  if (!playerId) {
    return {
      valid: false,
      reason: 'Time expired — no answer locked in!',
      player: null,
      multiplier: 0,
      pickPct: 0,
      rarityTier: 'MISSED',
      rarityTone: 'red',
      bestDeepCut,
      matchCount: matchingPlayers.length,
    };
  }

  const player = PLAYERS.find((p) => p.id === playerId);
  if (!player) {
    return {
      valid: false,
      reason: 'Player not found in database.',
      player: null,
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
      multiplier: 0,
      pickPct: 0,
      rarityTier: 'DUPLICATE',
      rarityTone: 'red',
      bestDeepCut,
      matchCount: matchingPlayers.length,
    };
  }

  if (!prompt.matches(player)) {
    return {
      valid: false,
      reason: `${player.name} does not match "${prompt.title}".`,
      player,
      multiplier: 0,
      pickPct: 0,
      rarityTier: 'MISS',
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
  if (n >= 1_000_000) return `1 in ${(n / 1_000_000).toFixed(2)}M`;
  return `1 in ${n.toLocaleString('en-US')}`;
}

export function getDeepCutRank(totalMultiplier, hits) {
  if (hits === 0) return { label: 'Airball', tone: 'red' };
  if (totalMultiplier >= 1_000_000) return { label: '1-in-a-Million Legend', tone: 'violet' };
  if (totalMultiplier >= 150_000) return { label: 'Deep Cut Demon', tone: 'emerald' };
  if (totalMultiplier >= 15_000) return { label: 'Ball Knower', tone: 'sky' };
  if (totalMultiplier >= 1_200) return { label: 'League Pass Watcher', tone: 'amber' };
  return { label: 'Casual Fan', tone: 'slate' };
}

export function buildDeepCutShareText({ mode, challengeNum, results, totalMultiplier }) {
  const squares = results
    .map((r) => {
      if (!r.valid) return '🟥';
      if (r.multiplier >= 14) return '🟪';
      if (r.multiplier >= 8.5) return '🟩';
      if (r.multiplier >= 4.5) return '🟦';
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
    `Rarity: ${formatRarityOdds(totalMultiplier)}`,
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

  // Realistic 82-game win projection centered around teamOvr (~87 = ~49W, ~93 = ~66W, ~96 = ~74W)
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

  // Compute percentile against 120 legal <= $15 benchmark lineups on THIS exact daily board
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

  // Pick season MVP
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
