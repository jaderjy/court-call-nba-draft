// Verification suite for HoopDuel anti-spoiler room chat & reaction protection:
// - Option B playback-cursor gating (different game numbers, skip-to-final, and silent same-game play hold)
// - Case 1: Reaction gating & buffering
// - Case 2: Custom Host mute while hidden picks exist
// - Case 4: Spectator chat toggle & hidden/sealed guards + SPEC badge flag
// - Case 5: Sealed-Bid "Allow table talk before bid reveal" toggle
// - Case 3 & Case 6 intentionally untouched (allowed!)
// - Case 7: Secret gameplan feed neutrality
// - Case 8: Clear chat on startDraft/resetRoomToLobby, /match/ link blocking, no champion leak in runSimulation
// - Tampered cursor clamp during managed LiveShowdown

import assert from 'node:assert/strict';
import http from 'node:http';
import { Server } from 'socket.io';
import { io as ioClient } from 'socket.io-client';
import {
  FINAL_GAME_IDX,
  GAME_END_PLAY_IDX,
  classifySpoilerVisibility,
  clampShowdownCursor,
  compareShowdownCursors,
  containsMatchRecapLink,
  normalizeShowdownCursor,
} from '../shared/spoilerCursor.js';
import { RoomManager } from '../server/roomManager.js';

// 1. Unit tests for shared/spoilerCursor.js
{
  const g3p10 = normalizeShowdownCursor({ matchId: 'M1', stage: 'finals', gameIdx: 2, playIdx: 10 });
  const g3p42 = normalizeShowdownCursor({ matchId: 'M1', stage: 'finals', gameIdx: 2, playIdx: 42 });
  const g4p0 = normalizeShowdownCursor({ matchId: 'M1', stage: 'finals', gameIdx: 3, playIdx: 0 });
  const g4p5 = normalizeShowdownCursor({ matchId: 'M1', stage: 'finals', gameIdx: 3, playIdx: 5 });
  const fin = normalizeShowdownCursor({ matchId: 'M1', stage: 'final', gameIdx: 0, playIdx: 0 });
  assert.equal(fin.gameIdx, FINAL_GAME_IDX);
  assert.equal(fin.playIdx, GAME_END_PLAY_IDX);
  assert.equal(compareShowdownCursors(g3p10, g3p42), -1);
  assert.equal(compareShowdownCursors(g3p42, g4p0), -1);
  assert.equal(compareShowdownCursors(g4p5, fin), -1);
  assert.equal(compareShowdownCursors(fin, fin), 0);

  // Same game, ahead by play -> silent-hold (NO notice!)
  assert.equal(classifySpoilerVisibility(g3p42, g3p10, 'M1'), 'silent-hold');
  // Earlier or equal play -> visible
  assert.equal(classifySpoilerVisibility(g3p10, g3p42, 'M1'), 'visible');
  assert.equal(classifySpoilerVisibility(g3p10, g3p10, 'M1'), 'visible');
  // Later game or final -> hidden-later-game (quarantine count!)
  assert.equal(classifySpoilerVisibility(g4p5, g3p10, 'M1'), 'hidden-later-game');
  assert.equal(classifySpoilerVisibility(fin, g3p10, 'M1'), 'hidden-later-game');
  assert.equal(classifySpoilerVisibility(g4p5, g4p0, 'M1'), 'silent-hold');
  // Clamp spoofed final cursor to ceiling
  assert.deepEqual(clampShowdownCursor(fin, g3p10), g3p10);
  assert.equal(containsMatchRecapLink('Check https://hoopduel.app/match/ABC123 right now'), true);
  assert.equal(containsMatchRecapLink('that was a rematch'), false);
  console.log('1. shared/spoilerCursor.js unit tests PASSED');
}

// 2. RoomManager policy, Case 2/4/5/3/6/7/8 tests
{
  const rm = new RoomManager(() => {}, { managedShowdown: false });

  // Case 2: Custom Host muted while hidden picks exist in blind-clue
  const ch = rm.createRoom({ hostSocketId: 'h1', hostName: 'Host', playStyle: 'online', initialSettings: { mode: 'blind-clue', hostMode: 'custom-host' } });
  rm.joinRoom({ code: ch.code, socketId: 'p1', name: 'Alice' });
  rm.joinRoom({ code: ch.code, socketId: 'p2', name: 'Bob' });
  rm.startDraft(ch, 'h1');
  ch.auction = { status: 'open', roundNumber: 1, player: ch.poolPlayers[0], cluesShown: 1, highBid: 0, bidsHistory: [], timeLeft: 20, maxTime: 20 };
  assert.equal(rm.getChatPolicy(ch, 'h1').canChat, false);
  assert.equal(rm.getChatPolicy(ch, 'h1').canReact, false);
  assert.ok(rm.addChat(ch, 'Host', 'it is LeBron', { senderSocketId: 'h1' }).error);
  // Case 3 intentionally allowed for managers!
  assert.equal(rm.getChatPolicy(ch, 'p1').canChat, true);
  const c3 = rm.addChat(ch, 'Alice', 'pretty sure that is LeBron James', { senderSocketId: 'p1', senderManagerId: ch.managers[1].id });
  assert.equal(c3.message.text, 'pretty sure that is LeBron James');
  // Unlocks in prep
  ch.phase = 'prep';
  assert.equal(rm.getChatPolicy(ch, 'h1').canChat, true);
  assert.ok(rm.addChat(ch, 'Host', 'gl hf!', { senderSocketId: 'h1' }).message);
  // Clear on resetRoomToLobby
  rm.resetRoomToLobby(ch, { silent: true });
  assert.equal(ch.chat.length, 0);
  rm.clearTimers(ch);
  console.log('2. Case 2 (Custom Host) + Case 3 (allowed) + lobby clear PASSED');

  // Case 4: Spectator Chat default OFF, ON allows open-auction with isSpectator:true, blocks blind/sealed/revealing
  const sp = rm.createRoom({ hostSocketId: 'sh', hostName: 'Host', playStyle: 'online', initialSettings: { mode: 'open-auction' } });
  rm.joinRoom({ code: sp.code, socketId: 'sp1', name: 'Alice' });
  rm.startDraft(sp, 'sh');
  rm.joinRoom({ code: sp.code, socketId: 'spec1', name: 'Watcher' });
  assert.equal(rm.getChatPolicy(sp, 'spec1').canChat, false);
  assert.ok(rm.addChat(sp, 'Watcher', 'yo', { senderSocketId: 'spec1', isSpectator: true }).error);
  rm.clearTimers(sp);

  const spOn = rm.createRoom({ hostSocketId: 'sh2', hostName: 'Host', playStyle: 'online', initialSettings: { mode: 'open-auction' } });
  rm.updateSettings(spOn, 'sh2', { allowSpectatorChat: true });
  rm.joinRoom({ code: spOn.code, socketId: 'sp2', name: 'Alice' });
  rm.startDraft(spOn, 'sh2');
  rm.joinRoom({ code: spOn.code, socketId: 'spec2', name: 'Watcher' });
  assert.equal(rm.getChatPolicy(spOn, 'spec2').canChat, true);
  const specMsg = rm.addChat(spOn, 'Watcher', 'nice bid', { senderSocketId: 'spec2', isSpectator: true });
  assert.equal(specMsg.message.isSpectator, true);
  const pubState = rm.getPublicRoomState(spOn, 'sh2');
  assert.equal(pubState.chat.at(-1).isSpectator, true);
  // Still blocked in blind-clue / sealed-bid / revealing
  spOn.settings.mode = 'sealed-bid';
  assert.equal(rm.getChatPolicy(spOn, 'spec2').canChat, false);
  spOn.settings.mode = 'blind-clue';
  assert.equal(rm.getChatPolicy(spOn, 'spec2').canChat, false);
  spOn.phase = 'revealing';
  assert.equal(rm.getChatPolicy(spOn, 'spec2').canChat, false);
  rm.clearTimers(spOn);
  console.log('3. Case 4 (Spectator Chat toggle + hidden/sealed block + isSpectator) PASSED');

  // Case 5: Sealed-Bid table talk toggle (default OFF, caption setting)
  const sb = rm.createRoom({ hostSocketId: 'bh', hostName: 'Host', playStyle: 'online', initialSettings: { mode: 'sealed-bid' } });
  rm.joinRoom({ code: sb.code, socketId: 'bp', name: 'Alice' });
  assert.equal(sb.settings.allowSealedTableTalk, false);
  rm.startDraft(sb, 'bh');
  sb.auction.status = 'sealed-open';
  assert.equal(rm.getChatPolicy(sb, 'bh').canChat, false);
  assert.equal(rm.getChatPolicy(sb, 'bh').canReact, false);
  assert.ok(rm.addChat(sb, 'Host', 'bidding $1', { senderSocketId: 'bh' }).error);
  // Unlocks on sealed-revealed
  sb.auction.status = 'sealed-revealed';
  assert.equal(rm.getChatPolicy(sb, 'bh').canChat, true);
  rm.clearTimers(sb);

  // Toggle ON in lobby allows chat during sealed-open
  const sbOn = rm.createRoom({ hostSocketId: 'bh2', hostName: 'Host', playStyle: 'online', initialSettings: { mode: 'sealed-bid' } });
  rm.updateSettings(sbOn, 'bh2', { allowSealedTableTalk: true });
  assert.equal(sbOn.settings.allowSealedTableTalk, true);
  rm.joinRoom({ code: sbOn.code, socketId: 'bp2', name: 'Alice' });
  rm.startDraft(sbOn, 'bh2');
  sbOn.auction.status = 'sealed-open';
  assert.equal(rm.getChatPolicy(sbOn, 'bh2').canChat, true);
  assert.ok(rm.addChat(sbOn, 'Host', 'table talk!', { senderSocketId: 'bh2' }).message);
  rm.clearTimers(sbOn);
  console.log('4. Case 5 (Sealed-Bid table talk toggle) PASSED');

  // Case 6: salary-cap & deep-cut-duel intentionally left open for managers
  const sc = rm.createRoom({ hostSocketId: 'ch1', hostName: 'Host', playStyle: 'online', initialSettings: { mode: 'salary-cap' } });
  rm.joinRoom({ code: sc.code, socketId: 'cp1', name: 'Alice' });
  rm.startDraft(sc, 'ch1');
  sc.managers[0].capLocked = true;
  assert.equal(rm.getChatPolicy(sc, 'ch1').canChat, true);
  rm.clearTimers(sc);

  const dc = rm.createRoom({ hostSocketId: 'dh1', hostName: 'Host', playStyle: 'online', initialSettings: { mode: 'deep-cut-duel' } });
  rm.joinRoom({ code: dc.code, socketId: 'dp1', name: 'Alice' });
  dc.phase = 'drafting';
  dc.deepCut = { status: 'playing' };
  assert.equal(rm.getChatPolicy(dc, 'dh1').canChat, true);
  rm.clearTimers(dc);
  console.log('5. Case 6 (Salary Cap & Deep Cut Duel untouched) PASSED');

  // Case 7 & Case 8: Gameplan feed neutrality, runSimulation feed neutrality, chat cleared on startDraft, /match/ blocked
  const sd = rm.createRoom({ hostSocketId: 'sdh', hostName: 'Host', playStyle: 'online', initialSettings: { mode: 'open-auction', seriesLength: 7 } });
  rm.joinRoom({ code: sd.code, socketId: 'sdp', name: 'Alice' });
  rm.addChat(sd, 'Host', 'old match gg', { senderSocketId: 'sdh' });
  rm.startDraft(sd, 'sdh');
  assert.equal(sd.chat.length, 0, 'startDraft must clear stale chat');
  // Seed rosters and enter unmanaged showdown
  for (const m of sd.managers) {
    for (let i = 0; i < m.roster.length; i++) {
      const p = sd.poolPlayers.find((x) => !sd.draftedIds.has(x.id));
      sd.draftedIds.add(p.id);
      m.roster[i].pick = { pickId: `pk_${p.id}`, player: p, pricePaid: 1, revealed: true, clueShown: '', source: 'auction' };
    }
  }
  rm.enterShowdownPhase(sd);
  assert.equal(sd.phase, 'showdown');
  rm.setGameplan(sd, 'sdh', { managerId: sd.managers[0].id, gameplan: 'lockdown' });
  assert.equal(sd.feed[0].text.toLowerCase().includes('lockdown'), false, 'Feed must not leak gameplan label');
  rm.runSimulation(sd, 7, 'sdh');
  assert.equal(sd.feed[0].text.toLowerCase().includes('champion:'), false, 'runSimulation feed must not leak champion');
  // /match/ link blocked while not everyone is at final
  rm.updateViewerCursor(sd, 'sdh', { matchId: sd.matchId, stage: 'final' });
  rm.updateViewerCursor(sd, 'sdp', { matchId: sd.matchId, stage: 'finals', gameIdx: 2, playIdx: 10 });
  assert.ok(rm.addChat(sd, 'Host', 'see /match/M123456', { senderSocketId: 'sdh', cursor: { stage: 'final' } }).error);
  rm.updateViewerCursor(sd, 'sdp', { matchId: sd.matchId, stage: 'final' });
  assert.ok(rm.addChat(sd, 'Host', 'see /match/M123456', { senderSocketId: 'sdh', cursor: { stage: 'final' } }).message);
  rm.clearTimers(sd);
  console.log('6. Case 7 & Case 8 (feed neutrality, chat reset, /match/ link guard) PASSED');

  // Tampered cursor clamp in managed LiveShowdown
  const mg = new RoomManager(() => {}, { managedShowdown: true, highlightMs: 60000, coachingMs: 60000 });
  const mRoom = mg.createRoom({ hostSocketId: 'mh', hostName: 'Host', playStyle: 'online', initialSettings: { mode: 'open-auction', seriesLength: 7 } });
  mg.joinRoom({ code: mRoom.code, socketId: 'mp', name: 'Alice' });
  mg.startDraft(mRoom, 'mh');
  for (const m of mRoom.managers) {
    for (let i = 0; i < m.roster.length; i++) {
      const p = mRoom.poolPlayers.find((x) => !mRoom.draftedIds.has(x.id));
      mRoom.draftedIds.add(p.id);
      m.roster[i].pick = { pickId: `pk_${p.id}`, player: p, pricePaid: 1, revealed: true, clueShown: '', source: 'auction' };
    }
  }
  mg.enterShowdownPhase(mRoom);
  mg.updateViewerCursor(mRoom, 'mp', { matchId: mRoom.matchId, stage: 'final' });
  const eff = mg.getEffectiveViewerCursor(mRoom, 'mp');
  assert.notEqual(eff.stage, 'final', 'Spoofed final cursor must be clamped during live managed showdown');
  assert.equal(eff.gameIdx, 0);
  mg.clearTimers(mRoom);
  console.log('7. Managed LiveShowdown cursor clamp PASSED');
}

// 3. Live Socket.IO E2E tests for Option B (game-number quarantine + silent same-game play hold + reaction gating)
{
  const server = http.createServer();
  const io = new Server(server, { cors: { origin: '*' } });
  const rm = new RoomManager((room) => {
    const socketsInRoom = io.sockets.adapter.rooms.get(room.code);
    if (!socketsInRoom) return;
    for (const sid of socketsInRoom) {
      const s = io.sockets.sockets.get(sid);
      if (s) {
        s.emit('room:state', rm.getPublicRoomState(room, sid));
        for (const rx of rm.drainUnlockedReactions(room, sid)) {
          s.emit('room:reaction', rx);
        }
      }
    }
  }, { managedShowdown: false });

  io.on('connection', (socket) => {
    let activeCode = null;
    socket.on('room:create', (p, cb) => {
      const room = rm.createRoom({ hostSocketId: socket.id, hostName: p.name, playStyle: 'online', initialSettings: p.settings });
      activeCode = room.code;
      socket.join(room.code);
      cb({ ok: true, code: room.code, state: rm.getPublicRoomState(room, socket.id) });
    });
    socket.on('room:join', (p, cb) => {
      const res = rm.joinRoom({ code: p.code, socketId: socket.id, name: p.name });
      activeCode = res.room.code;
      socket.join(activeCode);
      cb({ ok: true, code: activeCode, state: rm.getPublicRoomState(res.room, socket.id) });
    });
    socket.on('showdown:cursor', (cursor) => {
      const room = rm.getRoom(activeCode);
      if (!room || room.phase !== 'showdown') return;
      const res = rm.updateViewerCursor(room, socket.id, cursor);
      if (res.unlockedChat) socket.emit('room:state', rm.getPublicRoomState(room, socket.id));
      for (const rx of res.unlockedReactions) socket.emit('room:reaction', rx);
    });
    socket.on('room:chat', ({ text, cursor } = {}, cb) => {
      const room = rm.getRoom(activeCode);
      const mgr = room.managers.find((m) => m.socketId === socket.id);
      const res = rm.addChat(room, mgr?.name || 'Guest', text, { senderSocketId: socket.id, senderManagerId: mgr?.id || null, cursor });
      if (res?.error) return cb({ ok: false, error: res.error });
      rm.emit(room);
      cb({ ok: true, message: res.message, hiddenFromLaterViewers: Boolean(res.hiddenFromLaterViewers) });
    });
    socket.on('room:reaction', ({ emoji, cursor } = {}) => {
      const room = rm.getRoom(activeCode);
      const policy = rm.getChatPolicy(room, socket.id);
      if (!policy.canReact) return;
      const rxCursor = normalizeShowdownCursor(cursor, room.matchId) || rm.getEffectiveViewerCursor(room, socket.id);
      if (rxCursor) room.viewerCursors.set(socket.id, rxCursor);
      const rxPayload = { id: `rx_${Date.now()}_${Math.random()}`, emoji, senderName: 'B', cursor: rxCursor, phase: room.phase, matchId: room.matchId, x: 50 };
      for (const sid of io.sockets.adapter.rooms.get(room.code) || []) {
        const ts = io.sockets.sockets.get(sid);
        if (!ts) continue;
        if (sid === socket.id || classifySpoilerVisibility(rxCursor, rm.getEffectiveViewerCursor(room, sid), room.matchId) === 'visible') {
          ts.emit('room:reaction', rxPayload);
        } else {
          rm.queueHeldReaction(room, sid, rxPayload);
        }
      }
    });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const a = ioClient(`http://127.0.0.1:${port}`);
  const b = ioClient(`http://127.0.0.1:${port}`);
  await Promise.all([
    new Promise((r) => a.once('connect', r)),
    new Promise((r) => b.once('connect', r)),
  ]);

  let aState = null;
  const aReactions = [];
  a.on('room:state', (s) => { aState = s; });
  a.on('room:reaction', (rx) => { aReactions.push(rx); });

  const emitAck = (sock, ev, payload) => new Promise((r) => sock.emit(ev, payload, r));
  const wait = (ms = 40) => new Promise((r) => setTimeout(r, ms));

  const created = await emitAck(a, 'room:create', { name: 'Alice', settings: { mode: 'open-auction', seriesLength: 7 } });
  await emitAck(b, 'room:join', { code: created.code, name: 'Bob' });
  const room = rm.getRoom(created.code);
  rm.startDraft(room, a.id);
  for (const m of room.managers) {
    for (let i = 0; i < m.roster.length; i++) {
      const p = room.poolPlayers.find((x) => !room.draftedIds.has(x.id));
      room.draftedIds.add(p.id);
      m.roster[i].pick = { pickId: `pk_${p.id}`, player: p, pricePaid: 1, revealed: true, clueShown: '', source: 'auction' };
    }
  }
  rm.enterShowdownPhase(room);
  const matchId = room.matchId;

  // Player A on Game 3 Play 10; Player B skips to Final and says "gg" + 👑
  a.emit('showdown:cursor', { matchId, stage: 'finals', gameIdx: 2, playIdx: 10 });
  b.emit('showdown:cursor', { matchId, stage: 'final', gameIdx: 999, playIdx: 999999 });
  await wait();
  const ggRes = await emitAck(b, 'room:chat', { text: 'gg', cursor: { matchId, stage: 'final' } });
  assert.equal(ggRes.ok, true);
  assert.equal(ggRes.hiddenFromLaterViewers, true, 'Skip-to-final msg must inform sender it is hidden from earlier-game viewer');
  b.emit('room:reaction', { emoji: '👑', cursor: { matchId, stage: 'final' } });
  await wait();
  assert.equal(aState.chat.some((m) => m.text === 'gg'), false, 'Player A must NOT see gg at Game 3');
  assert.equal(aState.hiddenLaterChatCount, 1, 'Player A must see quarantine count = 1 for Final gg');
  assert.equal(aReactions.length, 0, 'Player A must NOT receive crown reaction at Game 3');

  // Same game, faster speed: Player B sends msg at Game 3 Play 42 + 🔥 while Player A is at Game 3 Play 10
  const speedRes = await emitAck(b, 'room:chat', { text: 'WHAT A DUNK', cursor: { matchId, stage: 'finals', gameIdx: 2, playIdx: 42 } });
  assert.equal(speedRes.ok, true);
  assert.equal(speedRes.hiddenFromLaterViewers, false, 'Same-game speed hold MUST be silent for sender');
  b.emit('room:reaction', { emoji: '🔥', cursor: { matchId, stage: 'finals', gameIdx: 2, playIdx: 42 } });
  await wait();
  assert.equal(aState.chat.some((m) => m.text === 'WHAT A DUNK'), false, 'Player A must NOT see Play 42 msg at Play 10');
  assert.equal(aState.hiddenLaterChatCount, 1, 'Same-game speed hold MUST NOT increment hiddenLaterChatCount');
  assert.equal(aReactions.length, 0, 'Player A must NOT receive Play 42 reaction at Play 10');

  // Player A catches up to Game 3 Play 42 -> silently unlocks "WHAT A DUNK" + 🔥 (still hiding Final "gg" + 👑)
  a.emit('showdown:cursor', { matchId, stage: 'finals', gameIdx: 2, playIdx: 42 });
  await wait();
  assert.equal(aState.chat.some((m) => m.text === 'WHAT A DUNK'), true, 'Play 42 msg must unlock when Player A reaches Play 42');
  assert.equal(aState.chat.some((m) => m.text === 'gg'), false, 'Final gg must remain hidden at Game 3 Play 42');
  assert.equal(aState.hiddenLaterChatCount, 1);
  assert.equal(aReactions.length, 1);
  assert.equal(aReactions[0].emoji, '🔥');

  // Game 4 Play 5 message transitions from hidden-later-game -> silent-hold -> visible
  const g4Res = await emitAck(b, 'room:chat', { text: 'game 4 opener', cursor: { matchId, stage: 'finals', gameIdx: 3, playIdx: 5 } });
  assert.equal(g4Res.hiddenFromLaterViewers, true);
  await wait();
  assert.equal(aState.hiddenLaterChatCount, 2);
  a.emit('showdown:cursor', { matchId, stage: 'finals', gameIdx: 3, playIdx: 0 });
  await wait();
  assert.equal(aState.chat.some((m) => m.text === 'game 4 opener'), false);
  assert.equal(aState.hiddenLaterChatCount, 1, 'Once in Game 4 Play 0, Game 4 Play 5 becomes silent-hold');
  a.emit('showdown:cursor', { matchId, stage: 'finals', gameIdx: 3, playIdx: 5 });
  await wait();
  assert.equal(aState.chat.some((m) => m.text === 'game 4 opener'), true);

  // Player A reaches Final -> unlocks "gg" + 👑 and clears quarantine count
  a.emit('showdown:cursor', { matchId, stage: 'final', gameIdx: 999, playIdx: 999999 });
  await wait();
  assert.equal(aState.chat.some((m) => m.text === 'gg'), true);
  assert.equal(aState.hiddenLaterChatCount, 0);
  assert.equal(aReactions.some((r) => r.emoji === '👑'), true);

  rm.clearTimers(room);
  a.close();
  b.close();
  await new Promise((r) => server.close(r));
  console.log('8. Socket.IO E2E Option B (game-number + silent play-index + reactions) PASSED');
}

console.log('ALL CHAT SPOILER VERIFICATION CHECKS PASSED!');
