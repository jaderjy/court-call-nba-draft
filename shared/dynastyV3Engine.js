// Pure-JS Dynasty v3 Possession-First 4-Channel Simulation Engine
// Browser & Node parity, zero Node-only imports, deterministic SHA-256 + sfc32 PRNG.

import { createSeededRng } from './dynastyEngine.js';
import { buildSimProfile, classifyDynastyProfile, evaluateV3Fit } from './dynastyV3Profile.js';
import { DEFAULT_CAP_CURVE, capForRound } from './dynastyV3Catalog.js';

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const finite = (n, fallback = 0) => (Number.isFinite(n) ? n : fallback);
const avg = xs => xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length);

// Identical replacement-level bench shared by BOTH teams so starters play realistic ~34-38 min
// and 6th Man builds genuinely steal minutes from replacement talent for fresh legs & Closing 5.
function makeReplacementProfile(id, pos, height = 78) {
  return {
    id,
    basePlayerKey: id,
    name: `Bench ${pos}`,
    seasonLabel: '',
    capCost: 0,
    pos,
    height,
    mpg: 18,
    usg: 0.16,
    threeShare: pos === 'C' ? 0.12 : 0.36,
    rimShare: pos === 'C' ? 0.56 : 0.34,
    midShare: pos === 'C' ? 0.32 : 0.30,
    rimFgPct: 0.55,
    midFgPct: 0.38,
    threePct: 0.335,
    ftRate: 0.21,
    ftPct: 0.75,
    tovRate: 0.145,
    astRate: 0.11,
    orebRate: pos === 'C' ? 0.065 : 0.025,
    drebRate: pos === 'C' ? 0.175 : 0.105,
    stlRate: 0.014,
    blkRate: pos === 'C' ? 0.022 : 0.006,
    defImpact: -0.04,
    offImpact: -0.05,
    clutchImpact: -0.05,
    fatigue: 0,
    foulWear: 0,
    hotState: null,
    isStarter: false,
    isSixthMan: false,
    isReplacement: true,
    flags: classifyDynastyProfile({
      id, primaryPos: pos, eligiblePos: [pos], stats: { height: `${Math.floor(height / 12)}'${height % 12}"`, ppg: 7.5, rpg: pos === 'C' ? 4.5 : 2.5, apg: 1.5, threesAttempted: pos === 'C' ? 0.4 : 2.0, threePercent: 0.335 },
      ratings: { offense: 72, defense: 72, playmaking: 70, rebounding: 72, clutch: 70 },
    }),
  };
}

const REPLACEMENT_BENCH = [
  makeReplacementProfile('__rep_g', 'SG', 77),
  makeReplacementProfile('__rep_f', 'SF', 80),
  makeReplacementProfile('__rep_c', 'C', 82),
];

function emptyBoxRow(prof) {
  return {
    playerId: prof.id,
    name: prof.name,
    isSixthMan: Boolean(prof.isSixthMan),
    isReplacement: Boolean(prof.isReplacement),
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
    paintM: 0,
    paintA: 0,
    midM: 0,
    midA: 0,
    clampedShots: 0,
    openThreeMiss: 0,
  };
}

function buildTeamContext(players, sixthMan, config = {}, wear = {}, hotCold = {}) {
  const starters = players.map(p => {
    const prof = buildSimProfile(p);
    prof.isStarter = true;
    prof.isSixthMan = false;
    prof.fatigue = clamp(Number(wear?.[p.id]?.fatigue || 0), 0, 6);
    prof.foulWear = clamp(Number(wear?.[p.id]?.foul || 0), 0, 4);
    prof.hotState = hotCold?.[p.id] || null;
    return prof;
  });
  const hasIronman = (config.systems || []).includes('thibs-ironman');
  const sixth = sixthMan && !hasIronman ? (() => {
    const prof = buildSimProfile(sixthMan);
    prof.isStarter = false;
    prof.isSixthMan = true;
    prof.fatigue = clamp(Number(wear?.[sixthMan.id]?.fatigue || 0), 0, 6);
    prof.foulWear = clamp(Number(wear?.[sixthMan.id]?.foul || 0), 0, 4);
    prof.hotState = hotCold?.[sixthMan.id] || null;
    return prof;
  })() : null;

  const fit = evaluateV3Fit(players, { coaches: config.coaches || [], systems: config.systems || [] });
  const coaches = new Set(config.coaches || []);
  const systems = new Set(config.systems || []);
  const closingOutId = sixth && config.closingSwapOutId && starters.some(p => p.id === config.closingSwapOutId)
    ? config.closingSwapOutId
    : null;
  const closingFive = closingOutId
    ? starters.map(p => (p.id === closingOutId ? sixth : p))
    : starters;

  const primaryId = starters.some(p => p.id === config.primaryId) ? config.primaryId : starters[0].id;
  const stopperId = starters.some(p => p.id === config.stopperId) ? config.stopperId : starters[0].id;
  const secondaryId = starters.some(p => p.id === config.secondaryId && p.id !== primaryId)
    ? config.secondaryId
    : (starters.find(p => p.id !== primaryId)?.id || primaryId);

  // Build balanced bench rotation stints so EVERY starter rests ~9-13 min (realistic ~35-39 min).
  // 6-man builds swap the real 6th Man in first so starters rest even more & stay fresher!
  const benchLineupA = sixth
    ? [REPLACEMENT_BENCH[0], starters[1], sixth, starters[3], starters[4]]
    : [REPLACEMENT_BENCH[0], starters[1], starters[2], REPLACEMENT_BENCH[1], starters[4]];
  const benchLineupB = sixth
    ? [starters[0], REPLACEMENT_BENCH[0], starters[2], sixth, REPLACEMENT_BENCH[2]]
    : [starters[0], REPLACEMENT_BENCH[0], REPLACEMENT_BENCH[1], starters[3], REPLACEMENT_BENCH[2]];
  const benchLineupC = sixth
    ? [starters[0], starters[1], REPLACEMENT_BENCH[1], starters[3], sixth]
    : [REPLACEMENT_BENCH[0], starters[1], starters[2], starters[3], REPLACEMENT_BENCH[2]];

  const rosterMap = new Map();
  for (const p of starters) rosterMap.set(p.id, p);
  if (sixth) rosterMap.set(sixth.id, sixth);
  for (const p of REPLACEMENT_BENCH) rosterMap.set(p.id, p);

  const eraCounts = {};
  for (const p of starters) {
    const era = p.flags?.era;
    if (era) eraCounts[era] = (eraCounts[era] || 0) + 1;
  }
  const sameEraBonus = Math.max(0, ...Object.values(eraCounts)) >= 3;

  return {
    starters,
    sixth,
    closingFive,
    closingOutId,
    benchLineupA,
    benchLineupB,
    benchLineupC,
    rosterMap,
    fit,
    coaches,
    systems,
    primaryId,
    stopperId,
    secondaryId,
    coverage: ['drop', 'switch', 'blitz'].includes(config.coverage) ? config.coverage : 'switch',
    powerOffset: Number(config.powerOffset || 0),
    continuityStacks: Number(config.continuityStacks || 0),
    hotMult: Number(config.hotMult || 1),
    sameEraBonus,
    filmRoom: Boolean(config.filmRoom),
    signatureId: config.signatureId || null,
  };
}

function weightedPick(items, weights, rng) {
  let total = 0;
  for (let i = 0; i < weights.length; i++) total += Math.max(0.001, finite(weights[i], 0));
  let roll = rng() * total;
  for (let i = 0; i < items.length; i++) {
    roll -= Math.max(0.001, finite(weights[i], 0));
    if (roll <= 0) return items[i];
  }
  return items[items.length - 1];
}

function lineupHeightAvg(lineup) {
  return avg(lineup.map(p => p.height));
}

function activeDefenseFactor(defTeam, defLineup, offTeam, shooter, zone, isClutch, gameNum) {
  const cov = defTeam.coverage;
  const hasAnchor = defLineup.some(p => p.flags.anchor);
  const stoppers = defLineup.filter(p => p.flags.stopper).length;
  const smallGuards = defLineup.filter(p => p.pos === 'PG' && p.height <= 75).length;
  const offShooters = offTeam.fit.counts.shooter;
  const offShortRoll = offTeam.fit.counts.shortRollBig;
  const isPrimary = shooter.id === offTeam.primaryId;
  const isShadowed = isPrimary && defLineup.some(p => p.id === defTeam.stopperId);
  const stopperProf = defTeam.rosterMap.get(defTeam.stopperId);

  let fgDelta = 0;
  let tovDelta = 0;

  // Baseline defender caliber & team defensive cohesion
  const avgDef = avg(defLineup.map(p => p.defImpact));
  fgDelta -= avgDef * 0.22;

  // Missing rim anchor hurts team rim defense (allows opponents easier rim finishes)
  if (defTeam.fit.issues.some(i => i.label === 'No Rim Anchor') && zone === 'rim') fgDelta += 0.032;

  // Coverage universal geometry (NO boss-tag lookup cheats!)
  if (cov === 'drop') {
    if (zone === 'rim') fgDelta -= hasAnchor ? 0.052 : 0.015;
    if (zone === 'three') {
      fgDelta += shooter.flags.pullUpCreator ? 0.036 : 0.018;
    }
    if (zone === 'mid') fgDelta += 0.022;
  } else if (cov === 'switch') {
    if (zone === 'three') {
      fgDelta -= defTeam.systems.has('switch-heavy-lab') ? 0.032 : (stoppers >= 1 ? 0.022 : 0.008);
    }
    if (zone === 'rim') {
      const sizeMismatch = Math.max(0, shooter.height - 75 - smallGuards * 0.6);
      if (smallGuards > 0 && shooter.height >= 79) fgDelta += 0.034;
      else if (sizeMismatch >= 6) fgDelta += 0.014;
    }
  } else if (cov === 'blitz') {
    if (isPrimary) {
      tovDelta += 0.038;
      fgDelta -= 0.028;
    } else if (offShortRoll > 0 || offShooters >= 4) {
      // 4-on-3 advantage destroys blitz!
      if (zone === 'rim') fgDelta += 0.055;
      if (zone === 'three') fgDelta += 0.038;
      tovDelta -= 0.012;
    } else {
      tovDelta += 0.015;
    }
  }

  // Primary stopper shadowing #1 Option
  if (isShadowed && stopperProf && !stopperProf.isReplacement) {
    fgDelta -= clamp(0.016 + stopperProf.defImpact * 0.16, 0.008, 0.048);
    tovDelta += stopperProf.flags.stopper ? 0.015 : 0.004;
  }

  // Coach & System defensive rules
  if (defTeam.coaches.has('grit-and-grind')) {
    if (zone === 'rim') fgDelta -= 0.028;
    if (zone === 'three' && isClutch) fgDelta -= 0.012;
  }
  if (defTeam.coaches.has('pace-and-space') && !defTeam.fit.counts.anchor && zone === 'rim') {
    fgDelta += 0.028;
  }
  if (defTeam.systems.has('no-threes')) {
    const grit = defTeam.fit.counts.nonshooter;
    if (zone === 'three' && (isClutch || gameNum >= 4)) {
      fgDelta -= Math.min(0.045, grit * 0.016);
    }
  }
  if (defTeam.systems.has('twin-towers') && zone === 'rim' && defLineup.filter(p => p.pos === 'C').length >= 2) {
    fgDelta -= 0.028;
  }
  if (defTeam.filmRoom) {
    fgDelta -= 0.012;
    tovDelta += 0.006;
  }

  // Finals Wrinkles — bounded defensive hooks matching UI copy
  if (defTeam.signatureId === 'drop') {
    if (zone === 'rim') fgDelta -= 0.028;
    if (zone === 'three' && shooter.flags.pullUpCreator) fgDelta += 0.024;
  }
  if (defTeam.signatureId === 'box-one') {
    if (isPrimary) {
      fgDelta -= 0.036;
      tovDelta += 0.014;
    } else {
      fgDelta += 0.016;
    }
  }

  return { fgDelta, tovDelta, isShadowed };
}

function resolveHalfPossession(offTeam, defTeam, offLineup, defLineup, offBox, defBox, channels, zones, rng, {
  isClutch, gameNum, rule, offPowerShift, isSecondChance = false,
}) {
  const hasSpurs = offTeam.systems.has('spurs-motion');
  const hasMotion = offTeam.coaches.has('motion-read');
  const hasHelioCoach = offTeam.coaches.has('heliocentric-spread');
  const hasNoCenter = !offTeam.fit.counts.pureCenter && offLineup.every(p => p.pos !== 'C');
  const hasSevenSec = offTeam.systems.has('seven-seconds') && hasNoCenter;
  const hasPaceSpace = offTeam.coaches.has('pace-and-space');
  const hasGrit = offTeam.coaches.has('grit-and-grind');

  // Choose ball-handler / shooter by authentic usage + hierarchy + wear
  const weights = offLineup.map(p => {
    let w = p.usg;
    if (!hasSpurs) {
      if (p.id === offTeam.primaryId) {
        w *= hasHelioCoach ? 1.52 : (hasMotion && isClutch ? 1.18 : 1.32);
      } else if (p.id === offTeam.secondaryId) {
        w *= 1.12;
      }
    } else {
      // Spurs Motion spreads touches evenly across the five
      w = avg([p.usg, 0.20]);
    }
    if (p.fatigue > 2.2) w *= 0.90;
    if (p.hotState === 'HOT') w *= 1.08;
    if (p.hotState === 'COLD_CLAMPED') w *= 0.92;
    // Key evolution gamble locks extra touches
    if (offTeam.systems.has('__keys_lock') && p.id === offTeam.primaryId) w *= 1.06;
    return w;
  });

  const actor = weightedPick(offLineup, weights, rng);
  const aBox = offBox.get(actor.id);
  const isPrimary = actor.id === offTeam.primaryId;

  // Offense load-up penalty when teammates lack spacing/creation (exclude defensive 'No Rim Anchor' issue)
  const fitPenalty = offTeam.fit.issues
    .filter(it => it.label !== 'No Rim Anchor')
    .reduce((s, it) => s + finite(it.penalty, 0), 0);
  const teamSpacingDelta = (offTeam.fit.counts.shooter - 2.3) * 0.016;
  const continuityDelta = Math.min(0.044, offTeam.continuityStacks * (hasSpurs ? 0.013 : 0.0068));
  const wearPenalty = finite(actor.fatigue, 0) * 0.0095 + finite(actor.foulWear, 0) * 0.0065;

  // Hot/cold light momentum bump (bounded so variance adds flavor, not chaos!)
  const hotBoost = (actor.hotState === 'HOT' ? 0.016 : actor.hotState === 'COLD_LOOKS' ? 0.0 : actor.hotState === 'COLD_CLAMPED' ? -0.012 : 0) * offTeam.hotMult;

  // Shot-zone mix adjusted by offense style & defensive coverage BEFORE drawing zone once
  let threeShare = finite(actor.threeShare, 0.3);
  let rimShare = finite(actor.rimShare, 0.35);
  if (hasPaceSpace) { threeShare += 0.09; rimShare -= 0.04; }
  if (hasSevenSec) { threeShare += 0.08; rimShare += 0.02; }
  if (hasGrit) { threeShare -= 0.08; rimShare += 0.06; }
  if (offTeam.signatureId === 'small' && isClutch) { threeShare += 0.09; rimShare -= 0.04; }
  if (rule?.id === 'R03') threeShare += 0.05;
  if (rule?.id === 'R04') { rimShare += 0.06; threeShare -= 0.05; }
  if (hasSpurs) threeShare += 0.03;

  const defSmallGuards = defLineup.filter(p => p.pos === 'PG' && p.height <= 75).length;
  if (defTeam.coverage === 'drop') threeShare += 0.055;
  else if (defTeam.coverage === 'switch') {
    threeShare -= 0.04;
    if (defSmallGuards > 0) rimShare += 0.035;
  }
  threeShare = clamp(finite(threeShare, 0.3), 0, 0.74);
  rimShare = clamp(finite(rimShare, 0.35), 0.12, Math.max(0.15, 0.97 - threeShare));

  const zone = isSecondChance && rng() < 0.58
    ? 'rim'
    : (() => {
        const zRoll = rng();
        return zRoll < threeShare ? 'three' : (zRoll < threeShare + rimShare ? 'rim' : 'mid');
      })();
  const defAdj = activeDefenseFactor(defTeam, defLineup, offTeam, actor, zone, isClutch, gameNum);

  // CHANNEL 3 — Turnover / Ball Security
  let tovChance = actor.tovRate + defAdj.tovDelta + Math.max(0, fitPenalty * 0.017) - (offTeam.fit.counts.creator >= 2 ? 0.016 : 0);
  if (hasPaceSpace) tovChance += 0.012;
  if (hasMotion && offTeam.fit.counts.creator >= 2) tovChance -= 0.012;
  if (offTeam.fit.issues.some(i => i.label === 'No Floor General')) tovChance += 0.022;
  if (actor.fatigue >= 2.5) tovChance += 0.014;
  if (hasHelioCoach && isPrimary && defTeam.coverage === 'blitz') tovChance += 0.024;
  if (defTeam.signatureId === 'press' && offTeam.fit.counts.creator < 2) tovChance += 0.028;
  if (rule?.id === 'R18' && actor.flags.usage && gameNum >= 5) tovChance += 0.015;
  tovChance = clamp(finite(tovChance, 0.14), 0.055, 0.30);

  if (rng() < tovChance) {
    aBox.tov++;
    if (rng() < 0.58) {
      const stealer = weightedPick(defLineup, defLineup.map(p => p.stlRate), rng);
      defBox.get(stealer.id).stl++;
      channels.tov -= 0.52;
    } else {
      channels.tov -= 0.35;
    }
    return { pts: 0, turnover: true, offensiveRebound: false };
  }

  // Shooting foul check -> authentic free throws (no inflated magic points!)
  let foulChance = (zone === 'rim' ? actor.ftRate * 0.58 : zone === 'mid' ? actor.ftRate * 0.24 : actor.ftRate * 0.06);
  if (defTeam.rosterMap.get(defTeam.stopperId)?.foulWear >= 2.0 && defAdj.isShadowed) foulChance += 0.04;
  const isHack = defTeam.signatureId === 'hack' && isClutch && finite(actor.ftPct, 0.75) < 0.68;
  if (isHack) foulChance += 0.18;
  if (rng() < clamp(finite(foulChance, 0.08), 0.02, isHack ? 0.42 : 0.28)) {
    const fts = zone === 'three' && !isHack ? 3 : 2;
    let pts = 0;
    const ftProb = clamp(finite(actor.ftPct, 0.75) - wearPenalty * 0.4, 0.40, 0.94);
    let lastFtMissed = false;
    for (let i = 0; i < fts; i++) {
      aBox.fta++;
      const made = rng() < ftProb;
      if (made) { aBox.ftm++; pts++; }
      if (i === fts - 1) lastFtMissed = !made;
    }
    aBox.pts += pts;
    const fouler = weightedPick(defLineup, defLineup.map(p => finite(p.foulWear, 0) + (p.id === defTeam.stopperId ? 1.4 : 0.8)), rng);
    defBox.get(fouler.id).pf++;
    if (zone === 'rim') channels.paint += pts;
    else if (zone === 'three') channels.three += pts;
    // Only the final FT miss is live for a rebound
    if (lastFtMissed && rng() < 0.14) {
      const oreb = weightedPick(offLineup, offLineup.map(p => p.orebRate), rng);
      offBox.get(oreb.id).oreb++;
      offBox.get(oreb.id).reb++;
      channels.glass += 0.45;
      return { pts, turnover: false, offensiveRebound: true };
    }
    return { pts, turnover: false, offensiveRebound: false };
  }

  // CHANNELS 1 & 2 — Field Goal Attempt (strictly grounded zone efficiency, NEVER 65-72% 3PT!)
  let makeProb = zone === 'rim' ? actor.rimFgPct : (zone === 'mid' ? actor.midFgPct : actor.threePct);
  makeProb += defAdj.fgDelta + teamSpacingDelta + continuityDelta + hotBoost - wearPenalty;
  // Offense quality & Board-Par calibration delta (subtle, stays inside realistic shooting bands)
  makeProb += offPowerShift * 0.0175 - fitPenalty * 0.0145;
  if (hasMotion && offTeam.fit.counts.creator >= 2 && zone === 'three') makeProb += 0.032;
  if (hasHelioCoach && isPrimary && offTeam.fit.counts.shooter >= 3 && defTeam.coverage !== 'blitz') makeProb += 0.034;
  if (hasSpurs && zone !== 'mid') makeProb += 0.028;
  if (hasSevenSec && gameNum >= 4 && !defTeam.systems.has('seven-seconds')) makeProb += 0.020;
  if (offTeam.signatureId === 'small' && isClutch && zone === 'three') makeProb += 0.024;
  if (offTeam.fit.issues.some(i => i.label === 'Clogged Paint') && zone === 'rim') makeProb -= 0.068;
  if (offTeam.fit.issues.some(i => i.label === 'No Floor General')) makeProb -= 0.024;
  const clutchMult = (rule?.id === 'R05' ? 0.14 : 0.08) + ((offTeam.signatureId === 'crowd' || defTeam.signatureId === 'crowd') ? 0.04 : 0);
  if (isClutch) makeProb += actor.clutchImpact * clutchMult;
  if (rule?.id === 'R01' && zone === 'three') makeProb -= 0.016;
  if (rule?.id === 'R01' && defLineup.some(p => p.flags.stopper) && zone !== 'rim') makeProb -= 0.010;
  if (rule?.id === 'R02') { makeProb += 0.012; if (zone === 'rim') makeProb += 0.008; }
  if (rule?.id === 'R03' && zone === 'three') makeProb += 0.022;
  if (rule?.id === 'R04' && zone === 'rim') makeProb += 0.025;
  if (rule?.id === 'R04' && zone === 'rim' && defLineup.some(p => p.flags.anchor)) makeProb -= 0.018;
  if (rule?.id === 'R08' && actor.capCost <= 2) makeProb += 0.025;
  if (rule?.id === 'R12' && offTeam.fit.counts.shooter >= 4) makeProb += 0.018;
  if (rule?.id === 'R14' && offTeam.sameEraBonus) makeProb += 0.018;
  if (offTeam.fit.counts.shooter === 0 && zone === 'rim') makeProb -= 0.025;

  // Hard realism guardrails per zone (impossible to average 70% from 3!)
  makeProb = zone === 'rim' ? clamp(finite(makeProb, 0.56), 0.34, 0.78)
    : zone === 'mid' ? clamp(finite(makeProb, 0.40), 0.24, 0.56)
      : clamp(finite(makeProb, 0.34), 0.16, 0.49);

  // Record attempt in BOTH box score & zone shot chart
  aBox.fga++;
  if (zone === 'rim') { aBox.paintA++; zones.paint.a++; }
  else if (zone === 'mid') { aBox.midA++; zones.mid.a++; }
  else { aBox.tpa++; zones.three.a++; }

  // Block check on rim/mid attempts
  const blockProb = zone === 'rim'
    ? clamp(finite(defLineup.reduce((s, p) => s + finite(p.blkRate, 0), 0) * 0.48, 0.05), 0.02, 0.16)
    : (zone === 'mid' ? 0.02 : 0.004);
  if (rng() < blockProb) {
    const blocker = weightedPick(defLineup, defLineup.map(p => p.blkRate), rng);
    defBox.get(blocker.id).blk++;
    if (defAdj.isShadowed) aBox.clampedShots++;
    if (zone === 'rim') channels.paint -= 0.3;
    const rebDef = rng() < 0.70;
    if (rebDef) {
      const dr = weightedPick(defLineup, defLineup.map(p => p.drebRate), rng);
      defBox.get(dr.id).dreb++; defBox.get(dr.id).reb++;
      return { pts: 0, turnover: false, offensiveRebound: false };
    }
    const or = weightedPick(offLineup, offLineup.map(p => p.orebRate), rng);
    offBox.get(or.id).oreb++; offBox.get(or.id).reb++;
    channels.glass += 0.55;
    return { pts: 0, turnover: false, offensiveRebound: true };
  }

  if (rng() < makeProb) {
    const pts = zone === 'three' ? 3 : 2;
    aBox.fgm++;
    aBox.pts += pts;
    if (zone === 'rim') { aBox.paintM++; zones.paint.m++; channels.paint += pts; }
    else if (zone === 'mid') { aBox.midM++; zones.mid.m++; }
    else { aBox.tpm++; zones.three.m++; channels.three += pts; }
    if (isSecondChance) channels.glass += pts * 0.65;

    // Assist attribution
    const assistChance = hasSpurs ? 0.70 : (zone === 'three' ? 0.72 : (zone === 'rim' ? 0.56 : 0.36));
    const mates = offLineup.filter(p => p.id !== actor.id);
    if (mates.length && rng() < assistChance) {
      const passer = weightedPick(mates, mates.map(p => p.astRate), rng);
      offBox.get(passer.id).ast++;
    }
    return { pts, turnover: false, offensiveRebound: false };
  }

  // Miss tracking for raw-stat HOT / COLD_LOOKS / COLD_CLAMPED chips
  if (zone === 'three' && !defAdj.isShadowed && defTeam.coverage !== 'switch') aBox.openThreeMiss++;
  else if (defAdj.isShadowed) aBox.clampedShots++;

  // CHANNEL 4 — Rebound / 2nd Chance
  const offOreb = offLineup.reduce((s, p) => s + p.orebRate, 0) + (offTeam.coaches.has('grit-and-grind') ? 0.045 : 0) +
    (offTeam.systems.has('twin-towers') ? 0.05 : 0) + (lineupHeightAvg(offLineup) - lineupHeightAvg(defLineup)) * 0.012;
  const defDreb = defLineup.reduce((s, p) => s + p.drebRate, 0) + (defTeam.coverage === 'drop' ? 0.045 : 0) +
    (defTeam.coaches.has('grit-and-grind') ? 0.04 : 0) - (defTeam.coaches.has('pace-and-space') && !defTeam.fit.counts.anchor ? 0.04 : 0);
  const orebChance = clamp(
    finite(
      0.18 + (offOreb - defDreb * 0.42) * 0.46 + (zone === 'three' ? 0.025 : 0) +
        (defTeam.signatureId === 'small' ? (isClutch ? 0.06 : 0.035) : 0),
      0.22
    ),
    0.14,
    0.37
  );

  if (rng() < orebChance && !isSecondChance) {
    const oreb = weightedPick(offLineup, offLineup.map(p => p.orebRate), rng);
    offBox.get(oreb.id).oreb++;
    offBox.get(oreb.id).reb++;
    channels.glass += 0.65;
    return { pts: 0, turnover: false, offensiveRebound: true };
  }
  const dreb = weightedPick(defLineup, defLineup.map(p => p.drebRate), rng);
  defBox.get(dreb.id).dreb++;
  defBox.get(dreb.id).reb++;
  return { pts: 0, turnover: false, offensiveRebound: false };
}

function addMinutes(boxMap, lineup, mins) {
  for (const p of lineup) boxMap.get(p.id).min += mins;
}

export function simulateV3Game(yourPlayers, yourSixth, bossPlayers, {
  yourConfig = {}, bossConfig = {}, wearA = {}, wearB = {}, hotA = {}, hotB = {},
  game = 1, rule = { id: 'R00' }, seed = 'default', targetPowerShift = 0,
} = {}) {
  const rng = createSeededRng(`hoopduel:v3:game:${seed}:g${game}`);
  const teamA = buildTeamContext(yourPlayers, yourSixth, { ...yourConfig, powerOffset: 0 }, wearA, hotA);
  const teamB = buildTeamContext(bossPlayers, null, { ...bossConfig, powerOffset: targetPowerShift }, wearB, hotB);

  const boxA = new Map([...teamA.rosterMap.values()].map(p => [p.id, emptyBoxRow(p)]));
  const boxB = new Map([...teamB.rosterMap.values()].map(p => [p.id, emptyBoxRow(p)]));
  const zonesA = { paint: { m: 0, a: 0 }, mid: { m: 0, a: 0 }, three: { m: 0, a: 0 } };
  const zonesB = { paint: { m: 0, a: 0 }, mid: { m: 0, a: 0 }, three: { m: 0, a: 0 } };
  const chA = { paint: 0, three: 0, tov: 0, glass: 0 };
  const chB = { paint: 0, three: 0, tov: 0, glass: 0 };

  let pace = 97;
  if (rule?.id === 'R02') pace += 6;
  if (teamA.coaches.has('pace-and-space') || teamB.coaches.has('pace-and-space')) pace += 4;
  if (teamA.systems.has('seven-seconds') || teamB.systems.has('seven-seconds')) pace += 4;
  if (teamA.coaches.has('grit-and-grind') || teamB.coaches.has('grit-and-grind')) pace -= 5;
  const totalPoss = Math.round(clamp(pace + (rng() - 0.5) * 7, 88, 108));

  // Venue slight home/road flavor (neutral under R16; amplified on road vs Hostile Gym)
  const isUserHome = [3, 4, 6].includes(game);
  const homeA = rule?.id === 'R16' ? 0 : isUserHome ? 0.35 : (teamB.signatureId === 'crowd' ? -0.75 : -0.35);

  let scoreA = 0;
  let scoreB = 0;
  for (let i = 0; i < totalPoss; i++) {
    const frac = i / totalPoss;
    const isClutch = frac >= 0.88;
    const pickStint = team => (
      isClutch ? team.closingFive
        : frac >= 0.22 && frac < 0.36 ? team.benchLineupA
          : frac >= 0.44 && frac < 0.58 ? team.benchLineupB
            : frac >= 0.66 && frac < 0.80 ? team.benchLineupC
              : team.starters
    );
    const lineupA = pickStint(teamA);
    const lineupB = pickStint(teamB);
    const minSlice = 48 / totalPoss;
    addMinutes(boxA, lineupA, minSlice);
    addMinutes(boxB, lineupB, minSlice);

    let rA = resolveHalfPossession(teamA, teamB, lineupA, lineupB, boxA, boxB, chA, zonesA, rng, {
      isClutch, gameNum: game, rule, offPowerShift: homeA - targetPowerShift,
    });
    scoreA += rA.pts;
    if (rA.offensiveRebound) {
      rA = resolveHalfPossession(teamA, teamB, lineupA, lineupB, boxA, boxB, chA, zonesA, rng, {
        isClutch, gameNum: game, rule, offPowerShift: homeA - targetPowerShift, isSecondChance: true,
      });
      scoreA += rA.pts;
    }

    let rB = resolveHalfPossession(teamB, teamA, lineupB, lineupA, boxB, boxA, chB, zonesB, rng, {
      isClutch, gameNum: game, rule, offPowerShift: -homeA + targetPowerShift,
    });
    scoreB += rB.pts;
    if (rB.offensiveRebound) {
      rB = resolveHalfPossession(teamB, teamA, lineupB, lineupA, boxB, boxA, chB, zonesB, rng, {
        isClutch, gameNum: game, rule, offPowerShift: -homeA + targetPowerShift, isSecondChance: true,
      });
      scoreB += rB.pts;
    }
  }

  let overtime = false;
  let otCount = 0;
  while (scoreA === scoreB && otCount < 4) {
    overtime = true;
    otCount++;
    const otPoss = 10;
    for (let i = 0; i < otPoss; i++) {
      addMinutes(boxA, teamA.closingFive, 5 / otPoss);
      addMinutes(boxB, teamB.closingFive, 5 / otPoss);
      const rA = resolveHalfPossession(teamA, teamB, teamA.closingFive, teamB.closingFive, boxA, boxB, chA, zonesA, rng, {
        isClutch: true, gameNum: game, rule, offPowerShift: homeA - targetPowerShift,
      });
      scoreA += rA.pts;
      const rB = resolveHalfPossession(teamB, teamA, teamB.closingFive, teamA.closingFive, boxB, boxA, chB, zonesB, rng, {
        isClutch: true, gameNum: game, rule, offPowerShift: -homeA + targetPowerShift,
      });
      scoreB += rB.pts;
    }
  }
  if (scoreA === scoreB) {
    // Guaranteed tie-breaker free throw derived cleanly into box score
    const shooter = rng() < 0.5 ? { team: 'A', box: boxA.get(teamA.primaryId) } : { team: 'B', box: boxB.get(teamB.primaryId) };
    shooter.box.fta++; shooter.box.ftm++; shooter.box.pts++;
    if (shooter.team === 'A') scoreA++; else scoreB++;
  }

  // Quiet background wear accumulation (steeper for 5-man ironman & two-way 👑+🛡️ load!)
  const ironman = teamA.systems.has('thibs-ironman');
  const wearDeltaA = {};
  for (const p of teamA.starters) {
    const mins = boxA.get(p.id).min;
    const twoWay = p.id === teamA.primaryId && p.id === teamA.stopperId;
    const baseLoad = teamA.sixth ? 0.58 : 0.96;
    const wearMult = ironman ? 0.55 : (twoWay ? 1.42 : 1.0);
    const deadLegsMult = rule?.id === 'R18' && p.flags.usage ? 1.35 : 1.0;
    const foulAdd = boxA.get(p.id).pf >= 4 ? 0.85 : (boxA.get(p.id).pf >= 3 ? 0.35 : 0);
    wearDeltaA[p.id] = {
      fatigue: Number(((mins / 36) * baseLoad * wearMult * deadLegsMult).toFixed(2)),
      foul: Number((foulAdd + (twoWay ? 0.25 : 0)).toFixed(2)),
    };
  }
  if (teamA.sixth) {
    wearDeltaA[teamA.sixth.id] = { fatigue: 0.35, foul: boxA.get(teamA.sixth.id).pf >= 4 ? 0.6 : 0.1 };
  }
  const wearDeltaB = {};
  for (const p of teamB.starters) {
    const gritAdd = teamA.coaches.has('grit-and-grind') ? 0.25 : 0;
    const deadLegsMult = rule?.id === 'R18' && p.flags.usage ? 1.35 : 1.0;
    wearDeltaB[p.id] = {
      fatigue: Number(((0.75 + gritAdd) * deadLegsMult).toFixed(2)),
      foul: boxB.get(p.id).pf >= 4 ? 0.7 : 0.15,
    };
  }

  const formatRows = (map, roster) => roster
    .map(p => map.get(p.id))
    .map(r => ({ ...r, min: Math.round(r.min) }));
  const yourBox = formatRows(boxA, teamA.sixth ? [...teamA.starters, teamA.sixth] : teamA.starters);
  const theirBox = formatRows(boxB, teamB.starters);
  const repPtsA = [...boxA.values()].filter(r => r.isReplacement).reduce((s, r) => s + r.pts, 0);
  const repPtsB = [...boxB.values()].filter(r => r.isReplacement).reduce((s, r) => s + r.pts, 0);

  return {
    game,
    userWon: scoreA > scoreB,
    scoreFor: scoreA,
    scoreAgainst: scoreB,
    overtime,
    yourBox,
    theirBox,
    benchPtsFor: repPtsA,
    benchPtsAgainst: repPtsB,
    zones: { your: zonesA, their: zonesB },
    channels: {
      paint: Math.round(chA.paint - chB.paint),
      three: Math.round(chA.three - chB.three),
      tov: Math.round(chA.tov - chB.tov),
      glass: Math.round(chA.glass - chB.glass),
    },
    wearDeltaA,
    wearDeltaB,
    diagnostic: `${yourBox.reduce((s, r) => s + r.tpm, 0)}/${yourBox.reduce((s, r) => s + r.tpa, 0)} from three · ${yourBox.reduce((s, r) => s + r.tov, 0)} TOV`,
    keyPlay: overtime ? 'Decided in overtime crunch time.' : null,
  };
}

// Aggregate G1-G2 raw public box scores into HOT / COLD·LOOKS / COLD·CLAMPED / GASSED / FOUL TROUBLE chips
// Strictly ZERO hidden OVR used! Never uses 🔥 (reserved for Continuity).
export function analyzePostG2(games, yourRoster, bossRoster, wearA = {}, wearB = {}, { round = 1, yourConfig = {}, bossConfig = {}, rule = null } = {}) {
  const sum = {
    paint: games.reduce((s, g) => s + g.channels.paint, 0),
    three: games.reduce((s, g) => s + g.channels.three, 0),
    tov: games.reduce((s, g) => s + g.channels.tov, 0),
    glass: games.reduce((s, g) => s + g.channels.glass, 0),
  };
  const aggZones = side => {
    const z = { paint: { m: 0, a: 0 }, mid: { m: 0, a: 0 }, three: { m: 0, a: 0 } };
    for (const g of games) {
      for (const k of ['paint', 'mid', 'three']) {
        z[k].m += g.zones[side][k].m;
        z[k].a += g.zones[side][k].a;
      }
    }
    return z;
  };
  const zones = { your: aggZones('your'), their: aggZones('their') };

  const computeChips = (roster, boxKey, wearMap) => {
    const chips = {};
    for (const p of roster) {
      const rows = games.flatMap(g => g[boxKey].filter(r => r.playerId === p.id));
      const gp = Math.max(1, rows.length);
      const pts = rows.reduce((s, r) => s + r.pts, 0);
      const fga = rows.reduce((s, r) => s + r.fga, 0);
      const fta = rows.reduce((s, r) => s + r.fta, 0);
      const tpa = rows.reduce((s, r) => s + r.tpa, 0);
      const tpm = rows.reduce((s, r) => s + r.tpm, 0);
      const tov = rows.reduce((s, r) => s + r.tov, 0);
      const clamped = rows.reduce((s, r) => s + (r.clampedShots || 0), 0);
      const openMiss = rows.reduce((s, r) => s + (r.openThreeMiss || 0), 0);
      const ts = (fga + 0.44 * fta) > 0 ? pts / (2 * (fga + 0.44 * fta)) : 0;
      const ppg = pts / gp;
      const tpp = tpa > 0 ? tpm / tpa : 0;

      let state = null;
      let label = null;
      if ((ppg >= 24 && ts >= 0.59) || (tpa >= 5 && tpp >= 0.48)) {
        state = 'HOT'; label = 'HOT';
      } else if ((tpa >= 6 && tpp <= 0.25 && openMiss >= 2) || (fga >= 12 && ts <= 0.45 && clamped < 2)) {
        state = 'COLD_LOOKS'; label = 'COLD · LOOKS';
      } else if ((fga >= 10 && ts <= 0.46 && (clamped >= 2 || tov / gp >= 3.2))) {
        state = 'COLD_CLAMPED'; label = 'COLD · CLAMPED';
      }

      const statLine = tpa >= 4
        ? `${ppg.toFixed(0)} PPG · ${tpm}/${tpa} 3PT`
        : `${ppg.toFixed(0)} PPG · ${Math.round(ts * 100)}% TS`;
      const wear = wearMap?.[p.id] || { fatigue: 0, foul: 0 };
      const wearBadge = wear.foul >= 1.55 ? 'FOUL TROUBLE' : (wear.fatigue >= 2.15 ? 'GASSED' : null);

      chips[p.id] = { state, label, wearBadge, statLine, ppg, ts };
    }
    return chips;
  };

  const yourChips = computeChips(yourRoster, 'yourBox', wearA);
  const theirChips = computeChips(bossRoster, 'theirBox', wearB);

  // Live Opponent G3 Adaptation driven strictly by raw G1-G2 box-score output!
  const hotUser = yourRoster.find(p => yourChips[p.id]?.state === 'HOT');
  const hotBoss = bossRoster.find(p => theirChips[p.id]?.state === 'HOT');
  const yourPrimary = yourRoster.find(p => p.id === yourConfig.primaryId) || yourRoster[0];
  const userThreePct = zones.your.three.a > 0 ? zones.your.three.m / zones.your.three.a : 0;
  const userPaintEdge = sum.paint;
  const sharper = round >= 8 || rule?.id === 'R21';
  const ppgThresh = rule?.id === 'R21' ? 22 : 26;
  const threeThresh = rule?.id === 'R21' ? 0.36 : 0.40;
  const paintThresh = rule?.id === 'R21' ? 6 : 10;

  let nextCoverage = bossConfig.coverage || 'switch';
  let chyron = '';
  const nextGame = games.length + 1;
  if (hotUser && yourChips[hotUser.id].ppg >= ppgThresh && hotUser.id === yourPrimary.id) {
    nextCoverage = 'blitz';
    chyron = `${hotUser.name.split(' ').at(-1)} dropped ${yourChips[hotUser.id].ppg.toFixed(1)} PPG → Opponent shifts to BLITZ.`;
  } else if (userThreePct >= threeThresh && zones.your.three.a >= 30) {
    nextCoverage = 'switch';
    chyron = `Your five shot ${Math.round(userThreePct * 100)}% from three → Opponent switches hard on the arc.`;
  } else if (userPaintEdge >= paintThresh) {
    nextCoverage = 'drop';
    chyron = `You owned the paint (+${userPaintEdge}) → Opponent sinks into DROP coverage.`;
  } else {
    chyron = `Opponent stays in ${nextCoverage.toUpperCase()}${sharper ? ` with tighter Game ${nextGame} matchups.` : ` for Game ${nextGame}.`}`;
  }
  if (hotBoss) {
    chyron += ` Watch ${hotBoss.name.split(' ').at(-1)} (${theirChips[hotBoss.id].statLine}).`;
  }

  return {
    channels: sum,
    zones,
    yourChips,
    theirChips,
    adaptation: { coverage: nextCoverage, chyron },
  };
}

// Fast deterministic Board-Par calibration anchored off opening-cap builds.
// Returns per-round opponent power shift so:
//   Naive <= 8%, Smart 25%-35%, Elite 55%-65%, R14+ = 0%
export const DEFAULT_CALIBRATION_OFFSETS = Object.freeze({
  act1: [-1.85, -1.05, -0.45, -1.25],
  act2Base: -0.95,
  act2Step: 0.55,
  act2Quad: 0.22,
});

export function bossPowerShiftForRound(round, boardDifficulty = 0, ruleDifficulty = 0, curveId = DEFAULT_CAP_CURVE, offsets = DEFAULT_CALIBRATION_OFFSETS) {
  const r = Math.max(1, Math.floor(Number(round) || 1));
  const curveAdj = curveId === 'A_FLAT_18' ? -0.35 : (curveId === 'C_TRICKLE_21' ? 0.18 : 0);
  const envAdj = clamp(0.18 * (boardDifficulty + ruleDifficulty), -0.45, 0.45);
  if (r <= 4) {
    return offsets.act1[r - 1] + envAdj;
  }
  const extra = r - 4;
  return offsets.act2Base + extra * offsets.act2Step + (extra * extra) * offsets.act2Quad + curveAdj + envAdj;
}

export function buildBossConfigV3(bossPlayers, archId, coverage = 'switch') {
  const profs = bossPlayers.map(classifyDynastyProfile);
  const primaryIdx = profs.reduce((best, p, i) => (p.publicScoring > profs[best].publicScoring ? i : best), 0);
  const stopperIdx = profs.reduce((best, p, i) => {
    const score = p.publicDefense - (i === primaryIdx ? 3 : 0);
    const bestScore = profs[best].publicDefense - (best === primaryIdx ? 3 : 0);
    return score > bestScore ? i : best;
  }, 0);
  const secondaryIdx = profs.reduce((best, p, i) => {
    if (i === primaryIdx) return best;
    if (best === primaryIdx) return i;
    return p.publicCreation > profs[best].publicCreation ? i : best;
  }, primaryIdx === 0 ? 1 : 0);
  return {
    primaryId: bossPlayers[primaryIdx].id,
    stopperId: bossPlayers[stopperIdx].id,
    secondaryId: bossPlayers[secondaryIdx].id,
    coverage,
    coaches: archId === 'splash-dynasty' ? ['pace-and-space'] : archId === 'paint-bruisers' ? ['grit-and-grind'] : archId === 'iso-superteam' ? ['heliocentric-spread'] : [],
    systems: archId === 'lockdown-factory' ? ['no-threes'] : archId === 'small-ball-chaos' ? ['seven-seconds'] : [],
  };
}
