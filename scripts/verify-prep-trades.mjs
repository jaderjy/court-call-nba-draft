// $0 auto-pass and claim, 5-10 man rotations, and uneven pre-game trades.
import assert from 'node:assert/strict';
import { RoomManager } from '../server/roomManager.js';
import { PLAYERS } from '../shared/players.js';
import { createEmptyRoster, normalizeMinutesArray, optimizeRosterMinutes, simulateShowdown } from '../shared/gameEngine.js';

const rm = new RoomManager(() => {});
const sum = (list) => list.reduce((a, b) => a + b, 0);
const minutesOf = (m) => m.roster.map((s) => s.minutes);
const names = (m) => m.roster.map((s) => s.pick?.player.name);
const pool = [...PLAYERS].filter((p) => p.ovr).sort((a, b) => b.ovr - a.ovr);

function makeRoom(seats, settings = {}, playStyle = 'online') {
  const room = rm.createRoom({ hostSocketId: 's0', hostName: 'GM0', playStyle, initialSettings: { mode: 'open-auction', ...settings } });
  for (let i = 1; i < seats; i++) rm.joinRoom({ code: room.code, socketId: `s${i}`, name: `GM${i}` });
  return room;
}

// ---------- 1. $0 managers ----------
function auctionRoom(budgets, settings = {}) {
  const room = makeRoom(budgets.length, { allowForceDump: true, budgetRule: 'shorts-zero', packageDealsEnabled: false, ...settings });
  assert.ok(!rm.startDraft(room, 's0')?.error);
  rm.clearTimers(room);
  room.managers.forEach((m, i) => { m.budget = budgets[i]; m.passedCurrent = false; });
  room.turnStartCursor = 0;
  Object.assign(room.auction, { highBid: 0, highBidderId: null });
  rm.setInitialAuctionTurn(room);
  return room;
}
const onClock = (room) => room.managers.findIndex((m) => m.id === room.auction.activeTurnManagerId);
const publicSeat = (room, i) => rm.getPublicRoomState(room, 's0').managers[i];
{
  const room = auctionRoom([0, 10, 10]);
  const [broke, a, b] = room.managers;
  assert.equal(onClock(room), 1, 'A $0 manager must not open the bidding');
  assert.equal(publicSeat(room, 0).autoPassStatus, 'waiting-free');
  assert.ok(rm.placeBid(room, 's1', a.id, 1).ok);
  assert.equal(onClock(room), 2, 'Turn goes to the other manager with cash');
  assert.equal(publicSeat(room, 0).autoPassStatus, 'auto-passed');
  assert.equal(broke.passedCurrent, false);
  assert.ok(rm.passTurn(room, 's2', b.id).ok);
  assert.equal(room.auction.status, 'sold', 'The lot sells without waiting on the $0 manager');
  rm.clearTimers(room);
}
{
  const room = auctionRoom([0, 10, 10]);
  const [broke, a, b] = room.managers;
  rm.passTurn(room, 's1', a.id);
  assert.ok(rm.acceptUncontested(room, 's0', broke.id).error, 'No $0 claim while someone can still bid');
  rm.passTurn(room, 's2', b.id);
  assert.equal(onClock(room), 0);
  assert.equal(rm.getPublicRoomState(room, 's0').auction.uncontestedAcceptorId, broke.id);
  assert.ok(rm.acceptUncontested(room, 's0', broke.id).ok, 'The $0 manager can claim an unwanted player');
  assert.equal(broke.roster.filter((s) => s.pick).length, 1);
  assert.equal(broke.budget, 0);
  rm.clearTimers(room);
}
{
  const room = auctionRoom([0, 10, 0]);
  const [b1, rich, b2] = room.managers;
  assert.ok(rm.acceptUncontested(room, 's1', rich.id).error, 'Cash managers pay $1 while others still want in');
  rm.passTurn(room, 's1', rich.id);
  assert.equal(onClock(room), 2, 'First $0 manager after the passer gets first claim');
  rm.passTurn(room, 's2', b2.id);
  assert.equal(onClock(room), 0);
  rm.handleTurnTimeout(room);
  assert.equal(room.auction.status, 'sold', 'Nobody claims: the lot still ends');
  assert.equal(b1.roster.filter((s) => s.pick).length + b2.roster.filter((s) => s.pick).length, 0);
  rm.clearTimers(room);
}
{
  const room = auctionRoom([0, 0, 0]);
  rm.startNextAuctionRound(room);
  assert.notEqual(room.auction?.status, 'open', 'Everyone at $0 goes to one-by-one dealing, not an auction');
  rm.clearTimers(room);
}
{
  // reserve-one: $2 left with 3 open spots can't raise past $0 reserve math, so it auto-passes.
  const room = auctionRoom([2, 10], { budgetRule: 'reserve-one' });
  rm.placeBid(room, 's0', room.managers[0].id, 1);
  assert.equal(room.auction.highBidderId, null, 'Reserve rule keeps $2 from bidding with 5 open spots');
  rm.clearTimers(room);
}
console.log('✓ $0 auto-pass, $0 claim and no-stall rules.');

// ---------- 2. Rotations ----------
function seat(m, size, offset, step = 7) {
  m.roster = createEmptyRoster(size);
  m.roster.forEach((slot, i) => {
    slot.pick = { pickId: `${m.id}_${i}`, player: pool[(offset + i * step) % pool.length], pricePaid: 1, revealed: true };
  });
}
function prepRoom(size, settings = {}, seats = 2) {
  const room = makeRoom(seats, { rosterSize: size, minutesAllocationEnabled: true, ...settings });
  room.phase = 'prep';
  room.managers.forEach((m, i) => { seat(m, size, i * 3 + 1, 11); m.prepReady = true; });
  return room;
}
for (const injuriesEnabled of [false, true]) {
  for (let size = 6; size <= 10; size++) {
    const room = prepRoom(size, { injuriesEnabled });
    const m = room.managers[0];
    m.closingSlots = [0, 1, 2, 3, 5];
    for (let want = 5; want <= size; want++) {
      const res = rm.autoOptimizeRoster(room, 's0', m.id, 'minutes', want);
      assert.ok(res.ok, res.error);
      assert.equal(sum(res.minutes), 240, `${want}-man of ${size}: ${res.minutes}`);
      assert.equal(res.minutes.filter((v) => v > 0).length, want, `${want}-man of ${size}: ${res.minutes}`);
      assert.ok(Math.max(...res.minutes) <= 48);
      assert.ok(m.closingSlots.length === 5 && m.closingSlots.every((i) => m.roster[i].minutes > 0), 'Closers all play');
    }
    assert.ok(rm.autoOptimizeRoster(room, 's0', m.id, 'minutes', size + 1).error);
    assert.ok(rm.autoOptimizeRoster(room, 's0', m.id, 'minutes', 4).error);
    assert.ok(rm.autoOptimizeRoster(room, 's0', m.id, 'minutes', '6').error);
  }
}
assert.deepEqual(normalizeMinutesArray([40, 40, 40, 40, 40, 30, 0], 7).at(-1), 0, 'Rounding up to 240 must not bring back a 0m player');
console.log('✓ 5 to 10 man rotations: 240 minutes, exact size, closers play.');

// ---------- 3. Trades ----------
const ids = (m, ...idx) => idx.map((i) => m.roster[i].pick.pickId);
function trade(room, fromIdx, toIdx, seats = [0, 1]) {
  const [from, to] = seats.map((i) => room.managers[i]);
  const offer = rm.proposeTrade(room, `s${seats[0]}`, {
    fromManagerId: from.id, toManagerId: to.id, fromPickIds: ids(from, ...fromIdx), toPickIds: ids(to, ...toIdx),
  });
  if (offer.error) return offer;
  return rm.respondTrade(room, `s${seats[1]}`, { tradeId: offer.trade.id, accept: true });
}
function checkTeam(room, m, size) {
  assert.equal(m.roster.length, size);
  assert.ok(m.roster.every((s, i) => s.pick?.player && s.slotIndex === i && s.isBench === i >= 5), names(m).join());
  assert.equal(new Set(m.roster.map((s) => s.pick.pickId)).size, size);
  if (room.settings.rosterSize > 5) assert.equal(sum(minutesOf(m)), 240, minutesOf(m).join());
  assert.equal(m.closingSlots.length, 5);
  assert.ok(m.closingSlots.every((i) => i < size && m.roster[i].minutes > 0), `${m.closingSlots} / ${minutesOf(m)}`);
  assert.equal(m.prepReady, false);
}
function checkSim(room) {
  const teams = room.managers.filter((m) => !m.isHostOnly);
  for (let i = 0; i < 12; i++) {
    const sim = simulateShowdown(teams, true, 7, { injuriesEnabled: room.settings.injuriesEnabled, mode: room.settings.mode });
    assert.ok(sim.championId || sim.champion || sim.series, 'Series resolves');
    for (const game of sim.series.games) {
      for (const [box, score] of [[game.boxScoreA, game.scoreA], [game.boxScoreB, game.scoreB]]) {
        assert.equal(sum(box.map((r) => r.pts)), score, 'Box score matches the final');
      }
    }
  }
}
const shapes = [[[0], [0]], [[0, 6], [1, 5]], [[0, 1], [2]], [[2], [3, 6]], [[0, 1, 5], [4, 6]], [[6], [0, 1, 2]], [[5, 6], [0]]];
for (const injuriesEnabled of [false, true]) {
  for (const [out, back] of shapes) {
    const room = prepRoom(7, { injuriesEnabled });
    const [a, b] = room.managers;
    const sent = out.map((i) => a.roster[i].pick.player.name);
    const res = trade(room, out, back);
    assert.ok(res.ok, res.error);
    checkTeam(room, a, 7 - out.length + back.length);
    checkTeam(room, b, 7 - back.length + out.length);
    assert.ok(sent.every((n) => names(b).includes(n) && !names(a).includes(n)));
    for (const [m, extra] of [[a, back.length - out.length], [b, out.length - back.length]]) {
      if (extra > 0) assert.ok(m.roster.slice(-extra).every((s) => s.minutes === 0), 'Overflow arrives at 0m');
    }
    checkSim(room);
    // The short side can't shave minutes below a full 240 by hand.
    if (a.roster.length === 5) {
      assert.deepEqual(rm.setRosterMinutes(room, 's0', a.id, [30, 30, 30, 30, 30]).minutes, [48, 48, 48, 48, 48]);
    }
  }
}
{
  const room = prepRoom(7);
  trade(room, [5, 6], [0]);
  assert.equal(room.managers[0].roster.length, 6);
  assert.deepEqual(room.managers[1].roster.map((s) => s.slotType), ['PG', 'SG', 'SF', 'PF', 'C', '6TH', 'BN1', 'BN2']);
  assert.ok(trade(room, [0, 1, 2], [0]).error.includes('at least 5'));
}
{
  const room = prepRoom(5);
  assert.ok(trade(room, [0, 1], [0]).error.includes('at least 5'), '5-player teams can only trade evenly');
  assert.ok(trade(room, [0, 1], [3, 4]).ok);
  checkTeam(room, room.managers[0], 5);
}
{
  const room = prepRoom(10, {}, 3);
  assert.ok(trade(room, [0, 1, 2], [0]).ok, '10-man teams can go past 10');
  checkTeam(room, room.managers[1], 12);
  checkSim(room);
}
{
  // An accepted trade cancels other offers for the same players; stale or foreign ids are refused.
  const room = prepRoom(7, {}, 3);
  const [a, b, c] = room.managers;
  const p = { fromManagerId: a.id, toManagerId: b.id, fromPickIds: ids(a, 0, 1), toPickIds: ids(b, 0) };
  assert.ok(rm.proposeTrade(room, 's0', p).ok);
  assert.ok(rm.proposeTrade(room, 's0', { ...p, fromPickIds: [...p.fromPickIds].reverse() }).error, 'Same offer twice');
  assert.ok(trade(room, [0], [0], [2, 0]).ok);
  assert.equal(room.pendingTrades.length, 0);
  assert.ok(rm.proposeTrade(room, 's0', p).error);
  assert.ok(rm.proposeTrade(room, 's0', { ...p, fromPickIds: [], toPickIds: ids(b, 0) }).error);
  assert.ok(rm.proposeTrade(room, 's0', { ...p, fromPickIds: ids(c, 1) }).error);
  assert.ok(rm.proposeTrade(room, 's1', { ...p, fromPickIds: ids(a, 1) }).error, "Can't offer someone else's players");
}
{
  // Shared boards can put one player on both teams; a trade can't stack the copies.
  const room = prepRoom(7);
  const [a, b] = room.managers;
  b.roster[3].pick.player = a.roster[3].pick.player;
  assert.ok(trade(room, [3], [0]).error.includes('twice'));
  assert.ok(trade(room, [3, 4], [3]).ok, 'Swapping the copies for each other is fine');
}
{
  // CPU teams judge the whole package, stay ready and keep a legal rotation.
  const room = makeRoom(1, { rosterSize: 7, minutesAllocationEnabled: true });
  rm.addBot(room, 's0');
  room.phase = 'prep';
  const [me, bot] = room.managers;
  seat(me, 7, 0, 1); seat(bot, 7, 200, 3); bot.prepReady = true;
  const fleece = rm.proposeTrade(room, 's0', { fromManagerId: me.id, toManagerId: bot.id, fromPickIds: ids(me, 6), toPickIds: ids(bot, 0) });
  assert.equal(fleece.accepted, true, 'CPU takes an upgrade');
  const bad = rm.proposeTrade(room, 's0', { fromManagerId: me.id, toManagerId: bot.id, fromPickIds: ids(me, 6), toPickIds: ids(bot, 0, 1) });
  assert.ok(bad.ok);
  const gift = rm.proposeTrade(room, 's0', { fromManagerId: me.id, toManagerId: bot.id, fromPickIds: ids(me, 0, 1), toPickIds: ids(bot, bot.roster.length - 1) });
  assert.equal(gift.accepted, true);
  assert.equal(bot.prepReady, true);
  assert.equal(sum(minutesOf(bot)), 240);
  assert.ok(bot.closingSlots.every((i) => bot.roster[i].minutes > 0));
  checkSim(room);
}
console.log('✓ Trades of every shape: sizes, minutes, closers, readiness and mismatched-size sims.');
for (const room of rm.rooms.values()) rm.clearTimers(room);
process.exit(0);
