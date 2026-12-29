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
const boards = new Map(), rules = new Map(), signatures = new Map(), styles = new Map(), players = new Set(), legends = new Set();
const window = [], previous = { board: '', rule: '', arch: '', signature: '' };
let friday = 0, fridayClassic = 0, totalSmart = 0, totalElite = 0, outlier = 0, overlap = 0;
let actualFirstRound = 0, estimatedFirstRound = 0, sampleGames = 0, altChecked = 0, altHit = 0;
const count = (map, name) => map.set(name, (map.get(name) || 0) + 1);
const percentile = (values, p) => values.toSorted((a, b) => a - b)[Math.floor((values.length - 1) * p)];
const ratio = number => `${(number * 100).toFixed(2)}%`;
function coverStyle(picked, fit) {
  if (picked.filter(p => p.capCost >= 5).length >= 2) return 'Stars & Scrubs';
  if (fit.shooter >= 4) return 'Five-Out';
  if (fit.creator >= 3) return 'Playmaking Committee';
  if (fit.big >= 3) return 'Three Bigs';
  if (fit.anchor && fit.shooter >= 3) return 'Inside-Out';
  if (fit.stopper >= 3) return 'Wing Clamps';
  if (fit.glass >= 3) return 'Glass Cleaners';
  if (fit.creator >= 2 && fit.glue) return 'Two Creators';
  if (fit.guard >= 3) return 'Guard First';
  return 'Balanced Five';
}
const expected = (lineup, calibration, rule, support) => calibration.stages.reduce((chance, stage, i) =>
  chance * estimateSeriesWin(powerForMatchup(lineup.fit, stage.arch, rule) +
    i * (rule.smallerRaise ? .72 : 1.15) + support(stage.arch, lineup.fit), stage.difficulty, i + 1, rule), 1);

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
  const elite = draftable.map(item => ({ item, chance: expected(item, sample, rule, (arch, fit) => Math.min(1.15, .65 * tacticalPlan(fit, rule, { arch })[0].value)) }))
    .toSorted((a, b) => b.chance - a.chance)[0];
  totalSmart += smartChance;
  totalElite += elite.chance;
  outlier += Number(elite.chance < .35 || elite.chance > .88);
  const eliteStyle = coverStyle(elite.item.players, elite.item.fit);
  count(styles, eliteStyle);
  if (i % 5 === 0) {
    altChecked++;
    const eliteKeys = new Set(elite.item.players.map(dynastyIdentity));
    const hasAlt = draftable.some(record =>
      record.players.filter(p => eliteKeys.has(dynastyIdentity(p))).length <= 2 &&
      coverStyle(record.players, record.fit) !== eliteStyle &&
      expected(record, sample, rule, (arch, fit) => Math.min(1.15, .65 * tacticalPlan(fit, rule, { arch })[0].value)) >= .45
    );
    if (hasAlt) altHit++;
  }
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
const smartMean = totalSmart / numDays;
const eliteMean = totalElite / numDays;
const gapMean = eliteMean - smartMean;
const outlierRate = outlier / numDays;
const styleTotal = [...styles.values()].reduce((a, b) => a + b, 0);
const styleEntropy = [...styles.values()].reduce((sum, n) => {
  const p = n / styleTotal;
  return sum - (p > 0 ? p * Math.log(p) : 0);
}, 0) / Math.log(10);
const altRate = altHit / Math.max(1, altChecked);
console.log(`Difficulty model: Smart ${ratio(smartMean)}, Elite ${ratio(eliteMean)}, gap ${ratio(gapMean)}, Elite outliers ${ratio(outlierRate)}.`);
console.log(`Diversity: build-style H_norm ${styleEntropy.toFixed(3)} (${styles.size} styles), alt-build hit rate ${ratio(altRate)} (${altHit}/${altChecked}).`);
console.log(`Full simulation check (${sampleGames} opening games): projected ${ratio(estimatedFirstRound / sampleGames)} vs observed ${ratio(actualFirstRound / sampleGames)}.`);
console.log(`Calibration ${process.version}/${process.platform}/${process.arch}: cold p50 ${percentile(timings,.5).toFixed(2)}ms, p95 ${percentile(timings,.95).toFixed(2)}ms, warm p95 ${percentile(cached,.95).toFixed(4)}ms.`);
if (numDays >= 365) {
  assert.ok(smartMean >= 0.25 && smartMean <= 0.35, `Smart Ring #1 ${ratio(smartMean)} outside 25%-35%`);
  assert.ok(eliteMean >= 0.55 && eliteMean <= 0.65, `Elite Ring #1 ${ratio(eliteMean)} outside 55%-65%`);
  assert.ok(gapMean >= 0.22, `Skill gap ${ratio(gapMean)} below 22%`);
  assert.ok(outlierRate <= 0.03, `Elite outlier rate ${ratio(outlierRate)} above 3%`);
  assert.ok(styleEntropy >= 0.65, `Build-style H_norm ${styleEntropy.toFixed(3)} below 0.65`);
  assert.ok(altRate >= 0.50, `Alt-build hit rate ${ratio(altRate)} below 50%`);
}
