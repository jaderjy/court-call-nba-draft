import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { io as ioClient } from 'socket.io-client';
import { PLAYERS, SEASON_VARIANT_PLAYERS, getPoolPlayers, getPlayerBaseKey, getPlayerInjuryRisk, buildSalaryCapBoard, buildDailySalaryCapBoard } from '../shared/players.js';
import {
  ALL_NBA_DIRECTORY,
  searchAllPlayers,
  resolveTypedPlayer,
  DEEP_CUT_PROMPTS,
  getDeepCutRoundPrompts,
  computePlayerRarity,
  getRarestValidPlayer,
  evaluateDeepCutAnswer,
  simulateDailyCapSeason,
  buildGauntletBosses,
  simulateGauntletSeries,
  buildGauntletShareText,
  buildDynastyBoss,
  simulateDynastySeries,
  buildDynastyShareText,
} from '../shared/soloEngine.js';
import express from 'express';
import { LeaderboardStore, VALID_LEADERBOARD_MODES } from '../server/leaderboardStore.js';
import {
  getRosterSlots,
  getRecommendedBudget,
  computeFatiguePenalty,
  gradePickValue,
  computeDraftReview,
  createEmptyRoster,
  countOpenSlots,
  evaluateSlotFit,
  optimizeRosterPositions,
  optimizeRosterMinutes,
  calculateTeamMetrics,
  getPlayerArchetype,
  evaluateTeamSynergy,
  evaluateBenchUnit,
  evaluateClosingFive,
  computeMatchupAdjustments,
  GAMEPLANS,
  resimRemainingSeriesGames,
  simulateShowdown,
} from '../shared/gameEngine.js';
import { RoomManager, DEFAULT_SETTINGS, buildBalancedDraftDeck } from '../server/roomManager.js';

console.log('=== 1. Verifying NBA Player Database ===');
assert(PLAYERS.length >= 250, `Expected >= 250 players, got ${PLAYERS.length}`);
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
  assert(p.ovr >= 66 && p.ovr <= 99, `OVR out of range for ${p.name}: ${p.ovr}`);
  assert(Array.isArray(p.clues) && p.clues.length >= 2, `Need >= 2 clues for ${p.name}`);
  for (const clue of p.clues) {
    assert(
      !clue.toLowerCase().includes(p.name.toLowerCase()),
      `Blind clue leaks full name for ${p.name}: "${clue}"`
    );
  }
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
  assert.deepEqual(
    t.players.map((p) => p.boardPos),
    ['PG', 'SG', 'SF', 'PF', 'C'],
    `Tier $${t.cost} must be position-balanced PG/SG/SF/PF/C`
  );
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

// Exact user screenshot scenario: Ben Simmons (77 PG), Franz Wagner (87 SF), Jrue Holiday (86 PG/SG),
// Sabonis (87 C/PF), Brook Lopez (84 C), Kyle Kuzma (79 PF/SF), Shai (94 PG/SG) stuck on BN!
const byName = (n) => {
  const found = PLAYERS.find((p) => p.name === n);
  assert(found, `Missing player for test: ${n}`);
  return found;
};
const shaiScenario = createEmptyRoster(7, 'strict');
[
  byName('Ben Simmons'),
  byName('Franz Wagner'),
  byName('Jrue Holiday'),
  byName('Domantas Sabonis'),
  byName('Brook Lopez'),
  byName('Kyle Kuzma'),
  byName('Shai Gilgeous-Alexander'),
].forEach((pl, i) => {
  shaiScenario[i].pick = { pickId: `sh_${i}`, player: pl, pricePaid: 1, revealed: true };
});
const shaiOptimized = optimizeRosterPositions(shaiScenario, true);
const shaiSlot = shaiOptimized.find((s) => s.pick?.player?.name === 'Shai Gilgeous-Alexander');
const simmonsSlot = shaiOptimized.find((s) => s.pick?.player?.name === 'Ben Simmons');
const kuzmaSlot = shaiOptimized.find((s) => s.pick?.player?.name === 'Kyle Kuzma');
assert(shaiSlot && !shaiSlot.isBench, `Expected Shai (94) to START, got ${shaiSlot?.slotType}`);
assert(simmonsSlot && simmonsSlot.isBench, `Expected Ben Simmons (77) on BENCH, got ${simmonsSlot?.slotType}`);
assert(kuzmaSlot && kuzmaSlot.isBench, `Expected Kyle Kuzma (79) on BENCH, got ${kuzmaSlot?.slotType}`);
assert.equal(calculateTeamMetrics(shaiOptimized, true).oopCount, 0, 'Optimized Shai lineup should have 0 OOP penalties');
console.log('✓ Auto-optimize lineup fixed Shaq(PG)/Curry(C) & promoted Shai (94) off bench with 0 OOP.');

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
    for (const row of [...gm.boxScoreA, ...gm.boxScoreB]) {
      assert(row.pts >= 0, `Negative pts for ${row.name}`);
      assert(row.tpm >= 0 && row.tpm <= row.tpa, `Invalid 3PT ${row.tpm}/${row.tpa} for ${row.name}`);
      assert(row.tpm <= row.fgm && row.fgm <= row.fga, `Invalid FG ${row.fgm}/${row.fga} for ${row.name}`);
      assert(row.fga - row.fgm >= row.tpa - row.tpm, `Missed 3s exceed missed FGs for ${row.name}`);
      assert(row.tpm * 3 <= row.pts, `3PT pts exceed total pts for ${row.name}`);
      assert(row.fgm * 2 + row.tpm <= row.pts, `FG+3PT pts exceed total pts for ${row.name}`);
    }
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
  socket.on('auction:bid', (p, cb) => cb(rm.placeBid(getR(), socket.id, p.managerId, p.amount, p.slotIndex)));
  socket.on('auction:forceBid', (p, cb) => cb(rm.forceBid(getR(), socket.id, p.managerId, p.targetManagerId, p.amount)));
  socket.on('auction:pass', (p, cb) => cb(rm.passTurn(getR(), socket.id, p.managerId)));
  socket.on('auction:accept', (p, cb) => cb(rm.acceptUncontested(getR(), socket.id, p.managerId, p.slotIndex)));
  socket.on('roster:setMinutes', (p, cb) => cb(rm.setRosterMinutes(getR(), socket.id, p.managerId, p.minutesBySlot)));
  socket.on('prep:ready', (p, cb) => cb(rm.togglePrepReady(getR(), socket.id, p?.managerId)));
  socket.on('auction:nextLeftover', (_p, cb) => cb(rm.advanceLeftoverStep(getR())));
  socket.on('auction:pickTeamPlayer', (p, cb) => cb(rm.pickTeamAuctionPlayer(getR(), socket.id, p?.playerId)));
  socket.on('powerup:use', (p, cb) => cb(rm.usePowerUp(getR(), socket.id, p)));
  socket.on('cap:submit', (p, cb) => cb(rm.submitSalaryCapSquad(getR(), socket.id, p)));
  socket.on('deepcut:guess', (p, cb) => {
    const res = rm.submitDeepCutGuess(getR(), socket.id, p?.managerId, p?.guess);
    cb(res.error ? { ok: false, ...res } : { ok: true, ...res });
  });
  socket.on('deepcut:skip', (p, cb) => cb(rm.skipDeepCutRound(getR(), socket.id, p?.managerId)));
  socket.on('deepcut:next', (_p, cb) => cb(rm.advanceDeepCutRound(getR(), socket.id)));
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
assert.equal(roomObj.phase, 'prep', 'Reveal all should enter Pre-Game Rotation Prep before Showdown');
const r1 = await emit(c1, 'prep:ready', { managerId: domId });
assert(r1.ok && r1.started === false);
assert.equal(roomObj.phase, 'prep', 'Should stay in prep while only 1 of 2 human managers is ready');
const r2 = await emit(c2, 'prep:ready', { managerId: kirtId });
assert(r2.ok && r2.started === true);
assert.equal(roomObj.phase, 'showdown', 'Both ready should transition to Showdown');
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
assert.equal(scRoom.phase, 'prep', 'Salary Cap should enter Prep once all lock in');
const scReady1 = await emit(c1, 'prep:ready', { managerId: scRoom.managers[0].id });
assert(scReady1.ok && scReady1.started === false);
assert.equal(scRoom.phase, 'prep', 'Should remain in prep until second player readies');
const scReady2 = await emit(c2, 'prep:ready', { managerId: scRoom.managers[1].id });
assert(scReady2.ok && scReady2.started === true);
assert.equal(scRoom.phase, 'showdown', 'Salary Cap should enter Showdown once both ready up');
const scPub = rm.getPublicRoomState(scRoom, c1.id);
assert(scPub.sessionLeaderboard.length === 2, 'Session leaderboard should record both players');
console.log('✓ Power-Ups (Freeze/Re-Spin), Draft Class Auction, Salary Cap & Session Leaderboard verified.');

console.log('=== 6. Regression Checks (leaveRoom, showRatings, custom-host, flexible bids, revealQueue sync) ===');
// 6a. Online lobby leaveRoom removes manager cleanly & transfers host
const lvRoom = rm.createRoom({ hostSocketId: 'sockA', hostName: 'HostA', playStyle: 'online' });
const lvJoin = rm.joinRoom({ code: lvRoom.code, socketId: 'sockB', name: 'HostA' }); // duplicate name!
assert.equal(lvJoin.manager.name, 'HostA 2', `Expected deduplicated name "HostA 2", got "${lvJoin.manager.name}"`);
rm.leaveRoom(lvRoom.code, 'sockA');
assert.equal(lvRoom.managers.length, 1, 'Leaving lobby should remove manager instead of leaving ghost');
assert.equal(lvRoom.hostSocketId, 'sockB', 'Host should transfer to remaining manager');
rm.leaveRoom(lvRoom.code, 'sockB');
assert.equal(rm.getRoom(lvRoom.code), null, 'Empty lobby should be deleted cleanly');

// 6b. Local mode marks only seat 0 as isHostSeat
const localRoom = rm.createRoom({ hostSocketId: 'locSock', hostName: 'P1', playStyle: 'local' });
const localPub = rm.getPublicRoomState(localRoom, 'locSock');
assert.equal(localPub.managers[0].isHostSeat, true);
assert.equal(localPub.managers[1].isHostSeat, false);
rm.clearTimers(localRoom);

// 6c. custom-host auto-resets when switching to unsupported mode
const chRoom = rm.createRoom({ hostSocketId: 'chA', hostName: 'Commish', playStyle: 'online', initialSettings: { mode: 'blind-clue', hostMode: 'custom-host' } });
rm.updateSettings(chRoom, 'chA', { mode: 'team-auction' });
assert.equal(chRoom.settings.hostMode, 'auto', 'Switching to team-auction must reset custom-host to auto');
const deniedCh = rm.updateSettings(chRoom, 'chA', { hostMode: 'custom-host' });
assert.equal(chRoom.settings.hostMode, 'auto', 'custom-host must not stick on team-auction');
rm.clearTimers(chRoom);

// 6d. showRatings: false strips ovr & tier from public players, team auction, salary cap, and awards
const nrRoom = rm.createRoom({ hostSocketId: 'nrA', hostName: 'NoRat', playStyle: 'online', initialSettings: { mode: 'open-auction', showRatings: false, rosterSize: 5, startingBudget: 20 } });
rm.joinRoom({ code: nrRoom.code, socketId: 'nrB', name: 'Opp' });
rm.startDraft(nrRoom, 'nrA');
const nrPub = rm.getPublicRoomState(nrRoom, 'nrA');
assert.equal(nrPub.auction.player.ovr, undefined, 'showRatings:false must strip ovr');
assert.equal(nrPub.auction.player.tier, undefined, 'showRatings:false must strip tier');

// 6e. Flexible custom bids (arbitrary jump for both take bid & force bid)
const jumpBid = rm.placeBid(nrRoom, 'nrA', nrRoom.managers[0].id, 9);
assert(jumpBid.ok, `Expected flexible $9 jump bid to succeed: ${JSON.stringify(jumpBid)}`);
assert.equal(nrRoom.auction.highBid, 9);
const jumpForce = rm.forceBid(nrRoom, 'nrB', nrRoom.managers[1].id, nrRoom.managers[0].id, 14);
assert(jumpForce.ok, `Expected flexible $14 force bid to succeed: ${JSON.stringify(jumpForce)}`);
assert.equal(nrRoom.auction.highBid, 14);
rm.clearTimers(nrRoom);

// 6f. Package Deal rejects manager with <2 open slots, preserves label while open, & skips cleanly on 0 bids
const pkgRoom = rm.createRoom({ hostSocketId: 'pgA', hostName: 'PkgA', playStyle: 'online', initialSettings: { mode: 'open-auction', rosterSize: 5, startingBudget: 20, packageDealsEnabled: true } });
rm.joinRoom({ code: pkgRoom.code, socketId: 'pgB', name: 'PkgB' });
rm.joinRoom({ code: pkgRoom.code, socketId: 'pgC', name: 'PkgC' });
rm.startDraft(pkgRoom, 'pgA');
for (let i = 0; i < 4; i++) {
  rm.awardPlayerToManager(pkgRoom, pkgRoom.managers[0], rm.drawNextDeckPlayer(pkgRoom), 0, { source: 'leftover' });
}
const stars = PLAYERS.filter((p) => p.tier === 'S').slice(0, 1);
const traps = PLAYERS.filter((p) => p.tier === 'C').slice(0, 1);
pkgRoom.auction = {
  status: 'open', roundNumber: 5, player: stars[0], isPackageDeal: true, packagePlayers: [stars[0], traps[0]],
  customClue: null, cluesShown: 1, highBid: 0, highBidderId: null, highBidderName: null,
  bidIntent: 'take', forceTargetId: null, forceTargetName: null, bidsHistory: [],
  timeLeft: 20, maxTime: 20, phaseLabel: 'PACKAGE DEAL (2 SPOTS!)', sealedBids: {}, sealedRevealed: false, sealedResults: null,
};
const blockedPkgBid = rm.placeBid(pkgRoom, 'pgA', pkgRoom.managers[0].id, 1);
assert(blockedPkgBid.error && blockedPkgBid.error.includes('2 open'), `Expected 2-slot error, got ${JSON.stringify(blockedPkgBid)}`);
const okPkgBid = rm.placeBid(pkgRoom, 'pgB', pkgRoom.managers[1].id, 3);
assert(okPkgBid.ok);
assert.equal(pkgRoom.auction.phaseLabel, 'PACKAGE DEAL (2 SPOTS!)', 'placeBid must preserve PACKAGE DEAL label');
pkgRoom.auction.highBidderId = null; pkgRoom.auction.highBid = 0;
rm.resolveAuctionRound(pkgRoom);
assert.equal(pkgRoom.auction.phaseLabel, 'NO BIDS — PACKAGE PASSED!');
rm.clearTimers(pkgRoom);

// 6g. Blind mode swapRosterSlots keeps revealQueue synced & awards auto-optimize
const rqRoom = rm.createRoom({ hostSocketId: 'rqA', hostName: 'RqA', playStyle: 'online', initialSettings: { mode: 'blind-clue', rosterSize: 5, startingBudget: 20 } });
rm.joinRoom({ code: rqRoom.code, socketId: 'rqB', name: 'RqB' });
rm.startDraft(rqRoom, 'rqA');
const pA = rm.drawNextDeckPlayer(rqRoom);
const pB = rm.drawNextDeckPlayer(rqRoom);
const pkA = rm.awardPlayerToManager(rqRoom, rqRoom.managers[0], pA, 2);
const pkB = rm.awardPlayerToManager(rqRoom, rqRoom.managers[0], pB, 3);
rm.swapRosterSlots(rqRoom, 'rqA', rqRoom.managers[0].id, 0, 1);
const qEntryA = rqRoom.revealQueue.find((q) => q.pickId === pkA.pickId);
const qEntryB = rqRoom.revealQueue.find((q) => q.pickId === pkB.pickId);
assert.equal(qEntryA.slotIndex, 1, 'revealQueue should track swapped pickA at slot 1');
assert.equal(qEntryB.slotIndex, 0, 'revealQueue should track swapped pickB at slot 0');
rqRoom.phase = 'revealing';
const rev1 = rm.revealNextPick(rqRoom);
assert.equal(rev1.entry.player.id, pA.id, 'revealNextPick should reveal pickA after swap');
rm.clearTimers(rqRoom);
console.log('✓ All regression checks passed (leaveRoom, showRatings, custom-host, flexible bids, package deal, revealQueue sync).');

console.log('=== 7. HoopDuel Solo Modes (Daily $15 Cap + Deep Cut 7 Rarity Engine) ===');
const dailyBoard1 = buildDailySalaryCapBoard('2026-12-24');
const dailyBoard2 = buildDailySalaryCapBoard('2026-12-24');
assert.equal(dailyBoard1.length, 5, 'Daily cap board must have 5 tiers');
assert.deepEqual(
  dailyBoard1.flatMap((t) => t.players.map((p) => p.id)),
  dailyBoard2.flatMap((t) => t.players.map((p) => p.id)),
  'Daily cap board MUST be deterministic for the same dateKey'
);
const dailyCapIds = new Set(dailyBoard1.flatMap((t) => t.players.map((p) => p.id)));
assert.equal(dailyCapIds.size, 25, 'Daily cap board must contain 25 unique players');

const sampleFive = dailyBoard1.map((t) => ({ ...t.players[0], capCost: t.cost })); // 5+4+3+2+1 = 15
const dailySim = simulateDailyCapSeason(sampleFive, dailyBoard1, '2026-12-24', 15);
assert.equal(dailySim.wins + dailySim.losses, 82, 'Daily season must sum to 82 games');
assert(dailySim.percentile >= 1 && dailySim.percentile <= 99, 'Percentile out of range');
assert(dailySim.emojiGrid.includes('HOOPDUEL'), 'Share grid must carry HoopDuel branding');

// Verify full 5,200+ historical & active directory + Daniss Jenkins
assert(ALL_NBA_DIRECTORY.length >= 5000, `Expected >= 5000 players in ALL_NBA_DIRECTORY, got ${ALL_NBA_DIRECTORY.length}`);
const danissHits = searchAllPlayers('daniss');
assert(danissHits.length >= 1 && danissHits[0].name === 'Daniss Jenkins', 'searchAllPlayers("daniss") must find Daniss Jenkins');
assert.equal(danissHits[0].id, 'nba_1642450');

// Verify Daniss Jenkins on 6+ APG returns Incorrect with exact stat
const apgPrompt = DEEP_CUT_PROMPTS.find((p) => p.id === 'apg-6');
const danissWrong = evaluateDeepCutAnswer(apgPrompt, 'nba_1642450', []);
assert.equal(danissWrong.valid, false, 'Daniss Jenkins should fail 6+ APG');
assert(danissWrong.reason && danissWrong.reason.includes('APG') && danissWrong.reason.includes('6.0') && !danissWrong.reason.includes('(need '), `Expected natural mismatch reason with exact APG, got "${danissWrong.reason}"`);

// Verify Daniss Jenkins on Undrafted Player succeeds with high deep-cut score (v3 scoring)
const undraftedPrompt = { ...DEEP_CUT_PROMPTS.find((p) => p.id === 'undrafted'), scoreVersion: 3 };
const danissHit = evaluateDeepCutAnswer(undraftedPrompt, 'nba_1642450', []);
assert.equal(danissHit.valid, true, 'Daniss Jenkins should match Undrafted Player');
assert(danissHit.points >= 55, `Expected solid/deep-cut points for Daniss Jenkins, got ${danissHit.points}`);
const reavesHit = evaluateDeepCutAnswer(undraftedPrompt, ALL_NBA_DIRECTORY.find(p => p.name === 'Austin Reaves').id, []);
assert(reavesHit.valid && reavesHit.points <= 32, `Expected well-known Austin Reaves <= 32 pts, got ${reavesHit.points}`);

// Verify every Deep Cut 7 prompt matches >= 20 players in the 5,200+ directory
for (const pr of DEEP_CUT_PROMPTS) {
  const count = ALL_NBA_DIRECTORY.filter((p) => pr.matches(p)).length;
  assert(count >= 20, `Deep Cut prompt "${pr.id}" only matched ${count} players (need >= 20)`);
}
const dcDaily1 = getDeepCutRoundPrompts({ mode: 'daily', dateKey: '2026-12-24' });
const dcDaily2 = getDeepCutRoundPrompts({ mode: 'daily', dateKey: '2026-12-24' });
assert.equal(dcDaily1.length, 7, 'Deep Cut round must have 7 prompts');
assert.deepEqual(dcDaily1.map((p) => p.id), dcDaily2.map((p) => p.id), 'Daily Deep Cut prompts must be deterministic');
assert.equal(new Set(dcDaily1.map((p) => p.id)).size, 7, 'All 7 prompts must be distinct');

// Verify rarity favors obscure players over obvious superstars
const apgPool = ALL_NBA_DIRECTORY.filter((p) => apgPrompt.matches(p));
const obviousPg = apgPool.find((p) => p.name === 'Magic Johnson') || apgPool[0];
const obscurePg = [...apgPool].sort((a, b) => (a.curated ? 1 : 0) - (b.curated ? 1 : 0) || (a.ppg ?? 0) - (b.ppg ?? 0))[0];
const obR = computePlayerRarity(obviousPg, apgPool);
const dcR = computePlayerRarity(obscurePg, apgPool);
assert(dcR.points > obR.points, `Deep cut ${obscurePg.name} (${dcR.points} pts) must beat obvious ${obviousPg.name} (${obR.points} pts)`);
assert(dcR.multiplier > obR.multiplier, `Deep cut ${obscurePg.name} (${dcR.multiplier}x) must beat obvious ${obviousPg.name} (${obR.multiplier}x)`);
console.log(`✓ Solo modes verified (${ALL_NBA_DIRECTORY.length} players, Daniss Jenkins searchable + mismatch feedback, ${obscurePg.name} ${dcR.points}pts/${dcR.multiplier}x vs ${obviousPg.name} ${obR.points}pts/${obR.multiplier}x).`);

// Daily board position balance check
for (const t of dailyBoard1) {
  assert.deepEqual(t.players.map((p) => p.boardPos), ['PG', 'SG', 'SF', 'PF', 'C'], `Daily tier $${t.cost} must be PG-C balanced`);
}

// Fuzzy autocorrect pure-recall resolver checks
const typoDaniss = resolveTypedPlayer('danis jenkins');
assert.equal(typoDaniss.status, 'matched');
assert.equal(typoDaniss.player.name, 'Daniss Jenkins');
assert.equal(typoDaniss.autocorrected, true);

const typoWade = resolveTypedPlayer('dwyne wade');
assert.equal(typoWade.status, 'matched');
assert.equal(typoWade.player.name, 'Dwyane Wade');
assert.equal(typoWade.autocorrected, true);

const aliasShaq = resolveTypedPlayer('shaq');
assert.equal(aliasShaq.status, 'matched');
assert.equal(aliasShaq.player.name, "Shaquille O'Neal");

const ambigJenkins = resolveTypedPlayer('jenkins');
assert.equal(ambigJenkins.status, 'ambiguous');

const missingPlayer = resolveTypedPlayer('zzzzqqqq');
assert.equal(missingPlayer.status, 'not-found');

// $15 Playoff Gauntlet checks
const bosses = buildGauntletBosses('2026-12-24');
assert.equal(bosses.length, 4, 'Gauntlet must have 4 bosses');
for (const b of bosses) {
  assert.equal(b.squad.length, 5, `Boss ${b.name} must have 5 players`);
}
assert(bosses[3].metrics.teamOvr >= bosses[0].metrics.teamOvr, 'Finals boss should be stronger than Round 1');
const userSquadByPos = {
  PG: dailyBoard1[0].players[0],
  SG: dailyBoard1[1].players[1],
  SF: dailyBoard1[2].players[2],
  PF: dailyBoard1[3].players[3],
  C: dailyBoard1[4].players[4],
};
const gSeries = simulateGauntletSeries(userSquadByPos, bosses[0], 0, '2026-12-24');
assert(gSeries.userWins === 4 || gSeries.bossWins === 4, 'Gauntlet series must go to 4 wins');
assert(gSeries.games.length >= 4 && gSeries.games.length <= 7);
const gShare = buildGauntletShareText({ mode: 'daily', challengeNum: 5, roundResults: [gSeries], wonAll: false });
assert(gShare.includes('HOOPDUEL $15 GAUNTLET'));
console.log(`✓ Balanced PG-C boards, fuzzy autocorrect (danis jenkins -> Daniss Jenkins) & 4-round Playoff Gauntlet verified (R1 ${gSeries.won ? 'WIN' : 'LOSS'} ${gSeries.seriesScore}).`);

console.log('=== 8. Endless Dynasty & Daily Leaderboard Store + HTTP API Checks ===');
const dynastyBosses = Array.from({ length: 10 }, (_, i) => buildDynastyBoss(i + 1, '2026-12-24'));
assert.equal(dynastyBosses.length, 10);
for (const b of dynastyBosses) {
  assert.equal(b.squad.length, 5, `Dynasty boss R${b.round} must have 5 players`);
  assert.deepEqual(b.squad.map((p) => p.slotPos), ['PG', 'SG', 'SF', 'PF', 'C']);
}
assert(
  dynastyBosses[9].metrics.teamOvr + dynastyBosses[9].boost >
  dynastyBosses[0].metrics.teamOvr + dynastyBosses[0].boost,
  'Round 10 boss must be harder than Round 1 boss'
);
assert(dynastyBosses[5].boost > 0 && dynastyBosses[9].boost > dynastyBosses[5].boost, 'R6+ boost must escalate');
const dySeries = simulateDynastySeries(userSquadByPos, dynastyBosses[0], 1, '2026-12-24', 0);
assert(dySeries.userWins === 4 || dySeries.bossWins === 4);
assert.equal(dySeries.rewardCash, dySeries.won ? 1 : 0);
const dyShare = buildDynastyShareText({
  mode: 'daily',
  challengeNum: 5,
  rings: 5,
  totalWins: 21,
  totalLosses: 9,
  finalOvr: 92.3,
  challengeUrl: 'https://example.com/daily?c=abc',
});
assert(dyShare.includes('HOOPDUEL $15 ENDLESS DYNASTY'));
assert(dyShare.includes('https://example.com/daily?c=abc'));

// LeaderboardStore unit + HTTP checks (use isolated test dateKey so we don't pollute live data)
const testDate = '2099-01-01';
const lb = new LeaderboardStore({ databaseUrl: '' });
await lb.init();
assert.equal(lb.storageMode, 'file', 'Unset databaseUrl should use file/memory storageMode');
const globalSeed = await lb.getBoard({ mode: 'deep-cut', dateKey: testDate, groupCode: '', clientId: '' });
assert.equal(globalSeed.top.length, 0, 'Global board must have ZERO seeded bots');

const emptyGroup = await lb.getBoard({ mode: 'deep-cut', dateKey: testDate, groupCode: 'TESTGRP', clientId: '' });
assert.equal(emptyGroup.top.length, 0, 'Friends Group board must have ZERO seeded bots');

// Best-score-only upsert + tiebreaker ordering
const sub1 = await lb.submit({
  mode: 'deep-cut', dateKey: testDate, name: 'Alex', groupCode: 'TESTGRP',
  score: 520, tiebreaker: 15000, meta: { hits: 7, comboOddsText: '1 in 15,000' }, clientId: 'cid_test_alex',
});
assert.equal(sub1.improved, true);
const subWorse = await lb.submit({
  mode: 'deep-cut', dateKey: testDate, name: 'Alex', groupCode: 'TESTGRP',
  score: 400, tiebreaker: 2000, meta: { hits: 6, comboOddsText: '1 in 2,000' }, clientId: 'cid_test_alex',
});
assert.equal(subWorse.improved, false, 'Lower score must not overwrite better score');
assert.equal(subWorse.entry.score, 520);
const subTie = await lb.submit({
  mode: 'deep-cut', dateKey: testDate, name: 'Alex', groupCode: 'TESTGRP',
  score: 520, tiebreaker: 25000, meta: { hits: 7, comboOddsText: '1 in 25,000' }, clientId: 'cid_test_alex',
});
assert.equal(subTie.improved, true, 'Higher tiebreaker on tied score must improve');
const subFriend = await lb.submit({
  mode: 'deep-cut', dateKey: testDate, name: 'Jordan', groupCode: 'TESTGRP',
  score: 520, tiebreaker: 30000, meta: { hits: 7, comboOddsText: '1 in 30,000' }, clientId: 'cid_test_jordan',
});
assert.equal(subFriend.top[0].name, 'Jordan', 'Higher tiebreaker should rank ahead');
assert.equal(subFriend.top[1].name, 'Alex');
assert.equal(subFriend.totalEntries, 2, 'Group board must contain only the 2 real friends');

// Clean up test date entries from store and verify HTTP endpoints
const lbApp = express();
lbApp.use(express.json());
lbApp.get('/api/leaderboard/:mode', async (req, res) => {
  const mode = String(req.params.mode || '').toLowerCase();
  if (!VALID_LEADERBOARD_MODES.has(mode)) return res.status(400).json({ ok: false });
  res.json({ ok: true, ...(await lb.getBoard({ mode, dateKey: req.query.dateKey, groupCode: req.query.group, clientId: req.query.clientId })) });
});
lbApp.post('/api/leaderboard/:mode', async (req, res) => {
  const mode = String(req.params.mode || '').toLowerCase();
  if (!VALID_LEADERBOARD_MODES.has(mode)) return res.status(400).json({ ok: false });
  res.json({ ok: true, ...(await lb.submit({ mode, ...(req.body || {}) })) });
});
const lbServer = createServer(lbApp);
await new Promise((r) => lbServer.listen(0, r));
const lbPort = lbServer.address().port;
const getDC = await (await fetch(`http://localhost:${lbPort}/api/leaderboard/deep-cut?dateKey=${testDate}`)).json();
assert.equal(getDC.ok, true);
assert.equal(getDC.storage, 'file');
assert.equal(getDC.totalEntries, 2, `Expected exactly 2 real global entries (zero seeded bots), got ${getDC.totalEntries}`);
const postDY = await (await fetch(`http://localhost:${lbPort}/api/leaderboard/dynasty`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    dateKey: testDate, name: 'KobeFan', groupCode: 'HTTPGRP',
    score: 7, tiebreaker: 30940, meta: { gamesRecord: '30-14', finalOvr: 94.0 }, clientId: 'cid_http_1',
  }),
})).json();
assert.equal(postDY.ok, true);
assert.equal(postDY.myRank, 1);
const getDY = await (await fetch(`http://localhost:${lbPort}/api/leaderboard/dynasty?dateKey=${testDate}&group=HTTPGRP&clientId=cid_http_1`)).json();
assert.equal(getDY.ok, true);
assert.equal(getDY.top.length, 1);
lbServer.close();
console.log('✓ Endless Dynasty (R1-R10 escalation), LeaderboardStore (file/pg-ready) & HTTP /api/leaderboard/* verified.');

console.log('=== 9. Live Multiplayer Deep Cut Duel E2E Test ===');
const duelCreated = await emit(c1, 'room:create', {
  hostName: 'RivalA',
  playStyle: 'online',
  initialSettings: { mode: 'deep-cut-duel', shotClockSeconds: 25 },
});
assert(duelCreated.ok);
const duelJoined = await emit(c2, 'room:join', { code: duelCreated.code, name: 'RivalB' });
assert(duelJoined.ok);
const duelRoom = rm.getRoom(duelCreated.code);
const rivalAId = duelRoom.managers[0].id;
const rivalBId = duelRoom.managers[1].id;

await emit(c1, 'room:start');
assert.equal(duelRoom.deepCut.status, 'playing');
assert.equal(duelRoom.deepCut.totalRounds, 7);

// Unrecognized player returns amber feedback and does NOT burn a try
const badName = await emit(c1, 'deepcut:guess', { managerId: rivalAId, guess: 'zzzzqqqq' });
assert.equal(badName.ok, false);
assert.equal(badName.feedbackTone, 'amber');
assert.equal(duelRoom.deepCut.roundAnswers[rivalAId].triesLeft, 3, 'Unrecognized name must NOT burn a try');

// Find a valid player matching Round 1 prompt and lock in RivalA ONLY
const r1Prompt = duelRoom.deepCut.prompts[0];
const r1Match = ALL_NBA_DIRECTORY.find((p) => r1Prompt.matches(p));
assert(r1Match, `No player matched round 1 prompt ${r1Prompt.id}`);
const lockA = await emit(c1, 'deepcut:guess', { managerId: rivalAId, guess: r1Match.name });
assert.equal(lockA.ok, true);
assert.equal(duelRoom.deepCut.status, 'playing', 'Round must stay open until RivalB locks in');

// Verify RivalB CANNOT see RivalA's secret pick while round is playing!
const pubB = rm.getPublicRoomState(duelRoom, c2.id);
const aFromB = pubB.deepCut.players.find((p) => p.id === rivalAId);
assert.equal(aFromB.locked, true, 'RivalB should see RivalA is locked');
assert.equal(aFromB.myRoundResult, null, 'RivalB MUST NOT see RivalA pick while playing!');

// RivalB locks in the exact SAME player -> triggers round-reveal with duplicatePick: true!
const lockB = await emit(c2, 'deepcut:guess', { managerId: rivalBId, guess: r1Match.name });
assert.equal(lockB.ok, true);
assert.equal(duelRoom.deepCut.status, 'round-reveal', 'Round should reveal once both players lock in');
assert.equal(duelRoom.deepCut.lastRoundReveal.entries.length, 2);
assert(duelRoom.deepCut.lastRoundReveal.entries.every((e) => e.duplicatePick === true), 'Identical picks must be flagged duplicatePick');

// Play rounds 2..7 cleanly to finish & verify standings + sessionLeaderboard
for (let r = 1; r < 7; r++) {
  await emit(c1, 'deepcut:next');
  assert.equal(duelRoom.deepCut.roundIdx, r);
  const pr = duelRoom.deepCut.prompts[r];
  const usedA = new Set(duelRoom.deepCut.scores[rivalAId].usedPlayerIds);
  const matchA = ALL_NBA_DIRECTORY.find((p) => !usedA.has(p.id) && pr.matches(p));
  assert(matchA);
  await emit(c1, 'deepcut:guess', { managerId: rivalAId, guess: matchA.name });
  await emit(c2, 'deepcut:skip', { managerId: rivalBId });
  assert.equal(duelRoom.deepCut.status, 'round-reveal');
}

await emit(c1, 'deepcut:next');
assert.equal(duelRoom.deepCut.status, 'finished');
assert.equal(duelRoom.phase, 'showdown');
const finalDuelPub = rm.getPublicRoomState(duelRoom, c1.id);
assert.equal(finalDuelPub.deepCut.standings[0].name, 'RivalA');
assert.equal(finalDuelPub.deepCut.standings[0].hits, 7);
assert.equal(finalDuelPub.sessionLeaderboard[0].name, 'RivalA');
assert.equal(finalDuelPub.sessionLeaderboard[0].titles, 1);
rm.clearTimers(duelRoom);
console.log(`✓ Live Deep Cut Duel verified (secret lock-in, SAME PICK flag, 7-round finish, RivalA ${finalDuelPub.deepCut.standings[0].totalPoints} pts & Room Leaderboard win).`);

console.log('=== 10. Current Season 2026-27 OVRs, Balanced Scarcity Deck & Manual Slot Picking ===');
const curPool = getPoolPlayers('current');
const curById = new Map(curPool.map((p) => [p.id, p]));
for (const retiredId of ['chris-paul', 'kemba-walker', 'udonis-haslem', 'ben-simmons']) {
  assert(!curById.has(retiredId), `Retired/inactive player ${retiredId} MUST NOT appear in Current NBA pool`);
}
assert(curById.get('nikola-jokic').ovr >= 96, 'Jokic 2026-27 OVR must be >= 96');
assert(curById.get('shai-gilgeous-alexander').ovr >= 96, 'Shai 2026-27 OVR must be >= 96');
assert(curById.get('luka-doncic').ovr >= 96, 'Luka 2026-27 OVR must be >= 96');
assert.equal(curById.get('luka-doncic').team, 'LAL', 'Luka 2026-27 team must be LAL');
assert(curById.get('luka-doncic').stats.ppg >= 30, `Luka 2026-27 PPG should be >= 30, got ${curById.get('luka-doncic').stats.ppg}`);
assert.equal(curById.get('victor-wembanyama').team, 'SAS', 'Wemby 2026-27 team must be SAS');
assert(curById.get('victor-wembanyama').stats.ppg >= 28, `Wemby 2026-27 PPG should be >= 28, got ${curById.get('victor-wembanyama').stats.ppg}`);
assert.equal(curById.get('giannis-antetokounmpo').team, 'MIA', 'Giannis 2026-27 team must be MIA');
assert.equal(curById.get('kevin-durant').team, 'HOU', 'KD 2026-27 team must be HOU');
assert.equal(curById.get('lebron-james').team, 'PHI', 'LeBron 2026-27 team must be PHI');
assert(curById.get('lebron-james').ovr <= 90, `LeBron 2026-27 OVR should be <= 90, got ${curById.get('lebron-james').ovr}`);
assert(curById.get('deandre-jordan').ovr <= 76, `DeAndre Jordan 2026-27 OVR should be <= 76, got ${curById.get('deandre-jordan').ovr}`);
assert(curById.get('clint-capela').ovr <= 76, `Clint Capela 2026-27 OVR should be <= 76, got ${curById.get('clint-capela').ovr}`);
assert(curById.get('khris-middleton').ovr <= 77, `Khris Middleton 2026-27 OVR should be <= 77, got ${curById.get('khris-middleton').ovr}`);
assert(curById.get('cade-cunningham').ovr >= 91, `Cade 2026-27 OVR should be >= 91, got ${curById.get('cade-cunningham').ovr}`);
assert(curById.get('jalen-johnson').ovr >= 90, `Jalen Johnson 2026-27 OVR should be >= 90, got ${curById.get('jalen-johnson').ovr}`);
assert(curById.get('deni-avdija').ovr >= 89, `Deni Avdija 2026-27 OVR should be >= 89, got ${curById.get('deni-avdija').ovr}`);
console.log(`✓ Current NBA 2026-27 pool verified (${curPool.length} active players; Luka ${curById.get('luka-doncic').stats.ppg} PPG/LAL, Wemby ${curById.get('victor-wembanyama').stats.ppg} PPG/SAS, Giannis MIA, LeBron PHI/${curById.get('lebron-james').ovr}, KD HOU).`);

// Balanced-with-scarcity-variance deck test across 20 runs (2 players, 5-man roster -> window 15)
const centerCounts = new Set();
for (let run = 0; run < 20; run++) {
  const deck = buildBalancedDraftDeck(curPool, 2, 5);
  const first15 = [...deck].reverse().slice(0, 15);
  const guards = first15.filter((p) => p.primaryPos === 'PG' || p.primaryPos === 'SG').length;
  const centers = first15.filter((p) => p.primaryPos === 'C').length;
  centerCounts.add(centers);
  assert(guards <= 7, `Guard flood in run ${run}: ${guards} guards in first 15 lots`);
  assert(centers >= 2, `Zero/one center in run ${run}: ${centers} centers in first 15 lots`);
  for (let i = 2; i < first15.length; i++) {
    const g0 = first15[i - 2].primaryPos === 'PG' || first15[i - 2].primaryPos === 'SG';
    const g1 = first15[i - 1].primaryPos === 'PG' || first15[i - 1].primaryPos === 'SG';
    const g2 = first15[i].primaryPos === 'PG' || first15[i].primaryPos === 'SG';
    assert(!(g0 && g1 && g2), `Found 3 consecutive guards in run ${run} at index ${i}`);
  }
}
assert(centerCounts.size >= 2, `Expected variance in Center count across 20 runs, got ${[...centerCounts]}`);
console.log(`✓ Balanced scarcity deck verified across 20 runs (no guard floods, no 3-guard streaks, Center counts seen: ${[...centerCounts].sort().join('/')}).`);

// Manual position slot picking test (slotIndex: 4 persists through subsequent pick & enterShowdownPhase!)
const slotRoom = rm.createRoom({
  hostSocketId: 'slotA',
  hostName: 'SlotMgr',
  playStyle: 'online',
  initialSettings: { mode: 'open-auction', poolPreset: 'current', rosterSize: 5, startingBudget: 20 },
});
rm.joinRoom({ code: slotRoom.code, socketId: 'slotB', name: 'OppMgr' });
rm.startDraft(slotRoom, 'slotA');
const curryNow = curById.get('stephen-curry');
const jokerNow = curById.get('nikola-jokic');
slotRoom.auction.player = curryNow;
const manualBidRes = rm.placeBid(slotRoom, 'slotA', slotRoom.managers[0].id, 4, 4); // Put Curry in slot 4 (C)!
assert(manualBidRes.ok);
rm.resolveAuctionRound(slotRoom);
assert.equal(slotRoom.managers[0].manualLineup, true, 'Choosing a slot must set manualLineup = true');
assert.equal(slotRoom.managers[0].roster[4].pick?.player.id, curryNow.id, 'Curry should be in manually chosen slot 4 (C)');
// Second pick (auto slot) must NOT move Curry out of slot 4
rm.awardPlayerToManager(slotRoom, slotRoom.managers[0], jokerNow, 5, { source: 'auction' });
assert.equal(slotRoom.managers[0].roster[4].pick?.player.id, curryNow.id, 'Subsequent pick must NOT overwrite manual slot 4');
rm.enterShowdownPhase(slotRoom);
assert.equal(slotRoom.managers[0].roster[4].pick?.player.id, curryNow.id, 'enterShowdownPhase must respect manualLineup = true');
rm.clearTimers(slotRoom);
console.log('✓ Manual position slot picking verified (Curry held in C slot through 2nd pick & Showdown).');

console.log('=== 11. Turn-Based Auction, Balanced Deck, Accept Free ($0) & Minutes ===');
// 11a. Balanced un-stacked deck (non-chaos): 2–4 superstars (91+), <= 1 low OVR (<=79), >= 14 playable (80+), real variety!
for (let run = 0; run < 20; run++) {
  const qDeck = buildBalancedDraftDeck(curPool, 2, 5, 'current');
  const win15 = [...qDeck].reverse().slice(0, 15);
  const lows = win15.filter((p) => p.ovr <= 79).length;
  const stars = win15.filter((p) => p.ovr >= 91).length;
  const nonStars = win15.filter((p) => p.ovr <= 90).length;
  const playable = win15.filter((p) => p.ovr >= 80).length;
  assert(lows <= 1, `Too many low-OVR players in run ${run}: ${lows} players <= 79`);
  assert(stars >= 2 && stars <= 4, `Expected 2–4 superstars (91+) in run ${run}, got ${stars}`);
  assert(nonStars >= 10, `Expected >= 10 non-superstars (<=90) in run ${run}, got ${nonStars}`);
  assert(playable >= 14, `Expected >= 14 playable players (80+) in run ${run}, got ${playable}`);
}
console.log('✓ Balanced un-stacked Current NBA deck verified across 20 runs (2–4 stars, >=10 starters/roles, <=1 low OVR).');

// 11b. Turn-based auction + active-player-only clock + out-of-turn block + timeout auto-pass
const ptRoom = rm.createRoom({
  hostSocketId: 'ptA',
  hostName: 'TurnA',
  playStyle: 'online',
  initialSettings: { mode: 'open-auction', poolPreset: 'current', rosterSize: 5, startingBudget: 20, shotClockSeconds: 20, budgetRule: 'reserve-one', packageDealsEnabled: false },
});
rm.joinRoom({ code: ptRoom.code, socketId: 'ptB', name: 'TurnB' });
rm.startDraft(ptRoom, 'ptA');
const ptMgrA = ptRoom.managers[0];
const ptMgrB = ptRoom.managers[1];

assert.equal(ptRoom.auction.activeTurnManagerId, ptMgrA.id, 'Round 1 must start on TurnA');
const outOfTurn = rm.placeBid(ptRoom, 'ptB', ptMgrB.id, 1);
assert(outOfTurn.error && outOfTurn.error.includes("TurnA's turn"), `Expected out-of-turn block, got ${JSON.stringify(outOfTurn)}`);
const outOfTurnPass = rm.passTurn(ptRoom, 'ptB', ptMgrB.id);
assert(outOfTurnPass.error && outOfTurnPass.error.includes("TurnA's turn"));

// Tick clock down to 4s -> TurnA bids -> clock resets to 20s AND turn hands cleanly to TurnB!
ptRoom.auction.timeLeft = 4;
const ptBid = rm.placeBid(ptRoom, 'ptA', ptMgrA.id, 2);
assert(ptBid.ok);
assert.equal(ptRoom.auction.timeLeft, 20, 'Per-turn timer must reset to full maxTime (20s) on every bid');
assert.equal(ptRoom.auction.activeTurnManagerId, ptMgrB.id, 'Turn must hand off to TurnB after TurnA bids');

// Fresh round: starts on TurnB! Simulate down to 3s -> TurnB passes at $0 -> clock resets to 20s & TurnA gets Accept Free ($0)!
rm.startNextAuctionRound(ptRoom);
assert.equal(ptRoom.auction.activeTurnManagerId, ptMgrB.id, 'Round 2 opening turn must rotate to TurnB');
const freePlayer = ptRoom.auction.player;
ptRoom.auction.timeLeft = 3;
const ptPassB = rm.passTurn(ptRoom, 'ptB', ptMgrB.id);
assert(ptPassB.ok);
assert.equal(ptRoom.auction.status, 'open', 'Auction must stay open for remaining player to Accept Free or Pass');
assert.equal(ptRoom.auction.activeTurnManagerId, ptMgrA.id, 'Turn must hand to TurnA after TurnB passes');
assert.equal(ptRoom.auction.timeLeft, 20, 'Per-turn timer must reset to 20s after opponent passes');
const ptPubA = rm.getPublicRoomState(ptRoom, 'ptA');
assert.equal(ptPubA.auction.uncontestedAcceptorId, ptMgrA.id, 'Player A should be offered Accept Free ($0)');

const acceptRes = rm.acceptUncontested(ptRoom, 'ptA', ptMgrA.id, 2);
assert(acceptRes.ok, `acceptUncontested failed: ${JSON.stringify(acceptRes)}`);
assert.equal(ptMgrA.budget, 20, 'Accept Free ($0) must keep budget at $20');
assert.equal(ptMgrA.roster[2].pick?.player.id, freePlayer.id, 'Accepted free player must land in chosen slot 2');

// Fresh round: TurnA times out -> ONLY TurnA auto-passes, TurnB gets a fresh 20s clock!
rm.startNextAuctionRound(ptRoom);
assert.equal(ptRoom.auction.activeTurnManagerId, ptMgrA.id, 'Round 3 opening turn rotates back to TurnA');
ptRoom.auction.timeLeft = 0;
rm.handleTurnTimeout(ptRoom);
assert.equal(ptMgrA.passedCurrent, true, 'Timeout must auto-pass ONLY the active player (TurnA)');
assert.equal(ptMgrB.passedCurrent, false, 'Waiting player (TurnB) must NOT be auto-passed on TurnA timeout');
assert.equal(ptRoom.auction.status, 'open', 'Round must stay open for TurnB after TurnA times out');
assert.equal(ptRoom.auction.activeTurnManagerId, ptMgrB.id, 'Turn must hand off to TurnB on TurnA timeout');
assert.equal(ptRoom.auction.timeLeft, 20, 'TurnB must receive a fresh 20s clock');
rm.passTurn(ptRoom, 'ptB', ptMgrB.id);
assert.equal(ptRoom.auction.phaseLabel, 'NO BIDS — PASSED!', 'Double-pass must skip cleanly even under reserve-one');

// Fresh round: BOTH players pass on reserve-one -> clean skip (NO forced assignment!)
rm.startNextAuctionRound(ptRoom);
assert.equal(ptRoom.auction.activeTurnManagerId, ptMgrB.id, 'Round 4 opening turn rotates to TurnB');
const slotsABefore = countOpenSlots(ptMgrA.roster);
const slotsBBefore = countOpenSlots(ptMgrB.roster);
assert(rm.passTurn(ptRoom, 'ptB', ptMgrB.id).ok);
assert(rm.passTurn(ptRoom, 'ptA', ptMgrA.id).ok);
assert.equal(ptRoom.auction.phaseLabel, 'NO BIDS — PASSED!', 'Double-pass must skip cleanly even under reserve-one');
assert.equal(countOpenSlots(ptMgrA.roster), slotsABefore, 'Player A must not be forced a skipped player');
assert.equal(countOpenSlots(ptMgrB.roster), slotsBBefore, 'Player B must not be forced a skipped player');
rm.clearTimers(ptRoom);
console.log('✓ Per-turn clock reset, Accept Free ($0) with slot pick, and double-pass clean skip verified.');

// 11c. Playoff / Game Minutes Allocation (7-man 240-min rotation, stronger fatigue curve, toggle OFF)
assert.equal(computeFatiguePenalty(38), 0, '38m should have 0 fatigue');
assert.equal(computeFatiguePenalty(42), 1.4, '42m should have 1.4 fatigue');
assert.equal(computeFatiguePenalty(48), 8.0, '48m should have 8.0 fatigue');
const minRoom = rm.createRoom({
  hostSocketId: 'mnA',
  hostName: 'CoachA',
  playStyle: 'online',
  initialSettings: { mode: 'open-auction', rosterSize: 7, startingBudget: 24, minutesAllocationEnabled: true },
});
rm.joinRoom({ code: minRoom.code, socketId: 'mnB', name: 'CoachB' });
rm.startDraft(minRoom, 'mnA');
const mA = minRoom.managers[0];
const mB = minRoom.managers[1];
[byName('Stephen Curry'), byName('Klay Thompson'), byName('LeBron James'), byName('Tim Duncan'), byName("Shaquille O'Neal"), byName('Alex Caruso'), byName('Brian Scalabrine')].forEach((pl, i) => {
  mA.roster[i].pick = { pickId: `ma_${i}`, player: pl, pricePaid: 3, revealed: true };
  mB.roster[i].pick = { pickId: `mb_${i}`, player: PLAYERS[i + 15], pricePaid: 3, revealed: true };
});
minRoom.phase = 'showdown';
const ovrDefault = calculateTeamMetrics(mA.roster, true).teamOvr;
// Give Scalabrine (BN, slot 6) 0 minutes & push starters to 40-41 (moderate fatigue)
const minRes = rm.setRosterMinutes(minRoom, 'mnA', mA.id, [41, 40, 41, 40, 40, 38, 0]);
assert(minRes.ok);
assert.equal(mA.roster.reduce((s, sl) => s + sl.minutes, 0), 240, '7-man minutes must sum to 240');
assert.equal(mA.roster[6].minutes, 0, 'Scalabrine should stay at 0 minutes');
const ovrCustom = calculateTeamMetrics(mA.roster, true).teamOvr;
assert(ovrCustom > ovrDefault, `Benching Scalabrine (0m) should raise Team OVR (${ovrDefault} -> ${ovrCustom})`);
// Confirm extreme 48m overload drops Team OVR noticeably vs balanced 38m!
const overworked = createEmptyRoster(5, 'strict');
const fresh = createEmptyRoster(5, 'strict');
[byName('Stephen Curry'), byName('Klay Thompson'), byName('LeBron James'), byName('Tim Duncan'), byName("Shaquille O'Neal")].forEach((pl, i) => {
  overworked[i].pick = { pickId: `ow_${i}`, player: pl, pricePaid: 4, revealed: true };
  overworked[i].minutes = 48;
  fresh[i].pick = { pickId: `fr_${i}`, player: pl, pricePaid: 4, revealed: true };
  fresh[i].minutes = 38;
});
const ovrFresh = calculateTeamMetrics(fresh, true).teamOvr;
const ovrOverworked = calculateTeamMetrics(overworked, true).teamOvr;
assert(ovrFresh - ovrOverworked >= 6, `Expected 48m fatigue drop >= 6 OVR (${ovrFresh} -> ${ovrOverworked})`);
// Confirm minutesAllocationEnabled: false rejects setRosterMinutes
const noMinRoom = rm.createRoom({
  hostSocketId: 'nm1',
  hostName: 'NoMin',
  playStyle: 'online',
  initialSettings: { mode: 'open-auction', rosterSize: 5, minutesAllocationEnabled: false },
});
rm.joinRoom({ code: noMinRoom.code, socketId: 'nm2', name: 'NoMinB' });
rm.startDraft(noMinRoom, 'nm1');
const deniedMin = rm.setRosterMinutes(noMinRoom, 'nm1', noMinRoom.managers[0].id, [42, 42, 42, 42, 42]);
assert(deniedMin.error && deniedMin.error.includes('disabled'), `Expected minutes disabled error, got ${JSON.stringify(deniedMin)}`);
rm.clearTimers(noMinRoom);
// Confirm box score includes MIN & 0-min player gets 0 pts
const gm1 = minRoom.simulation.series.games[0];
const benchRow = gm1.boxScoreA.find((r) => r.name === 'Brian Scalabrine');
assert(benchRow, 'Scalabrine should appear in box score');
assert.equal(benchRow.min, 0);
assert.equal(benchRow.pts, 0, '0-minute player must score 0 pts');
assert.equal(gm1.boxScoreA.reduce((s, r) => s + r.pts, 0), gm1.scoreA, 'Active box score pts must sum to team score');
rm.clearTimers(minRoom);
console.log(`✓ Minutes allocation verified (Team OVR ${ovrDefault} -> ${ovrCustom} after benching 74 OVR to 0m, box score MIN & 0m=>0pts).`);

console.log('=== 12. Scottie Barnes 2026-27 Stats, showStats Toggle, Prep Gate & Injury Sim ===');
// 12a. Scottie Barnes curated & live 2026-27 stats/accolades + caliber-blended OVRs
const scottieCurated = byName('Scottie Barnes');
assert.equal(scottieCurated.stats.allStars, 2, 'Scottie Barnes must have 2 All-Stars');
assert(scottieCurated.ratings.defense >= 90, `Scottie Barnes defense must be >= 90, got ${scottieCurated.ratings.defense}`);

const scottieNow = curById.get('scottie-barnes');
assert.equal(scottieNow.statsSeason, '2026-27', 'Scottie Barnes must carry 2026-27 statsSeason');
assert.equal(scottieNow.team, 'TOR');
assert(scottieNow.stats.ppg >= 25, `Scottie Barnes 2026-27 PPG should be >= 25, got ${scottieNow.stats.ppg}`);
assert.equal(scottieNow.stats.allStars, 2);
assert(scottieNow.ovr >= 92, `Scottie Barnes 2026-27 OVR should be >= 92, got ${scottieNow.ovr}`);
assert(curById.get('jayson-tatum').ovr >= 94, `Tatum caliber OVR should be >= 94, got ${curById.get('jayson-tatum').ovr}`);
assert(curById.get('joel-embiid').ovr >= 90, `Embiid caliber OVR should be >= 90, got ${curById.get('joel-embiid').ovr}`);
assert(curById.get('anthony-davis').ovr >= 91, `AD caliber OVR should be >= 91, got ${curById.get('anthony-davis').ovr}`);
assert(curById.get('lebron-james').ovr <= 90, `LeBron 2026-27 OVR should be <= 90, got ${curById.get('lebron-james').ovr}`);
console.log(`✓ Scottie Barnes 2026-27 (${scottieNow.stats.ppg}/${scottieNow.stats.rpg}/${scottieNow.stats.apg}, ${scottieNow.stats.gp} GP, ${scottieNow.ovr} OVR) & caliber-blended OVRs verified.`);

// 12a-2. showStats: false strips stats & statsSeason in open-auction while preserving mystery-stats clue sheet
const hsOpen = rm.createRoom({
  hostSocketId: 'hs1',
  hostName: 'NoStatsA',
  playStyle: 'online',
  initialSettings: { mode: 'open-auction', poolPreset: 'current', showStats: false },
});
rm.joinRoom({ code: hsOpen.code, socketId: 'hs2', name: 'NoStatsB' });
rm.startDraft(hsOpen, 'hs1');
const hsPub = rm.getPublicRoomState(hsOpen, 'hs1');
assert.equal(hsPub.settings.showStats, false);
assert.equal(hsPub.auction.player.stats, undefined, 'showStats:false must strip stats in open-auction');
assert.equal(hsPub.auction.player.statsSeason, undefined, 'showStats:false must strip statsSeason in open-auction');
rm.clearTimers(hsOpen);

const hsMyst = rm.createRoom({
  hostSocketId: 'hm1',
  hostName: 'MystA',
  playStyle: 'online',
  initialSettings: { mode: 'mystery-stats', poolPreset: 'current', showStats: false },
});
rm.joinRoom({ code: hsMyst.code, socketId: 'hm2', name: 'MystB' });
rm.startDraft(hsMyst, 'hm1');
const hmPub = rm.getPublicRoomState(hsMyst, 'hm1');
assert(hmPub.auction.player.isHidden && hmPub.auction.player.stats && typeof hmPub.auction.player.stats.ppg === 'number', 'mystery-stats must keep clue stats even when showStats is false');
rm.clearTimers(hsMyst);
console.log('✓ showStats toggle verified (strips stats/statsSeason in open mode, preserves mystery-stats clues).');

// 12b. Prep phase with CPU bot auto-ready + human minutes edit before Ready Up
const prRoom = rm.createRoom({
  hostSocketId: 'prA',
  hostName: 'HumanGM',
  playStyle: 'online',
  initialSettings: { mode: 'salary-cap', rosterSize: 7, startingBudget: 21, injuriesEnabled: true, minutesAllocationEnabled: true },
});
rm.addBot(prRoom, 'prA');
assert.equal(prRoom.settings.injuriesEnabled, true, 'injuriesEnabled should be stored in settings');
rm.startDraft(prRoom, 'prA');
const prHuman = prRoom.managers[0];
const prBot = prRoom.managers[1];
const prSquad = prRoom.salaryCap.tiers.map((t) => t.players[0].id);
// Pick 2 extra affordable players for 7-man ($15 used -> $6 left for 2 picks!)
const extra1 = prRoom.salaryCap.tiers[2].players[1].id; // $3
const extra2 = prRoom.salaryCap.tiers[3].players[1].id; // $2
const prSub = rm.submitSalaryCapSquad(prRoom, 'prA', { managerId: prHuman.id, playerIds: [...prSquad, extra1, extra2] });
assert(prSub.ok, `Prep salary cap submit failed: ${JSON.stringify(prSub)}`);
const prBotSquad = rm.pickSmartSalaryCapSquad(prRoom.salaryCap.tiers, 7, 21);
rm.submitSalaryCapSquad(prRoom, null, { managerId: prBot.id, playerIds: prBotSquad });
assert.equal(prRoom.phase, 'prep', 'Should pause in prep phase even vs CPU bot');
assert.equal(prBot.prepReady, true, 'CPU bot should auto-ready in prep phase');
assert.equal(prHuman.prepReady, false, 'Human manager should start unready');
const prPub = rm.getPublicRoomState(prRoom, 'prA');
assert(prPub.managers[0].roster[0].pick.player.injuryRisk >= 1, 'Public prep players should include injuryRisk');
const prMin = rm.setRosterMinutes(prRoom, 'prA', prHuman.id, [42, 40, 38, 36, 34, 30, 20]);
assert(prMin.ok);
const prReady = rm.togglePrepReady(prRoom, 'prA', prHuman.id);
assert(prReady.ok && prReady.started === true);
assert.equal(prRoom.phase, 'showdown', 'Readying up vs auto-ready bot should start Showdown');
assert.equal(prRoom.simulation.injuriesEnabled, true);
rm.clearTimers(prRoom);
console.log('✓ Pre-game prep phase (human edit + CPU auto-ready + injuryRisk exposure) verified.');

// 12c. Injury Simulation OFF (0 injuries) vs ON (fragile heavy-load vs Ironman)
const makeInjTeam = (id, name, playerList, mins) => {
  const roster = createEmptyRoster(5, 'strict');
  playerList.forEach((p, idx) => {
    roster[idx].pick = { pickId: `${id}_${idx}`, player: p, pricePaid: 4, revealed: true };
    roster[idx].minutes = mins[idx];
  });
  return { id, name, roster };
};
const fragileList = [byName('Joel Embiid'), byName('Kawhi Leonard'), byName('Zion Williamson'), byName('Anthony Davis'), byName('Kristaps Porzingis')];
const ironList = [byName('Mikal Bridges'), byName('Nikola Jokic'), byName('Jayson Tatum'), byName('Shai Gilgeous-Alexander'), byName('Anthony Edwards')];
assert(getPlayerInjuryRisk(byName('Joel Embiid')) === 5);
assert(getPlayerInjuryRisk(byName('Mikal Bridges')) === 1);

const fragileTeam = makeInjTeam('frg', 'Glass Squad', fragileList, [46, 46, 46, 46, 46]);
const ironTeam = makeInjTeam('irn', 'Iron Squad', ironList, [36, 36, 36, 36, 36]);

for (let i = 0; i < 10; i++) {
  const simOff = simulateShowdown([fragileTeam, ironTeam], false, 7, { injuriesEnabled: false });
  assert.equal(simOff.injuriesEnabled, false);
  assert.equal((simOff.injuries || []).length, 0, 'Injuries MUST be 0 when injuriesEnabled is false');
}

let fragileInjTotal = 0;
let ironInjTotal = 0;
for (let i = 0; i < 30; i++) {
  const simOn = simulateShowdown([fragileTeam, ironTeam], false, 7, { injuriesEnabled: true });
  assert.equal(simOn.injuriesEnabled, true);
  for (const inj of simOn.injuries || []) {
    if (inj.teamId === 'frg') fragileInjTotal += 1;
    else ironInjTotal += 1;
  }
  for (const gm of simOn.series.games) {
    assert.equal(gm.boxScoreA.reduce((s, r) => s + r.pts, 0), gm.scoreA, 'Injured game team A pts must equal scoreA');
    assert.equal(gm.boxScoreB.reduce((s, r) => s + r.pts, 0), gm.scoreB, 'Injured game team B pts must equal scoreB');
    for (const r of [...gm.boxScoreA, ...gm.boxScoreB]) {
      if (r.min === 0) assert.equal(r.pts, 0, 'Missed-game injured player (0 min) must have 0 pts');
    }
  }
}
assert(fragileInjTotal > 0, `Expected fragile 46m roster to suffer injuries over 30 Bo7 series, got ${fragileInjTotal}`);
assert(fragileInjTotal > ironInjTotal, `Expected fragile roster (${fragileInjTotal}) > Ironman roster (${ironInjTotal}) injuries`);
console.log(`✓ Injury Simulation verified (OFF: 0; ON over 30 Bo7s — Fragile 46m: ${fragileInjTotal} vs Ironman 36m: ${ironInjTotal}, box-score integrity intact).`);

console.log('=== 13. 5–10 Player Rosters, Recommended Budgets & 3-Team 8-Man Tournament ===');
for (const r of [5, 6, 7, 8, 9, 10]) {
  const slots = getRosterSlots(r, 'strict');
  assert.equal(slots.length, r, `Expected ${r} slots, got ${slots.length}`);
  assert.equal(getRecommendedBudget(r, 'open-auction'), 20 + (r - 5) * 2);
  assert.equal(getRecommendedBudget(r, 'salary-cap'), r * 3);
}
// Fast exact optimizer on a scrambled 10-man roster
const tenRoster = createEmptyRoster(10, 'strict');
const tenPlayers = [
  byName('Brian Scalabrine'),
  byName('Alex Caruso'),
  byName('Austin Reaves'),
  byName("Shaquille O'Neal"),
  byName('LeBron James'),
  byName('Tim Duncan'),
  byName('Stephen Curry'),
  byName('Klay Thompson'),
  byName('Derrick Jones Jr.'),
  byName('Aaron Gordon'),
];
tenPlayers.forEach((p, i) => {
  tenRoster[i].pick = { pickId: `t10_${i}`, player: p, pricePaid: 2, revealed: true };
});
const tStart = Date.now();
const optTen = optimizeRosterPositions(tenRoster, true);
const elapsedMs = Date.now() - tStart;
assert(elapsedMs < 100, `10-man optimize took too long: ${elapsedMs}ms`);
const starterOvrs = optTen.slice(0, 5).map((s) => s.pick.player.ovr);
const benchOvrs = optTen.slice(5).map((s) => s.pick.player.ovr);
assert(Math.min(...starterOvrs) >= Math.max(...benchOvrs) - 4, `Expected top starters in PG-C, got starters ${starterOvrs} vs bench ${benchOvrs}`);
for (let i = 1; i < benchOvrs.length; i++) {
  assert(benchOvrs[i - 1] >= benchOvrs[i], `Bench slots must be sorted descending by OVR, got ${benchOvrs}`);
}
// updateSettings({ rosterSize: 8 }) auto-sets recommended $32 budget + 3-team 8-man tournament sim
const trRoom = rm.createRoom({ hostSocketId: 'tr1', hostName: 'T1', playStyle: 'online', initialSettings: { mode: 'open-auction' } });
rm.updateSettings(trRoom, 'tr1', { rosterSize: 8 });
assert.equal(trRoom.settings.rosterSize, 8);
assert.equal(trRoom.settings.startingBudget, 26, 'Switching to 8 players must auto-set recommended $26 budget');
rm.joinRoom({ code: trRoom.code, socketId: 'tr2', name: 'T2' });
rm.joinRoom({ code: trRoom.code, socketId: 'tr3', name: 'T3' });
rm.startDraft(trRoom, 'tr1');
assert.equal(trRoom.managers[0].roster.length, 8);
trRoom.managers.forEach((mgr) => {
  for (let i = 0; i < 8; i++) {
    mgr.roster[i].pick = { pickId: `${mgr.id}_${i}`, player: rm.drawNextDeckPlayer(trRoom), pricePaid: 2, revealed: true };
  }
});
rm.enterShowdownPhase(trRoom);
assert.equal(trRoom.simulation.format, 'tournament');
assert.equal(trRoom.simulation.matchups.length, 3, '3-team tournament must have 3 regular-season matchups');
assert(trRoom.simulation.series.games.length >= 4, 'Finals must be a full Bo7 series');
rm.clearTimers(trRoom);
// Assert exact House Rules defaults requested by user
assert.equal(DEFAULT_SETTINGS.allowForceDump, true);
assert.equal(DEFAULT_SETTINGS.showStats, true);
assert.equal(DEFAULT_SETTINGS.showRatings, true);
assert.equal(DEFAULT_SETTINGS.oopPenaltyEnabled, true);
assert.equal(DEFAULT_SETTINGS.powerUpsEnabled, false);
assert.equal(DEFAULT_SETTINGS.packageDealsEnabled, false);
assert.equal(DEFAULT_SETTINGS.minutesAllocationEnabled, false);
assert.equal(DEFAULT_SETTINGS.injuriesEnabled, false);
console.log(`✓ 5–10 rosters, recommended budgets, default toggles, 10-man exact optimizer (${elapsedMs}ms) & 3-team 8-man tournament verified.`);

console.log('=== 14. Archetype Classification & Team Synergy ===');
const byId = new Map(PLAYERS.map((p) => [p.id, p]));
const assertArch = (id, expected) => {
  const pl = byId.get(id);
  assert(pl, `Missing player ${id} in PLAYERS`);
  const res = getPlayerArchetype(pl);
  assert.equal(res.archetype, expected, `Expected ${pl.name} (${id}) to be '${expected}', got '${res.archetype}' (tags: ${JSON.stringify(res.tags)}, ratings: ${JSON.stringify(pl.ratings)}, stats: ${JSON.stringify(pl.stats)})`);
};
assertArch('stephen-curry', 'Floor General');
assertArch('nikola-jokic', 'Playmaking Big');
assertArch('rudy-gobert', 'Rim Protector');
assertArch('og-anunoby', '3&D Wing');
assertArch('brook-lopez', '3&D Rim Anchor');

const modernSynergyRoster = createEmptyRoster(5, 'strict');
['stephen-curry', 'klay-thompson', 'og-anunoby', 'giannis-antetokounmpo', 'brook-lopez'].forEach((id, i) => {
  const pl = byId.get(id);
  assert(pl, `Missing ${id}`);
  modernSynergyRoster[i].pick = { pickId: `syn_mod_${i}`, player: pl, pricePaid: 4, revealed: true };
});
const modernMetrics = calculateTeamMetrics(modernSynergyRoster, true);
assert(modernMetrics.synergy.bonus > 0, `Expected positive synergy bonus for modern lineup, got ${JSON.stringify(modernMetrics.synergy)}`);
assert(
  modernMetrics.synergy.label === 'Elite Fit' || modernMetrics.synergy.label === 'Strong Fit',
  `Expected Elite Fit or Strong Fit, got ${modernMetrics.synergy.label}`
);
assert(
  modernMetrics.synergy.badges.some((b) => b.tone === 'emerald'),
  `Expected positive emerald badges, got ${JSON.stringify(modernMetrics.synergy.badges)}`
);

const crampedRoster = createEmptyRoster(5, 'strict');
['rudy-gobert', 'shaquille-oneal', 'ben-wallace', 'dennis-rodman', 'deandre-jordan'].forEach((id, i) => {
  const pl = byId.get(id);
  assert(pl, `Missing ${id}`);
  crampedRoster[i].pick = { pickId: `syn_cr_${i}`, player: pl, pricePaid: 4, revealed: true };
});
const crampedMetrics = calculateTeamMetrics(crampedRoster, false);
assert(crampedMetrics.synergy.bonus < 0, `Expected negative synergy bonus for cramped lineup, got ${JSON.stringify(crampedMetrics.synergy)}`);
assert(
  crampedMetrics.synergy.badges.some((b) => b.label === 'Cramped Paint'),
  `Expected Cramped Paint badge, got ${JSON.stringify(crampedMetrics.synergy.badges)}`
);
assert(
  crampedMetrics.synergy.badges.some((b) => b.label === 'No Primary Playmaker'),
  `Expected No Primary Playmaker badge, got ${JSON.stringify(crampedMetrics.synergy.badges)}`
);
assert(
  modernMetrics.synergy.bonus > crampedMetrics.synergy.bonus,
  `Modern lineup synergy (${modernMetrics.synergy.bonus}) must exceed cramped (${crampedMetrics.synergy.bonus})`
);
assert(
  modernMetrics.chemistry > crampedMetrics.chemistry,
  `Modern lineup chemistry (${modernMetrics.chemistry}) must exceed cramped (${crampedMetrics.chemistry})`
);
console.log(
  `✓ Archetype Synergy verified (Modern '${modernMetrics.synergy.label}' ${modernMetrics.synergy.bonus > 0 ? '+' : ''}${modernMetrics.synergy.bonus} [${modernMetrics.synergy.badges.map((b) => b.label).join(', ')}] vs Cramped '${crampedMetrics.synergy.label}' ${crampedMetrics.synergy.bonus} [${crampedMetrics.synergy.badges.map((b) => b.label).join(', ')}]).`
);

console.log('=== 15. Possession Play-by-Play & Rematch / Return to Lobby ===');
const pbpSim = simulateShowdown([
  { id: 'pbpA', name: 'TeamA', roster: modernSynergyRoster },
  { id: 'pbpB', name: 'TeamB', roster: crampedRoster },
], false, 1, { injuriesEnabled: false });
const pbpGame = pbpSim.series.games[0];
assert(pbpGame.plays.length >= 70, `Expected >= 70 single-possession plays, got ${pbpGame.plays.length}`);
let prevA = 0;
let prevB = 0;
for (const play of pbpGame.plays) {
  const dA = play.scoreA - prevA;
  const dB = play.scoreB - prevB;
  assert(dA >= 0 && dA <= 3, `Invalid scoreA delta ${dA} on play ${play.id}`);
  assert(dB >= 0 && dB <= 3, `Invalid scoreB delta ${dB} on play ${play.id}`);
  assert(!(dA > 0 && dB > 0), `Both teams scored on the same possession: ${play.id} (+${dA}/+${dB})`);
  prevA = play.scoreA;
  prevB = play.scoreB;
}
assert.equal(prevA, pbpGame.scoreA, 'Play-by-play final scoreA mismatch');
assert.equal(prevB, pbpGame.scoreB, 'Play-by-play final scoreB mismatch');

// Test Return to Lobby (rematch) & Instant Rematch (instantRematch) preserving sessionStats
const rmTest = rm.createRoom({
  hostSocketId: 'rmHost',
  hostName: 'HostOne',
  playStyle: 'online',
  initialSettings: { mode: 'open-auction', rosterSize: 5, startingBudget: 20 },
});
rm.addBot(rmTest, 'rmHost');
rmTest.sessionStats['hostone'] = { name: 'HostOne', titles: 2, draftsPlayed: 3, totalVotes: 1, bestTeamOvr: 94.2 };
rm.startDraft(rmTest, 'rmHost');
assert.equal(rmTest.phase, 'drafting');
const lobbyRes = rm.rematch(rmTest, 'rmHost');
assert(lobbyRes.ok);
assert.equal(rmTest.phase, 'lobby', 'rematch must return to lobby');
assert.equal(rmTest.sessionStats['hostone'].titles, 2, 'rematch must preserve sessionStats');
assert.equal(rmTest.managers.length, 2, 'rematch must keep all players/bots');
const instantRes = rm.instantRematch(rmTest, 'rmHost');
assert(instantRes.ok);
assert.equal(rmTest.phase, 'drafting', 'instantRematch must start a brand-new draft immediately');
assert.equal(rmTest.sessionStats['hostone'].titles, 2, 'instantRematch must preserve sessionStats');
assert.equal(rmTest.managers[0].budget, 20, 'instantRematch must reset starting budget');
rm.clearTimers(rmTest);
console.log(`✓ Possession play-by-play (${pbpGame.plays.length} plays, max +3, exact final ${prevA}-${prevB}) & Lobby/Instant Rematch verified.`);

console.log('=== 16. Audit Fixes (Dynasty Duplicates, Auth Guards, Naming & Meta Sanitizer) ===');
// 16a. Dynasty boss never duplicates user players & game log length === userWins + bossWins
const sampleBoss0 = buildDynastyBoss(1, '2026-12-26', []);
const userExclude = sampleBoss0.squad.map((p) => p.id);
const sampleBossNoDup = buildDynastyBoss(1, '2026-12-26', userExclude);
const dupIds = sampleBossNoDup.squad.filter((p) => userExclude.includes(p.id));
assert.equal(dupIds.length, 0, `Boss must not duplicate excluded user players: ${dupIds.map((p) => p.name)}`);
const userSq = {};
['PG', 'SG', 'SF', 'PF', 'C'].forEach((pos, idx) => { userSq[pos] = { ...sampleBoss0.squad[idx], capCost: 3 }; });
const dySim = simulateDynastySeries(userSq, sampleBossNoDup, 1, '2026-12-26', 0);
assert.equal(dySim.games.length, dySim.userWins + dySim.bossWins, 'Dynasty game log length must equal userWins + bossWins');

// 16b. uniqueManagerName prevents Player2 / Player 2 collision
const nameRoom = rm.createRoom({ hostSocketId: 'nmH', hostName: 'Player2', playStyle: 'local' });
nameRoom.managers.push(rm.makeManager({ name: 'Player2', socketId: 'nmH', isBot: false }));
const uniqueCandidate = rm.uniqueManagerName(nameRoom, 'Player 2');
assert.notEqual(uniqueCandidate.toLowerCase().replace(/\s+/g, ''), 'player2', `Expected non-colliding name for 'Player 2' vs 'Player2', got '${uniqueCandidate}'`);
rm.clearTimers(nameRoom);

// 16c. Spectator / non-host auth guards on revealNextPick, revealAllPicks, runSimulation, advanceLeftoverStep
const authRoom = rm.createRoom({ hostSocketId: 'auHost', hostName: 'AuthHost', playStyle: 'online', initialSettings: { mode: 'blind-clue' } });
rm.joinRoom({ code: authRoom.code, socketId: 'auPeer', name: 'AuthPeer' });
rm.startDraft(authRoom, 'auHost');
authRoom.auction.status = 'leftover-deal';
assert(rm.advanceLeftoverStep(authRoom, 'auSpectator').error, 'Spectator must be blocked from advanceLeftoverStep');
authRoom.phase = 'revealing';
authRoom.revealQueue = [{ managerId: authRoom.managers[0].id, slotIndex: 0, pickId: 'fake' }];
assert(rm.revealNextPick(authRoom, 'auPeer').error, 'Non-host must be blocked from revealNextPick');
assert(rm.revealAllPicks(authRoom, 'auPeer').error, 'Non-host must be blocked from revealAllPicks');
authRoom.phase = 'showdown';
assert(rm.runSimulation(authRoom, 3, 'auPeer').error, 'Non-host must be blocked from runSimulation');
rm.clearTimers(authRoom);

// 16d. LeaderboardStore strips unknown/bloated meta keys
const lbAudit = new LeaderboardStore({ databaseUrl: '' });
const savedAudit = await lbAudit.submit({
  mode: 'deep-cut',
  dateKey: '2026-12-26',
  name: 'AuditTester',
  score: 210,
  tiebreaker: 99,
  meta: { hits: 5, comboOddsText: '1 in 120', evilBlob: 'x'.repeat(5000), nested: { hack: true } },
  clientId: 'audit_client_1',
});
assert.equal(savedAudit.entry.meta.hits, 5);
assert.equal(savedAudit.entry.meta.comboOddsText, '1 in 120');
assert.equal(savedAudit.entry.meta.evilBlob, undefined, 'Unknown meta keys must be stripped');
assert.equal(savedAudit.entry.meta.nested, undefined, 'Nested meta objects must be stripped');
console.log('✓ Audit fixes verified (0 boss duplicates, game log integrity, name collision guard, host auth guards, meta sanitizer).');

console.log('=== 17. Archetype Tags, Smart Bots, Trades, Gameplans & Persistent Friend Leagues ===');
// 17a. Local createRoom with host 'Player2' never duplicates 'Player 2'
const locP2 = rm.createRoom({ hostSocketId: 'lp2', hostName: 'Player2', playStyle: 'local' });
assert.notEqual(
  locP2.managers[0].name.toLowerCase().replace(/\s+/g, ''),
  locP2.managers[1].name.toLowerCase().replace(/\s+/g, ''),
  `Local room created colliding default names: ${locP2.managers.map((m) => m.name)}`
);
rm.clearTimers(locP2);

// 17b. PublicPlayer exposes archetype in open mode and hides it strictly in blind mode
const openArch = rm.createRoom({ hostSocketId: 'oa1', hostName: 'OA', playStyle: 'online', initialSettings: { mode: 'open-auction' } });
rm.addBot(openArch, 'oa1');
rm.startDraft(openArch, 'oa1');
const oaPub = rm.getPublicRoomState(openArch, 'oa1');
assert(typeof oaPub.auction.player.archetype === 'string' && oaPub.auction.player.archetype.length > 0, 'Open mode must expose player archetype');
rm.clearTimers(openArch);

const blindArch = rm.createRoom({ hostSocketId: 'ba1', hostName: 'BA', playStyle: 'online', initialSettings: { mode: 'blind-clue' } });
rm.addBot(blindArch, 'ba1');
rm.startDraft(blindArch, 'ba1');
const baPub = rm.getPublicRoomState(blindArch, 'ba1');
assert.equal(baPub.auction.player.archetype, undefined, 'Blind mode MUST NOT leak player archetype!');
rm.clearTimers(blindArch);

// 17c. Pre-game 1-for-1 trade (human-to-human accept swaps picks & resets prepReady)
const trdRoom = rm.createRoom({ hostSocketId: 'trdA', hostName: 'GM1', playStyle: 'online', initialSettings: { mode: 'open-auction', rosterSize: 5 } });
rm.joinRoom({ code: trdRoom.code, socketId: 'trdB', name: 'GM2' });
const trdGm1 = trdRoom.managers[0];
const trdGm2 = trdRoom.managers[1];
trdGm1.roster = createEmptyRoster(5, 'strict');
trdGm2.roster = createEmptyRoster(5, 'strict');
trdGm1.roster[0].pick = { pickId: 'g1_0', player: byId.get('stephen-curry'), pricePaid: 5, revealed: true };
trdGm2.roster[0].pick = { pickId: 'g2_0', player: byId.get('nikola-jokic'), pricePaid: 5, revealed: true };
trdGm1.prepReady = true;
trdGm2.prepReady = true;
trdRoom.phase = 'prep';
const propRes = rm.proposeTrade(trdRoom, 'trdA', { fromManagerId: trdGm1.id, fromSlotIndex: 0, toManagerId: trdGm2.id, toSlotIndex: 0 });
assert(propRes.ok && propRes.trade);
const accRes = rm.respondTrade(trdRoom, 'trdB', { tradeId: propRes.trade.id, accept: true });
assert(accRes.ok && accRes.accepted === true);
assert.equal(trdGm1.roster[0].pick.player.id, 'nikola-jokic');
assert.equal(trdGm2.roster[0].pick.player.id, 'stephen-curry');
assert.equal(trdGm1.prepReady, false, 'Trade accept must reset prepReady');
assert.equal(trdGm2.prepReady, false, 'Trade accept must reset prepReady');

// 17d. Coaching Gameplans + resimRemainingSeriesGames keeps played Games 1-2 untouched
const gpSim = simulateShowdown([
  { id: 'gpA', name: 'A', roster: modernSynergyRoster, gameplan: 'balanced' },
  { id: 'gpB', name: 'B', roster: crampedRoster, gameplan: 'balanced' },
], false, 7, { injuriesEnabled: false });
const g1Orig = `${gpSim.series.games[0].scoreA}-${gpSim.series.games[0].scoreB}`;
const g2Orig = `${gpSim.series.games[1].scoreA}-${gpSim.series.games[1].scoreB}`;
const adjusted = resimRemainingSeriesGames(
  gpSim,
  { id: 'gpA', name: 'A', roster: modernSynergyRoster, gameplan: 'pace-and-space' },
  { id: 'gpB', name: 'B', roster: crampedRoster, gameplan: 'lockdown' },
  2,
  { oopPenaltyEnabled: false, injuriesEnabled: false }
);
assert.equal(`${adjusted.series.games[0].scoreA}-${adjusted.series.games[0].scoreB}`, g1Orig, 'Game 1 must stay untouched');
assert.equal(`${adjusted.series.games[1].scoreA}-${adjusted.series.games[1].scoreB}`, g2Orig, 'Game 2 must stay untouched');
assert(adjusted.series.winsA === 4 || adjusted.series.winsB === 4, 'Re-simmed series must finish at 4 wins');
assert(GAMEPLANS['pace-and-space'].off > 0 && GAMEPLANS.lockdown.def > 0);
rm.clearTimers(trdRoom);

// 17e. Persistent Friend League Standings (file fallback & sort order)
const lgStore = new LeaderboardStore({ databaseUrl: '' });
await lgStore.recordLeagueMatch('SQUAD26', [
  { name: 'Alex', won: true, ovr: 92.4 },
  { name: 'Jordan', won: false, ovr: 89.1 },
]);
const lgRows = await lgStore.recordLeagueMatch('SQUAD26', [
  { name: 'Alex', won: true, ovr: 94.0 },
  { name: 'Jordan', won: false, ovr: 90.2 },
]);
assert.equal(lgRows.length, 2);
assert.equal(lgRows[0].name, 'Alex');
assert.equal(lgRows[0].titles, 2);
assert.equal(lgRows[0].draftsPlayed, 2);
assert.equal(lgRows[0].bestOvr, 94.0);
console.log('✓ Suite 17 passed (archetype tags, local naming, trades, gameplans + mid-series re-sim, persistent league standings).');

console.log('=== 18. 1-to-1 Play-by-Play, Matchup Physics, Pool Counter, Bailout, Pause, Exclusive Cap, Rarest Deep Cut & Match Recaps ===');
// 18a. 1-to-1 Unified Play-by-Play & Box Score exact invariant across 10 games
const s18Sim = simulateShowdown([
  { id: 's18A', name: 'Modern5', roster: modernSynergyRoster, gameplan: 'balanced' },
  { id: 's18B', name: 'Cramped5', roster: crampedRoster, gameplan: 'balanced' },
], true, 7, { injuriesEnabled: false });
for (const gm of s18Sim.series.games) {
  const plays = gm.plays || [];
  assert(plays.length > 0 && plays.length <= 200, `Expected reasonable play count, got ${plays.length}`);
  const lastPl = plays[plays.length - 1];
  assert.equal(lastPl.scoreA, gm.scoreA, `Final play scoreA mismatch: ${lastPl.scoreA} !== ${gm.scoreA}`);
  assert.equal(lastPl.scoreB, gm.scoreB, `Final play scoreB mismatch: ${lastPl.scoreB} !== ${gm.scoreB}`);

  const accum = (rows, teamId, side) => {
    const map = new Map(rows.map((r) => [r.playerId, { pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0 }]));
    for (const pl of plays) {
      if (pl.teamId === teamId && pl.playerId && map.has(pl.playerId)) {
        const cur = map.get(pl.playerId);
        if (pl.points > 0) cur.pts += pl.points;
        cur.fgm += pl.fgDelta || 0;
        cur.fga += pl.fgaDelta || 0;
        cur.tpm += pl.tpDelta || 0;
        cur.tpa += pl.tpaDelta || 0;
        cur.stl += pl.stlDelta || 0;
        cur.blk += pl.blkDelta || 0;
      }
      if (pl.teamId === teamId && pl.assistPlayerId && map.has(pl.assistPlayerId)) {
        map.get(pl.assistPlayerId).ast += 1;
      }
      for (const d of pl.boxDeltas || []) {
        if (d.side !== side || !map.has(d.playerId)) continue;
        const cur = map.get(d.playerId);
        for (const k of ['reb', 'stl', 'blk', 'ast', 'fga', 'tpa']) {
          if (d[k]) cur[k] += d[k];
        }
      }
    }
    for (const r of rows) {
      const got = map.get(r.playerId);
      for (const k of ['pts', 'reb', 'ast', 'stl', 'blk', 'fgm', 'fga', 'tpm', 'tpa']) {
        assert.equal(got[k], r[k], `Game ${gm.game} ${r.name} ${k}: play sum ${got[k]} !== box ${r[k]}`);
      }
    }
  };
  accum(gm.boxScoreA, 's18A', 'A');
  accum(gm.boxScoreB, 's18B', 'B');
}
console.log('✓ 18a. 1-to-1 Play-by-Play === Box Score exact match across every player & stat column.');

// 18b. Matchup physics edges (dominant C vs OOP small C + rim protector vs cramped paint)
const s18BigRoster = createEmptyRoster(5, 'strict');
[byId.get('stephen-curry'), byId.get('klay-thompson'), byId.get('kawhi-leonard'), byId.get('draymond-green'), byId.get('shaquille-oneal')].forEach((p, i) => {
  s18BigRoster[i].pick = { pickId: `s18big_${i}`, player: p, pricePaid: 4, revealed: true };
});
const s18SmallRoster = createEmptyRoster(5, 'strict');
[byId.get('trae-young'), byId.get('damian-lillard'), byId.get('devin-booker'), byId.get('russell-westbrook'), byId.get('stephen-curry')].forEach((p, i) => {
  s18SmallRoster[i].pick = { pickId: `s18sm_${i}`, player: p, pricePaid: 4, revealed: true };
});
const s18Matchup = computeMatchupAdjustments(
  { id: 'mb', name: 'Bigs', roster: s18BigRoster },
  { id: 'ms', name: 'Smalls', roster: s18SmallRoster },
  true
);
assert(s18Matchup.deltaA > 0, `Expected positive matchup edge for dominant C team, got ${JSON.stringify(s18Matchup)}`);
assert(s18Matchup.matchupEdges.some((e) => e.includes('Paint Mismatch')), `Expected Paint Mismatch note, got ${JSON.stringify(s18Matchup.matchupEdges)}`);
console.log(`✓ 18b. Matchup physics verified (+${s18Matchup.deltaA}, notes: ${s18Matchup.matchupEdges.join(' | ')}).`);

// 18c. Remaining Pool Counter (spoiler-safe aggregate counts) + Host Pause/Resume + Force-Dump Bailout
const s18Room = rm.createRoom({
  hostSocketId: 's18H',
  hostName: 'Host18',
  playStyle: 'online',
  initialSettings: { mode: 'open-auction', poolPreset: 'current', rosterSize: 5, startingBudget: 20, allowForceDump: true, packageDealsEnabled: false },
});
rm.joinRoom({ code: s18Room.code, socketId: 's18G', name: 'Guest18' });
rm.startDraft(s18Room, 's18H');
const s18Pub = rm.getPublicRoomState(s18Room, 's18H');
assert(s18Pub.auction.poolSummary && s18Pub.auction.poolSummary.lotsLeft > 0, 'poolSummary must be present on open auction');
assert(typeof s18Pub.auction.poolSummary.centersLeft === 'number', 'poolSummary must include centersLeft');
assert.equal(Object.keys(s18Pub.auction.poolSummary).sort().join(','), 'centersLeft,guardsLeft,lotsLeft,starsLeft,wingsLeft', 'poolSummary must never leak player names/ids');

// Non-host cannot pause
const s18BadPause = rm.togglePauseClock(s18Room, 's18G');
assert(s18BadPause.error, 'Non-host must not be able to pause clock');
const s18Pause = rm.togglePauseClock(s18Room, 's18H');
assert.equal(s18Pause.clockPaused, true);
assert.equal(rm.getPublicRoomState(s18Room, 's18G').clockPaused, true);
const s18Resume = rm.togglePauseClock(s18Room, 's18H');
assert.equal(s18Resume.clockPaused, false);

// Force-Dump Bailout: Host forces $2 onto Guest -> Guest blocks for $1 bailout!
const s18H = s18Room.managers[0];
const s18G = s18Room.managers[1];
const s18ForceRes = rm.forceBid(s18Room, 's18H', s18H.id, s18G.id, 2);
assert(s18ForceRes.ok, `forceBid failed: ${JSON.stringify(s18ForceRes)}`);
assert.equal(rm.getPublicRoomState(s18Room, 's18G').auction.forceBailoutCost, 1);
const bailRes = rm.rejectForceBid(s18Room, 's18G', s18G.id);
assert(bailRes.ok && bailRes.cost === 1, `rejectForceBid failed: ${JSON.stringify(bailRes)}`);
assert.equal(s18G.budget, 19, 'Guest budget must drop by $1 bailout fee');
assert.equal(s18Room.auction.status, 'sold', 'Lot must end immediately as waived');
rm.clearTimers(s18Room);
console.log('✓ 18c. Pool Summary, Host Pause/Resume & Force-Dump Bailout ($1/$2) verified.');

// 18d. Exclusive-Pick Salary Cap snake draft
const s18Cap = rm.createRoom({
  hostSocketId: 's18CapH',
  hostName: 'CapHost',
  playStyle: 'online',
  initialSettings: { mode: 'salary-cap', rosterSize: 5, startingBudget: 15, salaryCapExclusive: true },
});
rm.joinRoom({ code: s18Cap.code, socketId: 's18CapG', name: 'CapGuest' });
rm.startDraft(s18Cap, 's18CapH');
assert.equal(s18Cap.salaryCap.exclusive, true);
assert.equal(s18Cap.salaryCap.turnOrder.length, 10);
const capP1 = s18Cap.salaryCap.tiers[4].players[0]; // $1 player (always legal)
const capP2 = s18Cap.salaryCap.tiers[4].players[1];
const capPick1 = rm.pickExclusiveSalaryCapPlayer(s18Cap, 's18CapH', { managerId: s18Cap.managers[0].id, playerId: capP1.id });
assert(capPick1.ok);
const capDup = rm.pickExclusiveSalaryCapPlayer(s18Cap, 's18CapG', { managerId: s18Cap.managers[1].id, playerId: capP1.id });
assert(capDup.error, 'Exclusive cap must block duplicate player claim');
const capPick2 = rm.pickExclusiveSalaryCapPlayer(s18Cap, 's18CapG', { managerId: s18Cap.managers[1].id, playerId: capP2.id });
assert(capPick2.ok);
// Finish remaining 8 picks cleanly using pickBestExclusiveCapPlayerId
for (let i = 0; i < 8; i++) {
  const turn = s18Cap.salaryCap.turnOrder[s18Cap.salaryCap.pickIndex];
  const turnMgr = s18Cap.managers.find((m) => m.id === turn.managerId);
  const autoId = rm.pickBestExclusiveCapPlayerId(s18Cap, turnMgr);
  const sock = turnMgr.socketId;
  assert(rm.pickExclusiveSalaryCapPlayer(s18Cap, sock, { managerId: turnMgr.id, playerId: autoId }).ok);
}
assert.equal(s18Cap.phase, 'prep', 'Exclusive salary cap must finish into prep phase');
rm.clearTimers(s18Cap);
console.log('✓ 18d. Exclusive-Pick Salary Cap snake draft verified (no duplicates, clean finish).');

// 18e. Deep Cut 7 Rarest Possible Answer helper
const s18Rarest = getRarestValidPlayer(DEEP_CUT_PROMPTS[0]);
assert(s18Rarest.rarestAnswer && s18Rarest.rarestAnswer.name, 'getRarestValidPlayer must return rarestAnswer');
assert(typeof s18Rarest.rarestAnswer.statSummary === 'string' && s18Rarest.rarestAnswer.statSummary.length > 0);
assert(s18Rarest.rarestAnswer.multiplier >= 15, `Expected high multiplier rarest answer, got ${s18Rarest.rarestAnswer.multiplier}`);
console.log(`✓ 18e. Rarest Possible Answer verified (${s18Rarest.rarestAnswer.name}, ${s18Rarest.rarestAnswer.multiplier}x, ${s18Rarest.rarestAnswer.statSummary}).`);

// 18f. Shareable Match Recap persistence + community vote (file fallback)
const s18Saved = await lgStore.saveMatchRecap({
  mode: 'open-auction',
  poolPreset: 'all-time',
  seriesLength: 7,
  formatLabel: 'Best of 7',
  championId: 's18A',
  championName: 'Modern5',
  mvp: s18Sim.mvp,
  teams: [
    { id: 's18A', name: 'Modern5', budget: 0, metrics: calculateTeamMetrics(modernSynergyRoster, true), roster: [] },
    { id: 's18B', name: 'Cramped5', budget: 1, metrics: calculateTeamMetrics(crampedRoster, true), roster: [] },
  ],
  series: { ...s18Sim.series, games: s18Sim.series.games.map(({ plays, ...rest }) => rest) },
  standings: s18Sim.standings,
  awards: [],
});
assert(s18Saved && /^M[A-Z0-9]{7}$/.test(s18Saved.id), `Invalid match recap id: ${s18Saved?.id}`);
const s18Fetched = await lgStore.getMatchRecap(s18Saved.id);
assert.equal(s18Fetched.payload.championName, 'Modern5');
const s18Voted = await lgStore.voteMatchRecap(s18Saved.id, 'tester_1', 's18B');
assert.equal(s18Voted.totalVotes, 1);
assert.equal(s18Voted.voteCounts.s18B, 1);
console.log(`✓ 18f. Match Recap save/fetch/vote verified (${s18Saved.id}).`);

console.log('=== 19. Pure Ball Knowledge, Season Variants, Usage/Weak-Link Physics, Bench Units & Closing 5 ===');
// 19a. Season variants present & zero duplicate basePlayerKey inside getPoolPlayers
const s19Pool = getPoolPlayers('all-time', { seasonVariantsEnabled: true });
const s19VariantsFound = s19Pool.filter((p) => Boolean(p.seasonLabel));
assert(s19VariantsFound.length >= 10, `Expected >= 10 season variant cards, got ${s19VariantsFound.length}`);
const s19SeenBase = new Set();
for (const p of s19Pool) {
  const bk = getPlayerBaseKey(p);
  assert(!s19SeenBase.has(bk), `Duplicate basePlayerKey ${bk} in season-variants pool!`);
  s19SeenBase.add(bk);
}
assert(SEASON_VARIANT_PLAYERS.some((v) => v.id === 'russell-westbrook-2022' && v.ovr <= 78));
assert(SEASON_VARIANT_PLAYERS.some((v) => v.id === 'andrei-kirilenko-2004' && v.ovr >= 88));
console.log(`✓ 19a. Season Variants verified (${s19VariantsFound.length} exact-season cards, 0 duplicate base players).`);

// 19b. Pure Ball Knowledge hides OVR, Tier, Stats, Archetype & live Team OVR during draft/prep, keeps seasonLabel, reveals in showdown
const s19Pure = rm.createRoom({
  hostSocketId: 's19H',
  hostName: 'ScoutA',
  playStyle: 'online',
  initialSettings: { mode: 'open-auction', poolPreset: 'all-time', rosterSize: 7, startingBudget: 24 },
});
rm.joinRoom({ code: s19Pure.code, socketId: 's19G', name: 'ScoutB' });
rm.updateSettings(s19Pure, 's19H', { pureBallKnowledge: true });
assert.equal(s19Pure.settings.pureBallKnowledge, true);
assert.equal(s19Pure.settings.showRatings, false);
assert.equal(s19Pure.settings.showStats, false);
assert.equal(s19Pure.settings.seasonVariantsEnabled, true);
rm.startDraft(s19Pure, 's19H');
const s19VarCard = SEASON_VARIANT_PLAYERS.find((v) => v.id === 'russell-westbrook-2022');
s19Pure.auction.player = s19VarCard;
const s19DraftPub = rm.getPublicRoomState(s19Pure, 's19H');
assert.equal(s19DraftPub.auction.player.ovr, undefined, 'Pure mode must hide OVR');
assert.equal(s19DraftPub.auction.player.tier, undefined, 'Pure mode must hide tier');
assert.equal(s19DraftPub.auction.player.stats, undefined, 'Pure mode must hide stats');
assert.equal(s19DraftPub.auction.player.archetype, undefined, 'Pure mode must hide archetype');
assert.equal(s19DraftPub.auction.player.seasonLabel, '2021-22 LAL', 'Pure mode must KEEP seasonLabel');
assert.equal(s19DraftPub.managers[0].metrics, null, 'Pure mode must hide live Team OVR during draft');

// Fill rosters & verify prep hides metrics while showdown reveals metrics + takeaways!
const s19M1 = s19Pure.managers[0];
const s19M2 = s19Pure.managers[1];
const smart7 = ['derrick-white', 'klay-thompson', 'og-anunoby', 'kawhi-leonard', 'brook-lopez', 'shane-battier', 'tyson-chandler'];
const clunky7 = ['luka-doncic', 'james-harden', 'trae-young', 'carmelo-anthony', 'isaiah-thomas', 'damian-lillard', 'kyrie-irving'];
smart7.forEach((id, i) => { s19M1.roster[i].pick = { pickId: `s19a_${i}`, player: byId.get(id), pricePaid: 3, revealed: true }; });
clunky7.forEach((id, i) => { s19M2.roster[i].pick = { pickId: `s19b_${i}`, player: byId.get(id), pricePaid: 3, revealed: true }; });
s19Pure.phase = 'prep';
const s19PrepPub = rm.getPublicRoomState(s19Pure, 's19H');
assert.equal(s19PrepPub.managers[0].metrics, null, 'Pure mode must hide Team OVR in prep too');

// Set Closing 5 (swap bench defender Tyson Chandler [6] in for Klay [1])
const s19ClRes = rm.setClosingFive(s19Pure, 's19H', s19M1.id, [0, 2, 3, 4, 6]);
assert(s19ClRes.ok, `setClosingFive failed: ${JSON.stringify(s19ClRes)}`);
assert.deepEqual(s19M1.closingSlots, [0, 2, 3, 4, 6]);

rm.enterShowdownPhase(s19Pure);
const s19ShowPub = rm.getPublicRoomState(s19Pure, 's19H');
assert(s19ShowPub.managers[0].metrics && s19ShowPub.managers[0].metrics.teamOvr > 0, 'Showdown must reveal final metrics');
assert(Array.isArray(s19ShowPub.simulation.series.takeaways) && s19ShowPub.simulation.series.takeaways.length >= 2, 'Showdown must include plain-English takeaways');
rm.clearTimers(s19Pure);
console.log(`✓ 19b. Pure Ball Knowledge, Closing 5 & Showdown Takeaways verified (${s19ShowPub.simulation.series.takeaways[0]}).`);

// 19c. Usage/Off-Ball Harmony & Weak-Link Defense Hunting + Bench Unit Synergy
const smartSyn = evaluateTeamSynergy(s19M1.roster, true);
const clunkySyn = evaluateTeamSynergy(s19M2.roster, true);
assert(smartSyn.bonus > clunkySyn.bonus, `Smart roster (${smartSyn.bonus}) must out-synergize clunky iso roster (${clunkySyn.bonus})`);
assert(smartSyn.badges.some((b) => b.label === 'Switchable 1–5'), `Expected Switchable 1–5, got ${JSON.stringify(smartSyn.badges)}`);
assert(clunkySyn.badges.some((b) => b.label === 'Only One Basketball'), `Expected Only One Basketball, got ${JSON.stringify(clunkySyn.badges)}`);
assert(clunkySyn.badges.some((b) => b.label === 'Hunted in Pick-and-Roll'), `Expected Hunted in Pick-and-Roll, got ${JSON.stringify(clunkySyn.badges)}`);

const smartBench = evaluateBenchUnit(s19M1.roster, true);
const guardBench = evaluateBenchUnit(s19M2.roster, true);
assert(smartBench.bonus > guardBench.bonus, `Balanced bench (${smartBench.bonus}) must beat all-guard bench (${guardBench.bonus})`);
assert(smartBench.hasBackupBig === true && guardBench.hasBackupBig === false);
assert(guardBench.badges.some((b) => b.label === 'No Backup Big'));

const s19CloseEval = evaluateClosingFive(s19M1.roster, [0, 2, 3, 4, 6], true);
assert(s19CloseEval.subbedClosers.includes('Tyson Chandler'));
console.log(`✓ 19c. Ball-Knowledge Physics verified (Smart ${smartSyn.bonus}/Bench ${smartBench.bonus} vs Clunky ${clunkySyn.bonus}/Bench ${guardBench.bonus}).`);

console.log('=== 20. Regression Suite: All 10 Gameplay Bug Fixes ===');
// 20a. Bug 1: Low-cash Force-Dump target can still act to pay $2 Block Dump bailout
const b1Room = rm.createRoom({
  hostSocketId: 'b1H',
  hostName: 'Dumper',
  playStyle: 'online',
  initialSettings: { mode: 'open-auction', rosterSize: 5, startingBudget: 20, allowForceDump: true, budgetRule: 'shorts-zero', packageDealsEnabled: false },
});
rm.joinRoom({ code: b1Room.code, socketId: 'b1G', name: 'Target' });
rm.startDraft(b1Room, 'b1H');
const b1H = b1Room.managers[0];
const b1G = b1Room.managers[1];
b1G.budget = 2; // Cannot raise to $4, BUT CAN afford $2 bailout!
assert(rm.forceBid(b1Room, 'b1H', b1H.id, b1G.id, 3).ok);
assert.equal(b1Room.auction.status, 'open', 'Auction must stay open so low-cash target can Block Dump ($2)');
assert.equal(b1Room.auction.activeTurnManagerId, b1G.id);
assert(rm.rejectForceBid(b1Room, 'b1G', b1G.id).ok);
assert.equal(b1G.budget, 0);
rm.clearTimers(b1Room);

// 20b. Bug 3: Pure Ball Knowledge Mode does NOT auto-optimize untouched human lineups
const b3Room = rm.createRoom({
  hostSocketId: 'b3H',
  hostName: 'PureH',
  playStyle: 'online',
  initialSettings: { mode: 'open-auction', rosterSize: 5, startingBudget: 20, pureBallKnowledge: true },
});
rm.joinRoom({ code: b3Room.code, socketId: 'b3G', name: 'PureG' });
rm.startDraft(b3Room, 'b3H');
const b3H = b3Room.managers[0];
const b3G = b3Room.managers[1];
// Intentionally put Shaq in PG slot (0) & Curry in C slot (4) with manualLineup = false
b3H.roster[0].pick = { pickId: 'b3_0', player: byId.get('shaquille-oneal'), pricePaid: 4, revealed: true };
b3H.roster[1].pick = { pickId: 'b3_1', player: byId.get('klay-thompson'), pricePaid: 4, revealed: true };
b3H.roster[2].pick = { pickId: 'b3_2', player: byId.get('og-anunoby'), pricePaid: 4, revealed: true };
b3H.roster[3].pick = { pickId: 'b3_3', player: byId.get('tim-duncan'), pricePaid: 4, revealed: true };
b3H.roster[4].pick = { pickId: 'b3_4', player: byId.get('stephen-curry'), pricePaid: 4, revealed: true };
b3G.roster = b3H.roster.map((s) => ({ ...s }));
b3H.manualLineup = false;
rm.enterPrepPhase(b3Room);
assert.equal(b3H.roster[0].pick.player.id, 'shaquille-oneal', 'Pure mode must NOT auto-optimize human lineup in prep');
rm.enterShowdownPhase(b3Room);
assert.equal(b3H.roster[0].pick.player.id, 'shaquille-oneal', 'Pure mode must NOT auto-optimize human lineup in showdown');
rm.clearTimers(b3Room);

// 20c. Bug 4: Online humans CANNOT sabotage CPU bots' rosters, minutes, closing 5, auto-opt or power-ups
const b4Room = rm.createRoom({
  hostSocketId: 'b4H',
  hostName: 'Human',
  playStyle: 'online',
  initialSettings: { mode: 'open-auction', rosterSize: 7, startingBudget: 24, powerUpsEnabled: true, minutesAllocationEnabled: true },
});
rm.addBot(b4Room, 'b4H');
rm.startDraft(b4Room, 'b4H');
const b4Bot = b4Room.managers[1];
b4Room.phase = 'prep';
assert(rm.swapRosterSlots(b4Room, 'b4H', b4Bot.id, 0, 1).error, 'Human must NOT swap bot roster slots');
assert(rm.setRosterMinutes(b4Room, 'b4H', b4Bot.id, [48, 48, 48, 48, 48, 0, 0]).error, 'Human must NOT edit bot minutes');
assert(rm.setClosingFive(b4Room, 'b4H', b4Bot.id, [0, 1, 2, 3, 6]).error, 'Human must NOT edit bot Closing 5');
assert(rm.autoOptimizeRoster(b4Room, 'b4H', b4Bot.id).error, 'Human must NOT auto-optimize bot');
assert(rm.usePowerUp(b4Room, 'b4H', { managerId: b4Bot.id, type: 'respin' }).error, 'Human must NOT burn bot power-up');
rm.clearTimers(b4Room);

// 20d. Bug 6: resimRemainingSeriesGames preserves "Out for series" injuries from kept games
const b6TeamA = { id: 'b6A', name: 'A', roster: modernSynergyRoster, gameplan: 'balanced' };
const b6TeamB = { id: 'b6B', name: 'B', roster: crampedRoster, gameplan: 'balanced' };
const b6FakeInj = {
  id: 'inj_1', game: 1, teamId: 'b6A', teamName: 'A',
  playerId: 'stephen-curry', playerName: 'Stephen Curry',
  nbaId: 201939, teamColor: '#1D428A', jersey: '30',
  quarter: 'Q2', bodyPart: 'Ankle', outGames: 99, statusText: 'Out for series',
};
const b6SeedSim = simulateShowdown([b6TeamA, b6TeamB], true, 7, { injuriesEnabled: false });
b6SeedSim.series.games[0].injuries = [b6FakeInj];
const b6Resim = resimRemainingSeriesGames(b6SeedSim, b6TeamA, b6TeamB, 1, { oopPenaltyEnabled: true, injuriesEnabled: false });
const b6G2Curry = b6Resim.series.games[1]?.boxScoreA?.find((r) => r.playerId === 'stephen-curry');
assert(b6G2Curry && b6G2Curry.min === 0, 'Out-for-series player must remain out (0 MIN) in Game 2 after re-sim');

// 20e. Bug 7: Host pause blocks auction bids, passes & exclusive cap picks
const b7Room = rm.createRoom({ hostSocketId: 'b7H', hostName: 'PH', playStyle: 'online', initialSettings: { mode: 'open-auction' } });
rm.joinRoom({ code: b7Room.code, socketId: 'b7G', name: 'PG' });
rm.startDraft(b7Room, 'b7H');
rm.togglePauseClock(b7Room, 'b7H');
assert(rm.placeBid(b7Room, 'b7H', b7Room.managers[0].id, 1).error, 'placeBid must be blocked while paused');
assert(rm.passTurn(b7Room, 'b7H', b7Room.managers[0].id).error, 'passTurn must be blocked while paused');
assert(rm.forceBid(b7Room, 'b7H', b7Room.managers[0].id, b7Room.managers[1].id, 1).error, 'forceBid must be blocked while paused');
rm.clearTimers(b7Room);

// 20f. Bug 9a: buildSalaryCapBoard forwards seasonVariantsEnabled
const b9Board = buildSalaryCapBoard('all-time', 5, { seasonVariantsEnabled: true });
assert.equal(b9Board.length, 5);
const b9Flat = b9Board.flatMap((t) => t.players);
const b9Bases = new Set(b9Flat.map((p) => getPlayerBaseKey(p)));
assert.equal(b9Bases.size, b9Flat.length, 'Salary Cap board must have zero duplicate base players');
// Verify finalizeSalaryCapDraft timeout fallback on exclusive mode produces zero duplicate picks across managers
const b9Cap = rm.createRoom({
  hostSocketId: 'b9H',
  hostName: 'CH',
  playStyle: 'online',
  initialSettings: { mode: 'salary-cap', rosterSize: 5, startingBudget: 15, salaryCapExclusive: true },
});
rm.joinRoom({ code: b9Cap.code, socketId: 'b9G', name: 'CG' });
rm.startDraft(b9Cap, 'b9H');
rm.finalizeSalaryCapDraft(b9Cap);
const b9AllIds = b9Cap.managers.flatMap((m) => m.roster.map((s) => s.pick?.player?.id)).filter(Boolean);
assert.equal(new Set(b9AllIds).size, 10, 'Exclusive Salary Cap timeout finalize must assign 10 unique players');
rm.clearTimers(b9Cap);

console.log('✓ Suite 20 passed (all 10 gameplay bug fixes regression-tested).');

console.log('=== 21. No Seeded Bots, Mode/Roster/Pool Guardrails & Reload Reconnects ===');
// 21a. Zero seeded bots on Global Daily Leaderboard for both deep-cut and dynasty
const lbClean = new LeaderboardStore({ databaseUrl: '' });
await lbClean.init();
const dcClean = await lbClean.getBoard({ mode: 'deep-cut', dateKey: '2098-07-07', groupCode: '', clientId: '' });
const dyClean = await lbClean.getBoard({ mode: 'dynasty', dateKey: '2098-07-07', groupCode: '', clientId: '' });
assert.equal(dcClean.top.length, 0, 'Deep Cut global board must have 0 seeded entries');
assert.equal(dyClean.top.length, 0, 'Dynasty global board must have 0 seeded entries');

// 21b. Mode / Roster / Manager / Pool Guardrails
const gRoom = rm.createRoom({
  hostSocketId: 'gH',
  hostName: 'GuardHost',
  playStyle: 'online',
  initialSettings: { mode: 'open-auction', rosterSize: 10 },
});
assert.equal(gRoom.settings.rosterSize, 10);
rm.updateSettings(gRoom, 'gH', { mode: 'salary-cap', startingBudget: 10 });
assert.equal(gRoom.settings.rosterSize, 7, 'Salary Cap must clamp 10P -> 7P');
assert.equal(gRoom.settings.startingBudget, 21, 'Salary Cap clamp from 10P -> 7P should apply recommended $21');
rm.updateSettings(gRoom, 'gH', { startingBudget: 10 });
assert.equal(gRoom.settings.startingBudget, 14, 'Salary Cap 7P budget floor must be $14');
// Add 5 bots (6 total managers) and enable exclusive salary cap -> clamps to 5P
for (let i = 0; i < 5; i++) rm.addBot(gRoom, 'gH');
assert.equal(gRoom.managers.length, 6);
rm.updateSettings(gRoom, 'gH', { salaryCapExclusive: true });
assert.equal(gRoom.settings.rosterSize, 5, 'Exclusive Salary Cap with 6 managers must clamp to 5P');
// Switch back to open-auction with 6 managers & try 7P + dunkers (47 players < ceil(6*7*1.25)=53)
rm.updateSettings(gRoom, 'gH', { mode: 'open-auction', salaryCapExclusive: false, rosterSize: 7 });
assert.equal(gRoom.settings.rosterSize, 7);
const dunkReject = rm.updateSettings(gRoom, 'gH', { poolPreset: 'dunkers' });
assert(dunkReject.error, '6 managers × 7P must reject dunkers (47 players)');
assert.equal(gRoom.settings.poolPreset, 'all-time');
// Reserve-one enforces budget floor >= rosterSize
rm.updateSettings(gRoom, 'gH', { budgetRule: 'reserve-one', startingBudget: 5 });
assert(gRoom.settings.startingBudget >= 10, 'startingBudget floor must stay >= 10');
// Fallback when adding managers makes an existing small pool too small
const gSmallPool = rm.createRoom({
  hostSocketId: 'gpH',
  hostName: 'SmallPool',
  playStyle: 'online',
  initialSettings: { mode: 'open-auction', rosterSize: 7, poolPreset: 'dunkers' },
});
assert.equal(gSmallPool.settings.poolPreset, 'dunkers');
for (let i = 0; i < 5; i++) rm.addBot(gSmallPool, 'gpH');
assert.equal(gSmallPool.settings.poolPreset, 'all-time', 'Adding 6th manager with 7P must switch dunkers -> all-time');
rm.clearTimers(gRoom);
rm.clearTimers(gSmallPool);

// 21c. Reload reconnects preserve host seat (grace period) & rebind local party sockets
const rOnline = rm.createRoom({ hostSocketId: 'roH1', hostName: 'HostOne', playStyle: 'online', initialSettings: { mode: 'open-auction' } });
const roHostTok = rOnline.managers[0].clientToken;
rm.joinRoom({ code: rOnline.code, socketId: 'roG1', name: 'GuestOne' });
rm.handleDisconnect('roH1');
assert.equal(rOnline.hostSocketId, 'roH1', 'Host must stay host during 15s reload grace period');
const reHost = rm.joinRoom({ code: rOnline.code, socketId: 'roH2', name: 'HostOne', clientToken: roHostTok });
assert(reHost.reconnected, 'Online host reload must reconnect');
assert.equal(rOnline.hostSocketId, 'roH2', 'Host socketId must update to reconnected socket');
assert.equal(rm.getPublicRoomState(rOnline, 'roH2').isHost, true, 'Reconnected host must retain isHost');
assert.equal(rOnline.hostTransferTimeout, null, 'Grace timer must be cleared after host reconnects');
rm.clearTimers(rOnline);

const rLocal = rm.createRoom({ hostSocketId: 'rlH1', hostName: 'LocalHost', playStyle: 'local', initialSettings: { mode: 'open-auction' } });
const rlTok = rLocal.managers[0].clientToken;
rm.handleDisconnect('rlH1');
const reLocal = rm.joinRoom({ code: rLocal.code, socketId: 'rlH2', name: 'LocalHost', clientToken: rlTok });
assert(reLocal.reconnected, 'Local party reload must reconnect');
assert.equal(rLocal.hostSocketId, 'rlH2');
assert(rLocal.managers.every((m) => m.socketId === 'rlH2' && m.connected), 'All local party managers must rebind to new host socket');
assert.equal(rm.startDraft(rLocal, 'rlH2').ok, true, 'Reconnected local host must be able to start draft');
rm.clearTimers(rLocal);
console.log('✓ Suite 21 passed (zero seeded bots, mode/roster/pool guardrails, reload reconnects).');

console.log('=== 22. Authentic Nicknames & Auto-Set Dropdown (Lineup / Minutes / Both) ===');
// 22a. Verify authentic BBRef nicknames & zero lazy name-repetition fillers
const nickById = Object.fromEntries(PLAYERS.map((p) => [p.id, p.nickname]));
assert.equal(nickById['shaquille-oneal'], 'Diesel');
assert.equal(nickById['anthony-davis'], 'The Brow');
assert.equal(nickById['jalen-brunson'], 'Captain Clutch');
assert.equal(nickById['jose-alvarado'], 'Grand Theft Alvarado');
assert.equal(nickById['jaren-jackson-jr'], 'The Block Panther');
assert.equal(nickById['deni-avdija'], 'Turbo');
assert.equal(nickById['scottie-barnes'], 'Scottie 2 Hottie');
assert.equal(nickById['victor-wembanyama'], 'The Alien');
assert.equal(nickById['duncan-robinson'], 'Jimmy Neutron');
assert.equal(nickById['john-starks'], 'Starsky');
assert.equal(nickById['myles-turner'], 'Samurai Myles');
assert.equal(nickById['deaaron-fox'], 'Swipa');
assert.equal(nickById['shai-gilgeous-alexander'], '');
for (const lazyId of ['bruce-bowen', 'matt-barnes', 'darko-milicic', 'boban-marjanovic', 'spud-webb', 'rick-fox']) {
  assert.equal(nickById[lazyId], '', `Expected lazy nickname stripped for ${lazyId}`);
}

// 22b. Verify optimizeRosterMinutes & autoOptimizeRoster scopes ('lineup' | 'minutes' | 'both')
const s22Room = rm.createRoom({
  hostSocketId: 's22H',
  hostName: 'AutoHost',
  playStyle: 'online',
  initialSettings: { mode: 'open-auction', rosterSize: 7, minutesAllocationEnabled: true, injuriesEnabled: true },
});
rm.addBot(s22Room, 's22H');
const s22Mgr = s22Room.managers[0];
const s22Ids = [
  'shaquille-oneal',         // C (placed at PG intentionally)
  'stephen-curry',           // PG (placed at C intentionally)
  'kevin-durant',            // SF
  'tim-duncan',              // PF
  'anthony-davis',           // PF/C (high injuryRisk)
  'shai-gilgeous-alexander', // 94+ guard on bench initially
  'kwame-brown',             // weak bench big (<75 OVR)
];
s22Mgr.roster = createEmptyRoster(7, 'strict');
s22Ids.forEach((id, idx) => {
  const pl = PLAYERS.find((p) => p.id === id);
  assert(pl, `Missing ${id}`);
  s22Mgr.roster[idx].pick = { pickId: `s22_${idx}`, player: pl, pricePaid: 1, revealed: true };
  s22Mgr.roster[idx].minutes = idx < 5 ? 36 : 30;
});
// Verify minutes-only disabled error
s22Room.settings.minutesAllocationEnabled = false;
assert(rm.autoOptimizeRoster(s22Room, 's22H', s22Mgr.id, 'minutes').error, 'minutes-only must fail when minutesAllocationEnabled=false');
s22Room.settings.minutesAllocationEnabled = true;

// 'lineup' fixes OOP & promotes SGA without altering custom minutes
const lineOnlyRes = rm.autoOptimizeRoster(s22Room, 's22H', s22Mgr.id, 'lineup');
assert.equal(lineOnlyRes.ok, true);
assert.equal(lineOnlyRes.scope, 'lineup');
assert.equal(s22Mgr.roster[0].minutes, 36, 'lineup-only must preserve existing minutes');
assert.equal(s22Mgr.roster[5].minutes, 30, 'lineup-only must preserve existing bench minutes');

// Now put Shaq back out-of-position and test 'minutes' keeps slot order while optimizing minutes to 240
const tmpSwap = s22Mgr.roster[0].pick;
s22Mgr.roster[0].pick = s22Mgr.roster[4].pick;
s22Mgr.roster[4].pick = tmpSwap;
const beforeSlot0 = s22Mgr.roster[0].pick.player.id;
const minOnlyRes = rm.autoOptimizeRoster(s22Room, 's22H', s22Mgr.id, 'minutes');
assert.equal(minOnlyRes.ok, true);
assert.equal(minOnlyRes.scope, 'minutes');
assert.equal(s22Mgr.roster[0].pick.player.id, beforeSlot0, 'minutes-only must NOT rearrange lineup slots');
const minSum = minOnlyRes.minutes.reduce((a, b) => a + b, 0);
assert.equal(minSum, 240, `7-man optimized minutes must sum to 240, got ${minSum}`);
const kwameSlot = s22Mgr.roster.find((s) => s.pick?.player?.id === 'kwame-brown');
const starSlot = s22Mgr.roster.find((s) => s.pick?.player?.id === 'shaquille-oneal');
assert(kwameSlot && starSlot && kwameSlot.minutes <= 12 && kwameSlot.minutes < starSlot.minutes, `Weak bench Kwame should get minimal minutes (<=12m, well below stars), got ${kwameSlot?.minutes}`);

// 'both' optimizes lineup AND minutes to 240 in one call, protecting fragile AD <= 38m
const bothRes = rm.autoOptimizeRoster(s22Room, 's22H', s22Mgr.id, 'both');
assert.equal(bothRes.ok, true);
assert.equal(bothRes.scope, 'both');
assert.equal(bothRes.minutes.reduce((a, b) => a + b, 0), 240);
const adSlot = s22Mgr.roster.find((s) => s.pick?.player?.id === 'anthony-davis');
assert(adSlot && adSlot.minutes <= 38, `Fragile AD with injuries ON must be capped <= 38m, got ${adSlot?.minutes}`);
const direct5 = optimizeRosterMinutes(s22Mgr.roster.slice(0, 5), { injuriesEnabled: true });
assert.equal(direct5.length, 5);
assert(direct5.every((m) => m >= 24 && m <= 41), '5-man auto minutes must stay in [24, 41]');
rm.clearTimers(s22Room);
console.log('✓ Suite 22 passed (authentic nicknames + Auto-Set lineup/minutes/both optimizer).');

console.log('=== 23. Position-Aware Archetype Classifications ===');
const archById = new Map(PLAYERS.map((p) => [p.id, getPlayerArchetype(p).archetype]));
assert.equal(archById.get('kevin-durant'), '3-Level Scorer', 'KD should be 3-Level Scorer');
assert.equal(archById.get('michael-jordan'), 'Two-Way Star', 'MJ should be Two-Way Star');
assert.equal(archById.get('kobe-bryant'), 'Two-Way Star', 'Kobe should be Two-Way Star');
assert.equal(archById.get('lebron-james'), 'Point Forward', 'LeBron should be Point Forward');
assert.equal(archById.get('larry-bird'), 'Point Forward', 'Bird should be Point Forward');
assert.equal(archById.get('james-harden'), 'Combo Guard', 'Harden should be Combo Guard');
assert.equal(archById.get('stephen-curry'), 'Floor General', 'Curry should be Floor General');
const nonPgFloorGenerals = PLAYERS.filter((p) => p.primaryPos !== 'PG' && getPlayerArchetype(p).archetype === 'Floor General');
assert.equal(nonPgFloorGenerals.length, 0, `Expected 0 non-PG Floor Generals, found: ${nonPgFloorGenerals.map((p) => p.name).join(', ')}`);
console.log('✓ Suite 23 passed (position-aware archetypes, 0 non-PG Floor Generals).');

console.log('=== 24. Post-Draft OVR Reveal & Draft Review (Steals / Overpays / Grades) ===');
const s24Room = rm.createRoom({
  hostSocketId: 's24H',
  hostName: 'ScoutA',
  playStyle: 'online',
  initialSettings: { mode: 'open-auction', rosterSize: 5, startingBudget: 20, pureBallKnowledge: true },
});
rm.joinRoom({ code: s24Room.code, socketId: 's24G', name: 'ScoutB' });
rm.startDraft(s24Room, 's24H');
const s24M1 = s24Room.managers[0];
const s24M2 = s24Room.managers[1];
const s24P1 = ['michael-jordan', 'stephen-curry', 'lebron-james', 'kevin-durant', 'nikola-jokic'];
const s24P2 = ['kwame-brown', 'ben-simmons', 'anthony-bennett', 'anthony-davis', 'klay-thompson'];
s24P1.forEach((id, i) => {
  const pl = byId.get(id) || PLAYERS[i];
  s24M1.roster[i].pick = { pickId: `s24a_${i}`, player: pl, pricePaid: i === 0 ? 1 : 4, revealed: true };
});
s24P2.forEach((id, i) => {
  const pl = byId.get(id) || PLAYERS[i + 5];
  s24M2.roster[i].pick = { pickId: `s24b_${i}`, player: pl, pricePaid: i === 0 ? 8 : 3, revealed: true };
});
s24Room.phase = 'prep';
const s24PrepPub = rm.getPublicRoomState(s24Room, 's24H');
assert.equal(s24PrepPub.managers[0].roster[0].pick.player.ovr, undefined, 'Pure mode must still hide OVR during prep');
assert.equal(s24PrepPub.draftReview, null, 'draftReview must be null before showdown');

rm.enterShowdownPhase(s24Room);
const s24ShowPub = rm.getPublicRoomState(s24Room, 's24H');
assert(s24ShowPub.managers[0].roster.every((sl) => typeof sl.pick.player.ovr === 'number'), 'Showdown must reveal every player OVR');
assert(s24ShowPub.draftReview && s24ShowPub.draftReview.managers.length === 2, 'Showdown must include draftReview for both GMs');
assert(s24ShowPub.draftReview.bestSteal && s24ShowPub.draftReview.bestSteal.diff > 0, 'Expected a positive bestSteal');
assert(s24ShowPub.draftReview.worstOverpay && s24ShowPub.draftReview.worstOverpay.diff < 0, 'Expected a negative worstOverpay');
const scaledGrade = gradePickValue(byId.get('michael-jordan'), 12, { startingBudget: 40, rosterSize: 5 });
assert(scaledGrade.expectedPrice >= 15, `Budget-scaled expectedPrice for MJ in $40 draft should scale up, got ${scaledGrade.expectedPrice}`);
const directRev = computeDraftReview([s24M1, s24M2], s24Room.settings);
assert.equal(directRev.managers.length, 2);
rm.clearTimers(s24Room);
console.log(`✓ Suite 24 passed (bestSteal: ${s24ShowPub.draftReview.bestSteal.playerName}, worstOverpay: ${s24ShowPub.draftReview.worstOverpay.playerName}).`);

rm.clearTimers(scRoom);
rm.clearTimers(taRoom);
rm.clearTimers(roomObj);
c1.disconnect();
c2.disconnect();
io.close();
httpServer.close();
console.log('\nALL ENGINE & SOCKET.IO CHECKS PASSED!');
