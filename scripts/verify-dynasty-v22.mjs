import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { getEasternGraceDate, getTodayDateKey, nextEasternMidnight } from '../shared/dailyCalendar.js';
import { dynastyIdentity, dynastyRosterAllowed } from '../shared/dynastyLineup.js';
import { getDynastyV22Board } from '../server/dynastyDraft.js';
import { calibrateDynasty, dynastyGame, powerForMatchup, decideDynastyStop } from '../server/dynastySimulation.js';
import { applyDynastyV22Action, newDynastyV22Attempt, publicV22Board } from '../server/dynastyRun22.js';
import { buildV22Opponent } from '../server/dynastyDraft.js';

function assertPublic(value) {
  if (!value || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) {
    assert.ok(!/^(?:ovr|overall|ratings|rngKey|fitIssues|predicted|receipts?|log)$/i.test(key), `Private field: ${key}`);
    assertPublic(child);
  }
}

function assertScore(game) {
  assert.equal(game.yourBox.reduce((total, row) => total + row.pts, 0), game.scoreFor);
  assert.equal(game.theirBox.reduce((total, row) => total + row.pts, 0), game.scoreAgainst);
  assert.equal(game.userWon, game.scoreFor > game.scoreAgainst);
  assert.ok(game.scoreFor !== game.scoreAgainst);
  for (const row of [...game.yourBox, ...game.theirBox]) {
    assert.ok(row.min > 0 && row.min <= (game.overtime ? 58 : 48));
    assert.ok(row.ftm >= 0);
    assert.ok(row.fgm <= row.fga && row.tpm <= row.tpa);
    assert.equal(row.pts, 2 * row.fgm + row.tpm + row.ftm);
  }
}

const seed = 'K7P9X2';
const randomBoard = getDynastyV22Board('random', seed);
const randomEnv = { mode: 'random', dateKey: null, seed, clientId: 'dynasty-random-test' };
const calibration = calibrateDynasty(randomBoard, randomBoard.seed);
const opening = calibration.records.filter(item => item.spend <= randomBoard.schedule.rule.budget);
const lineup = opening.toSorted((a, b) => powerForMatchup(b.fit, calibration.stages[0].arch, randomBoard.schedule.rule) - powerForMatchup(a.fit, calibration.stages[0].arch, randomBoard.schedule.rule))[0].players;
const opponent = buildV22Opponent(randomBoard, randomBoard.seed, 1);
const sample = dynastyGame(randomBoard, lineup, opponent, newDynastyV22Attempt(randomEnv), calibration,
  { ranked: false }, 1);
assertScore(sample);
assert.deepEqual(sample, dynastyGame(randomBoard, lineup, opponent, newDynastyV22Attempt(randomEnv), calibration,
  { ranked: false }, 1));
assertPublic(publicV22Board(randomBoard));
assert.equal(new Set(randomBoard.players.map(dynastyIdentity)).size, 25);

function play(seed, roster) {
  const env = { ...randomEnv, seed };
  const state = newDynastyV22Attempt(env);
  let view = applyDynastyV22Action(state, { type: 'start' }, env);
  const advance = fields => {
    view = applyDynastyV22Action(state, { ...fields, revision: view.revision }, env);
    assert.ok(view, JSON.stringify(fields));
    if (view.status !== 'complete') assertPublic(view);
  };
  for (let tries = 0; tries < 75 && view.status !== 'complete'; tries++) {
    if (view.status === 'champion') advance({ type: 'offseason-select', defend: true });
    else if (view.status === 'coach') {
      assert.ok(view.options.length);
      assert.ok(view.series.games.length < 7);
      advance({ type: 'choose-coaching', choiceId: view.options[0].id });
    } else if (view.status === 'offseason' && !view.offseason.perkPicked) {
      advance({ type: 'offseason-select', perkId: view.offseason.perkOffers[0].id, replacePerkId: view.perks[0]?.id });
    } else if (view.status === 'offseason' && !view.offseason.faPicked) {
      const scouted = view.offseason.boss.squad;
      const fa = view.offseason.freeAgents[0];
      assert.ok(!scouted.some(player => dynastyIdentity(player) === dynastyIdentity(fa)));
      advance({ type: 'offseason-select', faId: fa.id });
      assert.deepEqual(view.offseason.boss.squad, scouted);
    } else {
      const scouted = view.offseason?.boss.squad || view.boss.squad;
      advance({ type: 'submit-lineup', lineupIds: roster, schemeId: 'grit-and-grind' });
      assert.deepEqual(view.boss.squad, scouted);
    }
  }
  assert.equal(view.status, 'complete');
  assert.equal(view.report?.fit.roster.length, 5);
  assert.ok(view.report.fit.roster.every(p => p.overall > 0));
  assert.ok(Math.abs(view.report.distribution.reduce((a, b) => a + b, 0) - 1) < 1e-10);
  for (const round of view.roundResults) round.games.forEach(assertScore);
  return { view, receipt: state.receipt };
}
const roster = lineup.map(player => player.id);
const firstPlay = play(seed, roster);
assert.deepEqual(firstPlay, play(seed, roster));
console.log(`Seeded exact replay, public projection, opponent scouting and real score accounting passed (round ${firstPlay.view.round}).`);

const game = (forScore, againstScore, star = 20) => ({ scoreFor: forScore, scoreAgainst: againstScore,
  userWon: forScore > againstScore, theirBox: [{ pts: star }], fitIssues: [] });
const pause = (games, wins, losses, { round = 1, target = 4, id = 'R00', decisions = [] } = {}) =>
  decideDynastyStop({ games, wins, losses, round, target, rule: { id }, decisions });
const win = game(111, 95), loss = game(95, 111), narrow = game(111, 108);
assert.equal(pause([loss], 0, 1), 'ambush');
assert.equal(pause([win, loss], 1, 1), 'pivot');
assert.equal(pause([win, win, loss], 2, 1), 'swing');
assert.equal(pause([win, win, win], 3, 0), null);
assert.equal(pause([win, win, win, win], 4, 0), null);
assert.equal(pause([win, win, loss, loss], 2, 2, { round: 4 }), 'counter');
assert.equal(pause([win, win, loss, loss], 2, 2, { id: 'R21' }), 'counter');
assert.equal(pause([win, loss, loss, loss], 1, 3), 'clutch');
assert.equal(pause([win, loss, win, loss, narrow, loss], 3, 3), 'clutch');
assert.equal(pause([win, loss, loss], 1, 2, { target: 3, id: 'R17' }), 'clutch');
assert.equal(pause([loss], 0, 1, { id: 'R22' }), null);
console.log('Coaching phase checks passed for ambush, pivot, swing, sweep, Finals and Chess Match counters, match point, best-of-five and pregame scheme rules.');

const spring = new Date('2027-03-14T06:59:59Z');
assert.equal(getEasternGraceDate(spring), '2027-03-13');
assert.equal(getEasternGraceDate(new Date('2027-03-14T07:00:00Z')), '2027-03-14');
assert.equal(nextEasternMidnight(spring), Date.parse('2027-03-15T04:00:00Z'));
assert.equal(getEasternGraceDate(new Date('2027-11-07T07:59:59Z')), '2027-11-06');
assert.equal(getEasternGraceDate(new Date('2027-11-07T08:00:00Z')), '2027-11-07');
assert.equal(nextEasternMidnight(new Date('2027-11-07T04:00:00Z')), Date.parse('2027-11-08T05:00:00Z'));
console.log('Midnight and 3 AM Eastern passed both DST transitions.');

const fixture = await mkdtemp(join(tmpdir(), 'hoopduel-dynasty-v22-'));
const port = 21948;
const origin = `http://127.0.0.1:${port}`;
const pgTestUrl = process.env.HOOPDUEL_PG_TEST_URL;
if (pgTestUrl) {
  const target = new URL(pgTestUrl);
  assert.ok(['127.0.0.1','localhost','[::1]'].includes(target.hostname));
  assert.match(target.pathname, /^\/hoopduel_audit/);
}
const processEnv = { ...process.env, PORT: String(port), DATABASE_URL: pgTestUrl || '', SUPABASE_DB_URL: '',
  HOOPDUEL_LOCAL_DATA_FILE: join(fixture, 'data.json'), NODE_ENV: 'test' };
let server;
let errorLog = '';
async function stop() {
  if (!server || server.exitCode !== null || server.signalCode) return;
  await new Promise(resolve => { server.once('exit', resolve); server.kill('SIGTERM'); });
}
async function start() {
  server = spawn(process.execPath, ['server/index.js'], { env: processEnv, stdio: ['ignore','ignore','pipe'] });
  server.stderr.on('data', data => { errorLog += data; });
  for (let attempt = 0; attempt < 100; attempt++) {
    const health = await fetch(`${origin}/api/health`).then(response => response.json(), () => null);
    if (health?.ok && (!pgTestUrl || health.leaderboardStorage === 'postgres')) return;
    await setTimeout(50);
  }
  assert.fail(errorLog || 'Isolated local server did not start');
}

try {
  await start();
  const dateKey = getTodayDateKey();
  const clientId = 'dynasty-ranked-test-client';
  const context = { mode: 'daily', dateKey, clientId };
  async function send(type, fields = {}, scope = context) {
    const response = await fetch(`${origin}/api/dynasty/v22/attempt`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...scope, type, ...fields }),
    });
    return { status: response.status, ...(await response.json()) };
  }
  const response = await fetch(`${origin}/api/dynasty/v22/board?mode=daily&dateKey=${dateKey}`);
  assert.equal(response.status, 200);
  const { board } = await response.json();
  assertPublic(board);
  assert.equal((await send('sync')).attempt, null);
  const { attempt } = await send('start');
  assertPublic(attempt);
  assert.equal(attempt.revision, 0);
  assert.deepEqual((await send('start')).attempt, attempt);
  assert.equal((await send('submit-lineup', { revision: 0, lineupIds: Array(5).fill(board.rows[0].players[0].id) })).status, 422);
  const dailyBoard = getDynastyV22Board('daily', dateKey);
  const legal = calibrateDynasty(dailyBoard, dailyBoard.seed).records
    .find(item => dynastyRosterAllowed(item.players, dailyBoard.schedule.rule, board.rule.budget));
  assert.ok(legal);
  const action = { revision: 0, lineupIds: legal.players.map(player => player.id), schemeId: 'grit-and-grind' };
  const outcomes = await Promise.all([send('submit-lineup', action), send('submit-lineup', action)]);
  assert.deepEqual(outcomes.map(item => item.status).sort(), [200,409]);
  const latest = outcomes.find(item => item.ok).attempt;
  assert.deepEqual(outcomes.find(item => item.stale).attempt, latest);
  await stop();
  await start();
  assert.deepEqual((await send('sync')).attempt, latest);
  const forged = await fetch(`${origin}/api/leaderboard/dynasty`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dateKey, clientId, name: 'Fixture', audience: 'global', score: 30 }),
  });
  assert.equal(forged.status, 422);
  let view = latest;
  async function move(type, fields = {}) {
    const result = await send(type, { ...fields, revision: view.revision });
    assert.equal(result.status, 200, JSON.stringify(result));
    view = result.attempt;
  }
  for (let moves = 0; moves < 35 && view.status !== 'complete'; moves++) {
    if (view.status === 'champion') await move('finish');
    else if (view.status === 'coach') await move('choose-coaching', { choiceId: view.options[0].id });
    else if (view.status === 'offseason' && !view.offseason.perkPicked) {
      await move('offseason-select', { perkId: view.offseason.perkOffers[0].id, replacePerkId: view.perks[0]?.id });
    } else if (view.status === 'offseason' && !view.offseason.faPicked) {
      await move('offseason-select', { faId: view.offseason.freeAgents[0].id });
    } else await move('submit-lineup', { lineupIds: action.lineupIds, schemeId: 'grit-and-grind' });
  }
  assert.equal(view.status, 'complete');
  const completed = await fetch(`${origin}/api/leaderboard/dynasty`, {
    method: 'POST', headers: {'Content-Type':'application/json'},
    body: JSON.stringify({ dateKey, clientId, name: 'Fixture', audience: 'global', score: view.rings }),
  });
  assert.equal(completed.status, 200, await completed.text());
  const official = (await send('sync')).attempt;
  assert.equal(official.report.measured, 1);
  assert.equal(official.report.source, 'Verified and estimated finishes');
  console.log(`HTTP private fields, one attempt, illegal lineups, stale revisions, concurrency, ${pgTestUrl ? 'Postgres' : 'durable local'} resume and official leaderboard posting passed.`);
} finally {
  await stop();
  await rm(fixture, { recursive: true, force: true });
}
