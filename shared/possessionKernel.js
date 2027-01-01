// Unified Pure-JS Deterministic Possession Kernel (Browser & Node Parity)
// Implements the blueprint from docs/simulation-engine-research.md:
//   - sfc32 PRNG (deterministic, zero Node-only imports)
//   - Log-odds shooting + single softmax shot-zone draw
//   - Zero-centered defense (0.50 = NBA average -> 0.0 log-odds penalty)
//   - Initiation -> Creation -> Finishing (causal passing & assists)
//   - Portability-aware Usage Clash + diminishing usage-efficiency curve
//   - Nonlinear spacing/gravity curve + actual off-ball helper selection
//   - Coherent shot/block/foul/and-one partition (no block double-counting)
//   - Final-FT-only live rebounds + multi-ORB continuations
//   - Mechanical hooks for all 5 offensive flaws + Drop / Switch / Blitz coverages

import { getSimProfile } from './simProfiles.js';

export const KERNEL_VERSION = 'hd-kernel-v1';

export const clamp = (n, lo, hi) => (n < lo ? lo : n > hi ? hi : n);
export const finite = (n, fb = 0) => (Number.isFinite(n) ? n : fb);

export function logit(p) {
  const c = clamp(finite(p, 0.5), 0.002, 0.998);
  return Math.log(c / (1 - c));
}

export function sigmoid(x) {
  if (!Number.isFinite(x)) return 0.5;
  if (x >= 18) return 1;
  if (x <= -18) return 0;
  return 1 / (1 + Math.exp(-x));
}

export function softmaxProbs(scores) {
  let max = -Infinity;
  for (let i = 0; i < scores.length; i++) {
    const v = finite(scores[i], 0);
    if (v > max) max = v;
  }
  const exps = new Array(scores.length);
  let sum = 0;
  for (let i = 0; i < scores.length; i++) {
    const e = Math.exp(clamp(finite(scores[i], 0) - max, -30, 0));
    exps[i] = e;
    sum += e;
  }
  const inv = sum > 0 ? 1 / sum : 1 / Math.max(1, scores.length);
  for (let i = 0; i < exps.length; i++) exps[i] *= inv;
  return exps;
}

export function pickIndex(probs, u) {
  let acc = 0;
  for (let i = 0; i < probs.length - 1; i++) {
    acc += probs[i];
    if (u < acc) return i;
  }
  return Math.max(0, probs.length - 1);
}

// Deterministic 128-bit string hash -> 4 uint32 seeds for sfc32
export function hashSeed(str) {
  const s = String(str || 'hoopduel');
  let h1 = 0xdeadbeef ^ s.length;
  let h2 = 0x41c6ce57 ^ s.length;
  let h3 = 0x9e3779b9 ^ s.length;
  let h4 = 0x85ebca6b ^ s.length;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
    h3 = Math.imul(h3 ^ ch, 2246822507);
    h4 = Math.imul(h4 ^ ch, 3266489909);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  h3 = Math.imul(h3 ^ (h3 >>> 16), 2246822507) ^ Math.imul(h4 ^ (h4 >>> 13), 3266489909);
  h4 = Math.imul(h4 ^ (h4 >>> 16), 2246822507) ^ Math.imul(h3 ^ (h3 >>> 13), 3266489909);
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

export function createSfc32(seedInput) {
  let [a, b, c, d] = Array.isArray(seedInput) ? seedInput : hashSeed(seedInput);
  return () => {
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    let t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    t = (t + d) | 0;
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
}

// Piecewise nonlinear spacing curve (docs/simulation-engine-research.md §4.2)
// Indexed by effective non-shooters N_eff in [0..5]
const SPACING_KNOTS = [
  { extraHelp: -0.04, rimFg: 0.015, rimShare: 0.02, tov: -0.005 }, // 0 non-shooters
  { extraHelp: 0.00,  rimFg: 0.000, rimShare: 0.00, tov: 0.000  }, // 1 non-shooter
  { extraHelp: 0.12,  rimFg: -0.040, rimShare: -0.05, tov: 0.012 }, // 2 non-shooters
  { extraHelp: 0.23,  rimFg: -0.080, rimShare: -0.09, tov: 0.027 }, // 3 non-shooters
  { extraHelp: 0.31,  rimFg: -0.120, rimShare: -0.13, tov: 0.045 }, // 4 non-shooters
  { extraHelp: 0.36,  rimFg: -0.150, rimShare: -0.16, tov: 0.060 }, // 5 non-shooters
];

export function interpolateSpacingCurve(nEff) {
  const x = clamp(finite(nEff, 1), 0, 5);
  const lo = Math.floor(x);
  const hi = Math.min(5, lo + 1);
  const t = x - lo;
  const a = SPACING_KNOTS[lo];
  const b = SPACING_KNOTS[hi];
  return {
    nEff: x,
    extraHelp: a.extraHelp + (b.extraHelp - a.extraHelp) * t,
    rimFg: a.rimFg + (b.rimFg - a.rimFg) * t,
    rimShare: a.rimShare + (b.rimShare - a.rimShare) * t,
    tov: a.tov + (b.tov - a.tov) * t,
  };
}

// Convert any player object/profile to a guaranteed-finite normalized runtime vector
export function normalizeSimPlayer(player, extra = {}) {
  const base = player && player.rimPct != null && player.threeShare != null
    ? player
    : (getSimProfile(player) || {});
  const posGroup = base.posGroup || 'F';
  const rimShare = clamp(finite(base.rimShare, posGroup === 'C' ? 0.56 : 0.30), 0.05, 0.85);
  const threeShare = clamp(finite(base.threeShare, posGroup === 'C' ? 0.06 : 0.34), 0.005, Math.min(0.76, 0.96 - rimShare));
  const midShare = Math.max(0.03, 1 - rimShare - threeShare);
  const flaws = Array.isArray(base.flaws) ? base.flaws : [];
  return {
    id: String(player?.id || base.id || 'unknown'),
    nbaId: Number(player?.nbaId || base.nbaId || 0),
    name: String(player?.name || base.name || 'Player'),
    pos: String(base.pos || player?.primaryPos || 'SF'),
    posGroup,
    eligibleGroups: Array.isArray(base.eligibleGroups) && base.eligibleGroups.length ? base.eligibleGroups : [posGroup],
    heightIn: clamp(finite(base.heightIn, posGroup === 'G' ? 75 : posGroup === 'C' ? 83 : 80), 66, 92),
    underdogTier: Number(base.underdogTier || 70),
    flaws,
    primaryFlaw: base.primaryFlaw || null,
    primaryStrength: base.primaryStrength || 'Role player',
    isReplacement: Boolean(extra.isReplacement || player?.isReplacement),
    isSixthMan: Boolean(extra.isSixthMan || player?.isSixthMan),
    // Finite physical wear (defaults 0 so replacement bench can NEVER produce NaN!)
    fatigue: clamp(finite(extra.fatigue ?? player?.fatigue, 0), 0, 8),
    foulWear: clamp(finite(extra.foulWear ?? player?.foulWear, 0), 0, 5),
    // Skill vector
    usage: clamp(finite(base.usage, 0.19), 0.10, 0.42),
    naturalMinutes: clamp(finite(base.naturalMinutes, 24), 10, 40),
    initiation: clamp(finite(base.initiation, 0.45), 0.08, 0.98),
    creation: clamp(finite(base.creation, 0.45), 0.08, 0.98),
    ballSecurity: clamp(finite(base.ballSecurity, 0.58), 0.10, 0.96),
    passing: clamp(finite(base.passing, 0.45), 0.08, 0.98),
    offBall: clamp(finite(base.offBall, 0.50), 0.10, 0.98),
    rimPressure: clamp(finite(base.rimPressure, 0.42), 0.08, 0.98),
    tunnelVision: clamp(finite(base.tunnelVision, 0.18), 0.0, 0.95),
    rimShare,
    midShare,
    threeShare,
    rimPct: clamp(finite(base.rimPct, 0.65), 0.46, 0.84),
    midPct: clamp(finite(base.midPct, 0.415), 0.28, 0.58),
    threePct: clamp(finite(base.threePct, 0.355), 0.16, 0.49),
    ftPctSim: clamp(finite(base.ftPctSim, 0.76), 0.38, 0.95),
    freeThrowPercent: base.freeThrowPercent ?? null,
    foulDrawRate: clamp(finite(base.foulDrawRate, 0.115), 0.04, 0.36),
    turnoverRate: clamp(finite(base.turnoverRate, 0.125), 0.05, 0.25),
    gravity: clamp(finite(base.gravity, 0.48), 0.05, 0.99),
    interiorGravity: clamp(finite(base.interiorGravity, 0.40), 0.08, 0.99),
    pullup: clamp(finite(base.pullup, 0.45), 0.08, 0.98),
    catchShoot: clamp(finite(base.catchShoot, 0.48), 0.08, 0.98),
    screenQuality: clamp(finite(base.screenQuality, 0.48), 0.12, 0.98),
    shortRoll: clamp(finite(base.shortRoll, 0.42), 0.10, 0.96),
    cutting: clamp(finite(base.cutting, 0.48), 0.12, 0.96),
    offensiveRebound: clamp(finite(base.offensiveRebound, 0.35), 0.08, 0.98),
    defensiveRebound: clamp(finite(base.defensiveRebound, 0.45), 0.10, 0.98),
    perimeterDefense: clamp(finite(base.perimeterDefense, 0.50), 0.12, 0.99),
    interiorDefense: clamp(finite(base.interiorDefense, 0.50), 0.12, 0.99),
    helpDefense: clamp(finite(base.helpDefense, 0.50), 0.12, 0.98),
    switchDefense: clamp(finite(base.switchDefense, 0.50), 0.12, 0.98),
    screenNavigation: clamp(finite(base.screenNavigation, 0.50), 0.12, 0.96),
    stealRate: clamp(finite(base.stealRate, 0.014), 0.004, 0.042),
    blockRate: clamp(finite(base.blockRate, 0.014), 0.001, 0.095),
    foulRate: clamp(finite(base.foulRate, 0.030), 0.012, 0.065),
    hasFlawNonShooter: flaws.includes('Non-shooter'),
    hasFlawCantCreate: flaws.includes("Can't create"),
    hasFlawTunnelVision: flaws.includes('Tunnel vision'),
    hasFlawNoRimPressure: flaws.includes('No rim pressure'),
    hasFlawShakyFT: flaws.includes('Shaky FT%'),
  };
}

export function makeReplacementPlayer(slotIdx = 0) {
  const specs = [
    { id: '__rep_pg', name: 'Bench Guard', pos: 'PG', posGroup: 'G', heightIn: 74, threeShare: 0.36, rimShare: 0.30, gravity: 0.50, passing: 0.46, creation: 0.34, perimeterDefense: 0.42, interiorDefense: 0.30, offensiveRebound: 0.16, defensiveRebound: 0.28 },
    { id: '__rep_sg', name: 'Bench Wing', pos: 'SG', posGroup: 'G', heightIn: 77, threeShare: 0.40, rimShare: 0.28, gravity: 0.52, passing: 0.34, creation: 0.30, perimeterDefense: 0.44, interiorDefense: 0.34, offensiveRebound: 0.18, defensiveRebound: 0.32 },
    { id: '__rep_sf', name: 'Bench Forward', pos: 'SF', posGroup: 'F', heightIn: 79, threeShare: 0.36, rimShare: 0.32, gravity: 0.48, passing: 0.32, creation: 0.28, perimeterDefense: 0.45, interiorDefense: 0.40, offensiveRebound: 0.24, defensiveRebound: 0.38 },
    { id: '__rep_pf', name: 'Bench Big', pos: 'PF', posGroup: 'F', heightIn: 81, threeShare: 0.26, rimShare: 0.42, gravity: 0.38, passing: 0.28, creation: 0.26, perimeterDefense: 0.38, interiorDefense: 0.46, offensiveRebound: 0.36, defensiveRebound: 0.50 },
    { id: '__rep_c', name: 'Bench Center', pos: 'C', posGroup: 'C', heightIn: 83, threeShare: 0.08, rimShare: 0.58, gravity: 0.20, passing: 0.26, creation: 0.22, perimeterDefense: 0.30, interiorDefense: 0.52, offensiveRebound: 0.48, defensiveRebound: 0.60 },
  ];
  const sp = specs[slotIdx % specs.length];
  return normalizeSimPlayer({
    ...sp,
    eligibleGroups: [sp.posGroup],
    usage: 0.155,
    naturalMinutes: 14,
    initiation: sp.posGroup === 'G' ? 0.38 : 0.24,
    ballSecurity: 0.50,
    offBall: 0.50,
    rimPressure: sp.posGroup === 'C' ? 0.44 : 0.28,
    tunnelVision: 0.12,
    rimPct: sp.posGroup === 'C' ? 0.61 : 0.57,
    midPct: 0.375,
    threePct: sp.posGroup === 'C' ? 0.28 : 0.335,
    ftPctSim: 0.74,
    foulDrawRate: 0.095,
    turnoverRate: 0.138,
    interiorGravity: sp.posGroup === 'C' ? 0.48 : 0.28,
    pullup: 0.30,
    catchShoot: sp.posGroup === 'C' ? 0.24 : 0.46,
    screenQuality: sp.posGroup === 'C' ? 0.62 : 0.40,
    shortRoll: 0.34,
    cutting: 0.42,
    helpDefense: 0.40,
    switchDefense: sp.posGroup === 'F' ? 0.44 : 0.36,
    screenNavigation: sp.posGroup === 'G' ? 0.42 : 0.32,
    stealRate: 0.012,
    blockRate: sp.posGroup === 'C' ? 0.022 : 0.006,
    foulRate: 0.032,
    flaws: sp.posGroup === 'C' ? ['Non-shooter', "Can't create"] : ["Can't create"],
    primaryFlaw: sp.posGroup === 'C' ? 'Non-shooter' : "Can't create",
    primaryStrength: 'Spot-up spacing',
  }, { isReplacement: true, fatigue: 0, foulWear: 0 });
}

// Compute usage efficiency adjustment (docs/simulation-engine-research.md §3.3)
export function usageEfficiencyDeltaTS(currentWorkload, sustainableWorkload, creationSkill) {
  const x = Math.max(0, finite(currentWorkload, 0.20) - finite(sustainableWorkload, 0.20));
  if (x <= 0) return 0;
  const c = clamp(finite(creationSkill, 0.5), 0, 1);
  return -Math.min(0.12, (0.45 - 0.30 * c) * x + (1.2 - 0.7 * c) * x * x);
}

// Compile a 5-player on-court lineup context (precomputed once per stint)
export function compileLineupContext(playersInput, opts = {}) {
  const coverage = opts.coverage === 'drop' || opts.coverage === 'blitz' || opts.coverage === 'switch'
    ? opts.coverage
    : 'switch';
  const five = playersInput.slice(0, 5).map((p) => normalizeSimPlayer(p));
  while (five.length < 5) five.push(makeReplacementPlayer(five.length));

  // Canonical sort key for order-invariant chemistry math
  let nEff = 0;
  let bSum = 0;
  let sumInit = 0;
  let sumOreb = 0;
  let sumDreb = 0;
  let sumHeight = 0;
  let sumRimDef = 0;
  let sumPerimDef = 0;
  let sumHelpDef = 0;
  let sumSwitchDef = 0;
  let sumSteal = 0;
  let sumBlock = 0;
  let sumFoul = 0;
  let maxRimDef = 0;
  let maxRimOff = 0;
  let totalUsg = 0;

  const initWeights = new Array(5);
  const finishWeights = new Array(5);

  for (let i = 0; i < 5; i++) {
    const p = five[i];
    const sag = clamp((0.55 - p.gravity) / 0.40, 0, 1);
    nEff += sag;

    const d_i = clamp((p.usage - 0.22) / 0.13, 0, 1);
    bSum += d_i * (1 - p.offBall);

    const h_i = 0.40 * p.creation + 0.30 * p.passing + 0.20 * p.ballSecurity + 0.10 * p.rimPressure;
    const roleBias = opts.primaryId === p.id ? 0.35 : opts.secondaryId === p.id ? 0.14 : 0;
    initWeights[i] = 3.0 * h_i + roleBias;
    finishWeights[i] = 4.2 * p.usage + roleBias * 0.55;

    sumInit += h_i;
    sumOreb += p.offensiveRebound;
    sumDreb += p.defensiveRebound;
    sumHeight += p.heightIn;
    sumRimDef += p.interiorDefense;
    sumPerimDef += p.perimeterDefense;
    sumHelpDef += p.helpDefense;
    sumSwitchDef += p.switchDefense;
    sumSteal += p.stealRate;
    sumBlock += p.blockRate;
    sumFoul += p.foulRate;
    totalUsg += p.usage;
    if (p.interiorDefense > maxRimDef) maxRimDef = p.interiorDefense;
    if (p.rimPressure > maxRimOff) maxRimOff = p.rimPressure;
  }

  const handlerProbs = softmaxProbs(initWeights);
  const finishProbs = softmaxProbs(finishWeights);

  // Portability-aware Usage Clash K in [0, 1] (§3.4)
  const usageConflict = Math.min(1, Math.pow(Math.max(0, bSum - 1.1), 2) / 2.25);

  // Expected workload distribution for usage-efficiency curve
  const avgUsg = Math.max(0.01, totalUsg);
  const workloads = five.map((p) => (p.usage / avgUsg) * 1.0);
  const usageLogitPenalties = five.map((p, i) => {
    const dts = usageEfficiencyDeltaTS(workloads[i], p.usage, p.creation);
    // Translate ~0.35 of TS penalty to log-odds (rest comes from contested shots & TOVs)
    return dts * 2.1;
  });

  // Sort defensive indices by height descending for natural matchup pairing
  const defHeightOrder = [0, 1, 2, 3, 4].sort(
    (a, b) => five[b].heightIn - five[a].heightIn || five[a].id.localeCompare(five[b].id)
  );

  // Team rim pressure R_team (§5.3)
  let handlerRP = 0;
  for (let i = 0; i < 5; i++) handlerRP += handlerProbs[i] * five[i].rimPressure;
  const rollerRP = five[defHeightOrder[0]].rimPressure;
  const teamRimPressure = clamp(0.45 * handlerRP + 0.30 * rollerRP + 0.25 * maxRimOff, 0.08, 0.98);

  const spacing = interpolateSpacingCurve(nEff);

  // Zero-centered team defense deltas (0.50 = NBA average -> 0.0)
  const avgRimDef = sumRimDef / 5;
  const avgPerimDef = sumPerimDef / 5;
  const avgHelpDef = sumHelpDef / 5;
  const avgSwitchDef = sumSwitchDef / 5;

  // Historical / team defensive modifier overrides (e.g. from BRef Team Summaries)
  const teamDefMod = opts.teamDefMod || null;

  return {
    players: five,
    coverage,
    handlerProbs,
    finishProbs,
    defHeightOrder,
    nEff,
    spacing,
    usageConflict,
    teamRimPressure,
    avgInit: sumInit / 5,
    avgOreb: sumOreb / 5,
    avgDreb: sumDreb / 5,
    avgHeight: sumHeight / 5,
    avgRimDef,
    maxRimDef,
    avgPerimDef,
    avgHelpDef,
    avgSwitchDef,
    avgSteal: sumSteal / 5,
    avgBlock: sumBlock / 5,
    avgFoul: sumFoul / 5,
    usageLogitPenalties,
    teamDefMod,
    offBonus: finite(opts.offBonus, 0),
    defBonus: finite(opts.defBonus, 0),
  };
}

// Matchup assignment: pair offensive height rank to defensive height rank
export function assignMatchups(offCtx, defCtx) {
  const offOrder = offCtx.defHeightOrder;
  const defOrder = defCtx.defHeightOrder;
  const map = new Array(5);
  for (let r = 0; r < 5; r++) {
    map[offOrder[r]] = defOrder[r];
  }
  return map;
}

// Actual off-ball helper probability (§4.3)
export function computeHelperInfo(offCtx, defCtx, matchupMap, handlerIdx, driverRimPressure, rngVal) {
  const coverageHelp = defCtx.coverage === 'drop' ? 0.35 : defCtx.coverage === 'blitz' ? 0.55 : -0.10;
  let bestIdx = -1;
  let bestP = 0;
  let bestOffTarget = -1;
  for (let oi = 0; oi < 5; oi++) {
    if (oi === handlerIdx) continue;
    const offP = offCtx.players[oi];
    const di = matchupMap[oi];
    const defP = defCtx.players[di];
    const pHelp = sigmoid(
      -1.85 +
      2.05 * (1 - offP.gravity) +
      1.15 * driverRimPressure +
      0.65 * (defP.helpDefense - 0.50) +
      coverageHelp
    );
    if (pHelp > bestP) {
      bestP = pHelp;
      bestIdx = di;
      bestOffTarget = oi;
    }
  }
  const helped = rngVal < bestP;
  return { helped, helpProb: bestP, helperIdx: bestIdx, exposedOffIdx: bestOffTarget };
}

// Compute expected shot outcome probabilities (coherent partition — zero block double-counting!)
// P(cleanMake) = (1-f)*p, P(block) = (1-f)*(1-p)*b, P(miss) = (1-f)*(1-p)*(1-b), P(andOne) = f*a, P(missFoul) = f*(1-a)
export function computeShotPartition({
  shooter,
  zone,
  defender,
  helper,
  helped,
  spacing,
  offCtx,
  defCtx,
  isAssisted,
  isBailout,
  mismatchAdv,
  coverageRimDelta,
  coverageMidDelta,
  coverageThreeDelta,
  wearPenaltyLogit,
  shotQualityBonus = 0,
}) {
  // Base zone probability
  let baseP = zone === 'rim' ? shooter.rimPct : zone === 'three' ? shooter.threePct : shooter.midPct;
  // Zero-centered defense: 0.50 = NBA average -> 0.0 contest shift
  const defSkill = zone === 'rim'
    ? (0.55 * defender.interiorDefense + 0.45 * defCtx.maxRimDef)
    : (0.70 * defender.perimeterDefense + 0.30 * defender.switchDefense);
  const defDelta = (defSkill - 0.50) + (defCtx.defBonus || 0);

  // Team historical defense eFG delta translated gently
  const histDefLogit = defCtx.teamDefMod ? clamp((defCtx.teamDefMod.oppEfgDelta || 0) * 6.5, -0.35, 0.35) : 0;

  // Spacing effect applies primarily at rim (never double-penalizes 3s!)
  const spacingLogit = zone === 'rim'
    ? (spacing.rimFg * 3.8 + (offCtx.teamRimPressure - 0.48) * 0.22)
    : zone === 'three'
      ? (helped ? 0.08 : 0) + (offCtx.teamRimPressure - 0.48) * 0.26
      : 0.08 * (spacing.rimFg * 2.0);

  // Center assist adjustment around NBA league-average assisted share so peak-season
  // FG% (which already includes assisted shots!) isn't systematically inflated.
  const assistLogit = isAssisted
    ? (zone === 'three' ? 0.05 : zone === 'rim' ? 0.04 : 0.02)
    : (zone === 'three' ? -0.14 : zone === 'rim' ? -0.10 : -0.10);
  const bailoutLogit = isBailout ? -0.46 : 0;
  const helpContest = (helped && zone === 'rim' && helper)
    ? -(0.16 + 0.38 * (helper.interiorDefense - 0.35))
    : 0;
  const mismatchLogit = mismatchAdv > 0 ? (zone === 'rim' ? mismatchAdv * 0.40 : mismatchAdv * 0.20) : 0;
  const covLogit = zone === 'rim' ? coverageRimDelta : zone === 'three' ? coverageThreeDelta : coverageMidDelta;

  // Shooter-index mild usage penalty (only portion not already captured by contested shots)
  const shooterIdx = offCtx.players.indexOf(shooter);
  const usgLogit = shooterIdx >= 0 ? finite(offCtx.usageLogitPenalties[shooterIdx], 0) : 0;

  // Zero-centered calibration offset: peak-season BRef profiles face playoff-grade contests
  const contestCenter = zone === 'rim' ? -0.05 : zone === 'three' ? -0.04 : -0.10;
  // In real NBA data, great perimeter defenders primarily lower shot volume/quality,
  // less so raw 3PT% on already-launched threes (~0.42 logit scale vs ~1.05 at rim).
  const defScale = zone === 'rim' ? 1.05 : zone === 'three' ? 0.42 : 0.78;
  const makeLogit =
    logit(baseP)
    + contestCenter
    - defDelta * defScale
    + histDefLogit
    + spacingLogit
    + assistLogit
    + bailoutLogit
    + helpContest
    + mismatchLogit
    + covLogit
    + usgLogit
    + shotQualityBonus
    + (offCtx.offBonus || 0)
    - wearPenaltyLogit;

  const p = clamp(sigmoid(makeLogit), 0.12, 0.88);

  // Shooting foul frequency (higher at rim, very low on 3s)
  const baseFoulZone = zone === 'rim' ? 1.38 : zone === 'three' ? 0.085 : 0.48;
  const foulDisc = defCtx.teamDefMod ? clamp((defCtx.teamDefMod.oppFtFgaDelta || 0) * 1.4, -0.02, 0.03) : 0;
  const rimCollapseBonus = zone === 'rim' ? Math.max(0, offCtx.teamRimPressure - 0.45) * 0.06 : 0;
  const f = clamp(
    shooter.foulDrawRate * baseFoulZone + (defender.foulRate - 0.030) * 1.4 + rimCollapseBonus + foulDisc + (mismatchAdv > 0.25 && zone === 'rim' ? 0.025 : 0),
    0.008,
    zone === 'rim' ? 0.34 : zone === 'three' ? 0.035 : 0.16
  );

  // Conditional share of non-foul misses credited as blocks (does NOT lower p!)
  const blockBase = zone === 'rim' ? 0.145 : zone === 'mid' ? 0.038 : 0.012;
  const b = clamp(
    blockBase + ((defender.blockRate - 0.014) * (zone === 'rim' ? 3.2 : 0.9)) + (helped && helper && zone === 'rim' ? helper.blockRate * 1.4 : 0),
    0.005,
    zone === 'rim' ? 0.36 : 0.10
  );

  // Conditional and-one probability when fouled
  const a = clamp(zone === 'rim' ? 0.26 * (p / 0.65) : zone === 'three' ? 0.08 : 0.14, 0.04, 0.38);

  const pCleanMake = (1 - f) * p;
  const pBlock = (1 - f) * (1 - p) * b;
  const pMiss = (1 - f) * (1 - p) * (1 - b);
  const pAndOne = f * a;
  const pMissFoul = f * (1 - a);

  return { p, f, b, a, pCleanMake, pBlock, pMiss, pAndOne, pMissFoul, points: zone === 'three' ? 3 : 2 };
}

// Compute single softmax shot-zone draw (§2.2) — drawn ONCE!
export function drawShotZone({ shooter, offCtx, defCtx, actionType, spacing, coverageZoneBias, mismatchAdv, rngVal, isLateClock, isAssisted }) {
  let rimLog = Math.log(Math.max(0.01, shooter.rimShare));
  let midLog = Math.log(Math.max(0.01, shooter.midShare));
  let threeLog = Math.log(Math.max(0.01, shooter.threeShare));

  // Action/play zone adjustments
  if (actionType === 'flare') {
    threeLog += 0.85;
    rimLog -= 0.45;
    midLog -= 0.30;
  } else if (actionType === 'pnr') {
    rimLog += 0.12;
    midLog -= 0.06;
    threeLog += 0.08;
  } else if (actionType === 'iso') {
    midLog += 0.16;
    rimLog += 0.08;
  }

  // Assisted kick-outs lift modern 3PT attempt share
  if (isAssisted && shooter.threeShare >= 0.25) {
    threeLog += 0.22;
  }

  // Spacing cliff shifts shots away from congested rim
  rimLog += spacing.rimShare * 2.1;
  threeLog += -spacing.rimShare * 0.9;

  // Coverage shifts
  rimLog += coverageZoneBias.rim;
  midLog += coverageZoneBias.mid;
  threeLog += coverageZoneBias.three;

  // Mismatch attacks interior
  if (mismatchAdv > 0.20) {
    rimLog += mismatchAdv * 0.55;
    threeLog -= mismatchAdv * 0.22;
  }

  // No rim pressure flaw shifts away from rim
  if (shooter.hasFlawNoRimPressure) {
    rimLog -= 0.35;
    threeLog += 0.20;
  }

  if (isLateClock) {
    threeLog += 0.25;
    rimLog -= 0.18;
  }

  const probs = softmaxProbs([rimLog, midLog, threeLog]);
  const idx = pickIndex(probs, rngVal);
  return {
    zone: idx === 0 ? 'rim' : idx === 1 ? 'mid' : 'three',
    probs,
  };
}

// Resolve a single possession (supports multi-ORB continuations under the same possessionId)
export function resolveSinglePossession(offCtx, defCtx, state, rng, options = {}) {
  const events = options.recordEvents !== false ? [] : null;
  const possId = state.possessionId || 1;
  const offenseSide = state.offenseSide || 'home';
  const isBonus = Boolean(state.isBonus);
  const matchupMap = assignMatchups(offCtx, defCtx);
  const forcedPlay = options.forcedPlay || null;
  const hooks = options.hooks || null;
  let clockTicks = Math.max(0, Math.round(finite(state.clockTicks, 1400)));
  let totalPoints = 0;
  let reboundCount = 0;
  let active = true;
  let watchdog = 0;
  let lastCause = null;

  // Optional intentional-foul ("hack") hook before live half-court action
  if (hooks && typeof hooks.hackCheck === 'function') {
    const hackIdx = hooks.hackCheck(offCtx, defCtx, rng);
    if (Number.isInteger(hackIdx) && hackIdx >= 0 && hackIdx < 5) {
      const target = offCtx.players[hackIdx];
      const fouler = defCtx.players[defCtx.defHeightOrder[Math.min(4, Math.floor(rng() * 5))]];
      let ptsThis = 0;
      let lastFtMade = false;
      for (let fti = 1; fti <= 2; fti++) {
        const ftMade = rng() < target.ftPctSim;
        lastFtMade = ftMade;
        if (ftMade) ptsThis += 1;
        if (events) events.push({ type: 'ft', possId, side: offenseSide, playerId: target.id, made: ftMade, attempt: fti, total: 2, foulById: fti === 1 ? fouler.id : null, intentional: true, clockTicks });
      }
      totalPoints += ptsThis;
      if (lastFtMade) {
        return { points: totalPoints, rebounds: 0, clockTicks, events: events || [], cause: 'hack', isBonus };
      }
      const zoneOrbBase = 0.16;
      const pOrb = clamp(
        sigmoid(logit(zoneOrbBase) + 0.72 * (offCtx.avgOreb - 0.32) - 0.68 * (defCtx.avgDreb - 0.45) + (hooks.orbDelta || 0)),
        0.08,
        0.34
      );
      if (rng() < pOrb) {
        const oWeights = offCtx.players.map((p) => p.offensiveRebound);
        const oSum = Math.max(0.01, oWeights.reduce((s, x) => s + x, 0));
        const rbIdx = pickIndex(oWeights.map((w) => w / oSum), rng());
        if (events) events.push({ type: 'oreb', possId, side: offenseSide, playerId: offCtx.players[rbIdx].id, clockTicks });
        reboundCount = 1;
        // Continue into normal action below for the second-chance possession
      } else {
        const dWeights = defCtx.players.map((p) => p.defensiveRebound);
        const dSum = Math.max(0.01, dWeights.reduce((s, x) => s + x, 0));
        const drbIdx = pickIndex(dWeights.map((w) => w / dSum), rng());
        if (events) events.push({ type: 'dreb', possId, side: offenseSide === 'home' ? 'away' : 'home', playerId: defCtx.players[drbIdx].id, clockTicks });
        return { points: totalPoints, rebounds: 0, clockTicks, events: events || [], cause: 'hack', isBonus };
      }
    }
  }

  // Pick initial handler
  let handlerIdx = options.forcedHandlerIdx != null
    ? options.forcedHandlerIdx
    : pickIndex(offCtx.handlerProbs, rng());
  let passerIdx = -1;
  let isAssisted = false;

  while (active && watchdog < 6) {
    watchdog++;
    const handler = offCtx.players[handlerIdx];
    const baseDefIdx = matchupMap[handlerIdx];
    let defenderIdx = baseDefIdx;
    let defender = defCtx.players[defenderIdx];

    // Time consumption for initiation/action (hundredths of seconds)
    const elapsed = watchdog === 1
      ? Math.round((8.5 + rng() * 6.5) * 100)
      : Math.round((2.8 + rng() * 4.2) * 100);
    if (options.trackGameClock) {
      clockTicks = Math.max(0, clockTicks - elapsed);
    }

    const wearPenalty = handler.fatigue * 0.011 + handler.foulWear * 0.008;
    const isLateClock = offCtx.usageConflict > 0.4 && rng() < 0.25 * offCtx.usageConflict;

    // Determine defensive coverage response for this action
    const cov = defCtx.coverage;
    let mismatchAdv = 0;
    let covZoneBias = { rim: 0, mid: 0, three: 0 };
    let covRimLogit = 0;
    let covMidLogit = 0;
    let covThreeLogit = 0;
    let covTovDelta = 0;
    let blitzEscaped = false;

    if (cov === 'drop') {
      covZoneBias = { rim: -0.22, mid: 0.08, three: 0.22 };
      covRimLogit = -0.14 - 0.18 * (defCtx.maxRimDef - 0.50);
      covMidLogit = 0.07 + 0.08 * handler.pullup;
      covThreeLogit = 0.05 + 0.14 * handler.pullup - 0.09 * (defender.screenNavigation - 0.50);
      covTovDelta = -0.004;
    } else if (cov === 'switch') {
      // Pick switch defender (nearest big/wing) and compute mismatch M
      const switchCandIdx = defCtx.defHeightOrder[(reboundCount + 1) % 5];
      const swDef = defCtx.players[switchCandIdx];
      const sizeDiff = clamp((handler.heightIn - swDef.heightIn) / 10, -0.5, 0.8);
      const speedAdv = clamp((swDef.heightIn - handler.heightIn) / 12, -0.3, 0.6);
      const mRaw = 0.35 * speedAdv + 0.30 * Math.max(0, sizeDiff) + 0.20 * (handler.rimPressure - swDef.interiorDefense) + 0.15 * (handler.creation - swDef.switchDefense);
      mismatchAdv = clamp(mRaw, -0.2, 0.85);
      defenderIdx = switchCandIdx;
      defender = swDef;
      covZoneBias = { rim: -0.04, mid: 0.08, three: -0.04 };
      covRimLogit = -0.03;
      covMidLogit = -0.04;
      covThreeLogit = -0.03;
      covTovDelta = 0.005;
      if (events) events.push({ type: 'switch', possId, side: offenseSide, playerId: handler.id, defenderId: defender.id, mismatch: mismatchAdv });
    } else if (cov === 'blitz') {
      // Two-phase Blitz (§6.4): trap pressure -> escape check (uses OFFENSIVE roller!)
      const trapDef = clamp((defender.perimeterDefense + defCtx.avgHelpDef) * 0.5, 0.2, 0.98);
      const rollerIdx = offCtx.defHeightOrder[0] !== handlerIdx ? offCtx.defHeightOrder[0] : (handlerIdx + 1) % 5;
      const roller = offCtx.players[rollerIdx];
      const pEscape = sigmoid(
        0.30 +
        1.45 * (handler.ballSecurity - 0.45) +
        1.35 * (handler.passing - 0.45) +
        1.05 * (roller.shortRoll - 0.42) -
        1.25 * (trapDef - 0.45) -
        1.35 * handler.tunnelVision
      );
      if (rng() < pEscape) {
        blitzEscaped = true;
        covZoneBias = { rim: 0.22, mid: -0.24, three: 0.22 };
        covRimLogit = 0.14;
        covThreeLogit = 0.12;
        covTovDelta = -0.018;
        passerIdx = handlerIdx;
        handlerIdx = rollerIdx;
        isAssisted = true;
        if (events) events.push({ type: 'blitz_escape', possId, side: offenseSide, playerId: offCtx.players[passerIdx].id, receiverId: roller.id });
      } else {
        covZoneBias = { rim: -0.14, mid: 0.10, three: 0.0 };
        covRimLogit = -0.12;
        covMidLogit = -0.09;
        covThreeLogit = -0.10;
        covTovDelta = 0.055 + (handler.hasFlawTunnelVision ? 0.032 : 0);
        if (events) events.push({ type: 'blitz_trap', possId, side: offenseSide, playerId: handler.id, defenderId: defender.id });
      }
    }

    const activeHandler = offCtx.players[handlerIdx];

    // Check offensive flaw: Can't create when forced to initiate (§5.1)
    const fForced = (1 - activeHandler.creation) * (1 - offCtx.avgInit * 0.65) * clamp(0.45 + (defender.perimeterDefense - 0.50), 0.2, 0.95);
    const cantCreateTov = activeHandler.hasFlawCantCreate && !isAssisted ? 0.055 * fForced : 0;
    const isBailout = isLateClock || (!isAssisted && activeHandler.hasFlawCantCreate && rng() < 0.22 * fForced);

    // Team/hist defense forced TOV delta
    const histTovDelta = defCtx.teamDefMod ? clamp((defCtx.teamDefMod.oppTovDelta || 0) * 0.008, -0.02, 0.03) : 0;

    // 1. Turnover Check
    const hookTovDelta = hooks ? finite(typeof hooks.tovDelta === 'function' ? hooks.tovDelta(activeHandler, defender, cov, blitzEscaped) : hooks.tovDelta, 0) : 0;
    const pTov = clamp(
      activeHandler.turnoverRate
      + offCtx.spacing.tov
      + offCtx.usageConflict * 0.020
      + covTovDelta
      + cantCreateTov
      + histTovDelta
      + hookTovDelta
      + (defender.stealRate - 0.014) * 1.4
      + wearPenalty * 0.45,
      0.045,
      0.28
    );

    if (rng() < pTov) {
      const isSteal = rng() < clamp(0.55 + (defender.stealRate - 0.014) * 8, 0.35, 0.80);
      if (events) {
        events.push({
          type: 'turnover',
          possId,
          side: offenseSide,
          playerId: activeHandler.id,
          defenderId: isSteal ? defender.id : null,
          steal: isSteal,
          clockTicks,
        });
      }
      lastCause = cov === 'blitz' && !blitzEscaped ? 'blitz_tov' : activeHandler.hasFlawCantCreate ? 'cant_create_tov' : 'turnover';
      active = false;
      break;
    }

    // 2. Actual Off-Ball Helper & Causal Passing / Kick-Out (§4.3 & §5.2)
    const helperInfo = computeHelperInfo(offCtx, defCtx, matchupMap, handlerIdx, activeHandler.rimPressure, rng());
    const helper = helperInfo.helperIdx >= 0 ? defCtx.players[helperInfo.helperIdx] : null;
    let shooterIdx = handlerIdx;

    if (!blitzEscaped && watchdog === 1) {
      // Handler decides whether to shoot himself (weighted by own usage!) vs pass to a teammate.
      // Never spam 50 kick-outs to a low-usage non-shooter just because his defender helps!
      const selfBias = clamp(0.45 + (activeHandler.usage - 0.22) * 1.4 - (activeHandler.passing - 0.55) * 0.65, 0.22, 0.78);
      if (helperInfo.helped && helperInfo.exposedOffIdx >= 0) {
        const exposed = offCtx.players[helperInfo.exposedOffIdx];
        const openVal = exposed.gravity * 0.55 + exposed.catchShoot * 0.45;
        const pKick = clamp(
          sigmoid(-0.85 + 1.65 * activeHandler.passing + 1.15 * openVal - 1.75 * activeHandler.tunnelVision - 0.35 * offCtx.usageConflict)
            * (1.18 - selfBias * 0.75),
          0.08,
          0.66
        );
        if (rng() < pKick) {
          // Pick best receiver weighted by scoring usage (finishProbs) + openness bonus when exposed
          const rWeights = new Array(5);
          let rSum = 0;
          for (let oi = 0; oi < 5; oi++) {
            if (oi === handlerIdx) { rWeights[oi] = 0; continue; }
            const tm = offCtx.players[oi];
            const isExp = oi === helperInfo.exposedOffIdx;
            const threat = (tm.gravity > 0.38 || tm.rimPressure > 0.58) ? 1.0 : 0.32;
            const w = offCtx.finishProbs[oi] * (isExp ? (0.85 + tm.catchShoot * 1.4) : 0.85) * threat;
            rWeights[oi] = w;
            rSum += w;
          }
          if (rSum > 0) {
            for (let oi = 0; oi < 5; oi++) rWeights[oi] /= rSum;
            passerIdx = handlerIdx;
            shooterIdx = pickIndex(rWeights, rng());
            isAssisted = true;
            if (events) events.push({ type: 'pass', possId, side: offenseSide, playerId: activeHandler.id, receiverId: offCtx.players[shooterIdx].id, helperId: helper?.id || null });
          }
        } else if (activeHandler.hasFlawTunnelVision) {
          lastCause = 'tunnel_vision';
        }
      } else if (rng() < clamp(0.46 + (activeHandler.passing - 0.50) * 0.45 - selfBias * 0.45 - offCtx.usageConflict * 0.08, 0.14, 0.62)) {
        // Organic half-court action pass (Initiation -> Finishing separation weighted by usage!)
        const fProbs = offCtx.finishProbs.slice();
        fProbs[handlerIdx] = 0;
        const fSum = fProbs.reduce((s, x) => s + x, 0);
        if (fSum > 0) {
          for (let i = 0; i < 5; i++) fProbs[i] /= fSum;
          passerIdx = handlerIdx;
          shooterIdx = pickIndex(fProbs, rng());
          isAssisted = true;
          if (events) events.push({ type: 'pass', possId, side: offenseSide, playerId: activeHandler.id, receiverId: offCtx.players[shooterIdx].id });
        }
      }
    }

    // Short-roll read: the release man draws the next helper, so he finishes only some escapes himself.
    // Without this, every beaten trap ended in a shot by the tallest player (90+ point games).
    if (blitzEscaped) {
      const pFinish = clamp(0.20 + 0.9 * (activeHandler.usage - 0.19) - 0.25 * (activeHandler.passing - 0.45), 0.12, 0.40);
      if (rng() >= pFinish) {
        const sWeights = offCtx.finishProbs.slice();
        sWeights[handlerIdx] = 0;
        const sSum = sWeights.reduce((s, x) => s + x, 0);
        if (sSum > 0) {
          for (let i = 0; i < 5; i++) sWeights[i] /= sSum;
          passerIdx = handlerIdx;
          shooterIdx = pickIndex(sWeights, rng());
          if (events) events.push({ type: 'pass', possId, side: offenseSide, playerId: activeHandler.id, receiverId: offCtx.players[shooterIdx].id });
        }
      }
    }

    const shooter = offCtx.players[shooterIdx];
    const shotDefIdx = matchupMap[shooterIdx];
    const shotDefender = cov === 'switch' ? defender : defCtx.players[shotDefIdx];

    // 3. Single Softmax Shot-Zone Draw (§2.2)
    const hookZoneBias = hooks && hooks.zoneBias
      ? (typeof hooks.zoneBias === 'function' ? hooks.zoneBias(shooter, defender, cov) : hooks.zoneBias)
      : null;
    const effZoneBias = hookZoneBias
      ? {
          rim: covZoneBias.rim + finite(hookZoneBias.rim, 0),
          mid: covZoneBias.mid + finite(hookZoneBias.mid, 0),
          three: covZoneBias.three + finite(hookZoneBias.three, 0),
        }
      : covZoneBias;
    const { zone } = drawShotZone({
      shooter,
      offCtx,
      defCtx,
      actionType: forcedPlay || (isAssisted && shooter.threeShare > 0.32 ? 'flare' : 'pnr'),
      spacing: offCtx.spacing,
      coverageZoneBias: effZoneBias,
      mismatchAdv,
      rngVal: rng(),
      isLateClock,
      isAssisted,
    });

    // 4. Coherent Shot / Block / Foul / And-One Partition (§8.4)
    const hookShooterLogit = hooks && typeof hooks.shooterLogitDelta === 'function'
      ? finite(hooks.shooterLogitDelta(shooter, shotDefender, zone, isAssisted, helperInfo.helped && shooterIdx === handlerIdx), 0)
      : 0;
    const part = computeShotPartition({
      shooter,
      zone,
      defender: shotDefender,
      helper,
      helped: helperInfo.helped && shooterIdx === handlerIdx,
      spacing: offCtx.spacing,
      offCtx,
      defCtx,
      isAssisted,
      isBailout,
      mismatchAdv,
      coverageRimDelta: covRimLogit,
      coverageMidDelta: covMidLogit,
      coverageThreeDelta: covThreeLogit,
      wearPenaltyLogit: wearPenalty,
      shotQualityBonus: (blitzEscaped ? 0.14 : 0) + hookShooterLogit,
    });

    const uShot = rng();
    const c1 = part.pCleanMake;
    const c2 = c1 + part.pAndOne;
    const c3 = c2 + part.pMissFoul;
    const c4 = c3 + part.pBlock;

    let made = false;
    let ptsThis = 0;
    let liveReboundEligible = false;
    let blocked = false;
    let fouled = false;

    if (uShot < c1) {
      made = true;
      ptsThis = part.points;
      if (events) {
        events.push({
          type: 'make', possId, side: offenseSide, playerId: shooter.id,
          assisterId: isAssisted && passerIdx >= 0 && passerIdx !== shooterIdx ? offCtx.players[passerIdx].id : null,
          zone, points: ptsThis, clockTicks,
        });
      }
    } else if (uShot < c2) {
      // And-one!
      made = true;
      fouled = true;
      ptsThis = part.points;
      if (events) {
        events.push({
          type: 'make', possId, side: offenseSide, playerId: shooter.id,
          assisterId: isAssisted && passerIdx >= 0 && passerIdx !== shooterIdx ? offCtx.players[passerIdx].id : null,
          zone, points: ptsThis, andOne: true, foulById: shotDefender.id, clockTicks,
        });
      }
      // 1 bonus FT — live rebound ONLY if it misses!
      const ftMade = rng() < shooter.ftPctSim;
      if (events) events.push({ type: 'ft', possId, side: offenseSide, playerId: shooter.id, made: ftMade, attempt: 1, total: 1, clockTicks });
      if (ftMade) ptsThis += 1;
      else liveReboundEligible = true;
    } else if (uShot < c3) {
      // Shooting foul (no FGA credited unless made — standard NBA scorekeeping!)
      fouled = true;
      const ftTotal = zone === 'three' ? 3 : 2;
      let lastFtMade = false;
      for (let fti = 1; fti <= ftTotal; fti++) {
        const ftMade = rng() < shooter.ftPctSim;
        lastFtMade = ftMade;
        if (ftMade) ptsThis += 1;
        if (events) events.push({ type: 'ft', possId, side: offenseSide, playerId: shooter.id, made: ftMade, attempt: fti, total: ftTotal, foulById: fti === 1 ? shotDefender.id : null, clockTicks });
      }
      // STRICT final-FT-only live rebound rule!
      liveReboundEligible = !lastFtMade;
    } else if (uShot < c4) {
      blocked = true;
      liveReboundEligible = true;
      if (events) events.push({ type: 'miss', possId, side: offenseSide, playerId: shooter.id, defenderId: shotDefender.id, blocked: true, zone, points: part.points, clockTicks });
    } else {
      liveReboundEligible = true;
      if (events) events.push({ type: 'miss', possId, side: offenseSide, playerId: shooter.id, defenderId: shotDefender.id, blocked: false, zone, points: part.points, clockTicks });
    }

    totalPoints += ptsThis;
    if (hooks && typeof hooks.onShotOutcome === 'function') {
      hooks.onShotOutcome({
        shooter,
        defender: shotDefender,
        zone,
        made,
        blocked,
        fouled,
        isAssisted,
        helped: helperInfo.helped && shooterIdx === handlerIdx,
        contestDelta: hookShooterLogit,
      });
    }
    if (!liveReboundEligible) {
      active = false;
      break;
    }

    // 5. Rebound & Multi-ORB Continuation (§8.5)
    const zoneOrbBase = zone === 'rim' ? 0.295 : zone === 'mid' ? 0.235 : 0.215;
    const covOrbDelta = cov === 'drop' ? -0.10 : cov === 'switch' ? 0.06 : 0.08;
    const histDrbDelta = defCtx.teamDefMod ? clamp(-(defCtx.teamDefMod.drbPctDelta || 0) * 0.04, -0.18, 0.18) : 0;
    const hookOrbDelta = hooks ? finite(typeof hooks.orbDelta === 'function' ? hooks.orbDelta(offCtx, defCtx, zone) : hooks.orbDelta, 0) : 0;
    const pOrb = clamp(
      sigmoid(
        logit(zoneOrbBase)
        + 0.72 * (offCtx.avgOreb - 0.32)
        - 0.68 * (defCtx.avgDreb - 0.45)
        + 0.035 * (offCtx.avgHeight - defCtx.avgHeight)
        + covOrbDelta
        + histDrbDelta
        + hookOrbDelta
      ),
      0.11,
      0.44
    );

    if (rng() < pOrb && reboundCount < 3 && (!options.trackGameClock || clockTicks > 150)) {
      reboundCount++;
      const oWeights = offCtx.players.map((p, i) => p.offensiveRebound * (i === shooterIdx && zone !== 'rim' ? 0.45 : 1.0));
      const rbIdx = pickIndex(oWeights.map((w) => w / Math.max(0.01, oWeights.reduce((s, x) => s + x, 0))), rng());
      if (events) events.push({ type: 'oreb', possId, side: offenseSide, playerId: offCtx.players[rbIdx].id, clockTicks });
      handlerIdx = rbIdx;
      passerIdx = -1;
      isAssisted = false;
      // Putback or kick-out continuation (same possId!)
      continue;
    } else {
      const dWeights = defCtx.players.map((p) => p.defensiveRebound);
      const dSum = Math.max(0.01, dWeights.reduce((s, x) => s + x, 0));
      const drbIdx = pickIndex(dWeights.map((w) => w / dSum), rng());
      if (events) events.push({ type: 'dreb', possId, side: offenseSide === 'home' ? 'away' : 'home', playerId: defCtx.players[drbIdx].id, clockTicks });
      active = false;
      break;
    }
  }

  return {
    points: totalPoints,
    rebounds: reboundCount,
    clockTicks,
    events: events || [],
    cause: lastCause,
    isBonus,
  };
}

// Create empty box score row
function emptyBox(p) {
  return {
    playerId: p.id,
    name: p.name,
    isReplacement: Boolean(p.isReplacement),
    isSixthMan: Boolean(p.isSixthMan),
    min: 0,
    pts: 0,
    reb: 0,
    oreb: 0,
    dreb: 0,
    ast: 0,
    stl: 0,
    blk: 0,
    tov: 0,
    pf: 0,
    fgm: 0,
    fga: 0,
    tpm: 0,
    tpa: 0,
    ftm: 0,
    fta: 0,
    rimM: 0,
    rimA: 0,
    midM: 0,
    midA: 0,
  };
}

export function reduceEventsToBox(events, homeBox, awayBox) {
  let homePts = 0;
  let awayPts = 0;
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    const offBox = e.side === 'home' ? homeBox : awayBox;
    const defBox = e.side === 'home' ? awayBox : homeBox;
    if (e.type === 'make') {
      const row = offBox.get(e.playerId);
      if (row) {
        row.fga++;
        row.fgm++;
        row.pts += e.points;
        if (e.zone === 'three') { row.tpa++; row.tpm++; }
        else if (e.zone === 'rim') { row.rimA++; row.rimM++; }
        else { row.midA++; row.midM++; }
      }
      if (e.assisterId && e.assisterId !== e.playerId) {
        const aRow = offBox.get(e.assisterId);
        if (aRow) aRow.ast++;
      }
      if (e.foulById) {
        const fRow = defBox.get(e.foulById);
        if (fRow) fRow.pf++;
      }
      if (e.side === 'home') homePts += e.points;
      else awayPts += e.points;
    } else if (e.type === 'miss') {
      const row = offBox.get(e.playerId);
      if (row) {
        row.fga++;
        if (e.zone === 'three') row.tpa++;
        else if (e.zone === 'rim') row.rimA++;
        else row.midA++;
      }
      if (e.blocked && e.defenderId) {
        const bRow = defBox.get(e.defenderId);
        if (bRow) bRow.blk++;
      }
    } else if (e.type === 'ft') {
      const row = offBox.get(e.playerId);
      if (row) {
        row.fta++;
        if (e.made) {
          row.ftm++;
          row.pts++;
        }
      }
      if (e.foulById) {
        const fRow = defBox.get(e.foulById);
        if (fRow) fRow.pf++;
      }
      if (e.made) {
        if (e.side === 'home') homePts++;
        else awayPts++;
      }
    } else if (e.type === 'turnover') {
      const row = offBox.get(e.playerId);
      if (row) row.tov++;
      if (e.steal && e.defenderId) {
        const sRow = defBox.get(e.defenderId);
        if (sRow) sRow.stl++;
      }
    } else if (e.type === 'oreb') {
      const row = offBox.get(e.playerId);
      if (row) { row.oreb++; row.reb++; }
    } else if (e.type === 'dreb') {
      const row = offBox.get(e.playerId); // note side already flipped to rebounding team
      if (row) { row.dreb++; row.reb++; }
    }
  }
  return { homePts, awayPts };
}

function buildLineupPair(teamSpec) {
  const starters = (teamSpec.starters || []).slice(0, 5).map((p) => normalizeSimPlayer(p));
  while (starters.length < 5) starters.push(makeReplacementPlayer(starters.length));
  const benchRaw = (teamSpec.bench || []).map((p) => normalizeSimPlayer(p));
  const bench = benchRaw.slice(0, 5);
  while (bench.length < 5) bench.push(makeReplacementPlayer(bench.length));
  const closingFive = Array.isArray(teamSpec.closingFive) && teamSpec.closingFive.length === 5
    ? teamSpec.closingFive.map((p) => normalizeSimPlayer(p))
    : starters;
  return {
    name: teamSpec.name || 'Team',
    starters,
    bench,
    closingFive,
    coverage: teamSpec.coverage || 'switch',
    primaryId: teamSpec.primaryId || null,
    secondaryId: teamSpec.secondaryId || null,
    offBonus: finite(teamSpec.offBonus, 0),
    defBonus: finite(teamSpec.defBonus, 0),
    teamDefMod: teamSpec.teamDefMod || null,
  };
}

// Simulate a full regulation + OT game using 240 regulation team minutes and 1-to-1 event stream
export function simulateFullGame(homeInput, awayInput, opts = {}) {
  const rng = opts.rng || createSfc32(opts.seed || 'hoopduel-game');
  const recordEvents = Boolean(opts.recordPlayByPlay);
  const home = buildLineupPair(homeInput);
  const away = buildLineupPair(awayInput);

  const homeBox = new Map();
  const awayBox = new Map();
  for (const p of [...home.starters, ...home.bench, ...home.closingFive]) {
    if (!homeBox.has(p.id)) homeBox.set(p.id, emptyBox(p));
  }
  for (const p of [...away.starters, ...away.bench, ...away.closingFive]) {
    if (!awayBox.has(p.id)) awayBox.set(p.id, emptyBox(p));
  }

  // Balanced bench units so no single starter gets stuck playing 48 minutes!
  // Unit A rests backcourt/wings, Unit B rests frontcourt — starters average ~35–38 min.
  const makeBenchA = (team) => [team.bench[0], team.bench[1], team.starters[2], team.starters[3], team.starters[4]];
  const makeBenchB = (team) => [team.starters[0], team.starters[1], team.bench[2], team.bench[3], team.bench[4]];
  const hStart = compileLineupContext(home.starters, home);
  const hBenchA = compileLineupContext(makeBenchA(home), home);
  const hBenchB = compileLineupContext(makeBenchB(home), home);
  const hClose = compileLineupContext(home.closingFive, home);
  const aStart = compileLineupContext(away.starters, away);
  const aBenchA = compileLineupContext(makeBenchA(away), away);
  const aBenchB = compileLineupContext(makeBenchB(away), away);
  const aClose = compileLineupContext(away.closingFive, away);

  // Target ~98-100 possessions per team per 48 min (modern NBA pace)
  const possPerTeamBase = Math.round(clamp(finite(opts.targetPossessions, 99) + (rng() - 0.5) * 6, 90, 108));
  let homeScore = 0;
  let awayScore = 0;
  let homePoss = 0;
  let awayPoss = 0;
  const allEvents = recordEvents ? [] : null;
  let possId = 0;

  const runSegment = (hCtx, aCtx, possEach, qtr, minsEach) => {
    for (const p of hCtx.players) { const r = homeBox.get(p.id); if (r) r.min += minsEach; }
    for (const p of aCtx.players) { const r = awayBox.get(p.id); if (r) r.min += minsEach; }
    for (let i = 0; i < possEach; i++) {
      possId++;
      const hRes = resolveSinglePossession(hCtx, aCtx, { possessionId: possId, offenseSide: 'home', clockTicks: 2400 }, rng, { recordEvents: true });
      const hPts = reduceEventsToBox(hRes.events, homeBox, awayBox);
      homeScore += hPts.homePts;
      awayScore += hPts.awayPts;
      homePoss++;
      if (allEvents) allEvents.push(...hRes.events.map((e) => ({ ...e, qtr })));

      possId++;
      const aRes = resolveSinglePossession(aCtx, hCtx, { possessionId: possId, offenseSide: 'away', clockTicks: 2400 }, rng, { recordEvents: true });
      const aPts = reduceEventsToBox(aRes.events, homeBox, awayBox);
      homeScore += aPts.homePts;
      awayScore += aPts.awayPts;
      awayPoss++;
      if (allEvents) allEvents.push(...aRes.events.map((e) => ({ ...e, qtr })));
    }
  };

  // Rotation segments summing EXACTLY to 48 minutes per player slot (240 team minutes total):
  // Q1: 8 min starters + 4 min bench
  // Q2: 6 min bench + 6 min starters
  // Q3: 8 min starters + 4 min bench
  // Q4: 7 min starters + 5 min Closing 5  (Starters 29 + Closing 5 + Bench 14 = 48!)
  const pQ = Math.round(possPerTeamBase / 4);
  const pQ1S = Math.round(pQ * (8 / 12));
  const pQ1B = pQ - pQ1S;
  const pQ2B = Math.round(pQ * (6 / 12));
  const pQ2S = pQ - pQ2B;
  const pQ3S = Math.round(pQ * (8 / 12));
  const pQ3B = pQ - pQ3S;
  const pQ4S = Math.round(pQ * (7 / 12));
  const pQ4C = Math.max(1, possPerTeamBase - (pQ1S + pQ1B + pQ2B + pQ2S + pQ3S + pQ3B + pQ4S));

  runSegment(hStart, aStart, pQ1S, 1, 8);
  runSegment(hBenchA, aBenchA, pQ1B, 1, 4);
  runSegment(hBenchB, aBenchB, pQ2B, 2, 6);
  runSegment(hStart, aStart, pQ2S, 2, 6);
  runSegment(hStart, aStart, pQ3S, 3, 8);
  runSegment(hBenchA, aBenchA, pQ3B, 3, 4);
  runSegment(hStart, aStart, pQ4S, 4, 7);
  runSegment(hClose, aClose, pQ4C, 4, 5);

  let otCount = 0;
  while (homeScore === awayScore && otCount < 6) {
    otCount++;
    runSegment(hClose, aClose, 10, 4 + otCount, 5);
  }
  if (homeScore === awayScore) {
    // Extremely rare 6OT tie-break (credit clean FT on final whistle)
    const tb = rng() < 0.5 ? 'home' : 'away';
    const shooter = (tb === 'home' ? hClose : aClose).players[0];
    const row = (tb === 'home' ? homeBox : awayBox).get(shooter.id);
    if (row) { row.fta++; row.ftm++; row.pts++; }
    if (tb === 'home') homeScore++;
    else awayScore++;
  }

  return {
    homeName: home.name,
    awayName: away.name,
    homeScore,
    awayScore,
    homePoss,
    awayPoss,
    overtime: otCount,
    winner: homeScore > awayScore ? 'home' : 'away',
    homeBox: [...homeBox.values()],
    awayBox: [...awayBox.values()],
    events: allEvents || [],
  };
}
