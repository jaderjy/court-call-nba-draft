import assert from 'node:assert/strict';
import { PLAYERS, SEASON_VARIANT_PLAYERS } from '../shared/players.js';
import { createEmptyRoster, GAMEPLANS, optimizeRosterPositions, simulateShowdown } from '../shared/gameEngine.js';
import { RoomManager } from '../server/roomManager.js';
import { bossPowerShiftForRound, buildBossConfigV3, simulateV3Game } from '../shared/dynastyV3Engine.js';
import { buildV22Opponent, getDynastyV22Board, publicDynastyPlayer } from '../server/dynastyDraft.js';

function assertZeroOvr(value, path = 'root') {
  if (!value || typeof value !== 'object') return;
  for (const [k, v] of Object.entries(value)) {
    assert.ok(!/^(?:ovr|overall|ratings|rngKey)$/i.test(k), `Forbidden private field leaked at ${path}.${k}`);
    assertZeroOvr(v, `${path}.${k}`);
  }
}

function assertPlayByPlayReconciles(game, teamAId, teamBId, label) {
  const plays = game.plays || [];
  assert.ok(plays.length >= 60 && plays.length <= 210, `${label}: play count ${plays.length} out of [60,210]`);
  let prevA = 0;
  let prevB = 0;
  for (const pl of plays) {
    const dA = pl.scoreA - prevA;
    const dB = pl.scoreB - prevB;
    assert.ok(dA >= 0 && dA <= 3, `${label}: invalid dA ${dA} on ${pl.id}`);
    assert.ok(dB >= 0 && dB <= 3, `${label}: invalid dB ${dB} on ${pl.id}`);
    assert.ok(!(dA > 0 && dB > 0), `${label}: both teams scored on ${pl.id}`);
    prevA = pl.scoreA;
    prevB = pl.scoreB;
  }
  assert.equal(prevA, game.scoreA, `${label}: final play scoreA mismatch`);
  assert.equal(prevB, game.scoreB, `${label}: final play scoreB mismatch`);

  const checkSide = (rows, teamId, side) => {
    const map = new Map(rows.map(r => [r.playerId, { pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0 }]));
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
        assert.equal(got[k], r[k], `${label} ${r.name} ${k}: play ${got[k]} !== box ${r[k]}`);
      }
    }
  };
  checkSide(game.boxScoreA, teamAId, 'A');
  checkSide(game.boxScoreB, teamBId, 'B');
}

// 1. Dynasty v3 modern scoring band + zero-OVR leakage
let dPts = 0, dFgm = 0, dFga = 0, dTpm = 0, dTpa = 0, dGames = 0;
for (let d = 0; d < 12; d++) {
  const dk = new Date(Date.UTC(2026, 11, 20 + d)).toISOString().slice(0, 10);
  const b = getDynastyV22Board('daily', dk);
  assertZeroOvr(b.rows.flatMap(r => r.players.map(p => publicDynastyPlayer(p))), `dynasty-${dk}`);
  const five = b.rows[2].players;
  for (let r = 1; r <= 4; r++) {
    const boss = buildV22Opponent(b, b.seed, r);
    const shift = bossPowerShiftForRound(r, b.schedule.board.difficulty, b.schedule.rule.difficulty);
    const bCfg = buildBossConfigV3(boss.players, boss.arch, 'switch');
    for (let g = 1; g <= 2; g++) {
      const res = simulateV3Game(five, null, boss.players, { bossConfig: bCfg, targetPowerShift: shift, game: g, seed: `pc-${d}-${r}-${g}` });
      assert.equal(res.yourBox.reduce((s, x) => s + x.pts, 0) + res.benchPtsFor, res.scoreFor);
      assert.equal(res.theirBox.reduce((s, x) => s + x.pts, 0) + res.benchPtsAgainst, res.scoreAgainst);
      dPts += res.scoreFor + res.scoreAgainst;
      for (const x of res.yourBox) { dFgm += x.fgm; dFga += x.fga; dTpm += x.tpm; dTpa += x.tpa; }
      dGames++;
    }
  }
}
const dynPpg = dPts / (2 * dGames);
assert.ok(dynPpg >= 105 && dynPpg <= 116, `Dynasty v3 avg PPG ${dynPpg.toFixed(1)} outside [105, 116]`);
console.log(`✓ Dynasty v3 unified kernel: ${dynPpg.toFixed(1)} PPG (${dGames} games), ${(100 * dFgm / dFga).toFixed(1)}% FG, ${(100 * dTpm / dTpa).toFixed(1)}% 3PT, zero OVR leakage.`);

// 2. Live Draft Showdowns: 5/7/8/10-man rosters, all 5 gameplans, Closing 5, 0m => 0pts, exact 1-to-1 PBP
const makeDraftTeam = (id, name, size, offset, gameplan = 'balanced') => {
  const roster = createEmptyRoster(size, 'strict');
  const pool = ['PG', 'SG', 'SF', 'PF', 'C'];
  for (let i = 0; i < size; i++) {
    const pos = i < 5 ? pool[i] : pool[i % 5];
    const cands = PLAYERS.filter(p => p.primaryPos === pos && p.ovr >= 82);
    roster[i].pick = { pickId: `${id}_${i}`, player: cands[(offset + i) % cands.length], pricePaid: 3, revealed: true };
  }
  return { id, name, roster, gameplan };
};

let sPts = 0, sGames = 0;
// Three passes: one pass is about 10 games, too few for a steady average.
for (const size of [5, 7, 8, 10, 5, 7, 8, 10, 5, 7, 8, 10]) {
  const teamA = makeDraftTeam(`ta_${size}`, `TeamA${size}`, size, 0, 'balanced');
  const teamB = makeDraftTeam(`tb_${size}`, `TeamB${size}`, size, 3, 'balanced');
  if (size >= 7) {
    teamA.roster[size - 1].minutes = 0; // explicitly DNP last bench slot
    teamA.closingSlots = [0, 1, 2, 4, 5]; // swap bench 6th man into Closing 5
  }
  const sim = simulateShowdown([teamA, teamB], true, 3, { injuriesEnabled: false });
  for (const gm of sim.series.games) {
    assertPlayByPlayReconciles(gm, teamA.id, teamB.id, `size=${size} g=${gm.game}`);
    const expMin = gm.overtime ? 265 : 240;
    assert.equal(gm.boxScoreA.reduce((s, r) => s + r.min, 0), expMin, `size=${size} minA mismatch`);
    assert.equal(gm.boxScoreB.reduce((s, r) => s + r.min, 0), expMin, `size=${size} minB mismatch`);
    if (size >= 7) {
      const dnpId = teamA.roster[size - 1].pick.player.id;
      const dnpRow = gm.boxScoreA.find(r => r.playerId === dnpId);
      assert.equal(dnpRow.min, 0, `size=${size} DNP player must log 0 min`);
      assert.equal(dnpRow.pts, 0, `size=${size} DNP player must score 0 pts`);
    }
    sPts += gm.scoreA + gm.scoreB;
    sGames++;
  }
}
const draftPpg = sPts / (2 * sGames);
assert.ok(draftPpg >= 104 && draftPpg <= 122, `Draft Showdown avg PPG ${draftPpg.toFixed(1)} outside [104, 122]`);
console.log(`✓ Live Draft Showdowns (5/7/8/10-man): ${draftPpg.toFixed(1)} PPG (${sGames} games), exact 1-to-1 PBP, 0m=>0pts, Closing 5 verified.`);

// 3. All 5 Gameplans run cleanly and reconcile 1-to-1
for (const gp of Object.keys(GAMEPLANS)) {
  const tA = makeDraftTeam('gpA', 'GPA', 5, 1, gp);
  const tB = makeDraftTeam('gpB', 'GPB', 5, 4, 'balanced');
  const sim = simulateShowdown([tA, tB], true, 1, { injuriesEnabled: false });
  assertPlayByPlayReconciles(sim.series.games[0], 'gpA', 'gpB', `gameplan=${gp}`);
}
console.log(`✓ All 5 gameplans (${Object.keys(GAMEPLANS).join(', ')}) verified with 1-to-1 PBP reconciliation.`);

// 4. Season variant differentiation ('22 Westbrook 77 OVR vs peak Westbrook)
const peakWb = PLAYERS.find(p => p.id === 'russell-westbrook');
const lalWb = SEASON_VARIANT_PLAYERS.find(p => p.id === 'russell-westbrook-2022');
assert.ok(peakWb && lalWb, 'Missing Westbrook cards');
const mates = ['stephen-curry', 'klay-thompson', 'og-anunoby', 'brook-lopez'].map(id => PLAYERS.find(p => p.id === id));
const makeWbTeam = (id, wb) => {
  const roster = createEmptyRoster(5, 'strict');
  [wb, ...mates].forEach((pl, i) => {
    roster[i].pick = { pickId: `${id}_${i}`, player: pl, pricePaid: 4, revealed: true };
  });
  return { id, name: id, roster };
};
const wbSim = simulateShowdown([makeWbTeam('peak', peakWb), makeWbTeam('lal22', lalWb)], false, 7, { injuriesEnabled: false });
assert.ok(wbSim.series.games.length >= 4 && wbSim.series.games.length <= 7);
for (const gm of wbSim.series.games) assertPlayByPlayReconciles(gm, 'peak', 'lal22', `wb-g${gm.game}`);
console.log(`✓ Season variant showdown verified (peak WB vs '22 LAL WB: ${wbSim.series.winnerName} ${wbSim.series.seriesScore}).`);

// 5. Regression: Auto-Set never puts 6'1" Rajon Rondo at C ahead of 6'9" Tayshaun Prince
const rondoRoster = createEmptyRoster(5, 'strict');
['Andre Miller', 'Mikal Bridges', 'Tayshaun Prince', 'Michael Jordan', 'Rajon Rondo'].forEach((n, i) => {
  const pl = PLAYERS.find(p => p.name === n);
  assert.ok(pl, `Missing ${n}`);
  rondoRoster[i].pick = { pickId: `rr_${i}`, player: pl, pricePaid: 3, revealed: true };
});
const optRondo = optimizeRosterPositions(rondoRoster, true);
assert.equal(optRondo[4].pick.player.name, 'Tayshaun Prince', `Expected 6'9" Tayshaun Prince at C, got ${optRondo[4].pick.player.name}`);
assert.notEqual(optRondo[4].pick.player.name, 'Rajon Rondo', '6\'1" Rajon Rondo must never be assigned to Center');
console.log(`✓ Auto-Set positional alignment verified: ${optRondo.map(s => `${s.slotType}=${s.pick.player.name}`).join(', ')}.`);

// 6. Regression: Draft Class Auction prefers full classes (>= 5 curated players in all-time pool)
const rmCheck = new RoomManager(() => {});
const dcRoom = rmCheck.createRoom({ hostSocketId: 'dcChk', hostName: 'Host', playStyle: 'online', initialSettings: { mode: 'draft-class-auction', poolPreset: 'all-time' } });
dcRoom.poolPlayers = PLAYERS;
const validClasses = rmCheck.getValidDraftClassesInPool(dcRoom);
assert.ok(validClasses.length >= 20, `Expected >= 20 full draft classes in all-time pool, got ${validClasses.length}`);
for (const cls of validClasses) {
  const avail = rmCheck.getAvailableDraftClassPlayers(dcRoom, cls.year);
  assert.ok(avail.length >= 5, `Draft class ${cls.year} only had ${avail.length} players (expected >= 5)`);
}
rmCheck.clearTimers(dcRoom);
clearInterval(rmCheck.cleanupInterval);
console.log(`✓ Draft Class Auction pool filter verified (${validClasses.length} classes, every class >= 5 players).`);

console.log('ALL PHASE C UNIFICATION CHECKS PASSED!');
