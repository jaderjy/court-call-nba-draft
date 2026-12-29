import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RoomManager } from '../server/roomManager.js';
import { LeaderboardStore } from '../server/leaderboardStore.js';
import { selectShowdownHighlights } from '../server/showdownHighlights.js';
import { applyShotclockAction, newShotclockAttempt, verifyDailyResult } from '../server/rankedDaily.js';
import { createEmptyRoster, simulateShowdown } from '../shared/gameEngine.js';
import { PLAYERS, mulberry32 } from '../shared/players.js';
import { getDeepCutRoundPrompts, getRarestValidPlayer } from '../shared/soloEngine.js';

const fixture = await mkdtemp(join(tmpdir(), 'hoopduel-release-'));
const unitStore = new LeaderboardStore({ databaseUrl: '', dataFile: join(fixture, 'leaderboards.json') });
const pending = new Map();
const attempted = [];
const manager = new RoomManager(() => {}, {
  managedShowdown: true, highlightMs: 200, coachingMs: 500, leagueRetryDelays: [],
  onLeagueRecord: async (code, entries, id) => {
    attempted.push({ id, entries: structuredClone(entries) });
    if (pending.has(id)) {
      const gate = pending.get(id);
      pending.delete(id);
      await gate;
    }
    return unitStore.recordLeagueMatch(code, entries, id);
  },
});
const tick = () => new Promise(resolve => setImmediate(resolve));
const snapshots = (room, socket = 'host') => manager.getPublicRoomState(room, socket);

try {
  for (const mode of ['deep-cut-duel', 'salary-cap']) {
    const code = mode === 'deep-cut-duel' ? 'DUELFIX' : 'CAPFIX';
    const room = manager.createRoom({ hostSocketId: 'host', hostName: 'Host', memberId: 'fixtureHost', initialSettings: { mode, leagueCode: code } });
    manager.joinRoom({ code: room.code, socketId: 'guest', name: 'Rival', memberId: 'fixtureGuest' });
    assert.ok(manager.startDraft(room, 'host').ok);
    manager.clearTimers(room);
    const id = room.matchId;
    let fail;
    const deferred = new Promise((_, reject) => { fail = reject; });
    pending.set(id, deferred);
    room.phase = 'showdown';
    if (mode === 'deep-cut-duel') room.deepCut.status = 'finished';
    const participants = room.managers.map(seat => ({ ...seat, ovr: 90 }));
    manager.persistLeagueIfNeeded(room, participants, participants[1].id);
    assert.equal(snapshots(room, 'observer').rematch.canAct, false);
    assert.equal(manager.instantRematch(room, 'observer', { matchId: id }).ok, undefined);
    assert.equal(manager.instantRematch(room, 'guest', { matchId: id }).waiting, true);
    assert.equal(manager.instantRematch(room, 'guest', { matchId: id }).waiting, true);
    assert.deepEqual([...room.rematchVotes], [participants[1].id]);
    assert.ok(manager.instantRematch(room, 'guest', { matchId: id, accept: false }).ok);
    assert.equal(room.rematchVotes.size, 0);
    assert.equal(manager.instantRematch(room, 'host', { matchId: id }).waiting, true);
    assert.ok(manager.instantRematch(room, 'guest', { matchId: id }).ok);
    manager.clearTimers(room);
    assert.notEqual(room.matchId, id);
    assert.ok(manager.instantRematch(room, 'guest', { matchId: id }).error);
    assert.equal(snapshots(room).leagueReceipts[0].status, 'pending');
    await tick();
    fail(Error('fixture database failure'));
    await tick();
    assert.equal(snapshots(room).leagueReceipts[0].status, 'failed');
    // Change the next draft's visible names and settings before retrying.
    room.managers[0].name = 'New name';
    room.settings.leagueCode = 'OTHER';
    assert.ok(manager.retryLeague(room, 'observer', id).error);
    assert.ok(manager.retryLeague(room, 'guest', id).ok);
    assert.ok(manager.retryLeague(room, 'host', id).ok);
    await tick();
    const saved = await unitStore.getLeagueStandings(code);
    assert.deepEqual(saved.map(row => [row.name, row.titles, row.draftsPlayed]), [['Rival', 1, 1], ['Host', 0, 1]]);
    assert.deepEqual(attempted.filter(entry => entry.id === id).map(entry => entry.entries),
      [attempted.find(entry => entry.id === id).entries, attempted.find(entry => entry.id === id).entries]);
    assert.equal(snapshots(room).leagueReceipts[0].status, 'saved');
    assert.equal(snapshots(room).leagueSave, null);
    assert.ok(manager.retryLeague(room, 'host', id).ok);
    assert.equal(attempted.filter(entry => entry.id === id).length, 2);
  }

  const local = manager.createRoom({ hostSocketId: 'local', hostName: 'Same screen', playStyle: 'local', initialSettings: { mode: 'deep-cut-duel' } });
  assert.ok(manager.startDraft(local, 'local').ok);
  local.phase = 'showdown';
  local.deepCut.status = 'finished';
  assert.ok(manager.instantRematch(local, 'local', { matchId: local.matchId }).ok);

  const cpu = manager.createRoom({ hostSocketId: 'cpu-host', hostName: 'Human', initialSettings: { mode: 'deep-cut-duel' } });
  manager.addBot(cpu, 'cpu-host');
  assert.ok(manager.startDraft(cpu, 'cpu-host').ok);
  cpu.phase = 'showdown';
  cpu.deepCut.status = 'finished';
  assert.ok(manager.instantRematch(cpu, 'cpu-host', { matchId: cpu.matchId }).ok);

  const reconnect = manager.createRoom({ hostSocketId: 'rh', hostName: 'Host', initialSettings: { mode: 'deep-cut-duel' } });
  const rival = manager.joinRoom({ code: reconnect.code, socketId: 'rg', name: 'Rival' }).manager;
  manager.startDraft(reconnect, 'rh');
  manager.clearTimers(reconnect);
  reconnect.phase = 'showdown';
  reconnect.deepCut.status = 'finished';
  const reconnectId = reconnect.matchId;
  manager.instantRematch(reconnect, 'rg', { matchId: reconnectId });
  manager.handleDisconnect('rg');
  assert.equal(reconnect.rematchVotes.size, 0);
  assert.equal(manager.instantRematch(reconnect, 'rh', { matchId: reconnectId }).waiting, true);
  assert.ok(snapshots(reconnect, 'rh').rematch.waiting.some(seat => seat.name === 'Rival' && !seat.connected));
  manager.joinRoom({ code: reconnect.code, socketId: 'rg2', clientToken: rival.clientToken });
  assert.equal(snapshots(reconnect, 'rg2').rematch.accepted, false);
  assert.ok(manager.instantRematch(reconnect, 'rg2', { matchId: reconnectId }).ok);

  const dateKey = '2026-12-29';
  const attempt = newShotclockAttempt(1_000);
  const prompts = getDeepCutRoundPrompts({ mode: 'daily', dateKey });
  const answer = getRarestValidPlayer(prompts[0]).rarestAnswer.id;
  let state = applyShotclockAction(attempt, { type: 'guess', revision: 0, playerId: answer }, { dateKey, now: 26_001 });
  assert.equal(state.status, 'review');
  assert.deepEqual(state.entries, [{ id: null }]);
  assert.equal(applyShotclockAction(attempt, { type: 'next', revision: 0 }, { dateKey, now: 26_010 }).round, 0);
  assert.equal(applyShotclockAction(attempt, { type: 'next', revision: 1 }, { dateKey, now: 27_000 }).timeLeft, 25_000);
  assert.equal(applyShotclockAction(attempt, { type: 'sync' }, { dateKey, now: 28_000 }).timeLeft, 24_000);
  assert.equal(applyShotclockAction(attempt, { type: 'sync' }, { dateKey, now: 20 * 60_000 + 1_000 }).status, 'expired');

  const accepted = newShotclockAttempt(1_000);
  state = applyShotclockAction(accepted, { type: 'guess', revision: 0, playerId: answer },
    { dateKey, receivedAt: 25_999, now: 26_100 });
  assert.ok(state.entries[0].valid, 'Timely answer during delayed storage remains valid');
  assert.equal(verifyDailyResult('deep-cut', dateKey, { answers: [answer, ...Array(6).fill(null)] }, dateKey).score, 100);

  const seed = mulberry32(20261229);
  Math.random = seed;
  const teams = Array.from({ length: 6 }, (_, index) => ({
    id: `spec${index}`, name: `Team ${index + 1}`,
    roster: createEmptyRoster(5, 'strict').map(slot => ({
      ...slot, pick: { player: PLAYERS.find(player => player.primaryPos === slot.slotType && player.ovr < 97 - index * 3), pricePaid: 3 },
    })),
  }));
  const seen = { close: 0, blowout: 0, overtime: 0, sweep: 0, seven: 0, replayed: 0 };
  for (let iteration = 0; iteration < 160; iteration++) {
    const teamCount = [2, 2, 2, 4, 6][iteration % 5];
    const sim = simulateShowdown(teams.slice(0, teamCount), true, iteration % 5 ? 7 : 1);
    if (teamCount > 2) assert.equal(sim.matchups.length, teamCount * (teamCount - 1) / 2);
    if (sim.series.games.length === 7) seen.seven++;
    if (sim.seriesLength === 7 && sim.series.games.length === 4) seen.sweep++;
    for (const game of sim.series.games) {
      const cuts = selectShowdownHighlights(game);
      const original = new Map(game.plays.map((play, index) => [play.id, { play, index }]));
      let position = -1;
      for (const { play } of cuts) {
        const expected = original.get(play.id);
        assert.ok(expected.index > position);
        assert.deepEqual([play.quarter, play.clock, play.scoreA, play.scoreB], [expected.play.quarter, expected.play.clock, expected.play.scoreA, expected.play.scoreB]);
        position = expected.index;
      }
      for (const period of new Set(game.plays.map(play => play.quarter))) assert.ok(cuts.some(({ play }) => play.quarter === period));
      assert.deepEqual([cuts.at(-1).play.scoreA, cuts.at(-1).play.scoreB], [game.scoreA, game.scoreB]);
      const margin = Math.abs(game.scoreA - game.scoreB);
      if (game.overtime) { seen.overtime++; assert.ok(cuts.length >= 11); }
      else if (margin <= 3) { seen.close++; assert.ok(cuts.length >= 10); }
      else if (margin >= 20) { seen.blowout++; assert.ok(cuts.length <= 8); }
      seen.replayed++;
    }
  }
  assert.ok(Object.values(seen).every(count => count > 0), JSON.stringify(seen));
  console.log('Verified isolated rematch and league receipt recovery, ranked deadlines, and chronological highlight selection', JSON.stringify(seen));
} finally {
  for (const room of manager.rooms.values()) manager.clearTimers(room);
  clearInterval(manager.cleanupInterval);
  await rm(fixture, { recursive: true, force: true });
}
