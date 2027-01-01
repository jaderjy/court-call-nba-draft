// Final 24 situations: daily rotation, fair scoring, results and wording for tied / down 1 / down 2 / down 3
// Usage: node scripts/verify-final24-situations.mjs

import assert from 'node:assert/strict';
import {
  FINAL24_SCENARIOS,
  FINAL24_SITUATIONS_START,
  buildFinal24ShareText,
  computeFinal24Score,
  evaluateFinal24,
  getFinal24DailyPuzzle,
  getFinal24DailyScenarioId,
  getFinal24ParNote,
  getFinal24PracticePuzzle,
  getFinal24ResultLabel,
  sanitizeFinal24PuzzleForClient,
} from '../shared/final24Engine.js';
import { ALL_NBA_DIRECTORY } from '../shared/soloEngine.js';
import { applyFinal24Action, newFinal24Attempt, verifyFinal24Leaderboard } from '../server/final24Attempt.js';

const IDS = Object.keys(FINAL24_SCENARIOS);
const PLAYS = ['flare', 'pnr', 'iso'];
const startMs = Date.parse(`${FINAL24_SITUATIONS_START}T12:00:00Z`);
const dayKey = (offset) => new Date(startMs + offset * 86_400_000).toISOString().slice(0, 10);
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

// 1. Rotation
for (let d = -15; d < 0; d++) assert.equal(getFinal24DailyPuzzle(dayKey(d)).scenario.id, 'down1', `${dayKey(d)} must stay Down 1`);
for (let block = 0; block < 40; block++) {
  const days = [0, 1, 2, 3, 4].map((i) => getFinal24DailyScenarioId(dayKey(block * 5 + i)));
  assert.deepEqual(days.slice().sort(), ['down1', 'down1', 'down2', 'down3', 'tied'], `block ${block}: ${days}`);
}
const firstDayFor = {};
for (let d = 0; d < 5; d++) {
  const a = getFinal24DailyPuzzle(dayKey(d));
  assert.deepEqual(a, getFinal24DailyPuzzle(dayKey(d)), 'The same day must build the same puzzle for everyone');
  assert.equal(a.targetWinProb, a.scenario.targetWinProb);
  assert.deepEqual(sanitizeFinal24PuzzleForClient(a).scenario, a.scenario);
  firstDayFor[a.scenario.id] ??= dayKey(d);
}
assert.deepEqual(Object.keys(firstDayFor).sort(), IDS.slice().sort());
const practiceSeen = new Set(Array.from({ length: 60 }, (_, i) => getFinal24PracticePuzzle(`s${i}`).scenario.id));
assert.equal(practiceSeen.size, 4, 'Free Play must reach every situation');
assert.equal(getFinal24PracticePuzzle('x').scenario.id, getFinal24PracticePuzzle('x').scenario.id);
console.log(`✓ Rotation: Down 1 before ${FINAL24_SITUATIONS_START}, then every situation in each 5-day block.`);

// 2. Same lineups through every situation
let seed = 7;
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const pool = ALL_NBA_DIRECTORY.filter((p) => p.ppg >= 8).map((p) => p.id);
const best = Object.fromEntries(IDS.map((id) => [id, []]));
const seen = new Set();
for (let i = 0; i < 240; i++) {
  const base = getFinal24PracticePuzzle(`fair${i}`);
  const trio = [0, 1, 2].map(() => pool[Math.floor(rnd() * pool.length)]);
  if (new Set([...trio, ...base.lockedPair.map((p) => p.id)]).size < 5) continue;
  for (const id of IDS) {
    const scenario = FINAL24_SCENARIOS[id];
    const results = PLAYS.map((play) => evaluateFinal24({ ...base, scenario }, trio, play));
    for (const r of results) {
      const { replay } = r;
      const margin = replay.finalScoreYou - replay.finalScoreOpp;
      assert.equal(replay.finalScoreYou, scenario.scoreYou + replay.points);
      assert.equal(replay.points, replay.made ? (replay.zone === 'three' ? 3 : 2) : 0);
      assert.equal(replay.outcome, margin > 0 ? 'win' : margin === 0 ? 'overtime' : 'loss');
      if (id === 'down3') assert.equal(replay.zone, 'three', 'Down 3 must shoot a three');
      const shotText = replay.playByPlay[2].text;
      assert.equal(/game-tying/.test(shotText), replay.tiesOnMake);
      assert.ok(!(replay.tiesOnMake && /go-ahead/.test(shotText)));
      assert.ok(replay.playByPlay.every((l) => l.wp <= r.winProb));
      assert.equal(r.score, Math.round(r.situationPoints * r.multiplier * 10) / 10);
      if (id === 'down1') assert.equal(r.situationPoints, r.winProb, 'Down 1 scoring must be unchanged');
      if (r.situationPoints === 50) assert.ok(Math.abs(r.winProb - scenario.targetWinProb) <= 1, 'Par is worth 50 points');
      seen.add(`${id}:${replay.made}:${replay.outcome}`);
    }
    best[id].push(results.reduce((a, b) => (b.situationPoints > a.situationPoints ? b : a)));
  }
}
for (const key of ['tied:true:win', 'tied:false:overtime', 'down1:true:win', 'down1:false:loss', 'down2:true:win', 'down2:true:overtime', 'down2:false:loss', 'down3:true:overtime', 'down3:false:loss']) {
  assert.ok(seen.has(key), `Never saw ${key}`);
}
assert.ok(!seen.has('down3:true:win'), 'A three cannot win a game you trail by 3');

const pts = Object.fromEntries(IDS.map((id) => [id, best[id].map((r) => r.situationPoints).sort((a, b) => a - b)]));
const wins = Object.fromEntries(IDS.map((id) => [id, mean(best[id].map((r) => r.winProb))]));
for (const id of IDS) {
  assert.ok(Math.abs(mean(pts[id]) - mean(pts.down1)) <= 3, `${id} average points ${mean(pts[id])} vs Down 1 ${mean(pts.down1)}`);
  for (const q of [0.1, 0.5, 0.9]) {
    const at = Math.floor(q * pts[id].length);
    assert.ok(Math.abs(pts[id][at] - pts.down1[at]) <= 7, `${id} p${q * 100}: ${pts[id][at]} vs Down 1 ${pts.down1[at]}`);
  }
}
assert.ok(wins.tied > wins.down1 && wins.down1 > wins.down2 && wins.down2 > wins.down3, 'Win chance must fall as the deficit grows');
console.log(`✓ Fairness (${pts.down1.length} lineups): ${IDS.map((id) => `${FINAL24_SCENARIOS[id].label} ${wins[id].toFixed(0)}% win chance, ${mean(pts[id]).toFixed(0)} pts`).join(' · ')}.`);

// 3. Scoring and wording
assert.equal(computeFinal24Score({ winProb: 20, situationPoints: 50, targetWinProb: 20, recalledTiers: [80, 80, 80] }).formulaText, '50 pts × 1.32 = 66.0');
assert.equal(computeFinal24Score({ winProb: 50, recalledTiers: [80, 80, 80] }).formulaText, '50% × 1.32 = 66.0');
assert.equal(getFinal24ParNote(FINAL24_SCENARIOS.down1), '');
assert.match(getFinal24ParNote(FINAL24_SCENARIOS.down3), /20% win chance earns 50 points/);
assert.equal(getFinal24ResultLabel({ made: true, clockLeft: 0.4 }), '✓ MADE · 0.4s', 'Runs saved before this change keep their badge');
assert.equal(getFinal24ResultLabel({ made: true, outcome: 'overtime', clockLeft: 0.4 }), '✓ TIED IT · OT');
assert.equal(getFinal24ResultLabel({ made: false, outcome: 'overtime', clockLeft: 0.4 }), '✕ MISS · OT');
const share = buildFinal24ShareText({ challengeNumber: 17, defenseName: "'04 Pistons", scenarioLabel: 'Down 3', targetWinProb: 20, playName: 'Flare Screen 3', winProb: 24, multiplier: 1.2, score: 72, triesUsed: 1, made: true, outcome: 'overtime', clockLeft: 0.4 });
assert.match(share, /\(Down 3 · 24\.0s\)/);
assert.match(share, /Win Chance: 24% \(par 20%\)/);
assert.match(share, /✓ TIED IT · OT/);
console.log('✓ Par scoring, result badges and share text.');

// 4. Official daily run on a day of each situation
for (const [id, dateKey] of Object.entries(firstDayFor)) {
  const state = newFinal24Attempt(dateKey, 1);
  let submitted = null;
  for (let i = 0; i < 20000 && !submitted; i++) {
    const recalledIds = [0, 1, 2].map(() => pool[Math.floor(rnd() * pool.length)]);
    const out = applyFinal24Action(state, { type: 'submit', recalledIds, playId: 'flare' }, { dateKey, now: 2 });
    if (out.ok) submitted = out.latestTry;
  }
  assert.ok(submitted, `No legal lineup found for ${id} on ${dateKey}`);
  assert.equal(submitted.targetWinProb, FINAL24_SCENARIOS[id].targetWinProb);
  assert.ok(applyFinal24Action(state, { type: 'bank' }, { dateKey, now: 3 }).ok);
  const row = verifyFinal24Leaderboard(dateKey, state);
  assert.equal(row.score, submitted.score);
  assert.equal(row.tiebreaker, submitted.winProb);
  assert.equal(row.meta.outcome, submitted.replay.outcome);
}
console.log('✓ Submit, bank and leaderboard verification on a daily of each situation.');
console.log('ALL FINAL 24 SITUATION CHECKS PASSED!');
