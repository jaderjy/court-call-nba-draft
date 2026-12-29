// 10,000-Seed 3-Bot Parallel Monte Carlo Soak Test for HoopDuel $15 Dynasty v2
// Usage: node scripts/soak-dynasty.mjs [--seeds=10000]

import os from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import {
  BOSS_ARCHETYPES,
  BOSS_TARGET_OVR,
  CLUTCH_CALLS,
  DYNASTY_PERKS,
  MAX_CAP_LIMIT,
  MAX_HELD_PERKS,
  MAX_MOMENTUM,
  MID_SERIES_ADJUSTMENTS,
  buildDynastyV2Boss,
  buildOffseasonOffers,
  createSeededRng,
  evaluateDynastyMatchup,
  evaluatePerkCondition,
  flattenBoardPlayers,
  getCapRewardForWin,
  getDailyHouseRule,
  getDynastyBoard,
  getDynastyPlayerById,
  getMaxContinuityStacks,
  getStartingCapForRule,
  optimizeDynastySlots,
  simulateSeriesBeat1,
  simulateSeriesBeat2,
  simulateSeriesBeat3,
  updateContinuityAfterRound,
} from '../shared/dynastyEngine.js';
import { getPlayerArchetype, getPlayerBallProfile } from '../shared/gameEngine.js';

const MAX_ROUND = 16;

function dateKeyForSeed(idx) {
  const base = Date.UTC(2026, 0, 1 + idx);
  return new Date(base).toISOString().slice(0, 10);
}

function naivePlayerScore(p) {
  return p.ovr ?? 80;
}

function pickLineupForBot({ botType, poolPlayers, cap, boss, perks, scheme, continuityMap, momentum, houseRuleId, prevIds }) {
  const sorted = [...poolPlayers].sort((a, b) => (b.ovr ?? 80) - (a.ovr ?? 80));
  const byPrice = { 5: [], 4: [], 3: [], 2: [], 1: [] };
  for (const p of sorted) {
    const c = Math.max(1, Math.min(5, p.capCost || 1));
    byPrice[c].push(p);
  }
  const topPerPrice = (cost, k) => byPrice[cost].slice(0, k);

  if (botType === 'naive') {
    let best = null;
    let bestVal = -Infinity;
    const cands = [5, 4, 3, 2, 1].flatMap((c) => topPerPrice(c, 3));
    const n = cands.length;
    const picked = [];
    const dfs = (start, spent) => {
      if (picked.length === 5) {
        const val = picked.reduce((s, p) => s + naivePlayerScore(p), 0);
        if (val > bestVal) { bestVal = val; best = picked.slice(); }
        return;
      }
      const need = 5 - picked.length;
      if (start + need > n) return;
      for (let i = start; i < n; i++) {
        const p = cands[i];
        const nextSpent = spent + (p.capCost || 1);
        if (nextSpent + (need - 1) > cap) continue;
        if (picked.reduce((s, x) => s + x.ovr, 0) + p.ovr + (need - 1) * 99 <= bestVal) continue;
        picked.push(p);
        dfs(i + 1, nextSpent);
        picked.pop();
      }
    };
    dfs(0, 0);
    return optimizeDynastySlots(best || sorted.slice(0, 5), {
      draftWireTier: perks.find((p) => p.id === 'draft-wire')?.tier || 0,
    });
  }

  const draftWireTier = perks.find((p) => p.id === 'draft-wire')?.tier || 0;
  const maxPerCost = botType === 'elite' ? 4 : 3;
  const scoreForPool = (p) => {
    let s = (p.ovr ?? 80) * 1.0;
    if (botType === 'elite') {
      const { tags } = getPlayerArchetype(p);
      const ball = getPlayerBallProfile(p);
      if (tags.isSpacer) s += 1.8;
      if (tags.isRimProtector) s += 2.2;
      if (tags.isWingStopper) s += 1.6;
      if (tags.isPlaymaker) s += 1.5;
      if (ball.usageTier === 'low-usage') s += 1.4;
      if (continuityMap[p.id]) s += continuityMap[p.id] * 1.2;
    } else if (botType === 'smart') {
      const { tags } = getPlayerArchetype(p);
      if (tags.isSpacer) s += 1.0;
      if (tags.isRimProtector) s += 1.3;
      if (tags.isPlaymaker) s += 1.1;
      if (prevIds && prevIds.has(p.id)) s += 0.4;
    }
    return s;
  };

  const candSet = new Set();
  const cands = [];
  for (const c of [5, 4, 3, 2, 1]) {
    const ordered = [...byPrice[c]].sort((a, b) => scoreForPool(b) - scoreForPool(a));
    for (const p of ordered.slice(0, maxPerCost)) {
      if (!candSet.has(p.id)) {
        candSet.add(p.id);
        cands.push(p);
      }
    }
  }
  for (const p of sorted) {
    if (continuityMap[p.id] > 0 && !candSet.has(p.id)) {
      candSet.add(p.id);
      cands.push(p);
    }
  }

  const dummyBoss = { archetypeId: 'none', squad: [], metrics: { teamOvr: 85, defense: 85, rebounding: 85, offense: 85, clutch: 85 }, boost: 0 };
  const evalSlots = (five) => {
    const slotted = optimizeDynastySlots(five, { draftWireTier });
    if (botType === 'smart') {
      const ev = evaluateDynastyMatchup({
        slottedPlayers: slotted,
        boss: dummyBoss,
        perks,
        scheme,
        continuityMap,
        momentum,
        houseRuleId: 'none',
        gameNumber: 1,
      });
      return { slotted, val: ev.userOvr - (ev.bossOvr - 85) };
    }
    const ev = evaluateDynastyMatchup({
      slottedPlayers: slotted,
      boss,
      perks,
      scheme,
      continuityMap,
      momentum,
      houseRuleId,
      gameNumber: 3,
    });
    return { slotted, val: ev.userOvr - ev.bossOvr };
  };

  const templates = botType === 'elite'
    ? [[5, 4, 3, 2, 1], [5, 5, 3, 1, 1]]
    : [[5, 4, 3, 2, 1]];

  let bestSlots = null;
  let bestVal = -Infinity;

  const tryInitial = (five) => {
    if (five.length !== 5) return;
    if (five.reduce((s, p) => s + (p.capCost || 1), 0) > cap) return;
    let cur = five.slice();
    let curRes = evalSlots(cur);
    let improved = true;
    let passes = 0;
    const maxPasses = botType === 'elite' ? 2 : 1;
    while (improved && passes < maxPasses) {
      improved = false;
      passes += 1;
      for (let i = 0; i < 5; i++) {
        const curSet = new Set(cur.map((x) => x.id));
        const spentWithout = cur.reduce((s, x, idx) => (idx === i ? s : s + (x.capCost || 1)), 0);
        for (const p of cands) {
          if (curSet.has(p.id)) continue;
          if (spentWithout + (p.capCost || 1) > cap) continue;
          const next = cur.slice();
          next[i] = p;
          const res = evalSlots(next);
          if (res.val > curRes.val + 0.05) {
            cur = next;
            curRes = res;
            improved = true;
          }
        }
      }
    }
    if (curRes.val > bestVal) {
      bestVal = curRes.val;
      bestSlots = curRes.slotted;
    }
  };

  const candsByCost = (c) => cands.filter((p) => (p.capCost || 1) === c);
  for (const tpl of templates) {
    if (tpl.reduce((a, b) => a + b, 0) > cap) continue;
    const chosen = [];
    const used = new Set();
    for (const c of tpl) {
      const p = candsByCost(c).find((x) => !used.has(x.id)) || cands.find((x) => !used.has(x.id) && (x.capCost || 1) <= c);
      if (p) { chosen.push(p); used.add(p.id); }
    }
    if (chosen.length === 5) tryInitial(chosen);
  }
  const greedy = [];
  const usedG = new Set();
  let rem = cap;
  for (let slot = 0; slot < 5; slot++) {
    const leftSlots = 4 - slot;
    const maxC = rem - leftSlots;
    const pick = cands.find((p) => !usedG.has(p.id) && (p.capCost || 1) <= maxC);
    if (pick) { greedy.push(pick); usedG.add(pick.id); rem -= (pick.capCost || 1); }
  }
  if (greedy.length === 5) tryInitial(greedy);

  if (!bestSlots) {
    const cheap = [...poolPlayers].sort((a, b) => (a.capCost || 1) - (b.capCost || 1)).slice(0, 5);
    return optimizeDynastySlots(cheap, { draftWireTier });
  }
  return bestSlots;
}

function chooseAdjustment({ botType, boss, slottedPlayers, perks, scheme, continuityMap, momentum, houseRuleId, userWins, rng }) {
  if (botType === 'naive') {
    return MID_SERIES_ADJUSTMENTS[Math.floor(rng() * MID_SERIES_ADJUSTMENTS.length)].id;
  }
  if (botType === 'smart') {
    if (userWins === 2) return 'stay-course';
    // Smart reads basic scouting: 50% chance to hit the boss's archetype weakness, else safe non-blunder
    const counterMap = {
      'paint-bruisers': 'push-pace',
      'splash-dynasty': 'chase-off-arc',
      'iso-superteam': 'double-star',
      'lockdown-factory': 'push-pace',
      'small-ball-chaos': 'crash-glass',
    };
    if (rng() < 0.25 && counterMap[boss.archetypeId]) return counterMap[boss.archetypeId];
    const good = MID_SERIES_ADJUSTMENTS.filter((a) => {
      if (boss.archetypeId === 'splash-dynasty' && (a.id === 'double-star' || a.id === 'push-pace')) return false;
      if (boss.archetypeId === 'paint-bruisers' && a.id === 'chase-off-arc') return false;
      return true;
    });
    return good[Math.floor(rng() * good.length)].id;
  }
  let bestId = 'stay-course';
  let bestVal = -Infinity;
  for (const adj of MID_SERIES_ADJUSTMENTS) {
    const ev = evaluateDynastyMatchup({
      slottedPlayers, boss, perks, scheme, continuityMap, momentum, houseRuleId, adjustment: adj.id, gameNumber: 4,
    });
    const val = ev.userOvr - ev.bossOvr;
    if (val > bestVal) { bestVal = val; bestId = adj.id; }
  }
  return bestId;
}

function chooseClutchCall({ botType, boss, slottedPlayers, perks, scheme, continuityMap, momentum, houseRuleId, adjustment, rng }) {
  if (botType === 'naive') {
    return CLUTCH_CALLS[Math.floor(rng() * CLUTCH_CALLS.length)].id;
  }
  let bestId = 'trust-system';
  let bestVal = -Infinity;
  for (const c of CLUTCH_CALLS) {
    const ev = evaluateDynastyMatchup({
      slottedPlayers, boss, perks, scheme, continuityMap, momentum, houseRuleId, adjustment, clutchCall: c.id, gameNumber: 7,
    });
    const val = ev.userOvr - ev.bossOvr;
    if (val > bestVal) { bestVal = val; bestId = c.id; }
  }
  if (botType === 'smart' && rng() < 0.35) {
    return CLUTCH_CALLS[Math.floor(rng() * CLUTCH_CALLS.length)].id;
  }
  return bestId;
}

function choosePerkAndFa({ botType, offers, slottedPlayers, perks, scheme, cap, rng, nextBoss, momentum, houseRuleId, continuityMap }) {
  let chosenOffer = null;
  let replaceId = null;

  if (botType === 'naive') {
    chosenOffer = offers.perkOffers[Math.floor(rng() * offers.perkOffers.length)];
  } else {
    const scoreOffer = (o) => {
      if (o.kind === 'perk') {
        const cond = evaluatePerkCondition(o.id, slottedPlayers);
        let s = o.isUpgrade ? 2.4 : 1.5;
        if (o.conditional && !cond.active) s -= 1.0;
        if (o.id === 'cap-spike') s += cap < 23 ? 1.0 : 0.7;
        if (o.id === 'dynasty-core') s += 0.5;
        if (o.id === 'clutch-dna') s += 0.4;
        if (o.id === 'draft-wire') s += 0.5;
        if (o.id === 'ball-movement-clinic') s += 0.45;
        if (o.id === 'playoff-whistle') s += 0.45;
        if (botType === 'smart') s += (rng() - 0.5) * 1.4;
        else {
          const simPerks = o.isUpgrade
            ? perks.map((p) => (p.id === o.id ? { ...p, tier: 2 } : p))
            : [...perks.slice(0, MAX_HELD_PERKS - 1), { id: o.id, tier: 1 }];
          const ev = evaluateDynastyMatchup({
            slottedPlayers,
            boss: nextBoss,
            perks: simPerks,
            scheme,
            continuityMap: continuityMap || {},
            momentum,
            houseRuleId,
            gameNumber: 5,
          });
          // Forward-looking credit for Draft Wire's extra FA choice (3 -> 4)
          s = (ev.userOvr - ev.bossOvr)
            + (o.id === 'cap-spike' && cap < MAX_CAP_LIMIT ? 1.0 : 0)
            + (o.id === 'draft-wire' ? 0.25 : 0);
        }
        return s;
      }
      const simScheme = { id: o.id, tier: o.tier };
      const ev = evaluateDynastyMatchup({
        slottedPlayers,
        boss: nextBoss,
        perks,
        scheme: simScheme,
        continuityMap: continuityMap || {},
        momentum,
        houseRuleId,
        gameNumber: 4,
      });
      return botType === 'elite' ? (ev.userOvr - ev.bossOvr) + (o.isUpgrade ? 0.45 : 0) : 1.3 + (rng() - 0.5) * 1.2;
    };
    chosenOffer = [...offers.perkOffers].sort((a, b) => scoreOffer(b) - scoreOffer(a))[0];
  }

  if (chosenOffer.kind === 'perk' && !chosenOffer.isUpgrade && perks.length >= MAX_HELD_PERKS) {
    const inactive = perks.find((p) => !evaluatePerkCondition(p.id, slottedPlayers).active);
    replaceId = inactive?.id || perks[0].id;
  }

  let chosenFa = offers.faOffers[0];
  if (botType === 'naive') {
    chosenFa = [...offers.faOffers].sort((a, b) => b.ovr - a.ovr)[0];
  } else if (botType === 'smart') {
    // Smart synergy player prefers strong fit/OVR FAs rather than picking blindly at random
    chosenFa = [...offers.faOffers].sort((a, b) => (b.ovr + (b.isCounter ? 0.5 : 0)) - (a.ovr + (a.isCounter ? 0.5 : 0)))[0];
  } else {
    chosenFa = [...offers.faOffers].sort(
      (a, b) => (b.ovr + (b.isCounter ? 2.5 : 0)) - (a.ovr + (a.isCounter ? 2.5 : 0))
    )[0];
  }

  return { chosenOffer, replaceId, chosenFa };
}

function runBot(botType, seedKey, baseBoard, houseRule, audit) {
  const rng = createSeededRng(`soak:${botType}:${seedKey}`);
  const baseBoardPlayers = flattenBoardPlayers(baseBoard);
  const baseBoardIds = baseBoardPlayers.map((p) => p.id);

  let cap = getStartingCapForRule(houseRule);
  let momentum = 0;
  let perks = [];
  let scheme = null;
  let continuityMap = {};
  let recruitedFaIds = [];
  let prevOfferedFaIds = [];
  let prevIds = null;
  let round = 1;
  let roundsCleared = 0;
  let rings = 0;

  while (round <= MAX_ROUND) {
    const recruitedPlayers = recruitedFaIds.map((id) => {
      const p = getDynastyPlayerById(id);
      return p ? { ...p, capCost: p.capCost || 5 } : null;
    }).filter(Boolean);
    const pool = [...baseBoardPlayers, ...recruitedPlayers];
    const boss = buildDynastyV2Boss(round, seedKey, {
      excludeIds: [],
      baseBoardPlayers: round === 1 ? baseBoardPlayers : null,
    });

    const slotted = pickLineupForBot({
      botType, poolPlayers: pool, cap, boss, perks, scheme, continuityMap, momentum, houseRuleId: houseRule.id, prevIds,
    });
    prevIds = new Set(slotted.map((p) => p.id));

    const params = {
      slottedPlayers: slotted, boss, perks, scheme, continuityMap, momentum, houseRuleId: houseRule.id,
    };
    const b1 = simulateSeriesBeat1(params, rng);
    const adj = chooseAdjustment({
      botType, boss, slottedPlayers: slotted, perks, scheme, continuityMap, momentum,
      houseRuleId: houseRule.id, userWins: b1.userWins, rng,
    });
    if (botType === 'elite') {
      audit.adjByArch[boss.archetypeId][adj] = (audit.adjByArch[boss.archetypeId][adj] || 0) + 1;
    }

    let final = simulateSeriesBeat2(b1, params, adj, rng);
    if (final.status === 'clutch') {
      const call = chooseClutchCall({
        botType, boss, slottedPlayers: slotted, perks, scheme, continuityMap, momentum,
        houseRuleId: houseRule.id, adjustment: adj, rng,
      });
      final = simulateSeriesBeat3(final, params, call, rng);
    }

    if (!final.won) break;

    roundsCleared = round;
    if (round >= 4) rings += 1;

    const reward = getCapRewardForWin(round, houseRule);
    if (cap < MAX_CAP_LIMIT) {
      const nextCap = Math.min(MAX_CAP_LIMIT, cap + reward);
      const overflow = cap + reward - nextCap;
      cap = nextCap;
      if (overflow > 0) momentum = Math.min(MAX_MOMENTUM, Number((momentum + 0.5).toFixed(2)));
    } else {
      momentum = Math.min(MAX_MOMENTUM, Number((momentum + 0.5).toFixed(2)));
    }

    continuityMap = updateContinuityAfterRound(continuityMap, slotted, getMaxContinuityStacks(perks));
    const nextRound = round + 1;
    const nextBoss = buildDynastyV2Boss(nextRound, seedKey, { excludeIds: slotted.map((p) => p.id) });
    const offers = buildOffseasonOffers({
      nextRound, seedKey, nextBoss, baseBoardIds, recruitedFaIds, previousOfferedFaIds: prevOfferedFaIds, heldPerks: perks, heldScheme: scheme,
    });

    if (botType === 'elite') {
      for (const o of offers.perkOffers) {
        if (o.kind === 'perk') audit.perkOffered[o.id] = (audit.perkOffered[o.id] || 0) + 1;
      }
    }

    const { chosenOffer, replaceId, chosenFa } = choosePerkAndFa({
      botType, offers, slottedPlayers: slotted, perks, scheme, cap, rng, nextBoss, momentum, houseRuleId: houseRule.id, continuityMap,
    });

    if (botType === 'elite' && chosenOffer.kind === 'perk') {
      audit.perkPicked[chosenOffer.id] = (audit.perkPicked[chosenOffer.id] || 0) + 1;
    }

    if (chosenOffer.kind === 'perk') {
      if (chosenOffer.isUpgrade) {
        perks = perks.map((p) => (p.id === chosenOffer.id ? { ...p, tier: 2 } : p));
      } else if (perks.length < MAX_HELD_PERKS) {
        perks = [...perks, { id: chosenOffer.id, tier: 1 }];
      } else {
        perks = perks.map((p) => (p.id === replaceId ? { id: chosenOffer.id, tier: 1 } : p));
      }
      if (chosenOffer.id === 'cap-spike') {
        const bonusCap = chosenOffer.isUpgrade ? 1 : 2;
        if (cap < MAX_CAP_LIMIT) {
          const nextCap = Math.min(MAX_CAP_LIMIT, cap + bonusCap);
          const overflow = cap + bonusCap - nextCap;
          cap = nextCap;
          if (overflow > 0) momentum = Math.min(MAX_MOMENTUM, Number((momentum + 0.5).toFixed(2)));
        } else {
          momentum = Math.min(MAX_MOMENTUM, Number((momentum + 0.5).toFixed(2)));
        }
      }
    } else {
      scheme = { id: chosenOffer.id, tier: chosenOffer.tier };
    }

    if (chosenFa) recruitedFaIds = [...recruitedFaIds, chosenFa.id];
    prevOfferedFaIds = [...prevOfferedFaIds, ...offers.faOffers.map((f) => f.id)];
    round = nextRound;
  }

  return { roundsCleared, rings };
}

function runChunk(startIdx, endIdx) {
  const audit = {
    perkOffered: {},
    perkPicked: {},
    adjByArch: Object.fromEntries(BOSS_ARCHETYPES.map((a) => [a.id, {}])),
  };
  const naive = [];
  const smart = [];
  const elite = [];
  for (let i = startIdx; i < endIdx; i++) {
    const seedKey = dateKeyForSeed(i);
    const board = getDynastyBoard('daily', seedKey);
    const houseRule = getDailyHouseRule(seedKey);
    naive.push(runBot('naive', seedKey, board, houseRule, audit));
    smart.push(runBot('smart', seedKey, board, houseRule, audit));
    elite.push(runBot('elite', seedKey, board, houseRule, audit));
  }
  return { naive, smart, elite, audit };
}

if (!isMainThread) {
  parentPort.postMessage(runChunk(workerData.startIdx, workerData.endIdx));
} else {
  const seedArg = process.argv.find((a) => a.startsWith('--seeds='));
  const SEEDS = seedArg ? Math.max(100, Number(seedArg.split('=')[1]) || 10000) : 10000;
  const numWorkers = Math.min(8, Math.max(1, (os.availableParallelism?.() || os.cpus().length) - 1), Math.max(1, Math.floor(SEEDS / 100)));

  const t0 = Date.now();
  const chunks = [];
  const step = Math.ceil(SEEDS / numWorkers);
  for (let w = 0; w < numWorkers; w++) {
    const startIdx = w * step;
    const endIdx = Math.min(SEEDS, startIdx + step);
    if (startIdx >= endIdx) break;
    if (numWorkers === 1) {
      chunks.push(Promise.resolve(runChunk(startIdx, endIdx)));
    } else {
      chunks.push(
        new Promise((resolve, reject) => {
          const worker = new Worker(new URL(import.meta.url), {
            workerData: { startIdx, endIdx },
          });
          worker.once('message', resolve);
          worker.once('error', reject);
          worker.once('exit', (code) => {
            if (code !== 0) reject(new Error(`Worker exited with code ${code}`));
          });
        })
      );
    }
  }

  const parts = await Promise.all(chunks);
  const botResults = { naive: [], smart: [], elite: [] };
  const audit = {
    perkOffered: {},
    perkPicked: {},
    adjByArch: Object.fromEntries(BOSS_ARCHETYPES.map((a) => [a.id, {}])),
  };
  for (const part of parts) {
    botResults.naive.push(...part.naive);
    botResults.smart.push(...part.smart);
    botResults.elite.push(...part.elite);
    for (const [k, v] of Object.entries(part.audit.perkOffered)) {
      audit.perkOffered[k] = (audit.perkOffered[k] || 0) + v;
    }
    for (const [k, v] of Object.entries(part.audit.perkPicked)) {
      audit.perkPicked[k] = (audit.perkPicked[k] || 0) + v;
    }
    for (const a of BOSS_ARCHETYPES) {
      for (const [k, v] of Object.entries(part.audit.adjByArch[a.id] || {})) {
        audit.adjByArch[a.id][k] = (audit.adjByArch[a.id][k] || 0) + v;
      }
    }
  }

  const summarize = (results) => {
    const n = results.length;
    const meanCleared = results.reduce((s, r) => s + r.roundsCleared, 0) / n;
    const ring1 = results.filter((r) => r.rings >= 1).length / n;
    const clearedR14 = results.filter((r) => r.roundsCleared >= 14).length / n;
    const sorted = results.map((r) => r.roundsCleared).sort((a, b) => a - b);
    return {
      meanCleared,
      ring1,
      clearedR14,
      p50: sorted[Math.floor(n * 0.5)],
      p90: sorted[Math.floor(n * 0.9)],
      p95: sorted[Math.floor(n * 0.95)],
      p99: sorted[Math.floor(n * 0.99)],
      maxR: sorted[n - 1],
    };
  };

  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`\n=== $15 DYNASTY v2 SOAK TEST (${SEEDS.toLocaleString()} seeds × 3 bots on ${numWorkers} workers in ${elapsed}s) ===`);
  for (const name of ['naive', 'smart', 'elite']) {
    const s = summarize(botResults[name]);
    console.log(
      `${name.padEnd(6)} | meanCleared=${s.meanCleared.toFixed(2)} | Ring#1=${(s.ring1 * 100).toFixed(1)}% | R14+=${(s.clearedR14 * 100).toFixed(2)}% | p50=${s.p50} p90=${s.p90} p95=${s.p95} p99=${s.p99} max=${s.maxR}`
    );
  }

  console.log('\n--- Perk Pick Rates (Elite Bot: picked / offered) ---');
  let perkAuditPass = true;
  for (const p of DYNASTY_PERKS) {
    const off = audit.perkOffered[p.id] || 0;
    const pick = audit.perkPicked[p.id] || 0;
    const rate = off > 0 ? pick / off : 0;
    const flag = rate > 0.65 || rate < 0.10 ? ' [OUT OF RANGE]' : '';
    if (flag) perkAuditPass = false;
    console.log(`  ${p.name.padEnd(18)} ${(rate * 100).toFixed(1).padStart(5)}% (${pick}/${off})${flag}`);
  }

  console.log('\n--- Mid-Series Adjustment Picks by Boss Archetype (Elite Bot) ---');
  const topAdjPerArch = new Set();
  for (const a of BOSS_ARCHETYPES) {
    const counts = audit.adjByArch[a.id];
    const entries = Object.entries(counts).sort((x, y) => y[1] - x[1]);
    const total = entries.reduce((s, [, c]) => s + c, 0) || 1;
    if (entries[0]) topAdjPerArch.add(entries[0][0]);
    const summaryStr = entries.map(([id, c]) => `${id}:${((c / total) * 100).toFixed(0)}%`).join(', ');
    console.log(`  ${a.id.padEnd(18)} ${summaryStr}`);
  }
  const adjDiverse = topAdjPerArch.size >= 3;

  const sn = summarize(botResults.naive);
  const ss = summarize(botResults.smart);
  const se = summarize(botResults.elite);

  const gates = [
    ['Naive meanCleared in [0.95, 1.55]', sn.meanCleared >= 0.95 && sn.meanCleared <= 1.55],
    ['Naive Ring#1 <= 8%', sn.ring1 <= 0.08],
    ['Smart Ring#1 in [25%, 35%]', ss.ring1 >= 0.25 && ss.ring1 <= 0.35],
    ['Smart meanCleared in [2.35, 3.25]', ss.meanCleared >= 2.35 && ss.meanCleared <= 3.25],
    ['Elite Ring#1 in [55%, 65%]', se.ring1 >= 0.55 && se.ring1 <= 0.65],
    ['Elite strong runs (p90/p95) push into R7-R10', se.p95 >= 7 && se.p90 <= 11],
    ['Elite R14+ clear rate === 0%', se.clearedR14 === 0],
    ['Perk pick rates all in [10%, 65%]', perkAuditPass],
    ['Adjustments vary across archetypes (>=3 distinct leaders)', adjDiverse],
  ];

  console.log('\n--- GATE RESULTS ---');
  let allOk = true;
  for (const [label, ok] of gates) {
    console.log(`${ok ? 'PASS' : 'FAIL'} | ${label}`);
    if (!ok) allOk = false;
  }
  console.log('BOSS_TARGET_OVR =', JSON.stringify(BOSS_TARGET_OVR));
  process.exit(allOk ? 0 : 1);
}
