import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { dynastyIdentity, dynastyRosterAllowed } from '../shared/dynastyLineup.js';
import { DYNASTY_CHAPTERS, DYNASTY_NEW_CHAPTERS } from '../server/dynastyChapters.js';
import { buildV22Opponent, getDynastyV22Board } from '../server/dynastyDraft.js';
import { calibrateDynasty, dynastyGame, estimateSeriesWin, powerForMatchup, tacticalPlan } from '../server/dynastySimulation.js';
import { compatibleRule, getDynastySchedule, getWeeklyMeta, normalizeRandomSeed } from '../server/dynastyVariety.js';

const numDays = Number(process.argv[2] || 1095);
assert.ok([365, 1095].includes(numDays), 'Pass 365 or 1095 days');
const dayMs = 86_400_000;
const start = Date.UTC(2026, 11, 20);
const timings = [], cached = [];
const boards = new Map(), rules = new Map(), signatures = new Map(), players = new Set(), legends = new Set();
const window = [], previous = { board: '', rule: '', arch: '', signature: '' };
let friday = 0, fridayClassic = 0, totalSmart = 0, totalElite = 0, outlier = 0, overlap = 0;
let actualFirstRound = 0, estimatedFirstRound = 0, sampleGames = 0;
const count = (map, name) => map.set(name, (map.get(name) || 0) + 1);
const percentile = (values, p) => values.toSorted((a, b) => a - b)[Math.floor((values.length - 1) * p)];
const ratio = number => `${(number * 100).toFixed(2)}%`;
const expected = (lineup, calibration, rule, support) => calibration.stages.reduce((chance, stage, i) =>
  chance * estimateSeriesWin(powerForMatchup(lineup.fit, stage.arch, rule) +
    i * (rule.smallerRaise ? .72 : 1.15) + support(stage.arch), stage.difficulty, i + 1, rule), 1);

assert.ok(DYNASTY_CHAPTERS.length >= 120 && DYNASTY_CHAPTERS.length <= 160);
assert.equal(new Set(DYNASTY_NEW_CHAPTERS.map(p => p.id)).size, DYNASTY_NEW_CHAPTERS.length);
for (let i = 0; i < numDays; i++) {
  const date = new Date(start + i * dayMs);
  const dateKey = date.toISOString().slice(0, 10);
  const board = getDynastyV22Board('daily', dateKey);
  const { schedule } = board;
  const { rule, finals } = schedule;
  const actual = { board: schedule.board.id, rule: rule.id, arch: finals.archetypeId, signature: finals.signature.id };
  for (const [field, value] of Object.entries(actual)) assert.notEqual(value, previous[field], `${dateKey} repeated ${field}`);
  Object.assign(previous, actual);
  assert.ok(compatibleRule(rule, schedule.board, finals), dateKey);
  if (date.getUTCDay() === 1) assert.equal(rule.id, 'R00');
  if (date.getUTCDay() === 5) { friday++; fridayClassic += Number(rule.id === 'R00'); }
  assert.equal(board.rows.length, 5);
  const keys = new Set(board.players.map(dynastyIdentity));
  assert.equal(keys.size, 25);
  const premiums = board.players.filter(p => p.capCost === 6);
  assert.ok(premiums.length === 1 || premiums.length === 2);
  for (const p of premiums) { assert.ok(p.pantheon); legends.add(dynastyIdentity(p)); }
  for (const row of board.rows) {
    assert.equal(row.players.length, 5);
    const normal = row.players.filter(p => p.capCost !== 6);
    assert.ok(Math.max(...normal.map(p => p.ovr)) - Math.min(...normal.map(p => p.ovr)) <= 2);
  }
  const before = performance.now();
  const sample = calibrateDynasty(board, board.seed);
  timings.push(performance.now() - before);
  const warm = performance.now();
  assert.equal(calibrateDynasty(board, board.seed), sample);
  cached.push(performance.now() - warm);
  const draftable = sample.records.filter(p => p.spend <= rule.budget);
  assert.ok(draftable.length >= 1);
  assert.ok(draftable.every(p => dynastyRosterAllowed(p.players, rule, rule.budget)));
  const smart = draftable.toSorted((a, b) =>
    powerForMatchup(b.fit, sample.stages[0].arch, rule) - powerForMatchup(a.fit, sample.stages[0].arch, rule))
    .slice(0, Math.max(1, Math.ceil(draftable.length * .25))).at(-1);
  const smartChance = expected(smart, sample, rule, () => 0);
  const elite = draftable.map(item => ({ item, chance: expected(item, sample, rule, arch => .65 * tacticalPlan(item.fit, rule, { arch })[0].value) }))
    .toSorted((a, b) => b.chance - a.chance)[0];
  totalSmart += smartChance;
  totalElite += elite.chance;
  outlier += Number(elite.chance < .35 || elite.chance > .88);
  if (i % 35 === 0) {
    const boss = buildV22Opponent(board, board.seed, 1);
    for (let trial = 1; trial <= 8; trial++) {
      const result = dynastyGame(board, elite.item.players, boss,
        { mode: 'random', seed: `audit-${dateKey}-${trial}`, round: 1, momentum: 0, perks: [], continuity: {}, series: {} },
        sample, { ranked: false }, 1);
      actualFirstRound += Number(result.userWon);
      estimatedFirstRound += result.predicted;
      sampleGames++;
    }
  }
  for (const key of keys) players.add(key);
  if (window.length >= 30) {
    const ago = window.shift();
    const intersects = Array.from(keys).filter(key => ago.has(key)).length;
    overlap += intersects / (50 - intersects);
  }
  window.push(keys);
  count(boards, actual.board); count(rules, actual.rule); count(signatures, actual.signature);
  if (i % 30 === 0) {
    const meta = getWeeklyMeta(dateKey);
    assert.deepEqual(meta, getWeeklyMeta(dateKey));
    assert.equal(new Set(meta.perks).size, 9);
    assert.equal(new Set(meta.spotlight).size, 2);
  }
}

for (const seed of ['K7P9X2','2A3B4C','EEEEEE','999999']) {
  assert.equal(normalizeRandomSeed(seed.toLowerCase()), seed);
  assert.deepEqual(getDynastySchedule('random', seed), getDynastySchedule('random', seed));
}
assert.equal(legends.size, 16);
console.log(`${numDays} consecutive dates passed hard board, calendar, legal roster, premium eligibility and seeded schedule assertions.`);
console.log(`Chapters ${DYNASTY_CHAPTERS.length} (${DYNASTY_NEW_CHAPTERS.length} new), distinct identities ${players.size}, layouts ${boards.size}, rules ${rules.size}, signatures ${signatures.size}.`);
console.log(`Friday Classic ${ratio(fridayClassic / friday)}, mean Jaccard at lag 30 ${ratio(overlap / (numDays - 30))}.`);
console.log(`Difficulty model: Smart ${ratio(totalSmart / numDays)}, Elite ${ratio(totalElite / numDays)}, gap ${ratio((totalElite - totalSmart) / numDays)}, Elite outliers ${ratio(outlier / numDays)}.`);
console.log(`Full simulation check (${sampleGames} opening games): projected ${ratio(estimatedFirstRound / sampleGames)} vs observed ${ratio(actualFirstRound / sampleGames)}.`);
console.log(`Calibration ${process.version}/${process.platform}/${process.arch}: cold p50 ${percentile(timings,.5).toFixed(2)}ms, p95 ${percentile(timings,.95).toFixed(2)}ms, warm p95 ${percentile(cached,.95).toFixed(4)}ms.`);
