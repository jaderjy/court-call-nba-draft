// "Beat My Draft" challenge links and crew pages, against an isolated server.
// Set HOOPDUEL_PG_TEST_URL to a disposable local database to run the same checks on Postgres.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { io } from 'socket.io-client';
import { RoomManager } from '../server/roomManager.js';

const pgUrl = process.env.HOOPDUEL_PG_TEST_URL || '';
if (pgUrl) assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(new URL(pgUrl).hostname), 'Use a disposable local database');

// 1. Every format replays its own random choices
{
  const manager = new RoomManager(() => {});
  const open = (settings, seats = 2) => {
    const room = manager.createRoom({ hostSocketId: 'host', hostName: 'Sender', initialSettings: settings });
    for (let i = 1; i < seats; i++) manager.addBot(room, 'host');
    assert.equal(manager.startDraft(room, 'host').ok, true);
    return room;
  };
  const replay = (source, seats = 2) => {
    const room = manager.createChallengeRoom({
      hostSocketId: 'friend', hostName: 'Friend',
      challenge: { id: 'unitunit12', ownerName: 'Sender', payload: {
        settings: { ...source.settings }, drafters: seats, team: null, board: structuredClone(source.boardLog),
      } },
    });
    assert.equal(room.managers.length, seats, 'CPUs fill the original seat count');
    assert.equal(manager.startDraft(room, 'friend').ok, true);
    return room;
  };
  for (const mode of ['blind-clue', 'open-auction', 'mystery-stats', 'sealed-bid']) {
    const source = open({ mode });
    const again = replay(source);
    assert.deepEqual(again.boardLog.deck, source.boardLog.deck, `${mode} keeps its lot order`);
    assert.equal(again.auction.player.id, source.auction.player.id);
  }
  for (const mode of ['team-auction', 'draft-class-auction']) {
    const source = open({ mode }, 3);
    for (let i = 0; i < 6; i++) manager.startNextTeamAuctionRound(source);
    const again = replay(source, 3);
    for (let i = 0; i < 6; i++) manager.startNextTeamAuctionRound(again);
    assert.equal(source.boardLog.spins.length, 7);
    assert.deepEqual(again.boardLog.spins, source.boardLog.spins, `${mode} keeps its spins`);
  }
  for (const salaryCapExclusive of [false, true]) {
    const source = open({ mode: 'salary-cap', salaryCapExclusive });
    const again = replay(source);
    assert.deepEqual(again.boardLog.capTiers, source.boardLog.capTiers, 'Salary cap keeps its board');
  }
  {
    const source = open({ mode: 'open-auction', packageDealsEnabled: true });
    for (let i = 0; i < 40 && !Object.keys(source.boardLog.packages).length; i++) manager.startNextAuctionRound(source);
    const again = replay(source);
    for (let i = 1; i < source.roundNumber; i++) manager.startNextAuctionRound(again);
    assert.deepEqual(again.boardLog.packages, source.boardLog.packages, 'Package deals return in the same round');
  }
  for (const room of manager.rooms.values()) manager.clearTimers(room);
  clearInterval(manager.cleanupInterval);
}
console.log('1/3 Boards replay across formats.');

const port = await new Promise((resolve) => {
  const probe = createServer().listen(0, '127.0.0.1', () => {
    const { port: free } = probe.address();
    probe.close(() => resolve(free));
  });
});
const origin = `http://127.0.0.1:${port}`;
const fixture = await mkdtemp(join(tmpdir(), 'hoopduel-stage3-'));
const server = spawn(process.execPath, ['server/index.js'], {
  env: { ...process.env, PORT: String(port), DATABASE_URL: pgUrl, SUPABASE_DB_URL: '', AUTH_TEST_MODE: '1', NODE_ENV: 'test',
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

async function connect(clientId) {
  const client = { clientId, socket: io(origin, { transports: ['websocket'], forceNew: true }), state: null };
  sockets.push(client.socket);
  client.socket.on('room:state', (state) => { client.state = state; });
  await until(() => client.socket.connected, 'Socket connects');
  return client;
}
const send = (client, event, payload = {}) => client.socket.timeout(5000).emitWithAck(event, payload);
async function ok(client, event, payload) {
  const reply = await send(client, event, payload);
  assert.equal(reply.ok, true, `${event}: ${reply.error}`);
  return reply;
}
const seat = (client) => client.state.managers.find((manager) => manager.isYou && !manager.isBot);

async function finishDraft(client) {
  await until(() => client.state?.salaryCap, 'Cap board opens');
  const playerIds = client.state.salaryCap.tiers.find((tier) => tier.cost === 3).players.map((player) => player.id);
  await ok(client, 'cap:submit', { managerId: seat(client).id, playerIds });
  await until(() => client.state.phase === 'prep', 'Prep opens');
  const prep = client.state;
  await ok(client, 'prep:ready', { managerId: seat(client).id });
  await until(() => client.state.showdownPlayback, 'Showdown opens');
  const { matchId, completed } = client.state.showdownPlayback;
  await ok(client, 'showdown:skip', { matchId, completedGames: completed, skipAll: true });
  await until(() => client.state.showdownPlayback?.stage === 'final', 'Match ends');
  return prep;
}
async function api(path, body) {
  const res = await fetch(origin + path, body ? {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  } : undefined);
  return { status: res.status, body: await res.json() };
}
const view = async (id, clientId) => (await api(`/api/challenge/${id}?clientId=${clientId}`)).body.challenge;

try {
  await until(() => fetch(`${origin}/api/health`).then((res) => res.ok, () => false), `Server starts: ${log}`);
  const run = Math.random().toString(36).slice(2, 8);
  const sender = await connect(`senderclient_${run}`);
  const friend = await connect(`friendclient_${run}`);
  const settings = { mode: 'salary-cap', startingBudget: 15, seriesLength: 3, leagueCode: `CREW${run}`.slice(0, 10) };
  const created = await ok(sender, 'room:create', { hostName: 'Sender', memberId: sender.clientId, cpu: true, initialSettings: settings });
  await ok(sender, 'room:start');
  const share = (extra = {}) => api('/api/challenge', {
    roomCode: created.code, matchId: sender.state.showdownPlayback?.matchId, managerId: seat(sender).id,
    clientToken: created.clientToken, clientId: sender.clientId, ...extra,
  });
  await until(() => sender.state.salaryCap, 'Sender board opens');
  assert.equal((await share()).status, 409, 'An unfinished draft cannot be shared');
  const senderBoard = sender.state.salaryCap.tiers;
  await finishDraft(sender);
  assert.equal((await share({ clientToken: 'tok_wrong' })).status, 409, 'Only the seat owner can share');
  const bot = sender.state.managers.find((manager) => manager.isBot);
  assert.equal((await share({ managerId: bot.id })).status, 409, 'A CPU team cannot be shared');
  const first = await share();
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.equal((await share()).body.id, first.body.id, 'Sharing twice returns one link');
  const id = first.body.id;
  const senderNames = seat(sender).roster.map((slot) => slot.pick.player.name);

  const locked = await view(id, friend.clientId);
  assert.equal(locked.unlocked, false);
  assert.equal(locked.senderName, 'Sender');
  for (const path of [`/api/challenge/${id}?clientId=${friend.clientId}`, `/challenge/${id}`]) {
    const text = await (await fetch(origin + path)).text();
    for (const name of senderNames) assert.ok(!text.includes(name), `${path} keeps ${name} hidden before play`);
    assert.ok(!text.includes(sender.clientId), 'Browser identities stay private');
  }
  assert.equal((await view(id, sender.clientId)).isSender, true);
  const page = await fetch(`${origin}/challenge/${id}`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Beat Sender(&#39;|'|&#039;)s draft/);
  assert.equal((await fetch(`${origin}/challenge/aaaaaaaaaa`)).status, 404);
  assert.equal((await api('/api/challenge/aaaaaaaaaa')).status, 404);
  const card = await fetch(`${origin}/api/og/challenge/${id}.png`);
  assert.equal(card.headers.get('content-type'), 'image/png');

  const started = await ok(friend, 'challenge:start', { challengeId: id, name: 'Friend', memberId: friend.clientId });
  assert.equal(started.state.phase, 'drafting');
  assert.ok(isDeepStrictEqual(started.state.salaryCap.tiers, senderBoard), 'The friend gets the same board');
  assert.ok(!started.state.managers.some((manager) => manager.isChallengeTeam), 'The sender team stays hidden during the draft');
  assert.equal(started.state.settings.leagueCode, '');
  const watcher = await connect(`watcherclient_${run}`);
  assert.equal((await ok(watcher, 'room:join', { code: started.code, name: 'Watcher' })).role, 'spectator');

  const prep = await finishDraft(friend);
  const rival = prep.managers.find((manager) => manager.isChallengeTeam);
  assert.equal(rival.name, 'Sender');
  assert.equal(prep.managers.length, 2, 'CPUs leave before the matchup');
  assert.deepEqual(rival.roster.map((slot) => slot.pick.player.name), senderNames, 'The sender lineup is unchanged');
  assert.equal((await send(friend, 'room:rematch')).ok, false, 'A challenge keeps its rules');
  const won = friend.state.simulation.championId === seat(friend).id;
  await until(() => friend.state.challenge.save === 'saved', 'Result is saved');
  let played = await view(id, friend.clientId);
  assert.equal(played.unlocked, true);
  assert.deepEqual(played.squad.map((slot) => slot.player.name), senderNames);
  assert.equal(played.myResult.won, won);
  assert.equal(played.myResult.attempts, 1);
  assert.deepEqual(played.tally, { played: 1, beaten: won ? 1 : 0 });
  assert.ok(!JSON.stringify(played).includes(friend.clientId));
  assert.equal(played.format.seriesLength, 7, 'Every challenge is a best of 7');
  const firstMatch = friend.state.showdownPlayback.matchId;
  assert.equal(played.myResult.matchId, firstMatch);
  assert.equal((await fetch(`${origin}/match/${firstMatch}`)).status, 200);
  const recap = (await api(`/api/match/${firstMatch}`)).body;
  assert.ok(senderNames.every((name) => JSON.stringify(recap).includes(name)), 'The match page shows the matchup');
  assert.ok(!JSON.stringify(recap).includes(friend.clientId), 'The match page hides browser identities');
  const outsider = await view(id, `outsider_${run}`);
  assert.equal(outsider.results.length, 1);
  assert.equal(outsider.results[0].matchId, undefined, 'Match links stay hidden until you play');

  await ok(friend, 'room:instantRematch');
  await until(() => friend.state.phase === 'drafting', 'Rematch replays the board');
  assert.ok(!friend.state.managers.some((manager) => manager.isChallengeTeam));
  const { clientToken } = started;
  await finishDraft(friend);
  await until(() => friend.state.challenge.save === 'saved', 'Second result is saved');
  played = await view(id, friend.clientId);
  assert.equal(played.myResult.attempts, 2);
  assert.equal(played.myResult.matchId, firstMatch, 'The link stays on the first try');
  assert.equal(played.myResult.won, won, 'The first try stands');
  assert.equal(played.tally.played, 1);

  const chained = await api('/api/challenge', {
    roomCode: started.code, matchId: friend.state.showdownPlayback.matchId, managerId: seat(friend).id, clientToken, clientId: friend.clientId,
  });
  assert.equal(chained.status, 200);
  assert.equal((await view(chained.body.id, sender.clientId)).drafters, 2, 'A friend can send the challenge onward');

  await ok(sender, 'challenge:start', { challengeId: id, name: 'Sender', memberId: sender.clientId });
  await until(() => sender.state.challenge, 'Owner opens their own board');
  await finishDraft(sender);
  await until(() => sender.state.challenge.save === null, 'Owner run finishes');
  assert.equal((await view(id, sender.clientId)).tally.played, 1, 'Owner runs stay off the results');
  console.log('2/3 Share, play, rematch and results passed.');

  const crew = await until(async () => {
    const { body } = await api(`/api/league/${settings.leagueCode}`);
    return body.standings?.length ? body : null;
  }, 'Crew standings include the sender draft');
  assert.ok(crew.standings.some((row) => row.name === 'Sender' && row.draftsPlayed === 1), 'Only the crew draft counts');
  assert.ok(!JSON.stringify(crew).includes(sender.clientId), 'Crew standings hide browser identities');
  const crewPage = await fetch(`${origin}/league/${settings.leagueCode}`);
  assert.equal(crewPage.status, 200);
  assert.match(await crewPage.text(), /friend crew/);
  console.log(`3/3 Crew page passed (${pgUrl ? 'Postgres' : 'local file'} storage).`);
} finally {
  for (const socket of sockets) socket.disconnect();
  server.kill();
  await rm(fixture, { recursive: true, force: true });
}
