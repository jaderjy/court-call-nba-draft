// Career records for live drafts, lobby presets, the Weekly Front Office Cup, rivals and hidden daily crew scores.
// Set HOOPDUEL_PG_TEST_URL to a disposable local database to run the same checks on Postgres.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { io } from 'socket.io-client';
import { buildFrontOffice, weekStartOf } from '../server/frontOffice.js';
import { getEasternGraceDate, getTodayDateKey } from '../shared/dailyCalendar.js';
import { getFinal24DailyPuzzle, validateFinal24PartialPick, validateFinal24Submission } from '../shared/final24Engine.js';
import { sanitizeLobbyPresets } from '../shared/lobbyPresets.js';
import { ALL_NBA_DIRECTORY } from '../shared/soloEngine.js';

const pgUrl = process.env.HOOPDUEL_PG_TEST_URL || '';
if (pgUrl) assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(new URL(pgUrl).hostname), 'Use a disposable local database');

// 1. Cup points and rivals
{
  assert.equal(weekStartOf('2027-01-04'), '2027-01-04');
  assert.equal(weekStartOf('2027-01-10'), '2027-01-04');
  const row = (who, dateKey, score, extra = {}) => ({ clientId: who, userId: null, name: who, dateKey, score, tiebreaker: 0, at: 1, ...extra });
  const days = ['04', '05', '06', '07', '08', '09', '10'].map((day) => `2027-01-${day}`);
  const activity = {
    // Ann wins all but the last two days. Scores jump by 100x midweek, as a scoring change would.
    final24: days.flatMap((day, i) => [row('ann', day, i < 5 ? 50 * (i > 2 ? 100 : 1) : 1), row('bob', day, i < 5 ? 40 : 2), row('cy', day, 0)]),
    dynasty: [row('ann', days[0], 2), row('bob', days[0], 2)],
    drafts: [
      { clientId: 'bob', userId: null, name: 'bob', dateKey: days[1], matchId: 'M1', place: 1, at: 1 },
      { clientId: 'bob2', userId: null, name: 'Bobby', dateKey: days[1], matchId: 'M2', place: 1, at: 2 },
      { clientId: 'ann', userId: null, name: 'ann', dateKey: days[1], matchId: 'M2', place: 2, at: 2 },
    ],
    links: [{ clientId: 'bob', userId: 'U' }, { clientId: 'bob2', userId: 'U' }],
  };
  const sunday = buildFrontOffice(activity, { openDate: days[6], clientIds: ['ann'] });
  const ann = sunday.cup.rows.find((item) => item.isYou);
  // Sunday is still open: five firsts and a second leave five firsts. Tied Dynasty scores share first place.
  assert.deepEqual(ann, { rank: 1, name: 'ann', isYou: true, final24: 50, dynasty: 10, drafts: 7, total: 67 });
  const bob = sunday.cup.rows.find((item) => item.name === 'Bobby');
  assert.deepEqual([bob.final24, bob.dynasty, bob.drafts], [38, 10, 10], 'Two browsers on one account are one person, and a solo draft pays nothing');
  assert.deepEqual(sunday.rivals.find((pair) => pair.rival === 'Bobby'), { name: 'ann', rival: 'Bobby', isYou: true, wins: 5, losses: 2, ties: 1 });
  assert.ok(sunday.rivals.every((pair) => pair.isYou));
  const monday = buildFrontOffice(activity, { openDate: '2027-01-11' });
  assert.equal(monday.cup.weekStart, '2027-01-11');
  assert.deepEqual(monday.cup.rows, []);
  assert.deepEqual(monday.cup.lastWinners, ['ann']);
  assert.ok(!JSON.stringify(monday).includes('bob2'), 'No identities in the result');

  const preset = { name: ' Friday  night ', settings: { mode: 'salary-cap', rosterSize: 5, startingBudget: 999, evil: 'x' } };
  assert.deepEqual(sanitizeLobbyPresets([preset]), [{ name: 'Friday night', settings: { mode: 'salary-cap', rosterSize: 5, startingBudget: 120 } }]);
  assert.equal(sanitizeLobbyPresets([preset, preset, preset]), null);
  assert.equal(sanitizeLobbyPresets([{ name: '', settings: preset.settings }]), null);
}
console.log('1/4 Cup, rival and preset rules passed.');

const port = await new Promise((resolve) => {
  const probe = createServer().listen(0, '127.0.0.1', () => {
    const { port: free } = probe.address();
    probe.close(() => resolve(free));
  });
});
const origin = `http://127.0.0.1:${port}`;
const fixture = await mkdtemp(join(tmpdir(), 'hoopduel-crews-'));
const server = spawn(process.execPath, ['server/index.js'], {
  env: { ...process.env, PORT: String(port), FINAL24_DRAFT_START_TEST: '2099-01-01', DATABASE_URL: pgUrl, SUPABASE_DB_URL: '', SUPABASE_URL: '', AUTH_TEST_MODE: '1', NODE_ENV: 'test',
    PUBLIC_URL: '', HOOPDUEL_LOCAL_DATA_FILE: join(fixture, 'data.json') },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let log = '';
for (const stream of [server.stdout, server.stderr]) stream.on('data', (chunk) => { log += chunk; });
const sockets = [];

async function until(condition, description, timeout = 15_000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const value = await condition();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
  assert.fail(description);
}

// A browser: one cookie jar for HTTP and its socket.
function browser(clientId) {
  const jar = new Map();
  const cookie = () => [...jar].map(([key, value]) => `${key}=${value}`).join('; ');
  const me = {
    clientId, state: null, socket: null, identity: undefined,
    async api(path, body, method = body ? 'POST' : 'GET') {
      const res = await fetch(origin + path, {
        method, headers: { cookie: cookie(), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body),
      });
      for (const line of res.headers.getSetCookie()) {
        const [key, ...value] = line.split(';')[0].split('=');
        if (value.join('=')) jar.set(key, value.join('='));
        else jar.delete(key);
      }
      return { status: res.status, body: await res.json() };
    },
    async connect({ cookies = cookie() } = {}) {
      me.socket?.disconnect();
      me.identity = undefined;
      me.socket = io(origin, { transports: ['websocket'], forceNew: true, extraHeaders: { cookie: cookies } });
      sockets.push(me.socket);
      me.socket.on('room:state', (state) => { me.state = state; });
      me.socket.on('auth:identity', ({ userId }) => { me.identity = userId; });
      await until(() => me.identity !== undefined, 'Socket identity arrives');
    },
    async send(event, payload = {}) {
      const reply = await me.socket.timeout(5000).emitWithAck(event, payload);
      assert.equal(reply.ok, true, `${event}: ${reply.error}`);
      return reply;
    },
    seat: () => me.state.managers.find((manager) => manager.isYou && !manager.isBot),
    async signup(email) {
      const { body } = await me.api('/api/auth/signup', { email, password: 'password123', displayName: email.split('@')[0] });
      assert.equal(body.ok, true, JSON.stringify(body));
      me.userId = body.user.id;
    },
  };
  return me;
}

async function playDraft(host, guests, settings) {
  const created = await host.send('room:create', { hostName: host.name, memberId: host.clientId, cpu: guests.length === 0,
    initialSettings: { mode: 'salary-cap', startingBudget: 15, seriesLength: 1, ...settings } });
  for (const guest of guests) await guest.send('room:join', { code: created.code, name: guest.name, memberId: guest.clientId });
  await host.send('room:start');
  const everyone = [host, ...guests];
  await until(() => everyone.every((player) => player.state?.code === created.code && player.state.salaryCap), 'Boards open');
  for (const [index, player] of everyone.entries()) {
    const cost = index ? 2 : 3;
    const playerIds = player.state.salaryCap.tiers.find((tier) => tier.cost === cost).players.map((item) => item.id);
    await player.send('cap:submit', { managerId: player.seat().id, playerIds });
  }
  await until(() => everyone.every((player) => player.state.phase === 'prep'), 'Prep opens');
  for (const player of everyone) await player.send('prep:ready', { managerId: player.seat().id });
  await until(() => host.state.showdownPlayback, 'Showdown opens');
  const { matchId, completed } = host.state.showdownPlayback;
  await host.send('showdown:skip', { matchId, completedGames: completed, skipAll: true });
  for (const guest of guests) await guest.socket.timeout(5000).emitWithAck('showdown:skip', { matchId, completedGames: completed, skipAll: true });
  await until(() => host.state.showdownPlayback?.stage === 'final', 'Match ends', 40_000);
  return { matchId, hostWon: host.state.simulation.championId === host.seat().id };
}

function findTrio(puzzle) {
  const locked = new Set(puzzle.lockedPair.map((player) => player.id));
  const ids = ALL_NBA_DIRECTORY.map((player) => player.id)
    .filter((id) => !locked.has(id) && validateFinal24PartialPick(puzzle, [null, null, null], 0, id).ok);
  const extend = (slots, depth, from) => {
    if (depth === 3) return validateFinal24Submission(puzzle, slots).ok ? slots : null;
    for (let i = from; i < ids.length; i++) {
      const pick = validateFinal24PartialPick(puzzle, slots, slots.indexOf(null), ids[i]);
      const trio = pick.ok && extend(pick.recalledIds, depth + 1, i + 1);
      if (trio) return trio;
    }
    return null;
  };
  return extend([null, null, null], 0, 0);
}

try {
  await until(() => fetch(`${origin}/api/health`).then((res) => res.ok, () => false), `Server starts: ${log}`);
  const run = Math.random().toString(36).slice(2, 8);
  const crew = `CREW${run}`.toUpperCase().slice(0, 10);
  const host = Object.assign(browser(`hostclient_${run}`), { name: 'Hana' });
  const pal = Object.assign(browser(`palclient_${run}`), { name: 'Pat' });
  for (const player of [host, pal]) await player.api(`/api/daily-status?clientId=${player.clientId}`);

  // 2. The socket reads the login cookie, and only a valid one
  await host.connect();
  assert.equal(host.identity, null, 'Guests have no account');
  await host.signup(`hana_${run}@example.test`);
  await host.connect({ cookies: 'hd_at=forged.token.value' });
  assert.equal(host.identity, null, 'A forged login is ignored');
  await host.connect();
  assert.equal(host.identity, host.userId);
  await pal.connect();

  const handle = `hana_${run}`;
  await host.api('/api/account/profile', { displayName: 'Hana', avatarUrl: '', handle, isPublic: true }, 'PATCH');
  const career = async (name) => (await pal.api(`/api/gm/${name}`)).body;
  assert.equal((await career(handle)).stats.liveDrafts.draftsPlayed, 0);

  const crewDraft = await playDraft(host, [pal], { leagueCode: crew });
  await until(async () => (await career(handle)).stats.liveDrafts.recent.length === 1, 'Crew draft lands on the profile');
  await playDraft(host, []);
  const profile = await until(async () => {
    const found = await career(handle);
    return found.stats.liveDrafts.recent.length === 2 ? found : null;
  }, 'Solo draft lands on the profile');
  assert.equal(profile.stats.liveDrafts.draftsPlayed, 2, 'A crew draft is not counted twice');
  const [, crewRow] = profile.stats.liveDrafts.recent;
  assert.equal(crewRow.won, crewDraft.hostWon);
  assert.equal(crewRow.place, crewDraft.hostWon ? 1 : 2);
  assert.equal(crewRow.teams, 2);
  assert.ok(!JSON.stringify(profile).includes(host.clientId));

  // A guest's drafts follow them when they sign up
  await pal.signup(`pat_${run}@example.test`);
  assert.equal((await pal.api('/api/auth/claim-guest', { clientId: pal.clientId })).body.ok, true);
  await pal.api('/api/account/profile', { displayName: 'Pat', avatarUrl: '', handle: `pat_${run}`, isPublic: true }, 'PATCH');
  assert.equal((await career(`pat_${run}`)).stats.liveDrafts.recent.length, 1, 'Guest drafts move to the new account');
  console.log('2/4 Career records passed.');

  // 3. Presets
  const savePresets = (lobbyPresets) => host.api('/api/account/preferences', { lobbyPresets }, 'PATCH');
  const preset = (name) => ({ name, settings: { ...host.state.settings } });
  assert.equal((await savePresets([preset('One'), preset('Two')])).status, 200);
  assert.equal((await savePresets([preset('1'), preset('2'), preset('3')])).status, 400, 'Two presets at most');
  await host.api('/api/account/preferences', { theme: 'dark' }, 'PATCH');
  const saved = (await host.api('/api/me')).body.profile.preferences.lobbyPresets;
  assert.deepEqual(saved.map((item) => item.name), ['One', 'Two'], 'Presets survive other preference changes');
  await host.send('room:create', { hostName: 'Hana', memberId: host.clientId });
  await host.send('room:updateSettings', { ...saved[0].settings });
  await until(() => host.state.settings.mode === 'salary-cap' && host.state.settings.startingBudget === 15, 'A preset applies in the lobby');
  assert.ok(!JSON.stringify(await career(handle)).includes('lobbyPresets'), 'Presets stay off the public profile');
  console.log('3/4 Lobby presets passed.');

  // 4. Crew page data
  const office = (await host.api(`/api/league/${crew}/front-office`)).body;
  const me = office.cup.rows.find((row) => row.isYou);
  if (getTodayDateKey() === getEasternGraceDate()) {
    assert.deepEqual([me.drafts, me.total], crewDraft.hostWon ? [10, 10] : [7, 7]);
    assert.equal(office.cup.rows.length, 2);
  }
  assert.deepEqual(office.rivals, [{ name: me?.name ?? 'Hana', rival: 'Pat', isYou: true, wins: Number(crewDraft.hostWon), losses: Number(!crewDraft.hostWon), ties: 0 }]);
  for (const secret of [host.clientId, pal.clientId, host.userId]) assert.ok(!JSON.stringify(office).includes(secret));

  const dateKey = getTodayDateKey();
  const recalledIds = findTrio(getFinal24DailyPuzzle(dateKey));
  await host.api('/api/final24/attempt', { type: 'start', dateKey });
  await host.api('/api/final24/attempt', { type: 'submit', dateKey, recalledIds, playId: 'flare' });
  const { attempt } = (await host.api('/api/final24/attempt', { type: 'bank', dateKey })).body;
  const post = await host.api('/api/leaderboard/final24', {
    dateKey, name: 'Hana', audience: 'group', groupCode: crew, score: attempt.officialResult.score, clientId: host.clientId,
  });
  assert.equal(post.status, 200, JSON.stringify(post.body));
  const daily = async (player) => (await player.api(`/api/league/${crew}/daily?dateKey=${dateKey}`)).body;
  const mine = await daily(host);
  assert.equal(mine.final24.finished, true);
  assert.equal(mine.final24.rows[0].isYou, true);
  assert.deepEqual(mine.dynasty, { finished: false, played: 0, rows: [] });
  assert.deepEqual((await daily(pal)).final24, { finished: false, played: 1, rows: [] }, 'Scores stay hidden until you finish');
  assert.equal((await host.api('/api/league/bad-code!/front-office')).status, 400);

  // Deleting an account removes its career and crew results
  const removed = await pal.api('/api/account', { confirmation: 'DELETE' }, 'DELETE');
  assert.equal(removed.status, 200, JSON.stringify(removed.body));
  assert.deepEqual((await host.api(`/api/league/${crew}/front-office`)).body.rivals, []);
  console.log(`4/4 Cup, rivals and hidden scores passed (${pgUrl ? 'Postgres' : 'local file'} storage).`);
} finally {
  for (const socket of sockets) socket.disconnect();
  server.kill();
  await rm(fixture, { recursive: true, force: true });
}
