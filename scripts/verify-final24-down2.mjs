// Final 24 Down 2: start date, the 3-or-2 call, overtime, balance, win bonus and best-of-3 tries
// Usage: node scripts/verify-final24-down2.mjs

import assert from 'node:assert/strict';
import {
  FINAL24_DOWN2_START,
  FINAL24_FAIR_RULES_START,
  FINAL24_STRONG_CLEAR_WIN_PROB,
  FINAL24_WIN_BONUS,
  buildFinal24ShareText,
  evaluateFinal24,
  getFinal24DailyPuzzle,
  getFinal24PracticePuzzle,
  getFinal24ResultLabel,
  resolveFinal24Player,
} from '../shared/final24Engine.js';
import { ALL_NBA_DIRECTORY } from '../shared/soloEngine.js';
import { applyFinal24Action, newFinal24Attempt, upgradeFinal24Attempt, verifyFinal24Leaderboard } from '../server/final24Attempt.js';
import { assertFinal24StartSafe, isStartSafe } from './final24-start-guard.mjs';

const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const startMs = Date.parse(`${FINAL24_DOWN2_START}T12:00:00Z`);
const dayKey = (d) => new Date(startMs + d * 86_400_000).toISOString().slice(0, 10);

// 0. A late release must not change a daily that is already live
assert.equal(isStartSafe('2027-01-11', null, '2027-01-10'), true);
assert.equal(isStartSafe('2027-01-11', null, '2027-01-11'), false, 'same day is too late');
assert.equal(isStartSafe('2027-01-11', '2027-01-11', '2027-02-01'), true, 'already live');
assert.equal(isStartSafe('2027-02-09', '2027-01-11', '2027-02-01'), false, 'cannot move a date that has passed');
assertFinal24StartSafe('FINAL24_DOWN2_START', FINAL24_DOWN2_START);
assertFinal24StartSafe('FINAL24_FAIR_RULES_START', FINAL24_FAIR_RULES_START);

// A height rule must never leave an open position that almost nobody fits
for (let d = 0; d < 120; d++) {
  const key = new Date(Date.parse(`${FINAL24_FAIR_RULES_START}T12:00:00Z`) + d * 86_400_000).toISOString().slice(0, 10);
  const puz = getFinal24DailyPuzzle(key);
  if (puz.themeId === 'short-63') assert.ok(puz.lockedPair.every((p) => p.posGroup !== 'G'), `${key}: short forwards needed`);
}

// 1. Every day is the same situation, with the old one untouched before the start date
for (let d = -10; d < 30; d++) {
  const puz = getFinal24DailyPuzzle(dayKey(d));
  assert.equal(puz.scenario.id, d < 0 ? 'down1' : 'down2', dayKey(d));
  assert.deepEqual(puz.plays.map((p) => p.id), d < 0 ? ['flare', 'pnr', 'iso'] : ['three', 'two']);
}
assert.equal(getFinal24PracticePuzzle('x').scenario.id, 'down2');
console.log(`✓ Down 2 every day from ${FINAL24_DOWN2_START}; earlier dailies unchanged.`);

// 2. Rules and balance over random lineups
let seed = 7;
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const pool = ALL_NBA_DIRECTORY.filter((p) => p.ppg >= 8).map((p) => p.id);
const randomTrio = () => [0, 1, 2].map(() => pool[Math.floor(rnd() * pool.length)]);
const rows = [];
const outcomes = new Set();
for (let i = 0; i < 500; i++) {
  const puz = getFinal24PracticePuzzle(`d2-${i}`);
  const trio = randomTrio();
  if (new Set([...trio, ...puz.lockedPair.map((p) => p.id)]).size < 5) continue;
  const three = evaluateFinal24(puz, trio, 'three');
  const two = evaluateFinal24(puz, trio, 'two');
  for (const r of [three, two]) {
    const { replay } = r;
    const won = replay.outcome.endsWith('win');
    assert.equal(won, replay.finalScoreYou > replay.finalScoreOpp);
    assert.notEqual(replay.finalScoreYou, replay.finalScoreOpp, 'Every run is a win or a loss');
    assert.equal(replay.points, replay.made ? (r.playId === 'three' ? 3 : 2) : 0);
    assert.equal(replay.outcome.startsWith('ot-'), r.playId === 'two' && replay.made);
    assert.equal(r.score, Math.round((r.winProb * r.multiplier + (won ? FINAL24_WIN_BONUS : 0)) * 10) / 10);
    assert.equal(r.formulaText.includes('for the win'), won);
    outcomes.add(replay.outcome);
  }
  assert.equal(three.winProb, three.makeChance);
  assert.equal(three.overtimeChance, null);
  assert.equal(two.winProb, Math.round((two.makeChance * two.overtimeChance) / 100));
  assert.ok(two.overtimeChance >= 25 && two.overtimeChance <= 80);
  const shuffled = evaluateFinal24(puz, trio.slice().reverse(), 'two');
  assert.deepEqual([shuffled.score, shuffled.replay.outcome], [two.score, two.replay.outcome], 'Pick order must not change the result');
  const five = [...puz.lockedPair.map((p) => p.id), ...trio].map((id) => resolveFinal24Player(id).sim);
  rows.push({ three, two, shooting: mean(five.map((p) => p.catchShoot)), allRound: mean(five.map((p) => mean([p.creation, p.passing, p.perimeterDefense, p.interiorDefense]))) });
}
assert.deepEqual([...outcomes].sort(), ['loss', 'ot-loss', 'ot-win', 'win']);
const best3 = rows.filter((r) => r.three.winProb > r.two.winProb);
const best2 = rows.filter((r) => r.two.winProb > r.three.winProb);
const share3 = best3.length / (best3.length + best2.length);
assert.ok(share3 > 0.4 && share3 < 0.6, `Neither call may dominate: the 3 is best for ${share3}`);
assert.ok(mean(best3.map((r) => r.shooting)) > mean(best2.map((r) => r.shooting)) + 0.05, 'Shooters must suit the 3');
assert.ok(mean(best2.map((r) => r.allRound)) > mean(best3.map((r) => r.allRound)) + 0.01, 'All-round teams must suit the 2');
const gap = mean(rows.map((r) => Math.abs(r.three.winProb - r.two.winProb)));
assert.ok(gap >= 6, `The call must matter, average gap ${gap}`);
for (const call of ['three', 'two']) {
  const won = mean(rows.map((r) => (r[call].replay.outcome.endsWith('win') ? 100 : 0)));
  const expected = mean(rows.map((r) => r[call].winProb));
  assert.ok(Math.abs(won - expected) < 7, `${call}: won ${won}% but win chance says ${expected}%`);
}
const bestChance = rows.map((r) => Math.max(r.three.winProb, r.two.winProb));
const strong = bestChance.filter((w) => w >= FINAL24_STRONG_CLEAR_WIN_PROB).length / rows.length;
assert.ok(strong > 0.08 && strong < 0.4, `Strong clears must be hard but reachable: ${strong}`);
console.log(`✓ Balance (${rows.length} lineups): the 3 is best for ${(share3 * 100).toFixed(0)}%, right call worth ${gap.toFixed(0)} points of win chance, best call averages ${mean(bestChance).toFixed(0)}%, strong clears ${(strong * 100).toFixed(0)}%.`);

// 3. Wording
assert.deepEqual(['win', 'loss', 'ot-win', 'ot-loss'].map((outcome) => getFinal24ResultLabel({ made: true, outcome })), ['WIN', 'LOSS', 'WIN IN OT', 'LOSS IN OT']);
assert.equal(getFinal24ResultLabel({ made: true, clockLeft: 0.4 }), '✓ MADE · 0.4s', 'Saved Down 1 runs keep their badge');
assert.match(buildFinal24ShareText({ challengeNumber: 17, defenseName: 'X', scenarioLabel: 'Down 2', playName: 'Play for Overtime', winProb: 40, multiplier: 1.2, score: 58, triesUsed: 1, made: true, outcome: 'ot-win' }), /Score: 58\.0 · WIN IN OT · 1\/3 tries/);
console.log('✓ Result wording.');

// 4. Official run: best of 3 counts from the first try
const dateKey = dayKey(0);
const puz = getFinal24DailyPuzzle(dateKey);
const act = (state, action) => applyFinal24Action(state, action, { dateKey, now: 2 });
let trio = null;
for (let i = 0; i < 50000 && !trio; i++) {
  const t = randomTrio();
  if (act(newFinal24Attempt(dateKey, 1), { type: 'submit', recalledIds: t, playId: 'three' }).ok) trio = t;
}
assert.ok(trio, `No legal lineup found for ${puz.ruleSummary}`);
const state = newFinal24Attempt(dateKey, 1);
assert.equal(act(state, { type: 'finish' }).ok, false, 'Nothing to finish yet');
const t1 = act(state, { type: 'submit', recalledIds: trio, playId: 'three' });
assert.equal(state.status, 'complete');
assert.equal(verifyFinal24Leaderboard(dateKey, state).score, t1.latestTry.score, 'One try is enough for the leaderboard');
assert.equal(act(state, { type: 'submit', recalledIds: trio, playId: 'three' }).ok, false);
assert.equal(state.triesUsed, 1, 'A repeat does not use a try');
const t2 = act(state, { type: 'submit', recalledIds: trio, playId: 'two' });
assert.equal(t2.ok, true);
assert.equal(state.officialResult.score, Math.max(t1.latestTry.score, t2.latestTry.score));
assert.equal(act(state, { type: 'finish' }).ok, true);
assert.equal(act(state, { type: 'submit', recalledIds: trio, playId: 'two' }).ok, false);

// A run left undecided under the old bank-or-forfeit rules
const old = { ...newFinal24Attempt(dateKey, 1), version: 'f24-attempt-v1', status: 'pending_decision', triesUsed: 1, tries: [t1.latestTry], pendingTry: t1.latestTry };
upgradeFinal24Attempt(old);
assert.equal(old.officialResult.score, t1.latestTry.score);
assert.equal(old.finished, false);
const banked = { ...newFinal24Attempt(dateKey, 1), version: 'f24-attempt-v1', status: 'complete', triesUsed: 1, tries: [t1.latestTry] };
assert.equal(upgradeFinal24Attempt(banked).finished, true, 'A banked run stays final');
console.log('✓ Best of 3 tries, finishing early, and runs started under the old rules.');
console.log('ALL FINAL 24 DOWN 2 CHECKS PASSED!');
