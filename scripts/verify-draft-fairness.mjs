// Empty roster spots must not be a shortcut to a strong team, and leaving a draft must be visible to the room.
import assert from 'node:assert/strict';
import { LEFTOVER_MAX_OVR, RoomManager } from '../server/roomManager.js';
import { computeDraftAwards, computeDraftReview } from '../shared/gameEngine.js';
import { PLAYERS } from '../shared/players.js';

const rooms = new RoomManager(() => {});
const newRoom = (id, settings = {}) => {
  const room = rooms.createRoom({ hostSocketId: id, hostName: 'Host', playStyle: 'online', initialSettings: { mode: 'open-auction', ...settings } });
  rooms.addBot(room, id);
  const started = rooms.startDraft(room, id);
  assert.ok(!started?.error, started?.error);
  return room;
};

// Free players are bench players, never repeats, for every player pool
for (const poolPreset of ['all-time', 'current', 'legends-90s', '2000s', '2010s', 'chaos', 'international']) {
  const room = newRoom(`pool-${poolPreset}`, { poolPreset });
  const inDeck = new Set(room.deck.map((p) => p.id));
  const seen = new Set();
  for (let i = 0; i < 10; i++) {
    const player = rooms.drawLeftoverPlayer(room, room.managers[i % 2]);
    assert.ok(player.ovr <= LEFTOVER_MAX_OVR, `${poolPreset}: ${player.name} is ${player.ovr}`);
    assert.ok(!seen.has(player.id), `${poolPreset}: ${player.name} dealt twice`);
    assert.ok(inDeck.has(player.id), `${poolPreset}: ${player.name} is not in this draft's pool`);
    seen.add(player.id);
  }
}
console.log('✓ Free players stay at bench level and inside the chosen player pool.');

// A free star is never the steal, and the awards agree with the review
const star = [...PLAYERS].sort((a, b) => b.ovr - a.ovr)[0];
const [good, poor] = [PLAYERS.find((p) => p.ovr === 92), PLAYERS.find((p) => p.ovr === 80)];
const pick = (player, pricePaid, source) => ({ slotType: 'PG', slotIndex: 0, pick: { player, pricePaid, source } });
const managers = [
  { id: 'a', name: 'A', roster: [pick(star, 0, 'leftover')] },
  { id: 'b', name: 'B', roster: [pick(good, 1, 'auction'), pick(poor, 12, 'auction')] },
];
const settings = { mode: 'open-auction', startingBudget: 20, rosterSize: 5 };
const review = computeDraftReview(managers, settings);
const awards = computeDraftAwards(managers, true, true, 'open-auction', settings);
assert.equal(review.bestSteal?.playerName, good.name);
assert.equal(awards.find((a) => a.id === 'steal')?.playerName, review.bestSteal.playerName);
assert.equal(awards.find((a) => a.id === 'overpay')?.playerName, review.worstOverpay.playerName);
console.log('✓ Free players are never steals, and the awards match the draft review.');

// Leaving and coming back show in the draft log
const room = newRoom('leaver');
const host = room.managers[0];
rooms.leaveRoom(room.code, 'leaver');
const said = (text) => JSON.stringify(room.feed).includes(text);
assert.equal(host.connected, false);
assert.ok(said('Host left. The draft plays on without them until they return.'));
const back = rooms.joinRoom({ code: room.code, socketId: 'again', name: 'Host', clientToken: host.clientToken });
assert.ok(back.reconnected, back.error);
assert.ok(said('Host is back.'));
console.log('✓ The room is told when someone leaves a draft and when they return.');
process.exit(0);
