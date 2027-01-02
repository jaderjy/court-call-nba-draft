// Final 24, card draft version: the formula, a full year of fair dailies, and no hidden information on cards.
import assert from 'node:assert/strict';
import {
  FINAL24_DRAFT_CALLS, FINAL24_DRAFT_START, buildDailyPuzzle, buildPracticePuzzle, evaluatePlay, playerValues, publicCard, scorePlay,
} from '../server/final24Draft.js';
import { assertFinal24StartSafe } from './final24-start-guard.mjs';

const dateFor = (day) => new Date(Date.parse(FINAL24_DRAFT_START) + day * 86400000).toISOString().slice(0, 10);
const year = Array.from({ length: 365 }, (_, day) => buildDailyPuzzle(dateFor(day)));
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;

// A year of puzzles
const lastDefense = new Map();
const lastCard = new Map();
year.forEach((puzzle, day) => {
  const ids = [...puzzle.locked, ...puzzle.rounds.flat(), ...puzzle.pack];
  assert.equal(new Set(ids).size, 17, `${puzzle.dateKey}: a player appears twice`);
  assert.ok(day - (lastDefense.get(puzzle.defense.id) ?? -99) >= 30, `${puzzle.dateKey}: defense came back within 30 days`);
  lastDefense.set(puzzle.defense.id, day);
  for (const id of ids) {
    assert.ok(day - (lastCard.get(id) ?? -99) >= 10, `${puzzle.dateKey}: ${id} came back within 10 days`);
    lastCard.set(id, day);
  }
  assert.equal(puzzle.key.results.length, 640);
  assert.equal(puzzle.key.histogram.reduce((a, b) => a + b), 640);
  const best = scorePlay(puzzle, puzzle.key.best);
  assert.deepEqual([best.score, best.beats], [100, 100], `${puzzle.dateKey}: the best play must score 100`);
});
const threeDays = year.filter((puzzle) => puzzle.key.best.call === 'three').length;
assert.ok(Math.abs(threeDays - 182.5) <= 6, `The 3 is best on ${threeDays} of 365 days; expected about half`);
console.log(`✓ 365 fair dailies, no early repeats, the 3 is best on ${threeDays} days.`);

// Same date, same puzzle; same play, same score
const { buildDailyPuzzle: again } = await import('../server/final24Draft.js?fresh');
assert.deepEqual(again(dateFor(40)), year[40]);
assert.deepEqual(buildPracticePuzzle('seed-a'), buildPracticePuzzle('seed-a'));
assert.notDeepEqual(buildPracticePuzzle('seed-a').rounds, buildPracticePuzzle('seed-b').rounds);
assert.throws(() => buildDailyPuzzle('2027-01-01'), /before the new Final 24/);
console.log('✓ Puzzles and scores repeat exactly.');

// Score targets the owner set: guessing 40 to 50 or so, and a good team with the wrong call about 65
let pick = 0;
const next = (items) => items[(pick = (pick * 48271 + 11) % 2147483647) % items.length];
const guesses = [];
for (const puzzle of year) for (let i = 0; i < 5; i++) {
  const picks = puzzle.rounds.map(next);
  const play = scorePlay(puzzle, { picks, shooterId: next([...puzzle.locked, ...picks]), call: next(FINAL24_DRAFT_CALLS) });
  assert.ok(Number.isInteger(play.score) && play.score >= 0 && play.score <= 100);
  if (play.review.reason.kind === 'part' && play.score >= 65) assert.ok(play.review.reason.helped, 'A high score must be explained by something that helped');
  guesses.push(play.score);
}
assert.ok(mean(guesses) > 44 && mean(guesses) < 54, `Guessing averages ${mean(guesses).toFixed(1)}`);
console.log(`✓ Guessing everything averages ${mean(guesses).toFixed(0)}.`);

// A better skill never makes a play worse
const skills = ['creation', 'passing', 'ballSecurity', 'rimPressure', 'rimPct', 'gravity', 'catchShoot', 'pullup', 'screenQuality',
  'defensiveRebound', 'perimeterDefense', 'interiorDefense', 'helpDefense', 'switchDefense', 'stealRate', 'screenNavigation'];
const flat = (value) => Object.fromEntries(skills.map((skill) => [skill, value]));
const mixed = [0.9, 0.4, 0.6, 0.2, 0.7].map((value, i) => ({ ...flat(value), gravity: 1 - value, screenQuality: (i * 0.23) % 1 }));
for (const coverage of ['drop', 'switch', 'blitz']) for (const call of FINAL24_DRAFT_CALLS) for (let shooter = 0; shooter < 5; shooter++) {
  const defense = { coverage, strength: { outside: 0.758, inside: 0.847, overall: 0.611 } };
  const before = evaluatePlay(mixed.map(playerValues), shooter, call, defense).result;
  mixed.forEach((player, index) => skills.forEach((skill) => {
    const better = mixed.map((other, i) => (i === index ? { ...player, [skill]: Math.min(1, player[skill] + 0.1) } : other));
    assert.ok(evaluatePlay(better.map(playerValues), shooter, call, defense).result >= before - 1e-12, `${skill} up made a ${call} worse against ${coverage}`);
  }));
}
console.log('✓ Raising any skill never lowers a play.');

// Cards give nothing away
for (const id of Object.keys(year[0].values)) {
  const card = publicCard(id);
  assert.deepEqual(Object.keys(card), ['id', 'name', 'position', 'height', 'season']);
  assert.match(card.height, /^\d'\d{1,2}"$/);
  assert.match(card.season, /^\d{4}–\d{2}$/);
}
console.log('✓ Cards show only name, position, height and season.');

assertFinal24StartSafe('FINAL24_DRAFT_START', FINAL24_DRAFT_START, 'server/final24Draft.js');
