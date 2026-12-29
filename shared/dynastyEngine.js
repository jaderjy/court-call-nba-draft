// Shared $15 Dynasty v2 Engine (browser & Node parity, zero Node-only imports, BigInt-free PRNG)
//
// Two-Act Tactical Basketball Roguelike:
//   Act I  (R1-R4): First Round ($15) -> Conf. Semis ($17) -> Conf. Finals ($19) -> NBA Finals ($21) = Ring #1
//   Act II (R5+):   Endless Title Defense (+$1 cap up to $25, then +0.50 Momentum/win capped at +1.50)

import {
  PLAYERS,
  buildDailySalaryCapBoard,
} from './players.js';
import {
  createEmptyRoster,
  calculateTeamMetrics,
  getPlayerArchetype,
  getPlayerBallProfile,
} from './gameEngine.js';
import { getTodayDateKey, getDailyChallengeNumber } from './dailyCalendar.js';

export const DYNASTY_SLOTS = ['G', 'G', 'F', 'F', 'FLEX'];
export const BOARD_POS_COLS = ['PG', 'SG', 'SF', 'PF', 'C'];
export const MAX_HELD_PERKS = 4;
export const MAX_CAP_LIMIT = 25;
export const MAX_MOMENTUM = 1.5;

// ======================== PURE-JS SHA-256 + SFC32 PRNG ========================

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function utf8Bytes(str) {
  const s = String(str ?? '');
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(s);
  }
  const out = [];
  for (let i = 0; i < s.length; i++) {
    let c = s.charCodeAt(i);
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
      const c2 = s.charCodeAt(++i);
      const cp = 0x10000 + (((c & 0x3ff) << 10) | (c2 & 0x3ff));
      out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    } else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
  }
  return new Uint8Array(out);
}

function rotr(x, n) {
  return (x >>> n) | (x << (32 - n));
}

export function sha256Words(input) {
  const bytes = utf8Bytes(input);
  const len = bytes.length;
  const bitLenHi = Math.floor((len * 8) / 0x100000000) >>> 0;
  const bitLenLo = (len * 8) >>> 0;
  const paddedLen = Math.ceil((len + 9) / 64) * 64;
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes);
  buf[len] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(paddedLen - 8, bitLenHi, false);
  view.setUint32(paddedLen - 4, bitLenLo, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;
  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0; let b = h1; let c = h2; let d = h3;
    let e = h4; let f = h5; let g = h6; let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7];
}

export function sha256Hex(input) {
  return sha256Words(input).map((w) => w.toString(16).padStart(8, '0')).join('');
}

export function createSeededRng(seedString) {
  const words = sha256Words(String(seedString ?? 'hoopduel:dynasty:v2:default'));
  let a = words[0] >>> 0;
  let b = words[1] >>> 0;
  let c = words[2] >>> 0;
  let d = words[3] >>> 0;
  const next = () => {
    a |= 0; b |= 0; c |= 0; d |= 0;
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
  for (let i = 0; i < 12; i++) next();
  return next;
}

export function seededShuffleV2(list, rng) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

// ======================== HEIGHT & PLAYER HELPERS ========================

function parseInches(h) {
  if (!h) return 79;
  const m = String(h).match(/(\d+)['-]\s*(\d+)/);
  if (!m) return 79;
  return Number(m[1]) * 12 + Number(m[2]);
}

const PLAYERS_BY_ID = new Map(PLAYERS.map((p) => [p.id, p]));
const ARCH_CACHE = new WeakMap();
const BALL_CACHE = new WeakMap();

function getCachedArch(p) {
  if (!p) return { archetype: '', tags: {} };
  let v = ARCH_CACHE.get(p);
  if (!v) {
    v = getPlayerArchetype(p);
    ARCH_CACHE.set(p, v);
  }
  return v;
}

function getCachedBall(p) {
  if (!p) return { usageTier: 'secondary', offBallValue: 60 };
  let v = BALL_CACHE.get(p);
  if (!v) {
    v = getPlayerBallProfile(p);
    BALL_CACHE.set(p, v);
  }
  return v;
}

export function getDynastyPlayerById(id) {
  return PLAYERS_BY_ID.get(id) || null;
}

export function getDualPosLabel(player) {
  if (!player) return null;
  const elig = Array.isArray(player.eligiblePos) ? player.eligiblePos : [];
  if (elig.length <= 1) return null;
  return `${elig[0]}/${elig[1]}`;
}

function getElig(player) {
  if (!player) return [];
  if (Array.isArray(player.eligiblePos) && player.eligiblePos.length > 0) return player.eligiblePos;
  return player.primaryPos ? [player.primaryPos] : [];
}

function isPlayerCounterForArchetype(player, archetypeId) {
  if (!player) return false;
  const { tags } = getPlayerArchetype(player);
  const elig = getElig(player);
  const def = player.ratings?.defense ?? 75;
  const reb = player.ratings?.rebounding ?? 75;
  const ply = player.ratings?.playmaking ?? 75;
  const ball = getPlayerBallProfile(player);

  switch (archetypeId) {
    case 'paint-bruisers':
      return tags.isStretchBig || (tags.isSpacer && (elig.includes('PG') || elig.includes('SG') || elig.includes('SF')));
    case 'splash-dynasty':
      return tags.isWingStopper || def >= 85;
    case 'iso-superteam':
      return (tags.isWingStopper && def >= 86) || def >= 89;
    case 'lockdown-factory':
      return tags.isPlaymaker || ply >= 86 || ball.usageTier === 'low-usage';
    case 'small-ball-chaos':
      return tags.isRimProtector || ((elig.includes('C') || elig.includes('PF')) && reb >= 86);
    default:
      return tags.isSpacer || tags.isWingStopper;
  }
}

// ======================== ROSTER SLOTS & 3-TIER OOP ========================

export function evaluateDynastySlotFit(player, slotType, { draftWireTier = 0 } = {}) {
  if (!player) {
    return { fit: 'empty', tier: 0, penalty: 0, rawPenalty: 0, severe: false, label: 'Open' };
  }
  if (slotType === 'FLEX') {
    return { fit: 'natural', tier: 0, penalty: 0, rawPenalty: 0, severe: false, label: 'FLEX' };
  }

  const primary = player.primaryPos || 'SF';
  const elig = getElig(player);
  const secondary = elig.slice(1);

  let tier = 0;
  let rawPenalty = 0;
  let label = 'Natural';

  if (slotType === 'G') {
    if (primary === 'PG' || primary === 'SG') {
      tier = 0; rawPenalty = 0; label = 'Natural G';
    } else if (secondary.includes('PG') || secondary.includes('SG') || primary === 'SF') {
      tier = 1; rawPenalty = -1; label = 'Stretch G';
    } else {
      tier = 2; rawPenalty = -5; label = 'Severe OOP';
    }
  } else if (slotType === 'F') {
    if (primary === 'SF' || primary === 'PF') {
      tier = 0; rawPenalty = 0; label = 'Natural F';
    } else if (secondary.includes('SF') || secondary.includes('PF') || primary === 'SG' || primary === 'C') {
      tier = 1; rawPenalty = -1; label = 'Stretch F';
    } else {
      tier = 2; rawPenalty = -5; label = 'Severe OOP';
    }
  }

  let penalty = rawPenalty;
  if (draftWireTier >= 2) {
    penalty = tier === 1 ? 0 : tier === 2 ? -1.5 : 0;
  } else if (draftWireTier >= 1) {
    penalty = tier === 1 ? 0 : tier === 2 ? -2.5 : 0;
  }

  return {
    fit: tier === 0 ? 'natural' : tier === 1 ? 'stretch' : 'severe',
    tier,
    penalty,
    rawPenalty,
    severe: tier === 2 && penalty < 0,
    label,
  };
}

const PERMS_5 = (() => {
  const out = [];
  const arr = [0, 1, 2, 3, 4];
  const perm = (idx) => {
    if (idx === 5) { out.push(arr.slice()); return; }
    for (let i = idx; i < 5; i++) {
      [arr[idx], arr[i]] = [arr[i], arr[idx]];
      perm(idx + 1);
      [arr[idx], arr[i]] = [arr[i], arr[idx]];
    }
  };
  perm(0);
  return out;
})();

export function optimizeDynastySlots(players, { draftWireTier = 0 } = {}) {
  const filled = (players || []).filter(Boolean).slice(0, 5);
  const slots = new Array(5).fill(null);
  if (filled.length === 0) return slots;

  let bestScore = -Infinity;
  let bestPerm = null;

  if (filled.length === 5) {
    // Precompute 5x5 slot penalty + tie-break matrix for speed (25x faster than 600 calls)
    const mat = new Array(5);
    for (let i = 0; i < 5; i++) {
      const pl = filled[i];
      const pPos = pl.primaryPos;
      const row = new Float64Array(5);
      for (let s = 0; s < 5; s++) {
        const fit = evaluateDynastySlotFit(pl, DYNASTY_SLOTS[s], { draftWireTier });
        let sc = fit.penalty * 100;
        if (s < 2 && (pPos === 'PG' || pPos === 'SG')) sc += 4;
        else if (s >= 2 && s < 4 && (pPos === 'SF' || pPos === 'PF')) sc += 4;
        else if (s === 4 && pPos === 'C') sc += 5;
        else if (s === 4 && pPos === 'PF') sc += 2;
        if (i === s) sc += 0.05;
        row[s] = sc;
      }
      mat[i] = row;
    }
    for (let k = 0; k < 120; k++) {
      const p = PERMS_5[k];
      const score = mat[p[0]][0] + mat[p[1]][1] + mat[p[2]][2] + mat[p[3]][3] + mat[p[4]][4];
      if (score > bestScore) {
        bestScore = score;
        bestPerm = p;
      }
    }
    for (let s = 0; s < 5; s++) slots[s] = filled[bestPerm[s]];
    return slots;
  }

  // Partial lineup (< 5 players): evaluate all placements
  const used = new Array(5).fill(false);
  const cur = new Array(5).fill(-1);
  const dfs = (pIdx) => {
    if (pIdx === filled.length) {
      let score = 0;
      for (let s = 0; s < 5; s++) {
        if (cur[s] === -1) continue;
        const pl = filled[cur[s]];
        const fit = evaluateDynastySlotFit(pl, DYNASTY_SLOTS[s], { draftWireTier });
        score += fit.penalty * 100;
        if (s < 2 && (pl.primaryPos === 'PG' || pl.primaryPos === 'SG')) score += 4;
        else if (s >= 2 && s < 4 && (pl.primaryPos === 'SF' || pl.primaryPos === 'PF')) score += 4;
        else if (s === 4 && pl.primaryPos === 'C') score += 5;
      }
      if (score > bestScore) {
        bestScore = score;
        bestPerm = cur.slice();
      }
      return;
    }
    for (let s = 0; s < 5; s++) {
      if (used[s]) continue;
      used[s] = true;
      cur[s] = pIdx;
      dfs(pIdx + 1);
      cur[s] = -1;
      used[s] = false;
    }
  };
  dfs(0);
  for (let s = 0; s < 5; s++) {
    slots[s] = bestPerm[s] >= 0 ? filled[bestPerm[s]] : null;
  }
  return slots;
}

// ======================== DAILY HOUSE RULES ========================

export const DYNASTY_HOUSE_RULES = [
  {
    id: 'hand-checking',
    name: '90s Hand-Checking',
    short: '90s Defense',
    desc: 'Applies all run — defense and rim protection carry extra weight; perimeter scoring gets tighter.',
    startingCap: 15,
    act1CapReward: 2,
  },
  {
    id: 'pace-and-space',
    name: 'Pace & Space Era',
    short: 'Pace & Space',
    desc: 'Applies all run — 5-out shooting thrives; pairing 2+ non-shooters clogs the lane harder.',
    startingCap: 15,
    act1CapReward: 2,
  },
  {
    id: 'clutch-playoffs',
    name: 'Clutch Playoffs',
    short: 'Clutch Era',
    desc: 'Applies all run — tighter Games 5–7; late-game closers and clutch calls swing harder.',
    startingCap: 15,
    act1CapReward: 2,
  },
  {
    id: 'deep-bench-economy',
    name: 'Late Bloomer Cap',
    short: '$14 Start · +$3',
    desc: 'Applies all run — start at $14, then earn +$3 per Act I win ($14 → $17 → $20 → $23).',
    startingCap: 14,
    act1CapReward: 3,
  },
  {
    id: 'superteam-tax',
    name: 'Superteam Tax',
    short: 'Ball Movement',
    desc: 'Applies all run — stacking 3+ ball-dominant stars clashes harder; unselfish playmaking gets a lift.',
    startingCap: 15,
    act1CapReward: 2,
  },
  {
    id: 'physical-glass',
    name: 'Board Control',
    short: 'Glass Matters',
    desc: 'Applies all run — rebounding and size mismatches carry extra weight; crashing the glass hits harder.',
    startingCap: 15,
    act1CapReward: 2,
  },
];

export function getDailyHouseRule(seedKey = getTodayDateKey()) {
  const rng = createSeededRng(`hoopduel:dynasty:v2:${seedKey}:house-rule`);
  return DYNASTY_HOUSE_RULES[Math.floor(rng() * DYNASTY_HOUSE_RULES.length)];
}

export function getStartingCapForRule(houseRule) {
  return houseRule?.startingCap ?? 15;
}

export function getCapRewardForWin(roundCompleted, houseRule) {
  if (roundCompleted <= 3) return houseRule?.act1CapReward ?? 2;
  return 1;
}

// ======================== PERKS & COACHING SCHEMES ========================

export const DYNASTY_PERKS = [
  {
    id: 'cap-spike',
    kind: 'perk',
    icon: '💰',
    name: 'Cap Spike',
    short: '+$2 Cap',
    t1Desc: 'Adds +$2 cap space right away (past $25 gives Momentum instead).',
    t2Desc: 'Adds +$1 more cap space and a small team boost.',
    conditional: false,
  },
  {
    id: 'five-out-pace',
    kind: 'perk',
    icon: '🎯',
    name: 'Five-Out Pace',
    short: '5-Out Boost',
    t1Desc: 'If all 5 shoot 3s or stand ≤6\'9": big spacing and offense boost.',
    t2Desc: 'Stronger spacing surge and ignores interior Rim Walls.',
    conditional: true,
    condLabel: '5 shooters or ≤6\'9"',
  },
  {
    id: 'twin-towers-tax',
    kind: 'perk',
    icon: '🏰',
    name: 'Twin Towers',
    short: '2+ Bigs',
    t1Desc: 'If 2+ PF/C-eligible: rebounding lift and covers No Rim Anchor.',
    t2Desc: 'Heavier paint pressure and dominance on the glass.',
    conditional: true,
    condLabel: '2+ PF/C-eligible',
  },
  {
    id: 'ball-movement-clinic',
    kind: 'perk',
    icon: '🔄',
    name: 'Ball Movement',
    short: 'No Clash',
    t1Desc: 'Erases Usage Clash and boosts off-ball chemistry.',
    t2Desc: 'Bigger off-ball boost and cracks Lockdown Factory.',
    conditional: false,
  },
  {
    id: 'wing-switch-army',
    kind: 'perk',
    icon: '🛡️',
    name: 'Wing Switch',
    short: '3+ Wings',
    t1Desc: 'If 3+ SG/SF/PF-eligible: closes out on 3PT shooters (cools Splash Dynasty) and slows their top scorer.',
    t2Desc: 'Elite perimeter switching that smothers 3PT shooting and primary scorers.',
    conditional: true,
    condLabel: '3+ SG/SF/PF',
  },
  {
    id: 'dynasty-core',
    kind: 'perk',
    icon: '🔥',
    name: 'Dynasty Core',
    short: 'Continuity+',
    t1Desc: 'Returning starters build stronger chemistry every round.',
    t2Desc: 'Unlocks a 4th continuity stack plus extra team chemistry.',
    conditional: false,
  },
  {
    id: 'clutch-dna',
    kind: 'perk',
    icon: '🧊',
    name: 'Clutch DNA',
    short: 'G5–G7 Edge',
    t1Desc: 'Noticeable lift in Games 5–7 and overtime.',
    t2Desc: 'Bigger late-series edge plus a steadier Games 1–4 floor.',
    conditional: false,
  },
  {
    id: 'draft-wire',
    kind: 'perk',
    icon: '📡',
    name: 'Draft Wire',
    short: '4 FAs · Flex',
    t1Desc: 'Expands FA offers from 3 to 4 and softens out-of-position hits.',
    t2Desc: 'Even lighter out-of-position hits, keeps 4 FAs, and adds team lift.',
    conditional: false,
  },
  {
    id: 'playoff-whistle',
    kind: 'perk',
    icon: '📣',
    name: 'Playoff Whistle',
    short: 'Foul Edge',
    t1Desc: 'Steady whistle edge with bonus pressure from slashers and bigs.',
    t2Desc: 'Stronger foul pressure attacking the paint late.',
    conditional: false,
  },
];

export const DYNASTY_SCHEMES = [
  {
    id: 'seven-seconds',
    kind: 'scheme',
    icon: '⚡',
    name: '7 Seconds or Less',
    short: 'Up-Tempo',
    t1Desc: 'Pushes tempo and three-point spacing, at the cost of softer half-court defense.',
    t2Desc: 'Faster pace and hotter perimeter offense with a lighter defensive dip.',
  },
  {
    id: 'grit-and-grind',
    kind: 'scheme',
    icon: '🧱',
    name: 'Grit & Grind',
    short: 'Half-Court D',
    t1Desc: 'Slows the pace, cools perimeter shooting bursts, and locks down boards; trims your offense.',
    t2Desc: 'Elite half-court clamp that cools 3PT teams, wins the glass, and cuts upset swings.',
  },
  {
    id: 'switch-iso',
    kind: 'scheme',
    icon: '👑',
    name: 'Switch-Everything Iso',
    short: 'Star Closer',
    t1Desc: 'Elevates your top closer and trims opponent 3PT bursts with switch D; slight off-ball dip.',
    t2Desc: 'Stronger closer boost and perimeter switching with almost no off-ball hit.',
  },
];

const PERKS_BY_ID = new Map(DYNASTY_PERKS.map((p) => [p.id, p]));
const SCHEMES_BY_ID = new Map(DYNASTY_SCHEMES.map((s) => [s.id, s]));

export function getModifierMeta(id) {
  return PERKS_BY_ID.get(id) || SCHEMES_BY_ID.get(id) || null;
}

export function evaluatePerkCondition(perkId, slottedPlayers) {
  const players = (slottedPlayers || []).filter(Boolean);
  if (perkId === 'five-out-pace') {
    if (players.length < 5) return { conditional: true, active: false, needLabel: '5 shooters or ≤6\'9"' };
    const allShoot = players.every((p) => getPlayerArchetype(p).tags.isSpacer);
    const allShort = players.every((p) => parseInches(p.stats?.height) <= 81);
    return {
      conditional: true,
      active: allShoot || allShort,
      needLabel: allShoot || allShort ? 'Active' : 'Needs 5 shooters or ≤6\'9"',
    };
  }
  if (perkId === 'twin-towers-tax') {
    const bigs = players.filter((p) => {
      const e = getElig(p);
      return e.includes('PF') || e.includes('C');
    }).length;
    return {
      conditional: true,
      active: bigs >= 2,
      needLabel: bigs >= 2 ? 'Active' : `Needs ${2 - bigs} more PF/C`,
    };
  }
  if (perkId === 'wing-switch-army') {
    const wings = players.filter((p) => {
      const e = getElig(p);
      return e.includes('SG') || e.includes('SF') || e.includes('PF');
    }).length;
    return {
      conditional: true,
      active: wings >= 3,
      needLabel: wings >= 3 ? 'Active' : `Needs ${3 - wings} more SG/SF/PF`,
    };
  }
  return { conditional: false, active: true, needLabel: 'Active' };
}

export function getPerkTier(perks, perkId) {
  const found = (perks || []).find((p) => p.id === perkId);
  return found ? found.tier || 1 : 0;
}

export function getMaxContinuityStacks(perks) {
  return getPerkTier(perks, 'dynasty-core') >= 2 ? 4 : 3;
}

export function getContinuityPerStack(perks) {
  return getPerkTier(perks, 'dynasty-core') >= 1 ? 0.26 : 0.15;
}

// ======================== BOSS ARCHETYPES & ROUNDS ========================

export const BOSS_ARCHETYPES = [
  {
    id: 'paint-bruisers',
    name: 'Paint Bruisers',
    ruleName: 'Bully Ball',
    ruleDesc: 'Bullies lineups without a true rim-protecting big.',
    strength: 'Dominates the paint & glass',
    weakness: 'Stretch them with 4–5 shooters (5-out) and push the pace.',
    teamNames: ['Bruiser Brigade', 'Iron Paint Kings', 'Block Party Five', 'Low-Post Syndicate'],
  },
  {
    id: 'splash-dynasty',
    name: 'Splash Dynasty',
    ruleName: 'Rainmakers',
    ruleDesc: 'Catches fire from three unless slowed by 2+ wing defenders, Grit & Grind, Wing Switch, or chasing them off the line.',
    strength: 'Relentless perimeter shooting',
    weakness: 'Chase Off the Line mid-series, Wing Switch, Grit & Grind, or 2+ wing stoppers.',
    teamNames: ['Arc Assassins', 'Three-Point Storm', 'Corner Pocket Crew', 'Deep Range Royals'],
  },
  {
    id: 'iso-superteam',
    name: 'Iso Superteam',
    ruleName: 'Closer Tax',
    ruleDesc: 'Their top closer gets an edge in Games 5–7 unless you send a double-team or shadow with an elite wing defender.',
    strength: 'Shot-making in crunch time',
    weakness: 'Double the star mid-series or draft an elite wing stopper.',
    teamNames: ['Hero Ball Elite', 'Late-Clock Legends', 'Isolation Syndicate', 'Prime Time Five'],
  },
  {
    id: 'lockdown-factory',
    name: 'Lockdown Factory',
    ruleName: 'Half-Court Grind',
    ruleDesc: 'Punishes ball-dominant star clashes hard in the half court.',
    strength: 'Strangles iso-heavy offenses',
    weakness: 'Run unselfish playmakers and off-ball shooters (avoid 3+ iso stars).',
    teamNames: ['No-Fly Defense', 'Half-Court Wolves', 'Clamps Collective', 'Grindhouse Elite'],
  },
  {
    id: 'small-ball-chaos',
    name: 'Small-Ball Chaos',
    ruleName: 'Full-Court Press',
    ruleDesc: 'Full-court press punishes lineups missing a true floor general.',
    strength: 'Turnovers, speed & tempo traps',
    weakness: 'Bring a real playmaker plus a rebounding big, and crash the glass.',
    teamNames: ['Press & Run', 'Track Meet Five', 'Chaos Theory', 'Turbo Small-Ball'],
  },
];

const ARCHETYPES_BY_ID = new Map(BOSS_ARCHETYPES.map((a) => [a.id, a]));

// Tunable target Team OVR curve per round (calibrated by scripts/soak-dynasty.mjs)
export const BOSS_TARGET_OVR = {
  1: 87.0,
  2: 92.1,
  3: 96.3,
  4: 100.6,
  5: 102.0,
  6: 103.6,
  7: 105.4,
  8: 107.4,
  9: 110.0,
  10: 113.2,
  11: 117.5,
  12: 122.5,
  13: 128.0,
  14: 135.0,
};

export function getBossTargetOvr(round) {
  const r = Math.max(1, Math.floor(Number(round) || 1));
  if (BOSS_TARGET_OVR[r] !== undefined) return BOSS_TARGET_OVR[r];
  return Number((BOSS_TARGET_OVR[14] + (r - 14) * 3.8).toFixed(2));
}

export function getRoundMeta(round) {
  const r = Math.max(1, Math.floor(Number(round) || 1));
  if (r === 1) return { round: 1, act: 1, stage: 'First Round', short: 'R1', awardsRing: false, ringLabel: null };
  if (r === 2) return { round: 2, act: 1, stage: 'Conf. Semis', short: 'R2', awardsRing: false, ringLabel: null };
  if (r === 3) return { round: 3, act: 1, stage: 'Conf. Finals', short: 'R3', awardsRing: false, ringLabel: null };
  if (r === 4) return { round: 4, act: 1, stage: 'NBA Finals', short: 'Finals', awardsRing: true, ringLabel: 'Ring #1 · NBA Champions' };
  const ringNum = r - 3;
  const ringLabel =
    ringNum === 2 ? 'Ring #2 · Back-to-Back' :
    ringNum === 3 ? 'Ring #3 · Three-Peat' :
    `Ring #${ringNum} · Dynasty`;
  return {
    round: r,
    act: 2,
    stage: `Title Defense #${r - 4}`,
    short: `R${r}`,
    awardsRing: true,
    ringLabel,
  };
}

export function getStageReachedLabel(round) {
  return getRoundMeta(round).stage;
}

// ======================== BOARD GENERATION ========================

function buildSeededRandomBoard(seedKey) {
  const rng = createSeededRng(`hoopduel:dynasty:v2:${seedKey}:board`);
  const used = new Set();
  const sortedAll = [...PLAYERS].sort((a, b) => b.ovr - a.ovr);
  const ranges = {
    5: (p) => p.ovr >= 92,
    4: (p) => p.ovr >= 87 && p.ovr <= 91,
    3: (p) => p.ovr >= 83 && p.ovr <= 86,
    2: (p) => p.ovr >= 79 && p.ovr <= 82,
    1: (p) => p.ovr <= 78,
  };
  const targetOvr = { 5: 95, 4: 89, 3: 85, 2: 81, 1: 76 };

  return [5, 4, 3, 2, 1].map((cost) => {
    const rowPlayers = BOARD_POS_COLS.map((pos) => {
      const inRange = seededShuffleV2(
        sortedAll.filter((p) => !used.has(p.id) && p.primaryPos === pos && ranges[cost](p)),
        rng
      );
      const inRangeElig = seededShuffleV2(
        sortedAll.filter((p) => !used.has(p.id) && getElig(p).includes(pos) && ranges[cost](p)),
        rng
      );
      const closest = sortedAll
        .filter((p) => !used.has(p.id) && p.primaryPos === pos)
        .sort((a, b) => Math.abs(a.ovr - targetOvr[cost]) - Math.abs(b.ovr - targetOvr[cost]));
      const chosen = inRange[0] || inRangeElig[0] || closest[0] || sortedAll.find((p) => !used.has(p.id));
      if (chosen) used.add(chosen.id);
      return chosen ? { ...chosen, capCost: cost, boardPos: pos } : null;
    }).filter(Boolean);

    return {
      cost,
      label: cost === 5 ? 'Superstars' : cost === 4 ? 'All-NBA' : cost === 3 ? 'All-Stars' : cost === 2 ? 'Role Players' : 'Bargains',
      players: rowPlayers,
    };
  });
}

export function getDynastyBoard(mode = 'daily', seedKey = getTodayDateKey()) {
  if (mode === 'daily') {
    return buildDailySalaryCapBoard(seedKey);
  }
  return buildSeededRandomBoard(seedKey);
}

export function flattenBoardPlayers(tiers) {
  const out = [];
  for (const tier of tiers || []) {
    for (const p of tier.players || []) {
      if (p) out.push({ ...p, capCost: p.capCost ?? tier.cost });
    }
  }
  return out;
}

export function sanitizePlayerForClient(player) {
  if (!player) return null;
  return {
    id: player.id,
    nbaId: player.nbaId ?? null,
    name: player.name,
    nickname: player.nickname || '',
    primaryPos: player.primaryPos,
    eligiblePos: getElig(player),
    dualPosLabel: getDualPosLabel(player),
    team: player.team || '',
    teamName: player.teamName || '',
    teamColor: player.teamColor || '#334155',
    secondaryColor: player.secondaryColor || '#E5A93C',
    jersey: player.jersey || '',
    capCost: player.capCost ?? null,
    boardPos: player.boardPos ?? null,
    slotPos: player.slotPos ?? null,
    height: player.stats?.height || '',
    isCounter: Boolean(player.isCounter),
    roleTag: player.roleTag || null,
  };
}

export function sanitizeBoardForClient(tiers) {
  return (tiers || []).map((tier) => ({
    cost: tier.cost,
    label: tier.label,
    players: (tier.players || []).map((p) => sanitizePlayerForClient({ ...p, capCost: tier.cost })),
  }));
}

// ======================== BOSS GENERATION ========================

function scorePlayerForArchetype(p, archetypeId) {
  const { tags } = getPlayerArchetype(p);
  const ball = getPlayerBallProfile(p);
  let s = 0;
  if (archetypeId === 'paint-bruisers') {
    if (tags.isRimProtector) s += 4;
    if (tags.isNonShooter) s += 2;
    if ((p.ratings?.rebounding ?? 0) >= 88) s += 3;
  } else if (archetypeId === 'splash-dynasty') {
    if (tags.isSpacer) s += 4;
    if (tags.isStretchBig) s += 3;
    if ((p.ratings?.offense ?? 0) >= 88) s += 2;
  } else if (archetypeId === 'iso-superteam') {
    if (ball.usageTier === 'heliocentric' || tags.isBallDominant) s += 4;
    if ((p.ratings?.clutch ?? 0) >= 88) s += 3;
  } else if (archetypeId === 'lockdown-factory') {
    if (tags.isWingStopper) s += 4;
    if ((p.ratings?.defense ?? 0) >= 88) s += 4;
    if (tags.isRimProtector) s += 2;
  } else if (archetypeId === 'small-ball-chaos') {
    if (tags.isSpacer) s += 2;
    if (tags.isPlaymaker) s += 3;
    if (parseInches(p.stats?.height) <= 81) s += 2;
    if ((p.ratings?.defense ?? 0) >= 82) s += 2;
  }
  return s;
}

function getArchetypeOrderForSeed(seedKey) {
  const rng = createSeededRng(`hoopduel:dynasty:v2:${seedKey}:archetypes`);
  return seededShuffleV2(BOSS_ARCHETYPES, rng);
}

export function buildDynastyV2Boss(round = 1, seedKey = getTodayDateKey(), { excludeIds = [], baseBoardPlayers = null } = {}) {
  const r = Math.max(1, Math.floor(Number(round) || 1));
  const meta = getRoundMeta(r);
  const archOrder = getArchetypeOrderForSeed(seedKey);

  // Pick archetype deterministically; ensure R1 is counterable by >=2 base board players when provided
  let archetype = archOrder[(r - 1) % archOrder.length];
  if (r === 1 && Array.isArray(baseBoardPlayers) && baseBoardPlayers.length > 0) {
    const feasible = archOrder.find(
      (a) => baseBoardPlayers.filter((p) => isPlayerCounterForArchetype(p, a.id)).length >= 2
    );
    if (feasible) archetype = feasible;
  }

  const rng = createSeededRng(`hoopduel:dynasty:v2:${seedKey}:boss:r${r}`);
  const band =
    r === 1 ? [80, 86] :
    r === 2 ? [84, 89] :
    r === 3 ? [87, 92] :
    r === 4 ? [89, 95] :
    r <= 6 ? [91, 98] :
    [93, 99];

  const excluded = new Set(Array.isArray(excludeIds) ? excludeIds.filter(Boolean) : []);
  const squad = [];
  const roster = createEmptyRoster(5, 'strict');

  BOARD_POS_COLS.forEach((pos, idx) => {
    const inBand = PLAYERS.filter((p) => !excluded.has(p.id) && p.primaryPos === pos && p.ovr >= band[0] && p.ovr <= band[1]);
    const pool = inBand.length >= 3
      ? inBand
      : PLAYERS.filter((p) => !excluded.has(p.id) && p.primaryPos === pos);
    const ranked = seededShuffleV2(pool, rng)
      .sort((a, b) => scorePlayerForArchetype(b, archetype.id) - scorePlayerForArchetype(a, archetype.id));
    // Sample from top 3 thematic fits for variety while preserving archetype identity
    const topPool = ranked.slice(0, Math.min(3, ranked.length));
    const pick = topPool[Math.floor(rng() * topPool.length)] || ranked[0] || PLAYERS.find((p) => p.primaryPos === pos);
    if (pick) {
      excluded.add(pick.id);
      squad.push({ ...pick, slotPos: pos });
      roster[idx].pick = { pickId: `dv2_${r}_${idx}`, player: pick, pricePaid: 0, revealed: true };
    }
  });

  const rawMetrics = calculateTeamMetrics(roster, true);
  const targetOvr = getBossTargetOvr(r);
  const boost = Number((targetOvr - rawMetrics.teamOvr).toFixed(2));
  const teamName = archetype.teamNames[Math.floor(rng() * archetype.teamNames.length)];
  const topScorer = [...squad].sort((a, b) => (b.ratings?.offense ?? 80) - (a.ratings?.offense ?? 80))[0] || null;
  const weakDefender = [...squad].sort((a, b) => (a.ratings?.defense ?? 80) - (b.ratings?.defense ?? 80))[0] || null;

  return {
    round: r,
    act: meta.act,
    stage: meta.stage,
    shortStage: meta.short,
    awardsRing: meta.awardsRing,
    ringLabel: meta.ringLabel,
    name: teamName,
    archetypeId: archetype.id,
    archetypeName: archetype.name,
    ruleName: archetype.ruleName,
    ruleDesc: archetype.ruleDesc,
    strength: archetype.strength,
    weakness: archetype.weakness,
    targetOvr,
    boost,
    squad,
    metrics: rawMetrics,
    topScorerId: topScorer?.id || null,
    topScorerName: topScorer?.name || '',
    weakDefenderName: weakDefender?.name || '',
    weakDefenderRating: weakDefender?.ratings?.defense ?? 80,
  };
}

export function sanitizeBossForClient(boss) {
  if (!boss) return null;
  return {
    round: boss.round,
    act: boss.act,
    stage: boss.stage,
    shortStage: boss.shortStage,
    awardsRing: Boolean(boss.awardsRing),
    ringLabel: boss.ringLabel || null,
    name: boss.name,
    archetypeId: boss.archetypeId,
    archetypeName: boss.archetypeName,
    ruleName: boss.ruleName,
    ruleDesc: boss.ruleDesc,
    strength: boss.strength,
    weakness: boss.weakness,
    topScorerName: boss.topScorerName || '',
    weakDefenderName: boss.weakDefenderName || '',
    squad: (boss.squad || []).map((p) => sanitizePlayerForClient(p)),
  };
}

// ======================== OFFSEASON OFFERS ========================

export function buildOffseasonOffers({
  nextRound,
  seedKey = getTodayDateKey(),
  nextBoss,
  baseBoardIds = [],
  recruitedFaIds = [],
  previousOfferedFaIds = [],
  heldPerks = [],
  heldScheme = null,
}) {
  const r = Math.max(2, Math.floor(Number(nextRound) || 2));
  const perkRng = createSeededRng(`hoopduel:dynasty:v2:${seedKey}:perks:r${r}`);
  const faRng = createSeededRng(`hoopduel:dynasty:v2:${seedKey}:fa:r${r}`);

  const heldPerkMap = new Map((heldPerks || []).map((p) => [p.id, p.tier || 1]));
  const heldPerkIds = new Set(heldPerkMap.keys());
  const perkOffers = [];
  const usedOfferIds = new Set();

  const makePerkOffer = (meta, tier, isUpgrade) => {
    usedOfferIds.add(meta.id);
    return {
      id: meta.id,
      kind: meta.kind,
      icon: meta.icon,
      name: meta.name,
      short: meta.short,
      tier,
      isUpgrade,
      desc: tier >= 2 ? meta.t2Desc : meta.t1Desc,
      conditional: Boolean(meta.conditional),
      condLabel: meta.condLabel || null,
    };
  };

  // Build upgrade pool (held Tier I perks + held Tier I scheme)
  const upgradeablePerks = DYNASTY_PERKS.filter((p) => heldPerkMap.get(p.id) === 1);
  const upgradeableScheme = heldScheme && (heldScheme.tier || 1) === 1 ? SCHEMES_BY_ID.get(heldScheme.id) : null;
  const freshPerks = DYNASTY_PERKS.filter((p) => !heldPerkIds.has(p.id));
  const freshSchemes = DYNASTY_SCHEMES.filter((s) => !heldScheme || s.id !== heldScheme.id);

  // Act II (R5+): guarantee >=1 Tier II upgrade if any held Perk or Scheme is still Tier I
  if (r >= 5) {
    const upgCandidates = seededShuffleV2(
      [
        ...upgradeablePerks.map((m) => ({ m, tier: 2, isUpgrade: true })),
        ...(upgradeableScheme ? [{ m: upgradeableScheme, tier: 2, isUpgrade: true }] : []),
      ],
      perkRng
    );
    if (upgCandidates.length > 0) {
      perkOffers.push(makePerkOffer(upgCandidates[0].m, 2, true));
    }
  }

  // Fill remaining slots targeting 2 Perks + 1 Scheme in Act I, or balanced mix in Act II
  const wantsScheme = !perkOffers.some((o) => o.kind === 'scheme');
  if (wantsScheme && perkOffers.length < 3) {
    const schemeCandidates = seededShuffleV2(
      [
        ...(upgradeableScheme && !usedOfferIds.has(upgradeableScheme.id)
          ? [{ m: upgradeableScheme, tier: 2, isUpgrade: true }]
          : []),
        ...freshSchemes.filter((s) => !usedOfferIds.has(s.id)).map((m) => ({ m, tier: 1, isUpgrade: false })),
      ],
      perkRng
    );
    if (schemeCandidates[0]) {
      perkOffers.push(makePerkOffer(schemeCandidates[0].m, schemeCandidates[0].tier, schemeCandidates[0].isUpgrade));
    }
  }

  const remainingPerkCandidates = seededShuffleV2(
    [
      ...freshPerks.filter((p) => !usedOfferIds.has(p.id)).map((m) => ({ m, tier: 1, isUpgrade: false })),
      ...upgradeablePerks.filter((p) => !usedOfferIds.has(p.id)).map((m) => ({ m, tier: 2, isUpgrade: true })),
    ],
    perkRng
  );
  for (const cand of remainingPerkCandidates) {
    if (perkOffers.length >= 3) break;
    if (usedOfferIds.has(cand.m.id)) continue;
    perkOffers.push(makePerkOffer(cand.m, cand.tier, cand.isUpgrade));
  }
  // Fallback if player somehow maxed all perks & schemes
  if (perkOffers.length < 3) {
    for (const m of seededShuffleV2([...DYNASTY_PERKS, ...DYNASTY_SCHEMES], perkRng)) {
      if (perkOffers.length >= 3) break;
      if (usedOfferIds.has(m.id)) continue;
      perkOffers.push(makePerkOffer(m, 2, true));
    }
  }

  // Free Agents: 3-Choose-1 (4-Choose-1 if Draft Wire held)
  const draftWireTier = heldPerkMap.get('draft-wire') || 0;
  const faCount = draftWireTier >= 1 ? 4 : 3;
  const excludeFa = new Set([
    ...(baseBoardIds || []),
    ...(recruitedFaIds || []),
    ...(previousOfferedFaIds || []),
    ...((nextBoss?.squad || []).map((p) => p.id)),
  ]);
  const faPoolAll = PLAYERS.filter((p) => !excludeFa.has(p.id));
  const fallbackPool = faPoolAll.length >= 12 ? faPoolAll : PLAYERS.filter((p) => !new Set(recruitedFaIds || []).has(p.id));

  const roles = [
    { key: 'Guard', match: (p) => p.primaryPos === 'PG' || p.primaryPos === 'SG' },
    { key: 'Wing', match: (p) => p.primaryPos === 'SG' || p.primaryPos === 'SF' || p.primaryPos === 'PF' },
    { key: 'Big', match: (p) => p.primaryPos === 'PF' || p.primaryPos === 'C' },
    { key: 'Wild', match: () => true },
  ];

  // Act I R2-R3: $4-$5 stars; Act II R4+: guaranteed $5 superstars
  const bandForPrice = (cost) =>
    cost === 5 ? (p) => p.ovr >= 92 : (p) => p.ovr >= 87 && p.ovr <= 91;

  const faOffers = [];
  const pickedFaIds = new Set();
  const archId = nextBoss?.archetypeId || 'paint-bruisers';

  // Count existing counters across baseBoard ∪ recruitedFAs
  const existingCounterCount = [...(baseBoardIds || []), ...(recruitedFaIds || [])]
    .map((id) => getDynastyPlayerById(id))
    .filter((p) => p && isPlayerCounterForArchetype(p, archId)).length;
  const requiredFaCounters = Math.max(1, 2 - existingCounterCount);
  let countersAdded = 0;

  for (let i = 0; i < faCount; i++) {
    const role = roles[i];
    const cost = r >= 4 ? 5 : i === 0 || (i === 1 && faRng() < 0.5) ? 5 : 4;
    const mustCounter = countersAdded < requiredFaCounters;

    const filterFn = (requireCounter, useBand) =>
      fallbackPool.filter(
        (p) =>
          !pickedFaIds.has(p.id) &&
          role.match(p) &&
          (!useBand || bandForPrice(cost)(p)) &&
          (!requireCounter || isPlayerCounterForArchetype(p, archId))
      );

    let candidates = mustCounter ? filterFn(true, true) : filterFn(false, true);
    if (candidates.length === 0 && mustCounter) candidates = filterFn(true, false);
    if (candidates.length === 0) candidates = filterFn(false, false);
    if (candidates.length === 0) candidates = fallbackPool.filter((p) => !pickedFaIds.has(p.id));

    const shuffled = seededShuffleV2(candidates, faRng).sort((a, b) =>
      cost === 5 ? b.ovr - a.ovr : Math.abs(a.ovr - 89) - Math.abs(b.ovr - 89)
    );
    const slice = shuffled.slice(0, Math.min(4, shuffled.length));
    const chosen = slice[Math.floor(faRng() * slice.length)] || shuffled[0];
    if (chosen) {
      pickedFaIds.add(chosen.id);
      const isCounter = isPlayerCounterForArchetype(chosen, archId);
      if (isCounter) countersAdded += 1;
      faOffers.push({
        ...chosen,
        capCost: cost,
        roleTag: role.key,
        isCounter,
      });
    }
  }

  return {
    nextRound: r,
    perkOffers,
    faOffers,
  };
}

// ======================== ADJUSTMENTS & CLUTCH CALLS ========================

export const MID_SERIES_ADJUSTMENTS = [
  {
    id: 'double-star',
    name: 'Double the Star',
    short: 'Double Star',
    upside: 'Cools off the boss’s top scorer',
    risk: 'Opens up opponent 3PT shooting',
  },
  {
    id: 'chase-off-arc',
    name: 'Chase Off the Line',
    short: 'Close Out 3s',
    upside: 'Runs 3PT shooters off the arc & cools Splash Dynasty',
    risk: 'Opens paint drives for Paint Bruisers & slashers',
  },
  {
    id: 'crash-glass',
    name: 'Crash the Glass',
    short: 'Crash Glass',
    upside: 'Patches rebounding & paint deficits',
    risk: 'Gives up transition looks to small-ball',
  },
  {
    id: 'push-pace',
    name: 'Push the Pace',
    short: 'Push Pace',
    upside: 'Punishes slow twin-big lineups',
    risk: 'Softens half-court defense',
  },
  {
    id: 'attack-weak-link',
    name: 'Attack Weak Link',
    short: 'Hunt Mismatch',
    upside: 'Targets weakest boss defender',
    risk: 'Turnovers vs. elite rim protection',
  },
  {
    id: 'stay-course',
    name: 'Stay the Course',
    short: 'Stay Course',
    upside: 'Small steady stability edge (no downside)',
    risk: 'Won’t swing a bad matchup alone',
  },
];

export const CLUTCH_CALLS = [
  {
    id: 'feed-closer',
    name: 'Feed Your Closer',
    short: 'Feed Closer',
    desc: 'Put the ball in your best scorer’s hands late.',
  },
  {
    id: 'lockdown-stop',
    name: 'Lockdown Stop',
    short: 'Lockdown D',
    desc: 'Bet on your defense to force a brutal final possession.',
  },
  {
    id: 'trust-system',
    name: 'Trust the System',
    short: 'Trust System',
    desc: 'Make the extra pass and lean on lineup chemistry.',
  },
];

const ADJ_IDS = new Set(MID_SERIES_ADJUSTMENTS.map((a) => a.id));
const CLUTCH_IDS = new Set(CLUTCH_CALLS.map((c) => c.id));

// ======================== CONTINUITY ========================

export function updateContinuityAfterRound(prevMap, slottedPlayers, maxStacks = 3) {
  const next = {};
  const prev = prevMap && typeof prevMap === 'object' ? prevMap : {};
  for (const p of slottedPlayers || []) {
    if (!p?.id) continue;
    const cur = Number(prev[p.id] || 0);
    next[p.id] = Math.min(maxStacks, cur + 1);
  }
  return next;
}

// ======================== MATCHUP EVALUATION ========================

export function evaluateDynastyMatchup({
  slottedPlayers,
  boss,
  perks = [],
  scheme = null,
  continuityMap = {},
  momentum = 0,
  houseRuleId = 'hand-checking',
  adjustment = null,
  clutchCall = null,
  gameNumber = 1,
}) {
  const players = (slottedPlayers || []).filter(Boolean).slice(0, 5);
  const draftWireTier = getPerkTier(perks, 'draft-wire');

  const userRoster = createEmptyRoster(5, 'strict');
  players.forEach((p, idx) => {
    userRoster[idx].pick = { pickId: `u_${idx}`, player: p, pricePaid: p.capCost ?? 0, revealed: true };
  });
  const baseMetrics = calculateTeamMetrics(userRoster, false);

  const bossRoster = createEmptyRoster(5, 'strict');
  (boss?.squad || []).forEach((p, idx) => {
    bossRoster[idx].pick = { pickId: `b_${idx}`, player: p, pricePaid: 0, revealed: true };
  });
  const bossMetrics = boss?.metrics || calculateTeamMetrics(bossRoster, true);

  // Strip gameEngine's built-in synergy bonus so Dynasty v2 owns exact trap/combo scoring without double counting
  let userOvr = baseMetrics.starterOvr;
  let bossOvr = bossMetrics.teamOvr + Number(boss?.boost || 0);
  let varianceMult = 1.0;

  const diagnosticFactors = [];
  const addFactor = (text, delta, tone) => {
    if (Math.abs(delta) < 0.05) return;
    diagnosticFactors.push({ text, delta: Number(delta.toFixed(2)), tone });
  };

  // 1. 3-Tier OOP Penalties (sum / 5 in Team OVR)
  let oopPlayerSum = 0;
  let severeOopCount = 0;
  players.forEach((p, idx) => {
    const fit = evaluateDynastySlotFit(p, DYNASTY_SLOTS[idx], { draftWireTier });
    oopPlayerSum += fit.penalty;
    if (fit.tier === 2) severeOopCount += 1;
  });
  if (oopPlayerSum < 0) {
    const oopDelta = oopPlayerSum / 5;
    userOvr += oopDelta;
    addFactor(
      severeOopCount > 0 ? 'Out-of-position starters dragged down team flow.' : 'A slightly stretched lineup cost a bit of rhythm.',
      oopDelta,
      'negative'
    );
  }

  // 2. Archetype & Skill Counts (Scout on the Court)
  let spacers = 0;
  let nonShooters = 0;
  let rimProtectors = 0;
  let wingStoppers = 0;
  let lockdownWings = 0;
  let playmakers = 0;
  let heliocentric = 0;
  let slashers = 0;
  let bigCount = 0;
  let topDefender = null;
  let topCloser = 0;

  for (const p of players) {
    const { tags } = getCachedArch(p);
    const ball = getCachedBall(p);
    const elig = getElig(p);
    if (tags.isSpacer) spacers += 1;
    if (tags.isNonShooter) nonShooters += 1;
    if (tags.isRimProtector) rimProtectors += 1;
    if (tags.isWingStopper) wingStoppers += 1;
    if (tags.isWingStopper && (p.ratings?.defense ?? 0) >= 88) lockdownWings += 1;
    if (tags.isPlaymaker) playmakers += 1;
    if (ball.usageTier === 'heliocentric') heliocentric += 1;
    if (tags.isSlasher) slashers += 1;
    if (elig.includes('PF') || elig.includes('C')) bigCount += 1;
    if (!topDefender || (p.ratings?.defense ?? 0) > (topDefender.ratings?.defense ?? 0)) topDefender = p;
    if ((p.ratings?.clutch ?? 0) > topCloser) topCloser = p.ratings?.clutch ?? 0;
  }

  const hasBallClinic = getPerkTier(perks, 'ball-movement-clinic');
  const hasTwinTowers = getPerkTier(perks, 'twin-towers-tax') > 0 && evaluatePerkCondition('twin-towers-tax', players).active;
  const hasFiveOut = getPerkTier(perks, 'five-out-pace') > 0 && evaluatePerkCondition('five-out-pace', players).active;
  const hasWingSwitch = getPerkTier(perks, 'wing-switch-army') > 0 && evaluatePerkCondition('wing-switch-army', players).active;

  // Positive Combos
  if (spacers >= 5 || (spacers >= 4 && nonShooters === 0)) {
    const bonus = houseRuleId === 'pace-and-space' ? 2.4 : 1.5;
    userOvr += bonus;
    addFactor('5-Out spacing pulled defenders away from the lane.', bonus, 'positive');
  }
  if (wingStoppers >= 2 || (hasWingSwitch && wingStoppers >= 1)) {
    const bonus = houseRuleId === 'hand-checking' ? 1.5 : 1.2;
    userOvr += bonus;
    addFactor('Wing Clamps bothered their perimeter creators.', bonus, 'positive');
  }
  if (rimProtectors >= 1 && spacers >= 3) {
    userOvr += 1.1;
    addFactor('Inside-Out balance punished both the paint and the arc.', 1.1, 'positive');
  }
  if (playmakers >= 2 || (playmakers >= 1 && heliocentric <= 2 && spacers >= 3)) {
    const bonus = houseRuleId === 'superteam-tax' ? 1.7 : 1.0;
    userOvr += bonus;
    addFactor('Clean playmaking kept the ball humming.', bonus, 'positive');
  }

  // Anti-Synergy Traps
  if (heliocentric >= 3 && hasBallClinic === 0) {
    let pen = heliocentric >= 4 ? -3.0 : -2.0;
    if (houseRuleId === 'superteam-tax') pen -= 0.7;
    if (boss?.archetypeId === 'lockdown-factory') pen -= 1.2;
    userOvr += pen;
    addFactor('Too many ball-dominant stars fought over one basketball (Usage Clash).', pen, 'negative');
  }
  if (nonShooters >= 2) {
    let pen = nonShooters >= 3 ? -2.5 : -1.5;
    if (houseRuleId === 'pace-and-space') pen -= 0.7;
    userOvr += pen;
    addFactor('Multiple non-shooters clogged driving lanes (Clogged Paint).', pen, 'negative');
  }
  const bossHasInterior = (boss?.squad || []).some((bp) => {
    const t = getPlayerArchetype(bp).tags;
    return t.isRimProtector || (bp.ratings?.rebounding ?? 0) >= 88;
  });
  if (rimProtectors === 0 && !hasTwinTowers) {
    let pen = boss?.archetypeId === 'paint-bruisers' ? -2.8 : bossHasInterior ? -2.0 : -1.0;
    if (houseRuleId === 'physical-glass') pen -= 0.5;
    userOvr += pen;
    addFactor('Nobody anchored the rim against drives and boards (No Rim Anchor).', pen, 'negative');
  }
  if (playmakers === 0) {
    const pen = boss?.archetypeId === 'small-ball-chaos' ? -2.6 : -1.5;
    userOvr += pen;
    addFactor('Without a floor general, the half-court offense stalled.', pen, 'negative');
  }

  // 3. Continuity Stacks
  const maxStacks = getMaxContinuityStacks(perks);
  const perStack = getContinuityPerStack(perks);
  let contStacks = 0;
  for (const p of players) {
    contStacks += Math.min(maxStacks, Number(continuityMap?.[p.id] || 0));
  }
  if (contStacks > 0) {
    const cBonus = contStacks * perStack;
    userOvr += cBonus;
    addFactor(`Returning starters kept crisp chemistry (${contStacks} continuity ${contStacks === 1 ? 'stack' : 'stacks'}).`, cBonus, 'positive');
  }

  // 4. Dynasty Momentum (surplus past $25)
  const effMomentum = Math.min(MAX_MOMENTUM, Math.max(0, Number(momentum || 0)));
  if (effMomentum > 0) {
    userOvr += effMomentum;
    addFactor(`Dynasty momentum gave your squad a championship edge.`, effMomentum, 'positive');
  }

  // 5. House Rule Baseline Attribute Tilts
  if (houseRuleId === 'hand-checking') {
    const defEdge = (baseMetrics.defense - bossMetrics.defense) * 0.14;
    userOvr += defEdge;
    if (Math.abs(defEdge) >= 0.7) {
      addFactor(
        defEdge > 0 ? '90s hand-checking favored your tougher defense.' : '90s hand-checking let their defense bother your guards.',
        defEdge,
        defEdge > 0 ? 'positive' : 'negative'
      );
    }
  } else if (houseRuleId === 'physical-glass') {
    const rebEdge = (baseMetrics.rebounding - bossMetrics.rebounding) * 0.14;
    userOvr += rebEdge;
    if (Math.abs(rebEdge) >= 0.7) {
      addFactor(
        rebEdge > 0 ? 'Dominant rebounding won extra possessions.' : 'They beat you on the glass for second-chance looks.',
        rebEdge,
        rebEdge > 0 ? 'positive' : 'negative'
      );
    }
  }

  // 6. Perks
  const capTier = getPerkTier(perks, 'cap-spike');
  if (capTier >= 2) userOvr += 0.60;
  if (hasFiveOut) {
    const t = getPerkTier(perks, 'five-out-pace');
    const b = t >= 2 ? 2.35 : 1.5;
    userOvr += b;
    addFactor('Five-Out Pace opened wide-open lanes all night.', b, 'positive');
  }
  if (hasTwinTowers) {
    const t = getPerkTier(perks, 'twin-towers-tax');
    const b = t >= 2 ? 2.1 : 1.3;
    userOvr += b;
    addFactor('Twin Towers locked down the paint and offensive glass.', b, 'positive');
  }
  if (hasBallClinic > 0) {
    const b = hasBallClinic >= 2 ? 1.8 : 1.0;
    userOvr += b;
    addFactor('Ball Movement kept every possession connected.', b, 'positive');
  }
  if (hasWingSwitch) {
    const t = getPerkTier(perks, 'wing-switch-army');
    const b = t >= 2 ? 1.35 : 0.8;
    userOvr += b;
    bossOvr -= t >= 2 ? 0.65 : 0.35;
    addFactor('Long switching wings slowed their primary options.', b, 'positive');
  }
  const coreTier = getPerkTier(perks, 'dynasty-core');
  if (coreTier >= 2) userOvr += 0.7;
  const clutchTier = getPerkTier(perks, 'clutch-dna');
  if (clutchTier > 0) {
    if (gameNumber >= 5) {
      const b = clutchTier >= 2 ? 1.65 : 1.10;
      userOvr += b;
      addFactor('Clutch DNA came alive in the pivotal late games.', b, 'positive');
    } else if (clutchTier >= 2) {
      userOvr += 0.45;
    }
  }
  if (draftWireTier > 0) userOvr += draftWireTier >= 2 ? 1.2 : 0.62;
  const whistleTier = getPerkTier(perks, 'playoff-whistle');
  if (whistleTier > 0) {
    const b = (whistleTier >= 2 ? 1.25 : 0.72) + (slashers >= 1 || bigCount >= 2 ? (whistleTier >= 2 ? 0.45 : 0.25) : 0);
    userOvr += b;
    addFactor('Playoff Whistle got your stars to the free-throw line.', b, 'positive');
  }

  // 7. Coaching Scheme
  if (scheme?.id === 'seven-seconds') {
    const t = scheme.tier || 1;
    const offLift = (spacers >= 3 ? (t >= 2 ? 1.9 : 1.3) : (t >= 2 ? 1.2 : 0.7));
    const defDip = t >= 2 ? -0.45 : -0.65;
    userOvr += offLift + defDip;
  } else if (scheme?.id === 'grit-and-grind') {
    const t = scheme.tier || 1;
    const defLift = t >= 2 ? 1.75 : 1.15;
    const offDip = t >= 2 ? -0.35 : -0.5;
    userOvr += defLift + offDip;
    varianceMult *= t >= 2 ? 0.68 : 0.78;
  } else if (scheme?.id === 'switch-iso') {
    const t = scheme.tier || 1;
    const isoLift = (topCloser >= 90 ? (t >= 2 ? 1.85 : 1.25) : (t >= 2 ? 1.2 : 0.75));
    const obDip = t >= 2 ? -0.2 : -0.35;
    userOvr += isoLift + obDip;
  }

  // 8. Boss Archetype Rules & Counter Checks
  const arch = boss?.archetypeId;
  if (arch === 'paint-bruisers') {
    if (rimProtectors >= 1 && (spacers >= 4 || adjustment === 'push-pace')) {
      bossOvr -= 0.75;
    }
    if (spacers >= 4 && !hasFiveOut) {
      bossOvr -= 0.5;
    }
  } else if (arch === 'splash-dynasty') {
    const cooledByAdj = gameNumber >= 3 && adjustment === 'chase-off-arc';
    const cooled = wingStoppers >= 2 || scheme?.id === 'grit-and-grind' || hasWingSwitch || cooledByAdj;
    if (!cooled) {
      if (scheme?.id === 'switch-iso') {
        bossOvr += 0.65;
        addFactor('Switching slowed their shooters some, though they still found tough threes.', -0.65, 'negative');
      } else {
        bossOvr += 1.35;
        addFactor('Splash Dynasty caught fire from deep without enough wing closeouts.', -1.35, 'negative');
      }
    } else {
      bossOvr -= 0.45;
      addFactor(
        cooledByAdj
          ? 'Chasing shooters off the arc cooled their three-point barrage.'
          : 'Your perimeter defense ran shooters off the three-point line.',
        0.45,
        'positive'
      );
    }
  } else if (arch === 'iso-superteam') {
    if (gameNumber >= 5) {
      const cooled = adjustment === 'double-star' || lockdownWings >= 1;
      if (!cooled) {
        bossOvr += 1.55;
        addFactor('Their star closer took over late-game possessions.', -1.55, 'negative');
      } else {
        bossOvr -= 0.5;
        addFactor('You forced the ball out of their closer’s hands late.', 0.5, 'positive');
      }
    }
  } else if (arch === 'lockdown-factory') {
    if (hasBallClinic >= 2 || playmakers >= 2) {
      bossOvr -= 0.9;
      addFactor('Smart ball movement solved their half-court defense.', 0.9, 'positive');
    }
  } else if (arch === 'small-ball-chaos') {
    if (rimProtectors >= 1 && adjustment === 'crash-glass') {
      bossOvr -= 0.95;
      addFactor('Dominating the offensive glass broke their press.', 0.95, 'positive');
    }
  }

  // 9. Mid-Series Coaching Adjustment (Games 3-7)
  if (gameNumber >= 3 && adjustment) {
    if (adjustment === 'double-star') {
      let gain = arch === 'iso-superteam' ? 1.85 : 0.75;
      let risk = arch === 'splash-dynasty' ? -1.95 : -0.7;
      userOvr += gain + risk;
      addFactor(
        arch === 'splash-dynasty'
          ? 'Doubling the star left Splash Dynasty shooters wide open.'
          : 'Doubling the star slowed their top scorer.',
        gain + risk,
        gain + risk >= 0 ? 'positive' : 'negative'
      );
    } else if (adjustment === 'chase-off-arc') {
      const gain = arch === 'splash-dynasty' ? 1.55 : 0.65;
      const risk = arch === 'paint-bruisers' ? -1.65 : arch === 'iso-superteam' ? -0.95 : -0.65;
      userOvr += gain + risk;
      addFactor(
        gain + risk >= 0
          ? 'Hard closeouts ran shooters off the three-point line.'
          : 'Overplaying the arc opened driving lanes to the rim.',
        gain + risk,
        gain + risk >= 0 ? 'positive' : 'negative'
      );
    } else if (adjustment === 'crash-glass') {
      let gain = (arch === 'small-ball-chaos' ? 1.9 : rimProtectors === 0 ? 1.45 : 0.85);
      if (houseRuleId === 'physical-glass') gain += 0.45;
      let risk = arch === 'small-ball-chaos' ? -0.45 : arch === 'splash-dynasty' ? -1.2 : -0.6;
      userOvr += gain + risk;
      addFactor(
        gain + risk >= 0 ? 'Crashing the glass created extra second-chance buckets.' : 'Crashing the glass gave up transition looks.',
        gain + risk,
        gain + risk >= 0 ? 'positive' : 'negative'
      );
    } else if (adjustment === 'push-pace') {
      let gain = arch === 'paint-bruisers' ? 1.95 : arch === 'lockdown-factory' ? 1.2 : 0.75;
      let risk = arch === 'splash-dynasty' ? -1.4 : arch === 'small-ball-chaos' ? -1.25 : -0.65;
      userOvr += gain + risk;
      addFactor(
        gain + risk >= 0 ? 'Pushing the pace wore down their half-court defense.' : 'Up-tempo play fed their fast-break scoring.',
        gain + risk,
        gain + risk >= 0 ? 'positive' : 'negative'
      );
    } else if (adjustment === 'attack-weak-link') {
      const weakDef = boss?.weakDefenderRating ?? 80;
      const bossHasRimWall = (boss?.squad || []).some((bp) => getPlayerArchetype(bp).tags.isRimProtector && (bp.ratings?.defense ?? 0) >= 89);
      let gain = weakDef <= 77 ? 1.85 : weakDef <= 81 ? 1.15 : 0.65;
      let risk = bossHasRimWall ? -1.65 : arch === 'lockdown-factory' ? -1.35 : -0.55;
      userOvr += gain + risk;
      addFactor(
        gain + risk >= 0 ? `Hunting ${boss?.weakDefenderName || 'their weak defender'} created easy points.` : 'Rim protection punished aggressive mismatch hunting.',
        gain + risk,
        gain + risk >= 0 ? 'positive' : 'negative'
      );
    } else if (adjustment === 'stay-course') {
      userOvr += 0.55;
    }
  }

  // 10. Clutch Call (Games 6-7)
  if (gameNumber >= 6 && clutchCall) {
    const clutchMult = houseRuleId === 'clutch-playoffs' ? 1.3 : 1.0;
    let delta = 0;
    if (clutchCall === 'feed-closer') {
      delta = (topCloser >= 92 ? 1.35 : topCloser >= 86 ? 0.5 : -0.6) * clutchMult;
    } else if (clutchCall === 'lockdown-stop') {
      const defAvg = baseMetrics.defense;
      delta = (defAvg >= 86 ? 1.35 : defAvg >= 81 ? 0.5 : -0.6) * clutchMult;
    } else if (clutchCall === 'trust-system') {
      const hasFlow = playmakers >= 1 && heliocentric < 3 && nonShooters < 2;
      delta = (hasFlow ? 1.25 : 0.2) * clutchMult;
    }
    userOvr += delta;
    addFactor(
      delta >= 0 ? 'Your clutch call delivered in crunch time.' : 'The crunch-time gamble missed its mark.',
      delta,
      delta >= 0 ? 'positive' : 'negative'
    );
  }

  // Sort factors by impact magnitude
  diagnosticFactors.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));

  return {
    userOvr,
    bossOvr,
    userOff: baseMetrics.offense,
    userDef: baseMetrics.defense,
    userClutch: baseMetrics.clutch,
    bossOff: bossMetrics.offense + Number(boss?.boost || 0),
    bossDef: bossMetrics.defense + Number(boss?.boost || 0),
    bossClutch: bossMetrics.clutch + Number(boss?.boost || 0),
    varianceMult,
    diagnosticFactors,
    trapsTriggered: {
      usageClash: heliocentric >= 3 && hasBallClinic === 0,
      cloggedPaint: nonShooters >= 2,
      noRimAnchor: rimProtectors === 0 && !hasTwinTowers,
      noFloorGeneral: playmakers === 0,
    },
  };
}

// ======================== BEAT-BY-BEAT SERIES SIM ========================

function simSingleDynastyGame(evalResult, gameNum, rng, houseRuleId) {
  const diff = evalResult.userOvr - evalResult.bossOvr;
  const spread = (houseRuleId === 'clutch-playoffs' && gameNum >= 5 ? 16 : 20) * evalResult.varianceMult;
  const baseU = 108 + (evalResult.userOff - 84) * 0.45 - (evalResult.bossDef - 82) * 0.25 + diff * 1.15;
  const baseB = 108 + (evalResult.bossOff - 84) * 0.45 - (evalResult.userDef - 82) * 0.25 - diff * 1.15;

  let userScore = Math.round(baseU + (rng() - 0.5) * spread);
  let bossScore = Math.round(baseB + (rng() - 0.5) * spread);
  let ot = false;

  if (userScore === bossScore) {
    ot = true;
    const clutchEdge = (evalResult.userClutch - evalResult.bossClutch) * 0.22 + diff * 0.4 + (rng() - 0.5) * 6;
    if (clutchEdge >= 0) userScore += 4;
    else bossScore += 4;
  }

  const userWon = userScore > bossScore;
  const margin = Math.abs(userScore - bossScore);
  return {
    game: gameNum,
    userScore,
    bossScore,
    userWon,
    ot,
    highlight: `${userWon ? 'Win' : 'Loss'} by ${margin}${ot ? ' (OT)' : ''}`,
  };
}

function buildDiagnosticText(evalResult, boss, userWins, bossWins) {
  const lead =
    userWins === 2 ? `You jumped ahead 2–0 on ${boss.name}. ` :
    bossWins === 2 ? `${boss.name} took the first two games. ` :
    `Deadlocked 1–1 after two games with ${boss.name}. `;

  const topNeg = evalResult.diagnosticFactors.find((f) => f.tone === 'negative');
  const topPos = evalResult.diagnosticFactors.find((f) => f.tone === 'positive');

  if (bossWins > userWins && topNeg) return `${lead}${topNeg.text}`;
  if (userWins > bossWins && topPos) return `${lead}${topPos.text}`;
  if (topNeg && topPos) return `${lead}${topNeg.text} ${topPos.text}`;
  if (topNeg) return `${lead}${topNeg.text}`;
  if (topPos) return `${lead}${topPos.text}`;
  return `${lead}Both rosters traded punches — pick your adjustment for Games 3–5.`;
}

export function simulateSeriesBeat1(params, rng) {
  const ev = evaluateDynastyMatchup({ ...params, adjustment: null, clutchCall: null, gameNumber: 1 });
  const g1 = simSingleDynastyGame(ev, 1, rng, params.houseRuleId);
  const g2 = simSingleDynastyGame(ev, 2, rng, params.houseRuleId);
  const games = [g1, g2];
  const userWins = games.filter((g) => g.userWon).length;
  const bossWins = 2 - userWins;
  const diagnostic = buildDiagnosticText(ev, params.boss, userWins, bossWins);
  const diagnosticTags = ev.diagnosticFactors.slice(0, 3).map((f) => ({
    text: f.text,
    tone: f.tone,
  }));

  return {
    round: params.boss.round,
    stage: params.boss.stage,
    bossName: params.boss.name,
    archetypeId: params.boss.archetypeId,
    games,
    userWins,
    bossWins,
    diagnostic,
    diagnosticTags,
    adjustment: null,
    clutchCall: null,
    status: 'adjustment',
    won: null,
    seriesScore: `${userWins}-${bossWins}`,
  };
}

export function buildSeriesBoxScore(slottedPlayers, bossSquad, games, won) {
  const safeGames = Array.isArray(games) && games.length > 0 ? games : [{ game: 1, userScore: 108, bossScore: 104, userWon: true }];
  const gCount = safeGames.length;
  const userAvgPts = Number((safeGames.reduce((s, g) => s + (g.userScore || 0), 0) / gCount).toFixed(1));
  const bossAvgPts = Number((safeGames.reduce((s, g) => s + (g.bossScore || 0), 0) / gCount).toFixed(1));
  const sig = safeGames.map((g) => `${g.game}:${g.userScore}-${g.bossScore}`).join('|');
  const rng = createSeededRng(`hoopduel:dynasty:v2:box:${sig}`);

  const buildTeamRows = (players, targetAvgPts, slots, isWinner) => {
    const valid = (players || []).filter(Boolean).slice(0, 5);
    if (valid.length === 0) return [];
    const weights = valid.map((p) => {
      const base = Math.max(6, Number(p.stats?.ppg ?? 14));
      const offBoost = ((p.ratings?.offense ?? 82) - 80) * 0.14;
      const jitter = 0.88 + rng() * 0.26;
      return Math.max(4, (base + offBoost) * jitter);
    });
    const wSum = weights.reduce((s, w) => s + w, 0) || 1;
    const rawRows = valid.map((p, idx) => {
      const ppg = Number(((weights[idx] / wSum) * targetAvgPts).toFixed(1));
      const baseRpg = Math.max(2.0, Number(p.stats?.rpg ?? 4.5));
      const baseApg = Math.max(0.8, Number(p.stats?.apg ?? 2.8));
      const rpg = Number((baseRpg * (0.88 + rng() * 0.26)).toFixed(1));
      const apg = Number((baseApg * (0.86 + rng() * 0.28)).toFixed(1));
      const defNorm = ((p.ratings?.defense ?? 80) - 75) / 25;
      const spg = Number(Math.max(0.3, (0.8 + defNorm * 0.9) * (0.75 + rng() * 0.5)).toFixed(1));
      const isBig = p.primaryPos === 'C' || p.primaryPos === 'PF';
      const bpg = Number(Math.max(0.1, ((isBig ? 1.45 : 0.45) + defNorm * 0.55) * (0.7 + rng() * 0.55)).toFixed(1));
      const baseFg = isBig ? 52.5 : 46.2;
      const fgOff = ((p.ratings?.offense ?? 82) - 82) * 0.22 + (isWinner ? 1.8 : -1.5) + (rng() * 5.6 - 2.8);
      const fgPct = Number(Math.max(38.0, Math.min(67.5, baseFg + fgOff)).toFixed(1));

      return {
        id: p.id,
        nbaId: p.nbaId ?? null,
        name: p.name,
        team: p.team || '',
        teamColor: p.teamColor || '#334155',
        secondaryColor: p.secondaryColor || '#E5A93C',
        jersey: p.jersey || '',
        slot: slots[idx] || p.slotPos || p.primaryPos || '',
        ppg,
        rpg,
        apg,
        spg,
        bpg,
        fgPct,
      };
    });

    // Reconcile top scorer by tiny rounding delta so sum(ppg) === targetAvgPts
    const ppgSum = rawRows.reduce((s, r) => s + r.ppg, 0);
    const diff = Number((targetAvgPts - ppgSum).toFixed(1));
    if (Math.abs(diff) > 0 && rawRows.length > 0) {
      let topIdx = 0;
      for (let i = 1; i < rawRows.length; i++) {
        if (rawRows[i].ppg > rawRows[topIdx].ppg) topIdx = i;
      }
      rawRows[topIdx].ppg = Number(Math.max(0, rawRows[topIdx].ppg + diff).toFixed(1));
    }

    return rawRows;
  };

  const userRows = buildTeamRows(slottedPlayers, userAvgPts, DYNASTY_SLOTS, Boolean(won));
  const bossRows = buildTeamRows(bossSquad, bossAvgPts, BOARD_POS_COLS, !won);
  const winRows = won ? userRows : bossRows;
  const mvpRow = [...winRows].sort(
    (a, b) => (b.ppg + b.rpg * 0.8 + b.apg * 1.2) - (a.ppg + a.rpg * 0.8 + a.apg * 1.2)
  )[0] || null;

  return {
    gamesPlayed: gCount,
    userAvgPts,
    bossAvgPts,
    userRows,
    bossRows,
    mvp: mvpRow
      ? {
          ...mvpRow,
          isUserTeam: Boolean(won),
          statLine: `${mvpRow.ppg.toFixed(1)} PPG · ${mvpRow.rpg.toFixed(1)} RPG · ${mvpRow.apg.toFixed(1)} APG · ${mvpRow.fgPct.toFixed(1)}% FG`,
        }
      : null,
  };
}

export function simulateSeriesBeat2(beat1State, params, adjustmentId, rng) {
  const adj = ADJ_IDS.has(adjustmentId) ? adjustmentId : 'stay-course';
  const games = [...beat1State.games];
  let userWins = beat1State.userWins;
  let bossWins = beat1State.bossWins;

  // Play Games 3, 4, 5 (and Game 6 automatically if up 3-2 so a 4-2 win finishes cleanly!)
  for (let g = 3; g <= 5 && userWins < 4 && bossWins < 4; g++) {
    const ev = evaluateDynastyMatchup({ ...params, adjustment: adj, clutchCall: null, gameNumber: g });
    const res = simSingleDynastyGame(ev, g, rng, params.houseRuleId);
    games.push(res);
    if (res.userWon) userWins += 1;
    else bossWins += 1;
  }

  if (userWins === 3 && bossWins === 2) {
    // Up 3-2: resolve G6 without forcing an unnecessary elimination call
    const ev6 = evaluateDynastyMatchup({ ...params, adjustment: adj, clutchCall: null, gameNumber: 6 });
    const g6 = simSingleDynastyGame(ev6, 6, rng, params.houseRuleId);
    games.push(g6);
    if (g6.userWon) userWins += 1;
    else bossWins += 1;
  }

  if (userWins === 4 || bossWins === 4) {
    const won = userWins === 4;
    return {
      ...beat1State,
      games,
      userWins,
      bossWins,
      adjustment: adj,
      status: 'finished',
      won,
      seriesScore: `${userWins}-${bossWins}`,
      seriesBox: buildSeriesBoxScore(params.slottedPlayers, params.boss?.squad, games, won),
    };
  }

  // Either 2-3 (facing elimination in Game 6) or 3-3 (winner-take-all Game 7)
  const clutchContext = games.length >= 6 ? 'game7' : 'elimination';
  return {
    ...beat1State,
    games,
    userWins,
    bossWins,
    adjustment: adj,
    clutchContext,
    status: 'clutch',
    won: null,
    seriesScore: `${userWins}-${bossWins}`,
  };
}

export function simulateSeriesBeat3(beat2State, params, clutchCallId, rng) {
  const call = CLUTCH_IDS.has(clutchCallId) ? clutchCallId : 'trust-system';
  const games = [...beat2State.games];
  let userWins = beat2State.userWins;
  let bossWins = beat2State.bossWins;

  for (let g = games.length + 1; g <= 7 && userWins < 4 && bossWins < 4; g++) {
    const ev = evaluateDynastyMatchup({ ...params, adjustment: beat2State.adjustment, clutchCall: call, gameNumber: g });
    const res = simSingleDynastyGame(ev, g, rng, params.houseRuleId);
    games.push(res);
    if (res.userWon) userWins += 1;
    else bossWins += 1;
  }

  const won = userWins === 4;
  return {
    ...beat2State,
    games,
    userWins,
    bossWins,
    clutchCall: call,
    status: 'finished',
    won,
    seriesScore: `${userWins}-${bossWins}`,
    seriesBox: buildSeriesBoxScore(params.slottedPlayers, params.boss?.squad, games, won),
  };
}

// ======================== SPOILER-FREE SHARE TEXT ========================

export function buildDynastyV2ShareText({
  mode = 'daily',
  challengeNum = getDailyChallengeNumber(),
  rings = 0,
  furthestRound = 1,
  stageLabel = null,
  totalWins = 0,
  totalLosses = 0,
  roundResults = [],
  perks = [],
  scheme = null,
  houseRule = null,
  challengeUrl = '',
}) {
  const header = mode === 'daily'
    ? `HOOPDUEL $15 DYNASTY #${challengeNum}`
    : 'HOOPDUEL $15 DYNASTY (RANDOM)';
  const ruleLine = houseRule?.name ? `Rule: ${houseRule.name}` : null;

  const act1 = roundResults.filter((r) => r.round <= 4).map((r) => {
    const icon = r.won ? (r.round === 4 ? '🏆' : '🟩') : '🟥';
    return `${icon}${r.userWins}-${r.bossWins}`;
  }).join(' ');
  const act2 = roundResults.filter((r) => r.round >= 5).map((r) => {
    const icon = r.won ? '👑' : '🟥';
    return `${icon}${r.userWins}-${r.bossWins}`;
  }).join(' ');

  const perkIcons = [
    ...(perks || []).map((p) => {
      const m = getModifierMeta(p.id);
      return m ? `${m.icon}${p.tier >= 2 ? '²' : ''}` : '';
    }),
    scheme ? `${getModifierMeta(scheme.id)?.icon || ''}${scheme.tier >= 2 ? '²' : ''}` : '',
  ].filter(Boolean).join(' ');

  const stage = stageLabel || getStageReachedLabel(furthestRound);
  const headline = rings > 0
    ? `🏆 ${rings} ${rings === 1 ? 'Ring' : 'Rings'} · R${furthestRound} · ${totalWins}–${totalLosses}`
    : `${stage} · ${totalWins}–${totalLosses}`;

  return [
    header,
    ruleLine,
    headline,
    act1 ? `Act I:  ${act1}` : null,
    act2 ? `Defend: ${act2}` : null,
    perkIcons ? `Build:  ${perkIcons}` : null,
    challengeUrl || 'Play at HoopDuel',
  ].filter(Boolean).join('\n');
}
