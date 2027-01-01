// Shared NBA Draft Game Engine: Roster Schemas, Slot Fit & OOP Penalties,
// Team Ratings, Draft Awards, and Matchup/Tournament Simulator.

import { getPlayerInjuryRisk, SNIPER_IDS, DUNKER_IDS } from './players.js';
import { getSimProfile } from './simProfiles.js';
import { resolveRoles, roleCandidates, rolePlan, SHADOW_LOGIT, TWO_WAY } from './teamRoles.js';
import {
  clamp as kClamp,
  compileLineupContext,
  createSfc32,
  finite as kFinite,
  reduceEventsToBox,
  resolveSinglePossession,
} from './possessionKernel.js';

const POS_INDEX = { PG: 0, SG: 1, SF: 2, PF: 3, C: 4 };

const STRETCH_BIG_IDS = new Set([
  'nikola-jokic',
  'karl-anthony-towns',
  'kristaps-porzingis',
  'brook-lopez',
  'victor-wembanyama',
  'chet-holmgren',
  'dirk-nowitzki',
  'jaren-jackson-jr',
  'myles-turner',
  'lauri-markkanen',
  'al-horford',
  'kevin-love',
  'naz-reid',
  'rasheed-wallace',
  'chris-bosh',
  'kelly-olynyk',
  'jabari-smith-jr',
  'keegan-murray',
]);

const NON_SHOOTER_IDS = new Set([
  'shaquille-oneal',
  'rudy-gobert',
  'ben-wallace',
  'dennis-rodman',
  'deandre-jordan',
  'dwight-howard',
  'jarrett-allen',
  'clint-capela',
  'ben-simmons',
  'giannis-antetokounmpo',
  'zion-williamson',
  'draymond-green',
  'wilt-chamberlain',
  'bill-russell',
  'kareem-abdul-jabbar',
  'hakeem-olajuwon',
  'tim-duncan',
  'david-robinson',
  'patrick-ewing',
  'dikembe-mutombo',
  'moses-malone',
  'charles-barkley',
  'karl-malone',
  'kevin-garnett',
  'bam-adebayo',
  'evan-mobley',
  'ivica-zubac',
  'mitchell-robinson',
  'walker-kessler',
  'dereck-lively-ii',
  'nic-claxton',
  'isaiah-hartenstein',
  'andre-drummond',
  'steven-adams',
  'robert-williams-iii',
  'daniel-gafford',
  'mark-williams',
  'jalen-duren',
  'amen-thompson',
  'ausar-thompson',
  'russell-westbrook',
  'rajon-rondo',
]);

export function getPlayerArchetype(player) {
  const id = player?.id || '';
  const pos = player?.primaryPos || 'SF';
  const off = player?.ratings?.offense ?? 75;
  const def = player?.ratings?.defense ?? 75;
  const ply = player?.ratings?.playmaking ?? 70;
  const reb = player?.ratings?.rebounding ?? 70;
  const ppg = player?.stats?.ppg ?? 12;
  const apg = player?.stats?.apg ?? 2.5;

  const isStretchBig = (pos === 'C' || pos === 'PF') && (STRETCH_BIG_IDS.has(id) || SNIPER_IDS.has(id));
  const isRimProtector = (pos === 'C' || pos === 'PF') && (def >= 84 || reb >= 86);
  const isNonShooter = NON_SHOOTER_IDS.has(id) || (pos === 'C' && !isStretchBig);
  const isSpacer =
    !isNonShooter &&
    (SNIPER_IDS.has(id) ||
      isStretchBig ||
      (pos !== 'C' && pos !== 'PF' && off >= 82) ||
      ((pos === 'SG' || pos === 'SF') && off >= 78 && def >= 80) ||
      (pos === 'PF' && off >= 86 && reb < 86));
  const isPlaymaker = ply >= 84 || apg >= 6.5;
  const isPrimaryCreator = ply >= 88 || apg >= 7.5 || (off >= 92 && ply >= 80);
  const isWingStopper = (pos === 'SG' || pos === 'SF' || pos === 'PF') && def >= 84;
  const isSlasher = DUNKER_IDS.has(id) || (off >= 86 && isNonShooter && pos !== 'C');
  const isBallDominant = (ppg >= 24 && apg >= 5.5) || (off >= 93 && ply >= 86);

  let archetype = 'Glue / Energy';
  if (isStretchBig && isPlaymaker) archetype = 'Playmaking Big';
  else if (isStretchBig && isRimProtector) archetype = '3&D Rim Anchor';
  else if (isStretchBig) archetype = 'Stretch Big';
  else if ((pos === 'C' || pos === 'PF') && off >= 90 && def >= 86 && !isStretchBig) archetype = 'Two-Way Big';
  else if (pos === 'C') archetype = isRimProtector ? 'Rim Protector' : 'Interior Big';
  else if (pos === 'PG' && (isPlaymaker || isPrimaryCreator)) archetype = 'Floor General';
  else if ((pos === 'SF' || pos === 'PF') && (ply >= 88 || apg >= 6.2)) archetype = 'Point Forward';
  else if (pos === 'SG' && (apg >= 6.5 || ply >= 90)) archetype = 'Combo Guard';
  else if ((pos === 'SG' || pos === 'SF') && off >= 92 && def >= 86) archetype = 'Two-Way Star';
  else if ((pos === 'SG' || pos === 'SF') && off >= 90 && isSpacer) archetype = '3-Level Scorer';
  else if (isWingStopper && isSpacer) archetype = '3&D Wing';
  else if (isWingStopper && !isSpacer) archetype = 'Lockdown Defender';
  else if (isSlasher && off >= 86) archetype = 'Athletic Slasher';
  else if (off >= 88) archetype = 'Shot Creator';
  else if (isSpacer) archetype = 'Sharpshooter';

  return {
    archetype,
    tags: {
      isStretchBig,
      isRimProtector,
      isNonShooter,
      isSpacer,
      isPlaymaker,
      isPrimaryCreator,
      isWingStopper,
      isSlasher,
      isBallDominant,
    },
  };
}

const HELIOCENTRIC_IDS = new Set([
  'luka-doncic',
  'james-harden',
  'russell-westbrook',
  'russell-westbrook-2017',
  'russell-westbrook-2022',
  'trae-young',
  'carmelo-anthony',
  'carmelo-anthony-2013',
  'kobe-bryant',
  'allen-iverson',
  'tracy-mcgrady',
  'lebron-james',
  'michael-jordan',
  'damian-lillard',
  'kyrie-irving',
  'ja-morant',
  'devin-booker',
  'shai-gilgeous-alexander',
  'isaiah-thomas',
  'isaiah-thomas-2017',
]);

const ELITE_GLUE_IDS = new Set([
  'derrick-white',
  'alex-caruso',
  'og-anunoby',
  'herb-jones',
  'mikal-bridges',
  'shane-battier',
  'shane-battier-2009',
  'bruce-bowen',
  'andrei-kirilenko',
  'andrei-kirilenko-2004',
  'boris-diaw',
  'boris-diaw-2014',
  'draymond-green',
  'dennis-rodman',
  'tyson-chandler',
  'tyson-chandler-2011',
  'rudy-gobert',
  'jrue-holiday',
  'brook-lopez',
  'al-horford',
  'aaron-gordon',
  'marcus-smart',
  'lu-dort',
  'andre-iguodala',
  'klay-thompson',
  'klay-thompson-2016',
  'joakim-noah',
  'joakim-noah-2014',
  'jaden-mcdaniels',
  'josh-hart',
]);

const PLAYOFF_RISER_IDS = new Set([
  'kawhi-leonard',
  'jimmy-butler',
  'nikola-jokic',
  'lebron-james',
  'michael-jordan',
  'kobe-bryant',
  'shaquille-oneal',
  'hakeem-olajuwon',
  'tim-duncan',
  'stephen-curry',
  'kevin-durant',
  'jamal-murray',
  'rajon-rondo',
  'andre-iguodala',
  'robert-horry',
  'giannis-antetokounmpo',
  'draymond-green',
  'jrue-holiday',
  'derrick-white',
  'klay-thompson-2016',
  'tyson-chandler-2011',
  'boris-diaw-2014',
  'dirk-nowitzki',
]);

const PLAYOFF_EXPOSED_IDS = new Set([
  'isaiah-thomas',
  'isaiah-thomas-2017',
  'isaiah-thomas-2020',
  'trae-young',
  'lou-williams',
  'carmelo-anthony-2019',
  'russell-westbrook-2022',
  'ben-simmons-2024',
  'jordan-poole',
  'zach-lavine',
]);

export function getPlayerBallProfile(player) {
  const id = player?.id || '';
  const baseKey = player?.basePlayerKey || id;
  const pos = player?.primaryPos || 'SF';
  const off = player?.ratings?.offense ?? 75;
  const def = player?.ratings?.defense ?? 75;
  const ply = player?.ratings?.playmaking ?? 70;
  const ppg = player?.stats?.ppg ?? 12;
  const apg = player?.stats?.apg ?? 2.5;
  const { tags } = getPlayerArchetype(player);

  let usageTier = 'secondary';
  if (
    HELIOCENTRIC_IDS.has(id) ||
    (!ELITE_GLUE_IDS.has(id) && ((ppg >= 25 && apg >= 5.5) || (off >= 93 && ply >= 85)))
  ) {
    usageTier = 'heliocentric';
  } else if (
    ELITE_GLUE_IDS.has(id) ||
    ELITE_GLUE_IDS.has(baseKey) ||
    (ppg <= 16.5 && (def >= 82 || ply >= 80 || tags.isSpacer))
  ) {
    usageTier = 'low-usage';
  }

  let offBallValue = 62;
  if (tags.isSpacer) offBallValue += 18;
  if (ELITE_GLUE_IDS.has(id) || ELITE_GLUE_IDS.has(baseKey)) offBallValue += 10;
  if (tags.isStretchBig || (pos === 'C' && def >= 84)) offBallValue += 8;
  if (usageTier === 'heliocentric' && tags.isNonShooter) offBallValue -= 18;
  else if (usageTier === 'heliocentric' && !tags.isSpacer) offBallValue -= 10;
  offBallValue = Math.max(25, Math.min(100, Math.round(offBallValue)));

  const isWeakLink = pos === 'C' ? def < 80 : def < 78;
  const isPlayoffRiser = PLAYOFF_RISER_IDS.has(id) || PLAYOFF_RISER_IDS.has(baseKey);
  const isPlayoffExposed = PLAYOFF_EXPOSED_IDS.has(id) || (!isPlayoffRiser && isWeakLink && off >= 82 && def <= 73);

  return {
    usageTier,
    offBallValue,
    isWeakLink,
    isPlayoffRiser,
    isPlayoffExposed,
  };
}

export function evaluateBenchUnit(roster, _oopPenaltyEnabled = true) {
  const benchSlots = (roster || []).filter((s) => s.isBench);
  if (benchSlots.length === 0) {
    return {
      bonus: 0,
      label: 'No Bench',
      badges: [],
      hasBackupBig: false,
      hasCreator: false,
      hasDefSub: false,
      hasSpacerSub: false,
    };
  }
  const benchPlayers = benchSlots.filter((s) => s.pick?.player && s.pick.revealed !== false).map((s) => s.pick.player);
  if (benchPlayers.length === 0) {
    return {
      bonus: 0,
      label: 'Incomplete',
      badges: [],
      hasBackupBig: false,
      hasCreator: false,
      hasDefSub: false,
      hasSpacerSub: false,
    };
  }

  let hasCreator = false;
  let hasBackupBig = false;
  let hasDefSub = false;
  let hasSpacerSub = false;
  let hasPerimeter = false;
  let hasFrontcourt = false;

  for (const p of benchPlayers) {
    const { tags } = getPlayerArchetype(p);
    const bp = getPlayerBallProfile(p);
    const elig = Array.isArray(p.eligiblePos) && p.eligiblePos.length > 0 ? p.eligiblePos : [p.primaryPos];
    if ((p.ratings?.offense ?? 0) >= 86 || (p.ratings?.playmaking ?? 0) >= 82 || tags.isPrimaryCreator) hasCreator = true;
    if ((elig.includes('C') || elig.includes('PF')) && ((p.ratings?.rebounding ?? 0) >= 78 || (p.ratings?.defense ?? 0) >= 80)) {
      hasBackupBig = true;
    }
    if ((p.ratings?.defense ?? 0) >= 85) hasDefSub = true;
    if (tags.isSpacer && bp.offBallValue >= 78) hasSpacerSub = true;
    if (elig.some((pos) => pos === 'PG' || pos === 'SG' || pos === 'SF')) hasPerimeter = true;
    if (elig.some((pos) => pos === 'PF' || pos === 'C')) hasFrontcourt = true;
  }

  const badges = [];
  if (hasCreator) badges.push({ label: '6th Man Spark', tone: 'emerald', delta: 1.1 });
  else badges.push({ label: 'Bench Scoring Drought', tone: 'rose', delta: -0.9 });

  if (hasBackupBig) badges.push({ label: 'Backup Big Cover', tone: 'emerald', delta: 0.8 });
  else badges.push({ label: 'No Backup Big', tone: 'rose', delta: -1.0 });

  if (hasDefSub) badges.push({ label: 'Defensive Sub', tone: 'emerald', delta: 0.7 });
  if (hasSpacerSub) badges.push({ label: 'Spacing Spark', tone: 'emerald', delta: 0.6 });
  if (hasPerimeter && hasFrontcourt) badges.push({ label: 'Balanced Depth', tone: 'emerald', delta: 0.5 });

  const rawBonus = badges.reduce((sum, b) => sum + b.delta, 0);
  const bonus = Number(Math.max(-2.2, Math.min(2.8, rawBonus)).toFixed(1));
  badges.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));

  const label =
    bonus >= 2.0 ? 'Elite Bench' : bonus >= 0.8 ? 'Deep Bench' : bonus > -0.6 ? 'Average Bench' : 'Thin Bench';

  return { bonus, label, badges, hasBackupBig, hasCreator, hasDefSub, hasSpacerSub };
}

export function getDefaultClosingSlots(roster) {
  const len = Math.max(0, (roster || []).length);
  const count = Math.min(5, len);
  const out = [];
  for (let i = 0; i < count; i++) out.push(i);
  return out;
}

export function normalizeClosingSlots(closingSlots, rosterLength = 5) {
  const len = Math.max(5, Math.round(Number(rosterLength) || 5));
  if (!Array.isArray(closingSlots)) return [0, 1, 2, 3, 4];
  const unique = [];
  for (const raw of closingSlots) {
    const idx = Math.floor(Number(raw));
    if (Number.isInteger(idx) && idx >= 0 && idx < len && !unique.includes(idx)) {
      unique.push(idx);
    }
    if (unique.length === 5) break;
  }
  if (unique.length !== 5) return [0, 1, 2, 3, 4];
  return unique.sort((a, b) => a - b);
}

export function evaluateClosingFive(roster, closingSlots = null, oopPenaltyEnabled = true) {
  const normalized = normalizeClosingSlots(closingSlots, (roster || []).length);
  const closingPlayers = normalized
    .map((idx) => roster?.[idx]?.pick?.player || null)
    .filter(Boolean);
  const starterPlayers = (roster || [])
    .slice(0, 5)
    .map((s) => s?.pick?.player || null)
    .filter(Boolean);

  if (closingPlayers.length === 0) {
    return { slots: normalized, avgClutch: 75, avgDefense: 75, weakLinks: 0, crunchBonus: 0, subbedClosers: [] };
  }

  const avgOf = (list, key) =>
    list.length ? list.reduce((s, p) => s + (p.ratings?.[key] ?? 75), 0) / list.length : 75;
  const weakCount = (list) => list.filter((p) => getPlayerBallProfile(p).isWeakLink).length;

  const avgClutch = Math.round(avgOf(closingPlayers, 'clutch'));
  const avgDefense = Math.round(avgOf(closingPlayers, 'defense'));
  const weakLinks = weakCount(closingPlayers);

  const startDef = avgOf(starterPlayers, 'defense');
  const startWeak = weakCount(starterPlayers);
  const subbedSlots = normalized.filter((idx) => idx >= 5);
  const subbedClosers = subbedSlots
    .map((idx) => roster?.[idx]?.pick?.player?.name)
    .filter(Boolean);

  let crunchBonus = 0;
  if (subbedSlots.length > 0) {
    const defGain = (avgOf(closingPlayers, 'defense') - startDef) * 0.14;
    const weakGain = (startWeak - weakLinks) * 0.65;
    const clutchGain = (avgOf(closingPlayers, 'clutch') - avgOf(starterPlayers, 'clutch')) * 0.08;
    crunchBonus += defGain + weakGain + clutchGain;
    // Extra reward for bringing in a true defensive stopper (85+ def) or spacer in crunch time
    const subStoppers = subbedSlots.filter((idx) => (roster?.[idx]?.pick?.player?.ratings?.defense ?? 0) >= 85).length;
    crunchBonus += subStoppers * 0.45;
  }

  // Evaluate small pseudo-roster synergy bonus delta
  const closingRoster = normalized.map((idx) => ({
    ...(roster?.[idx] || {}),
    isBench: false,
  }));
  const closingSyn = evaluateTeamSynergy(closingRoster, oopPenaltyEnabled);
  crunchBonus += closingSyn.bonus * 0.25;
  if (weakLinks === 0 && closingPlayers.length === 5) crunchBonus += 0.45;

  return {
    slots: normalized,
    avgClutch,
    avgDefense,
    weakLinks,
    crunchBonus: Number(Math.max(-2.0, Math.min(2.2, crunchBonus)).toFixed(2)),
    subbedClosers,
  };
}

export function evaluateTeamSynergy(roster, _oopPenaltyEnabled = true, { ballClash = true } = {}) {
  const starters = roster.filter((s) => !s.isBench && s.pick?.player && s.pick.revealed !== false);
  const analyzed = starters.map((s) => {
    const info = getPlayerArchetype(s.pick.player);
    const ball = getPlayerBallProfile(s.pick.player);
    return {
      slotType: s.slotType,
      playerId: s.pick.player.id,
      name: s.pick.player.name,
      defense: s.pick.player.ratings?.defense ?? 75,
      archetype: info.archetype,
      tags: info.tags,
      ball,
    };
  });

  const archetypes = analyzed.map(({ playerId, name, slotType, archetype }) => ({
    playerId,
    name,
    slotType,
    archetype,
  }));

  const n = analyzed.length;
  if (n < 3) {
    return { bonus: 0, label: 'Incomplete', badges: [], archetypes };
  }

  let spacers = 0;
  let nonShooters = 0;
  let playmakers = 0;
  let primaryCreators = 0;
  let rimProtectors = 0;
  let wingStoppers = 0;
  let slashers = 0;
  let ballDominant = 0;
  let stretchBigs = 0;
  let heliocentricCount = 0;
  let offBallHighCount = 0;
  let weakLinks = 0;
  let weakCenterNoHelp = false;

  for (const a of analyzed) {
    if (a.tags.isSpacer) spacers += 1;
    if (a.tags.isNonShooter) nonShooters += 1;
    if (a.tags.isPlaymaker) playmakers += 1;
    if (a.tags.isPrimaryCreator) primaryCreators += 1;
    if (a.tags.isRimProtector) rimProtectors += 1;
    if (a.tags.isWingStopper) wingStoppers += 1;
    if (a.tags.isSlasher) slashers += 1;
    if (a.tags.isBallDominant) ballDominant += 1;
    if (a.tags.isStretchBig) stretchBigs += 1;
    if (a.ball.usageTier === 'heliocentric') heliocentricCount += 1;
    if (a.ball.usageTier === 'low-usage' || a.ball.offBallValue >= 78) offBallHighCount += 1;
    if (a.ball.isWeakLink) weakLinks += 1;
  }

  const cStarter = analyzed.find((a) => a.slotType === 'C');
  if (cStarter && cStarter.defense < 80 && rimProtectors === 0) {
    weakCenterNoHelp = true;
  }

  const badges = [];

  // Positive synergies
  if (n === 5 && (spacers >= 5 || (spacers >= 4 && stretchBigs >= 1 && nonShooters === 0))) {
    badges.push({ label: '5-Out Offense', tone: 'emerald', delta: 1.4 });
  } else if (spacers >= 4 || (spacers >= 3 && stretchBigs >= 1)) {
    badges.push({ label: 'Elite Spacing', tone: 'emerald', delta: 0.9 });
  }
  if ((rimProtectors >= 1 && wingStoppers >= 2) || wingStoppers >= 3) {
    badges.push({ label: 'Lockdown Core', tone: 'emerald', delta: 1.2 });
  }
  if (slashers >= 1 && spacers >= 3) {
    badges.push({ label: 'Drive & Kick', tone: 'emerald', delta: 0.9 });
  }
  if (playmakers >= 1 && rimProtectors >= 1 && (slashers >= 1 || nonShooters >= 1)) {
    badges.push({ label: 'Lob & Rim Anchor', tone: 'emerald', delta: 0.8 });
  }
  if (primaryCreators >= 1 && ballDominant <= 2) {
    badges.push({ label: 'Balanced Playmaking', tone: 'emerald', delta: 0.7 });
  }
  // Real basketball ball-knowledge synergy checks
  if (n >= 4 && primaryCreators >= 1 && heliocentricCount <= 2 && offBallHighCount >= 3) {
    badges.push({ label: 'Off-Ball Harmony', tone: 'emerald', delta: 1.5 });
  }
  if (n === 5 && weakLinks === 0 && analyzed.every((a) => a.defense >= 82)) {
    badges.push({ label: 'Switchable 1–5', tone: 'emerald', delta: 1.4 });
  }

  // Negative clashes (when lineup is mostly set)
  if (n >= 4) {
    if (nonShooters >= 3) {
      badges.push({ label: 'Cramped Paint', tone: 'rose', delta: -1.8 });
    } else if (nonShooters === 2 && spacers <= 2) {
      badges.push({ label: 'Cramped Paint', tone: 'rose', delta: -0.9 });
    }

    // $15 Dynasty's strategy rules score shared touches on their own
    if (!ballClash) { /* no badge */ } else if (heliocentricCount >= 4) {
      badges.push({ label: 'Only One Basketball', tone: 'rose', delta: -2.2 });
    } else if (heliocentricCount === 3) {
      badges.push({ label: 'Only One Basketball', tone: 'rose', delta: -1.1 });
    } else if (ballDominant >= 4) {
      badges.push({ label: 'Ball-Dominant Clash', tone: 'rose', delta: -1.4 });
    } else if (ballDominant === 3 && spacers <= 2) {
      badges.push({ label: 'Ball-Dominant Clash', tone: 'rose', delta: -0.8 });
    }

    if (weakLinks >= 3) {
      badges.push({ label: 'Hunted in Pick-and-Roll', tone: 'rose', delta: -2.3 });
    } else if (weakLinks === 2) {
      badges.push({ label: 'Hunted in Pick-and-Roll', tone: 'rose', delta: -1.4 });
    } else if (weakCenterNoHelp) {
      badges.push({ label: 'Hunted in Pick-and-Roll', tone: 'rose', delta: -1.2 });
    }

    if (n === 5 && playmakers === 0) {
      badges.push({ label: 'No Primary Playmaker', tone: 'rose', delta: -1.2 });
    }
    if (n === 5 && rimProtectors === 0) {
      badges.push({ label: 'Weak Rim Protection', tone: 'rose', delta: -1.1 });
    }
  }

  const rawBonus = badges.reduce((sum, b) => sum + b.delta, 0);
  const bonus = Number(Math.max(-4.5, Math.min(4.5, rawBonus)).toFixed(1));
  badges.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));

  const label =
    bonus >= 2.2
      ? 'Elite Fit'
      : bonus >= 0.9
      ? 'Strong Fit'
      : bonus > -0.8
      ? 'Balanced'
      : bonus > -2.0
      ? 'Clunky Fit'
      : 'Poor Fit';

  return { bonus, label, badges, archetypes };
}

export function clampRosterSize(size = 5) {
  const n = Math.round(Number(size) || 5);
  return Math.max(5, Math.min(10, n));
}

// Uneven trades can push a team past the 10-man draft limit, up to an NBA-sized 15.
function clampTeamSize(size = 5) {
  const n = Math.round(Number(size) || 5);
  return Math.max(5, Math.min(15, n));
}

export function getRecommendedBudget(rosterSize = 5, mode = 'open-auction') {
  const r = clampRosterSize(rosterSize);
  return mode === 'salary-cap' ? r * 3 : 20 + (r - 5) * 2;
}

export function computeFatiguePenalty(mins) {
  const m = Number(mins) || 0;
  if (m <= 38) return 0;
  if (m <= 42) return Number(((m - 38) * 0.35).toFixed(2));
  return Number((1.4 + (m - 42) * 1.1).toFixed(2));
}

export function getRosterSlots(rosterSize = 5, positionMode = 'strict') {
  const size = clampTeamSize(rosterSize);
  const starters =
    positionMode === 'flex'
      ? ['G', 'G', 'F', 'F', 'C']
      : ['PG', 'SG', 'SF', 'PF', 'C'];

  const benchCount = size - 5;
  if (benchCount <= 0) return starters;
  if (benchCount === 1) return [...starters, '6TH'];
  if (benchCount === 2) return [...starters, '6TH', 'BN'];
  const extra = [];
  for (let i = 1; i < benchCount; i++) extra.push(`BN${i}`);
  return [...starters, '6TH', ...extra];
}

export function getDefaultMinutes(rosterSize = 5) {
  const size = clampTeamSize(rosterSize);
  if (size > 10) return [...getDefaultMinutes(10), ...new Array(size - 10).fill(0)];
  switch (size) {
    case 5: return [38, 38, 38, 38, 38];
    case 6: return [41, 41, 40, 40, 40, 38];
    case 7: return [38, 38, 36, 36, 36, 30, 26];
    case 8: return [36, 36, 36, 34, 34, 24, 22, 18];
    case 9: return [36, 35, 35, 34, 34, 22, 18, 14, 12];
    case 10: return [35, 34, 34, 33, 33, 20, 17, 14, 12, 8];
    default: return [38, 38, 38, 38, 38];
  }
}

// fullGame: a 5-player team in a room drafted with a bench covers all 240 minutes itself.
export function normalizeMinutesArray(rawMinutes, rosterSize = 5, { fullGame = false } = {}) {
  const count = clampTeamSize(rosterSize);
  if (count === 5 && fullGame) return [48, 48, 48, 48, 48];
  const defaults = getDefaultMinutes(count);
  const hasBench = count > 5;
  const lo = hasBench ? 0 : 24;
  const clamped = defaults.map((def, i) => {
    const val = rawMinutes?.[i];
    if (val === undefined || val === null || Number.isNaN(Number(val))) return def;
    return Math.max(lo, Math.min(48, Math.round(Number(val))));
  });
  if (hasBench) {
    let total = clamped.reduce((s, v) => s + v, 0);
    if (total === 0) return [...defaults];
    let guard = 0;
    while (total !== 240 && guard < 400) {
      guard += 1;
      const diff = 240 - total;
      const step = diff > 0 ? 1 : -1;
      // Give spare minutes to players already in the rotation before bringing back a 0m player.
      const keepBenched = step > 0 && clamped.some((v) => v > 0 && v < 48);
      let changed = false;
      for (let i = 0; i < count && total !== 240; i++) {
        if (keepBenched && clamped[i] === 0) continue;
        const next = clamped[i] + step;
        if (next >= 0 && next <= 48) {
          clamped[i] = next;
          total += step;
          changed = true;
        }
      }
      if (!changed) break;
    }
  }
  return clamped;
}

export function createEmptyRoster(rosterSize = 5, positionMode = 'strict') {
  const defaults = getDefaultMinutes(rosterSize);
  return getRosterSlots(rosterSize, positionMode).map((slotType, index) => ({
    slotIndex: index,
    slotType,
    isBench: index >= 5,
    minutes: defaults[index] ?? 30,
    pick: null, // { pickId, player, pricePaid, revealed, clueShown, source, oopPenalty }
  }));
}

export function isBenchSlotType(slotType) {
  return slotType === '6TH' || slotType === 'BN' || /^BN\d+$/.test(String(slotType || ''));
}

export function evaluateSlotFit(player, slotType, oopPenaltyEnabled = true) {
  if (!player) {
    return { fit: 'empty', penalty: 0, label: 'Empty' };
  }
  // Bench spots accept any position with zero penalty
  if (isBenchSlotType(slotType)) {
    return { fit: 'natural', penalty: 0, label: slotType === '6TH' ? '6th Man' : 'Bench' };
  }

  const eligible = Array.isArray(player.eligiblePos) && player.eligiblePos.length > 0
    ? player.eligiblePos
    : [player.primaryPos];

  // Flexible bucket checks
  if (slotType === 'G') {
    if (eligible.includes('PG') || eligible.includes('SG')) {
      return { fit: 'natural', penalty: 0, label: 'Natural G' };
    }
    const minDist = Math.min(...eligible.map((pos) => Math.min(Math.abs(POS_INDEX[pos] - 0), Math.abs(POS_INDEX[pos] - 1))));
    const pen = oopPenaltyEnabled ? (minDist === 1 ? -1 : -3) : 0;
    return { fit: minDist === 1 ? 'stretch' : 'oop', penalty: pen, label: minDist === 1 ? 'Stretch G' : 'Out of Position' };
  }
  if (slotType === 'F') {
    if (eligible.includes('SF') || eligible.includes('PF')) {
      return { fit: 'natural', penalty: 0, label: 'Natural F' };
    }
    const minDist = Math.min(...eligible.map((pos) => Math.min(Math.abs(POS_INDEX[pos] - 2), Math.abs(POS_INDEX[pos] - 3))));
    const pen = oopPenaltyEnabled ? (minDist === 1 ? -1 : -3) : 0;
    return { fit: minDist === 1 ? 'stretch' : 'oop', penalty: pen, label: minDist === 1 ? 'Stretch F' : 'Out of Position' };
  }

  // Strict slot checks (PG, SG, SF, PF, C)
  if (player.primaryPos === slotType || eligible.includes(slotType)) {
    return { fit: 'natural', penalty: 0, label: 'Natural Fit' };
  }

  const targetIdx = POS_INDEX[slotType] ?? 2;
  const distances = eligible.map((pos) => Math.abs((POS_INDEX[pos] ?? 2) - targetIdx));
  const minDist = Math.min(...distances);
  const penalty = oopPenaltyEnabled ? (minDist === 1 ? -1 : -3) : 0;
  return {
    fit: minDist === 1 ? 'stretch' : 'oop',
    penalty,
    label: minDist === 1 ? 'Out of Position' : 'Wrong Position',
  };
}

export function findBestSlotIndex(roster, player) {
  const openIndices = roster
    .map((slot, idx) => ({ slot, idx }))
    .filter(({ slot }) => !slot.pick);

  if (openIndices.length === 0) return -1;

  // For blind picks where we don't want to leak position via slot placement,
  // caller can pass a separate blind placement strategy. When player info IS used:
  // 1. Prefer natural starter slot
  const naturalStarter = openIndices.find(
    ({ slot }) => !slot.isBench && evaluateSlotFit(player, slot.slotType, true).fit === 'natural'
  );
  if (naturalStarter) return naturalStarter.idx;

  // 2. Prefer stretch starter slot (1 pos off)
  const stretchStarter = openIndices.find(
    ({ slot }) => !slot.isBench && evaluateSlotFit(player, slot.slotType, true).fit === 'stretch'
  );
  if (stretchStarter) return stretchStarter.idx;

  // 3. Prefer 6TH / BN bench slot
  const benchSlot = openIndices.find(({ slot }) => slot.isBench);
  if (benchSlot) return benchSlot.idx;

  // 4. Fallback to first available starter slot
  return openIndices[0].idx;
}

export function findBlindSlotIndex(roster) {
  // Simply fills slots in order (PG->SG->SF->PF->C->6TH->BN) so the user's slot
  // doesn't give away the mystery player's real position before reveal!
  return roster.findIndex((slot) => !slot.pick);
}

export function countOpenSlots(roster) {
  return roster.filter((s) => !s.pick).length;
}

export function isRosterFull(roster) {
  return countOpenSlots(roster) === 0;
}

// Exact fast optimal assignment of revealed picks to roster slots (supports 5–10 man rosters).
// Maximizes starter OVR + position fit while placing remaining highest-OVR players in 6TH, BN1, ...
export function optimizeRosterPositions(roster, oopPenaltyEnabled = true) {
  const filledPicks = roster.filter((s) => s.pick && s.pick.player && s.pick.revealed !== false).map((s) => s.pick);
  const hasUnrevealed = roster.some((s) => s.pick && s.pick.revealed === false);
  if (filledPicks.length < 2 || hasUnrevealed) {
    return roster.map((s) => ({ ...s }));
  }

  const starterIndices = [];
  const benchIndices = [];
  for (let i = 0; i < roster.length; i++) {
    if (roster[i].isBench) benchIndices.push(i);
    else starterIndices.push(i);
  }
  const sCount = starterIndices.length;
  const k = filledPicks.length;
  const takeCount = Math.min(sCount, k);

  // Precompute penalty matrix [pickIdx][starterPos] + progressive positional-distance
  // & height-to-slot alignment tiebreaker so a 6'1" PG (Rondo) is NEVER placed at C
  // ahead of a 6'9" forward (Tayshaun Prince) when OOP penalties flatten at -3.
  const parseHeightIn = (h) => {
    const m = String(h || '').match(/(\d+)\s*'\s*(\d+)/);
    return m ? Number(m[1]) * 12 + Number(m[2]) : 78;
  };
  const slotPosIdx = (slotType) => {
    if (slotType === 'G') return 0.5;
    if (slotType === 'F') return 2.5;
    return POS_INDEX[slotType] ?? 2;
  };
  const distCost = [0, 1.0, 2.8, 5.5, 9.0];
  const penTable = filledPicks.map((pk) =>
    starterIndices.map((si) => evaluateSlotFit(pk.player, roster[si].slotType, oopPenaltyEnabled).penalty)
  );
  const alignTable = filledPicks.map((pk) => {
    const p = pk.player;
    const elig = Array.isArray(p.eligiblePos) && p.eligiblePos.length > 0 ? p.eligiblePos : [p.primaryPos];
    const hIn = parseHeightIn(p.stats?.height);
    return starterIndices.map((si) => {
      const sType = roster[si].slotType;
      if (sType === 'G' || sType === 'F') {
        const sIdx = slotPosIdx(sType);
        const minDist = Math.min(...elig.map((pos) => Math.abs((POS_INDEX[pos] ?? 2) - sIdx)));
        return -minDist * 1.6 + (hIn - 78) * (sIdx - 2) * 0.15;
      }
      const sIdx = POS_INDEX[sType] ?? 2;
      const minDist = Math.min(...elig.map((pos) => Math.abs((POS_INDEX[pos] ?? 2) - sIdx)));
      const dCost = distCost[Math.min(4, Math.round(minDist))] || 0;
      return -dCost + (hIn - 78) * (sIdx - 2) * 0.45;
    });
  });
  const ovrs = filledPicks.map((pk) => pk.player.ovr ?? 80);

  let bestScore = -Infinity;
  let bestStarterAssign = new Array(sCount).fill(-1);
  let bestBenchOrder = [];

  const curAssign = new Array(sCount).fill(-1);
  const usedPick = new Array(k).fill(false);

  const permuteStarters = (pos, starterIdxList, subsetMaskScore) => {
    if (pos === takeCount) {
      let effSum = 0;
      let oopCount = 0;
      let alignSum = 0;
      for (let s = 0; s < takeCount; s++) {
        const pi = curAssign[s];
        const pen = penTable[pi][s];
        effSum += Math.max(55, ovrs[pi] + pen);
        alignSum += alignTable[pi][s];
        if (pen < 0) oopCount += 1;
      }
      const starterAvg = effSum / Math.max(1, takeCount);
      const score = starterAvg * 100 - oopCount * 5 + alignSum * 15 + subsetMaskScore;
      if (score > bestScore) {
        bestScore = score;
        bestStarterAssign = new Array(sCount).fill(-1);
        for (let s = 0; s < takeCount; s++) bestStarterAssign[s] = curAssign[s];
        bestBenchOrder = [];
        for (let i = 0; i < k; i++) {
          if (!usedPick[i]) bestBenchOrder.push(i);
        }
        bestBenchOrder.sort((a, b) => ovrs[b] - ovrs[a]);
      }
      return;
    }
    for (let i = 0; i < starterIdxList.length; i++) {
      const pi = starterIdxList[i];
      if (usedPick[pi]) continue;
      usedPick[pi] = true;
      curAssign[pos] = pi;
      permuteStarters(pos + 1, starterIdxList, subsetMaskScore);
      usedPick[pi] = false;
    }
  };

  if (k <= sCount) {
    // Partial or full starting 5: assign each pick to its BEST starter slot (e.g. Shaq -> C, Curry -> PG)
    const slotUsed = new Array(sCount).fill(false);
    const partialAssign = new Array(sCount).fill(-1);
    const assignPicks = (pickPos) => {
      if (pickPos === k) {
        let effSum = 0;
        let oopCount = 0;
        let alignSum = 0;
        for (let s = 0; s < sCount; s++) {
          const pi = partialAssign[s];
          if (pi === -1) continue;
          const pen = penTable[pi][s];
          effSum += Math.max(55, ovrs[pi] + pen);
          alignSum += alignTable[pi][s];
          if (pen < 0) oopCount += 1;
        }
        const score = (effSum / Math.max(1, k)) * 100 - oopCount * 5 + alignSum * 15;
        if (score > bestScore) {
          bestScore = score;
          bestStarterAssign = partialAssign.slice();
          bestBenchOrder = [];
        }
        return;
      }
      for (let s = 0; s < sCount; s++) {
        if (slotUsed[s]) continue;
        slotUsed[s] = true;
        partialAssign[s] = pickPos;
        assignPicks(pickPos + 1);
        partialAssign[s] = -1;
        slotUsed[s] = false;
      }
    };
    assignPicks(0);
  } else {
    // Enumerate C(k, sCount) starter subsets (max C(10,5)=252)
    const chosen = [];
    const pickSubset = (start) => {
      if (chosen.length === sCount) {
        const chosenSet = new Set(chosen);
        let benchSum = 0;
        let benchMax = 0;
        let benchCount = 0;
        for (let i = 0; i < k; i++) {
          if (!chosenSet.has(i)) {
            benchSum += ovrs[i];
            if (ovrs[i] > benchMax) benchMax = ovrs[i];
            benchCount += 1;
          }
        }
        const benchAvg = benchCount > 0 ? benchSum / benchCount : 0;
        const bonus = benchAvg * 20 + benchMax * 0.05;
        permuteStarters(0, chosen, bonus);
        return;
      }
      const need = sCount - chosen.length;
      for (let i = start; i <= k - need; i++) {
        chosen.push(i);
        pickSubset(i + 1);
        chosen.pop();
      }
    };
    pickSubset(0);
  }

  const next = roster.map((s) => ({ ...s, pick: null }));
  for (let s = 0; s < sCount; s++) {
    const pi = bestStarterAssign[s];
    if (pi !== -1) next[starterIndices[s]].pick = filledPicks[pi];
  }
  for (let b = 0; b < benchIndices.length && b < bestBenchOrder.length; b++) {
    next[benchIndices[b]].pick = filledPicks[bestBenchOrder[b]];
  }
  return next;
}

// rotationSize (5-10) picks the starters plus the best bench players and sets everyone else to 0m.
export function optimizeRosterMinutes(roster, { injuriesEnabled = false, rotationSize = null, fullGame = false } = {}) {
  const n = Array.isArray(roster) ? roster.length : 0;
  if (n <= 0) return [];
  const defaults = getDefaultMinutes(n);

  const info = roster.map((slot, idx) => {
    const p = slot?.pick?.player || null;
    const ovr = p ? Number(p.ovr ?? 80) : 0;
    const risk = p ? getPlayerInjuryRisk(p) : 2;
    const isFragile = Boolean(injuriesEnabled && risk >= 4);
    return {
      idx,
      hasPlayer: Boolean(p),
      isBench: Boolean(slot?.isBench || idx >= 5),
      ovr,
      effOvr: ovr - (isFragile ? 2 : 0),
      isFragile,
    };
  });

  if (n <= 5) {
    if (fullGame) return normalizeMinutesArray([], n, { fullGame });
    const ranked = [...info].filter((x) => x.hasPlayer).sort((a, b) => b.effOvr - a.effOvr || b.ovr - a.ovr);
    const out = new Array(n).fill(38);
    const targets = [40, 40, 38, 38, 36];
    ranked.forEach((item, rank) => {
      const cap = item.isFragile ? 38 : 41;
      out[item.idx] = Math.min(cap, targets[rank] ?? 36);
    });
    return out;
  }

  const sized = Number.isInteger(rotationSize);
  const inRotation = new Set(
    sized
      ? [...info]
          .filter((x) => x.hasPlayer)
          .sort((a, b) => Number(a.isBench) - Number(b.isBench) || b.effOvr - a.effOvr || b.ovr - a.ovr)
          .slice(0, Math.max(5, rotationSize))
          .map((x) => x.idx)
      : info.map((x) => x.idx)
  );

  // 6+ man rosters: smart starter/bench rotation summing to exact 240
  const caps = info.map((x) => {
    if (!inRotation.has(x.idx)) return 0;
    if (!x.hasPlayer) return x.isBench ? 24 : 38;
    if (!x.isBench) return x.isFragile ? 38 : 40;
    return x.isFragile ? 30 : 34;
  });

  const mins = info.map((x, idx) => {
    if (!inRotation.has(idx)) return 0;
    if (!x.hasPlayer) return x.isBench ? Math.min(14, defaults[idx] ?? 14) : 36;
    if (!x.isBench) {
      const base = x.ovr >= 93 ? 40 : x.ovr >= 89 ? 38 : x.ovr >= 85 ? 36 : x.ovr >= 80 ? 33 : 28;
      return Math.min(caps[idx], base);
    }
    const base = x.ovr >= 88 ? 28 : x.ovr >= 84 ? 24 : x.ovr >= 80 ? 18 : x.ovr >= 76 ? 10 : 4;
    return Math.min(caps[idx], sized ? Math.max(6, base) : base);
  });

  // DNP-CD weak bench players (< 75 OVR) when the rest of the roster can carry 240 comfortably
  if (n >= 7 && !sized) {
    const weakBench = info
      .filter((x) => x.isBench && x.hasPlayer && x.ovr < 75)
      .sort((a, b) => a.ovr - b.ovr);
    const activeCaps = [...caps];
    for (const wb of weakBench) {
      const otherCapSum = activeCaps.reduce((s, c, i) => (i === wb.idx ? s : s + c), 0);
      if (otherCapSum >= 240) {
        mins[wb.idx] = 0;
        activeCaps[wb.idx] = 0;
      }
    }
  }

  const addOrder = [...info].sort((a, b) => b.effOvr - a.effOvr || b.ovr - a.ovr);
  const subOrder = [...info].sort((a, b) => {
    if (a.isBench !== b.isBench) return a.isBench ? -1 : 1;
    return a.ovr - b.ovr || a.effOvr - b.effOvr;
  });

  let total = mins.reduce((s, v) => s + v, 0);
  let guard = 0;
  while (total < 240 && guard < 800) {
    guard += 1;
    let changed = false;
    // Pass 1: honor durability caps (40/38 starters, 34/30 bench)
    for (const item of addOrder) {
      if (total >= 240) break;
      if (mins[item.idx] < caps[item.idx] && !(n >= 7 && item.isBench && item.hasPlayer && item.ovr < 75 && mins[item.idx] === 0)) {
        mins[item.idx] += 1;
        total += 1;
        changed = true;
      }
    }
    if (changed) continue;
    // Pass 2: relax up to 48 only if still short of 240
    for (const item of addOrder) {
      if (total >= 240) break;
      if (!inRotation.has(item.idx)) continue;
      const hardCap = item.isFragile ? 41 : 48;
      if (mins[item.idx] < hardCap) {
        mins[item.idx] += 1;
        total += 1;
        changed = true;
      }
    }
    if (changed) continue;
    // Pass 3: a short rotation the person asked for plays through the injury-risk cap
    for (const item of sized ? addOrder : []) {
      if (total >= 240) break;
      if (inRotation.has(item.idx) && mins[item.idx] < 48) {
        mins[item.idx] += 1;
        total += 1;
        changed = true;
      }
    }
    if (!changed) break;
  }

  while (total > 240 && guard < 1600) {
    guard += 1;
    let changed = false;
    for (const item of subOrder) {
      if (total <= 240) break;
      const floor = item.isBench ? (sized && inRotation.has(item.idx) ? 6 : 0) : 20;
      if (mins[item.idx] > floor) {
        mins[item.idx] -= 1;
        total -= 1;
        changed = true;
      }
    }
    if (!changed) {
      for (const item of subOrder) {
        if (total <= 240) break;
        if (mins[item.idx] > 0) {
          mins[item.idx] -= 1;
          total -= 1;
          changed = true;
        }
      }
    }
    if (!changed) break;
  }

  return normalizeMinutesArray(mins, n);
}

export function getMaxLegalBid(manager, budgetRule = 'shorts-zero') {
  const open = countOpenSlots(manager.roster);
  if (open <= 0) return 0;
  if (budgetRule === 'reserve-one') {
    // Must keep $1 for each OTHER open slot
    return Math.max(0, manager.budget - Math.max(0, open - 1));
  }
  return Math.max(0, manager.budget);
}

export function buildLineupScoutingReport(roster, oopPenaltyEnabled = true) {
  const starters = (roster || []).filter((s) => !s.isBench && s.pick?.player && s.pick.revealed !== false);
  if (starters.length < 3) {
    return {
      verdict: 'Incomplete lineup',
      traits: [],
      strengths: [],
      watchouts: [],
      recommendedPlan: { id: 'balanced', label: 'Balanced', reason: 'Fill out your starting five to get a game plan recommendation.' },
    };
  }

  const lastName = (name) => {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return 'Player';
    const suffix = /^(Jr\.?|Sr\.?|II|III|IV|V)$/i;
    if (parts.length >= 2 && suffix.test(parts[parts.length - 1])) return parts[parts.length - 2];
    return parts[parts.length - 1];
  };
  const joinNames = (list) => {
    if (list.length === 0) return '';
    if (list.length === 1) return list[0];
    if (list.length === 2) return `${list[0]} and ${list[1]}`;
    return `${list.slice(0, -1).join(', ')}, and ${list[list.length - 1]}`;
  };
  const parseInches = (h) => {
    const m = String(h || '').match(/(\d+)'\s*(\d+)/);
    return m ? Number(m[1]) * 12 + Number(m[2]) : 78;
  };

  const analyzed = starters.map((s) => {
    const p = s.pick.player;
    const info = getPlayerArchetype(p);
    const ball = getPlayerBallProfile(p);
    const fit = evaluateSlotFit(p, s.slotType, oopPenaltyEnabled);
    return {
      player: p,
      name: p.name,
      last: lastName(p.name),
      slotType: s.slotType,
      pos: p.primaryPos || s.slotType,
      inches: parseInches(p.stats?.height),
      off: p.ratings?.offense ?? 75,
      def: p.ratings?.defense ?? 75,
      ply: p.ratings?.playmaking ?? 70,
      reb: p.ratings?.rebounding ?? 70,
      clu: p.ratings?.clutch ?? 75,
      tags: info.tags,
      ball,
      fit,
    };
  });

  const n = analyzed.length;
  const spacers = analyzed.filter((a) => a.tags.isSpacer);
  const nonShooters = analyzed.filter((a) => a.tags.isNonShooter);
  const rimProtectors = analyzed.filter((a) => a.tags.isRimProtector);
  const stretchBigs = analyzed.filter((a) => a.tags.isStretchBig);
  const wingStoppers = analyzed.filter((a) => a.tags.isWingStopper);
  const creators = analyzed.filter((a) => a.tags.isPrimaryCreator || a.tags.isPlaymaker);
  const helios = analyzed.filter((a) => a.ball.usageTier === 'heliocentric');
  const ballDominant = analyzed.filter((a) => a.tags.isBallDominant);
  const weakLinks = analyzed.filter((a) => a.ball.isWeakLink);
  const guards = analyzed.filter((a) => a.slotType === 'PG' || a.slotType === 'SG' || a.pos === 'PG' || a.pos === 'SG');
  const smallGuards = guards.filter((g) => g.inches <= 75);
  const oopPlayers = analyzed.filter((a) => a.fit.penalty < 0);

  const synergy = evaluateTeamSynergy(roster, oopPenaltyEnabled);
  const bonus = synergy.bonus;
  const verdict =
    bonus >= 2.2
      ? 'Strong fit'
      : bonus >= 0.9
      ? 'Solid fit'
      : bonus > -0.8
      ? 'Balanced fit'
      : bonus > -2.0
      ? 'Clunky fit'
      : 'Rough fit';

  // 4 tangible court trait pills (no fake decimals)
  const spacingTone = spacers.length >= 4 && nonShooters.length === 0 ? 'good' : nonShooters.length >= 2 ? 'warn' : 'neutral';
  const rimTone = rimProtectors.length >= 2 || (rimProtectors.length === 1 && wingStoppers.length >= 1) ? 'good' : rimProtectors.length === 0 ? 'warn' : 'neutral';
  const rimValue = rimProtectors.length >= 2 ? 'Strong' : rimProtectors.length === 1 ? 'Solid' : 'Thin';
  const rimDetail = rimProtectors.length ? joinNames(rimProtectors.slice(0, 2).map((a) => a.last)) : 'No rim anchor';

  const ballTone = helios.length >= 3 || ballDominant.length >= 4 || creators.length === 0 ? 'warn' : creators.length >= 1 && helios.length <= 2 ? 'good' : 'neutral';
  const ballValue = helios.length >= 3 || ballDominant.length >= 4 ? 'Ball-heavy' : creators.length === 0 ? 'Needs creator' : 'Balanced';
  const ballDetail = creators.length ? joinNames(creators.slice(0, 2).map((a) => a.last)) : 'No floor general';

  const weakTone = weakLinks.length >= 2 ? 'warn' : weakLinks.length === 1 ? 'neutral' : 'good';
  const weakValue = weakLinks.length === 0 ? 'None' : `${weakLinks.length} target${weakLinks.length === 1 ? '' : 's'}`;
  const weakDetail = weakLinks.length ? joinNames(weakLinks.slice(0, 2).map((a) => a.last)) : 'No easy mismatch';

  const traits = [
    {
      label: 'Spacing',
      value: `${spacers.length} of ${n} shooters`,
      detail: nonShooters.length ? `${joinNames(nonShooters.slice(0, 2).map((a) => a.last))} non-shooter${nonShooters.length === 1 ? '' : 's'}` : 'Everyone stretches the floor',
      tone: spacingTone,
    },
    { label: 'Rim defense', value: rimValue, detail: rimDetail, tone: rimTone },
    { label: 'Ball movement', value: ballValue, detail: ballDetail, tone: ballTone },
    { label: 'Weak links', value: weakValue, detail: weakDetail, tone: weakTone },
  ];

  // Max 2 concrete player-named strengths
  const strengths = [];
  if (rimProtectors.length >= 1 && wingStoppers.length >= 1) {
    const rimNames = joinNames(rimProtectors.slice(0, 2).map((a) => a.last));
    const wingOnly = wingStoppers.filter((w) => !rimProtectors.includes(w));
    const wingNames = joinNames(wingOnly.slice(0, 2).map((a) => a.last));
    strengths.push(
      wingOnly.length
        ? `${rimNames} anchor${rimProtectors.length === 1 ? 's' : ''} the paint while ${wingNames} lock${wingOnly.length === 1 ? 's' : ''} up the perimeter.`
        : `${rimNames} give${rimProtectors.length === 1 ? 's' : ''} you reliable rim protection and switchable size.`
    );
  } else if (rimProtectors.length >= 2) {
    strengths.push(`${joinNames(rimProtectors.slice(0, 2).map((a) => a.last))} protect the rim and control the defensive glass.`);
  } else if (wingStoppers.length >= 2) {
    strengths.push(`${joinNames(wingStoppers.slice(0, 2).map((a) => a.last))} can switch across wings and slow down opposing scorers.`);
  }

  if (strengths.length < 2 && creators.length >= 1 && stretchBigs.length >= 1) {
    const cNames = joinNames(creators.slice(0, 2).map((a) => a.last));
    const sNames = joinNames(stretchBigs.slice(0, 1).map((a) => a.last));
    strengths.push(`${cNames} share creation cleanly while ${sNames} pulls bigs out of the paint.`);
  } else if (strengths.length < 2 && spacers.length >= 4 && nonShooters.length === 0) {
    strengths.push(`${joinNames(spacers.slice(0, 3).map((a) => a.last))} keep all four lanes open for clean driving angles.`);
  } else if (strengths.length < 2 && creators.length >= 1 && helios.length <= 2) {
    const topScorer = [...analyzed].sort((a, b) => b.off - a.off)[0];
    const leadCreator = creators.find((c) => c.player.id !== topScorer?.player.id) || creators[0];
    if (topScorer && leadCreator && topScorer.player.id !== leadCreator.player.id) {
      strengths.push(`${leadCreator.last} sets the table cleanly for ${topScorer.last} without bogging down the offense.`);
    } else if (topScorer) {
      strengths.push(`${topScorer.last} carries a clear go-to scoring load with a steady supporting cast.`);
    }
  }

  if (strengths.length === 0) {
    const topTwo = [...analyzed].sort((a, b) => (b.off + b.def) - (a.off + a.def)).slice(0, 2);
    strengths.push(`${joinNames(topTwo.map((a) => a.last))} lead your two-way core.`);
  }

  // Max 2 honest player-named watchouts (even strong lineups get a real tactical note when applicable)
  const watchouts = [];
  if (nonShooters.length >= 2) {
    watchouts.push(`Crowded paint: defenders can sag off ${joinNames(nonShooters.slice(0, 2).map((a) => a.last))} to clog driving lanes.`);
  } else if (nonShooters.length === 1) {
    watchouts.push(`Half-court spacing: teams can help off ${nonShooters[0].last} on late-clock drives.`);
  }
  if (watchouts.length < 2 && (helios.length >= 3 || ballDominant.length >= 4)) {
    const hNames = joinNames((helios.length >= 3 ? helios : ballDominant).slice(0, 3).map((a) => a.last));
    watchouts.push(`Tough shot distribution: ${hNames} all prefer the ball in their hands.`);
  }
  if (watchouts.length < 2 && rimProtectors.length === 0) {
    watchouts.push('Thin at the rim: paint-heavy teams will challenge you inside and on the glass.');
  }
  if (watchouts.length < 2 && weakLinks.length >= 1) {
    watchouts.push(`Defensive target: opponents will look to hunt ${joinNames(weakLinks.slice(0, 2).map((a) => a.last))} in ball screens.`);
  }
  if (watchouts.length < 2 && creators.length === 0) {
    watchouts.push('No true table-setter: late half-court possessions may turn into tough isolations.');
  }
  if (watchouts.length < 2 && oopPlayers.length >= 1) {
    watchouts.push(`Playing out of position: ${joinNames(oopPlayers.slice(0, 2).map((a) => a.last))} take a fit hit in their current slot.`);
  }
  if (watchouts.length < 2 && smallGuards.length >= 2) {
    watchouts.push(`Backcourt size: ${joinNames(smallGuards.slice(0, 2).map((a) => a.last))} give up height against bigger wings.`);
  }
  if (watchouts.length === 0) {
    const lowestDef = [...analyzed].sort((a, b) => a.def - b.def)[0];
    watchouts.push(`Smallest gap: ${lowestDef.last} is the likeliest spot opponents test on defense.`);
  }

  // Tie directly to a real GameplanId
  const avgDef = analyzed.reduce((s, a) => s + a.def, 0) / n;
  const avgOff = analyzed.reduce((s, a) => s + a.off, 0) / n;
  const avgReb = analyzed.reduce((s, a) => s + a.reb, 0) / n;
  const topStar = [...analyzed].sort((a, b) => (b.off + b.clu * 0.4) - (a.off + a.clu * 0.4))[0];
  const secondStar = [...analyzed].sort((a, b) => (b.off + b.clu * 0.4) - (a.off + a.clu * 0.4))[1];

  let recommendedPlan = {
    id: 'balanced',
    label: 'Balanced',
    reason: 'Your five has no glaring tilt — keep your mix of shots and matchups flexible.',
  };
  if (rimProtectors.length >= 1 && (avgDef >= 86 || avgDef - avgOff >= 1.5)) {
    recommendedPlan = {
      id: 'lockdown',
      label: 'Lockdown D',
      reason: `${joinNames(rimProtectors.slice(0, 2).map((a) => a.last))} make you tougher in a physical half-court game than a track meet.`,
    };
  } else if (spacers.length >= 4 && nonShooters.length === 0 && avgOff >= 86) {
    recommendedPlan = {
      id: 'pace-and-space',
      label: 'Pace & Space',
      reason: `${spacers.length} shooters on the floor lets you push tempo and generate open threes.`,
    };
  } else if (rimProtectors.length >= 2 || (nonShooters.length >= 1 && avgReb >= 84)) {
    recommendedPlan = {
      id: 'paint-bully',
      label: 'Paint Bully',
      reason: 'Play through your interior size and punish smaller lineups on the glass.',
    };
  } else if (topStar && secondStar && topStar.off >= 94 && topStar.off - secondStar.off >= 5) {
    recommendedPlan = {
      id: 'feed-star',
      label: 'Feed the Star',
      reason: `Lean on ${topStar.last} down the stretch — they have a clear scoring edge over the rest of the group.`,
    };
  }

  return {
    verdict,
    traits,
    strengths: strengths.slice(0, 2),
    watchouts: watchouts.slice(0, 2),
    recommendedPlan,
  };
}

export function calculateTeamMetrics(roster, oopPenaltyEnabled = true, options = {}) {
  const starterSlots = roster.filter((s) => !s.isBench);
  const benchSlots = roster.filter((s) => s.isBench);

  const filledStarters = starterSlots.filter((s) => s.pick && s.pick.player);
  const filledBench = benchSlots.filter((s) => s.pick && s.pick.player);
  const allFilled = [...filledStarters, ...filledBench];

  if (allFilled.length === 0) {
    return {
      teamOvr: 0,
      starterOvr: 0,
      benchOvr: 0,
      benchBonus: 0,
      totalPenalty: 0,
      oopCount: 0,
      offense: 0,
      defense: 0,
      playmaking: 0,
      rebounding: 0,
      clutch: 0,
      chemistry: 0,
      hasBench: benchSlots.length > 0,
      synergy: { bonus: 0, label: 'Incomplete', badges: [], archetypes: [] },
    scouting: buildLineupScoutingReport(roster, oopPenaltyEnabled),
  };
}

  const defaultMins = getDefaultMinutes(roster.length);
  const slotMinutes = (s) => {
    const raw = s.minutes;
    const def = defaultMins[s.slotIndex] ?? (s.isBench ? 26 : 38);
    if (raw === undefined || raw === null || Number.isNaN(Number(raw))) return def;
    return Math.max(0, Math.min(48, Number(raw)));
  };
  const fatiguePenalty = computeFatiguePenalty;

  let totalPenalty = 0;
  let oopCount = 0;
  const starterDetails = filledStarters.map((s) => {
    const mins = slotMinutes(s);
    const fit = evaluateSlotFit(s.pick.player, s.slotType, oopPenaltyEnabled);
    totalPenalty += fit.penalty;
    if (fit.penalty < 0) oopCount += 1;
    const effOvr = Math.max(55, s.pick.player.ovr + fit.penalty - fatiguePenalty(mins));
    return { s, mins, effOvr };
  });

  const starterMinSum = starterDetails.reduce((a, x) => a + x.mins, 0);
  const starterOvr = starterDetails.length
    ? starterMinSum > 0
      ? starterDetails.reduce((a, x) => a + x.effOvr * x.mins, 0) / starterMinSum
      : starterDetails.reduce((a, x) => a + x.effOvr, 0) / starterDetails.length
    : 0;

  const benchDetails = filledBench.map((s) => {
    const mins = slotMinutes(s);
    const effOvr = Math.max(55, s.pick.player.ovr - fatiguePenalty(mins));
    return { s, mins, effOvr };
  });

  const benchMinSum = benchDetails.reduce((a, x) => a + x.mins, 0);
  const benchOvr = benchDetails.length
    ? benchMinSum > 0
      ? benchDetails.reduce((a, x) => a + x.effOvr * x.mins, 0) / benchMinSum
      : benchDetails.reduce((a, x) => a + x.effOvr, 0) / benchDetails.length
    : 0;

  const allDetails = [...starterDetails, ...benchDetails];
  const allMinSum = allDetails.reduce((a, x) => a + x.mins, 0);

  const avgStatWeighted = (key, details) => {
    if (!details.length) return 0;
    const sumM = details.reduce((a, x) => a + x.mins, 0);
    if (sumM <= 0) {
      return Math.round(details.reduce((sum, x) => sum + (x.s.pick.player.ratings?.[key] ?? 75), 0) / details.length);
    }
    return Math.round(
      details.reduce(
        (sum, x) => sum + Math.max(50, (x.s.pick.player.ratings?.[key] ?? 75) - fatiguePenalty(x.mins)) * x.mins,
        0
      ) / sumM
    );
  };

  const baseDetails = benchSlots.length > 0 ? allDetails : starterDetails;
  const offense = avgStatWeighted('offense', baseDetails);
  const defense = avgStatWeighted('defense', baseDetails);
  const playmaking = avgStatWeighted('playmaking', baseDetails);
  const rebounding = avgStatWeighted('rebounding', baseDetails);
  const clutch = avgStatWeighted('clutch', baseDetails);

  // Archetype-based team synergy + strategic bench unit folded into chemistry & team OVR
  const synergy = evaluateTeamSynergy(roster, oopPenaltyEnabled, options);
  const benchSynergy = evaluateBenchUnit(roster, oopPenaltyEnabled);
  const baseChem =
    playmaking * 0.35 +
    defense * 0.35 +
    (oopCount === 0 ? 100 : Math.max(65, 92 - oopCount * 8)) * 0.30;
  const chemistry = Math.min(99, Math.max(50, Math.round(baseChem + synergy.bonus * 3.5)));

  let rawTeamOvr;
  let benchBonus = 0;
  if (benchSlots.length > 0 && allMinSum > 0) {
    // Minute-weighted rotation OVR directly reflects playoff minutes allocation!
    rawTeamOvr = allDetails.reduce((a, x) => a + x.effOvr * x.mins, 0) / allMinSum;
    benchBonus = filledBench.length > 0 ? Number(((benchOvr - 80) * (benchMinSum / Math.max(1, allMinSum)) * 0.5).toFixed(2)) : 0;
    rawTeamOvr += benchSynergy.bonus * 0.55;
  } else {
    // 5-man rotation: if starters are rested below 200 total min, blend mild replacement impact (76 OVR)
    rawTeamOvr = starterOvr;
    if (filledStarters.length === 5 && starterMinSum < 180) {
      const repWeight = (180 - starterMinSum) / 240;
      rawTeamOvr = starterOvr * (1 - repWeight) + 76 * repWeight;
    }
  }
  rawTeamOvr += (chemistry - 82) * 0.05 + synergy.bonus * 0.75;
  const teamOvr = Number(Math.min(99.9, Math.max(60, rawTeamOvr)).toFixed(1));

  return {
    teamOvr,
    starterOvr: Number(starterOvr.toFixed(1)),
    benchOvr: Number(benchOvr.toFixed(1)),
    benchBonus,
    totalPenalty,
    oopCount,
    offense,
    defense,
    playmaking,
    rebounding,
    clutch,
    chemistry,
    hasBench: benchSlots.length > 0,
    synergy,
    benchSynergy,
    scouting: buildLineupScoutingReport(roster, oopPenaltyEnabled),
  };
}

export function gradePickValue(player, pricePaid, opts = {}) {
  if (!player) return { tag: 'UNKNOWN', tone: 'slate', score: 0, expectedPrice: 0 };
  const baseExpected =
    player.ovr >= 96 ? 10 :
    player.ovr >= 93 ? 7 :
    player.ovr >= 90 ? 5 :
    player.ovr >= 86 ? 3 :
    player.ovr >= 82 ? 2 : 1;

  const rawScale =
    opts?.startingBudget && opts?.rosterSize
      ? (opts.startingBudget / Math.max(1, opts.rosterSize)) / 4
      : 1;
  const scale = Math.max(0.7, Math.min(1.8, rawScale));
  const expectedPrice = Math.max(1, Math.round(baseExpected * scale));

  const paid = Math.max(0, Number(pricePaid) || 0);
  const diff = expectedPrice - paid;

  if (paid === 0) {
    if (player.ovr >= 90) return { tag: 'ALL-TIME STEAL', tone: 'emerald', score: diff, expectedPrice };
    if (player.ovr >= 85) return { tag: 'STEAL', tone: 'emerald', score: diff, expectedPrice };
    return { tag: 'FAIR VALUE', tone: 'blue', score: Math.max(0, diff), expectedPrice };
  }
  if (player.tier === 'C' && paid >= Math.max(4, Math.round(4 * scale))) {
    return { tag: 'TRAP PICK!', tone: 'red', score: diff, expectedPrice };
  }
  if (diff >= 3 || (player.tier === 'S' && paid <= Math.max(3, Math.round(3 * scale)))) {
    return { tag: 'ALL-TIME STEAL', tone: 'emerald', score: diff, expectedPrice };
  }
  if (diff >= 1) {
    return { tag: 'STEAL', tone: 'emerald', score: diff, expectedPrice };
  }
  if (diff <= -4) {
    return { tag: 'MASSIVE OVERPAY', tone: 'red', score: diff, expectedPrice };
  }
  if (diff <= -2) {
    return { tag: 'OVERPAY', tone: 'amber', score: diff, expectedPrice };
  }
  return { tag: 'FAIR VALUE', tone: 'blue', score: diff, expectedPrice };
}

function gradeFromNetValue(netValue, avgOvr) {
  const score = netValue * 1.4 + (avgOvr - 87) * 1.1;
  if (score >= 9) return { grade: 'A+', gradeTone: 'emerald' };
  if (score >= 6) return { grade: 'A', gradeTone: 'emerald' };
  if (score >= 3.5) return { grade: 'A-', gradeTone: 'emerald' };
  if (score >= 1.5) return { grade: 'B+', gradeTone: 'blue' };
  if (score >= -0.5) return { grade: 'B', gradeTone: 'blue' };
  if (score >= -2.5) return { grade: 'B-', gradeTone: 'amber' };
  if (score >= -5) return { grade: 'C+', gradeTone: 'amber' };
  if (score >= -8) return { grade: 'C', gradeTone: 'amber' };
  return { grade: 'D', gradeTone: 'red' };
}

export function computeDraftReview(managers, settings = {}) {
  const gradeOpts = {
    startingBudget: settings?.startingBudget || 20,
    rosterSize: settings?.rosterSize || 5,
  };
  const usesPriceLadder = !['random-team-snake', 'salary-cap', 'team-auction', 'draft-class-auction'].includes(settings.mode);
  let bestSteal = null;
  let worstOverpay = null;

  const reviewManagers = (managers || []).map((m) => {
    const picks = [];
    let spent = 0;
    let expectedTotal = 0;
    let ovrSum = 0;
    let stealCount = 0;
    let overpayCount = 0;

    for (const slot of m.roster || []) {
      const p = slot.pick?.player;
      if (!p) continue;
      const pricePaid = Math.max(0, Number(slot.pick.pricePaid) || 0);
      const fit = evaluateSlotFit(p, slot.slotType, settings.oopPenaltyEnabled !== false);
      const graded = usesPriceLadder
        ? gradePickValue(p, pricePaid, gradeOpts)
        : { expectedPrice: pricePaid, tag: fit.label, tone: fit.penalty ? 'amber' : 'slate' };
      const diff = graded.expectedPrice - pricePaid;
      spent += pricePaid;
      expectedTotal += graded.expectedPrice;
      ovrSum += Number(p.ovr) || 0;
      if (graded.tone === 'emerald') stealCount += 1;
      if (graded.tag === 'OVERPAY' || graded.tag === 'MASSIVE OVERPAY' || graded.tag === 'TRAP PICK!') {
        overpayCount += 1;
      }

      const pickRow = {
        managerId: m.id,
        managerName: m.name,
        slotType: slot.slotType,
        playerId: p.id,
        playerName: p.name,
        nbaId: p.nbaId ?? null,
        team: p.team || 'NBA',
        teamColor: p.teamColor || '#334155',
        secondaryColor: p.secondaryColor || '#F59E0B',
        jersey: p.jersey || '',
        pos: p.primaryPos || '',
        ovr: Number(p.ovr) || 0,
        tier: p.tier || 'B',
        pricePaid,
        alternative: slot.pick.alternative || null,
        expectedPrice: graded.expectedPrice,
        diff,
        source: slot.pick.source || 'auction',
        forcedByName: slot.pick.forcedByName || null,
        tag: graded.tag,
        tone: graded.tone,
      };
      picks.push(pickRow);

      if (
        !bestSteal ||
        diff > bestSteal.diff ||
        (diff === bestSteal.diff && pickRow.ovr > bestSteal.ovr)
      ) {
        bestSteal = pickRow;
      }

      if (pricePaid >= 2 || pickRow.tag === 'TRAP PICK!') {
        if (
          !worstOverpay ||
          diff < worstOverpay.diff ||
          (diff === worstOverpay.diff && pricePaid > worstOverpay.pricePaid)
        ) {
          worstOverpay = pickRow;
        }
      }
    }

    const count = picks.length;
    const avgOvr = count > 0 ? Number((ovrSum / count).toFixed(1)) : 0;
    const netValue = expectedTotal - spent;
    const { grade, gradeTone } = gradeFromNetValue(netValue, avgOvr);

    return {
      managerId: m.id,
      managerName: m.name,
      isBot: Boolean(m.isBot),
      spent,
      expectedTotal,
      netValue,
      avgOvr,
      stealCount,
      overpayCount,
      grade,
      gradeTone,
      picks,
    };
  });

  if (!usesPriceLadder || bestSteal?.diff <= 0) bestSteal = null;
  if (worstOverpay && worstOverpay.diff >= 0 && worstOverpay.tag !== 'TRAP PICK!') worstOverpay = null;

  return {
    usesPriceLadder,
    managers: reviewManagers,
    bestSteal,
    worstOverpay,
  };
}

export function computeDraftAwards(managers, oopPenaltyEnabled = true, showRatings = true, mode = null) {
  const priceAwards = !['random-team-snake', 'salary-cap', 'team-auction', 'draft-class-auction'].includes(mode);
  const awards = [];
  let bestSteal = null;
  let worstOverpay = null;
  let bestBench = null;
  let topStar = null;

  for (const m of managers) {
    const metrics = calculateTeamMetrics(m.roster, oopPenaltyEnabled);
    if (metrics.hasBench && metrics.benchOvr > 0) {
      if (!bestBench || metrics.benchOvr > bestBench.value) {
        bestBench = { managerId: m.id, managerName: m.name, value: metrics.benchOvr };
      }
    }

    for (const slot of m.roster) {
      if (!slot.pick?.player) continue;
      const p = slot.pick.player;
      const price = slot.pick.pricePaid ?? 0;
      const valueRatio = p.ovr / Math.max(0.75, price);
      const grade = gradePickValue(p, price);

      if (!bestSteal || valueRatio > bestSteal.valueRatio || (valueRatio === bestSteal.valueRatio && p.ovr > bestSteal.player.ovr)) {
        bestSteal = { managerId: m.id, managerName: m.name, player: p, pricePaid: price, valueRatio };
      }

      const overpayScore = price - (p.ovr - 74) * 0.42;
      if (price >= 3 && (!worstOverpay || overpayScore > worstOverpay.overpayScore)) {
        worstOverpay = { managerId: m.id, managerName: m.name, player: p, pricePaid: price, overpayScore, tag: grade.tag };
      }

      if (!topStar || p.ovr > topStar.player.ovr || (p.ovr === topStar.player.ovr && price < topStar.pricePaid)) {
        topStar = { managerId: m.id, managerName: m.name, player: p, pricePaid: price };
      }
    }
  }

  if (priceAwards && bestSteal) {
    awards.push({
      id: 'steal',
      title: 'Steal of the Draft',
      managerId: bestSteal.managerId,
      managerName: bestSteal.managerName,
      playerName: bestSteal.player.name,
      detail: showRatings ? `$${bestSteal.pricePaid} for ${bestSteal.player.ovr} OVR` : `Landed for $${bestSteal.pricePaid}`,
      tone: 'emerald',
    });
  }
  if (priceAwards && worstOverpay) {
    awards.push({
      id: 'overpay',
      title: 'Biggest Overpay',
      managerId: worstOverpay.managerId,
      managerName: worstOverpay.managerName,
      playerName: worstOverpay.player.name,
      detail: showRatings ? `Paid $${worstOverpay.pricePaid} (${worstOverpay.player.ovr} OVR)` : `Paid $${worstOverpay.pricePaid}`,
      tone: 'red',
    });
  }
  if (bestBench) {
    awards.push({
      id: 'bench',
      title: 'Best Bench Mob',
      managerId: bestBench.managerId,
      managerName: bestBench.managerName,
      playerName: showRatings ? `${bestBench.value.toFixed(1)} Bench OVR` : bestBench.managerName,
      detail: '6th Man & Bench Depth Edge',
      tone: 'amber',
    });
  }
  if (topStar) {
    awards.push({
      id: 'star',
      title: 'Best Overall Player',
      managerId: topStar.managerId,
      managerName: topStar.managerName,
      playerName: topStar.player.name,
      detail: showRatings ? `${topStar.player.ovr} OVR${priceAwards ? ` · $${topStar.pricePaid}` : ''}` : 'Best overall player',
      tone: 'blue',
    });
  }

  return awards;
}

function randRange(min, max, random = Math.random) {
  return min + random() * (max - min);
}

// Finals MVP impact: scoring and creation lead. Rebounds stay light so a 19/8/1 big can't pass a better scorer.
function seriesImpact(t) {
  return t.pts + t.reb * 0.4 + t.ast * 0.8 + t.stl * 0.5 + t.blk * 0.4 - t.tov * 0.3;
}

export function pickSeriesMvp(games, boxKey) {
  if (!games.length) return null;
  // Full-series totals, so one hot night (or a short injury stint) can't outrank sustained impact.
  const SUM_KEYS = ['pts', 'reb', 'ast', 'stl', 'blk', 'tov'];
  const totals = new Map();
  for (const game of games) {
    for (const row of game[boxKey] || []) {
      if (!totals.has(row.playerId)) {
        totals.set(row.playerId, { ...row, ...Object.fromEntries(SUM_KEYS.map((key) => [key, 0])), played: 0 });
      }
      if (row.min === 0) continue;
      const total = totals.get(row.playerId);
      for (const key of SUM_KEYS) total[key] += row[key] || 0;
      total.played++;
    }
  }
  const mvp = [...totals.values()].filter(player => player.played).sort((a, b) =>
    seriesImpact(b) - seriesImpact(a) || b.pts - a.pts
  )[0];
  if (!mvp) return null;
  const mean = stat => (mvp[stat] / mvp.played).toFixed(1);
  return {
    playerId: mvp.playerId, name: mvp.name, nbaId: mvp.nbaId,
    teamColor: mvp.teamColor, jersey: mvp.jersey,
    statLine: `${mean('pts')} PPG • ${mean('reb')} RPG • ${mean('ast')} APG`,
  };
}

function pickFromPool(pool, fallbackTeam) {
  if (pool.length === 0) {
    return {
      name: fallbackTeam.name,
      nbaId: null,
      teamColor: '#F59E0B',
      jersey: '0',
    };
  }
  return pool[Math.floor(Math.random() * pool.length)];
}

function formatClock(sec) {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function decomposeScoreToPossessions(totalPts, targetThrees = 12) {
  const pts = Math.max(0, Math.round(totalPts));
  if (pts === 0) return [];
  const maxThrees = Math.min(Math.floor(pts / 3), Math.max(2, targetThrees));
  // Aim for ~28-36% of points from threes, ~60% from twos, ~6-10% from single FTs
  const threeCount = Math.min(maxThrees, Math.max(0, Math.round((pts * randRange(0.24, 0.36)) / 3)));
  let rem = pts - threeCount * 3;
  const list = [];
  for (let i = 0; i < threeCount; i++) list.push(3);

  // Convert a small number of points into single-point split FT possessions
  const desiredOnes = rem >= 8 ? Math.round(randRange(1, Math.min(5, Math.floor(rem / 5)))) : 0;
  let onesToAdd = desiredOnes;
  if ((rem - onesToAdd) % 2 !== 0) onesToAdd += 1;
  rem -= onesToAdd;

  while (rem >= 2) {
    list.push(2);
    rem -= 2;
  }
  while (rem > 0) {
    list.push(1);
    rem -= 1;
  }
  for (let i = 0; i < onesToAdd; i++) list.push(1);
  return list;
}

function shuffleInPlace(arr, random = Math.random) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function pickWeightedPlayer(pool, boxRows, weightFn, fallbackTeam) {
  const rowMap = new Map((boxRows || []).map((r) => [r.playerId, r]));
  const items = pool
    .map((p) => {
      const r = rowMap.get(p.id);
      const w = r && r.min === 0 ? 0 : Math.max(0.2, weightFn(p, r));
      return { p, w };
    })
    .filter((x) => x.w > 0);
  if (items.length === 0) return pickFromPool(pool, fallbackTeam);
  const total = items.reduce((s, x) => s + x.w, 0);
  let pick = Math.random() * total;
  for (const it of items) {
    pick -= it.w;
    if (pick <= 0) return it.p;
  }
  return items[items.length - 1].p;
}

function overtimePlaySets(eventsA, eventsB, finalA, finalB, regulationScore) {
  const possibleSets = events => {
    const sums = new Map([[0, []]]);
    for (const [index, event] of events.entries()) {
      for (const [total, chosen] of [...sums]) {
        const next = total + event.pts;
        if (next <= 24 && !sums.has(next)) sums.set(next, [...chosen, index]);
      }
    }
    return sums;
  };
  const a = possibleSets(eventsA);
  const b = possibleSets(eventsB);
  for (let score = regulationScore; score >= Math.max(finalA, finalB) - 24; score--) {
    if (a.has(finalA - score) && b.has(finalB - score)) {
      return [new Set(a.get(finalA - score)), new Set(b.get(finalB - score))];
    }
  }
  return [new Set(eventsA.keys()), new Set(eventsB.keys())];
}

function buildPlayByPlay(teamA, teamB, finalA, finalB, overtime, gameNum, gameInjuries = [], boxScoreA = [], boxScoreB = [], foulTroubleEvents = [], regulationScore = null, random = Math.random) {
  const shuffle = values => shuffleInPlace(values, random);
  const buildPlayerLookup = (team, boxRows) => {
    const map = new Map();
    for (const s of team.roster || []) {
      const p = s.pick?.player;
      if (!p) continue;
      map.set(p.id, p);
    }
    for (const r of boxRows || []) {
      if (!map.has(r.playerId)) {
        map.set(r.playerId, {
          id: r.playerId,
          name: r.name,
          nbaId: r.nbaId ?? null,
          teamColor: r.teamColor || '#FF4D00',
          jersey: r.jersey || '0',
        });
      }
    }
    return map;
  };

  const mapA = buildPlayerLookup(teamA, boxScoreA);
  const mapB = buildPlayerLookup(teamB, boxScoreB);

  const buildScoringEventsForSide = (side, boxRows, playerMap) => {
    const events = [];
    for (const row of boxRows || []) {
      if (!row || row.min === 0) continue;
      const p = playerMap.get(row.playerId) || {
        id: row.playerId,
        name: row.name,
        nbaId: row.nbaId ?? null,
        teamColor: row.teamColor || '#FF4D00',
        jersey: row.jersey || '0',
      };
      const tpm = Math.max(0, Math.min(row.tpm || 0, Math.floor((row.pts || 0) / 3)));
      const twoMade = Math.max(0, Math.min((row.fgm || 0) - tpm, Math.floor(((row.pts || 0) - tpm * 3) / 2)));
      const ftm = Math.max(0, (row.pts || 0) - tpm * 3 - twoMade * 2);

      for (let i = 0; i < tpm; i++) {
        events.push({
          side,
          playerId: row.playerId,
          actor: p,
          pts: 3,
          shotKind: '3pt',
          fgDelta: 1,
          fgaDelta: 1,
          tpDelta: 1,
          tpaDelta: 1,
          assistPlayerId: null,
          assistPlayerName: null,
          isBench: Boolean(row.isBench),
        });
      }
      for (let i = 0; i < twoMade; i++) {
        events.push({
          side,
          playerId: row.playerId,
          actor: p,
          pts: 2,
          shotKind: '2pt',
          fgDelta: 1,
          fgaDelta: 1,
          tpDelta: 0,
          tpaDelta: 0,
          assistPlayerId: null,
          assistPlayerName: null,
          isBench: Boolean(row.isBench),
        });
      }
      const ftPairs = Math.floor(ftm / 2);
      const ftRem = ftm % 2;
      for (let i = 0; i < ftPairs; i++) {
        events.push({
          side,
          playerId: row.playerId,
          actor: p,
          pts: 2,
          shotKind: 'ft2',
          fgDelta: 0,
          fgaDelta: 0,
          tpDelta: 0,
          tpaDelta: 0,
          assistPlayerId: null,
          assistPlayerName: null,
          isBench: Boolean(row.isBench),
        });
      }
      for (let i = 0; i < ftRem; i++) {
        events.push({
          side,
          playerId: row.playerId,
          actor: p,
          pts: 1,
          shotKind: 'ft1',
          fgDelta: 0,
          fgaDelta: 0,
          tpDelta: 0,
          tpaDelta: 0,
          assistPlayerId: null,
          assistPlayerName: null,
          isBench: Boolean(row.isBench),
        });
      }
    }

    // Greedily attach exact assists onto teammate made field goals
    const madeFgs = shuffle(events.filter((e) => e.shotKind === '3pt' || e.shotKind === '2pt'));
    const remAst = new Map();
    for (const row of boxRows || []) {
      if (row && row.min > 0 && row.ast > 0) remAst.set(row.playerId, row.ast);
    }
    for (const ev of madeFgs) {
      const candidates = Array.from(remAst.entries())
        .filter(([pid, cnt]) => cnt > 0 && pid !== ev.playerId)
        .sort((a, b) => b[1] - a[1]);
      if (candidates.length === 0) break;
      const [passerId, cnt] = candidates[0];
      const passer = playerMap.get(passerId);
      ev.assistPlayerId = passerId;
      ev.assistPlayerName = passer?.name || passerId;
      remAst.set(passerId, cnt - 1);
    }

    // Build stop events carrying exact blocks & steals (capped to keep play count clean)
    const stops = [];
    const leftoverStatDeltas = [];
    for (const row of boxRows || []) {
      if (!row || row.min === 0) continue;
      const p = playerMap.get(row.playerId) || {
        id: row.playerId,
        name: row.name,
        nbaId: row.nbaId ?? null,
        teamColor: row.teamColor || '#FF4D00',
        jersey: row.jersey || '0',
      };
      for (let i = 0; i < (row.blk || 0); i++) {
        if (stops.length < 16) {
          stops.push({ side, playerId: row.playerId, actor: p, pts: 0, stopKind: 'blk', fgDelta: 0, fgaDelta: 0, tpDelta: 0, tpaDelta: 0 });
        } else {
          leftoverStatDeltas.push({ side, playerId: row.playerId, blk: 1 });
        }
      }
      for (let i = 0; i < (row.stl || 0); i++) {
        if (stops.length < 16) {
          stops.push({ side, playerId: row.playerId, actor: p, pts: 0, stopKind: 'stl', fgDelta: 0, fgaDelta: 0, tpDelta: 0, tpaDelta: 0 });
        } else {
          leftoverStatDeltas.push({ side, playerId: row.playerId, stl: 1 });
        }
      }
      const leftAst = remAst.get(row.playerId) || 0;
      if (leftAst > 0) leftoverStatDeltas.push({ side, playerId: row.playerId, ast: leftAst });
      if ((row.reb || 0) > 0) leftoverStatDeltas.push({ side, playerId: row.playerId, reb: row.reb });
      const missFga = Math.max(0, (row.fga || 0) - (row.fgm || 0));
      const missTpa = Math.max(0, (row.tpa || 0) - (row.tpm || 0));
      if (missFga > 0 || missTpa > 0) {
        leftoverStatDeltas.push({ side, playerId: row.playerId, fga: missFga, tpa: missTpa });
      }
    }

    // Ensure at least 8 defense stops per team for authentic pacing
    const activeRows = (boxRows || []).filter((r) => r.min > 0);
    while (stops.length < 8 && activeRows.length > 0) {
      const r = activeRows[stops.length % activeRows.length];
      const p = playerMap.get(r.playerId);
      stops.push({
        side,
        playerId: r.playerId,
        actor: p || { id: r.playerId, name: r.name, nbaId: r.nbaId ?? null, teamColor: r.teamColor || '#0E0E0E', jersey: r.jersey || '0' },
        pts: 0,
        stopKind: 'stop',
        fgDelta: 0,
        fgaDelta: 0,
        tpDelta: 0,
        tpaDelta: 0,
      });
    }

    // Reconcile exact score fallback if boxRows were empty/incomplete
    return {
      scoring: shuffle(events),
      stops: shuffle(stops),
      leftoverStatDeltas,
    };
  };

  const builtA = buildScoringEventsForSide('A', boxScoreA, mapA);
  const builtB = buildScoringEventsForSide('B', boxScoreB, mapB);

  const qDefs = overtime
    ? [
        { q: 'Q1', share: 0.25, startSec: 708, endSec: 12 },
        { q: 'Q2', share: 0.25, startSec: 704, endSec: 10 },
        { q: 'Q3', share: 0.25, startSec: 708, endSec: 12 },
        { q: 'Q4', share: 0.25, startSec: 705, endSec: 6 },
        { q: 'OT', share: 0, startSec: 288, endSec: 3 },
      ]
    : [
        { q: 'Q1', share: 0.25, startSec: 708, endSec: 12 },
        { q: 'Q2', share: 0.25, startSec: 704, endSec: 10 },
        { q: 'Q3', share: 0.25, startSec: 708, endSec: 12 },
        { q: 'Q4', share: 0.25, startSec: 705, endSec: 2 },
      ];

  const splitIntoQuarters = (events, overtimeIndexes = null) => {
    const regulation = overtimeIndexes ? events.filter((_, index) => !overtimeIndexes.has(index)) : events;
    const buckets = Array.from({ length: 4 }, (_, index) => regulation.slice(
      Math.round(index * regulation.length / 4),
      Math.round((index + 1) * regulation.length / 4)
    ));
    if (overtime) buckets.push(overtimeIndexes ? events.filter((_, index) => overtimeIndexes.has(index)) : []);
    return buckets;
  };

  const [otA, otB] = overtime
    ? overtimePlaySets(builtA.scoring, builtB.scoring, finalA, finalB, regulationScore)
    : [null, null];
  const scoreBucketsA = splitIntoQuarters(builtA.scoring, otA);
  const scoreBucketsB = splitIntoQuarters(builtB.scoring, otB);
  const stopBucketsA = splitIntoQuarters(builtA.stops);
  const stopBucketsB = splitIntoQuarters(builtB.stops);

  const lines = {
    three: [
      (n) => `${n} pulls up from deep and hits the 3.`,
      (n) => `${n} drains a step-back three.`,
      (n) => `Corner three by ${n} — good.`,
      (n) => `${n} splashes a catch-and-shoot triple.`,
      (n) => `${n} cashes in from behind the arc.`,
    ],
    dunk: [
      (n) => `${n} slams it home in transition.`,
      (n) => `${n} attacks the rim and finishes with a dunk.`,
      (n) => `Alley-oop flush by ${n}.`,
      (n) => `${n} drives baseline and hammers it down.`,
    ],
    midrange: [
      (n) => `${n} knocks down a fadeaway jumper.`,
      (n) => `${n} hits a pull-up two from the elbow.`,
      (n) => `${n} scores off the glass in the paint.`,
      (n) => `${n} floats one up off the rim and in.`,
      (n) => `${n} spins in the post for two.`,
    ],
    ft2: [
      (n) => `${n} draws the foul and knocks down both free throws.`,
      (n) => `${n} gets to the line and goes 2-for-2.`,
    ],
    ft1: [
      (n) => `${n} splits a pair at the line.`,
      (n) => `${n} draws contact and hits 1 of 2 free throws.`,
    ],
    blk: [
      (n) => `${n} swats it away at the rim.`,
      (n) => `Rejected! ${n} sends the shot back.`,
    ],
    stl: [
      (n) => `${n} pokes the ball loose for a steal.`,
      (n) => `Active hands by ${n} — steals the pass.`,
    ],
    stop: [
      (n) => `${n} locks down the perimeter — shot missed.`,
      (n) => `${n} forces a tough miss and gets the stop.`,
    ],
    bench: [
      (n) => `Off the bench, ${n} buries a clean look.`,
      (n) => `${n} brings spark off the bench and scores.`,
    ],
    clutch: [
      (n) => `CLUTCH! ${n} comes through late.`,
      (n) => `Big-time bucket by ${n} in crunch time.`,
      (n) => `${n} answers with ice in the veins.`,
    ],
  };

  // Expand unit stat deltas cleanly across plays so live box scores tick smoothly every possession!
  const expandUnitDeltas = (rawList) => {
    const units = [];
    for (const item of rawList) {
      for (const k of ['reb', 'stl', 'blk', 'ast']) {
        const cnt = item[k] || 0;
        for (let i = 0; i < cnt; i++) {
          units.push({ side: item.side, playerId: item.playerId, [k]: 1 });
        }
      }
      const missTpa = item.tpa || 0;
      const missFga = item.fga || 0;
      // Pair missed 3PT attempts with missed FGA so FG% and 3P% stay realistic mid-game
      const pairedMisses = Math.min(missFga, missTpa);
      for (let i = 0; i < pairedMisses; i++) {
        units.push({ side: item.side, playerId: item.playerId, fga: 1, tpa: 1 });
      }
      for (let i = 0; i < missFga - pairedMisses; i++) {
        units.push({ side: item.side, playerId: item.playerId, fga: 1 });
      }
      for (let i = 0; i < missTpa - pairedMisses; i++) {
        units.push({ side: item.side, playerId: item.playerId, tpa: 1 });
      }
    }
    return shuffle(units);
  };

  const allUnitDeltas = expandUnitDeltas([
    ...builtA.leftoverStatDeltas,
    ...builtB.leftoverStatDeltas,
  ]);

  const plays = [];
  let curA = 0;
  let curB = 0;
  let stepIndex = 0;
  const isCloseGame = !overtime && Math.abs(finalA - finalB) <= 3;
  const winningSide = finalA >= finalB ? 'A' : 'B';

  for (let qi = 0; qi < qDefs.length; qi++) {
    const seg = qDefs[qi];
    const qEvents = shuffle([
      ...scoreBucketsA[qi],
      ...scoreBucketsB[qi],
      ...stopBucketsA[qi],
      ...stopBucketsB[qi],
    ]);

    // Close-game Q4 flavor: slide a winning-team free throw to the closing moments
    let intentionalFoulIdx = -1;
    if (isCloseGame && seg.q === 'Q4' && qEvents.length > 1) {
      const ftIdx = qEvents.findIndex((e) => e.side === winningSide && (e.shotKind === 'ft2' || e.shotKind === 'ft1'));
      if (ftIdx >= 0) {
        const [ftEv] = qEvents.splice(ftIdx, 1);
        ftEv.isIntentionalFoul = true;
        qEvents.push(ftEv);
        intentionalFoulIdx = qEvents.length - 1;
      }
    }

    // Ensure the very last play of the game is a scoring play if possible
    if (qi === qDefs.length - 1 && qEvents.length > 1 && qEvents[qEvents.length - 1].pts === 0) {
      const lastScoreIdx = qEvents.map((e) => e.pts > 0).lastIndexOf(true);
      if (lastScoreIdx >= 0) {
        const tmp = qEvents[qEvents.length - 1];
        qEvents[qEvents.length - 1] = qEvents[lastScoreIdx];
        qEvents[lastScoreIdx] = tmp;
      }
    }

    for (let i = 0; i < qEvents.length; i++) {
      stepIndex += 1;
      const ev = qEvents[i];
      const isA = ev.side === 'A';
      const team = isA ? teamA : teamB;
      const actor = ev.actor || { id: ev.playerId, name: team.name, nbaId: null, teamColor: '#FF4D00', jersey: '0' };
      const isLastPlay = qi === qDefs.length - 1 && i === qEvents.length - 1;
      const clockFrac = qEvents.length <= 1 ? 1 : i / (qEvents.length - 1);
      const sec = Math.round(seg.startSec - (seg.startSec - seg.endSec) * clockFrac);
      const isCloseLate =
        (seg.q === 'OT' || (seg.q === 'Q4' && sec <= 150)) && Math.abs(curA - curB) <= 9;

      if (ev.pts > 0) {
        if (isA) curA += ev.pts;
        else curB += ev.pts;
      }

      let type = 'midrange';
      let text = '';
      if (ev.pts === 0) {
        type = 'stop';
        const sk = ev.stopKind || 'stop';
        const bank = lines[sk] || lines.stop;
        text = bank[Math.floor(random() * bank.length)](actor.name);
      } else if (ev.isIntentionalFoul || (i === intentionalFoulIdx && ev.shotKind?.startsWith('ft'))) {
        type = 'clutch';
        text =
          ev.shotKind === 'ft2'
            ? `Intentional foul! ${actor.name} steps to the stripe and buries both clutch free throws.`
            : `Intentional foul! ${actor.name} splits a clutch pair at the line.`;
      } else if (ev.shotKind === '3pt') {
        type = isCloseLate ? 'clutch' : ev.isBench && (seg.q === 'Q2' || seg.q === 'Q3') ? 'bench-spark' : 'three';
        const bank = isCloseLate ? lines.clutch : type === 'bench-spark' ? lines.bench : lines.three;
        text = bank[Math.floor(random() * bank.length)](actor.name);
      } else if (ev.shotKind === '2pt') {
        const isDunk = random() < 0.35;
        type = isCloseLate ? 'clutch' : ev.isBench && (seg.q === 'Q2' || seg.q === 'Q3') ? 'bench-spark' : isDunk ? 'dunk' : 'midrange';
        const bank = isCloseLate ? lines.clutch : type === 'bench-spark' ? lines.bench : isDunk ? lines.dunk : lines.midrange;
        text = bank[Math.floor(random() * bank.length)](actor.name);
      } else if (ev.shotKind === 'ft2') {
        type = isCloseLate ? 'clutch' : 'free-throw';
        text = lines.ft2[Math.floor(random() * lines.ft2.length)](actor.name);
      } else {
        type = 'free-throw';
        text = lines.ft1[Math.floor(random() * lines.ft1.length)](actor.name);
      }

      if (ev.assistPlayerName) {
        text += ` (Ast: ${ev.assistPlayerName})`;
      }

      if (isLastPlay) {
        type = 'buzzer';
        text = `FINAL BUZZER — ${text} Final: ${teamA.name} ${curA}, ${teamB.name} ${curB}.`;
      }

      const playObj = {
        id: `g${gameNum}_p${stepIndex}`,
        quarter: seg.q,
        clock: isLastPlay ? '0:00' : formatClock(sec),
        teamId: team.id,
        teamName: team.name,
        playerId: ev.playerId,
        playerName: actor.name,
        playerNbaId: actor.nbaId ?? null,
        teamColor: actor.teamColor || '#FF4D00',
        jersey: actor.jersey || '0',
        type,
        points: ev.pts,
        shotKind: ev.shotKind || null,
        fgDelta: ev.fgDelta || 0,
        fgaDelta: ev.fgaDelta || 0,
        tpDelta: ev.tpDelta || 0,
        tpaDelta: ev.tpaDelta || 0,
        stlDelta: ev.stopKind === 'stl' ? 1 : 0,
        blkDelta: ev.stopKind === 'blk' ? 1 : 0,
        assistPlayerId: ev.assistPlayerId || null,
        assistPlayerName: ev.assistPlayerName || null,
        text,
        scoreA: curA,
        scoreB: curB,
        boxDeltas: [],
      };
      plays.push(playObj);
    }
  }

  // Spread unit stat deltas (rebounds, missed FG/3PA, overflow ast/stl/blk) across plays evenly
  if (plays.length > 0 && allUnitDeltas.length > 0) {
    for (let u = 0; u < allUnitDeltas.length; u++) {
      const targetIdx = Math.floor((u * plays.length) / allUnitDeltas.length);
      plays[Math.min(plays.length - 1, targetIdx)].boxDeltas.push(allUnitDeltas[u]);
    }
    // Compact duplicate (side, playerId) entries inside each play's boxDeltas
    for (const pl of plays) {
      if (pl.boxDeltas.length === 0) {
        delete pl.boxDeltas;
        continue;
      }
      const merged = new Map();
      for (const d of pl.boxDeltas) {
        const key = `${d.side}:${d.playerId}`;
        const cur = merged.get(key) || { side: d.side, playerId: d.playerId };
        for (const k of ['reb', 'stl', 'blk', 'ast', 'fga', 'tpa']) {
          if (d[k]) cur[k] = (cur[k] || 0) + d[k];
        }
        merged.set(key, cur);
      }
      pl.boxDeltas = Array.from(merged.values());
    }
  } else {
    for (const pl of plays) delete pl.boxDeltas;
  }

  function alertIndex(quarter, clock) {
    const period = qDefs.findIndex(segment => segment.q === quarter);
    const seconds = text => {
      const [minutes, rest] = text.split(':').map(Number);
      return minutes * 60 + rest;
    };
    const index = plays.findIndex(play => {
      const playPeriod = qDefs.findIndex(segment => segment.q === play.quarter);
      return playPeriod > period || (playPeriod === period && seconds(play.clock) <= seconds(clock));
    });
    return index < 0 ? plays.length : index;
  }

  // Place non-scoring events at their actual game clock.
  if (Array.isArray(foulTroubleEvents) && foulTroubleEvents.length > 0) {
    for (const ft of foulTroubleEvents) {
      const at = alertIndex(ft.quarter || 'Q3', '6:24');
      const refPlay = plays[at - 1] || { scoreA: 0, scoreB: 0 };
      plays.splice(at, 0, {
        id: ft.id,
        quarter: ft.quarter || 'Q3',
        clock: '6:24',
        teamId: ft.teamId,
        teamName: ft.teamName,
        playerId: ft.playerId,
        playerName: ft.playerName,
        playerNbaId: ft.nbaId ?? null,
        teamColor: ft.teamColor || '#F59E0B',
        jersey: ft.jersey || '0',
        type: 'foul',
        points: 0,
        text: ft.note || `FOUL TROUBLE: ${ft.playerName} picks up his 4th personal foul in ${ft.quarter || 'Q3'} and heads to the bench.`,
        scoreA: refPlay.scoreA,
        scoreB: refPlay.scoreB,
      });
    }
  }

  // Inject mid-game injury alerts cleanly into their matching quarter without disturbing scores
  if (Array.isArray(gameInjuries) && gameInjuries.length > 0) {
    for (const inj of gameInjuries) {
      const injClock = inj.quarter === 'Q1' ? '5:42' : inj.quarter === 'Q2' ? '4:18' : inj.quarter === 'Q3' ? '3:51' : '6:12';
      const at = alertIndex(inj.quarter, injClock);
      const refPlay = plays[at - 1] || { scoreA: 0, scoreB: 0 };
      plays.splice(at, 0, {
        id: inj.id,
        quarter: inj.quarter,
        clock: injClock,
        teamId: inj.teamId,
        teamName: inj.teamName,
        playerId: inj.playerId,
        playerName: inj.playerName,
        playerNbaId: inj.nbaId ?? null,
        teamColor: inj.teamColor || '#DC2626',
        jersey: inj.jersey || '0',
        type: 'injury',
        points: 0,
        text: `INJURY: ${inj.playerName} heads to the locker room (${inj.bodyPart}) — ${inj.statusText}.`,
        scoreA: refPlay.scoreA,
        scoreB: refPlay.scoreB,
      });
    }
  }

  return plays;
}

const INJURY_RISK_BASE = { 1: 0.004, 2: 0.012, 3: 0.025, 4: 0.055, 5: 0.095 };
const INJURY_BODY_PARTS = ['Ankle', 'Knee', 'Hamstring', 'Calf', 'Shoulder', 'Back'];
const INJURY_QUARTER_FRACS = [
  { quarter: 'Q1', frac: 0.22 },
  { quarter: 'Q2', frac: 0.46 },
  { quarter: 'Q3', frac: 0.68 },
  { quarter: 'Q4', frac: 0.85 },
];

function prepareGameTeamWithInjuries(team, injuryState, gameNum, oopPenaltyEnabled, injuriesEnabled, random = Math.random) {
  const defaultMins = getDefaultMinutes(team.roster.length);
  const slotMeta = team.roster.map((slot) => {
    const rawMin = slot.minutes ?? defaultMins[slot.slotIndex] ?? (slot.isBench ? 24 : 38);
    const scheduledMin = Math.max(0, Math.min(48, Math.round(Number(rawMin) || 0)));
    const p = slot.pick?.player || null;
    const prev = p && injuryState ? injuryState.get(p.id) : null;
    if (prev && prev.outGames > 0) {
      return {
        slot,
        p,
        scheduledMin,
        effMin: 0,
        lostMin: scheduledMin,
        injured: true,
        injuryNote: `Out (${prev.bodyPart})`,
      };
    }
    return {
      slot,
      p,
      scheduledMin,
      effMin: scheduledMin,
      lostMin: 0,
      injured: false,
      injuryNote: null,
    };
  });

  const newInjuries = [];
  if (injuriesEnabled) {
    const activeHealthy = slotMeta.filter((x) => x.p && !x.injured && x.effMin > 0);
    if (activeHealthy.length > 3) {
      let triggered = null;
      for (const item of activeHealthy) {
        const risk = getPlayerInjuryRisk(item.p);
        const baseChance = INJURY_RISK_BASE[risk] ?? 0.025;
        const loadMult =
          item.scheduledMin >= 45 ? 2.0 :
          item.scheduledMin >= 42 ? 1.5 :
          item.scheduledMin >= 39 ? 1.15 :
          item.scheduledMin <= 30 ? 0.75 : 1.0;
        const chance = baseChance * loadMult;
        if (random() < chance) {
          triggered = { item, risk };
          break; // Max 1 new injury per team per game
        }
      }

      if (triggered) {
        const { item, risk } = triggered;
        const qInfo = INJURY_QUARTER_FRACS[Math.floor(random() * INJURY_QUARTER_FRACS.length)];
        const bodyPart = INJURY_BODY_PARTS[Math.floor(random() * INJURY_BODY_PARTS.length)];
        const exitMin = Math.max(2, Math.min(item.scheduledMin, Math.round(item.scheduledMin * qInfo.frac)));
        const r = random();
        let outGames = 0;
        if (risk >= 5) {
          outGames = r < 0.2 ? 0 : r < 0.5 ? 1 : r < 0.8 ? 2 : 99;
        } else if (risk === 4) {
          outGames = r < 0.35 ? 0 : r < 0.7 ? 1 : r < 0.9 ? 2 : 99;
        } else {
          outGames = r < 0.55 ? 0 : r < 0.88 ? 1 : 2;
        }
        const statusText =
          outGames >= 99
            ? 'Out for series'
            : outGames === 0
            ? 'Day-to-day'
            : `Out ${outGames} ${outGames === 1 ? 'game' : 'games'}`;

        item.lostMin = Math.max(0, item.scheduledMin - exitMin);
        item.effMin = exitMin;
        item.injured = true;
        item.injuryNote = `Left ${qInfo.quarter} (${bodyPart})`;

        newInjuries.push({
          id: `g${gameNum}_inj_${item.p.id}_${random().toString(36).slice(2, 6)}`,
          game: gameNum,
          teamId: team.id,
          teamName: team.name,
          playerId: item.p.id,
          playerName: item.p.name,
          nbaId: item.p.nbaId ?? null,
          teamColor: item.p.teamColor || '#F43F5E',
          jersey: item.p.jersey || '0',
          quarter: qInfo.quarter,
          bodyPart,
          outGames,
          statusText,
          newOutEntry: outGames > 0 ? { outGames, bodyPart, statusText } : null,
        });
      }
    }
  }

  // Redistribute lost minutes proportionally across healthy teammates (48 min cap)
  let lostTotal = slotMeta.reduce((s, x) => s + x.lostMin, 0);
  if (lostTotal > 0) {
    let guard = 0;
    while (lostTotal > 0 && guard < 300) {
      guard += 1;
      const receivers = slotMeta
        .filter((x) => x.p && !x.injured && x.effMin < 48)
        .sort((a, b) => a.effMin - b.effMin);
      if (receivers.length === 0) break;
      const rec = receivers[0];
      rec.effMin += 1;
      lostTotal -= 1;
    }
  }

  // Advance injury state map for subsequent games in the series
  if (injuryState) {
    for (const [pid, info] of Array.from(injuryState.entries())) {
      if (info.outGames >= 99) continue;
      const nextGames = info.outGames - 1;
      if (nextGames <= 0) injuryState.delete(pid);
      else injuryState.set(pid, { ...info, outGames: nextGames });
    }
    for (const inj of newInjuries) {
      if (inj.newOutEntry) {
        injuryState.set(inj.playerId, inj.newOutEntry);
      }
    }
  }

  const effectiveRoster = slotMeta.map((x) => ({
    ...x.slot,
    minutes: x.effMin,
    injured: x.injured,
    injuryNote: x.injuryNote,
  }));

  const publicInjuries = newInjuries.map(({ newOutEntry, ...rest }) => rest);
  return {
    effectiveTeam: {
      ...team,
      roster: effectiveRoster,
      metrics: calculateTeamMetrics(effectiveRoster, oopPenaltyEnabled),
    },
    injuries: publicInjuries,
  };
}

function generateTeamBoxScore(team, targetScore, random = Math.random) {
  const roll = (min, max) => randRange(min, max, random);
  const filled = team.roster.filter((s) => s.pick?.player);
  if (filled.length === 0) return [];

  const defaultMins = getDefaultMinutes(team.roster.length);
  const weighted = filled.map((slot) => {
    const p = slot.pick.player;
    const rawMin = slot.minutes ?? defaultMins[slot.slotIndex] ?? (slot.isBench ? 24 : 38);
    const min = Math.max(0, Math.min(48, Math.round(Number(rawMin) || 0)));
    const roleMult = min / 36;
    const scoreWeight =
      min === 0
        ? 0
        : Math.max(1, ((p.ratings?.offense ?? 80) * 0.45 + (p.stats?.ppg ?? 12) * 2.1) * roleMult);
    return { slot, p, min, roleMult, weight: scoreWeight * roll(0.82, 1.22) };
  });

  const totalW = weighted.reduce((sum, x) => sum + x.weight, 0);
  let assigned = 0;
  const rows = weighted.map((item) => {
    const p = item.p;
    if (item.min === 0 || totalW <= 0) {
      return {
        playerId: p.id,
        name: p.name,
        nbaId: p.nbaId ?? null,
        teamColor: p.teamColor || '#334155',
        jersey: p.jersey || '0',
        slotType: item.slot.slotType,
        isBench: Boolean(item.slot.isBench),
        injured: Boolean(item.slot.injured),
        injuryNote: item.slot.injuryNote || null,
        min: 0,
        pts: 0,
        reb: 0,
        ast: 0,
        stl: 0,
        blk: 0,
        fgm: 0,
        fga: 0,
        tpm: 0,
        tpa: 0,
      };
    }

    const pts = Math.max(0, Math.round((item.weight / totalW) * targetScore));
    assigned += pts;
    const reb = Math.max(0, Math.round((p.stats?.rpg ?? 4) * item.roleMult * roll(0.65, 1.35)));
    const ast = Math.max(0, Math.round((p.stats?.apg ?? 2.5) * item.roleMult * roll(0.6, 1.4)));
    const stl = Math.max(0, Math.round(((p.ratings?.defense ?? 75) / 85) * item.roleMult * roll(0, 2.4)));
    const blk = Math.max(
      0,
      Math.round((p.primaryPos === 'C' || p.primaryPos === 'PF' ? 1.4 : 0.45) * ((p.ratings?.defense ?? 75) / 80) * item.roleMult * roll(0, 2.1))
    );
    const tpm = p.primaryPos === 'C' && p.id !== 'nikola-jokic' && p.id !== 'karl-anthony-towns' && p.id !== 'brook-lopez'
      ? Math.min(Math.floor(pts / 3), Math.round(roll(0, 1)))
      : Math.max(0, Math.min(Math.floor(pts / 3), Math.round(((p.ratings?.offense ?? 80) / 30) * item.roleMult * roll(0.2, 2.1))));
    const tpa = Math.max(tpm, tpm + Math.round(roll(0, 4)));
    const twoPts = Math.max(0, pts - tpm * 3);
    const fts = Math.min(twoPts, Math.round(roll(0, Math.min(8, Math.floor(twoPts * 0.35)))));
    const twoMade = Math.floor((twoPts - fts) / 2);
    const fgm = tpm + twoMade;
    const fga = Math.max(fgm + (tpa - tpm), fgm + Math.round(roll(2, 9)));

    return {
      playerId: p.id,
      name: p.name,
      nbaId: p.nbaId ?? null,
      teamColor: p.teamColor || '#334155',
      jersey: p.jersey || '0',
      slotType: item.slot.slotType,
      isBench: Boolean(item.slot.isBench),
      injured: Boolean(item.slot.injured),
      injuryNote: item.slot.injuryNote || null,
      min: item.min,
      pts,
      reb,
      ast,
      stl,
      blk,
      fgm,
      fga,
      tpm,
      tpa,
    };
  });

  // Adjust top active scorer by any rounding remainder so SUM(pts) === targetScore EXACTLY!
  const diff = targetScore - assigned;
  if (diff !== 0) {
    const activeRows = rows.filter((r) => r.min > 0).sort((a, b) => b.pts - a.pts);
    const top = activeRows[0];
    if (top) {
      top.pts = Math.max(0, top.pts + diff);
    }
  }

  // Strictly reconcile shooting splits per row so pts === tpm*3 + twoMade*2 + ftm (ftm >= 0)
  for (const r of rows) {
    if (r.min === 0) continue;
    r.pts = Math.max(0, Math.round(r.pts));
    r.tpm = Math.max(0, Math.min(r.tpm, Math.floor(r.pts / 3)));
    const maxTwo = Math.floor((r.pts - r.tpm * 3) / 2);
    const curTwo = Math.max(0, r.fgm - r.tpm);
    const twoMade = Math.min(curTwo, maxTwo);
    r.fgm = r.tpm + twoMade;
    r.tpa = Math.max(r.tpm, r.tpa);
    r.fga = Math.max(r.fgm + (r.tpa - r.tpm), r.fga);
  }

  // Ensure team assists never exceed total eligible teammate field goals made
  const totalFgm = rows.reduce((s, r) => s + r.fgm, 0);
  for (const r of rows) {
    if (r.min === 0) continue;
    r.ast = Math.min(r.ast, Math.max(0, totalFgm - r.fgm));
  }
  let totalAst = rows.reduce((s, r) => s + r.ast, 0);
  while (totalAst > totalFgm) {
    const highest = rows.filter((r) => r.ast > 0).sort((a, b) => b.ast - a.ast)[0];
    if (!highest) break;
    highest.ast -= 1;
    totalAst -= 1;
  }

  return rows.sort((a, b) => b.min - a.min || b.pts - a.pts);
}

export function computeMatchupAdjustments(teamA, teamB, oopPenaltyEnabled = true) {
  const analyzeTeam = (team) => {
    const starters = (team.roster || []).filter((s) => !s.isBench && s.pick?.player);
    const cSlot = starters.find((s) => s.slotType === 'C') || starters[starters.length - 1] || null;
    const cPlayer = cSlot?.pick?.player || null;
    const cFit = cSlot && cPlayer ? evaluateSlotFit(cPlayer, cSlot.slotType, oopPenaltyEnabled) : null;
    const cElig = cPlayer
      ? Array.isArray(cPlayer.eligiblePos) && cPlayer.eligiblePos.length > 0
        ? cPlayer.eligiblePos
        : [cPlayer.primaryPos]
      : [];
    const cIsNaturalBig = Boolean(cPlayer && cElig.includes('C') && cFit?.fit === 'natural');
    const cDominant = Boolean(
      cIsNaturalBig &&
        ((cPlayer.ratings?.offense ?? 0) >= 88 || (cPlayer.ratings?.rebounding ?? 0) >= 90)
    );
    const cVulnerable = Boolean(
      !cPlayer ||
        !cIsNaturalBig ||
        (cPlayer.ratings?.defense ?? 0) < 80 ||
        (cPlayer.ratings?.rebounding ?? 0) < 78
    );

    let spacers = 0;
    let nonShooters = 0;
    let slashers = 0;
    let wingStoppers = 0;
    let ballDominant = 0;
    let topRimAnchor = null;
    for (const s of starters) {
      const p = s.pick.player;
      const { tags } = getPlayerArchetype(p);
      if (tags.isSpacer) spacers += 1;
      if (tags.isNonShooter) nonShooters += 1;
      if (tags.isSlasher) slashers += 1;
      if (tags.isWingStopper) wingStoppers += 1;
      if (tags.isBallDominant) ballDominant += 1;
      if (tags.isRimProtector && (p.ratings?.defense ?? 0) >= 87) {
        if (!topRimAnchor || (p.ratings?.defense ?? 0) > (topRimAnchor.ratings?.defense ?? 0)) {
          topRimAnchor = p;
        }
      }
    }

    return {
      team,
      starters,
      cPlayer,
      cDominant,
      cVulnerable,
      cIsNonShooter: Boolean(cPlayer && getPlayerArchetype(cPlayer).tags.isNonShooter),
      cDef: cPlayer?.ratings?.defense ?? 0,
      spacers,
      nonShooters,
      slashers,
      wingStoppers,
      ballDominant,
      topRimAnchor,
    };
  };

  const a = analyzeTeam(teamA);
  const b = analyzeTeam(teamB);
  let deltaA = 0;
  let deltaB = 0;
  const notes = [];

  const checkPair = (off, def, sign) => {
    if (off.cDominant && def.cVulnerable) {
      if (sign > 0) deltaA += 2.2;
      else deltaB += 2.2;
      notes.push(`Paint Mismatch: ${off.cPlayer.name} punishes ${def.team.name}'s C slot`);
    }
    if (off.topRimAnchor && (def.nonShooters >= 2 || (def.slashers >= 2 && def.spacers <= 2))) {
      if (sign > 0) deltaA += 1.6;
      else deltaB += 1.6;
      notes.push(`Rim Wall: ${off.topRimAnchor.name} crowds ${def.team.name}'s paint`);
    }
    if (off.starters.length >= 4 && off.spacers >= 4 && off.nonShooters === 0 && def.cIsNonShooter && def.cDef < 88) {
      if (sign > 0) deltaA += 1.3;
      else deltaB += 1.3;
      notes.push(`5-Out Pull: ${off.team.name} stretches ${def.cPlayer.name} off the rim`);
    }
    if (off.wingStoppers >= 2 && def.ballDominant >= 3) {
      if (sign > 0) deltaA += 1.2;
      else deltaB += 1.2;
      notes.push(`Wing Clamps: ${off.team.name} disrupts ${def.team.name}'s iso creators`);
    }
  };

  checkPair(a, b, 1);
  checkPair(b, a, -1);

  return {
    deltaA: Number(Math.max(-4.5, Math.min(4.5, deltaA)).toFixed(2)),
    deltaB: Number(Math.max(-4.5, Math.min(4.5, deltaB)).toFixed(2)),
    matchupEdges: notes.slice(0, 3),
  };
}

export const GAMEPLANS = {
  balanced: {
    id: 'balanced',
    label: 'Balanced',
    short: 'Balanced',
    desc: 'Standard rotation & tempo',
    off: 0,
    def: 0,
    reb: 0,
    clu: 0,
  },
  'pace-and-space': {
    id: 'pace-and-space',
    label: 'Pace & Space',
    short: 'Pace & 3s',
    desc: '+Offense & 3PT pace, -Rebounding',
    off: 2.2,
    def: -0.8,
    reb: -2.0,
    clu: 0.4,
  },
  lockdown: {
    id: 'lockdown',
    label: 'Lockdown D',
    short: 'Lockdown',
    desc: '+Defense & stops, slower offense',
    off: -1.2,
    def: 2.8,
    reb: 0.8,
    clu: 0.3,
  },
  'paint-bully': {
    id: 'paint-bully',
    label: 'Paint Bully',
    short: 'Paint',
    desc: '+Rebounding & interior defense',
    off: 0.6,
    def: 0.8,
    reb: 3.5,
    clu: -0.4,
  },
  'feed-star': {
    id: 'feed-star',
    label: 'Feed Hot Hand',
    short: 'Feed Star',
    desc: '+Clutch & takeover scoring, -Defense',
    off: 1.4,
    def: -1.4,
    reb: -0.5,
    clu: 3.2,
  },
};

function applyGameplanToMetrics(metrics, gameplanId) {
  const plan = GAMEPLANS[gameplanId] || GAMEPLANS.balanced;
  if (plan.id === 'balanced') return metrics;
  const off = Math.max(55, Math.min(99, Math.round(metrics.offense + plan.off)));
  const def = Math.max(55, Math.min(99, Math.round(metrics.defense + plan.def)));
  const reb = Math.max(55, Math.min(99, Math.round(metrics.rebounding + plan.reb)));
  const clu = Math.max(55, Math.min(99, Math.round(metrics.clutch + plan.clu)));
  const ovrDelta = (plan.off + plan.def + plan.reb * 0.4 + plan.clu * 0.5) * 0.25;
  return {
    ...metrics,
    offense: off,
    defense: def,
    rebounding: reb,
    clutch: clu,
    teamOvr: Number(Math.max(60, Math.min(99.9, metrics.teamOvr + ovrDelta)).toFixed(1)),
  };
}

// The Dynasty server provides an independent game stream and bounded tactical offsets.
export function simulateDynastyMatchGame(teamA, teamB, game, options) {
  return simulateSingleGame(teamA, teamB, game, { ...options, oopPenaltyEnabled: false, playoffSeries: true });
}

// Adapt a drafted roster slot onto the shared possession kernel SimProfile vector.
// Respects season variants, 2026-27 current-season ratings, OOP penalty, and minute fatigue.
function adaptDraftSlotPlayer(slot, oopPenaltyEnabled) {
  const p = slot.pick.player;
  const base = getSimProfile(p) || {};
  const fit = evaluateSlotFit(p, slot.slotType, oopPenaltyEnabled);
  const oopPen = kFinite(fit?.penalty, 0); // e.g. 0, -1, -3
  const fatiguePen = computeFatiguePenalty(slot.minutes ?? 36); // 0 at 38m, 8.0 at 48m

  // Compute exact positional distance so extreme mismatches (e.g. PG playing C) pay a real price
  const elig = Array.isArray(p.eligiblePos) && p.eligiblePos.length > 0 ? p.eligiblePos : [p.primaryPos];
  const slotIdx = !oopPenaltyEnabled || isBenchSlotType(slot.slotType) ? null
    : slot.slotType === 'G' ? 0.5
    : slot.slotType === 'F' ? 2.5
    : (POS_INDEX[slot.slotType] ?? 2);
  const posDist = slotIdx === null
    ? 0
    : Math.min(...elig.map((pos) => Math.abs((POS_INDEX[pos] ?? 2) - slotIdx)));
  const extremeOopDef = posDist >= 3 ? -0.08 : 0;
  const extremeOopOff = posDist >= 3 ? -0.03 : 0;

  // Subtle caliber shift from curated card OVR / ratings (captures season variants & 2026-27 updates)
  const offOvr = Number(p.ratings?.offense ?? p.ovr ?? 86);
  const defOvr = Number(p.ratings?.defense ?? p.ovr ?? 82);
  const plyOvr = Number(p.ratings?.playmaking ?? 76);
  const cardOvr = Number(p.ovr ?? 86);
  const offShift = kClamp((offOvr - 88) * 0.0028 + oopPen * 0.009 + extremeOopOff, -0.10, 0.042);
  const defShift = kClamp((defOvr - 82) * 0.0055 + oopPen * 0.018 + extremeOopDef, -0.22, 0.095);
  const plyShift = kClamp((plyOvr - 78) * 0.0045 + oopPen * 0.012, -0.11, 0.075);
  const tovShift = kClamp(oopPen * -0.004 + (cardOvr < 78 ? 0.012 : 0), 0, 0.04);

  return {
    ...base,
    id: p.id,
    nbaId: Number(p.nbaId ?? base.nbaId ?? 0),
    name: p.name,
    pos: p.primaryPos || base.pos || 'SF',
    posGroup: base.posGroup || (['PG', 'SG'].includes(p.primaryPos) ? 'G' : p.primaryPos === 'C' ? 'C' : 'F'),
    rimPct: kClamp(kFinite(base.rimPct, 0.65) + offShift, 0.46, 0.82),
    midPct: kClamp(kFinite(base.midPct, 0.415) + offShift * 0.85, 0.28, 0.57),
    threePct: kClamp(kFinite(base.threePct, 0.355) + offShift * 0.6, 0.16, 0.48),
    turnoverRate: kClamp(kFinite(base.turnoverRate, 0.125) + tovShift, 0.055, 0.25),
    creation: kClamp(kFinite(base.creation, 0.48) + plyShift * 0.65, 0.08, 0.98),
    passing: kClamp(kFinite(base.passing, 0.48) + plyShift * 0.85, 0.08, 0.98),
    perimeterDefense: kClamp(kFinite(base.perimeterDefense, 0.50) + defShift, 0.12, 0.99),
    interiorDefense: kClamp(kFinite(base.interiorDefense, 0.50) + defShift, 0.12, 0.99),
    helpDefense: kClamp(kFinite(base.helpDefense, 0.50) + defShift * 0.8, 0.12, 0.98),
    switchDefense: kClamp(kFinite(base.switchDefense, 0.50) + defShift * 0.85, 0.12, 0.98),
    fatigue: kClamp(fatiguePen * 0.65, 0, 6.5),
    foulWear: 0,
    isReplacement: false,
    isSixthMan: Boolean(slot.isBench),
  };
}

// Build an exact minute-by-minute 48-minute regulation rotation plan (240 team min) + Closing 5.
// Guarantees: 0m player NEVER plays (0 pts), injured player leaves by exit quarter, sum(min) === 240.
function buildTeamMinutePlan(team, foulEvent, oopPenaltyEnabled) {
  const filled = (team.roster || []).filter((s) => s.pick?.player);
  const defaultMins = getDefaultMinutes(team.roster.length);
  let n = filled.length;
  const targets = filled.map((s) => {
    const raw = s.minutes ?? defaultMins[s.slotIndex] ?? (s.isBench ? 24 : 38);
    return Math.max(0, Math.min(48, Math.round(Number(raw) || 0)));
  });

  // Apply Q3 foul trouble minute trim on >5-man rosters
  if (n > 5 && foulEvent?.playerId) {
    const fi = filled.findIndex((s) => s.pick.player.id === foulEvent.playerId);
    if (fi >= 0 && targets[fi] >= 8 && !filled[fi].injured) {
      targets[fi] -= 4;
    }
  }

  // If fewer than 5 healthy players exist (e.g. 5-man roster with an out-for-series injury),
  // append explicit replacement-level bench slots so every court spot has a real box-score row
  // and 0-min injured players strictly log 0 min and 0 pts!
  const activeCount = filled.filter((_, i) => targets[i] > 0).length;
  if (activeCount < 5) {
    const need = 5 - activeCount;
    for (let k = 0; k < need; k++) {
      const repPos = ['PG', 'SG', 'SF', 'PF', 'C'][(filled.length + k) % 5];
      const repId = `__rep_${team.id}_${k}`;
      filled.push({
        slotIndex: filled.length,
        slotType: repPos,
        isBench: true,
        minutes: 0,
        injured: false,
        injuryNote: null,
        pick: {
          pickId: repId,
          pricePaid: 0,
          revealed: true,
          player: {
            id: repId,
            name: `Bench ${repPos}`,
            nbaId: null,
            teamColor: '#334155',
            jersey: '00',
            primaryPos: repPos,
            eligiblePos: [repPos],
            ovr: 72,
            ratings: { offense: 72, defense: 72, playmaking: 70, rebounding: 72, clutch: 70 },
          },
        },
      });
      targets.push(0);
    }
    n = filled.length;
  }

  // Reconcile exact 240 regulation minutes across healthy active players (never touch 0m or injured)
  const canTakeMore = (i) => !filled[i].injured && targets[i] > 0 && targets[i] < 48;
  const canTakeAnyActive = (i) => !filled[i].injured && targets[i] < 48;
  let sum = targets.reduce((a, b) => a + b, 0);
  let guard = 0;
  while (sum < 240 && guard < 600) {
    guard++;
    const cands = filled.map((_, i) => i).filter(canTakeMore);
    const pool = cands.length > 0 ? cands : filled.map((_, i) => i).filter(canTakeAnyActive);
    if (pool.length === 0) break;
    pool.sort((a, b) => targets[a] - targets[b]);
    targets[pool[0]]++;
    sum++;
  }
  while (sum > 240 && guard < 1200) {
    guard++;
    const cands = filled.map((_, i) => i).filter((i) => targets[i] > 0 && !filled[i].injured);
    if (cands.length === 0) break;
    cands.sort((a, b) => targets[b] - targets[a]);
    targets[cands[0]]--;
    sum--;
  }

  // Determine Closing 5 (final 5 min of Q4 + all OT), strictly excluding 0m & injured players
  const slotToIdx = new Map(filled.map((s, i) => [s.slotIndex, i]));
  const rawClosing = Array.isArray(team.closingSlots)
    ? team.closingSlots.map((si) => slotToIdx.get(si)).filter((i) => i != null && targets[i] > 0 && !filled[i].injured)
    : [];
  const closingSet = [];
  for (const idx of rawClosing) {
    if (closingSet.length < 5 && !closingSet.includes(idx)) closingSet.push(idx);
  }
  const activeByMin = filled
    .map((_, i) => i)
    .filter((i) => targets[i] > 0)
    .sort((a, b) => (filled[a].isBench ? 1 : 0) - (filled[b].isBench ? 1 : 0) || targets[b] - targets[a]);
  for (const idx of activeByMin) {
    if (closingSet.length >= 5) break;
    if (!closingSet.includes(idx)) closingSet.push(idx);
  }
  // If fewer than 5 healthy players have >0 target, pad from remaining (rare injury edge)
  for (let i = 0; i < n && closingSet.length < 5; i++) {
    if (!closingSet.includes(i)) closingSet.push(i);
  }

  // Reserve closing minutes (minutes 43..47) only up to each closer's target
  const rem = targets.slice();
  const minuteLineups = new Array(48);
  for (let m = 43; m < 48; m++) {
    const five = [];
    for (const idx of closingSet) {
      if (five.length < 5 && rem[idx] > 0) {
        five.push(idx);
        rem[idx]--;
      }
    }
    if (five.length < 5) {
      const fillers = filled.map((_, i) => i).filter((i) => !five.includes(i) && rem[i] > 0).sort((a, b) => rem[b] - rem[a]);
      for (const fi of fillers) {
        if (five.length >= 5) break;
        five.push(fi);
        rem[fi]--;
      }
    }
    minuteLineups[m] = five.sort((a, b) => a - b);
  }

  // Allocate minutes 0..42 greedily by highest remaining target (starters lead Q1/Q3 openings)
  // Always guarantee exactly 5 distinct active players per minute (never strand 4 on court!)
  for (let m = 0; m < 43; m++) {
    const cands = filled.map((_, i) => i).filter((i) => rem[i] > 0);
    const isOpening = m < 6 || (m >= 24 && m < 30);
    cands.sort((a, b) => {
      if (isOpening) {
        const ba = filled[a].isBench ? 0 : 4;
        const bb = filled[b].isBench ? 0 : 4;
        if (rem[b] + bb !== rem[a] + ba) return (rem[b] + bb) - (rem[a] + ba);
      }
      return rem[b] - rem[a] || a - b;
    });
    const five = cands.slice(0, Math.min(5, cands.length));
    for (const idx of five) rem[idx]--;
    if (five.length < 5) {
      // Fallback: borrow from active (>0 target) players who still have <48 min allocated so far
      const extra = filled
        .map((_, i) => i)
        .filter((i) => !five.includes(i) && targets[i] > 0)
        .sort((a, b) => (targets[b] - rem[b]) - (targets[a] - rem[a]));
      for (const ei of extra) {
        if (five.length >= 5) break;
        five.push(ei);
      }
    }
    minuteLineups[m] = five.sort((a, b) => a - b);
  }

  // Exact actual minutes played (guaranteed === 240 in regulation, 0 for 0m players)
  const regMinutes = new Array(n).fill(0);
  for (let m = 0; m < 48; m++) {
    for (const idx of minuteLineups[m]) regMinutes[idx]++;
  }
  // If any minute swap drifted total away from 240 (extremely rare), clamp active players to exact 240
  let totalMin = regMinutes.reduce((a, b) => a + b, 0);
  while (totalMin < 240) {
    const pick = regMinutes.map((v, i) => ({ v, i })).filter((x) => x.v > 0 && x.v < 48).sort((a, b) => a.v - b.v)[0];
    if (!pick) break;
    regMinutes[pick.i]++;
    totalMin++;
  }
  while (totalMin > 240) {
    const pick = regMinutes.map((v, i) => ({ v, i })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v)[0];
    if (!pick) break;
    regMinutes[pick.i]--;
    totalMin--;
  }

  const players = filled.map((s) => adaptDraftSlotPlayer(s, oopPenaltyEnabled));
  // OT Closing 5: use healthy non-injured players with >0 min (never put 0m bench player in OT)
  const otFive = closingSet.filter((i) => regMinutes[i] > 0 && !filled[i].injured);
  const otFallback = filled.map((_, i) => i).filter((i) => !otFive.includes(i) && regMinutes[i] > 0).sort((a, b) => regMinutes[b] - regMinutes[a]);
  for (const idx of otFallback) {
    if (otFive.length >= 5) break;
    otFive.push(idx);
  }

  return { filled, players, minuteLineups, regMinutes, otFive: otFive.slice(0, 5) };
}

function mapGameplanToKernel(gameplanId, teamPlayers) {
  const plan = GAMEPLANS[gameplanId] || GAMEPLANS.balanced;
  if (plan.id === 'pace-and-space') {
    return { coverage: 'switch', paceDelta: 4, zoneBias: { rim: -0.06, mid: -0.14, three: 0.28 }, tovDelta: 0.008, orbDelta: -0.14, offDelta: 0.045, defDelta: -0.015 };
  }
  if (plan.id === 'lockdown') {
    return { coverage: 'drop', paceDelta: -4, zoneBias: { rim: 0.06, mid: 0.02, three: -0.10 }, tovDelta: 0.004, orbDelta: 0.08, offDelta: -0.025, defDelta: 0.055 };
  }
  if (plan.id === 'paint-bully') {
    return { coverage: 'drop', paceDelta: -2, zoneBias: { rim: 0.30, mid: -0.08, three: -0.24 }, tovDelta: 0.0, orbDelta: 0.22, offDelta: 0.015, defDelta: 0.020 };
  }
  if (plan.id === 'feed-star') {
    const primary = [...teamPlayers].sort((a, b) => (b.usage || 0) - (a.usage || 0))[0];
    return { coverage: 'blitz', paceDelta: 1, zoneBias: { rim: 0.06, mid: 0.08, three: -0.04 }, tovDelta: 0.006, orbDelta: -0.04, offDelta: 0.025, defDelta: -0.025, primaryId: primary?.id || null };
  }
  return { coverage: 'switch', paceDelta: 0, zoneBias: { rim: 0, mid: 0, three: 0 }, tovDelta: 0, orbDelta: 0, offDelta: 0, defDelta: 0 };
}

// Convert chronological kernel possession records into 1-to-1 PlayEvent[] reconciling EVERY stat column.
function buildKernelPlayByPlay(teamA, teamB, rawPossessions, boxMapA, boxMapB, finalA, finalB, overtime, gameNum, gameInjuries, foulTroubleEvents, random) {
  const playerInfo = new Map();
  for (const s of [...(teamA.roster || []), ...(teamB.roster || [])]) {
    const p = s.pick?.player;
    if (p && !playerInfo.has(p.id)) {
      playerInfo.set(p.id, {
        id: p.id,
        name: p.name,
        nbaId: p.nbaId ?? null,
        teamColor: p.teamColor || '#FF4D00',
        jersey: p.jersey || '0',
      });
    }
  }
  const getInfo = (id, team) => playerInfo.get(id) || {
    id, name: team.name, nbaId: null, teamColor: '#FF4D00', jersey: '0',
  };

  const lines = {
    three: [
      (n) => `${n} pulls up from deep and hits the 3.`,
      (n) => `${n} drains a step-back three.`,
      (n) => `Corner three by ${n} — good.`,
      (n) => `${n} splashes a catch-and-shoot triple.`,
    ],
    dunk: [
      (n) => `${n} slams it home in transition.`,
      (n) => `${n} attacks the rim and finishes.`,
      (n) => `Baseline drive by ${n} for two.`,
    ],
    midrange: [
      (n) => `${n} knocks down a pull-up jumper.`,
      (n) => `${n} hits a mid-range two from the elbow.`,
      (n) => `${n} scores off the glass in the paint.`,
    ],
    ft3: [(n) => `${n} draws a foul on the three and hits all 3 free throws.`],
    ft2: [(n) => `${n} draws the foul and knocks down both free throws.`],
    ft1: [(n) => `${n} splits a pair at the line.`],
    ftBonus: [(n) => `${n} completes the and-one at the line.`],
    blk: [(n) => `${n} swats it away at the rim.`, (n) => `Rejected! ${n} sends the shot back.`],
    stl: [(n) => `${n} pokes the ball loose for a steal.`, (n) => `Active hands by ${n} — steals the pass.`],
    stop: [(n) => `${n} locks down the perimeter — shot missed.`, (n) => `${n} forces a tough miss and gets the stop.`],
    clutch: [(n) => `CLUTCH! ${n} comes through late.`, (n) => `Big-time bucket by ${n} in crunch time.`],
  };

  const plays = [];
  let curA = 0;
  let curB = 0;
  let stepIndex = 0;
  let stopCount = 0;
  const maxStops = overtime ? 20 : 18;
  const pendingDeltas = []; // { side, playerId, ... } flushed onto the next/last emitted play

  const addPending = (side, playerId, delta) => {
    if (!playerId) return;
    pendingDeltas.push({ side, playerId, ...delta });
  };

  const flushDeltas = (playObj) => {
    if (pendingDeltas.length === 0) return;
    if (!playObj.boxDeltas) playObj.boxDeltas = [];
    const merged = new Map();
    for (const d of [...playObj.boxDeltas, ...pendingDeltas]) {
      const k = `${d.side}:${d.playerId}`;
      const cur = merged.get(k) || { side: d.side, playerId: d.playerId };
      for (const col of ['reb', 'stl', 'blk', 'ast', 'fga', 'tpa']) {
        if (d[col]) cur[col] = (cur[col] || 0) + d[col];
      }
      merged.set(k, cur);
    }
    playObj.boxDeltas = Array.from(merged.values());
    pendingDeltas.length = 0;
  };

  const emitPlay = ({ q, teamSide, actorId, pts = 0, type = 'midrange', shotKind = null, fgDelta = 0, fgaDelta = 0, tpDelta = 0, tpaDelta = 0, stlDelta = 0, blkDelta = 0, assistPlayerId = null, text = '' }) => {
    const isA = teamSide === 'A';
    const team = isA ? teamA : teamB;
    const actor = getInfo(actorId, team);
    const passer = assistPlayerId && assistPlayerId !== actorId ? getInfo(assistPlayerId, team) : null;
    if (pts > 0) {
      if (isA) curA += pts;
      else curB += pts;
    }
    stepIndex++;
    const pObj = {
      id: `g${gameNum}_p${stepIndex}`,
      quarter: q,
      clock: '0:00',
      teamId: team.id,
      teamName: team.name,
      playerId: actor.id,
      playerName: actor.name,
      playerNbaId: actor.nbaId,
      teamColor: actor.teamColor,
      jersey: actor.jersey,
      type,
      points: pts,
      shotKind,
      fgDelta,
      fgaDelta,
      tpDelta,
      tpaDelta,
      stlDelta,
      blkDelta,
      assistPlayerId: passer ? passer.id : null,
      assistPlayerName: passer ? passer.name : null,
      text: passer ? `${text} (Ast: ${passer.name})` : text,
      scoreA: curA,
      scoreB: curB,
    };
    flushDeltas(pObj);
    plays.push(pObj);
    return pObj;
  };

  const qCounts = new Map();
  for (const rec of rawPossessions) {
    const { q, offSide, events } = rec;
    const offA = offSide === 'home';
    const offTeamSide = offA ? 'A' : 'B';
    const defTeamSide = offA ? 'B' : 'A';
    const offTeam = offA ? teamA : teamB;
    const defTeam = offA ? teamB : teamA;
    const isLate = q === 'OT' || (q === 'Q4' && Math.abs(curA - curB) <= 9);

    // Group events cleanly: every make emits a play (<=3 pts), FTs group into one play (<=3 pts,
    // separate from a made FG so and-ones emit +2/+3 then +1!), and misses/TOVs emit selectively
    // or flush into pendingDeltas so plays.length stays strictly in [75, 195].
    let ftTrip = [];
    const flushFtTrip = () => {
      if (ftTrip.length === 0) return;
      const shooterId = ftTrip[0].playerId;
      const madeCnt = ftTrip.filter((f) => f.made).length;
      const isAndOne = ftTrip.length === 1 && ftTrip[0].total === 1;
      const actor = getInfo(shooterId, offTeam);
      if (madeCnt > 0) {
        const bank = isAndOne ? lines.ftBonus : madeCnt === 3 ? lines.ft3 : madeCnt === 2 ? lines.ft2 : lines.ft1;
        emitPlay({
          q,
          teamSide: offTeamSide,
          actorId: shooterId,
          pts: madeCnt,
          type: isLate ? 'clutch' : 'free-throw',
          shotKind: madeCnt === 1 ? 'ft1' : 'ft2',
          text: bank[Math.floor(random() * bank.length)](actor.name),
        });
      }
      ftTrip = [];
    };

    for (const e of events) {
      if (e.type !== 'ft' && ftTrip.length > 0) flushFtTrip();

      if (e.type === 'make') {
        const isThree = e.zone === 'three';
        const actor = getInfo(e.playerId, offTeam);
        const type = isLate && Math.abs(curA - curB) <= 9
          ? 'clutch'
          : isThree ? 'three' : (e.zone === 'rim' && random() < 0.45 ? 'dunk' : 'midrange');
        const bank = isLate && Math.abs(curA - curB) <= 9 ? lines.clutch : type === 'three' ? lines.three : type === 'dunk' ? lines.dunk : lines.midrange;
        emitPlay({
          q,
          teamSide: offTeamSide,
          actorId: e.playerId,
          pts: e.points,
          type,
          shotKind: isThree ? '3pt' : '2pt',
          fgDelta: 1,
          fgaDelta: 1,
          tpDelta: isThree ? 1 : 0,
          tpaDelta: isThree ? 1 : 0,
          assistPlayerId: e.assisterId || null,
          text: bank[Math.floor(random() * bank.length)](actor.name),
        });
      } else if (e.type === 'ft') {
        ftTrip.push(e);
      } else if (e.type === 'miss') {
        addPending(offTeamSide, e.playerId, e.zone === 'three' ? { fga: 1, tpa: 1 } : { fga: 1 });
        if (e.blocked && e.defenderId && stopCount < maxStops) {
          stopCount++;
          const defActor = getInfo(e.defenderId, defTeam);
          emitPlay({
            q,
            teamSide: defTeamSide,
            actorId: e.defenderId,
            pts: 0,
            type: 'stop',
            blkDelta: 1,
            text: lines.blk[Math.floor(random() * lines.blk.length)](defActor.name),
          });
        } else if (e.blocked && e.defenderId) {
          addPending(defTeamSide, e.defenderId, { blk: 1 });
        } else if (stopCount < 6 && q === 'Q4' && Math.abs(curA - curB) <= 5) {
          stopCount++;
          const defActor = getInfo(e.defenderId || defTeam.roster[0]?.pick?.player?.id, defTeam);
          emitPlay({
            q,
            teamSide: defTeamSide,
            actorId: defActor.id,
            pts: 0,
            type: 'stop',
            text: lines.stop[Math.floor(random() * lines.stop.length)](defActor.name),
          });
        }
      } else if (e.type === 'turnover') {
        if (e.steal && e.defenderId && stopCount < maxStops) {
          stopCount++;
          const defActor = getInfo(e.defenderId, defTeam);
          emitPlay({
            q,
            teamSide: defTeamSide,
            actorId: e.defenderId,
            pts: 0,
            type: 'stop',
            stlDelta: 1,
            text: lines.stl[Math.floor(random() * lines.stl.length)](defActor.name),
          });
        } else if (e.steal && e.defenderId) {
          addPending(defTeamSide, e.defenderId, { stl: 1 });
        }
      } else if (e.type === 'oreb') {
        addPending(offTeamSide, e.playerId, { reb: 1 });
      } else if (e.type === 'dreb') {
        addPending(defTeamSide, e.playerId, { reb: 1 });
      }
    }
    if (ftTrip.length > 0) flushFtTrip();
    qCounts.set(q, (qCounts.get(q) || 0) + 1);
  }

  // Flush any trailing rebounds/missed shots onto the final play so 1-to-1 sums are EXACT
  if (plays.length > 0 && pendingDeltas.length > 0) {
    flushDeltas(plays[plays.length - 1]);
  }

  // Ensure every quarter present has monotonically decreasing clocks
  const qDefs = overtime
    ? [
        { q: 'Q1', startSec: 708, endSec: 12 },
        { q: 'Q2', startSec: 704, endSec: 10 },
        { q: 'Q3', startSec: 708, endSec: 12 },
        { q: 'Q4', startSec: 705, endSec: 6 },
        { q: 'OT', startSec: 288, endSec: 3 },
      ]
    : [
        { q: 'Q1', startSec: 708, endSec: 12 },
        { q: 'Q2', startSec: 704, endSec: 10 },
        { q: 'Q3', startSec: 708, endSec: 12 },
        { q: 'Q4', startSec: 705, endSec: 2 },
      ];

  for (const seg of qDefs) {
    const qPlays = plays.filter((p) => p.quarter === seg.q);
    for (let i = 0; i < qPlays.length; i++) {
      const frac = qPlays.length <= 1 ? 1 : i / (qPlays.length - 1);
      const sec = Math.round(seg.startSec - (seg.startSec - seg.endSec) * frac);
      qPlays[i].clock = formatClock(sec);
    }
  }

  // Mark very last play as buzzer-beating FINAL BUZZER at 0:00
  if (plays.length > 0) {
    const last = plays[plays.length - 1];
    last.clock = '0:00';
    last.type = 'buzzer';
    last.text = `FINAL BUZZER — ${last.text} Final: ${teamA.name} ${finalA}, ${teamB.name} ${finalB}.`;
  }

  // Inject Q3 foul-trouble and mid-game injury alerts chronologically without changing scores
  const alertIndex = (quarter, clock) => {
    const period = qDefs.findIndex((segment) => segment.q === quarter);
    const seconds = (text) => {
      const [minutes, rest] = text.split(':').map(Number);
      return minutes * 60 + rest;
    };
    const idx = plays.findIndex((play) => {
      const pp = qDefs.findIndex((segment) => segment.q === play.quarter);
      return pp > period || (pp === period && seconds(play.clock) <= seconds(clock));
    });
    return idx < 0 ? plays.length : idx;
  };
  for (const ft of foulTroubleEvents || []) {
    const at = alertIndex(ft.quarter || 'Q3', '6:24');
    const refPlay = plays[at - 1] || { scoreA: 0, scoreB: 0 };
    plays.splice(at, 0, {
      id: ft.id,
      quarter: ft.quarter || 'Q3',
      clock: '6:24',
      teamId: ft.teamId,
      teamName: ft.teamName,
      playerId: ft.playerId,
      playerName: ft.playerName,
      playerNbaId: ft.nbaId ?? null,
      teamColor: ft.teamColor || '#F59E0B',
      jersey: ft.jersey || '0',
      type: 'foul',
      points: 0,
      text: ft.note || `FOUL TROUBLE: ${ft.playerName} picks up his 4th personal foul in ${ft.quarter || 'Q3'} and heads to the bench.`,
      scoreA: refPlay.scoreA,
      scoreB: refPlay.scoreB,
    });
  }
  for (const inj of gameInjuries || []) {
    const injClock = inj.quarter === 'Q1' ? '5:42' : inj.quarter === 'Q2' ? '4:18' : inj.quarter === 'Q3' ? '3:51' : '6:12';
    const at = alertIndex(inj.quarter, injClock);
    const refPlay = plays[at - 1] || { scoreA: 0, scoreB: 0 };
    plays.splice(at, 0, {
      id: inj.id,
      quarter: inj.quarter,
      clock: injClock,
      teamId: inj.teamId,
      teamName: inj.teamName,
      playerId: inj.playerId,
      playerName: inj.playerName,
      playerNbaId: inj.nbaId ?? null,
      teamColor: inj.teamColor || '#DC2626',
      jersey: inj.jersey || '0',
      type: 'injury',
      points: 0,
      text: `INJURY: ${inj.playerName} heads to the locker room (${inj.bodyPart}) — ${inj.statusText}.`,
      scoreA: refPlay.scoreA,
      scoreB: refPlay.scoreB,
    });
  }

  return plays;
}

// Draft games are anchored to TEAM OVR, so the number managers see is the number that decides games.
// Drafts from one shared pool usually finish a few OVR apart, so the first points of gap count most
// and the edge levels off (about 3, 6, 9 and 12 points at gaps of 1, 2, 3 and 5).
const MAX_OVR_MARGIN = 16;
const OVR_GAP_SCALE = 5;
const LINEUP_STYLE_SHARE = 0.15; // how much of the kernel's own opinion of the lineups survives
const MARGIN_PER_LOGIT = 84; // points of margin per 1.0 of symmetric log-odds shift
const PILOT_GAMES = 40;
const REPLACEMENT_OVR = 72;

function draftRolePlan(team, roles, opponent, oppRoles) {
  return rolePlan(roleCandidates(team.roster, team), roles, roleCandidates(opponent.roster, opponent), oppRoles,
    (p) => getPlayerArchetype(p).tags.isWingStopper || (p.ratings?.defense ?? 0) >= 86);
}

// Average margin (team A minus team B) the possession kernel gives these exact rotations.
// Seeded from the lineups, so a matchup always gets the same answer and never touches the game's RNG.
function estimateKernelMargin(stints, hooksA, hooksB, seed) {
  const rng = createSfc32(seed);
  let margin = 0;
  let possessions = 0;
  for (const { cA, cB, mins } of stints) {
    const n = Math.round((mins / 48) * 100 * PILOT_GAMES);
    for (let i = 0; i < n; i++) {
      margin += resolveSinglePossession(cA, cB, { offenseSide: 'home', clockTicks: 2400 }, rng, { recordEvents: false, hooks: hooksA }).points;
      margin -= resolveSinglePossession(cB, cA, { offenseSide: 'away', clockTicks: 2400 }, rng, { recordEvents: false, hooks: hooksB }).points;
    }
    possessions += n;
  }
  return (margin / Math.max(1, possessions)) * 100;
}

function simulateSingleGame(teamA, teamB, gameNum, { oopPenaltyEnabled = true, injuriesEnabled = false, injuryStateA = null, injuryStateB = null, playoffSeries = false, random = Math.random, variance = 1, scoreOffsetA = 0, scoreOffsetB = 0, ovrAnchorCache = null } = {}) {
  const roll = (min, max) => randRange(min, max, random);
  const prepA = prepareGameTeamWithInjuries(teamA, injuryStateA, gameNum, oopPenaltyEnabled, injuriesEnabled, random);
  const prepB = prepareGameTeamWithInjuries(teamB, injuryStateB, gameNum, oopPenaltyEnabled, injuriesEnabled, random);
  const effA = {
    ...prepA.effectiveTeam,
    metrics: applyGameplanToMetrics(prepA.effectiveTeam.metrics, teamA.gameplan),
  };
  const effB = {
    ...prepB.effectiveTeam,
    metrics: applyGameplanToMetrics(prepB.effectiveTeam.metrics, teamB.gameplan),
  };
  const gameInjuries = [...prepA.injuries, ...prepB.injuries];

  const matchup = computeMatchupAdjustments(effA, effB, oopPenaltyEnabled);
  const benchSynA = effA.metrics.benchSynergy?.bonus || 0;
  const benchSynB = effB.metrics.benchSynergy?.bonus || 0;
  const synA = effA.metrics.synergy?.bonus || 0;
  const synB = effB.metrics.synergy?.bonus || 0;

  // Playoff pedigree bonus in longer series (Bo5/Bo7)
  const playoffEdge = (team) => {
    const active = (team.roster || []).filter((s) => s.pick?.player && !s.injured);
    let delta = 0;
    for (const s of active) {
      const bp = getPlayerBallProfile(s.pick.player);
      const weight = s.isBench ? 0.5 : 1.0;
      if (bp.isPlayoffRiser) delta += 0.35 * weight;
      if (bp.isPlayoffExposed) delta -= 0.35 * weight;
    }
    return Math.max(-1.5, Math.min(1.5, delta));
  };
  const pedA = gameNum > 0 && playoffSeries ? playoffEdge(effA) : 0;
  const pedB = gameNum > 0 && playoffSeries ? playoffEdge(effB) : 0;

  // Occasional Q3 foul trouble against elite offenses — cushioned by natural backup subs
  const foulTroubleEvents = [];
  const checkFoulTrouble = (defTeam, offTeam) => {
    if ((offTeam.metrics.offense ?? 0) < 91 || random() >= 0.14) return null;
    const candidates = (defTeam.roster || []).filter(
      (s) => !s.isBench && !s.injured && s.pick?.player && (s.minutes ?? 36) >= 24
    );
    if (candidates.length === 0) return null;
    const slot = candidates[Math.floor(random() * candidates.length)];
    const p = slot.pick.player;
    let penalty = 1.2;
    let note = `FOUL TROUBLE: ${p.name} picks up his 4th personal foul in Q3 and heads to the bench.`;
    if ((defTeam.roster || []).length > 5) {
      const backup = (defTeam.roster || []).find(
        (b) => b.isBench && b.pick?.player && !b.injured && evaluateSlotFit(b.pick.player, slot.slotType, true).fit === 'natural'
      );
      if (backup?.pick?.player) {
        penalty = 0.5;
        note = `FOUL TROUBLE: ${p.name} gets his 4th foul in Q3 — Backup ${slot.slotType} ${backup.pick.player.name} checks in cleanly!`;
      } else {
        penalty = 1.8;
        note = `FOUL TROUBLE: ${p.name} gets his 4th foul in Q3 — No natural backup ${slot.slotType} on the bench, small-ball scramble!`;
      }
    }
    return {
      penalty,
      event: {
        id: `g${gameNum}_foul_${p.id}_${random().toString(36).slice(2, 6)}`,
        quarter: 'Q3',
        teamId: defTeam.id,
        teamName: defTeam.name,
        playerId: p.id,
        playerName: p.name,
        nbaId: p.nbaId ?? null,
        teamColor: p.teamColor || '#F59E0B',
        jersey: p.jersey || '0',
        note,
      },
    };
  };
  const ftA = checkFoulTrouble(effA, effB);
  if (ftA) foulTroubleEvents.push(ftA.event);
  const ftB = checkFoulTrouble(effB, effA);
  if (ftB) foulTroubleEvents.push(ftB.event);

  // Build exact 240-min rotation plans (respects 0m slots, injuries, foul trouble, Closing 5)
  const planA = buildTeamMinutePlan(effA, ftA?.event || null, oopPenaltyEnabled);
  const planB = buildTeamMinutePlan(effB, ftB?.event || null, oopPenaltyEnabled);

  const gpA = mapGameplanToKernel(effA.gameplan, planA.players);
  const gpB = mapGameplanToKernel(effB.gameplan, planB.players);

  // #1 Option, #2 Option and Main Stopper. Only the live drafts carry roles.
  const rolesA = effA.hasRoles ? resolveRoles(roleCandidates(effA.roster, effA), effA.roles) : null;
  const rolesB = effB.hasRoles ? resolveRoles(roleCandidates(effB.roster, effB), effB.roles) : null;
  const roleA = rolesA && rolesB ? draftRolePlan(effA, rolesA, effB, rolesB) : null;
  const roleB = rolesA && rolesB ? draftRolePlan(effB, rolesB, effA, rolesA) : null;

  // Translate matchup edges, residual synergy, bench synergy, playoff pedigree & bounded offsets into log-odds
  const offBonusA = kClamp(
    gpA.offDelta + (matchup.deltaA - matchup.deltaB) * 0.036 + (synA - synB) * 0.012 + (benchSynA - benchSynB) * 0.016 + pedA * 0.02 + scoreOffsetA * 0.045 - (ftA?.penalty || 0) * 0.018,
    -0.36,
    0.36
  );
  const offBonusB = kClamp(
    gpB.offDelta + (matchup.deltaB - matchup.deltaA) * 0.036 + (synB - synA) * 0.012 + (benchSynB - benchSynA) * 0.016 + pedB * 0.02 + scoreOffsetB * 0.045 - (ftB?.penalty || 0) * 0.018,
    -0.36,
    0.36
  );

  // Detect real No-Big Interior Collapse: true center (max height >= 82") vs no-big lineup (<= 80" or guard at C)
  const analyzeBig = (plan) => {
    const heights = plan.players.filter((p) => !p.isSixthMan).map((p) => Number(p.heightIn || 78));
    const maxH = Math.max(0, ...(heights.length ? heights : plan.players.map((p) => Number(p.heightIn || 78))));
    const cSlot = plan.filled.find((s) => s.slotType === 'C');
    const cGuard = Boolean(cSlot?.pick?.player && ['PG', 'SG'].includes(cSlot.pick.player.primaryPos));
    return { hasTrueBig: maxH >= 82, noBig: maxH <= 80 || cGuard };
  };
  const bigA = analyzeBig(planA);
  const bigB = analyzeBig(planB);
  const collapseA = bigA.hasTrueBig && bigB.noBig;
  const collapseB = bigB.hasTrueBig && bigA.noBig;

  // Symmetric rim/mid parity baseline for all-star/legend Draft Showdown defenses (~109-113 PPG)
  const makeShotHook = (collapse, own, opp) => (shooter, _def, zone) =>
    (zone === 'rim' ? 0.22 + (collapse ? 0.18 : 0) : zone === 'mid' ? 0.16 : 0.03)
    + (own?.twoWayId === shooter.id ? TWO_WAY.shotLogit : 0)
    + (opp?.targetId === shooter.id ? SHADOW_LOGIT[opp.specialist ? 'specialist' : 'ordinary'] * opp.strength : 0);
  const hooksA = { tovDelta: gpA.tovDelta, zoneBias: gpA.zoneBias, orbDelta: gpA.orbDelta + (collapseA ? 0.22 : 0), shooterLogitDelta: makeShotHook(collapseA, roleA, roleB) };
  const hooksB = { tovDelta: gpB.tovDelta, zoneBias: gpB.zoneBias, orbDelta: gpB.orbDelta + (collapseB ? 0.22 : 0), shooterLogitDelta: makeShotHook(collapseB, roleB, roleA) };

  // Initialize box-score maps for every player on both rosters
  const initBoxMap = (plan) => {
    const map = new Map();
    for (let i = 0; i < plan.filled.length; i++) {
      const s = plan.filled[i];
      const p = s.pick.player;
      map.set(p.id, {
        playerId: p.id,
        name: p.name,
        nbaId: p.nbaId ?? null,
        teamColor: p.teamColor || '#334155',
        jersey: p.jersey || '0',
        slotType: s.slotType,
        isBench: Boolean(s.isBench),
        injured: Boolean(s.injured),
        injuryNote: s.injuryNote || null,
        min: plan.regMinutes[i],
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
      });
    }
    return map;
  };
  // Merge minute-by-minute lineups into contiguous stints within each quarter
  const getCtx = (cache, plan, indices, gp, offBonus, defBonus, roles = plan === planA ? rolesA : rolesB) => {
    const key = indices.join(',');
    let ctx = cache.get(key);
    if (!ctx) {
      ctx = compileLineupContext(indices.map((i) => plan.players[i]), {
        coverage: gp.coverage,
        primaryId: roles?.primaryId || gp.primaryId || null,
        secondaryId: roles?.secondaryId || null,
        offBonus,
        defBonus,
      });
      cache.set(key, ctx);
    }
    return ctx;
  };

  // Build merged quarter stints across minutes 0..47
  const rawStints = [];
  for (let m = 0; m < 48; m++) {
    const q = m < 12 ? 'Q1' : m < 24 ? 'Q2' : m < 36 ? 'Q3' : 'Q4';
    const keyA = planA.minuteLineups[m].join(',');
    const keyB = planB.minuteLineups[m].join(',');
    const last = rawStints[rawStints.length - 1];
    if (last && last.q === q && last.keyA === keyA && last.keyB === keyB) {
      last.mins++;
    } else {
      rawStints.push({ q, keyA, keyB, idxA: planA.minuteLineups[m], idxB: planB.minuteLineups[m], mins: 1 });
    }
  }
  // Anchor the expected margin to TEAM OVR (which already includes OOP, synergy, bench, fatigue and gameplan).
  let anchorShift = 0;
  if (ovrAnchorCache) {
    const sig = (plan, team, bonus) => `${plan.players.map((p) => p.id).join(',')}|${plan.regMinutes.join(',')}|${(team.closingSlots || []).join(',')}|${team.gameplan}|${bonus.toFixed(3)}`;
    const seed = `${sig(planA, effA, offBonusA)}~${sig(planB, effB, offBonusB)}`;
    if (!ovrAnchorCache.has(seed)) {
      const pilotStints = rawStints.map((st) => ({
        mins: st.mins,
        cA: getCtx(new Map(), planA, st.idxA, gpA, offBonusA, gpB.defDelta, null),
        cB: getCtx(new Map(), planB, st.idxB, gpB, offBonusB, gpA.defDelta, null),
      }));
      // Measured without roles, so changing one never moves the estimate itself.
      ovrAnchorCache.set(seed, estimateKernelMargin(pilotStints,
        { ...hooksA, shooterLogitDelta: makeShotHook(collapseA) }, { ...hooksB, shooterLogitDelta: makeShotHook(collapseB) }, seed));
    }
    const kernelMargin = ovrAnchorCache.get(seed);
    // Short-handed teams: minutes covered by replacement players pull the rating down.
    const effectiveOvr = (team, plan) => {
      const repMin = plan.filled.reduce((s, x, i) => s + (String(x.pick.player.id).startsWith('__rep_') ? plan.regMinutes[i] : 0), 0);
      return team.metrics.teamOvr - (repMin / 240) * Math.max(0, team.metrics.teamOvr - REPLACEMENT_OVR);
    };
    const ovrMargin = MAX_OVR_MARGIN * Math.tanh((effectiveOvr(effA, planA) - effectiveOvr(effB, planB)) / OVR_GAP_SCALE)
      + (matchup.deltaA - matchup.deltaB) * 0.6
      + (pedA - pedB) * 0.6
      - ((ftA?.penalty || 0) - (ftB?.penalty || 0)) * 0.6;
    const target = ovrMargin + (kClamp(kernelMargin, -40, 40) - ovrMargin) * LINEUP_STYLE_SHARE
      + (roleA?.points || 0) - (roleB?.points || 0);
    anchorShift = kClamp((target - kernelMargin) / MARGIN_PER_LOGIT, -0.6, 0.6);
  }

  const playGame = (gSwing) => {
    const boxMapA = initBoxMap(planA);
    const boxMapB = initBoxMap(planB);

    const ctxCacheA = new Map();
    const ctxCacheB = new Map();
    const basePace = 101 + Math.round((gpA.paceDelta + gpB.paceDelta) * 0.5) + Math.round(roll(-3, 3) * variance);
    const targetPoss = Math.max(88, Math.min(110, basePace));

    const possPerStint = rawStints.map((s) => Math.max(1, Math.round((s.mins / 48) * targetPoss)));
    let pDiff = targetPoss - possPerStint.reduce((a, b) => a + b, 0);
    if (pDiff !== 0 && possPerStint.length > 0) {
      possPerStint[0] = Math.max(1, possPerStint[0] + pDiff);
    }

    let scoreA = 0;
    let scoreB = 0;
    let possId = 0;
    const rawPossessions = [];

    for (let si = 0; si < rawStints.length; si++) {
      const st = rawStints[si];
      const cA = getCtx(ctxCacheA, planA, st.idxA, gpA, offBonusA + anchorShift + gSwing, gpB.defDelta);
      const cB = getCtx(ctxCacheB, planB, st.idxB, gpB, offBonusB - anchorShift - gSwing, gpA.defDelta);
      for (let i = 0; i < possPerStint[si]; i++) {
        possId++;
        const rA = resolveSinglePossession(cA, cB, { possessionId: possId, offenseSide: 'home', clockTicks: 2400 }, random, { recordEvents: true, hooks: hooksA });
        const ptsA = reduceEventsToBox(rA.events, boxMapA, boxMapB);
        scoreA += ptsA.homePts;
        scoreB += ptsA.awayPts;
        rawPossessions.push({ q: st.q, offSide: 'home', events: rA.events });

        possId++;
        const rB = resolveSinglePossession(cB, cA, { possessionId: possId, offenseSide: 'away', clockTicks: 2400 }, random, { recordEvents: true, hooks: hooksB });
        const ptsB = reduceEventsToBox(rB.events, boxMapA, boxMapB);
        scoreA += ptsB.homePts;
        scoreB += ptsB.awayPts;
        rawPossessions.push({ q: st.q, offSide: 'away', events: rB.events });
      }
    }

    // Overtime: exactly ONE 'OT' period adding 5 min per Closing 5 player (EXACTLY 265 team min!).
    // If still tied after 10 possessions each, sudden-death extra possessions stay labeled 'OT'.
    let overtime = false;
    if (scoreA === scoreB) {
      overtime = true;
      for (const idx of planA.otFive) {
        const r = boxMapA.get(planA.filled[idx].pick.player.id);
        if (r) r.min += 5;
      }
      for (const idx of planB.otFive) {
        const r = boxMapB.get(planB.filled[idx].pick.player.id);
        if (r) r.min += 5;
      }
      const cAot = getCtx(ctxCacheA, planA, planA.otFive, gpA, offBonusA + anchorShift + gSwing, gpB.defDelta);
      const cBot = getCtx(ctxCacheB, planB, planB.otFive, gpB, offBonusB - anchorShift - gSwing, gpA.defDelta);
      let otLoop = 0;
      while ((otLoop < 10 || scoreA === scoreB) && otLoop < 30) {
        otLoop++;
        possId++;
        const rA = resolveSinglePossession(cAot, cBot, { possessionId: possId, offenseSide: 'home', clockTicks: 2400 }, random, { recordEvents: true, hooks: hooksA });
        const ptsA = reduceEventsToBox(rA.events, boxMapA, boxMapB);
        scoreA += ptsA.homePts;
        scoreB += ptsA.awayPts;
        rawPossessions.push({ q: 'OT', offSide: 'home', events: rA.events });

        possId++;
        const rB = resolveSinglePossession(cBot, cAot, { possessionId: possId, offenseSide: 'away', clockTicks: 2400 }, random, { recordEvents: true, hooks: hooksB });
        const ptsB = reduceEventsToBox(rB.events, boxMapA, boxMapB);
        scoreA += ptsB.homePts;
        scoreB += ptsB.awayPts;
        rawPossessions.push({ q: 'OT', offSide: 'away', events: rB.events });
      }
      if (scoreA === scoreB) {
        // Ultimate sudden-death FT tie-break (still 100% reconciled in boxScore + plays)
        const winnerSide = random() < 0.5 ? 'home' : 'away';
        const shooter = (winnerSide === 'home' ? cAot : cBot).players[0];
        const ev = [{ type: 'ft', possId: ++possId, side: winnerSide, playerId: shooter.id, made: true, attempt: 1, total: 1, clockTicks: 0 }];
        reduceEventsToBox(ev, boxMapA, boxMapB);
        if (winnerSide === 'home') scoreA++;
        else scoreB++;
        rawPossessions.push({ q: 'OT', offSide: winnerSide, events: ev });
      }
    }

    return { boxMapA, boxMapB, scoreA, scoreB, overtime, rawPossessions };
  };

  // Slight per-game variance shift (controlled by variance opt) so games range from thrillers to blowouts
  const nextGame = () => playGame((roll(-1, 1) * 0.055) * variance);
  let played = nextGame();
  if (ovrAnchorCache) {
    // Play the night three times and keep the middle result: same honest box score, fewer freak blowouts.
    played = [played, nextGame(), nextGame()].sort((x, y) => (x.scoreA - x.scoreB) - (y.scoreA - y.scoreB))[1];
  }
  const { boxMapA, boxMapB, scoreA, scoreB, overtime, rawPossessions } = played;

  const stripInternal = (r) => {
    const { rimM, rimA, midM, midA, ...rest } = r;
    return rest;
  };
  const boxScoreA = [...boxMapA.values()].map(stripInternal).sort((a, b) => b.min - a.min || b.pts - a.pts);
  const boxScoreB = [...boxMapB.values()].map(stripInternal).sort((a, b) => b.min - a.min || b.pts - a.pts);

  const plays = buildKernelPlayByPlay(effA, effB, rawPossessions, boxMapA, boxMapB, scoreA, scoreB, overtime, gameNum, gameInjuries, foulTroubleEvents, random);

  const winnerTeam = scoreA > scoreB ? effA : effB;
  const winnerId = winnerTeam.id;
  const winnerName = winnerTeam.name;
  const margin = Math.abs(scoreA - scoreB);
  const note = overtime
    ? `${winnerName} survives in OT!`
    : margin <= 3
    ? `Buzzer-beater thriller for ${winnerName}`
    : margin >= 18
    ? `Statement blowout by ${winnerName}`
    : `Solid win for ${winnerName}`;

  const gameMinutes = overtime ? 53 : 48;
  const uncoveredMinutesA = Math.max(0, 5 * gameMinutes - boxScoreA.reduce((s, r) => s + r.min, 0));
  const uncoveredMinutesB = Math.max(0, 5 * gameMinutes - boxScoreB.reduce((s, r) => s + r.min, 0));

  const winnerBox = winnerId === effA.id ? boxScoreA : boxScoreB;
  const topWinner = [...winnerBox].sort((a, b) => b.pts - a.pts || b.reb - a.reb || b.ast - a.ast)[0] || null;
  const gameMvp = topWinner
    ? {
        name: topWinner.name,
        teamName: winnerName,
        pts: topWinner.pts,
        reb: topWinner.reb,
        ast: topWinner.ast,
      }
    : null;

  return {
    game: gameNum,
    scoreA,
    scoreB,
    winnerId,
    overtime,
    note,
    plays,
    gameMvp,
    boxScoreA,
    boxScoreB,
    uncoveredMinutesA,
    uncoveredMinutesB,
    injuries: gameInjuries,
    matchupEdges: matchup.matchupEdges,
  };
}

const roleFields = (m) => ({ hasRoles: true, roles: m.roles || null, minutesEnabled: m.benchRoles === true });

function getSeriesFormatLabel(bestOf) {
  if (bestOf === 1) return 'Single Game';
  return `Best of ${bestOf}`;
}

function describeStopper(team, opponent, series) {
  if (!team.hasRoles || !opponent.hasRoles) return null;
  const players = roleCandidates(team.roster, team);
  const others = roleCandidates(opponent.roster, opponent);
  const roles = resolveRoles(players, team.roles);
  const { targetId, strength } = draftRolePlan(team, roles, opponent, resolveRoles(others, opponent.roles));
  const stopper = players.find((p) => p.id === roles.stopperId);
  const target = others.find((p) => p.id === targetId);
  const key = series.teamA?.id === opponent.id ? 'boxScoreA' : 'boxScoreB';
  const lines = (series.games || []).map((g) => g[key]?.find((r) => r.playerId === targetId)).filter(Boolean);
  const fga = lines.reduce((sum, r) => sum + r.fga, 0);
  if (!stopper || !target || !fga || strength < 0.5) return null;
  const pct = Math.round((100 * lines.reduce((sum, r) => sum + r.fgm, 0)) / fga);
  const ppg = (lines.reduce((sum, r) => sum + r.pts, 0) / lines.length).toFixed(1);
  return `Main Stopper: ${stopper.name} guarded ${target.name}, who averaged ${ppg} points on ${pct}% shooting.`;
}

export function buildSeriesTakeaways(teamA, teamB, seriesResult, oopPenaltyEnabled = true) {
  const winner = seriesResult.winnerId === teamA.id ? teamA : teamB;
  const loser = seriesResult.winnerId === teamA.id ? teamB : teamA;
  const wMet = winner.metrics || calculateTeamMetrics(winner.roster, oopPenaltyEnabled);
  const lMet = loser.metrics || calculateTeamMetrics(loser.roster, oopPenaltyEnabled);
  const notes = [];

  // 1. Usage / Off-ball harmony vs ball dominance
  const wHarmony = wMet.synergy?.badges?.find((b) => b.label === 'Off-Ball Harmony');
  const lIso = lMet.synergy?.badges?.find((b) => b.label === 'Only One Basketball');
  if (lIso) {
    notes.push(`Usage Clash: ${loser.name} stalled with too many high-usage scorers fighting for one basketball.`);
  } else if (wHarmony) {
    notes.push(`Off-Ball Harmony: ${winner.name} paired clear primary creation with elite low-usage connectors and shooters.`);
  }

  // 2. Weak-link PnR defense vs switchability
  const lHunted = lMet.synergy?.badges?.find((b) => b.label === 'Hunted in Pick-and-Roll');
  const wSwitch = wMet.synergy?.badges?.find((b) => b.label === 'Switchable 1–5');
  if (lHunted) {
    const weakNames = (loser.roster || [])
      .filter((s) => !s.isBench && s.pick?.player && getPlayerBallProfile(s.pick.player).isWeakLink)
      .map((s) => s.pick.player.name.split(' ').slice(-1)[0])
      .slice(0, 2);
    const listText = weakNames.length > 0 ? ` (${weakNames.join(', ')})` : '';
    notes.push(`Targeted Defense: ${loser.name}'s weak links${listText} got hunted in pick-and-roll all series.`);
  } else if (wSwitch) {
    notes.push(`No Weak Links: ${winner.name} fielded a switchable 1–5 defense with nowhere for ${loser.name} to hide.`);
  }

  // 3. Matchup edge
  const edges = seriesResult.matchupEdges || [];
  if (edges.length > 0) {
    notes.push(edges[0]);
  }

  const stopperNote = describeStopper(winner, loser, seriesResult);
  if (stopperNote) notes.push(stopperNote);

  // 4. Bench & Closing 5 impact
  const wBench = wMet.benchSynergy;
  const lBench = lMet.benchSynergy;
  if (wBench && lBench && (wBench.bonus - lBench.bonus) >= 0.8) {
    const topBadge = wBench.badges.find((b) => b.tone === 'emerald')?.label || wBench.label;
    notes.push(`Second-Unit Edge: ${winner.name}'s bench (${topBadge}) outclassed ${loser.name}'s reserves.`);
  } else if (lBench?.badges?.some((b) => b.label === 'No Backup Big')) {
    notes.push(`Bench Hole: ${loser.name} had no natural backup big to stabilize non-starter minutes.`);
  }

  const wClose = evaluateClosingFive(winner.roster, winner.closingSlots, oopPenaltyEnabled);
  if (wClose.subbedClosers.length > 0) {
    notes.push(`Closing 5 Sub: ${winner.name} brought ${wClose.subbedClosers.join(', ')} in to close crunch time.`);
  }

  // Fallback if teams are very evenly constructed
  if (notes.length < 2) {
    notes.push(
      `Team Construction: ${winner.name} held the edge in chemistry (${wMet.chemistry} vs ${lMet.chemistry}) and roster balance.`
    );
  }
  return notes.slice(0, 4);
}

function simulateBestOfSeries(teamA, teamB, bestOf = 7, { oopPenaltyEnabled = true, injuriesEnabled = false } = {}) {
  const validBestOf = [1, 3, 5, 7].includes(Number(bestOf)) ? Number(bestOf) : 7;
  const winsNeeded = Math.ceil(validBestOf / 2);
  let winsA = 0;
  let winsB = 0;
  const games = [];
  const allInjuries = [];
  const injuryStateA = new Map();
  const injuryStateB = new Map();
  const ovrAnchorCache = new Map();
  let g = 1;
  while (winsA < winsNeeded && winsB < winsNeeded && g <= validBestOf) {
    const res = simulateSingleGame(teamA, teamB, g, {
      oopPenaltyEnabled,
      injuriesEnabled,
      injuryStateA,
      injuryStateB,
      playoffSeries: validBestOf >= 5,
      ovrAnchorCache,
    });
    games.push(res);
    if (res.injuries?.length) allInjuries.push(...res.injuries);
    if (res.winnerId === teamA.id) winsA += 1;
    else winsB += 1;
    g += 1;
  }
  const winner = winsA > winsB ? teamA : teamB;
  const loser = winsA > winsB ? teamB : teamA;
  const seriesScore =
    validBestOf === 1
      ? `${Math.max(games[0].scoreA, games[0].scoreB)}-${Math.min(games[0].scoreA, games[0].scoreB)}`
      : `${Math.max(winsA, winsB)}-${Math.min(winsA, winsB)}`;

  const matchupEdges = computeMatchupAdjustments(teamA, teamB, oopPenaltyEnabled).matchupEdges;
  const result = {
    type: 'series',
    bestOf: validBestOf,
    formatLabel: getSeriesFormatLabel(validBestOf),
    teamA: { id: teamA.id, name: teamA.name, ovr: teamA.metrics.teamOvr },
    teamB: { id: teamB.id, name: teamB.name, ovr: teamB.metrics.teamOvr },
    winsA,
    winsB,
    winnerId: winner.id,
    winnerName: winner.name,
    loserName: loser.name,
    seriesScore,
    games,
    injuries: allInjuries,
    matchupEdges,
    mvp: pickSeriesMvp(games, winner.id === teamA.id ? 'boxScoreA' : 'boxScoreB'),
  };
  result.takeaways = buildSeriesTakeaways(teamA, teamB, result, oopPenaltyEnabled);
  return result;
}

export function resimRemainingSeriesGames(
  sim,
  managerA,
  managerB,
  completedCount = 0,
  { oopPenaltyEnabled = true, injuriesEnabled = false } = {}
) {
  if (!sim || !sim.series || !managerA || !managerB) return sim;
  const bestOf = sim.series.bestOf || sim.seriesLength || 7;
  const winsNeeded = Math.ceil(bestOf / 2);
  const keptGames = (sim.series.games || []).slice(0, Math.max(0, Math.min(completedCount, bestOf)));

  const teamA = {
    id: managerA.id,
    name: managerA.name,
    roster: managerA.roster,
    closingSlots: managerA.closingSlots,
    gameplan: managerA.gameplan || 'balanced',
    ...roleFields(managerA),
    metrics: calculateTeamMetrics(managerA.roster, oopPenaltyEnabled),
  };
  const teamB = {
    id: managerB.id,
    name: managerB.name,
    roster: managerB.roster,
    closingSlots: managerB.closingSlots,
    gameplan: managerB.gameplan || 'balanced',
    ...roleFields(managerB),
    metrics: calculateTeamMetrics(managerB.roster, oopPenaltyEnabled),
  };

  let winsA = 0;
  let winsB = 0;
  const allInjuries = [];
  const injuryStateA = new Map();
  const injuryStateB = new Map();
  for (let i = 0; i < keptGames.length; i++) {
    const g = keptGames[i];
    const gamesAfter = keptGames.length - 1 - i;
    if (g.winnerId === teamA.id) winsA += 1;
    else winsB += 1;
    if (Array.isArray(g.injuries) && g.injuries.length > 0) {
      allInjuries.push(...g.injuries);
      for (const inj of g.injuries) {
        if (!inj?.playerId || !inj.outGames) continue;
        const targetMap = inj.teamId === teamA.id ? injuryStateA : injuryStateB;
        if (inj.outGames >= 99) {
          targetMap.set(inj.playerId, { outGames: 99, bodyPart: inj.bodyPart, statusText: inj.statusText });
        } else if (inj.outGames > gamesAfter) {
          targetMap.set(inj.playerId, {
            outGames: inj.outGames - gamesAfter,
            bodyPart: inj.bodyPart,
            statusText: inj.statusText,
          });
        }
      }
    }
  }

  const nextGames = [...keptGames];
  const ovrAnchorCache = new Map();
  let gNum = keptGames.length + 1;
  while (winsA < winsNeeded && winsB < winsNeeded && gNum <= bestOf) {
    const res = simulateSingleGame(teamA, teamB, gNum, {
      oopPenaltyEnabled,
      injuriesEnabled,
      injuryStateA,
      injuryStateB,
      playoffSeries: bestOf >= 5,
      ovrAnchorCache,
    });
    nextGames.push(res);
    if (res.injuries?.length) allInjuries.push(...res.injuries);
    if (res.winnerId === teamA.id) winsA += 1;
    else winsB += 1;
    gNum += 1;
  }

  const winner = winsA > winsB ? teamA : teamB;
  const loser = winsA > winsB ? teamB : teamA;
  const seriesScore =
    bestOf === 1
      ? `${Math.max(nextGames[0].scoreA, nextGames[0].scoreB)}-${Math.min(nextGames[0].scoreA, nextGames[0].scoreB)}`
      : `${Math.max(winsA, winsB)}-${Math.min(winsA, winsB)}`;
  const mvp = pickSeriesMvp(nextGames, winner.id === teamA.id ? 'boxScoreA' : 'boxScoreB');
  const nextSeries = {
    ...sim.series,
    winsA,
    winsB,
    winnerId: winner.id,
    winnerName: winner.name,
    loserName: loser.name,
    seriesScore,
    games: nextGames,
    injuries: allInjuries,
    mvp,
  };
  nextSeries.takeaways = buildSeriesTakeaways(teamA, teamB, nextSeries, oopPenaltyEnabled);

  return {
    ...sim,
    injuries: allInjuries,
    championId: winner.id,
    championName: winner.name,
    mvp,
    series: nextSeries,
    standings: sim.format === 'tournament' ? sim.standings : sim.standings.map(team => {
      const isA = team.id === teamA.id;
      return {
        ...team, wins: isA ? winsA : winsB, losses: isA ? winsB : winsA,
        pointsFor: nextGames.reduce((total, game) => total + (isA ? game.scoreA : game.scoreB), 0),
      };
    }).sort((a, b) => b.wins - a.wins || b.ovr - a.ovr),
  };
}

export function simulateShowdown(managers, oopPenaltyEnabled = true, seriesLength = 7, options = {}) {
  const injuriesEnabled = Boolean(options?.injuriesEnabled);
  const bestOf = [1, 3, 5, 7].includes(Number(seriesLength)) ? Number(seriesLength) : 7;
  const formatLabel = getSeriesFormatLabel(bestOf);
  const teams = managers.map((m) => ({
    id: m.id,
    name: m.name,
    roster: m.roster,
    closingSlots: m.closingSlots,
    gameplan: m.gameplan || 'balanced',
    ...roleFields(m),
    metrics: calculateTeamMetrics(m.roster, oopPenaltyEnabled),
  }));

  const awards = computeDraftAwards(managers, oopPenaltyEnabled, true, options.mode);

  if (teams.length === 2) {
    const series = simulateBestOfSeries(teams[0], teams[1], bestOf, { oopPenaltyEnabled, injuriesEnabled });
    return {
      format: bestOf === 1 ? 'single-game' : `best-of-${bestOf}`,
      seriesLength: bestOf,
      formatLabel,
      injuriesEnabled,
      injuries: series.injuries || [],
      championId: series.winnerId,
      championName: series.winnerName,
      mvp: series.mvp,
      series,
      standings: teams
        .map((t) => ({
          id: t.id,
          name: t.name,
          wins: t.id === teams[0].id ? series.winsA : series.winsB,
          losses: t.id === teams[0].id ? series.winsB : series.winsA,
          ovr: t.metrics.teamOvr,
          pointsFor: series.games.reduce((s, gm) => s + (t.id === teams[0].id ? gm.scoreA : gm.scoreB), 0),
        }))
        .sort((a, b) => b.wins - a.wins || b.ovr - a.ovr),
      awards,
      simulatedAt: Date.now(),
    };
  }

  // 3–6 managers: Round-Robin + Championship Finals (using selected seriesLength)
  const record = new Map();
  for (const t of teams) {
    record.set(t.id, { id: t.id, name: t.name, wins: 0, losses: 0, ovr: t.metrics.teamOvr, pointsFor: 0, pointsAgainst: 0 });
  }

  const matchups = [];
  let gameCounter = 1;
  for (let i = 0; i < teams.length; i++) {
    for (let j = i + 1; j < teams.length; j++) {
      const gm = simulateSingleGame(teams[i], teams[j], gameCounter++, { oopPenaltyEnabled, injuriesEnabled, ovrAnchorCache: new Map() });
      matchups.push({
        teamAId: teams[i].id,
        teamAName: teams[i].name,
        teamBId: teams[j].id,
        teamBName: teams[j].name,
        ...gm,
      });
      const recA = record.get(teams[i].id);
      const recB = record.get(teams[j].id);
      recA.pointsFor += gm.scoreA;
      recA.pointsAgainst += gm.scoreB;
      recB.pointsFor += gm.scoreB;
      recB.pointsAgainst += gm.scoreA;
      if (gm.winnerId === teams[i].id) {
        recA.wins += 1;
        recB.losses += 1;
      } else {
        recB.wins += 1;
        recA.losses += 1;
      }
    }
  }

  const standings = Array.from(record.values()).sort(
    (a, b) => b.wins - a.wins || (b.pointsFor - b.pointsAgainst) - (a.pointsFor - a.pointsAgainst) || b.ovr - a.ovr
  );

  const finalistA = teams.find((t) => t.id === standings[0].id);
  const finalistB = teams.find((t) => t.id === standings[1].id);
  const finals = simulateBestOfSeries(finalistA, finalistB, bestOf, { oopPenaltyEnabled, injuriesEnabled });

  return {
    format: 'tournament',
    seriesLength: bestOf,
    formatLabel,
    injuriesEnabled,
    injuries: finals.injuries || [],
    championId: finals.winnerId,
    championName: finals.winnerName,
    mvp: finals.mvp,
    series: finals,
    matchups,
    standings,
    awards,
    simulatedAt: Date.now(),
  };
}
