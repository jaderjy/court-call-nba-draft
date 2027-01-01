// 3+ manager drafts: the regular season plays out, results wait for everyone, then the Finals start.
import assert from 'node:assert/strict';
import { RoomManager } from '../server/roomManager.js';
import { PLAYERS } from '../shared/players.js';
import { createEmptyRoster } from '../shared/gameEngine.js';

const rm = new RoomManager(() => {}, { managedShowdown: true, highlightMs: 60, coachingMs: 60_000, seasonContinueMs: 300 });
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const pool = [...PLAYERS].filter((p) => p.ovr).sort((a, b) => b.ovr - a.ovr);

function season(seats, playStyle = 'online') {
  const room = rm.createRoom({ hostSocketId: 's0', hostName: 'GM0', playStyle, initialSettings: { mode: 'open-auction', rosterSize: 5, seriesLength: 3 } });
  if (playStyle === 'local') while (room.managers.length < seats) assert.ok(!rm.addLocalManager(room, 's0', `GM${room.managers.length}`)?.error);
  else for (let i = 1; i < seats; i++) rm.joinRoom({ code: room.code, socketId: `s${i}`, name: `GM${i}` });
  room.managers.forEach((m, i) => {
    m.roster = createEmptyRoster(5, 'standard');
    m.roster.forEach((slot, k) => { slot.pick = { player: pool[i + k * seats], price: 1 }; });
  });
  room.matchId = `match-${Math.random()}`;
  rm.enterShowdownPhase(room);
  return room;
}
const view = (room, socket = 's0') => rm.getPublicRoomState(room, socket).showdownPlayback;
const press = (room, socket) => rm.voteSeasonContinue(room, socket, { matchId: room.matchId, stage: room.showdownPlayback.stage });
const skipSeason = (room, seats) => { for (let i = 0; i < seats; i++) assert.ok(press(room, `s${i}`).ok); };

{
  const room = season(4);
  let v = view(room);
  assert.equal(v.stage, 'season');
  assert.equal(v.season.games.length, 6);
  const final = room.simulation.standings;
  const leak = JSON.stringify({ ...rm.getPublicRoomState(room, 's0'), managers: null });
  assert.ok(!leak.includes('championId') && v.season.finalists === null && v.teamA.id === '', 'No spoilers before the games are in');
  assert.ok(v.season.games.every((g) => g.scoreA === undefined));
  assert.deepEqual(v.season.standings.map((t) => t.wins + t.losses), [0, 0, 0, 0]);
  await wait(250);
  v = view(room);
  assert.equal(v.stage, 'standings', 'The season plays out by itself');
  assert.deepEqual(v.season.standings.map(({ id, wins, losses }) => [id, wins, losses]), final.map(({ id, wins, losses }) => [id, wins, losses]));
  assert.deepEqual(v.season.finalists.map((f) => f.id), final.slice(0, 2).map((t) => t.id));
  assert.ok(v.season.finalists.every((f) => f.leader.pts > 0));
  assert.ok(press(room, 's0').ok && press(room, 's1').ok && press(room, 's2').ok);
  assert.equal(view(room).stage, 'standings', 'Three of four is not everyone');
  assert.deepEqual(view(room).season.waitingOn, [room.managers[3].id]);
  assert.ok(press(room, 'stranger').error, 'Spectators cannot continue for the players');
  assert.ok(press(room, 's3').ok);
  assert.equal(view(room).stage, 'tip', 'Everyone pressed Continue, so the Finals start');
  assert.ok(rm.voteSeasonContinue(room, 's0', { matchId: room.matchId, stage: 'standings' }).error);
  assert.equal(view(room).season, undefined);
  rm.clearTimers(room);
}
{
  const room = season(3);
  skipSeason(room, 3);
  assert.equal(view(room).stage, 'standings', 'Everyone can skip to the results');
  assert.equal(view(room).season.waitingOn.length, 3, 'Skipping does not count as continuing');
  press(room, 's0');
  await wait(360);
  assert.equal(view(room).season, undefined, 'An idle player cannot hold everyone up');
  rm.clearTimers(room);
}
{
  const room = season(3);
  skipSeason(room, 3);
  press(room, 's0');
  press(room, 's1');
  rm.handleDisconnect('s2');
  assert.equal(view(room).stage, 'standings', 'A page reload does not count as leaving');
  room.managers[2].disconnectedAt = Date.now() - 20_000;
  rm.checkSeasonVotes(room);
  assert.equal(view(room).stage, 'tip', 'Someone who left is no longer waited for');
  rm.clearTimers(room);
}
{
  const room = season(3, 'local');
  assert.ok(press(room, 's0').ok);
  assert.equal(view(room).stage, 'standings');
  await wait(360);
  assert.equal(view(room).stage, 'standings', 'One shared screen has no countdown');
  assert.ok(press(room, 's0').ok);
  assert.equal(view(room).stage, 'tip', 'One press covers everyone on a shared screen');
  rm.clearTimers(room);
}
{
  const room = season(2);
  assert.equal(view(room).stage, 'tip', 'Two managers go straight to their series');
  rm.clearTimers(room);
}
console.log('Regular season and Finals checks passed.');
process.exit(0);
