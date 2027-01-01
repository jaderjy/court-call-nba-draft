// $15 Dynasty difficulty soak through the real server state machine (draft, cards, free agents, 6th Man, sim).
// Usage: node scripts/soak-dynasty-difficulty.mjs [runs per bot, default 300] [one bot]
//   The three bots can run side by side, one process each.
//   Casual: buys the biggest scorers, takes random cards.
//   Solid:  reads public info only (price, traits, stat lines), builds for fit, picks sensible cards.
//   Sharp:  drafts with full knowledge of hidden ratings, fit, and position, and picks the best coverage.

import assert from 'node:assert/strict';
import { createSeededRng } from '../shared/dynastyEngine.js';
import { dynastyIdentity, dynastyV3RosterAllowed } from '../shared/dynastyLineup.js';
import { evaluateV3Fit } from '../shared/dynastyV3Profile.js';
import { dynastyLineupMetrics, suggestCard } from '../server/dynastyBreakdown.js';
import { findDynastyPlayer, getDynastyV22Board } from '../server/dynastyDraft.js';
import { applyDynastyV3Action, newDynastyV3Attempt } from '../server/dynastyRun30.js';

const RUNS = Number(process.argv[2] || 300);
const ONLY = process.argv[3];
const strategy = true;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);

const scorers = {
  Casual: five => sum(five, p => (p.stats?.ppg ?? 12)),
  Solid: (five, rule, systems) => {
    const fit = evaluateV3Fit(five, { systems, strategy });
    return sum(five, p => p.capCost) * 1.4 + fit.combos.length * 1.5 - fit.issues.length * 2.5 + sum(five, p => p.stats?.ppg ?? 12) * 0.05;
  },
  Sharp: (five, rule, systems) => {
    const { metrics, oopPenalty } = dynastyLineupMetrics(five, null, rule, systems, strategy);
    return metrics.starterOvr + metrics.synergy.bonus - sum(evaluateV3Fit(five, { systems, strategy }).issues, i => i.penalty) * 1.2 - oopPenalty * 0.3;
  },
};

// Hill climb over legal fives, starting from the current lineup when there is one.
function pickFive(bot, pool, rule, cap, systems, rng, start = null) {
  const legal = five => dynastyV3RosterAllowed(five, null, rule, cap, systems);
  let best = null;
  for (let restart = 0; restart < (start ? 1 : 3); restart++) {
    let five = start && legal(start) ? start : null;
    for (let t = 0; !five && t < 4000; t++) {
      const draw = [...pool].map(p => [rng(), p]).sort((a, b) => a[0] - b[0]).slice(0, 5).map(x => x[1]);
      if (legal(draw)) five = draw;
    }
    if (!five) continue;
    let score = scorers[bot](five, rule, systems);
    for (let improved = true; improved;) {
      improved = false;
      const moves = [];
      for (let i = 0; i < 5; i++) for (const p of pool) moves.push([[i, p]]);
      for (let t = 0; t < 250; t++) {
        moves.push([[Math.floor(rng() * 5), pool[Math.floor(rng() * pool.length)]], [Math.floor(rng() * 5), pool[Math.floor(rng() * pool.length)]]]);
      }
      for (const move of moves) {
        const next = [...five];
        for (const [i, p] of move) next[i] = p;
        if (!legal(next)) continue;
        const s = scorers[bot](next, rule, systems);
        if (s > score + 1e-9) { five = next; score = s; improved = true; }
      }
    }
    if (!best || score > best.score) best = { five, score };
  }
  return best.five;
}

function pickCard(bot, v, five, rng) {
  const offers = v.locker.cardOffers;
  if (bot === 'Casual') return offers[Math.floor(rng() * offers.length)];
  const keys = offers.find(c => c.id === 'hand-him-the-keys');
  const suggested = suggestCard(offers, five, v.coach)?.id;
  return keys || offers.find(c => c.id === suggested) || offers.find(c => c.kind !== 'coach') || offers[0];
}

function play(bot, i) {
  const rng = createSeededRng(`difficulty:${bot}:${i}`);
  const seedRng = createSeededRng(`difficulty-board:${i}`);
  const seed = Array.from({ length: 6 }, () => ALPHABET[Math.floor(seedRng() * 32)]).join('');
  const env = { mode: 'random', dateKey: null, seed, clientId: 'difficulty-soak' };
  const board = getDynastyV22Board('random', seed);
  const rule = board.schedule.rule;
  const state = newDynastyV3Attempt(env);
  let v = applyDynastyV3Action(state, { type: 'start' }, env);
  const act = fields => {
    v = applyDynastyV3Action(state, { ...fields, revision: v.revision }, env);
    assert.ok(v, `${bot} ${seed}: ${JSON.stringify(fields)}`);
  };
  let five = null;
  while (v.status !== 'complete' && v.round < 12) {
    // Prices come from the public view, which already includes Act II raises.
    const offered = [...v.rankedBoard.rows.flatMap(row => row.players), ...v.recruited];
    const pool = [...new Map(offered.map(p => [p.id, { ...findDynastyPlayer(p.id), capCost: p.capCost, draftCost: p.draftCost }])).values()];
    if (v.status === 'build' || (v.status === 'locker' && v.locker.cardPicked && v.locker.faPicked)) {
      const current = five && state.lastLineupIds.map(id => pool.find(p => p.id === id)).filter(Boolean);
      five = pickFive(bot, pool, rule, v.cap, state.systems, rng, current?.length === 5 ? current : null);
      // A Keys gamble only works if the player stays in the lineup.
      if (state.keysActive && !five.some(p => p.id === state.keysActive.playerId) && current?.length === 5) five = current;
      const left = v.cap - sum(five, p => p.capCost);
      const sixth = v.sixthUnlocked
        ? pool.filter(p => p.capCost <= left && !five.some(s => dynastyIdentity(s) === dynastyIdentity(p))
          && dynastyV3RosterAllowed(five, p, rule, v.cap, state.systems)).sort((a, b) => b.capCost - a.capCost)[0]
        : null;
      act({ type: 'submit-lineup', lineupIds: five.map(p => p.id), sixthManId: sixth?.id || null });
    } else if (v.status === 'pretip') {
      const style = v.boss.styleLabel;
      const coverage = bot === 'Sharp' ? (style === 'Double Bigs' ? 'drop' : style === '5-Out' ? 'switch' : 'blitz') : v.hierarchy.coverage;
      act({ type: 'tip-off', ...v.hierarchy, coverage, simSeries: true });
    } else if (v.status === 'champion') act({ type: 'locker-pick', defend: true });
    else if (!v.locker.cardPicked) {
      const card = pickCard(bot, v, five, rng);
      act({ type: 'locker-pick', cardId: card.id, replaceSystemId: v.systems[0]?.id, keysPlayerId: v.locker.eligibleKeysIds[0] });
    } else {
      const fa = [...v.locker.freeAgents].sort((a, b) => b.capCost - a.capCost)[0];
      act(fa ? { type: 'locker-pick', faId: fa.id } : { type: 'locker-pick', skipFa: true });
    }
  }
  return v;
}

const table = {};
const bots = Object.keys(scorers).filter(bot => !ONLY || bot === ONLY);
const furthest = [0, 0, 0, 0, 0, 0];
for (const bot of bots) {
  const won = [0, 0, 0, 0], played = [0, 0, 0, 0], swept = [0, 0, 0, 0];
  let rings = 0, two = 0, actOneSweep = 0, upsets = 0, series = 0;
  const gaps = [];
  for (let i = 0; i < RUNS; i++) {
    const v = play(bot, i);
    furthest[v.rings >= 2 ? 5 : v.rings >= 1 ? 4 : Math.min(3, Math.max(0, v.round - 1))]++;
    if (v.rings >= 1) rings++;
    if (v.rings >= 2) two++;
    const act1 = v.roundResults.slice(0, 4);
    if (act1.length === 4 && act1.every(r => r.won && r.losses === 0)) actOneSweep++;
    for (const r of act1) {
      played[r.round - 1]++;
      if (r.won) won[r.round - 1]++;
      if (r.won && r.losses === 0) swept[r.round - 1]++;
      const gap = r.breakdown.you.teamOvr - r.breakdown.opponent.teamOvr;
      gaps.push([gap, r.won]);
      series++;
      if (r.won ? gap <= -2 : gap >= 2) upsets++;
    }
  }
  const pct = (a, b) => (b ? `${(100 * a / b).toFixed(1)}%` : 'n/a');
  table[bot] = {
    ring1: pct(rings, RUNS), ring2: pct(two, RUNS),
    winR1toR4: won.map((w, r) => pct(w, played[r])).join(' '),
    sweepR1toR4: swept.map((w, r) => pct(w, played[r])).join(' '),
    sweepAll4: pct(actOneSweep, RUNS),
    ovrUpsets: pct(upsets, series),
    avgGap: (sum(gaps, g => g[0]) / gaps.length).toFixed(1),
    ringNum: rings / RUNS, sweepNum: sum(swept, x => x) / sum(played, x => x),
  };
}
console.table(table);
console.log('Furthest-round counts (for STRATEGY_DISTRIBUTION):', JSON.stringify(furthest));
if (RUNS >= 300) {
  // Targets set by the site owner after playtest 2: a casual player should win a first ring about 1 run in 5.
  const bands = { Casual: [0.14, 0.27], Solid: [0.35, 0.54], Sharp: [0.57, 0.76] };
  for (const bot of bots) {
    const [low, high] = bands[bot];
    assert.ok(table[bot].ringNum >= low && table[bot].ringNum <= high, `${bot} Ring #1 ${table[bot].ring1} out of band`);
  }
  if (!ONLY) assert.ok(table.Sharp.sweepNum >= 1.6 * table.Casual.sweepNum, 'Sweeps must favour sharp builds');
  console.log('PASS Dynasty difficulty bands');
}
