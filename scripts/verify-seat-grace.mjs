// A dropped player's seat must be taken over even when Node fires the grace timer 1ms early.
import assert from 'node:assert/strict';
import { RoomManager } from '../server/roomManager.js';

const rooms = new RoomManager(() => {});
const manager = { id: 'gone', connected: true };
const room = { code: 'TEST', playStyle: 'online', phase: 'drafting', feed: [], snake: {}, managers: [manager] };
rooms.getRoom = () => room;
let takenOver = false;
rooms.scheduleSnakeBotIfNeeded = () => { takenOver = rooms.hasAbsentSeat(room, manager); };

const { setTimeout: realSetTimeout } = globalThis;
const realNow = Date.now;
let fire;
let wait;
try {
  globalThis.setTimeout = (callback, ms) => { fire = callback; wait = ms; return { unref() {} }; };
  Date.now = () => 1_000_000;
  rooms.markDisconnected(room, manager);
  Date.now = () => 1_000_000 + wait - 1;
  fire();
} finally {
  globalThis.setTimeout = realSetTimeout;
  Date.now = realNow;
}
assert.ok(takenOver, 'The seat is taken over when the timer fires early');
console.log('✓ A dropped player\'s seat is taken over even if the timer fires early.');
process.exit(0);
