// Final 24 situations: daily rotation, scoring, results and wording for tied / down 1 / down 2 / down 3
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
const zero = () => Object.fromEntries(IDS.map((id) => [id, 0]));
const ot = [], won = zero(), expected = zero(), runs = zero();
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
      assert.equal(replay.finalScoreYou, scenario.scoreYou + replay.points + (replay.outcome === 'ot-win' ? 9 : replay.outcome === 'ot-loss' ? 6 : 0));
      assert.equal(replay.points, replay.made ? (replay.zone === 'three' ? 3 : 2) : 0);
      assert.equal(replay.outcome.endsWith('win'), margin > 0);
      assert.notEqual(margin, 0, 'Every run ends in a win or a loss');
      assert.equal(replay.outcome.startsWith('ot-'), scenario.deficit === replay.points, 'Overtime only when the shot leaves it tied');
      if (id === 'down3') assert.equal(replay.zone, 'three', 'Down 3 must shoot a three');
      const shotText = replay.playByPlay[2].text;
      assert.equal(/game-tying/.test(shotText), replay.tiesOnMake);
      assert.ok(!(replay.tiesOnMake && /go-ahead/.test(shotText)));
      assert.ok(replay.playByPlay.every((l) => l.wp <= r.winProb));
      assert.equal(r.score, Math.round(r.winProb * r.multiplier * 10) / 10, 'Score is always win chance × underdog');
      assert.ok(r.formulaText.startsWith(`${r.winProb}% × `));
      if (replay.outcome.startsWith('ot-')) {
        const { targetWinProb: avg, winProbFloor: floor } = scenario;
        ot.push({ strength: (r.winProb - floor) / (avg - floor), won: replay.outcome === 'ot-win' });
      }
      if (replay.outcome.endsWith('win')) won[id]++;
      expected[id] += r.winProb / 100;
      runs[id]++;
      seen.add(`${id}:${replay.made}:${replay.outcome}`);
    }
    best[id].push(results.reduce((a, b) => (b.winProb > a.winProb ? b : a)));
  }
}
for (const key of ['tied:true:win', 'tied:false:ot-win', 'tied:false:ot-loss', 'down1:true:win', 'down1:false:loss', 'down2:true:win', 'down2:true:ot-win', 'down2:true:ot-loss', 'down2:false:loss', 'down3:true:ot-win', 'down3:true:ot-loss', 'down3:false:loss']) {
  assert.ok(seen.has(key), `Never saw ${key}`);
}
assert.ok(!seen.has('down3:true:win'), 'A three cannot win a game you trail by 3');

const wins = Object.fromEntries(IDS.map((id) => [id, mean(best[id].map((r) => r.winProb))]));
for (const id of IDS) {
  assert.ok(Math.abs(wins[id] - FINAL24_SCENARIOS[id].targetWinProb) <= 4, `${id} average win chance ${wins[id]}`);
  const gap = Math.abs(won[id] - expected[id]) / runs[id];
  assert.ok(gap <= 0.06, `${id}: shown results must win about as often as the win chance says (gap ${gap})`);
}
console.log(`✓ Results (${best.down1.length} lineups): ${IDS.map((id) => `${FINAL24_SCENARIOS[id].label} ${wins[id].toFixed(0)}% average win chance, won ${((100 * won[id]) / runs[id]).toFixed(0)}% vs ${((100 * expected[id]) / runs[id]).toFixed(0)}% expected`).join(' · ')}.`);

const otRate = (rows) => rows.filter((r) => r.won).length / rows.length;
const strongOt = otRate(ot.filter((r) => r.strength >= 1.3));
const weakOt = otRate(ot.filter((r) => r.strength <= 0.7));
assert.ok(strongOt > 0.58 && weakOt < 0.42, `Overtime must favour stronger lineups: strong ${strongOt}, weak ${weakOt}`);
console.log(`✓ Overtime (${ot.length} games): strong lineups won ${(strongOt * 100).toFixed(0)}%, weak lineups ${(weakOt * 100).toFixed(0)}%.`);

// 3. Scoring and wording
assert.equal(computeFinal24Score({ winProb: 20, targetWinProb: 20, recalledTiers: [80, 80, 80] }).formulaText, '20% × 1.32 = 26.4');
assert.equal(getFinal24ResultLabel({ made: true, clockLeft: 0.4 }), '✓ MADE · 0.4s', 'Runs saved before this change keep their badge');
assert.equal(getFinal24ResultLabel({ made: true, outcome: 'ot-loss', clockLeft: 0.4 }), '✕ LOST IN OT');
assert.equal(getFinal24ResultLabel({ made: false, outcome: 'ot-win', clockLeft: 0.4 }), '✓ WON IN OT');
const share = buildFinal24ShareText({ challengeNumber: 17, defenseName: "'04 Pistons", scenarioLabel: 'Down 3', playName: 'Flare Screen 3', winProb: 24, multiplier: 1.2, score: 72, triesUsed: 1, made: true, outcome: 'ot-win', clockLeft: 0.4 });
assert.match(share, /\(Down 3 · 24\.0s\)/);
assert.match(share, /Win Chance: 24% · Underdog/);
assert.match(share, /✓ WON IN OT/);
console.log('✓ Scoring, result badges and share text.');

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
