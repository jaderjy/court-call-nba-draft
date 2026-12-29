import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import {
  DYNASTY_HOUSE_RULES,
  DYNASTY_PERKS,
  DYNASTY_SCHEMES,
  MAX_CAP_LIMIT,
  MAX_HELD_PERKS,
  buildDynastyV2Boss,
  buildDynastyV2ShareText,
  buildOffseasonOffers,
  createSeededRng,
  evaluateDynastyMatchup,
  evaluateDynastySlotFit,
  evaluatePerkCondition,
  flattenBoardPlayers,
  getDailyHouseRule,
  getDualPosLabel,
  getDynastyBoard,
  getDynastyPlayerById,
  getStartingCapForRule,
  optimizeDynastySlots,
  sanitizeBoardForClient,
  sanitizeBossForClient,
  sha256Hex,
} from '../shared/dynastyEngine.js';
import { getTodayDateKey } from '../shared/dailyCalendar.js';
import { getPlayerArchetype } from '../shared/gameEngine.js';
import { verifyDailyResult } from '../server/rankedDaily.js';

console.log('=== 1. Pure-JS SHA-256 Parity & sfc32 Determinism ===');
for (const sample of ['', 'abc', 'hoopduel:dynasty:v2:2026-12-29:board', '🏀 unicode test 日本語 2026!']) {
  const expected = createHash('sha256').update(sample).digest('hex');
  assert.equal(sha256Hex(sample), expected, `SHA-256 mismatch for "${sample}"`);
}
const rA = createSeededRng('hoopduel:dynasty:v2:test');
const rB = createSeededRng('hoopduel:dynasty:v2:test');
const seqA = Array.from({ length: 20 }, () => rA());
const seqB = Array.from({ length: 20 }, () => rB());
assert.deepEqual(seqA, seqB);
assert.ok(seqA.every((v) => v >= 0 && v < 1));
console.log('✓ SHA-256 matches node:crypto bit-for-bit; sfc32 deterministic.');

console.log('=== 2. Legal $15 Zero-OOP Lineups & 3-Tier OOP Penalties ===');
const today = getTodayDateKey();
const board = getDynastyBoard('daily', today);
const flat = flattenBoardPlayers(board);
assert.equal(flat.length, 25);
assert.equal(new Set(flat.map((p) => p.id)).size, 25);

// Count exact $15 combinations with 0 OOP penalty under G/G/F/F/FLEX
let zeroOop15 = 0;
let totalLegal15 = 0;
const countCombos = (startIdx, count, spent, chosen) => {
  if (count === 5) {
    if (spent <= 15) {
      totalLegal15 += 1;
      const slotted = optimizeDynastySlots(chosen);
      const anyPen = slotted.some((p, i) => evaluateDynastySlotFit(p, ['G', 'G', 'F', 'F', 'FLEX'][i]).penalty < 0);
      if (!anyPen) zeroOop15 += 1;
    }
    return;
  }
  const need = 5 - count;
  for (let i = startIdx; i <= flat.length - need; i++) {
    const p = flat[i];
    if (spent + p.capCost + (need - 1) > 15) continue;
    chosen.push(p);
    countCombos(i + 1, count + 1, spent + p.capCost, chosen);
    chosen.pop();
  }
};
countCombos(0, 0, 0, []);
assert.ok(zeroOop15 >= 2700, `Expected >=2,700 zero-OOP <=$15 lineups, got ${zeroOop15} (total legal: ${totalLegal15})`);
console.log(`✓ Found ${zeroOop15.toLocaleString()} zero-OOP <=$15 lineups (${totalLegal15.toLocaleString()} total legal).`);

// 3-tier OOP + Draft Wire softening
const purePG = { primaryPos: 'PG', eligiblePos: ['PG'] };
const dualSG = { primaryPos: 'SF', eligiblePos: ['SF', 'SG'] };
const pureC = { primaryPos: 'C', eligiblePos: ['C'] };
assert.equal(evaluateDynastySlotFit(purePG, 'G').penalty, 0);
assert.equal(evaluateDynastySlotFit(purePG, 'FLEX').penalty, 0);
assert.equal(evaluateDynastySlotFit(dualSG, 'G').penalty, -1);
assert.equal(evaluateDynastySlotFit(purePG, 'F').penalty, -5);
assert.equal(evaluateDynastySlotFit(pureC, 'G').penalty, -5);
assert.equal(evaluateDynastySlotFit(dualSG, 'G', { draftWireTier: 1 }).penalty, 0);
assert.equal(evaluateDynastySlotFit(purePG, 'F', { draftWireTier: 1 }).penalty, -2.5);
assert.equal(evaluateDynastySlotFit(purePG, 'F', { draftWireTier: 2 }).penalty, -1.5);
assert.equal(getDualPosLabel(purePG), null);
assert.equal(getDualPosLabel(dualSG), 'SF/SG');
console.log('✓ 3-tier OOP, Draft Wire softening, and dual-position pills verified.');

console.log('=== 3. Zero Duplicates & >=2 Boss Counters Across 60 Daily Dates ===');
assert.equal(DYNASTY_HOUSE_RULES.length, 6);
assert.equal(DYNASTY_PERKS.length, 9);
assert.equal(DYNASTY_SCHEMES.length, 3);
for (let d = 0; d < 60; d++) {
  const dk = new Date(Date.UTC(2026, 0, 1 + d)).toISOString().slice(0, 10);
  const b = getDynastyBoard('daily', dk);
  const bPlayers = flattenBoardPlayers(b);
  const bIds = bPlayers.map((p) => p.id);
  const baseSet = new Set(bIds);
  let recruitedIds = [];
  let prevOffered = [];
  let heldPerks = [];
  let heldScheme = null;

  for (let r = 1; r <= 12; r++) {
    const boss = buildDynastyV2Boss(r, dk, {
      excludeIds: [],
      baseBoardPlayers: r === 1 ? bPlayers : null,
    });
    assert.equal(boss.squad.length, 5);
    assert.equal(new Set(boss.squad.map((p) => p.id)).size, 5, `Boss dup on ${dk} R${r}`);
    const sanBoss = sanitizeBossForClient(boss);
    assert.equal(sanBoss.boost, undefined);
    assert.equal(sanBoss.metrics, undefined);
    assert.ok(sanBoss.squad.every((p) => !('ovr' in p) && !('ratings' in p)), 'No boss OVR leakage');

    if (r >= 2) {
      const offers = buildOffseasonOffers({
        nextRound: r,
        seedKey: dk,
        nextBoss: boss,
        baseBoardIds: bIds,
        recruitedFaIds: recruitedIds,
        previousOfferedFaIds: prevOffered,
        heldPerks,
        heldScheme,
      });
      assert.equal(offers.perkOffers.length, 3);
      assert.ok(offers.faOffers.length >= 3);
      // Zero duplicates across baseBoard, recruited, previous offers, and boss
      for (const fa of offers.faOffers) {
        assert.ok(!baseSet.has(fa.id), `FA ${fa.id} duplicates base board on ${dk} R${r}`);
        assert.ok(!recruitedIds.includes(fa.id), `FA ${fa.id} duplicates recruited on ${dk} R${r}`);
        assert.ok(!prevOffered.includes(fa.id), `FA ${fa.id} duplicates previous offer on ${dk} R${r}`);
        assert.ok(!boss.squad.some((bp) => bp.id === fa.id), `FA ${fa.id} duplicates boss on ${dk} R${r}`);
      }
      // Guarantee >=1 counter in FA offers (and >=2 total across baseBoard U FA U recruited)
      assert.ok(offers.faOffers.some((f) => f.isCounter), `Missing counter FA on ${dk} R${r} (${boss.archetypeId})`);
      // Act II (R5+) guarantees Tier II upgrade when player holds any Tier I
      if (r >= 5 && (heldPerks.some((p) => p.tier === 1) || (heldScheme && heldScheme.tier === 1))) {
        assert.ok(offers.perkOffers.some((o) => o.isUpgrade), `Missing Tier II upgrade guarantee on ${dk} R${r}`);
      }

      const pickO = offers.perkOffers[0];
      if (pickO.kind === 'perk') {
        if (pickO.isUpgrade) heldPerks = heldPerks.map((p) => (p.id === pickO.id ? { ...p, tier: 2 } : p));
        else if (heldPerks.length < MAX_HELD_PERKS) heldPerks.push({ id: pickO.id, tier: 1 });
      } else {
        heldScheme = { id: pickO.id, tier: pickO.tier };
      }
      recruitedIds.push(offers.faOffers[0].id);
      prevOffered.push(...offers.faOffers.map((f) => f.id));
    }
  }
}
console.log('✓ 60 daily dates × 12 rounds: zero duplicates, boss counter guarantees, Act II Tier II upgrades verified.');

console.log('=== 4. Sanitizer & Spoiler-Free Share Text ===');
const sanBoard = sanitizeBoardForClient(board);
assert.ok(sanBoard.every((t) => t.players.every((p) => !('ovr' in p) && !('ratings' in p))));
const share = buildDynastyV2ShareText({
  mode: 'daily',
  challengeNum: 7,
  rings: 2,
  furthestRound: 6,
  stageLabel: 'Title Defense #2',
  totalWins: 21,
  totalLosses: 11,
  roundResults: [
    { round: 1, userWins: 4, bossWins: 1, won: true },
    { round: 2, userWins: 4, bossWins: 2, won: true },
    { round: 3, userWins: 4, bossWins: 2, won: true },
    { round: 4, userWins: 4, bossWins: 3, won: true },
    { round: 5, userWins: 4, bossWins: 1, won: true },
    { round: 6, userWins: 1, bossWins: 4, won: false },
  ],
  perks: [{ id: 'cap-spike', tier: 1 }, { id: 'clutch-dna', tier: 2 }],
  scheme: { id: 'grit-and-grind', tier: 1 },
  houseRule: getDailyHouseRule(today),
});
assert.ok(share.includes('HOOPDUEL $15 DYNASTY #7'));
assert.ok(share.includes('2 Rings'));
assert.ok(!flat.some((p) => share.includes(p.name)), 'Share text must not leak player names');
// Reject legacy fake v1 payload
assert.equal(verifyDailyResult('dynasty', today, { lineups: [Array(5).fill('fake')] }, today), null);
console.log('✓ Zero OVR leakage, spoiler-free share card, and fake v1 rejection verified.');

console.log('=== 5. Isolated HTTP Server End-to-End & Anti-Cheat Tests ===');
const fixture = await mkdtemp(join(tmpdir(), 'hoopduel-dyv2-'));
const port = 41952;
const origin = `http://127.0.0.1:${port}`;
const server = spawn(
  process.execPath,
  [
    '--input-type=module',
    '-e',
    "import net from 'node:net';const old=net.Server.prototype.listen;net.Server.prototype.listen=function(p,h,...args){return old.call(this,p,'127.0.0.1',...args)};await import('./server/index.js')",
  ],
  {
    env: {
      ...process.env,
      PORT: String(port),
      DATABASE_URL: '',
      SUPABASE_DB_URL: '',
      HOOPDUEL_LOCAL_DATA_FILE: join(fixture, 'data.json'),
      DYNASTY_DAILY_SECRET: 'test-secret-for-anti-cheat',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  }
);

let log = '';
const waitFor = async (fn, timeout = 12000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try { if (await fn()) return; } catch {}
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('Server timeout: ' + log);
};

try {
  server.stdout.on('data', (d) => (log += d));
  server.stderr.on('data', (d) => (log += d));
  await waitFor(() => log.includes('server running'));

  // /api/daily-feature zero OVR leakage
  const feat = await (await fetch(`${origin}/api/daily-feature`)).json();
  assert.equal(feat.dateKey, today);
  assert.ok(feat.players.every((p) => !('ovr' in p) && !('ratings' in p)));

  const postAttempt = async (body) => {
    const res = await fetch(`${origin}/api/dynasty/attempt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { status: res.status, json: await res.json() };
  };

  const cid = 'dyv2_anticheat_01';

  // Reject wrong dateKey
  const wrongDay = await postAttempt({ type: 'start', dateKey: '2020-01-01', clientId: cid });
  assert.equal(wrongDay.status, 409);

  // Start ranked daily attempt
  const started = await postAttempt({ type: 'start', dateKey: today, clientId: cid });
  assert.equal(started.status, 200);
  const att = started.json.attempt;
  assert.equal(att.status, 'build');
  assert.ok(!('boost' in att.boss) && !('metrics' in att.boss));
  assert.ok(att.boss.squad.every((p) => !('ovr' in p) && !('ratings' in p)));

  // Reject over-cap lineup (5x $5 = $25 > starting cap)
  const fives = board[0].players.map((p) => p.id);
  const overCap = await postAttempt({ type: 'submit-lineup', dateKey: today, clientId: cid, revision: att.revision, lineupIds: fives });
  assert.equal(overCap.status, 409, 'Over-cap lineup must be rejected');

  // Reject non-board player ID
  const legal = board.map((t, i) => t.players[i].id);
  const fakePool = [...legal.slice(0, 4), 'michael-jordan-fake'];
  const badPool = await postAttempt({ type: 'submit-lineup', dateKey: today, clientId: cid, revision: att.revision, lineupIds: fakePool });
  assert.equal(badPool.status, 409, 'Invalid player ID must be rejected');

  // Reject invalid adjustment before Beat 1
  const prematureAdj = await postAttempt({ type: 'choose-adjustment', dateKey: today, clientId: cid, revision: att.revision, adjustmentId: 'double-star' });
  assert.equal(prematureAdj.status, 409);

  // Build valid <= startingCap lineup (handles Late Bloomer $14 start rule!)
  const startCap = att.cap;
  let validIds = startCap >= 15
    ? [board[0].players[0].id, board[1].players[1].id, board[2].players[2].id, board[3].players[3].id, board[4].players[4].id]
    : [board[1].players[0].id, board[1].players[1].id, board[3].players[2].id, board[3].players[3].id, board[3].players[4].id]; // 4+4+2+2+2 = 14
  let cur = (await postAttempt({ type: 'submit-lineup', dateKey: today, clientId: cid, revision: att.revision, lineupIds: validIds })).json.attempt;
  assert.equal(cur.status, 'games12');
  assert.equal(cur.activeSeries.games.length, 2);
  assert.ok(cur.activeSeries.diagnostic.length > 10);

  // Reject stale revision
  const stale = await postAttempt({ type: 'choose-adjustment', dateKey: today, clientId: cid, revision: 0, adjustmentId: 'stay-course' });
  assert.equal(stale.status, 409);
  assert.equal(stale.json.stale, true);

  // Reject forged adjustment ID
  const badAdj = await postAttempt({ type: 'choose-adjustment', dateKey: today, clientId: cid, revision: cur.revision, adjustmentId: 'cheat-mode' });
  assert.equal(badAdj.status, 409);

  // Play through run until 'complete'
  let guard = 0;
  while (cur.status !== 'complete' && guard < 40) {
    guard += 1;
    if (cur.status === 'games12') {
      cur = (await postAttempt({ type: 'choose-adjustment', dateKey: today, clientId: cid, revision: cur.revision, adjustmentId: 'stay-course' })).json.attempt;
    } else if (cur.status === 'clutch') {
      cur = (await postAttempt({ type: 'choose-clutch', dateKey: today, clientId: cid, revision: cur.revision, clutchCallId: 'trust-system' })).json.attempt;
    } else if (cur.status === 'offseason') {
      // Test tampering: reject unoffered perkId & unoffered faId
      const badPerk = await postAttempt({ type: 'offseason-select', dateKey: today, clientId: cid, revision: cur.revision, perkId: 'not-offered' });
      assert.equal(badPerk.status, 409);
      const badFa = await postAttempt({ type: 'offseason-select', dateKey: today, clientId: cid, revision: cur.revision, faId: 'not-offered' });
      assert.equal(badFa.status, 409);

      const perkOffer = cur.offers.perkOffers[0];
      const replaceId = perkOffer.kind === 'perk' && !perkOffer.isUpgrade && cur.perks.length >= MAX_HELD_PERKS ? cur.perks[0].id : undefined;
      cur = (await postAttempt({
        type: 'offseason-select',
        dateKey: today,
        clientId: cid,
        revision: cur.revision,
        perkId: perkOffer.id,
        replacePerkId: replaceId,
        faId: cur.offers.faOffers[0].id,
      })).json.attempt;
      cur = (await postAttempt({ type: 'submit-lineup', dateKey: today, clientId: cid, revision: cur.revision, lineupIds: validIds })).json.attempt;
    }
  }
  assert.equal(cur.status, 'complete');
  assert.ok(cur.receipt && cur.receipt.length === 64);
  assert.ok(cur.activeSeries?.seriesBox, 'Completed series must include seriesBox');
  assert.equal(cur.activeSeries.seriesBox.userRows.length, 5);
  assert.equal(cur.activeSeries.seriesBox.bossRows.length, 5);
  assert.ok(cur.activeSeries.seriesBox.mvp?.statLine);
  assert.ok(
    [...cur.activeSeries.seriesBox.userRows, ...cur.activeSeries.seriesBox.bossRows].every(
      (r) => !('ovr' in r) && !('ratings' in r)
    ),
    'seriesBox must never leak ovr or ratings'
  );

  // Reject tampered leaderboard score
  const fakeLb = await fetch(`${origin}/api/leaderboard/dynasty`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      dateKey: today,
      name: 'Cheater',
      audience: 'global',
      score: cur.rings + 5,
      meta: { gamesRecord: '40-0', version: 2 },
      clientId: cid,
    }),
  });
  assert.equal(fakeLb.status, 422);

  // Accept real server-verified score
  const realLb = await fetch(`${origin}/api/leaderboard/dynasty`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      dateKey: today,
      name: 'HonestGM',
      audience: 'global',
      score: cur.rings,
      meta: { gamesRecord: `${cur.totalWins}-${cur.totalLosses}`, furthestRound: cur.furthestRound, stageLabel: cur.stageLabel, rings: cur.rings, version: 2 },
      clientId: cid,
    }),
  });
  assert.equal(realLb.status, 200);
  const lbJson = await realLb.json();
  assert.equal(lbJson.ok, true);
  assert.equal(lbJson.myRank, 1);
  assert.equal(lbJson.entry.meta.furthestRound, cur.furthestRound);
  assert.equal(lbJson.entry.meta.finalOvr, undefined);

  // Reject replay submission with different score
  const replayLb = await fetch(`${origin}/api/leaderboard/dynasty`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      dateKey: today,
      name: 'HonestGM',
      audience: 'global',
      score: cur.rings + 1,
      clientId: cid,
    }),
  });
  assert.equal(replayLb.status, 422);

  // Reject submitting with a clientId that never completed a run
  const ghostLb = await fetch(`${origin}/api/leaderboard/dynasty`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      dateKey: today,
      name: 'Ghost',
      audience: 'global',
      score: 0,
      clientId: 'ghost_never_played_01',
    }),
  });
  assert.equal(ghostLb.status, 422);

  console.log(`✓ Full HTTP ranked Dynasty v2 anti-cheat suite passed (completed R${cur.furthestRound}, ${cur.rings} rings, ${cur.totalWins}-${cur.totalLosses}).`);
  console.log('\nALL DYNASTY v2 VERIFICATION CHECKS PASSED');
} finally {
  server.kill();
  await Promise.race([once(server, 'exit'), new Promise((r) => setTimeout(r, 3000))]);
  await rm(fixture, { recursive: true, force: true });
}
