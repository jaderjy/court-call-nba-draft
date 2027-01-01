// #1 Option, #2 Option and Main Stopper in the live drafts.
import assert from 'node:assert/strict';
import { PLAYERS } from '../shared/players.js';
import { simulateShowdown } from '../shared/gameEngine.js';
import { assignRole, optionCost, resolveRoles, roleCandidates, rolePlan, shadowMatchup } from '../shared/teamRoles.js';
import { RoomManager } from '../server/roomManager.js';

const p = (id, ppg, defense, height, extra = {}) => ({ id, name: id, ovr: 90, stats: { ppg, height }, ratings: { defense }, ...extra });
const five = [p('a', 30, 80, `6'6"`), p('b', 25, 75, `6'3"`), p('c', 18, 95, `6'8"`), p('d', 12, 85, `6'10"`), p('e', 9, 70, `7'0"`)];

// Automatic picks, legal picks and swaps
assert.deepEqual(resolveRoles(five), { primaryId: 'a', secondaryId: 'b', stopperId: 'c' });
assert.deepEqual(resolveRoles(five, { primaryId: 'gone', secondaryId: 'a', stopperId: 'd' }), { primaryId: 'b', secondaryId: 'a', stopperId: 'd' });
assert.deepEqual(assignRole(resolveRoles(five), 'primary', 'b'), { primaryId: 'b', secondaryId: 'a', stopperId: 'c' });
assert.equal(resolveRoles(five, { primaryId: 'a', secondaryId: 'a' }).secondaryId, 'b', 'one player never holds both Option jobs');
const roster = five.map((player, i) => ({ isBench: i > 2, minutes: [30, 30, 0, 24, 23][i], pick: { player } }));
assert.deepEqual(roleCandidates(roster).map((x) => x.id), ['a', 'b', 'd'], 'starters who play and bench players with 24+ minutes');
assert.deepEqual(roleCandidates(roster, { minutesEnabled: false }).map((x) => x.id), ['a', 'b'], 'no bench players when minutes are off');

// Costs
const auto = resolveRoles(five);
assert.equal(optionCost(five, auto), 0);
assert.ok(optionCost(five, { ...auto, primaryId: 'e' }) >= 2 && optionCost(five, { primaryId: 'e', secondaryId: 'd' }) <= 3);

// Height rule
const other = [p('star', 30, 80, `6'0"`), p('two', 20, 80, `6'9"`), p('three', 15, 80, `6'5"`), p('four', 9, 80, `7'0"`)];
const oppRoles = resolveRoles(other);
const size = (height) => shadowMatchup(p('s', 5, 95, height), other, oppRoles);
assert.deepEqual(size(`6'4"`), { targetId: 'star', strength: 1, redirected: false });
assert.deepEqual(size(`6'6"`), { targetId: 'star', strength: 0.5, redirected: false });
assert.deepEqual(size(`6'8"`), { targetId: 'two', strength: 1, redirected: true });

// One player doing two jobs is worth less than a dedicated stopper, but still worth something
const plan = (roles) => rolePlan(five, roles, [p('x', 30, 80, `6'7"`), ...five.slice(1)], { primaryId: 'x', secondaryId: 'b' }, () => true).points;
const twoWay = plan({ ...auto, stopperId: 'a' });
assert.ok(twoWay > 0 && twoWay < plan(auto));

// Real games: a bad #1 Option costs two to three points
const byId = new Map(PLAYERS.map((x) => [x.id, x]));
const team = (id, ids, roles) => ({ id, name: id, gameplan: 'balanced', roles, closingSlots: [0, 1, 2, 3, 4], roster: ids.map((pid, i) => ({ slotIndex: i, slotType: ['PG', 'SG', 'SF', 'PF', 'C'][i], isBench: false, pick: { player: byId.get(pid) } })) });
const pool = PLAYERS.filter((x) => x.ovr >= 84 && x.ovr <= 90);
const pick = (pos, skip) => pool.find((x) => x.primaryPos === pos && !skip.includes(x.id)).id;
const A = []; const B = [];
for (const pos of ['PG', 'SG', 'SF', 'PF', 'C']) { A.push(pick(pos, [...A, ...B])); B.push(pick(pos, [...A, ...B])); }
const margin = (roles) => {
  let sum = 0; let games = 0;
  for (let i = 0; i < 500; i += 1) for (const g of simulateShowdown([team('A', A, roles), team('B', B)], true, 7).series.games) { sum += g.scoreA - g.scoreB; games += 1; }
  return sum / games;
};
const players = A.map((id) => byId.get(id));
const worst = [...players].sort((x, y) => x.stats.ppg - y.stats.ppg)[0].id;
const drop = margin(null) - margin({ primaryId: worst });
console.log(`worst #1 Option: measured -${drop.toFixed(1)} points a game`);
assert.ok(drop > 1 && drop < 5, 'the #1 Option choice must matter without deciding the game');

// Rooms: who can set roles, the setup timer, and trades extending it
const rm = new RoomManager(() => {}, { prepSetupMs: 300 });
const seat = (id, ids, over = {}) => ({ ...rm.makeManager?.({}) , ...team(id, ids), socketId: `s-${id}`, connected: true, isBot: false, isHostOnly: false, prepReady: false, ...over });
const room = { code: 'TEST', phase: 'prep', playStyle: 'online', hostSocketId: 's-A', managers: [seat('A', A), seat('B', B)], settings: { mode: 'open-auction' }, timers: {}, feed: [] };
rm.emit = () => {}; rm.addFeed = () => {};
assert.equal(rm.setRole(room, 's-B', { managerId: 'A', role: 'primary', playerId: A[1] }).ok, undefined, 'only your own team');
assert.ok(rm.setRole(room, 's-A', { managerId: 'A', role: 'stopper', playerId: A[1] }).ok);
assert.equal(room.managers[0].roles.stopperId, A[1]);
assert.ok(rm.setRole(room, 's-A', { managerId: 'A', role: 'primary', playerId: 'nobody' }).error);

rm.getRoom = () => room; let tipped = 0; rm.enterShowdownPhase = () => { tipped += 1; };
room.prepLatestAt = Date.now() + 900; rm.schedulePrepDeadline(room, 100); rm.allowTradeTime(room);
assert.ok(room.prepDeadlineAt - Date.now() > 200, 'a trade offer adds time');
await new Promise((r) => setTimeout(r, 400));
assert.equal(tipped, 1); assert.ok(room.managers.every((m) => m.prepReady));
console.log('verify-team-roles: PASS');
process.exit(0);
