// Every draft card and sim profile must point at the right real player, and rings must match title rosters.
// Usage: node scripts/verify-player-ids.mjs
import assert from 'node:assert/strict';
import { ALL_PLAYERS_RAW } from '../shared/allPlayers.js';
import { PLAYERS, SEASON_VARIANT_PLAYERS } from '../shared/players.js';
import { COMPILED_SIM_PROFILES_BY_NBA_ID, getSimProfile, SLUG_TO_NBA_ID } from '../shared/simProfiles.js';

const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '');
const directory = new Map(ALL_PLAYERS_RAW.map((row) => [Number(row[0]), row[1]]));
// Cards that use a different name from the NBA directory on purpose
const ALIASES = { 'Jimmy Butler': 'Jimmy Butler III', 'Penny Hardaway': 'Anfernee Hardaway', 'Bobby Portis': 'Bobby Portis Jr.' };

for (const p of [...PLAYERS, ...SEASON_VARIANT_PLAYERS]) {
  const found = directory.get(Number(p.nbaId));
  assert.equal(norm(found || ''), norm(ALIASES[p.name] || p.name), `${p.name} (${p.id}) uses nbaId ${p.nbaId}, which is ${found || 'nobody'}`);
  if (SLUG_TO_NBA_ID[p.id]) assert.equal(SLUG_TO_NBA_ID[p.id], Number(p.nbaId), `${p.id} maps to another player's profile`);
}

const owners = new Map();
for (const [nbaId, prof] of COMPILED_SIM_PROFILES_BY_NBA_ID) {
  assert(!owners.has(prof.brefId), `${directory.get(nbaId)} and ${directory.get(owners.get(prof.brefId))} share one stat profile`);
  owners.set(prof.brefId, nbaId);
}

const ringsOf = (name) => COMPILED_SIM_PROFILES_BY_NBA_ID.get(ALL_PLAYERS_RAW.find((row) => row[1] === name)[0]).rings;
for (const [name, count] of Object.entries({ 'Ron Harper': 5, 'James Posey': 2, 'Robert Horry': 7, 'Bill Russell': 11, 'Joe Dumars': 2, 'Charles Barkley': 0 })) {
  assert.equal(ringsOf(name), count, `${name} should have ${count} rings`);
}
for (const p of PLAYERS) {
  const prof = getSimProfile(p.id);
  if (prof && prof.rings !== p.stats.rings) assert.fail(`${p.name}: card shows ${p.stats.rings} rings, profile has ${prof.rings}`);
}
console.log('PLAYER IDS AND RINGS VERIFIED');
