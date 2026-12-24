// Shared NBA Draft Game Engine: Roster Schemas, Slot Fit & OOP Penalties,
// Team Ratings, Draft Awards, and Matchup/Tournament Simulator.

import { getPlayerInjuryRisk } from './players.js';

const POS_INDEX = { PG: 0, SG: 1, SF: 2, PF: 3, C: 4 };

export function getRosterSlots(rosterSize = 5, positionMode = 'strict') {
  const starters =
    positionMode === 'flex'
      ? ['G', 'G', 'F', 'F', 'C']
      : ['PG', 'SG', 'SF', 'PF', 'C'];

  if (Number(rosterSize) === 7) {
    return [...starters, '6TH', 'BN'];
  }
  return starters;
}

export function getDefaultMinutes(rosterSize = 5) {
  return Number(rosterSize) === 7 ? [38, 38, 38, 36, 36, 32, 22] : [42, 42, 42, 42, 42];
}

export function normalizeMinutesArray(rawMinutes, rosterSize = 5) {
  const count = Number(rosterSize) === 7 ? 7 : 5;
  const defaults = getDefaultMinutes(count);
  const clamped = defaults.map((def, i) => {
    const val = rawMinutes?.[i];
    if (val === undefined || val === null || Number.isNaN(Number(val))) return def;
    const lo = count === 7 ? 0 : 24;
    return Math.max(lo, Math.min(48, Math.round(Number(val))));
  });
  if (count === 7) {
    let total = clamped.reduce((s, v) => s + v, 0);
    // Normalize softly to 240 total minutes across 7-man rotation
    if (total === 0) return [...defaults];
    let guard = 0;
    while (total !== 240 && guard < 300) {
      guard += 1;
      const diff = 240 - total;
      const step = diff > 0 ? 1 : -1;
      let changed = false;
      for (let i = 0; i < count && total !== 240; i++) {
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
    isBench: slotType === '6TH' || slotType === 'BN',
    minutes: defaults[index] ?? 36,
    pick: null, // { pickId, player, pricePaid, revealed, clueShown, source, oopPenalty }
  }));
}

export function evaluateSlotFit(player, slotType, oopPenaltyEnabled = true) {
  if (!player) {
    return { fit: 'empty', penalty: 0, label: 'Empty' };
  }
  // Bench spots accept any position with zero penalty
  if (slotType === '6TH' || slotType === 'BN') {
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
    return { fit: minDist === 1 ? 'stretch' : 'oop', penalty: pen, label: minDist === 1 ? 'Stretch G' : 'OOP' };
  }
  if (slotType === 'F') {
    if (eligible.includes('SF') || eligible.includes('PF')) {
      return { fit: 'natural', penalty: 0, label: 'Natural F' };
    }
    const minDist = Math.min(...eligible.map((pos) => Math.min(Math.abs(POS_INDEX[pos] - 2), Math.abs(POS_INDEX[pos] - 3))));
    const pen = oopPenaltyEnabled ? (minDist === 1 ? -1 : -3) : 0;
    return { fit: minDist === 1 ? 'stretch' : 'oop', penalty: pen, label: minDist === 1 ? 'Stretch F' : 'OOP' };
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
    label: minDist === 1 ? 'Off-Pos' : 'Heavy OOP',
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

// Exact optimal assignment of revealed picks to roster slots to maximize team rating & eliminate OOP penalties.
export function optimizeRosterPositions(roster, oopPenaltyEnabled = true) {
  const filledPicks = roster.filter((s) => s.pick && s.pick.player && s.pick.revealed !== false).map((s) => s.pick);
  const hasUnrevealed = roster.some((s) => s.pick && s.pick.revealed === false);
  if (filledPicks.length < 2 || hasUnrevealed) {
    return roster.map((s) => ({ ...s }));
  }

  const slotCount = roster.length;
  const pickCount = filledPicks.length;
  const items = [...filledPicks];
  while (items.length < slotCount) items.push(null);

  let bestScore = -Infinity;
  let bestPerm = items.slice();

  const starterIndices = [];
  const benchIndices = [];
  let sixthIdx = -1;
  for (let i = 0; i < slotCount; i++) {
    if (roster[i].isBench) {
      benchIndices.push(i);
      if (roster[i].slotType === '6TH') sixthIdx = i;
    } else {
      starterIndices.push(i);
    }
  }

  const used = new Array(slotCount).fill(false);
  const current = new Array(slotCount);
  const candidateSlots = roster.map((s) => ({ ...s, pick: null }));

  function evaluateCurrent() {
    let emptyStarters = 0;
    let filledBench = 0;
    for (let i = 0; i < starterIndices.length; i++) {
      if (!current[starterIndices[i]]) emptyStarters += 1;
    }
    for (let i = 0; i < benchIndices.length; i++) {
      if (current[benchIndices[i]]) filledBench += 1;
    }
    if (emptyStarters > 0 && filledBench > 0) return;

    for (let i = 0; i < slotCount; i++) {
      candidateSlots[i].pick = current[i];
    }
    const m = calculateTeamMetrics(candidateSlots, oopPenaltyEnabled);
    const sixthManOvr = sixthIdx !== -1 && current[sixthIdx]?.player ? current[sixthIdx].player.ovr : 0;
    const score = m.teamOvr * 100 - m.oopCount * 5 + m.starterOvr * 0.5 + sixthManOvr * 0.02;
    if (score > bestScore) {
      bestScore = score;
      bestPerm = current.slice();
    }
  }

  function dfs(pos) {
    if (pos === slotCount) {
      evaluateCurrent();
      return;
    }
    let triedNull = false;
    for (let i = 0; i < slotCount; i++) {
      if (used[i]) continue;
      if (items[i] === null) {
        if (triedNull) continue;
        triedNull = true;
      }
      used[i] = true;
      current[pos] = items[i];
      dfs(pos + 1);
      used[i] = false;
    }
  }

  if (pickCount <= 7 && slotCount <= 7) {
    dfs(0);
  }

  return roster.map((slot, idx) => ({
    ...slot,
    pick: bestPerm[idx] || null,
  }));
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

export function calculateTeamMetrics(roster, oopPenaltyEnabled = true) {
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
    };
  }

  const defaultMins = getDefaultMinutes(roster.length);
  const slotMinutes = (s) => {
    const raw = s.minutes;
    const def = defaultMins[s.slotIndex] ?? (s.isBench ? 26 : 38);
    if (raw === undefined || raw === null || Number.isNaN(Number(raw))) return def;
    return Math.max(0, Math.min(48, Number(raw)));
  };
  const fatiguePenalty = (mins) => (mins > 42 ? Number(((mins - 42) * 0.4).toFixed(2)) : 0);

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

  // Small chemistry bump for balanced playmaking + defense
  const chemistry = Math.min(99, Math.max(60, Math.round(
    (playmaking * 0.35 + defense * 0.35 + (oopCount === 0 ? 100 : Math.max(65, 92 - oopCount * 8)) * 0.30)
  )));

  let rawTeamOvr;
  let benchBonus = 0;
  if (benchSlots.length > 0 && allMinSum > 0) {
    // Minute-weighted rotation OVR directly reflects playoff minutes allocation!
    rawTeamOvr = allDetails.reduce((a, x) => a + x.effOvr * x.mins, 0) / allMinSum;
    benchBonus = filledBench.length > 0 ? Number(((benchOvr - 80) * (benchMinSum / Math.max(1, allMinSum)) * 0.5).toFixed(2)) : 0;
  } else {
    // 5-man rotation: if starters are rested below 200 total min, blend mild replacement impact (76 OVR)
    rawTeamOvr = starterOvr;
    if (filledStarters.length === 5 && starterMinSum < 200) {
      const repWeight = (200 - starterMinSum) / 240;
      rawTeamOvr = starterOvr * (1 - repWeight) + 76 * repWeight;
    }
  }
  rawTeamOvr += (chemistry - 82) * 0.05;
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
  };
}

export function gradePickValue(player, pricePaid) {
  if (!player) return { tag: 'UNKNOWN', tone: 'slate', score: 0 };
  // Expected rough value in a $20/5-slot auction
  const expectedPrice =
    player.ovr >= 96 ? 10 :
    player.ovr >= 93 ? 7 :
    player.ovr >= 90 ? 5 :
    player.ovr >= 86 ? 3 :
    player.ovr >= 82 ? 2 : 1;

  const diff = expectedPrice - pricePaid;
  if (player.tier === 'C' && pricePaid >= 4) {
    return { tag: 'TRAP PICK!', tone: 'red', score: diff };
  }
  if (diff >= 3 || (player.tier === 'S' && pricePaid <= 3)) {
    return { tag: 'ALL-TIME STEAL', tone: 'emerald', score: diff };
  }
  if (diff >= 1) {
    return { tag: 'STEAL', tone: 'emerald', score: diff };
  }
  if (diff <= -4) {
    return { tag: 'MASSIVE OVERPAY', tone: 'red', score: diff };
  }
  if (diff <= -2) {
    return { tag: 'OVERPAY', tone: 'amber', score: diff };
  }
  return { tag: 'FAIR VALUE', tone: 'blue', score: diff };
}

export function computeDraftAwards(managers, oopPenaltyEnabled = true, showRatings = true) {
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

  if (bestSteal) {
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
  if (worstOverpay) {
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
      detail: showRatings ? `${topStar.player.ovr} OVR • $${topStar.pricePaid}` : `Franchise Cornerstone • $${topStar.pricePaid}`,
      tone: 'blue',
    });
  }

  return awards;
}

function randRange(min, max) {
  return min + Math.random() * (max - min);
}

function pickSeriesMvp(roster) {
  const filled = roster.filter((s) => s.pick?.player).map((s) => s.pick.player);
  if (filled.length === 0) return null;
  const sorted = [...filled].sort((a, b) => (b.ovr + b.ratings.clutch * 0.2) - (a.ovr + a.ratings.clutch * 0.2));
  const mvp = sorted[0];
  const ppg = (mvp.stats.ppg * randRange(0.95, 1.18)).toFixed(1);
  const rpg = (mvp.stats.rpg * randRange(0.92, 1.15)).toFixed(1);
  const apg = (mvp.stats.apg * randRange(0.92, 1.15)).toFixed(1);
  return {
    playerId: mvp.id,
    name: mvp.name,
    nbaId: mvp.nbaId,
    teamColor: mvp.teamColor,
    jersey: mvp.jersey,
    statLine: `${ppg} PPG • ${rpg} RPG • ${apg} APG`,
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

function buildPlayByPlay(teamA, teamB, finalA, finalB, overtime, gameNum, gameInjuries = []) {
  const getPlayers = (team, benchOnly = false) => {
    const slots = team.roster.filter((s) => s.pick?.player && (benchOnly ? s.isBench : !s.isBench));
    const list = slots.map((s) => s.pick.player);
    return list.length > 0 ? list : team.roster.filter((s) => s.pick?.player).map((s) => s.pick.player);
  };

  const startersA = getPlayers(teamA, false);
  const startersB = getPlayers(teamB, false);
  const benchA = getPlayers(teamA, true);
  const benchB = getPlayers(teamB, true);

  // Target ~18 scoring plays across Q1-Q4 (+ OT if overtime) that end EXACTLY at finalA / finalB
  const quarters = overtime
    ? [
        { q: 'Q1', count: 4, startSec: 690, endSec: 60 },
        { q: 'Q2', count: 4, startSec: 660, endSec: 45 },
        { q: 'Q3', count: 4, startSec: 675, endSec: 50 },
        { q: 'Q4', count: 4, startSec: 640, endSec: 32 },
        { q: 'OT', count: 3, startSec: 260, endSec: 4 },
      ]
    : [
        { q: 'Q1', count: 4, startSec: 695, endSec: 65 },
        { q: 'Q2', count: 4, startSec: 665, endSec: 45 },
        { q: 'Q3', count: 4, startSec: 675, endSec: 55 },
        { q: 'Q4', count: 5, startSec: 645, endSec: 3 },
      ];

  const totalSteps = quarters.reduce((sum, x) => sum + x.count, 0);
  const plays = [];
  let curA = 0;
  let curB = 0;

  const scoringLines = {
    three: [
      (n) => `${n} pulls up from deep and DRILLS the triple!`,
      (n) => `${n} buries a step-back 3 right in the defender's face!`,
      (n) => `Corner three by ${n} — SPLASH!`,
    ],
    dunk: [
      (n) => `${n} explodes down the lane for a THUNDEROUS slam!`,
      (n) => `Alley-oop finish by ${n} — arena erupts!`,
      (n) => `${n} attacks the rim and throws it down with two hands!`,
    ],
    midrange: [
      (n) => `${n} hits a silky fadeaway jumper from the elbow.`,
      (n) => `Smooth pull-up two by ${n}.`,
      (n) => `${n} works the post and spins home a baby hook.`,
    ],
    bench: [
      (n) => `Off the bench, ${n} sparks the run with a quick bucket!`,
      (n) => `${n} brings instant bench energy and knocks it down!`,
    ],
    clutch: [
      (n) => `CLUTCH! ${n} stays ice cold and delivers in crunch time!`,
      (n) => `MASSIVE bucket by ${n} with the crowd on its feet!`,
    ],
  };

  let stepIndex = 0;
  for (const seg of quarters) {
    for (let i = 0; i < seg.count; i++) {
      stepIndex += 1;
      const progress = stepIndex / totalSteps;
      const isLast = stepIndex === totalSteps;
      const isLate = seg.q === 'Q4' || seg.q === 'OT';
      const isBenchWindow = seg.q === 'Q2' || seg.q === 'Q3';

      const targetA = isLast ? finalA : Math.round(finalA * Math.min(1, progress + randRange(-0.07, 0.06)));
      const targetB = isLast ? finalB : Math.round(finalB * Math.min(1, progress + randRange(-0.07, 0.06)));

      let addA = Math.max(0, targetA - curA);
      let addB = Math.max(0, targetB - curB);

      // Avoid dead 0-0 moments on early steps
      if (!isLast && addA === 0 && addB === 0) {
        if (finalA >= finalB) addA = Math.min(2, finalA - curA);
        else addB = Math.min(2, finalB - curB);
      }

      curA = Math.min(finalA, curA + addA);
      curB = Math.min(finalB, curB + addB);

      // Pick the team that gained more on this moment to spotlight
      const spotlightA = addA > addB ? true : addB > addA ? false : Math.random() < 0.5;
      const team = spotlightA ? teamA : teamB;
      const gained = spotlightA ? addA : addB;
      const useBench = isBenchWindow && (spotlightA ? benchA.length > 0 : benchB.length > 0) && Math.random() < 0.45;
      const pool = useBench
        ? (spotlightA ? benchA : benchB)
        : (spotlightA ? startersA : startersB);
      const actor = pickFromPool(pool, team);

      const type = isLate
        ? 'clutch'
        : useBench
        ? 'bench-spark'
        : gained >= 8
        ? 'three'
        : Math.random() < 0.35
        ? 'dunk'
        : Math.random() < 0.65
        ? 'three'
        : 'midrange';

      const bank =
        type === 'clutch'
          ? scoringLines.clutch
          : type === 'bench-spark'
          ? scoringLines.bench
          : type === 'dunk'
          ? scoringLines.dunk
          : type === 'three'
          ? scoringLines.three
          : scoringLines.midrange;

      const line = bank[Math.floor(Math.random() * bank.length)](actor.name);
      const runSummary =
        addA > 0 && addB > 0
          ? ` (+${addA} ${teamA.name} / +${addB} ${teamB.name})`
          : '';

      const clockFrac = seg.count === 1 ? 0 : i / (seg.count - 1);
      const sec = Math.round(seg.startSec - (seg.startSec - seg.endSec) * clockFrac);

      plays.push({
        id: `g${gameNum}_p${stepIndex}`,
        quarter: seg.q,
        clock: isLast ? '0:00' : formatClock(sec),
        teamId: team.id,
        teamName: team.name,
        playerName: actor.name,
        playerNbaId: actor.nbaId ?? null,
        teamColor: actor.teamColor || '#F59E0B',
        jersey: actor.jersey || '0',
        type: isLast ? 'buzzer' : type,
        points: gained,
        text: isLast
          ? `FINAL BUZZER! ${line} ${teamA.name} ${curA}, ${teamB.name} ${curB}.`
          : `${line}${runSummary}`,
        scoreA: curA,
        scoreB: curB,
      });
    }
  }

  // Inject mid-game injury alerts cleanly into their matching quarter without disturbing the final score
  if (Array.isArray(gameInjuries) && gameInjuries.length > 0) {
    for (const inj of gameInjuries) {
      const insertIdx = plays.findIndex((p) => p.quarter === inj.quarter && p.type !== 'buzzer');
      const at = insertIdx >= 0 ? Math.min(plays.length - 1, insertIdx + 1) : Math.max(0, plays.length - 2);
      const refPlay = plays[Math.max(0, at - 1)] || { scoreA: 0, scoreB: 0 };
      const injClock = inj.quarter === 'Q1' ? '5:42' : inj.quarter === 'Q2' ? '4:18' : inj.quarter === 'Q3' ? '3:51' : '6:12';
      plays.splice(at, 0, {
        id: inj.id,
        quarter: inj.quarter,
        clock: injClock,
        teamId: inj.teamId,
        teamName: inj.teamName,
        playerName: inj.playerName,
        playerNbaId: inj.nbaId ?? null,
        teamColor: inj.teamColor || '#F43F5E',
        jersey: inj.jersey || '0',
        type: 'injury',
        points: 0,
        text: `INJURY ALERT: ${inj.playerName} heads to the locker room (${inj.bodyPart}) — ${inj.statusText}.`,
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

function prepareGameTeamWithInjuries(team, injuryState, gameNum, oopPenaltyEnabled, injuriesEnabled) {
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
          item.scheduledMin >= 46 ? 1.75 :
          item.scheduledMin >= 43 ? 1.4 :
          item.scheduledMin <= 28 ? 0.75 : 1.0;
        const chance = baseChance * loadMult;
        if (Math.random() < chance) {
          triggered = { item, risk };
          break; // Max 1 new injury per team per game
        }
      }

      if (triggered) {
        const { item, risk } = triggered;
        const qInfo = INJURY_QUARTER_FRACS[Math.floor(Math.random() * INJURY_QUARTER_FRACS.length)];
        const bodyPart = INJURY_BODY_PARTS[Math.floor(Math.random() * INJURY_BODY_PARTS.length)];
        const exitMin = Math.max(2, Math.min(item.scheduledMin, Math.round(item.scheduledMin * qInfo.frac)));
        const r = Math.random();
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
          id: `g${gameNum}_inj_${item.p.id}_${Math.random().toString(36).slice(2, 6)}`,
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

function generateTeamBoxScore(team, targetScore) {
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
    return { slot, p, min, roleMult, weight: scoreWeight * randRange(0.82, 1.22) };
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
    const reb = Math.max(0, Math.round((p.stats?.rpg ?? 4) * item.roleMult * randRange(0.65, 1.35)));
    const ast = Math.max(0, Math.round((p.stats?.apg ?? 2.5) * item.roleMult * randRange(0.6, 1.4)));
    const stl = Math.max(0, Math.round(((p.ratings?.defense ?? 75) / 85) * item.roleMult * randRange(0, 2.4)));
    const blk = Math.max(
      0,
      Math.round((p.primaryPos === 'C' || p.primaryPos === 'PF' ? 1.4 : 0.45) * ((p.ratings?.defense ?? 75) / 80) * item.roleMult * randRange(0, 2.1))
    );
    const tpm = p.primaryPos === 'C' && p.id !== 'nikola-jokic' && p.id !== 'karl-anthony-towns' && p.id !== 'brook-lopez'
      ? Math.min(Math.floor(pts / 3), Math.round(randRange(0, 1)))
      : Math.max(0, Math.min(Math.floor(pts / 3), Math.round(((p.ratings?.offense ?? 80) / 30) * item.roleMult * randRange(0.2, 2.1))));
    const tpa = Math.max(tpm, tpm + Math.round(randRange(0, 4)));
    const twoPts = Math.max(0, pts - tpm * 3);
    const fts = Math.min(twoPts, Math.round(randRange(0, Math.min(8, Math.floor(twoPts * 0.35)))));
    const twoMade = Math.floor((twoPts - fts) / 2);
    const fgm = tpm + twoMade;
    const fga = Math.max(fgm + (tpa - tpm), fgm + Math.round(randRange(2, 9)));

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
      if (top.tpm * 3 > top.pts) {
        top.tpm = Math.floor(top.pts / 3);
      }
      if (top.fgm < top.tpm) {
        top.fgm = top.tpm;
      }
      if (top.fgm * 2 + top.tpm > top.pts) {
        const maxTwoMade = Math.max(0, Math.floor((top.pts - top.tpm * 3) / 2));
        top.fgm = top.tpm + maxTwoMade;
      }
      top.tpa = Math.max(top.tpm, top.tpa);
      top.fga = Math.max(top.fgm + (top.tpa - top.tpm), top.fga);
    }
  }

  return rows.sort((a, b) => b.min - a.min || b.pts - a.pts);
}

function simulateSingleGame(teamA, teamB, gameNum, { oopPenaltyEnabled = true, injuriesEnabled = false, injuryStateA = null, injuryStateB = null } = {}) {
  const prepA = prepareGameTeamWithInjuries(teamA, injuryStateA, gameNum, oopPenaltyEnabled, injuriesEnabled);
  const prepB = prepareGameTeamWithInjuries(teamB, injuryStateB, gameNum, oopPenaltyEnabled, injuriesEnabled);
  const effA = prepA.effectiveTeam;
  const effB = prepB.effectiveTeam;
  const gameInjuries = [...prepA.injuries, ...prepB.injuries];

  const ratingA = effA.metrics.teamOvr;
  const ratingB = effB.metrics.teamOvr;
  const diff = ratingA - ratingB;

  const baseA = 108 + (effA.metrics.offense - 84) * 0.55 - (effB.metrics.defense - 82) * 0.32 + diff * 0.7;
  const baseB = 108 + (effB.metrics.offense - 84) * 0.55 - (effA.metrics.defense - 82) * 0.32 - diff * 0.7;

  // Clutch edge for close games
  let scoreA = Math.round(baseA + randRange(-11, 11));
  let scoreB = Math.round(baseB + randRange(-11, 11));

  let overtime = false;
  if (scoreA === scoreB) {
    overtime = true;
    const clutchEdge = (effA.metrics.clutch - effB.metrics.clutch) * 0.25 + randRange(-5, 5);
    if (clutchEdge >= 0) scoreA += Math.round(randRange(2, 7));
    else scoreB += Math.round(randRange(2, 7));
  }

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

  const plays = buildPlayByPlay(effA, effB, scoreA, scoreB, overtime, gameNum, gameInjuries);
  const boxScoreA = generateTeamBoxScore(effA, scoreA);
  const boxScoreB = generateTeamBoxScore(effB, scoreB);
  const winnerBox = winnerId === effA.id ? boxScoreA : boxScoreB;
  const topWinner = winnerBox[0] || null;
  const gameMvp = topWinner
    ? {
        name: topWinner.name,
        teamName: winnerName,
        pts: topWinner.pts,
        reb: topWinner.reb,
        ast: topWinner.ast,
      }
    : null;

  return { game: gameNum, scoreA, scoreB, winnerId, overtime, note, plays, gameMvp, boxScoreA, boxScoreB, injuries: gameInjuries };
}

function getSeriesFormatLabel(bestOf) {
  if (bestOf === 1) return 'Single Game';
  return `Best of ${bestOf}`;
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
  let g = 1;
  while (winsA < winsNeeded && winsB < winsNeeded && g <= validBestOf) {
    const res = simulateSingleGame(teamA, teamB, g, {
      oopPenaltyEnabled,
      injuriesEnabled,
      injuryStateA,
      injuryStateB,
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

  return {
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
    mvp: pickSeriesMvp(winner.roster),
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
    metrics: calculateTeamMetrics(m.roster, oopPenaltyEnabled),
  }));

  const awards = computeDraftAwards(managers, oopPenaltyEnabled);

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
      const gm = simulateSingleGame(teams[i], teams[j], gameCounter++, { oopPenaltyEnabled, injuriesEnabled });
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
