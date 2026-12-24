import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { io as ioClient } from 'socket.io-client';
import { PLAYERS, getPoolPlayers, buildSalaryCapBoard } from '../shared/players.js';
import {
  getRosterSlots,
  createEmptyRoster,
  countOpenSlots,
  evaluateSlotFit,
  optimizeRosterPositions,
  calculateTeamMetrics,
  simulateShowdown,
} from '../shared/gameEngine.js';
import { RoomManager, DEFAULT_SETTINGS } from '../server/roomManager.js';

console.log('=== 1. Verifying NBA Player Database ===');
assert(PLAYERS.length >= 90, `Expected >= 90 players, got ${PLAYERS.length}`);
const ids = new Set();
const validPos = new Set(['PG', 'SG', 'SF', 'PF', 'C']);
const validEras = new Set(['legends', '2000s', '2010s', 'current']);

for (const p of PLAYERS) {
  assert(!ids.has(p.id), `Duplicate player id: ${p.id}`);
  ids.add(p.id);
  assert(Number.isInteger(p.nbaId) && p.nbaId > 0, `Invalid nbaId for ${p.name}: ${p.nbaId}`);
  assert(validPos.has(p.primaryPos), `Invalid primaryPos for ${p.name}: ${p.primaryPos}`);
  assert(Array.isArray(p.eligiblePos) && p.eligiblePos.length >= 1, `Missing eligiblePos for ${p.name}`);
  assert(Array.isArray(p.eras) && p.eras.every((e) => validEras.has(e)), `Invalid era for ${p.name}`);
  assert(p.ovr >= 74 && p.ovr <= 99, `OVR out of range for ${p.name}: ${p.ovr}`);
  assert(Array.isArray(p.clues) && p.clues.length >= 2, `Need >= 2 clues for ${p.name}`);
}

for (const preset of [
  'all-time', 'current', 'legends-90s', '2000s', '2010s', 'chaos',
  'international', 'all-defense', 'snipers', 'dunkers',
]) {
  const pool = getPoolPlayers(preset);
  assert(pool.length >= 25, `Pool ${preset} too small: ${pool.length}`);
}
const capBoard = buildSalaryCapBoard('all-time');
assert.equal(capBoard.length, 5, 'Salary cap board must have 5 tiers');
const capIds = new Set();
for (const t of capBoard) {
  assert.equal(t.players.length, 5, `Tier $${t.cost} must have 5 players`);
  for (const p of t.players) {
    assert(!capIds.has(p.id), `Duplicate cap board player: ${p.id}`);
    capIds.add(p.id);
  }
}
console.log(`✓ ${PLAYERS.length} players, 10 theme pools & 5x5 Salary Cap board verified.`);

console.log('=== 2. Verifying Roster Schemas, OOP Penalty & Simulations ===');
assert.deepEqual(getRosterSlots(5, 'strict'), ['PG', 'SG', 'SF', 'PF', 'C']);
assert.deepEqual(getRosterSlots(5, 'flex'), ['G', 'G', 'F', 'F', 'C']);
assert.deepEqual(getRosterSlots(7, 'strict'), ['PG', 'SG', 'SF', 'PF', 'C', '6TH', 'BN']);
assert.deepEqual(getRosterSlots(7, 'flex'), ['G', 'G', 'F', 'F', 'C', '6TH', 'BN']);

const curry = PLAYERS.find((p) => p.id === 'stephen-curry');
const shaq = PLAYERS.find((p) => p.id === 'shaquille-oneal');
assert.equal(evaluateSlotFit(curry, 'PG', true).penalty, 0);
assert.equal(evaluateSlotFit(curry, 'G', true).penalty, 0);
assert.equal(evaluateSlotFit(curry, '6TH', true).penalty, 0);
assert.equal(evaluateSlotFit(curry, 'C', true).penalty, -3);
assert.equal(evaluateSlotFit(curry, 'C', false).penalty, 0);
assert.equal(evaluateSlotFit(shaq, 'C', true).penalty, 0);

// Auto-fix lineup test: deliberately swap Curry at C and Shaq at PG
const badRoster = createEmptyRoster(5, 'strict');
badRoster[0].pick = { pickId: 'a', player: shaq, pricePaid: 5, revealed: true };
badRoster[4].pick = { pickId: 'b', player: curry, pricePaid: 5, revealed: true };
const fixedRoster = optimizeRosterPositions(badRoster, true);
assert.equal(fixedRoster[0].pick.player.id, curry.id, 'Auto-fix should move Curry to PG');
assert.equal(fixedRoster[4].pick.player.id, shaq.id, 'Auto-fix should move Shaq to C');
console.log('✓ Auto-optimize lineup fixed Shaq(PG)/Curry(C) -> 0 OOP penalty.');

// 2-team & 4-team simulations
const makeTeam = (id, name, playerSlice) => {
  const roster = createEmptyRoster(7, 'strict');
  playerSlice.forEach((pl, i) => {
    roster[i].pick = { pickId: `pk_${i}`, player: pl, pricePaid: 3, revealed: true };
  });
  return { id, name, roster };
};
const m1 = makeTeam('m1', 'Dom', PLAYERS.slice(0, 7));
const m2 = makeTeam('m2', 'Kirt', PLAYERS.slice(7, 14));
const m3 = makeTeam('m3', 'Corbe', PLAYERS.slice(14, 21));
const m4 = makeTeam('m4', 'Cam', PLAYERS.slice(21, 28));

const met1 = calculateTeamMetrics(m1.roster, true);
assert(met1.hasBench && met1.teamOvr > 60 && met1.teamOvr <= 99.9);

const sim2 = simulateShowdown([m1, m2], true, 7);
assert.equal(sim2.format, 'best-of-7');
assert.equal(sim2.seriesLength, 7);
assert(sim2.series.games.length >= 4 && sim2.series.games.length <= 7);
assert(sim2.mvp && sim2.championId);

for (const [len, minG, maxG, expectedFmt, expectedLabel] of [
  [1, 1, 1, 'single-game', 'Single Game'],
  [3, 2, 3, 'best-of-3', 'Best of 3'],
  [5, 3, 5, 'best-of-5', 'Best of 5'],
  [7, 4, 7, 'best-of-7', 'Best of 7'],
]) {
  const s2 = simulateShowdown([m1, m2], true, len);
  assert.equal(s2.format, expectedFmt, `Expected ${expectedFmt}`);
  assert.equal(s2.seriesLength, len);
  assert.equal(s2.formatLabel, expectedLabel);
  assert(s2.series.games.length >= minG && s2.series.games.length <= maxG, `Bo${len} games count out of range: ${s2.series.games.length}`);
  for (const gm of s2.series.games) {
    assert(Array.isArray(gm.plays) && gm.plays.length >= 10, `Expected >= 10 play-by-play events for Game ${gm.game}`);
    const lastPlay = gm.plays[gm.plays.length - 1];
    assert.equal(lastPlay.scoreA, gm.scoreA, `Final play scoreA mismatch in Game ${gm.game}`);
    assert.equal(lastPlay.scoreB, gm.scoreB, `Final play scoreB mismatch in Game ${gm.game}`);
    const sumBoxA = gm.boxScoreA.reduce((s, r) => s + r.pts, 0);
    const sumBoxB = gm.boxScoreB.reduce((s, r) => s + r.pts, 0);
    assert.equal(sumBoxA, gm.scoreA, `boxScoreA sum ${sumBoxA} !== scoreA ${gm.scoreA}`);
    assert.equal(sumBoxB, gm.scoreB, `boxScoreB sum ${sumBoxB} !== scoreB ${gm.scoreB}`);
  }
  const s4 = simulateShowdown([m1, m2, m3, m4], true, len);
  assert.equal(s4.format, 'tournament');
  assert.equal(s4.seriesLength, len);
  assert(s4.series.games.length >= minG && s4.series.games.length <= maxG, `4p Bo${len} finals count out of range`);
}
assert.equal(DEFAULT_SETTINGS.shotClockSeconds, 20, 'Default shotClockSeconds should be 20');

const sim4 = simulateShowdown([m1, m2, m3, m4], true);
assert.equal(sim4.format, 'tournament');
assert.equal(sim4.standings.length, 4);
assert(sim4.matchups.length === 6);
console.log('✓ All 4 roster schemas, OOP penalties, 1G/Bo3/Bo5/Bo7 series & 4-team tournament verified.');

console.log('=== 3. Live Socket.IO E2E Test (Blind Secrecy + Force-Dump + Reveal + Showdown) ===');
const httpServer = createServer();
const io = new Server(httpServer);
const rm = new RoomManager((room) => {
  const sids = io.sockets.adapter.rooms.get(room.code);
  if (!sids) return;
  for (const sid of sids) {
    io.sockets.sockets.get(sid)?.emit('room:state', rm.getPublicRoomState(room, sid));
  }
});
const sockRoom = new Map();
io.on('connection', (socket) => {
  const getR = () => rm.getRoom(sockRoom.get(socket.id));
  socket.on('room:create', (p, cb) => {
    const r = rm.createRoom({ hostSocketId: socket.id, hostName: p.hostName, playStyle: p.playStyle, initialSettings: p.initialSettings });
    socket.join(r.code); sockRoom.set(socket.id, r.code);
    cb({ ok: true, code: r.code, state: rm.getPublicRoomState(r, socket.id) });
  });
  socket.on('room:join', (p, cb) => {
    const res = rm.joinRoom({ code: p.code, socketId: socket.id, name: p.name });
    socket.join(res.room.code); sockRoom.set(socket.id, res.room.code);
    cb({ ok: true, state: rm.getPublicRoomState(res.room, socket.id) });
  });
  socket.on('room:start', (_p, cb) => cb(rm.startDraft(getR(), socket.id)));
  socket.on('auction:bid', (p, cb) => cb(rm.placeBid(getR(), socket.id, p.managerId, p.amount)));
  socket.on('auction:forceBid', (p, cb) => cb(rm.forceBid(getR(), socket.id, p.managerId, p.targetManagerId, p.amount)));
  socket.on('auction:pass', (p, cb) => cb(rm.passTurn(getR(), socket.id, p.managerId)));
  socket.on('auction:nextLeftover', (_p, cb) => cb(rm.advanceLeftoverStep(getR())));
  socket.on('auction:pickTeamPlayer', (p, cb) => cb(rm.pickTeamAuctionPlayer(getR(), socket.id, p?.playerId)));
  socket.on('powerup:use', (p, cb) => cb(rm.usePowerUp(getR(), socket.id, p)));
  socket.on('cap:submit', (p, cb) => cb(rm.submitSalaryCapSquad(getR(), socket.id, p)));
  socket.on('roster:autoOptimize', (p, cb) => cb(rm.autoOptimizeRoster(getR(), socket.id, p?.managerId)));
  socket.on('reveal:all', (_p, cb) => cb(rm.revealAllPicks(getR())));
  socket.on('showdown:simulate', (p, cb) => cb(rm.runSimulation(getR(), p?.seriesLength)));
  socket.on('showdown:vote', (p, cb) => cb(rm.castVote(getR(), socket.id, p.managerId)));
});

await new Promise((resolve) => httpServer.listen(0, resolve));
const { port } = httpServer.address();
const url = `http://localhost:${port}`;

const c1 = ioClient(url);
const c2 = ioClient(url);
await Promise.all([
  new Promise((r) => c1.on('connect', r)),
  new Promise((r) => c2.on('connect', r)),
]);

const emit = (sock, ev, payload = {}) => new Promise((r) => sock.emit(ev, payload, r));

// Create Blind Clue room with 5-player roster, $20 budget, spend-to-$0, allowForceDump ON
const created = await emit(c1, 'room:create', {
  hostName: 'Dom',
  playStyle: 'online',
  initialSettings: { mode: 'blind-clue', rosterSize: 5, startingBudget: 20, budgetRule: 'shorts-zero', allowForceDump: true },
});
assert(created.ok);
const joined = await emit(c2, 'room:join', { code: created.code, name: 'Kirt' });
assert(joined.ok);

const roomObj = rm.getRoom(created.code);
const domId = roomObj.managers[0].id;
const kirtId = roomObj.managers[1].id;

await emit(c1, 'room:start');
// Verify secrecy sanitization!
const pubDom = rm.getPublicRoomState(roomObj, c1.id);
assert.equal(pubDom.auction.player.isHidden, true, 'Blind clue player MUST be hidden');
assert.equal(pubDom.auction.player.name, undefined, 'Player name MUST NOT leak in Blind Clue mode!');
assert.equal(pubDom.auction.player.nbaId, undefined, 'Player nbaId MUST NOT leak in Blind Clue mode!');
assert(pubDom.auction.player.displayClues.length >= 1, 'Clue must be visible');
console.log('✓ Blind Clue secrecy verified (zero name/nbaId leak).');

// Test PAY TO FORCE ON OPPONENT: Dom pays $4 to force lot #1 onto Kirt, Kirt passes -> settles immediately!
const forceRes = await emit(c1, 'auction:forceBid', { managerId: domId, targetManagerId: kirtId, amount: 4 });
assert(forceRes.ok, `Force bid failed: ${JSON.stringify(forceRes)}`);
const passRes = await emit(c2, 'auction:pass', { managerId: kirtId });
assert(passRes.ok);

assert.equal(roomObj.managers[0].budget, 16, 'Dom budget should drop $20 -> $16 after paying $4 to force');
assert.equal(roomObj.managers[1].budget, 20, 'Kirt budget should stay $20 when player is forced onto them');
assert.equal(countOpenSlots(roomObj.managers[1].roster), 4, 'Kirt should now have 4 open slots (1 forced player)');
assert.equal(countOpenSlots(roomObj.managers[0].roster), 5, 'Dom should still have 5 open slots');
assert.equal(roomObj.managers[1].roster[0].pick.source, 'forced');
assert.equal(roomObj.managers[1].roster[0].pick.forcedByName, 'Dom');
console.log('✓ Pay-to-Force-on-Opponent verified (Dom -$4, Kirt receives forced player at $0).');

// Test spend-to-$0 + remainder auto-fill -> Reveal -> Showdown -> Vote
rm.startNextAuctionRound(roomObj);
// Give Kirt a $20 all-in bid so Kirt hits $0, then fill Dom's roster via normal awarding
const allIn = await emit(c2, 'auction:bid', { managerId: kirtId, amount: 20 });
assert(allIn.ok);
assert.equal(roomObj.auction.highBid, 20);
await emit(c1, 'auction:pass', { managerId: domId });
assert.equal(roomObj.managers[1].budget, 0, 'Kirt should be allowed to spend down to $0');

// Fill remaining slots for Kirt to trigger ONE-BY-ONE leftover dealing for Dom (5 open spots!)
for (let i = 0; i < 3; i++) {
  rm.awardPlayerToManager(roomObj, roomObj.managers[1], rm.drawNextDeckPlayer(roomObj), 0, { source: 'leftover' });
}
const startedLeftover = rm.checkDraftProgressOrRemainders(roomObj);
assert.equal(startedLeftover, true, 'Leftover dealing should start cleanly');
assert.equal(roomObj.phase, 'drafting', 'MUST stay in drafting to show leftover picks one by one!');
assert.equal(roomObj.auction.status, 'leftover-deal');
assert.equal(countOpenSlots(roomObj.managers[0].roster), 4, 'Should deal ONLY 1 leftover player first (5 -> 4 open)');

// Step through the remaining 4 leftover players one by one
for (let step = 3; step >= 0; step--) {
  const res = await emit(c1, 'auction:nextLeftover');
  assert(res.ok, `nextLeftover failed: ${JSON.stringify(res)}`);
  assert.equal(countOpenSlots(roomObj.managers[0].roster), step);
}
assert.equal(roomObj.phase, 'drafting', 'Still displays final leftover player card before reveal');
// One final advance finishes the draft and enters Grand Reveal
await emit(c1, 'auction:nextLeftover');
assert.equal(roomObj.phase, 'revealing', 'Should enter Grand Reveal after final leftover player');
assert.equal(countOpenSlots(roomObj.managers[0].roster), 0, 'Dom open slots should be 0');
assert.equal(countOpenSlots(roomObj.managers[1].roster), 0, 'Kirt open slots should be 0');

await emit(c1, 'reveal:all');
assert.equal(roomObj.phase, 'showdown', 'Reveal all should enter Showdown');
assert(roomObj.simulation && roomObj.simulation.championId, 'Simulation should be generated');
await emit(c1, 'showdown:simulate', { seriesLength: 1 });
assert.equal(roomObj.simulation.seriesLength, 1);
assert.equal(roomObj.simulation.series.games.length, 1);
await emit(c1, 'showdown:simulate', { seriesLength: 3 });
assert.equal(roomObj.simulation.seriesLength, 3);
assert(roomObj.simulation.series.games.length >= 2 && roomObj.simulation.series.games.length <= 3);
await emit(c1, 'showdown:simulate', { seriesLength: 5 });
assert.equal(roomObj.simulation.seriesLength, 5);
assert(roomObj.simulation.series.games.length >= 3 && roomObj.simulation.series.games.length <= 5);
await emit(c1, 'showdown:vote', { managerId: domId });
await emit(c2, 'showdown:vote', { managerId: domId });
assert.equal(rm.getPublicRoomState(roomObj, c1.id).voteCounts[domId], 2);
console.log('✓ Spend-to-$0, remainder auto-fill, Grand Reveal, 1G/Bo3/Bo5/Bo7 sim & voting verified.');

console.log('=== 4. Team Spin Auction E2E Test (2000s Era Pool) ===');
const taCreated = await emit(c1, 'room:create', {
  hostName: 'Alex',
  playStyle: 'online',
  initialSettings: { mode: 'team-auction', poolPreset: '2000s', rosterSize: 5, startingBudget: 20 },
});
assert(taCreated.ok);
const taJoined = await emit(c2, 'room:join', { code: taCreated.code, name: 'Jordan' });
assert(taJoined.ok);
const taRoom = rm.getRoom(taCreated.code);
const alexId = taRoom.managers[0].id;
const jordanId = taRoom.managers[1].id;

await emit(c1, 'room:start');
assert.equal(taRoom.auction.status, 'team-spinning');
assert(taRoom.auction.spunTeam && taRoom.auction.teamPlayers.length >= 1, 'Should spin a valid team with players');
assert(taRoom.auction.teamPlayers.every((p) => p.eras.includes('2000s')), 'All spun team players MUST match 2000s era pool');

// Wait for 1.2s spin reveal -> open bidding for pick rights
await new Promise((r) => setTimeout(r, 1400));
assert.equal(taRoom.auction.status, 'open', 'Should transition from spinning to open bidding');
const bidRights = await emit(c1, 'auction:bid', { managerId: alexId, amount: 5 });
assert(bidRights.ok);
await emit(c2, 'auction:pass', { managerId: jordanId });
assert.equal(taRoom.auction.status, 'team-picking', 'Winning pick rights should enter team-picking phase');
assert.equal(taRoom.auction.pickerId, alexId);

const targetPlayerId = taRoom.auction.teamPlayers[0].id;
const pickRes = await emit(c1, 'auction:pickTeamPlayer', { playerId: targetPlayerId });
assert(pickRes.ok, `pickTeamPlayer failed: ${JSON.stringify(pickRes)}`);
assert.equal(taRoom.managers[0].budget, 15, 'Alex budget should drop $20 -> $15 after paying $5 for pick rights');
assert.equal(countOpenSlots(taRoom.managers[0].roster), 4, 'Alex should have 1 player drafted (4 open)');
assert.equal(taRoom.managers[0].roster.find((s) => s.pick)?.pick.player.id, targetPlayerId);
console.log(`✓ Team Spin Auction verified (${taRoom.auction.spunTeam.name}, 2000s pool, $5 rights win & pick).`);

console.log('=== 5. Power-Ups, Draft Class Auction & Salary Cap E2E ===');
// Power-Up test: Freeze blocks target's bid, Re-Spin swaps round
const puCreated = await emit(c1, 'room:create', {
  hostName: 'Mia',
  playStyle: 'online',
  initialSettings: { mode: 'open-auction', powerUpsEnabled: true, packageDealsEnabled: false, rosterSize: 5, startingBudget: 20 },
});
await emit(c2, 'room:join', { code: puCreated.code, name: 'Jay' });
const puRoom = rm.getRoom(puCreated.code);
const miaId = puRoom.managers[0].id;
const jayId = puRoom.managers[1].id;
await emit(c1, 'room:start');
const freezeRes = await emit(c1, 'powerup:use', { managerId: miaId, type: 'freeze', targetManagerId: jayId });
assert(freezeRes.ok, `Freeze failed: ${JSON.stringify(freezeRes)}`);
const blockedBid = await emit(c2, 'auction:bid', { managerId: jayId, amount: 1 });
assert(blockedBid.error && blockedBid.error.includes('FROZEN'), `Expected FROZEN error, got ${JSON.stringify(blockedBid)}`);
const respinRes = await emit(c2, 'powerup:use', { managerId: jayId, type: 'respin' });
assert(respinRes.ok, `Respin failed: ${JSON.stringify(respinRes)}`);
rm.clearTimers(puRoom);

// Draft Class Auction test
const dcCreated = await emit(c1, 'room:create', {
  hostName: 'Sam',
  playStyle: 'online',
  initialSettings: { mode: 'draft-class-auction', poolPreset: 'all-time', rosterSize: 5, startingBudget: 20 },
});
await emit(c2, 'room:join', { code: dcCreated.code, name: 'Lee' });
const dcRoom = rm.getRoom(dcCreated.code);
await emit(c1, 'room:start');
assert.equal(dcRoom.auction.status, 'team-spinning');
assert(dcRoom.auction.spunClassYear > 1950, 'Should spin a valid NBA draft year');
rm.clearTimers(dcRoom);

// Salary Cap Builder test ($15 cap, 5 players -> Showdown + Session Leaderboard!)
const scCreated = await emit(c1, 'room:create', {
  hostName: 'Dev',
  playStyle: 'online',
  initialSettings: { mode: 'salary-cap', rosterSize: 5, startingBudget: 15 },
});
await emit(c2, 'room:join', { code: scCreated.code, name: 'Kay' });
const scRoom = rm.getRoom(scCreated.code);
await emit(c1, 'room:start');
assert(scRoom.salaryCap && scRoom.salaryCap.tiers.length === 5);
const squad1 = scRoom.salaryCap.tiers.map((t) => t.players[0].id); // 5+4+3+2+1 = $15
const squad2 = scRoom.salaryCap.tiers.map((t) => t.players[1].id); // 5+4+3+2+1 = $15
const lock1 = await emit(c1, 'cap:submit', { managerId: scRoom.managers[0].id, playerIds: squad1 });
assert(lock1.ok, `Cap lock 1 failed: ${JSON.stringify(lock1)}`);
const lock2 = await emit(c2, 'cap:submit', { managerId: scRoom.managers[1].id, playerIds: squad2 });
assert(lock2.ok, `Cap lock 2 failed: ${JSON.stringify(lock2)}`);
assert.equal(scRoom.phase, 'showdown', 'Salary Cap should enter Showdown once all lock in');
const scPub = rm.getPublicRoomState(scRoom, c1.id);
assert(scPub.sessionLeaderboard.length === 2, 'Session leaderboard should record both players');
console.log('✓ Power-Ups (Freeze/Re-Spin), Draft Class Auction, Salary Cap & Session Leaderboard verified.');

rm.clearTimers(scRoom);
rm.clearTimers(taRoom);
rm.clearTimers(roomObj);
c1.disconnect();
c2.disconnect();
io.close();
httpServer.close();
console.log('\nALL ENGINE & SOCKET.IO CHECKS PASSED!');
