// Checks that live-draft results follow TEAM OVR, and that Finals MVP rewards full-series impact.
// Usage: node scripts/verify-sim-balance.mjs   (a few seconds)
import assert from 'node:assert/strict';
import { calculateTeamMetrics, createEmptyRoster, evaluateSlotFit, pickSeriesMvp, simulateShowdown } from '../shared/gameEngine.js';
import { mulberry32, PLAYERS } from '../shared/players.js';

const realRandom = Math.random;
Math.random = mulberry32(20270101);

const pool = PLAYERS.filter((p) => p.ovr >= 84);
const pick = (player) => ({ pickId: player.id, player, pricePaid: 1, revealed: true });
function draftTeam(id, size, used) {
  const roster = createEmptyRoster(size);
  for (const slot of roster) {
    const fits = pool.filter((p) => !used.has(p.id) && (Math.random() < 0.1 || evaluateSlotFit(p, slot.slotType).penalty === 0));
    const player = fits[Math.floor(Math.random() * fits.length)];
    used.add(player.id);
    slot.pick = pick(player);
  }
  return { id, name: id, roster, gameplan: 'balanced', budget: 0 };
}

// 1. The higher TEAM OVR wins more, and wins more often as the gap grows.
const buckets = { close: { min: 1, max: 3, n: 0, w: 0, routs: 0 }, clear: { min: 4, max: 6, n: 0, w: 0, routs: 0 } };
for (let i = 0; i < 1500 && (buckets.close.n < 480 || buckets.clear.n < 480); i++) {
  const used = new Set();
  const size = i % 2 ? 5 : 8;
  const a = draftTeam('a', size, used);
  const b = draftTeam('b', size, used);
  const gap = calculateTeamMetrics(a.roster).teamOvr - calculateTeamMetrics(b.roster).teamOvr;
  const bucket = Object.values(buckets).find((x) => Math.abs(gap) >= x.min && Math.abs(gap) < x.max);
  if (!bucket || bucket.n >= 480) continue;
  for (let g = 0; g < 4; g++) {
    const { scoreA, scoreB } = simulateShowdown([a, b], true, 1).series.games[0];
    const margin = (scoreA - scoreB) * Math.sign(gap);
    bucket.n++;
    if (margin > 0) bucket.w++;
    if (margin <= -25) bucket.routs++;
  }
}
const rate = (x) => x.w / x.n;
console.log(`OVR gap 1-3: better team wins ${(rate(buckets.close) * 100).toFixed(0)}% of games; gap 4-6: ${(rate(buckets.clear) * 100).toFixed(0)}%`);
assert(rate(buckets.close) > 0.54 && rate(buckets.close) < 0.74, 'Close OVR gaps should lean to the better team but stay competitive');
assert(rate(buckets.clear) > 0.70 && rate(buckets.clear) < 0.93, 'Clear OVR gaps should usually go to the better team');
assert(buckets.clear.routs / buckets.clear.n < 0.01, 'A clearly better team should almost never be routed by 25+');

// 2. Out-of-position penalties move real margins, not just the displayed OVR.
const byId = (id) => pick(PLAYERS.find((p) => p.id === id));
const lineup = (id, ids) => {
  const roster = createEmptyRoster(5);
  ids.forEach((pid, i) => { roster[i].pick = byId(pid); });
  return { id, name: id, roster, gameplan: 'balanced', budget: 0 };
};
const avgMargin = (a, b, n = 150) => {
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const g = simulateShowdown([a, b], true, 1).series.games[0];
    sum += g.scoreA - g.scoreB;
  }
  return sum / n;
};
const rival = lineup('rival', ['jalen-brunson', 'devin-booker', 'jayson-tatum', 'pascal-siakam', 'bam-adebayo']);
const natural = lineup('natural', ['chris-paul', 'klay-thompson', 'kawhi-leonard', 'kevin-garnett', 'dwight-howard']);
const scrambled = lineup('scrambled', ['dwight-howard', 'kevin-garnett', 'kawhi-leonard', 'klay-thompson', 'chris-paul']);
const oopCost = avgMargin(natural, rival) - avgMargin(scrambled, rival);
const oopOvr = calculateTeamMetrics(natural.roster).teamOvr - calculateTeamMetrics(scrambled.roster).teamOvr;
console.log(`Same five out of position: ${oopOvr.toFixed(1)} OVR lower, ${oopCost.toFixed(1)} points per game worse`);
assert(oopOvr > 0 && oopCost > oopOvr, 'OOP penalties must cost points in the sim');

// 2b. Trapping defenses (Feed Hot Hand blitzes) must not funnel every escape to one opponent.
let huge = 0;
for (let i = 0; i < 60; i++) {
  const used = new Set();
  const a = { ...draftTeam('a', 5, used), gameplan: 'feed-star' };
  const b = draftTeam('b', 5, used);
  if (Math.max(...simulateShowdown([a, b], true, 1).series.games[0].boxScoreB.map((r) => r.pts)) >= 60) huge++;
}
console.log(`60+ point scorers against a blitz: ${huge} of 60 games`);
assert(huge <= 2, 'A 60-point game against a blitz should be rare');

// 3. Finals MVP uses the whole series and the most valuable line, not one game or blocks/FG%.
const row = (playerId, s) => ({ playerId, name: playerId, min: 36, pts: 0, reb: 0, ast: 0, stl: 1, blk: 0, tov: 2, fgm: 8, fga: 16, ftm: 4, fta: 5, ...s });
const big = row('big', { pts: 19, reb: 8, ast: 1, blk: 3, tov: 1, fgm: 8, fga: 13 });
const star = row('star', { pts: 27, reb: 5, ast: 6, tov: 3, fgm: 10, fga: 21 });
const scorer = row('scorer', { pts: 23, reb: 3, ast: 1 });
assert.equal(pickSeriesMvp([{ box: [big, scorer] }], 'box').playerId, 'scorer', 'Rebounds and blocks must not outweigh clearly better scoring');
const series = [{ box: [big, star] }, { box: [big, star] }, { box: [{ ...big, pts: 34 }, star] }, { box: [big, star] }];
assert.equal(pickSeriesMvp(series, 'box').playerId, 'star', 'A 19/8/1 big must not outrank a 27/5/6 star');
assert.equal(pickSeriesMvp([{ box: [row('cameo', { pts: 40 }), star] }, { box: [row('cameo', { min: 0, pts: 0 }), star] }], 'box').playerId, 'star', 'One big game must not beat a full series');

Math.random = realRandom;
console.log('SIM BALANCE VERIFIED');
