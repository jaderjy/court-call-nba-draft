import assert from 'node:assert/strict';
import { io } from 'socket.io-client';
import { getTodayDateKey } from '../shared/dailyCalendar.js';

const origin = new URL(process.argv[2] || 'http://127.0.0.1:4191');
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname), 'Use an isolated loopback server');
const clients = [];
const delay = (ms = 50) => new Promise(resolve => setTimeout(resolve, ms));
async function until(condition, description, timeout = 30_000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const result = condition();
    if (result) return result;
    await delay();
  }
  assert.fail(description);
}
async function connect() {
  const socket = io(origin.href, { transports: ['websocket'], reconnection: false, forceNew: true });
  const client = { socket, state: null, token: null };
  clients.push(client);
  socket.on('room:state', state => { client.state = state; });
  await until(() => socket.connected, 'Socket connects');
  return client;
}
const send = (client, event, payload = {}) => client.socket.timeout(4000).emitWithAck(event, payload);
async function ok(client, event, payload) {
  const result = await send(client, event, payload);
  assert.equal(result.ok, true, `${event}: ${result.error || 'unexpected response'}`);
  return result;
}
async function create(client, mode, settings = {}, playStyle = 'online') {
  const reply = await ok(client, 'room:create', {
    hostName: 'First seat', memberId: 'fixtureFirstSeat', playStyle, initialSettings: { mode, ...settings },
  });
  client.token = reply.clientToken;
  client.state = reply.state;
  return reply.code;
}
async function join(client, code, token) {
  const reply = await ok(client, 'room:join', { code, name: 'Second seat', memberId: 'fixtureSecondSeat', clientToken: token });
  client.token = reply.clientToken;
  client.state = reply.state;
  return reply;
}
const seat = client => client.state.managers.find(manager => manager.isYou && !manager.isBot);
async function json(path, payload) {
  const response = await fetch(new URL(path, origin), payload ? {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload),
  } : undefined);
  return { status: response.status, body: await response.json() };
}

try {
  const a = await connect();
  const b = await connect();
  const repeatableCreate = { hostName: 'Retry fixture', playStyle: 'online',
    memberId: 'fixtureStoredId', requestId: 'fixtureRoomRequestRetry4812' };
  const firstCreate = await ok(a, 'room:create', repeatableCreate);
  const secondCreate = await ok(a, 'room:create', repeatableCreate);
  assert.equal(firstCreate.code, secondCreate.code, 'An unconfirmed room creation can be replayed without making a second room');
  assert.equal(firstCreate.clientToken, secondCreate.clientToken);
  const capRoom = await create(a, 'salary-cap', { seriesLength: 3, startingBudget: 15, leagueCode: 'AUDITLEAG' });
  await join(b, capRoom);
  let managerA = seat(a).id;
  let managerB = seat(b).id;
  assert.notEqual(managerA, managerB);
  await ok(a, 'room:start');
  await until(() => b.state.salaryCap, 'Both seats receive the board');
  const lineup = a.state.salaryCap.tiers.find(tier => tier.cost === 3).players.map(player => player.id);
  await ok(a, 'cap:submit', { managerId: managerA, playerIds: lineup });
  assert.equal((await send(a, 'cap:submit', { managerId: managerA, playerIds: lineup })).ok, false);
  await ok(b, 'cap:submit', { managerId: managerB, playerIds: lineup });
  await until(() => a.state.phase === 'prep' && b.state.phase === 'prep', 'Both seats enter prep');

  await ok(a, 'prep:proposeTrade', { fromManagerId: managerA, fromSlotIndex: 0, toManagerId: managerB, toSlotIndex: 0 });
  const trade = await until(() => b.state.pendingTrades[0], 'Recipient sees exact offer');
  await ok(a, 'roster:swap', { managerId: managerA, idxA: 0, idxB: 1 });
  await until(() => b.state.pendingTrades.length === 0, 'Roster move invalidates offer for both seats');
  const before = seat(b).roster[0].pick.pickId;
  assert.equal((await send(b, 'prep:respondTrade', { tradeId: trade.id, accept: true })).ok, false);
  assert.equal(seat(b).roster[0].pick.pickId, before);

  await ok(a, 'prep:ready', { managerId: managerA });
  await ok(b, 'prep:ready', { managerId: managerB });
  await until(() => a.state.showdownPlayback?.stage === 'tip', 'Shared first tip');
  assert.equal(a.state.simulation, null, 'Unplayed games are absent from the live state');
  assert.equal(a.state.showdownPlayback.completed, 0);
  assert.equal(a.state.sessionLeaderboard.length, 0, 'No championship credit before tip-off');
  await until(() => a.state.showdownPlayback?.stage === 'coach' && b.state.showdownPlayback?.stage === 'coach', 'Both seats receive first coaching checkpoint');
  const firstGame = a.state.showdownPlayback.lastGame;
  assert.deepEqual(firstGame, b.state.showdownPlayback.lastGame);
  assert.equal(a.state.showdownPlayback.completed, 1);
  assert.ok(a.state.showdownPlayback.timeLeft >= 16_500);
  assert.equal((await send(a, 'team:setGameplan', { managerId: managerA, gameplan: 'balanced', completedGames: 0 })).ok, false);
  await ok(a, 'team:setGameplan', { managerId: managerA, gameplan: 'lockdown', completedGames: 1 });
  assert.equal(a.state.showdownPlayback.stage, 'coach', 'One seat cannot skip the other coaching window');
  await ok(b, 'team:setGameplan', { managerId: managerB, gameplan: 'balanced', completedGames: 1 });
  await until(() => a.state.showdownPlayback.stage !== 'coach', 'Both confirmations advance play');
  while (a.state.showdownPlayback.stage !== 'final') {
    await until(() => ['coach', 'final'].includes(a.state.showdownPlayback.stage), 'Final or next intermission');
    if (a.state.showdownPlayback.stage === 'final') break;
    const completedGames = a.state.showdownPlayback.completed;
    await ok(a, 'team:setGameplan', { managerId: managerA, gameplan: 'lockdown', completedGames });
    await ok(b, 'team:setGameplan', { managerId: managerB, gameplan: 'balanced', completedGames });
    await until(() => a.state.showdownPlayback.stage !== 'coach', 'Resume after both lock');
  }
  await until(() => a.state.leagueSave === 'saved', 'Confirm official result persisted');
  const finished = a.state;
  const champion = finished.simulation.championId;
  assert.equal(champion, finished.simulation.series.winnerId);
  assert.equal(champion, finished.simulation.standings[0].id);
  assert.equal(finished.simulation.series.games[0].scoreA, firstGame.scoreA);
  assert.equal(finished.simulation.series.games[0].scoreB, firstGame.scoreB);
  assert.equal(finished.leagueStandings.find(team => team.titles === 1).name, finished.simulation.championName);
  const share = clientToken => json('/api/match', {
    roomCode: capRoom, clientToken, matchId: finished.showdownPlayback.matchId,
  });
  const [shareA, shareB] = await Promise.all([share(a.token), share(b.token)]);
  assert.equal(shareA.status, 200);
  assert.equal(shareA.body.id, shareB.body.id);
  const recap = await json(`/api/match/${shareA.body.id}`);
  assert.equal(recap.body.recap.payload.championId, champion);
  await ok(a, 'room:instantRematch');
  assert.equal(a.state.phase, 'showdown');
  await ok(b, 'room:instantRematch');
  await until(() => a.state.phase === 'drafting', 'Rematch requires both seats');
  await ok(a, 'room:leave');
  await ok(b, 'room:leave');

  const sealed = await create(a, 'sealed-bid');
  await join(b, sealed);
  await ok(a, 'room:start');
  await until(() => b.state.auction?.status === 'sealed-open', 'Sealed auction opens');
  managerA = seat(a).id;
  managerB = seat(b).id;
  assert.equal((await send(a, 'auction:sealedBid', { managerId: managerA, amount: '' })).ok, false);
  await ok(a, 'auction:sealedBid', { managerId: managerA, amount: null });
  assert.equal(b.state.auction.sealedResults, null);
  await ok(b, 'auction:sealedBid', { managerId: managerB, amount: null });
  await until(() => b.state.auction?.status === 'sealed-revealed', 'Pass outcome revealed');
  assert.equal(b.state.auction.highBidderId, null);
  assert.ok(b.state.auction.sealedResults.every(entry => entry.amount === null));
  assert.ok(b.state.managers.every(manager => manager.roster.every(slot => slot.pick === null)));
  // A may get the reveal a moment after B. Without this wait, A's old lot still reads as open.
  await until(() => a.state.auction?.status === 'sealed-revealed', 'Pass outcome reaches A');
  await until(() => a.state.auction?.status === 'sealed-open', 'Next sealed lot');
  await ok(a, 'auction:sealedBid', { managerId: managerA, amount: 0 });
  await ok(b, 'auction:sealedBid', { managerId: managerB, amount: null });
  await until(() => b.state.auction?.status === 'sealed-revealed', 'Explicit zero outcome');
  assert.equal(b.state.auction.highBidderId, managerA);
  assert.equal(b.state.auction.highBid, 0);
  await ok(a, 'room:leave');
  await ok(b, 'room:leave');

  const snake = await create(a, 'random-team-snake');
  await join(b, snake);
  await ok(a, 'room:start');
  const firstSeat = seat(a).id;
  const previousToken = a.token;
  a.socket.disconnect();
  const rejoined = await connect();
  const returned = await join(rejoined, snake, previousToken);
  assert.ok(returned.reconnected);
  assert.equal(seat(rejoined).id, firstSeat);
  rejoined.socket.disconnect();
  await until(() => b.state.snake?.pickIndex === 1, 'Disconnected Snake seat progresses after grace', 23_000);
  await ok(b, 'room:leave');

  const c = await connect();
  const d = await connect();
  await ok(c, 'queue:join', { mode: 'open-auction' });
  await ok(c, 'queue:leave');
  await ok(d, 'queue:join', { mode: 'open-auction' });
  assert.equal(d.state, null, 'Cancelled queue never gets matched');
  await ok(c, 'queue:join', { mode: 'open-auction' });
  await until(() => c.state?.phase === 'drafting' && d.state?.phase === 'drafting', 'Quick match reaches draft');
  assert.equal(c.state.code, d.state.code);

  const prepHost = await connect();
  const prepGuest = await connect();
  const prepRoom = await create(prepHost, 'salary-cap', { startingBudget: 15 });
  await join(prepGuest, prepRoom);
  await ok(prepHost, 'room:start');
  const prepIds = prepHost.state.salaryCap.tiers.find(tier => tier.cost === 3).players.map(player => player.id);
  await ok(prepHost, 'cap:submit', { managerId: seat(prepHost).id, playerIds: prepIds });
  await ok(prepGuest, 'cap:submit', { managerId: seat(prepGuest).id, playerIds: prepIds });
  await ok(prepHost, 'prep:ready', { managerId: seat(prepHost).id });
  prepGuest.socket.disconnect();
  await until(() => prepHost.state.phase === 'showdown', 'An abandoned Prep seat receives a legal rotation', 23_000);

  const day = getTodayDateKey();
  const fixture = {
    audience: 'group', clientId: 'fixturePrivateGroup', name: 'Local display name', groupCode: 'AUDITGROUP',
    dateKey: day, score: 0, meta: { answers: Array(7).fill(null) },
  };
  assert.equal((await json('/api/leaderboard/deep-cut', fixture)).status, 422, 'Completed server attempt required');
  const action = (type, revision) => json('/api/shotclock/attempt', {
    type, revision, dateKey: day, clientId: fixture.clientId,
  });
  let round = (await action('start')).body.attempt;
  for (let index = 0; index < 7; index++) {
    round = (await action('skip', round.revision)).body.attempt;
    if (index < 6) round = (await action('next', round.revision)).body.attempt;
  }
  assert.equal(round.status, 'complete');
  assert.equal((await json('/api/leaderboard/deep-cut', { ...fixture, score: 200 })).status, 422);
  assert.equal((await json('/api/leaderboard/deep-cut', fixture)).status, 200);
  const global = await json(`/api/leaderboard/deep-cut?dateKey=${day}`);
  assert.ok(!global.body.top.some(entry => entry.name === fixture.name));
  assert.ok((await json(`/api/leaderboard/deep-cut?dateKey=${day}&group=AUDITGROUP`)).body.top.some(entry => entry.name === fixture.name));
  console.log('Production-server loopback paths passed: Cap → Prep → official Showdown → recap → two-seat rematch, stale trade, sealed pass and zero, Snake reconnect and takeover, matchmaking cancellation, group-only posting.');
} finally {
  clients.forEach(client => client.socket.disconnect());
}
