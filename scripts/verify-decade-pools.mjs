// Decade drafts must deal each player as they were in that decade (a 2010s Towns is a Timberwolf).
import assert from 'node:assert/strict';
import { PLAYERS, DECADE_POOLS, applyDecadeProfile, buildSalaryCapBoard, getPoolPlayers, getTeamInfo, inDecadePool } from '../shared/players.js';
import { DECADE_PROFILES } from '../shared/decadeProfiles.js';
import { RoomManager } from '../server/roomManager.js';

const before = JSON.stringify(PLAYERS);
const seasonOf = (p) => Number(p.seasonLabel.slice(0, 4)) + 1;

for (const [preset, decade] of Object.entries(DECADE_POOLS)) {
  const tagged = PLAYERS.filter((p) => p.eras.includes(decade.era));
  for (const seasonVariantsEnabled of [false, true]) {
    for (const p of getPoolPlayers(preset, { seasonVariantsEnabled })) {
      assert(p.seasonLabel, `${preset}: ${p.id} has no season. Run scripts/build-decade-profiles.mjs`);
      assert(inDecadePool(seasonOf(p), decade), `${preset}: ${p.id} is from ${p.seasonLabel}`);
      assert(p.jersey && p.teamName && getTeamInfo(p.team).name !== p.team, `${preset}: ${p.id} is missing team details`);
      assert([p.ovr, ...Object.values(p.ratings), p.stats.ppg, p.stats.rpg, p.stats.apg].every(Number.isFinite), `${preset}: ${p.id} has a bad number`);
    }
    for (const perTier of [5, 12]) {
      const board = buildSalaryCapBoard(preset, perTier, { seasonVariantsEnabled }).flatMap((tier) => tier.players);
      assert.equal(board.length, perTier * 5);
      assert(board.every((p) => inDecadePool(seasonOf(p), decade)), `${preset} cap board has a player from outside the decade`);
    }
  }
  assert.equal(Object.keys(DECADE_PROFILES[preset]).length, tagged.length);
}

const find = (preset, id) => getPoolPlayers(preset).find((p) => p.id === id);
const towns = find('2010s', 'karl-anthony-towns');
assert.deepEqual([towns.team, towns.teamName, towns.jersey, towns.stats.rings], ['MIN', 'Timberwolves', '32', 0]);
assert.equal(find('all-time', 'karl-anthony-towns').team, 'NYK');
assert.equal(find('current', 'karl-anthony-towns').team, 'NYK');
assert.equal(find('2000s', 'lebron-james').team, 'CLE');
assert.equal(find('2000s', 'kobe-bryant').jersey, '8');
assert(find('2000s', 'michael-jordan').ovr < 92, 'Wizards Jordan must not keep his Bulls rating');
assert.equal(applyDecadeProfile({ id: 'nobody' }, '2010s'), null);

// A human auctioneer in a 2010s room sees and sends the same version.
const manager = new RoomManager(() => {});
const room = { phase: 'drafting', hostSocketId: 'h', auction: { status: 'awaiting-host' }, draftedIds: new Set(), draftedBaseKeys: new Set(), poolPlayers: getPoolPlayers('2010s') };
let sent;
manager.startNextAuctionRound = (_room, player) => { sent = player; };
manager.putCustomPlayerOnBlock(room, 'h', { playerId: 'karl-anthony-towns' });
assert.equal(sent?.team, 'MIN');
assert(manager.drawNextDeckPlayer({ ...room, deck: [] }).seasonLabel, 'An empty deck must refill from the decade pool');

assert.equal(JSON.stringify(PLAYERS), before, 'Shared player cards were changed, which would alter the daily games');
console.log('Decade pools verified.');
