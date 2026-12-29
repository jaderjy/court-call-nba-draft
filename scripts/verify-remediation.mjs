import assert from 'node:assert/strict';
import { RoomManager } from '../server/roomManager.js';
import { canCompleteExclusiveBoard, chooseCapSquad } from '../server/capDraft.js';
import { verifyDailyResult } from '../server/rankedDaily.js';
import { getTodayDateKey, nextDailyStreak } from '../shared/dailyCalendar.js';
import { PLAYERS, buildDailySalaryCapBoard, buildSalaryCapBoard, mulberry32 } from '../shared/players.js';
import { createEmptyRoster, simulateShowdown } from '../shared/gameEngine.js';
import { ALL_NBA_DIRECTORY, buildDynastyBoss, getDeepCutRoundPrompts, getRarestValidPlayer, resolveTypedPlayer, simulateDynastySeries } from '../shared/soloEngine.js';

const positions = ['PG', 'SG', 'SF', 'PF', 'C'];
const roomManager = new RoomManager(() => {}, { managedShowdown: true });
const originalRandom = Math.random;
Math.random = mulberry32(20261228);
const makeTeam = (name, players) => ({
  id: name, name,
  roster: createEmptyRoster(5, 'strict').map((slot, index) => ({
    ...slot, pick: { player: players[index], pricePaid: 3, pickId: name + index },
  })),
});

assert.equal(getTodayDateKey(new Date('2026-12-28T04:59:59.999Z')), '2026-12-27');
assert.equal(getTodayDateKey(new Date('2026-12-28T05:00:00.000Z')), '2026-12-28');
assert.equal(getTodayDateKey(new Date('2026-07-20T03:59:59.999Z')), '2026-07-19');
assert.equal(getTodayDateKey(new Date('2026-07-20T04:00:00.000Z')), '2026-07-20');
for (const [from, to, expected] of [
  ['2026-12-28', '2026-12-28', 4],
  ['2026-12-31', '2027-01-01', 5],
  ['2026-11-01', '2026-11-02', 5],
  ['2026-03-08', '2026-03-09', 5],
  ['2026-02-27', '2026-03-01', 1],
]) assert.equal(nextDailyStreak(4, from, to), expected);
console.log('ET boundaries and consecutive streaks verified.');

const labels = new Map();
for (const player of ALL_NBA_DIRECTORY) {
  const matches = labels.get(player.name) || [];
  matches.push(player);
  labels.set(player.name, matches);
}
let matched = 0;
for (const [name, candidates] of labels) {
  const result = resolveTypedPlayer(name);
  if (candidates.length === 1 && result.status === 'matched') {
    assert.equal(result.player.id, candidates[0].id, name);
    matched++;
  } else assert.equal(result.status, 'ambiguous', name);
}
assert.equal(resolveTypedPlayer('Gary Payton II').player.name, 'Gary Payton II');
assert.equal(resolveTypedPlayer('Tim Hardaway Jr.').player.name, 'Tim Hardaway Jr.');
assert.equal(resolveTypedPlayer('micheal jordan').player.name, 'Michael Jordan');
let previousDay = [];
const distinctPrompts = new Set();
for (let offset = 0; offset < 30; offset++) {
  const date = new Date(Date.UTC(2026, 11, 29 + offset)).toISOString().slice(0, 10);
  const prompts = getDeepCutRoundPrompts({ dateKey: date });
  assert.equal(prompts.length, 7);
  assert.equal(new Set(prompts.map(prompt => prompt.id)).size, 7);
  for (const prompt of prompts) {
    assert.equal(previousDay.includes(prompt.id), false, 'Back-to-back prompt repeat');
    if (!distinctPrompts.has(prompt.id)) assert.equal(getRarestValidPlayer(prompt).rarestAnswer.points, 100);
    distinctPrompts.add(prompt.id);
  }
  previousDay = prompts.map(prompt => prompt.id);
}
const date = '2026-12-30';
const prompts = getDeepCutRoundPrompts({ dateKey: date });
const answer = getRarestValidPlayer(prompts[0]).rarestAnswer;
assert.equal(verifyDailyResult('deep-cut', date, { answers: [answer.id, null, null, null, null, null, null] }, date).score, 100);
assert.equal(verifyDailyResult('deep-cut', date, { answers: [answer.id, answer.id, null, null, null, null, null] }, date), null);
assert.equal(verifyDailyResult('deep-cut', '2026-12-29', { answers: Array(7).fill(null) }, date), null);
console.log(`Shotclock: ${matched} exact unique names, ${distinctPrompts.size} attainable 100-point prompts, no adjacent repeats in 30 dates.`);

const capFixture = roomManager.createRoom({ hostName: 'Cap A', hostSocketId: 'cap-a', playStyle: 'local',
  initialSettings: { mode: 'salary-cap', startingBudget: 15, salaryCapExclusive: true } });
roomManager.startDraft(capFixture, 'cap-a');
roomManager.clearTimers(capFixture);
const capBoard = capFixture.salaryCap;
let blockedPicks = 0;
for (let game = 0; game < 60; game++) {
  const tiers = buildSalaryCapBoard('all-time', 7);
  const seats = Array.from({ length: game % 2 ? 2 : 6 }, (_, index) => ({ id: String(index), budget: 15, capPicks: [] }));
  const claimed = {};
  for (let round = 0; round < 5; round++) {
    const order = round % 2 ? [...seats].reverse() : seats;
    for (const seat of order) {
      const candidates = tiers.flatMap(tier => tier.players.map(player => ({ player, cost: tier.cost })));
      const affordable = candidates.filter(({ player, cost }) => !claimed[player.id] && cost <= seat.budget - 4 + round);
      const costDecisions = new Map();
      const feasible = affordable.filter(({ player, cost }) => {
        if (!costDecisions.has(cost)) costDecisions.set(cost, canCompleteExclusiveBoard(tiers, claimed, seats, 5, seat.id, player.id));
        return costDecisions.get(cost);
      });
      assert.ok(feasible.length > 0, 'Every legal prefix has a completion');
      blockedPicks += affordable.length - feasible.length;
      const { player, cost } = feasible[Math.floor(Math.random() * feasible.length)];
      claimed[player.id] = true;
      seat.budget -= cost;
      seat.capPicks.push(player.id);
    }
  }
  for (const seat of seats) assert.ok(seat.budget >= 0 && seat.capPicks.length === 5);
  assert.equal(Object.keys(claimed).length, seats.length * 5);
}
assert.ok(blockedPicks > 0);
assert.ok(capBoard.cap === 15);
console.log(`Exclusive cap: 60 seeded boards reached legal complete rosters, ${blockedPicks} individually affordable but infeasible options refused.`);

const benchResults = { games: 0, spend: 0, low: Infinity, high: 0, versusMid: 0, versusRandom: 0, versusStars: 0 };
const auditSeeds = 100;
const originalBuild = process.argv.includes('--quick') ? 12 : auditSeeds;
for (let seed = 1; seed <= originalBuild; seed++) {
  const beforeBoard = Math.random;
  Math.random = mulberry32(seed);
  const tiers = buildSalaryCapBoard('all-time', 5);
  Math.random = beforeBoard;
  const pickIds = chooseCapSquad(tiers, 5, 15);
  const board = tiers.flatMap(tier => tier.players.map(player => ({ player, cost: tier.cost })));
  const cost = pickIds.reduce((total, id) => total + board.find(entry => entry.player.id === id).cost, 0);
  assert.equal(new Set(pickIds).size, 5);
  assert.ok(cost <= 15 && cost > 5);
  benchResults.games++;
  benchResults.spend += cost;
  benchResults.low = Math.min(cost, benchResults.low);
  benchResults.high = Math.max(cost, benchResults.high);
  const ourPlayers = pickIds.map(id => board.find(entry => entry.player.id === id).player);
  const mid = tiers.find(tier => tier.cost === 3).players;
  const stars = [5, 4, 3, 2, 1].map((cost, index) => tiers.find(tier => tier.cost === cost).players[index]);
  const random = [1, 1, 1, 1, 1];
  for (let n = 0; n < 10; n++) {
    const slots = random.flatMap((value, index) => value < 5 ? [index] : []);
    random[slots[Math.floor(Math.random() * slots.length)]]++;
  }
  const randomPlayers = random.map((cost, index) => tiers.find(tier => tier.cost === cost).players[index]);
  for (const [field, opponents] of [['versusMid', mid], ['versusRandom', randomPlayers], ['versusStars', stars]]) {
    const outer = Math.random;
    Math.random = mulberry32(seed + 1762);
    const won = simulateShowdown([makeTeam('CPU', ourPlayers), makeTeam('Baseline', opponents)], true, 7).championId === 'CPU';
    Math.random = outer;
    benchResults[field] += Number(won);
  }
}
console.log('Shared cap paired simulations:', JSON.stringify(benchResults));

assert.equal(verifyDailyResult('dynasty', date, { lineups: Array(1).fill(Array(5).fill('fake')) }, date), null);
const openingDynasty = { builds: 0, seriesWins: 0 };
for (let day = 20; day <= 28; day++) {
  const dateKey = `2026-12-${day}`;
  const tiers = buildDailySalaryCapBoard(dateKey);
  const outcomes = (positionsRemaining, spend, squad) => {
    if (positionsRemaining === 0) {
      if (spend !== 15) return;
      const boss = buildDynastyBoss(1, dateKey, Object.values(squad).map(player => player.id));
      const result = simulateDynastySeries(squad, boss, 1, dateKey);
      openingDynasty.builds++;
      openingDynasty.seriesWins += Number(result.won);
      assert.ok(result.fit);
      assert.equal(result.seriesScore, `${result.userWins}-${result.bossWins}`);
      return;
    }
    const index = positions.length - positionsRemaining;
    for (const tier of tiers) {
      if (spend + tier.cost + positionsRemaining - 1 > 15) continue;
      outcomes(positionsRemaining - 1, spend + tier.cost,
        { ...squad, [positions[index]]: { ...tier.players[index], capCost: tier.cost } });
    }
  };
  outcomes(5, 0, {});
}
assert.equal(openingDynasty.builds, 3429);
console.log('Dynasty opening exact-cap builds:', JSON.stringify(openingDynasty));

const sameSheet = PLAYERS[0];
const mystery = roomManager.createRoom({ hostName: 'Seed', hostSocketId: 'g18', playStyle: 'local',
  initialSettings: { mode: 'mystery-stats' } });
const bot = { ...mystery.managers[0], budget: 20, roster: createEmptyRoster(5) };
const activeSeed = Math.random;
Math.random = mulberry32(42);
const visibleValuation = roomManager.estimateBotMaxWilling(bot, sameSheet, mystery);
Math.random = mulberry32(42);
assert.equal(roomManager.estimateBotMaxWilling(bot, { ...sameSheet, ovr: 60, primaryPos: 'C', tier: 'C', ratings: { offense: 20 } }, mystery), visibleValuation);
Math.random = activeSeed;

const duel = roomManager.createRoom({ hostName: 'Duel fixture', hostSocketId: 'duel-local', playStyle: 'local',
  initialSettings: { mode: 'deep-cut-duel' } });
roomManager.startDraft(duel, 'duel-local');
roomManager.finishDeepCutDuel(duel);
assert.equal(duel.deepCut.winnerId, null);
assert.equal(duel.deepCut.standings[0].rank, duel.deepCut.standings[1].rank);
assert.ok(Object.values(duel.sessionStats).every(seat => seat.titles === 0));
console.log('Hidden-stat CPU parity and 0–0 Duel settlement checked.');

const selected = positions.map(pos => PLAYERS.filter(player => player.primaryPos === pos && player.ovr >= 90));
const clock = label => label.split(':').map(Number).reduce((minutes, seconds) => minutes * 60 + seconds);
const regressionGames = process.argv.includes('--quick') ? 300 : 10_000;
const minutesFor = (box, expected) => assert.equal(box.reduce((sum, row) => sum + row.min, 0), expected);
let overtimes = 0;
for (let index = 0; index < regressionGames; index++) {
  const teams = ['A', 'B'].map(name => makeTeam(name, selected.map(pool => pool[Math.floor(Math.random() * pool.length)])));
  const series = simulateShowdown(teams, true, 1, { injuriesEnabled: false }).series;
  const game = series.games[0];
  const boxA = game.boxScoreA;
  const boxB = game.boxScoreB;
  minutesFor(boxA, game.overtime ? 265 : 240);
  minutesFor(boxB, game.overtime ? 265 : 240);
  assert.notEqual(game.scoreA, game.scoreB);
  assert.equal(boxA.reduce((sum, player) => sum + player.pts, 0), game.scoreA);
  assert.equal(boxB.reduce((sum, player) => sum + player.pts, 0), game.scoreB);
  let last;
  for (const event of game.plays) {
    if (last?.quarter === event.quarter) assert.ok(clock(last.clock) >= clock(event.clock));
    if (last && event.quarter === 'OT' && last.quarter !== 'OT') assert.equal(last.scoreA, last.scoreB);
    last = event;
  }
  assert.equal(last.scoreA, game.scoreA);
  assert.equal(last.scoreB, game.scoreB);
  if (game.overtime) overtimes++;
  const mvp = (game.winnerId === 'A' ? boxA : boxB).find(row => row.playerId === series.mvp.playerId);
  assert.equal(series.mvp.statLine, `${mvp.pts.toFixed(1)} PPG • ${mvp.reb.toFixed(1)} RPG • ${mvp.ast.toFixed(1)} APG`);
}
assert.ok(overtimes > 0);
console.log(`Simulation invariants: ${regressionGames} games, ${overtimes} overtime games, no clock, score, workload or MVP discrepancies.`);
roomManager.clearTimers(capFixture);
Math.random = originalRandom;
