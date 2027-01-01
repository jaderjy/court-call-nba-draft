// Pure-JS Dynasty v3 Possession-First Simulation Engine
// Powered by shared/possessionKernel.js + shared/simProfiles.js (phase C unification).
// Browser & Node parity, zero Node-only imports, deterministic SHA-256 + sfc32 PRNG.

import { createSeededRng } from './dynastyEngine.js';
import { buildSimProfile, classifyDynastyProfile, evaluateV3Fit } from './dynastyV3Profile.js';
import { DEFAULT_CAP_CURVE } from './dynastyV3Catalog.js';
import { draftPrice } from './dynastyLineup.js';
import { optionCost, shadowMatchup } from './teamRoles.js';
import { getSimProfile } from './simProfiles.js';
import {
  clamp,
  compileLineupContext,
  finite,
  makeReplacementPlayer,
  reduceEventsToBox,
  resolveSinglePossession,
} from './possessionKernel.js';

// Shared replacement-level bench (3 slots matching guard/wing/big positions)
// Guaranteed finite values with fatigue = 0, foulWear = 0 (never produces NaN).
const REPLACEMENT_BENCH = [
  { ...makeReplacementPlayer(1), id: '__rep_g', name: 'Bench SG' },
  { ...makeReplacementPlayer(2), id: '__rep_f', name: 'Bench SF' },
  { ...makeReplacementPlayer(4), id: '__rep_c', name: 'Bench C' },
];

const REPLACEMENT_META = REPLACEMENT_BENCH.map(rp => ({
  id: rp.id,
  name: rp.name,
  capCost: 0,
  ftPctSim: rp.ftPctSim,
  clutchImpact: -0.05,
  flags: classifyDynastyProfile({
    id: rp.id,
    primaryPos: rp.pos,
    eligiblePos: [rp.pos],
    stats: { height: `${Math.floor(rp.heightIn / 12)}'${rp.heightIn % 12}"`, ppg: 7.5, rpg: rp.pos === 'C' ? 4.5 : 2.5, apg: 1.5, threesAttempted: rp.pos === 'C' ? 0.4 : 2.0, threePercent: 0.335 },
    ratings: { offense: 72, defense: 72, playmaking: 70, rebounding: 72, clutch: 70 },
  }),
  isStarter: false,
  isSixthMan: false,
  isReplacement: true,
  fatigue: 0,
  foulWear: 0,
  hotState: null,
  ovr: 72,
}));

const ADAPTED_PLAYER_CACHE = new WeakMap();

// Chapter-aware adapter: starts from compiled BRef SimProfile (shared/simProfiles.js)
// and layers chapter-specific season overrides from Dynasty's 540-card catalog.
function buildBaseAdaptedDynastyPlayer(player) {
  const chap = buildSimProfile(player);
  const base = getSimProfile({
    id: player.basePlayerKey || player.id,
    nbaId: player.nbaId,
    name: player.name,
    primaryPos: player.primaryPos,
    stats: player.stats,
    ratings: player.ratings,
  });
  const s = player?.stats || {};
  const r = player?.ratings || {};

  // Use chapter-specific FT%, 3P%, 3PA share, and usage so season variants &
  // Hand Him the Keys pre-prime -> prime jumps remain distinct and authentic.
  const ftPctSim = s.freeThrowPercent != null
    ? clamp(Number(s.freeThrowPercent), 0.42, 0.94)
    : finite(base?.ftPctSim, chap.ftPct);

  const hasChapThree = s.threePercent != null && (s.threesAttempted ?? 0) >= 0.6;
  const threePct = hasChapThree
    ? clamp(finite(base?.threePct, chap.threePct) * 0.35 + chap.threePct * 0.65, 0.18, 0.455)
    : clamp(finite(base?.threePct, chap.threePct), 0.18, 0.455);

  const hasChapThreeVol = s.threesAttempted != null;
  const threeShare = hasChapThreeVol
    ? clamp(finite(base?.threeShare, chap.threeShare) * 0.35 + chap.threeShare * 0.65, 0.01, 0.66)
    : clamp(finite(base?.threeShare, chap.threeShare), 0.01, 0.66);

  const maxRim = Math.max(0.08, 0.94 - threeShare);
  const rimShare = clamp(finite(base?.rimShare, chap.rimShare), 0.08, maxRim);

  const usage = s.usage != null
    ? clamp(finite(base?.usage, chap.usg) * 0.35 + chap.usg * 0.65, 0.11, 0.40)
    : clamp(finite(base?.usage, chap.usg), 0.11, 0.40);

  // Subtle chapter caliber scaling (pre-prime OVR 79-85 vs prime OVR 94-99, $1 vs $5)
  const offOvr = Number(r.offense ?? player?.ovr ?? 86);
  const defOvr = Number(r.defense ?? player?.ovr ?? 80);
  const plyOvr = Number(r.playmaking ?? 76);
  const offShift = clamp((offOvr - 86) * 0.0028, -0.045, 0.035);
  const defShift = clamp((defOvr - 80) * 0.0055, -0.08, 0.08);
  const plyShift = clamp((plyOvr - 76) * 0.0045, -0.07, 0.07);

  const baseVec = {
    ...(base || {}),
    id: player.id,
    nbaId: Number(player.nbaId || base?.nbaId || 0),
    name: player.name,
    pos: chap.pos,
    posGroup: chap.flags.group,
    heightIn: chap.height,
    usage,
    rimShare,
    threeShare,
    midShare: Math.max(0.03, 1 - rimShare - threeShare),
    rimPct: clamp(finite(base?.rimPct, chap.rimFgPct) + offShift, 0.48, 0.80),
    midPct: clamp(finite(base?.midPct, chap.midFgPct) + offShift * 0.85, 0.30, 0.56),
    threePct: clamp(threePct + offShift * 0.55, 0.18, 0.455),
    ftPctSim,
    freeThrowPercent: s.freeThrowPercent != null ? Number(s.freeThrowPercent) : (base?.freeThrowPercent ?? null),
    creation: clamp(finite(base?.creation, 0.45) + plyShift * 0.65 + offShift * 2.0, 0.10, 0.98),
    passing: clamp(finite(base?.passing, 0.45) + plyShift * 0.85, 0.08, 0.98),
    perimeterDefense: clamp(finite(base?.perimeterDefense, 0.50) + defShift, 0.14, 0.99),
    interiorDefense: clamp(finite(base?.interiorDefense, 0.50) + defShift, 0.14, 0.99),
    helpDefense: clamp(finite(base?.helpDefense, 0.50) + defShift * 0.8, 0.14, 0.98),
    switchDefense: clamp(finite(base?.switchDefense, 0.50) + defShift * 0.85, 0.14, 0.98),
    offensiveRebound: clamp(finite(base?.offensiveRebound, chap.orebRate * 4.5), 0.08, 0.98),
    defensiveRebound: clamp(finite(base?.defensiveRebound, chap.drebRate * 2.2), 0.12, 0.98),
    isReplacement: false,
  };

  const baseMeta = {
    id: player.id,
    name: player.name,
    capCost: draftPrice({ capCost: 3, ...player }),
    ftPctSim,
    clutchImpact: chap.clutchImpact,
    flags: chap.flags,
    isReplacement: false,
    ovr: Number(player.ovr ?? 84),
  };

  return { baseVec, baseMeta };
}

function adaptDynastyPlayer(player, { isSixthMan = false, wear = {}, hotCold = {} } = {}) {
  let cached = player && typeof player === 'object' ? ADAPTED_PLAYER_CACHE.get(player) : null;
  if (!cached) {
    cached = buildBaseAdaptedDynastyPlayer(player);
    if (player && typeof player === 'object') ADAPTED_PLAYER_CACHE.set(player, cached);
  }
  const fatigue = clamp(Number(wear?.[player.id]?.fatigue || 0), 0, 6);
  const foulWear = clamp(Number(wear?.[player.id]?.foul || 0), 0, 4);
  return {
    simVec: { ...cached.baseVec, isSixthMan, fatigue, foulWear },
    meta: {
      ...cached.baseMeta,
      isStarter: !isSixthMan,
      isSixthMan,
      fatigue,
      foulWear,
      hotState: hotCold?.[player.id] || null,
    },
  };
}

function emptyBoxRow(meta) {
  return {
    playerId: meta.id,
    name: meta.name,
    isSixthMan: Boolean(meta.isSixthMan),
    isReplacement: Boolean(meta.isReplacement),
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
    paintM: 0,
    paintA: 0,
    midM: 0,
    midA: 0,
    clampedShots: 0,
    openThreeMiss: 0,
  };
}

function buildTeamContext(players, sixthMan, config = {}, wear = {}, hotCold = {}) {
  const starterPairs = players.map(p => adaptDynastyPlayer(p, { isSixthMan: false, wear, hotCold }));
  const starters = starterPairs.map(x => x.simVec);
  const hasIronman = (config.systems || []).includes('thibs-ironman');
  const sixthPair = sixthMan && !hasIronman
    ? adaptDynastyPlayer(sixthMan, { isSixthMan: true, wear, hotCold })
    : null;
  const sixth = sixthPair ? sixthPair.simVec : null;

  const metaMap = new Map();
  for (const x of starterPairs) metaMap.set(x.meta.id, x.meta);
  if (sixthPair) metaMap.set(sixthPair.meta.id, sixthPair.meta);
  for (const rm of REPLACEMENT_META) metaMap.set(rm.id, rm);

  const fit = evaluateV3Fit(players, { coaches: config.coaches || [], systems: config.systems || [], strategy: Boolean(config.strategy) });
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

  // Balanced 4-rest-stint rotation summing to 48 min per slot (every starter plays ~38 min,
  // comfortably inside [33, 41], and replacement bench logs real minutes & points).
  const [repG, repF, repC] = REPLACEMENT_BENCH;
  const benchA = sixth ? [sixth, repG, starters[2], starters[3], starters[4]] : [repG, repF, starters[2], starters[3], starters[4]];
  const benchB = sixth ? [starters[0], starters[1], sixth, repF, repC] : [starters[0], starters[1], repF, repG, repC];
  const benchC = sixth ? [repG, starters[1], sixth, starters[3], repC] : [repG, starters[1], repF, starters[3], repC];
  const benchD = sixth ? [starters[0], repG, starters[2], sixth, starters[4]] : [starters[0], repG, starters[2], repF, starters[4]];

  const eraCounts = {};
  for (const x of starterPairs) {
    const era = x.meta.flags?.era;
    if (era) eraCounts[era] = (eraCounts[era] || 0) + 1;
  }
  const sameEraBonus = Math.max(0, ...Object.values(eraCounts)) >= 3;

  return {
    starters,
    sixth,
    closingFive,
    closingOutId,
    benchStints: [benchA, benchB, benchC, benchD],
    metaMap,
    fit,
    coaches,
    systems,
    primaryId,
    stopperId,
    secondaryId,
    coverage: ['drop', 'switch', 'blitz'].includes(config.coverage) ? config.coverage : 'switch',
    powerOffset: Number(config.powerOffset || 0),
    continuityStacks: Number(config.continuityStacks || 0),
    teamOvr: config.teamOvr != null && Number.isFinite(Number(config.teamOvr)) ? Number(config.teamOvr) : null,
    oopPenalty: Number(config.oopPenalty || 0),
    hotMult: Number(config.hotMult || 1),
    sameEraBonus,
    filmRoom: Boolean(config.filmRoom),
    strategy: Boolean(config.strategy),
    signatureId: config.signatureId || null,
    avgOvr: starters.reduce((s, p) => s + (metaMap.get(p.id)?.ovr || 84), 0) / Math.max(1, starters.length),
  };
}

const TEAM_OVR_LOGIT = 0.055;
const OOP_LOGIT = 0.012;
const COVERAGE_BONUS = Object.freeze({ blitz: 0.31, drop: 0.05, edge: 0.05 });
const POINTS_PER_LOGIT = 20; // points a game one unit of team log-odds is worth
const CONTINUITY_LOGIT = 0.012;
const CONTINUITY_CAP = 0.05;

// Compute team-level log-odds bonus passed to compileLineupContext
function computeTeamOffBonus(team, { rule, offPowerShift, isClutch, gameNum }) {
  const hasSpurs = team.systems.has('spurs-motion');
  const fitPenalty = team.fit.issues
    .filter(it => it.label !== 'No Rim Anchor')
    .reduce((s, it) => s + finite(it.penalty, 0), 0);
  const fitLogit = -fitPenalty * 0.068;
  const contBonus = Math.min(CONTINUITY_CAP * (hasSpurs ? 1.4 : 1), team.continuityStacks * CONTINUITY_LOGIT * (hasSpurs ? 2 : 1));
  const powerLogit = offPowerShift * 0.056 - (team.roleCost || 0) / POINTS_PER_LOGIT;
  // Team OVR (ratings plus fit tags, the number shown after each round) and Dynasty's slot
  // penalties (1 = stretch spot, 5 = wrong spot) both move the sim, so the breakdown is honest.
  const lineupLogit = (team.teamOvr == null ? 0 : clamp(team.teamOvr - 86, -12, 12) * TEAM_OVR_LOGIT) - team.oopPenalty * OOP_LOGIT;
  const ruleLogit =
    (rule?.id === 'R02' ? 0.04 : 0) +
    (rule?.id === 'R12' && team.fit.counts.shooter >= 4 ? 0.065 : 0) +
    (rule?.id === 'R14' && team.sameEraBonus ? 0.065 : 0) +
    (isClutch && team.signatureId === 'crowd' ? 0.02 : 0) +
    (gameNum >= 4 && team.systems.has('seven-seconds') ? 0.045 : 0);
  // Subtle baseline offset (+0.04 logit) paired with symmetric rim/mid parity below
  // keeps Dynasty games inside ~106-114 modern PPG while holding 3PT% realistic (~36-38%).
  return 0.04 + contBonus + powerLogit + fitLogit + lineupLogit + ruleLogit;
}

// Left alone, the shared kernel's Blitz loses 8-9 points a game to every opponent, so it is never a
// real choice and an opponent "adjusting" into it handed the player the series. This levels the three
// coverages for Dynasty and makes the matchup decide which one is best.
function coverageMatchup(coverage, offFit) {
  const { shooter, usage, creator, big } = offFit.counts;
  if (coverage === 'blitz') return COVERAGE_BONUS.blitz + (usage >= 2 ? COVERAGE_BONUS.edge : 0) - (creator >= 3 ? COVERAGE_BONUS.edge : 0);
  if (coverage === 'drop') return COVERAGE_BONUS.drop + (big >= 2 ? COVERAGE_BONUS.edge : 0) - (shooter >= 4 ? COVERAGE_BONUS.edge : 0);
  return (shooter >= 4 ? COVERAGE_BONUS.edge : 0) - (big >= 2 ? COVERAGE_BONUS.edge : 0);
}

function computeTeamDefBonus(defTeam, defLineup, { rule, isClutch, gameNum, offTeam }) {
  let bonus = coverageMatchup(defTeam.coverage, offTeam.fit);
  // Missing rim anchor hurts team interior defense
  if (defTeam.fit.issues.some(i => i.label === 'No Rim Anchor')) bonus -= 0.032;
  if (defTeam.coaches.has('grit-and-grind')) bonus += 0.028;
  if (defTeam.coaches.has('pace-and-space') && !defTeam.fit.counts.anchor) bonus -= 0.022;
  if (defTeam.systems.has('twin-towers') && defLineup.filter(p => p.pos === 'C').length >= 2) bonus += 0.024;
  if (defTeam.systems.has('switch-heavy-lab')) bonus += 0.018;
  if (defTeam.filmRoom) bonus += 0.022;
  if (rule?.id === 'R01' && defLineup.some(p => defTeam.metaMap.get(p.id)?.flags?.stopper)) bonus += 0.018;
  if (defTeam.signatureId === 'drop') bonus += 0.015;
  if (isClutch && defTeam.signatureId === 'crowd') bonus += 0.020;
  if (gameNum >= 4 && defTeam.systems.has('no-threes')) bonus += Math.min(0.03, defTeam.fit.counts.nonshooter * 0.01);
  return bonus;
}

// Build Dynasty v3 tactical hooks for a single possession
function buildPossessionHooks(offTeam, defTeam, offLineup, defLineup, offBox, defBox, chOff, zonesOff, {
  isClutch, gameNum, rule,
}) {
  const hasSpurs = offTeam.systems.has('spurs-motion');
  const hasMotion = offTeam.coaches.has('motion-read');
  const hasHelioCoach = offTeam.coaches.has('heliocentric-spread');
  const hasPaceSpace = offTeam.coaches.has('pace-and-space');
  const hasGrit = offTeam.coaches.has('grit-and-grind');
  const hasNoCenter = !offTeam.fit.counts.pureCenter && offLineup.every(p => p.pos !== 'C');
  const hasSevenSec = offTeam.systems.has('seven-seconds') && hasNoCenter;
  const stopperOnCourt = defLineup.some(p => p.id === defTeam.stopperId);
  const stopperMeta = defTeam.metaMap.get(defTeam.stopperId);
  // Strategy rules: a stopper 7+ inches off their #1 Option's height guards someone closer to his size.
  const shadowedId = defTeam.shadow?.targetId ?? offTeam.primaryId;
  const shadowStrength = defTeam.shadow?.strength ?? 1;

  let rimBias = 0;
  let midBias = 0;
  let threeBias = 0;
  if (hasPaceSpace) { threeBias += 0.28; rimBias -= 0.12; }
  if (hasSevenSec) { threeBias += 0.24; rimBias += 0.08; }
  if (hasGrit) { threeBias -= 0.24; rimBias += 0.18; }
  if (hasSpurs) threeBias += 0.10;
  if (offTeam.signatureId === 'small' && isClutch) { threeBias += 0.26; rimBias -= 0.12; }
  if (rule?.id === 'R03') threeBias += 0.18;
  if (rule?.id === 'R04') { rimBias += 0.20; threeBias -= 0.16; }

  let baseTovDelta = 0;
  if (hasPaceSpace) baseTovDelta += 0.008;
  if (hasMotion && offTeam.fit.counts.creator >= 2) baseTovDelta -= 0.012;
  if (!offTeam.fit.counts.creator) baseTovDelta += 0.018;
  if (defTeam.signatureId === 'press' && offTeam.fit.counts.creator < 2) baseTovDelta += 0.026;
  if (defTeam.filmRoom) baseTovDelta += 0.006;

  let baseOrbDelta = 0;
  if (offTeam.coaches.has('grit-and-grind')) baseOrbDelta += 0.16;
  if (offTeam.systems.has('twin-towers')) baseOrbDelta += 0.20;
  if (defTeam.coaches.has('grit-and-grind')) baseOrbDelta -= 0.15;
  if (defTeam.coaches.has('pace-and-space') && !defTeam.fit.counts.anchor) baseOrbDelta += 0.14;
  if (defTeam.signatureId === 'small') baseOrbDelta += isClutch ? 0.24 : 0.12;

  return {
    zoneBias: { rim: rimBias, mid: midBias, three: threeBias },
    orbDelta: baseOrbDelta,
    tovDelta(activeHandler, _defender, cov) {
      const isPrimary = activeHandler.id === offTeam.primaryId;
      const aMeta = offTeam.metaMap.get(activeHandler.id);
      let d = baseTovDelta;
      if (activeHandler.id === shadowedId && stopperOnCourt && stopperMeta && !stopperMeta.isReplacement) {
        d += (stopperMeta.flags?.stopper ? 0.014 : 0.004) * shadowStrength;
      }
      if (hasHelioCoach && isPrimary && cov === 'blitz') d += 0.022;
      if (defTeam.signatureId === 'box-one' && isPrimary) d += 0.014;
      if (rule?.id === 'R18' && aMeta?.flags?.usage && gameNum >= 5) d += 0.014;
      return d;
    },
    shooterLogitDelta(shooter, _defender, zone) {
      const sMeta = offTeam.metaMap.get(shooter.id);
      const isPrimary = shooter.id === offTeam.primaryId;
      // Symmetric rim/mid/3 parity (brings Dynasty into ~108-112 PPG modern band with ~46% FG / ~36.5% 3PT)
      let bonus = zone === 'rim' ? 0.34 : zone === 'mid' ? 0.26 : 0.04;

      // HOT / COLD momentum (bounded flavor, scaled by R23 hotMult)
      if (sMeta?.hotState === 'HOT') bonus += 0.075 * offTeam.hotMult;
      else if (sMeta?.hotState === 'COLD_CLAMPED') bonus -= 0.055 * offTeam.hotMult;

      // Stopper shadowing opponent #1 option
      if (shooter.id === shadowedId && stopperOnCourt && stopperMeta && !stopperMeta.isReplacement) {
        bonus -= (stopperMeta.flags?.stopper ? 0.12 : 0.05) * shadowStrength;
      }

      // Finals Wrinkles
      if (defTeam.signatureId === 'box-one') {
        bonus += isPrimary ? -0.15 : 0.065;
      }
      if (defTeam.signatureId === 'drop' && zone === 'three' && sMeta?.flags?.pullUpCreator) {
        bonus += 0.09;
      }
      if (offTeam.signatureId === 'small' && isClutch && zone === 'three') {
        bonus += 0.09;
      }

      // Coach & System offensive boosts
      if (hasPaceSpace && zone === 'three') bonus += 0.055;
      if (hasMotion && offTeam.fit.counts.creator >= 2 && zone === 'three') bonus += 0.08;
      if (hasHelioCoach && isPrimary && offTeam.fit.counts.shooter >= 3 && defTeam.coverage !== 'blitz') bonus += 0.09;
      if (offTeam.strategy && isPrimary && offTeam.fit.helioSysActive) bonus += 0.09;
      if (hasSpurs && zone !== 'mid') bonus += 0.06;
      if (defTeam.systems.has('no-threes') && zone === 'three' && (isClutch || gameNum >= 4)) {
        bonus -= Math.min(0.18, defTeam.fit.counts.nonshooter * 0.06);
      }

      // Clutch & House Rules
      if (isClutch && sMeta) {
        const clutchMult = (rule?.id === 'R05' ? 0.55 : 0.30) + ((offTeam.signatureId === 'crowd' || defTeam.signatureId === 'crowd') ? 0.15 : 0);
        bonus += finite(sMeta.clutchImpact, 0) * clutchMult;
      }
      if (rule?.id === 'R01' && zone === 'three') bonus -= 0.07;
      if (rule?.id === 'R02' && zone === 'rim') bonus += 0.04;
      if (rule?.id === 'R03' && zone === 'three') bonus += 0.09;
      if (rule?.id === 'R04' && zone === 'rim') {
        bonus += 0.10;
        if (defLineup.some(p => defTeam.metaMap.get(p.id)?.flags?.anchor)) bonus -= 0.07;
      }
      if (rule?.id === 'R08' && sMeta && sMeta.capCost <= 2) bonus += 0.10;
      if (offTeam.systems.has('__keys_lock') && isPrimary) bonus += 0.04;

      return bonus;
    },
    hackCheck(offCtx, _defCtx, rng) {
      if (defTeam.signatureId !== 'hack' || !isClutch) return -1;
      const targetIdx = offCtx.players.findIndex(p => finite(p.ftPctSim, 0.78) < 0.68);
      if (targetIdx >= 0 && rng() < 0.24) return targetIdx;
      return -1;
    },
    onShotOutcome({ shooter, zone, made, blocked, isAssisted, helped }) {
      const aRow = offBox.get(shooter.id);
      if (!aRow) return;
      const isShadowed = shooter.id === shadowedId && stopperOnCourt;
      if (blocked && isShadowed) aRow.clampedShots++;
      else if (!made && zone === 'three' && !isShadowed && (isAssisted || helped || defTeam.coverage !== 'switch')) {
        aRow.openThreeMiss++;
      } else if (!made && isShadowed) {
        aRow.clampedShots++;
      }
      if (zone === 'rim') { zonesOff.paint.a++; if (made) { zonesOff.paint.m++; chOff.paint += 2; } }
      else if (zone === 'mid') { zonesOff.mid.a++; if (made) zonesOff.mid.m++; }
      else { zonesOff.three.a++; if (made) { zonesOff.three.m++; chOff.three += 3; } }
    },
  };
}

function addMinutes(boxMap, lineup, mins) {
  for (const p of lineup) {
    const r = boxMap.get(p.id);
    if (r) r.min += mins;
  }
}

export function simulateV3Game(yourPlayers, yourSixth, bossPlayers, {
  yourConfig = {}, bossConfig = {}, wearA = {}, wearB = {}, hotA = {}, hotB = {},
  game = 1, rule = { id: 'R00' }, seed = 'default', targetPowerShift = 0,
} = {}) {
  const rng = createSeededRng(`hoopduel:v3:game:${seed}:g${game}`);
  const teamA = buildTeamContext(yourPlayers, yourSixth, { ...yourConfig, powerOffset: 0 }, wearA, hotA);
  const teamB = buildTeamContext(bossPlayers, null, { ...bossConfig, powerOffset: targetPowerShift }, wearB, hotB);

  if (teamA.strategy) {
    const rolePlayers = team => team.starters.map(p => {
      const { height, ppg } = team.metaMap.get(p.id).flags;
      return { id: p.id, heightIn: height, stats: { ppg } };
    });
    const [mine, theirs] = [rolePlayers(teamA), rolePlayers(teamB)];
    teamA.shadow = shadowMatchup(mine.find(p => p.id === teamA.stopperId), theirs, teamB);
    teamB.shadow = shadowMatchup(theirs.find(p => p.id === teamB.stopperId), mine, teamA);
    // Spurs Motion has no #1 Option, so there is no wrong one.
    teamA.roleCost = teamA.systems.has('spurs-motion') ? 0 : optionCost(mine, teamA);
  }

  const boxA = new Map([...teamA.metaMap.values()].map(m => [m.id, emptyBoxRow(m)]));
  const boxB = new Map([...teamB.metaMap.values()].map(m => [m.id, emptyBoxRow(m)]));
  const zonesA = { paint: { m: 0, a: 0 }, mid: { m: 0, a: 0 }, three: { m: 0, a: 0 } };
  const zonesB = { paint: { m: 0, a: 0 }, mid: { m: 0, a: 0 }, three: { m: 0, a: 0 } };
  const chA = { paint: 0, three: 0, tov: 0, glass: 0 };
  const chB = { paint: 0, three: 0, tov: 0, glass: 0 };

  let pace = 103;
  if (rule?.id === 'R02') pace += 6;
  if (teamA.coaches.has('pace-and-space') || teamB.coaches.has('pace-and-space')) pace += 4;
  if (teamA.systems.has('seven-seconds') || teamB.systems.has('seven-seconds')) pace += 4;
  if (teamA.coaches.has('grit-and-grind') || teamB.coaches.has('grit-and-grind')) pace -= 5;
  const totalPoss = Math.round(clamp(pace + (rng() - 0.5) * 6, 89, 108));

  // Venue slight home/road flavor (neutral under R16; amplified on road vs Hostile Gym)
  const isUserHome = [3, 4, 6].includes(game);
  const homeA = rule?.id === 'R16' ? 0 : isUserHome ? 0.35 : (teamB.signatureId === 'crowd' ? -0.75 : -0.35);

  // Compile stint contexts once per game for maximum soak speed!
  const makeContexts = (team, offTeam, offPowerShift, isClutch) => {
    const offBonus = computeTeamOffBonus(team, { rule, offPowerShift, isClutch, gameNum: game });
    const compile = lineup => compileLineupContext(lineup, {
      coverage: team.coverage,
      primaryId: team.systems.has('spurs-motion') ? null : team.primaryId,
      secondaryId: team.systems.has('spurs-motion') ? null : team.secondaryId,
      offBonus,
      defBonus: computeTeamDefBonus(team, lineup, { rule, isClutch, gameNum: game, offTeam }),
    });
    return {
      starters: compile(team.starters),
      closing: compile(team.closingFive),
      bench: team.benchStints.map(compile),
    };
  };

  const ctxAReg = makeContexts(teamA, teamB, homeA - targetPowerShift, false);
  const ctxAClutch = makeContexts(teamA, teamB, homeA - targetPowerShift, true);
  const ctxBReg = makeContexts(teamB, teamA, -homeA + targetPowerShift, false);
  const ctxBClutch = makeContexts(teamB, teamA, -homeA + targetPowerShift, true);

  // Exact 48-minute rotation schedule:
  //   Starters: 23 min | Bench A/B/C/D: 5 min each (20 min) | Closing 5: 5 min => 48 min total!
  //   Without 6th man: EVERY starter rests 10 min => plays 38 min (squarely inside [33, 41]).
  //   With 6th man: 6th man plays 20 min (+ closing swap), starters play 34-36 min.
  const schedule = [
    { key: 'starters', mins: 7, isClutch: false },
    { key: 'bench0',   mins: 5, isClutch: false },
    { key: 'bench1',   mins: 5, isClutch: false },
    { key: 'starters', mins: 7, isClutch: false },
    { key: 'starters', mins: 5, isClutch: false },
    { key: 'bench2',   mins: 5, isClutch: false },
    { key: 'bench3',   mins: 5, isClutch: false },
    { key: 'starters', mins: 4, isClutch: false },
    { key: 'closing',  mins: 5, isClutch: true  },
  ];
  const getCtx = (bundle, key) => (
    key === 'starters' ? bundle.starters
      : key === 'closing' ? bundle.closing
        : bundle.bench[Number(key.slice(5))]
  );

  // Allocate integer possessions across schedule summing EXACTLY to totalPoss
  const possAlloc = schedule.map(s => Math.max(1, Math.round((s.mins / 48) * totalPoss)));
  let allocDiff = totalPoss - possAlloc.reduce((s, n) => s + n, 0);
  if (allocDiff !== 0) possAlloc[0] = Math.max(1, possAlloc[0] + allocDiff);

  let scoreA = 0;
  let scoreB = 0;
  let possId = 0;

  const trackChannels = (events, chOff, isHomeOff) => {
    const offSide = isHomeOff ? 'home' : 'away';
    for (let i = 0; i < events.length; i++) {
      const e = events[i];
      if (e.type === 'turnover' && e.side === offSide) {
        chOff.tov -= e.steal ? 0.52 : 0.35;
      } else if (e.type === 'oreb' && e.side === offSide) {
        chOff.glass += 0.65;
      }
    }
  };

  const runPossessionPair = (cA, cB, isClutch, hooksA, hooksB) => {
    possId++;
    const rA = resolveSinglePossession(cA, cB, { possessionId: possId, offenseSide: 'home', clockTicks: 2400 }, rng, { recordEvents: true, hooks: hooksA });
    const pA = reduceEventsToBox(rA.events, boxA, boxB);
    scoreA += pA.homePts;
    scoreB += pA.awayPts;
    trackChannels(rA.events, chA, true);

    possId++;
    const rB = resolveSinglePossession(cB, cA, { possessionId: possId, offenseSide: 'away', clockTicks: 2400 }, rng, { recordEvents: true, hooks: hooksB });
    const pB = reduceEventsToBox(rB.events, boxA, boxB);
    scoreA += pB.homePts;
    scoreB += pB.awayPts;
    trackChannels(rB.events, chB, false);
  };

  for (let sIdx = 0; sIdx < schedule.length; sIdx++) {
    const seg = schedule[sIdx];
    const cA = getCtx(seg.isClutch ? ctxAClutch : ctxAReg, seg.key);
    const cB = getCtx(seg.isClutch ? ctxBClutch : ctxBReg, seg.key);
    const hooksA = buildPossessionHooks(teamA, teamB, cA.players, cB.players, boxA, boxB, chA, zonesA, { isClutch: seg.isClutch, gameNum: game, rule });
    const hooksB = buildPossessionHooks(teamB, teamA, cB.players, cA.players, boxB, boxA, chB, zonesB, { isClutch: seg.isClutch, gameNum: game, rule });
    addMinutes(boxA, cA.players, seg.mins);
    addMinutes(boxB, cB.players, seg.mins);
    for (let i = 0; i < possAlloc[sIdx]; i++) {
      runPossessionPair(cA, cB, seg.isClutch, hooksA, hooksB);
    }
  }

  let overtime = false;
  let otCount = 0;
  if (scoreA === scoreB) {
    const otHooksA = buildPossessionHooks(teamA, teamB, ctxAClutch.closing.players, ctxBClutch.closing.players, boxA, boxB, chA, zonesA, { isClutch: true, gameNum: game, rule });
    const otHooksB = buildPossessionHooks(teamB, teamA, ctxBClutch.closing.players, ctxAClutch.closing.players, boxB, boxA, chB, zonesB, { isClutch: true, gameNum: game, rule });
    while (scoreA === scoreB && otCount < 4) {
      overtime = true;
      otCount++;
      const otPoss = 10;
      addMinutes(boxA, ctxAClutch.closing.players, 5);
      addMinutes(boxB, ctxBClutch.closing.players, 5);
      for (let i = 0; i < otPoss; i++) {
        runPossessionPair(ctxAClutch.closing, ctxBClutch.closing, true, otHooksA, otHooksB);
      }
    }
  }
  if (scoreA === scoreB) {
    // Guaranteed tie-breaker free throw derived cleanly into box score
    const shooter = rng() < 0.5 ? { team: 'A', box: boxA.get(teamA.primaryId) } : { team: 'B', box: boxB.get(teamB.primaryId) };
    shooter.box.fta++; shooter.box.ftm++; shooter.box.pts++;
    if (shooter.team === 'A') scoreA++; else scoreB++;
  }

  // Copy kernel rimM/rimA -> paintM/paintA so box rows match Dynasty v3 contract identically
  const syncZones = row => {
    const { rimM = 0, rimA = 0, ...rest } = row;
    return {
      ...rest,
      paintM: rimM,
      paintA: rimA,
      min: Math.round(row.min),
    };
  };

  // Quiet background wear accumulation (steeper for 5-man ironman & two-way load)
  const ironman = teamA.systems.has('thibs-ironman');
  const wearDeltaA = {};
  for (const p of teamA.starters) {
    const row = boxA.get(p.id);
    const meta = teamA.metaMap.get(p.id);
    const twoWay = p.id === teamA.primaryId && p.id === teamA.stopperId;
    const baseLoad = teamA.sixth ? 0.58 : 0.96;
    const wearMult = ironman ? 0.55 : (twoWay ? 1.42 : 1.0);
    const deadLegsMult = rule?.id === 'R18' && meta?.flags?.usage ? 1.35 : 1.0;
    const foulAdd = row.pf >= 4 ? 0.85 : (row.pf >= 3 ? 0.35 : 0);
    wearDeltaA[p.id] = {
      fatigue: Number(((row.min / 36) * baseLoad * wearMult * deadLegsMult).toFixed(2)),
      foul: Number((foulAdd + (twoWay ? 0.25 : 0)).toFixed(2)),
    };
  }
  if (teamA.sixth) {
    wearDeltaA[teamA.sixth.id] = { fatigue: 0.35, foul: boxA.get(teamA.sixth.id).pf >= 4 ? 0.6 : 0.1 };
  }
  const wearDeltaB = {};
  for (const p of teamB.starters) {
    const meta = teamB.metaMap.get(p.id);
    const gritAdd = teamA.coaches.has('grit-and-grind') ? 0.25 : 0;
    const deadLegsMult = rule?.id === 'R18' && meta?.flags?.usage ? 1.35 : 1.0;
    wearDeltaB[p.id] = {
      fatigue: Number(((0.75 + gritAdd) * deadLegsMult).toFixed(2)),
      foul: boxB.get(p.id).pf >= 4 ? 0.7 : 0.15,
    };
  }

  const yourBox = (teamA.sixth ? [...teamA.starters, teamA.sixth] : teamA.starters)
    .map(p => syncZones(boxA.get(p.id)));
  const theirBox = teamB.starters.map(p => syncZones(boxB.get(p.id)));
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

  // Live Opponent G3 Adaptation driven strictly by raw G1-G2 box-score output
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

// Per-round opponent power shift, on top of opponents built to a target Team OVR (server/dynastyDraft.js).
// Calibrated with scripts/soak-dynasty-difficulty.mjs, which plays the real draft, card, and free agent flow.
export const DEFAULT_CALIBRATION_OFFSETS = Object.freeze({
  act1: [-2.80, -2.40, -2.00, -2.40],
  act2Base: -0.40,
  act2Step: 0.45,
  act2Quad: 0.12,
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
