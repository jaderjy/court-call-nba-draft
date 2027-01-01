// Pure-JS Dynasty v3 Basketball Profile & Zero-OVR Smart Defaults
// Zero Node-only imports; runs identically in Node and browser.

import { isOnBall } from './dynastyStarTiers.js';
import { draftPrice } from './dynastyLineup.js';
import { OPPONENT_STYLE_LABELS } from './dynastyV3Catalog.js';

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

export function parseHeightInches(h) {
  if (typeof h === 'number' && Number.isFinite(h)) return h;
  const m = String(h || '').match(/(\d+)\s*['-]\s*(\d+)/);
  if (!m) return 79;
  return Number(m[1]) * 12 + Number(m[2]);
}

function posGroup(pos) {
  if (pos === 'PG' || pos === 'SG') return 'G';
  if (pos === 'SF' || pos === 'PF') return 'F';
  return 'C';
}

// Fixes broken v2 role tags (e.g. '20 SGA != floor general, '93 Barkley != rim anchor, '02 MJ / '14 KD != point forward)
export function classifyDynastyProfile(player) {
  const s = player?.stats || {};
  const r = player?.ratings || {};
  const pos = player?.primaryPos || 'SF';
  const elig = Array.isArray(player?.eligiblePos) && player.eligiblePos.length ? player.eligiblePos : [pos];
  const height = parseHeightInches(s.height);
  const ppg = Number(s.ppg ?? 14);
  const rpg = Number(s.rpg ?? 5);
  const apg = Number(s.apg ?? 2.8);
  const spg = Number(s.spg ?? (r.defense >= 85 ? 1.5 : 0.9));
  const bpg = Number(s.bpg ?? (pos === 'C' && r.defense >= 82 ? 1.6 : 0.5));
  const tpa = s.threesAttempted ?? null;
  const tpp = s.threePercent ?? null;
  const usg = s.usage ?? clamp(16 + ppg * 0.56 + apg * 0.55 - (pos === 'C' ? 1.2 : 0), 12, 39);
  const off = Number(r.offense ?? 80);
  const def = Number(r.defense ?? 76);
  const ply = Number(r.playmaking ?? 72);
  const reb = Number(r.rebounding ?? 72);
  const clu = Number(r.clutch ?? 76);

  const big = pos === 'C' || (pos === 'PF' && height >= 81);
  const wing = ['SG', 'SF', 'PF'].includes(pos) && height >= 76 && height <= 83;
  const guard = pos === 'PG' || pos === 'SG';
  const pureCenter = pos === 'C' && !elig.some(p => p !== 'C');

  // Shooting strictly from real 3PA / 3P% when available, conservative era fallback when missing
  const eraYear = player?.seasonYear || (Array.isArray(player?.eras) && player.eras.includes('current') ? 2024 : 2004);
  const shooter = tpa != null
    ? (tpa >= 2.2 && (tpp ?? 0) >= 0.345) || (tpa >= 4.0 && (tpp ?? 0) >= 0.33)
    : (off >= 82 && pos !== 'C' && eraYear >= 2000 && rpg < 10);
  const eliteSpacer = tpa != null
    ? (tpa >= 5.0 && (tpp ?? 0) >= 0.37) || (tpa >= 3.0 && (tpp ?? 0) >= 0.40)
    : false;
  const nonshooter = tpa != null
    ? tpa < 1.1 || (tpp ?? 0) < 0.27
    : (pos === 'C' && ppg < 22 && eraYear < 2015) || (eraYear < 1990 && pos !== 'SG' && pos !== 'SF');

  // Rim Anchor requires real size (6'9"+) + frontcourt role + real rim deterrence (no Barkley/wings!)
  const anchor = height >= 81 && ['PF', 'C'].includes(pos) && (bpg >= 1.4 || (pos === 'C' && def >= 84 && height >= 82));

  // Floor General requires PG primary + real facilitating volume (scoring-first combo guards excluded!)
  const floorGeneral = pos === 'PG' && (apg >= 6.5 || (apg >= 5.2 && ppg < 22));
  const creator = floorGeneral || apg >= 5.2 || (ply >= 85 && apg >= 4.4);
  const shortRollBig = ['PF', 'C'].includes(pos) && (apg >= 3.5 || (ply >= 79 && rpg >= 6.5));
  const stopper = ['SG', 'SF', 'PF'].includes(pos) && def >= 83 && !pureCenter;
  const glass = rpg >= 8.5 || (reb >= 84 && height >= 80);
  const pullUpCreator = guard || (pos === 'SF' && ppg >= 20) ? (ppg >= 20 && (tpa == null ? off >= 87 : tpa >= 3.5 || off >= 88)) : false;

  // Off-ball stars (Klay, Steph, KD, Ray Allen) integrate cleanly without ball-stopping clash
  const offBallStar = (eliteSpacer && apg < 4.5) || (player?.basePlayerKey === 'stephen-curry') || (player?.basePlayerKey === 'kevin-durant' && usg <= 32.5);
  const usage = !offBallStar && (usg >= 28.5 || (ppg >= 24.5 && usg >= 26.5));
  const glue = !usage && (stopper || shooter || (apg >= 3.5 && ppg < 17));
  const closer = clu >= 86 || ppg >= 25;

  const year = player?.seasonYear || 2005;
  const era = `${Math.floor((year - 1) / 10) * 10}s`;

  // Public trait tags (derived strictly from box-score style — zero OVR exposure)
  const publicTraits = [];
  if (eliteSpacer || shooter) publicTraits.push('Spacing');
  if (creator) publicTraits.push('Creation');
  if (anchor) publicTraits.push('Rim protection');
  if (stopper) publicTraits.push('Wing defense');
  if (glass) publicTraits.push('Rebounding');
  if (shortRollBig) publicTraits.push('Short-roll passing');

  return {
    height, pos, group: posGroup(pos), pureCenter, big, wing, guard,
    ppg, rpg, apg, spg, bpg, usg, era, year,
    shooter, eliteSpacer, nonshooter, anchor, floorGeneral, creator,
    shortRollBig, stopper, glass, pullUpCreator, offBallStar, usage, glue, closer,
    publicTraits,
    publicCreation: Math.round((ppg * 1.15 + apg * 2.8) * 10) / 10,
    publicDefense: Math.round((spg * 7.5 + bpg * 8.0 + rpg * 1.0 + (height - 76) * 1.1) * 10) / 10,
    publicScoring: Math.round((ppg * 1.6 + apg * 0.6) * 10) / 10,
  };
}

// Season-specific attempts-before-points shooting & possession profile (used strictly inside sim engine)
export function buildSimProfile(player) {
  const f = classifyDynastyProfile(player);
  const s = player?.stats || {};
  const r = player?.ratings || {};
  const eraYear = f.year;
  const mpg = clamp(Number(s.mpg ?? 33), 18, 42);
  const ppg = clamp(Number(s.ppg ?? 15), 2, 38);
  const apg = clamp(Number(s.apg ?? 2.8), 0.3, 13);
  const rpg = clamp(Number(s.rpg ?? 5.0), 1, 17);
  const spg = clamp(Number(s.spg ?? (r.defense >= 84 ? 1.4 : 0.85)), 0.2, 3.3);
  const bpg = clamp(Number(s.bpg ?? (f.anchor ? 2.1 : 0.45)), 0.05, 4.0);
  const tov = clamp(Number(s.turnovers ?? (1.1 + f.usg * 0.058)), 0.5, 5.0);

  // League-grounded shot mix (rim / mid / 3pt) derived from authentic 3PA + height/era
  const estFga = clamp(ppg * 0.72 + (s.freeThrowPercent ? 0.5 : 0), 3.0, 27.0);
  const rawThreeRate = s.threesAttempted != null
    ? clamp(Number(s.threesAttempted) / estFga, 0, 0.74)
    : (f.nonshooter ? 0.03 : f.shooter ? 0.36 : 0.18);
  const threeShare = clamp(rawThreeRate, 0, 0.72);
  const remTwo = 1 - threeShare;
  const rimBias = f.big ? 0.62 : (f.pos === 'SF' ? 0.44 : 0.38);
  const rimShare = remTwo * clamp(rimBias + (eraYear < 1995 ? 0.05 : 0.0), 0.25, 0.78);
  const midShare = Math.max(0.02, 1 - threeShare - rimShare);

  // Authentic efficiency per zone (anchored strictly in NBA reality — NEVER 65-72% 3PT!)
  const efg = s.effectiveFg != null ? clamp(Number(s.effectiveFg), 0.36, 0.69) : clamp(0.455 + (Number(r.offense ?? 80) - 70) * 0.0038, 0.42, 0.61);
  const ts = s.trueShooting != null ? clamp(Number(s.trueShooting), 0.40, 0.72) : clamp(efg + 0.038, 0.45, 0.67);
  const rawThreePct = s.threePercent != null && (s.threesAttempted ?? 0) >= 0.6
    ? clamp(Number(s.threePercent), 0.18, 0.475)
    : (f.nonshooter ? 0.21 : f.shooter ? 0.372 : 0.318);
  const ftPct = s.freeThrowPercent != null ? clamp(Number(s.freeThrowPercent), 0.42, 0.935) : (f.guard ? 0.81 : f.big ? 0.67 : 0.76);

  // Back-solve plausible rim & mid FG% so combined eFG aligns with real season eFG
  const threeEfg = threeShare * (rawThreePct * 1.5);
  const twoShare = Math.max(0.18, rimShare + midShare);
  const targetTwoFg = clamp((efg - threeEfg) / twoShare, 0.38, 0.68);
  const rimFgPct = clamp(targetTwoFg + 0.115 + (f.big ? 0.025 : 0), 0.49, 0.76);
  const midFgPct = clamp((targetTwoFg * twoShare - rimShare * rimFgPct) / Math.max(0.05, midShare), 0.31, 0.54);

  // Free throw rate (FTA / FGA) grounded in real usage/scoring/rim pressure
  const ftRate = clamp(0.18 + (ppg / 100) + (f.big ? 0.08 : 0.0) + (ts - efg) * 2.1, 0.11, 0.58);
  const tovRate = clamp(tov / Math.max(6, estFga + 0.44 * estFga * ftRate + tov), 0.06, 0.24);
  const astRate = clamp(s.assistRate != null ? Number(s.assistRate) / 100 : (apg / 22), 0.03, 0.52);
  const rebRate = clamp(s.rebRate != null ? Number(s.rebRate) / 100 : (rpg / 56), 0.04, 0.24);
  const orebRate = clamp(rebRate * (f.big ? 0.34 : 0.18), 0.012, 0.14);
  const drebRate = clamp(rebRate * (f.big ? 0.76 : 0.82), 0.06, 0.32);

  return {
    id: player?.id,
    basePlayerKey: player?.basePlayerKey || player?.id,
    name: player?.name || 'Player',
    seasonLabel: player?.seasonLabel || '',
    capCost: Number(player?.capCost ?? 3),
    pos: f.pos,
    height: f.height,
    mpg,
    usg: clamp(f.usg / 100, 0.11, 0.39),
    threeShare,
    rimShare,
    midShare,
    rimFgPct,
    midFgPct,
    threePct: rawThreePct,
    ftRate,
    ftPct,
    tovRate,
    astRate,
    orebRate,
    drebRate,
    stlRate: clamp(spg / 75, 0.005, 0.045),
    blkRate: clamp(bpg / 48, 0.002, 0.085),
    defImpact: clamp((Number(r.defense ?? 76) - 76) / 100, -0.18, 0.22),
    offImpact: clamp((Number(r.offense ?? 80) - 80) / 100, -0.18, 0.22),
    clutchImpact: clamp((Number(r.clutch ?? 76) - 76) / 100, -0.16, 0.22),
    flags: f,
  };
}

// STRICTLY ZERO-OVR smart post-lock defaults (uses public stats, contract cost, continuity, traits ONLY!)
export function computePublicDefaults(starters, bossPreview = null, continuity = {}, { strategy = false } = {}) {
  const list = (starters || []).filter(Boolean);
  if (!list.length) return { primaryId: '', stopperId: '', secondaryId: '', coverage: 'switch' };

  const pub = list.map((player, idx) => {
    const pp = player.statLine?.points ?? 12;
    const ap = player.statLine?.assists ?? 2.5;
    const rp = player.statLine?.rebounds ?? 4.5;
    const traits = Array.isArray(player.traits) ? player.traits : [];
    const cost = Number(player.capCost ?? 3);
    const cont = Number(continuity?.[player.basePlayerKey || player.id] || 0);
    const scoring = strategy ? pp : pp * 1.45 + ap * 0.5 + cost * 1.8;
    const creation = strategy ? pp : ap * 2.4 + pp * 0.45 + (traits.includes('Creation') ? 4 : 0) + cost * 0.6 + cont * 0.25;
    const defense = (traits.includes('Wing defense') ? 10 : 0) + (traits.includes('Rim protection') ? 6 : 0) +
      (['SG', 'SF', 'PF'].includes(player.primaryPos) ? 3.5 : 0) + rp * 0.25 + (player.publicDefense ?? 0) * 0.2;
    return { player, idx, cost, cont, scoring, creation, defense, traits };
  });

  const primary = [...pub].sort((a, b) => b.scoring - a.scoring || b.cost - a.cost || a.idx - b.idx)[0];
  const stopper = [...pub]
    .sort((a, b) => {
      const aPen = a.player.id === primary.player.id ? -3 : 0;
      const bPen = b.player.id === primary.player.id ? -3 : 0;
      return (b.defense + bPen) - (a.defense + aPen) || b.cost - a.cost || a.idx - b.idx;
    })[0];

  // Auto-inferred ②: highest public creation/usage excluding #1 (tie-break: contract cost, then 🔥 Continuity)
  const secondary = [...pub]
    .filter(x => x.player.id !== primary.player.id)
    .sort((a, b) => b.creation - a.creation || b.cost - a.cost || b.cont - a.cont || a.idx - b.idx)[0] || primary;

  // Initial coverage strictly from public traits & opponent public style label / archetype ID
  const hasAnchor = pub.some(x => x.traits.includes('Rim protection'));
  const stopperCount = pub.filter(x => x.traits.includes('Wing defense')).length;
  const style = bossPreview?.styleLabel || '';
  const archId = bossPreview?.archetypeId || style;
  let coverage = 'switch';
  if ((archId === 'paint-bruisers' || style === OPPONENT_STYLE_LABELS['paint-bruisers']) && hasAnchor) coverage = 'drop';
  else if ((archId === 'iso-superteam' || style === OPPONENT_STYLE_LABELS['iso-superteam']) && !hasAnchor) coverage = 'blitz';
  else if ((archId === 'splash-dynasty' || style === OPPONENT_STYLE_LABELS['splash-dynasty']) && stopperCount >= 1) coverage = 'switch';
  else if (hasAnchor && stopperCount === 0) coverage = 'drop';

  return {
    primaryId: primary.player.id,
    stopperId: stopper.player.id,
    secondaryId: secondary.player.id,
    coverage,
  };
}

// Value the second and each later ball-dominant star keeps without Spurs Motion, and how much of the rating lost
// turns into fit penalty. Each later star adds less to the total, so a stacked five can still win an early round.
// Measured: two cost about 4 points a game, three about 9.
const SHARED_BALL_VALUE = [1, 0.78, 0.58];
const CROWDED_SCALE = [0, 0.42, 0.24];
const NO_LEAD_PENALTY = 0.7; // about 1 point a game

function touchesIssue(players, hasSpurs, hasCreator) {
  const stars = players.filter(isOnBall).sort((a, b) => b.ovr - a.ovr);
  if (!stars.length) {
    return { label: 'Needs a primary creator', penalty: hasCreator ? NO_LEAD_PENALTY : 1.1, copy: 'No starter runs the offense, so more possessions end in tough shots.' };
  }
  if (stars.length < 2 || hasSpurs) return null;
  const lost = stars.reduce((sum, p, i) => sum + (p.ovr - 72) * (1 - SHARED_BALL_VALUE[Math.min(i, 2)]) * CROWDED_SCALE[Math.min(i, 2)], 0);
  return { label: 'Crowded touches', penalty: lost, copy: 'Your stars had to share the ball, which slowed the offense.' };
}

// Compute hidden fit combos / traps for simulation & post-run autopsy (never shown live during draft!)
export function evaluateV3Fit(players, { coaches = [], systems = [], strategy = false } = {}) {
  const profiles = (players || []).map(classifyDynastyProfile);
  const counts = {
    shooter: profiles.filter(p => p.shooter).length,
    eliteSpacer: profiles.filter(p => p.eliteSpacer).length,
    nonshooter: profiles.filter(p => p.nonshooter).length,
    anchor: profiles.filter(p => p.anchor).length,
    floorGeneral: profiles.filter(p => p.floorGeneral).length,
    creator: profiles.filter(p => p.creator).length,
    shortRollBig: profiles.filter(p => p.shortRollBig).length,
    stopper: profiles.filter(p => p.stopper).length,
    glass: profiles.filter(p => p.glass).length,
    usage: profiles.filter(p => p.usage).length,
    big: profiles.filter(p => p.big).length,
    pureCenter: profiles.filter(p => p.pureCenter).length,
    glue: profiles.filter(p => p.glue).length,
    guard: profiles.filter(p => p.guard).length,
    wing: profiles.filter(p => p.wing).length,
    closer: profiles.filter(p => p.closer).length,
  };

  const hasMotion = coaches.includes('motion-read');
  const hasSpurs = systems.includes('spurs-motion');
  const hasHelioSys = systems.includes('heliocentric-iso');
  const starsFivePlus = (players || []).filter(p => draftPrice(p) >= 5).length;
  const cheapOneToThree = (players || []).filter(p => draftPrice(p) <= 3).length;
  const helioSysActive = hasHelioSys && starsFivePlus === 1 && cheapOneToThree === (players || []).length - 1;

  const issues = [];
  const touches = strategy ? touchesIssue(players || [], hasSpurs, counts.creator > 0) : null;
  if (touches) issues.push(touches);
  if (!strategy && counts.usage >= 3 && !helioSysActive && !hasSpurs) {
    const mult = hasMotion ? 0.5 : 1;
    issues.push({ label: 'Usage Clash', penalty: 1.5 * mult, copy: 'Too many high-usage scorers fighting for one ball.' });
  }
  if (counts.nonshooter >= 2) {
    issues.push({ label: 'Clogged Paint', penalty: 1.15, copy: 'Two non-shooters let help defenders crowd the rim.' });
  }
  if (!counts.anchor) {
    issues.push({ label: 'No Rim Anchor', penalty: 1.15, copy: 'No true shot-blocker protecting the paint.' });
  }
  if (!counts.creator && touches?.label !== 'Needs a primary creator') {
    issues.push({ label: 'No Floor General', penalty: 1.1, copy: 'Nobody sets up easy half-court looks for teammates.' });
  }

  const combos = [];
  if (counts.shooter >= 4) combos.push('5-Out Spacing');
  if (counts.stopper >= 2) combos.push('Wing Clamps');
  if (counts.anchor >= 1 && counts.shooter >= 3) combos.push('Inside-Out Duo');
  if (counts.creator >= 2) combos.push('Playmaking Hub');

  const style = counts.shooter >= 4 ? 'Five-Out'
    : counts.big >= 3 ? 'Three Bigs'
    : counts.stopper >= 3 ? 'Wing Clamps'
    : counts.anchor >= 1 && counts.shooter >= 3 ? 'Inside-Out'
    : counts.creator >= 3 ? 'Playmaking Committee'
    : counts.glass >= 3 ? 'Glass Cleaners'
    : starsFivePlus >= 2 ? 'Stars & Scrubs'
    : counts.creator >= 2 && counts.glue >= 1 ? 'Two Creators'
    : counts.guard >= 3 ? 'Guard First'
    : 'Balanced Five';

  return { profiles, counts, issues, combos, style, helioSysActive };
}
