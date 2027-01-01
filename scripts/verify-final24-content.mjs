// Final 24 defenses and daily rules: data is complete, old dailies are untouched, every new daily is solvable
import assert from 'node:assert/strict';
import {
  HISTORICAL_DEFENSES, FINAL24_EXPANSION_START, buildFinal24Puzzle, evaluateFinal24,
  resolveFinal24Player, validateFinal24PartialPick, validateFinal24Submission,
} from '../shared/final24Engine.js';
import { COMPILED_SIM_PROFILES_BY_NBA_ID, HISTORICAL_DEFENSE_SUMMARIES } from '../shared/simProfiles.js';
import { assertFinal24StartSafe } from './final24-start-guard.mjs';

assertFinal24StartSafe('FINAL24_EXPANSION_START', FINAL24_EXPANSION_START);

const ORIGINAL = ['2004-det', '2008-bos', '1996-chi', '2019-tor', '2014-sas', '2020-lal', '2013-mia', '2017-gsw', '2024-min', '2001-phi'];
const addDays = (key, n) => new Date(Date.parse(`${key}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

assert.deepEqual(HISTORICAL_DEFENSES.slice(0, 10).map((d) => d.id), ORIGINAL, 'original defenses keep their order and ids');
assert.ok(HISTORICAL_DEFENSES.length >= 40);
assert.equal(new Set(HISTORICAL_DEFENSES.map((d) => d.id)).size, HISTORICAL_DEFENSES.length, 'ids are unique');
for (const d of HISTORICAL_DEFENSES) {
  const season = Number(d.id.slice(0, 4));
  assert.ok(HISTORICAL_DEFENSE_SUMMARIES[d.id], `${d.id} has real team stats`);
  assert.ok(['switch', 'drop', 'blitz'].includes(d.coverage), d.id);
  assert.equal(d.notes.length, 5, d.id);
  const ids = new Set();
  // The first 10 rely on a name fallback for some role players, so only added teams are checked here
  if (ORIGINAL.includes(d.id)) continue;
  for (const ref of d.players) {
    const p = resolveFinal24Player(ref);
    assert.ok(p, `${d.id}: ${ref} exists`);
    assert.ok(p.fromYear <= season - 1 && p.toYear >= season - 1, `${d.id}: ${p.name} was playing that season`);
    const code = d.id.slice(5).toUpperCase();
    if (p.compiled) assert.ok(p.teams.includes(code), `${d.id}: ${p.name} played for ${code} (${p.teams})`);
    ids.add(p.id);
  }
  assert.equal(ids.size, 5, `${d.id} has five different players`);
}

// Before the start date: same rotation as before
for (let i = -30; i < 0; i++) {
  const p = buildFinal24Puzzle({ dateKey: addDays(FINAL24_EXPANSION_START, i) });
  assert.equal(p.defenseId, ORIGINAL[p.challengeNumber % 10]);
}

// From the start date: no defense or rule repeats inside a cycle, and a legal trio always exists
const pool = [...COMPILED_SIM_PROFILES_BY_NBA_ID.keys()].map((id) => resolveFinal24Player(`nba_${id}`)).filter(Boolean);
const days = 70;
const puzzles = Array.from({ length: days }, (_, i) => buildFinal24Puzzle({ dateKey: addDays(FINAL24_EXPANSION_START, i) }));
const cycle = HISTORICAL_DEFENSES.length;
assert.equal(new Set(puzzles.slice(0, cycle).map((p) => p.defenseId)).size, cycle, 'every defense appears once per cycle');
const themes = Array.from({ length: 210 }, (_, i) => buildFinal24Puzzle({ dateKey: addDays(FINAL24_EXPANSION_START, i) }).themeId);
themes.forEach((id, i) => assert.ok(!themes.slice(Math.max(0, i - 3), i).includes(id), `rule ${id} repeats within 3 days (day ${i})`));
const themeCount = new Set(themes).size;
assert.ok(themeCount >= 33, `only ${themeCount} rules are ever used`);

let seed = 7;
const rand = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
const best = { three: 0, two: 0 };
const byDefense = {};
for (const puzzle of puzzles) {
  let found = 0;
  const fits = pool.filter((p) => validateFinal24PartialPick(puzzle, [null, null, null], 0, p.id).ok);
  for (let t = 0; t < 30000 && found < 4; t++) {
    const ids = Array.from({ length: 3 }, () => fits[Math.floor(rand() * fits.length)].id);
    if (!validateFinal24Submission(puzzle, ids).ok) continue;
    found++;
    const three = evaluateFinal24(puzzle, ids, 'three').winProb;
    const two = evaluateFinal24(puzzle, ids, 'two').winProb;
    best[three >= two ? 'three' : 'two']++;
    (byDefense[puzzle.defenseId] ||= []).push(Math.max(three, two));
  }
  assert.ok(found >= 4, `${puzzle.dateKey}: "${puzzle.ruleSummary}" has legal lineups`);
}
const share = best.three / (best.three + best.two);
assert.ok(share > 0.35 && share < 0.65, `both calls stay useful (3 is best ${Math.round(share * 100)}%)`);
const avgs = Object.entries(byDefense).map(([id, v]) => [id, v.reduce((a, b) => a + b, 0) / v.length]).sort((a, b) => a[1] - b[1]);
if (process.env.DEBUG) console.log(avgs.map(([id, v]) => `${id} ${v.toFixed(0)}`).join(', '));
console.log(`PASS: ${cycle} defenses, ${themeCount} daily rules in use, ${days} solvable dailies; the 3 is the better call ${Math.round(share * 100)}% of the time`);
