import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { getTodayDateKey } from '../shared/dailyCalendar.js';
import { dynastyIdentity, dynastyV3RosterAllowed } from '../shared/dynastyLineup.js';
import { EVOLUTION_PAIRS, isKeysEligibleId } from '../shared/dynastyV3Catalog.js';
import { computePublicDefaults } from '../shared/dynastyV3Profile.js';
import { analyzePostG2, simulateV3Game } from '../shared/dynastyV3Engine.js';
import { DYNASTY_CATALOG, DYNASTY_CATALOG_BY_ID } from '../server/dynastyChapters.js';
import { buildV22Opponent, getDynastyV22Board, publicDynastyPlayer } from '../server/dynastyDraft.js';
import { applyDynastyV3Action, newDynastyV3Attempt, publicV3Board } from '../server/dynastyRun30.js';

function assertZeroOvr(value, path = 'root') {
  if (!value || typeof value !== 'object') return;
  for (const [k, v] of Object.entries(value)) {
    assert.ok(!/^(?:ovr|overall|ratings|rngKey|receipts?|log)$/i.test(k), `Forbidden private field leaked at ${path}.${k}`);
    assertZeroOvr(v, `${path}.${k}`);
  }
}

// 1. 100% Season Labels + 18 Verified Hand Him the Keys Pairs
const badSeason = DYNASTY_CATALOG.filter(p => !p.seasonLabel || !/^\d{4}-\d{2}\s+[A-Z0-9]+$/.test(p.seasonLabel));
assert.equal(badSeason.length, 0, `Cards missing seasonLabel: ${badSeason.length}`);
assert.equal(Object.keys(EVOLUTION_PAIRS).length, 18);
for (const [preId, primeId] of Object.entries(EVOLUTION_PAIRS)) {
  const pre = DYNASTY_CATALOG_BY_ID.get(preId);
  const prime = DYNASTY_CATALOG_BY_ID.get(primeId);
  assert.ok(pre && prime, `Missing evolution pair ${preId} -> ${primeId}`);
  assert.ok(pre.ovr >= 79 && pre.ovr <= 86, `Pre-prime ${preId} OVR ${pre.ovr} out of [79,86]`);
  assert.ok(prime.ovr >= 89, `Prime ${primeId} OVR ${prime.ovr} below 89`);
  assert.equal(isKeysEligibleId(preId), true);
  assert.equal(isKeysEligibleId(primeId), false);
}
console.log('✓ 100% season-specific labels (540 cards) & 18 verified Hand Him the Keys pairs passed.');

// 2. Zero-OVR sensitivity test on computePublicDefaults & ② inference
const sampleBoard = getDynastyV22Board('random', 'K7P9X2');
const starters = sampleBoard.rows[2].players; // five $3 players
const pubA = starters.map(p => publicDynastyPlayer(p));
assertZeroOvr(pubA, 'pubA');
const pubB = starters.map(p => ({ ...publicDynastyPlayer({ ...p, ovr: p.ovr === 99 ? 65 : 99, ratings: { offense: 50, defense: 50, playmaking: 50, rebounding: 50, clutch: 50 } }) }));
assert.deepEqual(computePublicDefaults(pubA, { styleLabel: '5-Out' }), computePublicDefaults(pubB, { styleLabel: '5-Out' }),
  'computePublicDefaults must NOT depend on hidden OVR or ratings!');
const covCheck = computePublicDefaults(pubA, { styleLabel: 'Double Bigs' });
assert.ok(['drop', 'switch', 'blitz'].includes(covCheck.coverage));
const covCheckIso = computePublicDefaults(pubA, { styleLabel: 'Iso Heavy' });
assert.ok(['drop', 'switch', 'blitz'].includes(covCheckIso.coverage));
const covCheckArc = computePublicDefaults(pubA, { styleLabel: '5-Out' });
assert.ok(['drop', 'switch', 'blitz'].includes(covCheckArc.coverage));
const covCheckMatch = computePublicDefaults(pubA, { archetypeId: 'paint-bruisers' });
assert.equal(covCheckMatch.coverage, covCheck.coverage, 'styleLabel and archetypeId must produce identical default coverage');
assert.equal(publicV3Board(sampleBoard).rows.flatMap(r => r.players).every(p => !('role' in p)), true, 'No role text on board cards');
console.log('✓ Zero-OVR leakage & OVR-blind smart defaults / ② inference passed.');

// 3. Box-Score Realism Audit (Derrick White & '13 LeBron + 4 low-volume teammates, 300 games each)
const white = DYNASTY_CATALOG_BY_ID.get('derrick-white');
const lebron = DYNASTY_CATALOG_BY_ID.get('dv22-lebron-james-2013-mia');
const mates = ['ben-wallace', 'dennis-rodman', 'rudy-gobert', 'draymond-green'].map(id => DYNASTY_CATALOG_BY_ID.get(id));
const opp = ['stephen-curry', 'klay-thompson', 'andre-iguodala', 'kevin-durant', 'andrew-bogut']
  .map(id => DYNASTY_CATALOG_BY_ID.get(id) || DYNASTY_CATALOG_BY_ID.get('pau-gasol'));

for (const [label, star] of [['Derrick White', white], ['13 LeBron', lebron]]) {
  let pts = 0, tpm = 0, tpa = 0, min = 0, benchFor = 0, benchAgainst = 0, N = 300;
  for (let i = 0; i < N; i++) {
    const g = simulateV3Game([star, ...mates], null, opp, { game: (i % 7) + 1, seed: `realism-${star.id}-${i}` });
    assert.ok(Number.isFinite(g.scoreFor) && Number.isFinite(g.scoreAgainst), 'Finite game scores');
    assert.ok(Number.isFinite(g.benchPtsFor) && Number.isFinite(g.benchPtsAgainst), 'Finite bench points');
    for (const row of [...g.yourBox, ...g.theirBox]) {
      for (const [k, v] of Object.entries(row)) {
        if (typeof v === 'number') assert.ok(Number.isFinite(v), `Non-finite box field ${row.name}.${k}`);
      }
    }
    assert.equal(g.yourBox.reduce((s, r) => s + r.pts, 0) + g.benchPtsFor, g.scoreFor, 'Exact box score sum A');
    assert.equal(g.theirBox.reduce((s, r) => s + r.pts, 0) + g.benchPtsAgainst, g.scoreAgainst, 'Exact box score sum B');
    benchFor += g.benchPtsFor;
    benchAgainst += g.benchPtsAgainst;
    const row = g.yourBox.find(r => r.playerId === star.id);
    pts += row.pts; tpm += row.tpm; tpa += row.tpa; min += row.min;
  }
  const avgMin = min / N;
  const avgTpp = tpa > 0 ? tpm / tpa : 0;
  const avgBenchFor = benchFor / N;
  const avgBenchAgainst = benchAgainst / N;
  assert.ok(avgBenchFor > 0 && avgBenchAgainst > 0, `${label} replacement bench PPG must be > 0 (got ${avgBenchFor.toFixed(1)}/${avgBenchAgainst.toFixed(1)})`);
  assert.ok(avgMin >= 33 && avgMin <= 41, `${label} minutes ${avgMin.toFixed(1)} out of realistic [33,41]`);
  assert.ok(avgTpp <= 0.46, `${label} 3P% ${(avgTpp * 100).toFixed(1)}% unrealistically high`);
  console.log(`✓ Box-score realism (${label}): ${(pts / N).toFixed(1)} PPG, ${avgMin.toFixed(1)} MIN, ${(avgTpp * 100).toFixed(1)}% 3PT, bench ${avgBenchFor.toFixed(1)}/${avgBenchAgainst.toFixed(1)} PPG`);
}

// 4. Determinism & Exact Replay Test (including HOT/COLD chips, no 🔥 used for HOT)
const runFull = seed => {
  const env = { mode: 'random', dateKey: null, seed, clientId: 'v3-det-client' };
  const s = newDynastyV3Attempt(env);
  let v = applyDynastyV3Action(s, { type: 'start' }, env);
  const pick = sampleBoard.rows[2].players.map(p => p.id);
  const move = fields => {
    v = applyDynastyV3Action(s, { ...fields, revision: v.revision }, env);
    assert.ok(v, JSON.stringify(fields));
    if (v.status !== 'complete') assertZeroOvr(v, `state:${v.status}`);
  };
  for (let steps = 0; steps < 60 && v.status !== 'complete'; steps++) {
    if (v.status === 'build') move({ type: 'submit-lineup', lineupIds: pick });
    else if (v.status === 'pretip') move({ type: 'tip-off', ...v.hierarchy });
    else if (v.status === 'coach') {
      assert.ok(v.series?.analysis?.channels);
      assert.ok(v.series?.analysis?.zones);
      assert.ok(v.series?.pauseReason?.pill, 'pauseReason.pill must be set on coach state');
      assert.ok((v.series?.pausesUsed || 0) <= 2, 'At most 2 mid-series turning-point pauses allowed');
      for (const c of Object.values(v.series.analysis.yourChips)) {
        assert.ok(!String(c.label || '').includes('🔥'), '🔥 must be strictly Continuity!');
      }
      move({ type: 'sim-rest', ...v.hierarchy });
    } else if (v.status === 'champion') {
      const lr = v.roundResults.at(-1);
      assert.equal(lr?.won, true);
      assert.ok((lr?.games?.length || 0) >= 3);
      assert.equal(v.activeStarters?.length, 5);
      assert.equal(v.boss?.squad?.length, 5);
      move({ type: 'finish' });
    } else if (v.status === 'locker' && !v.locker.cardPicked) {
      const lr = v.roundResults.at(-1);
      assert.equal(lr?.won, true);
      assert.ok((lr?.games?.length || 0) >= 3);
      assert.equal(v.activeStarters?.length, 5);
      assert.equal(v.boss?.squad?.length, 5);
      const offer = v.locker.cardOffers.find(c => c.id !== 'hand-him-the-keys') || v.locker.cardOffers[0];
      move({
        type: 'locker-pick',
        cardId: offer.id,
        replaceSystemId: v.systems[0]?.id,
        keysPlayerId: offer.id === 'hand-him-the-keys' ? v.locker.eligibleKeysIds[0] : undefined,
      });
    } else if (v.status === 'locker') {
      const benchCandidate = v.sixthUnlocked
        ? v.rankedBoard.rows.flatMap(r => r.players).find(p => !v.lastLineupIds.includes(p.id) && p.capCost + v.activeStarters.reduce((a, b) => a + b.capCost, 0) <= v.cap)
        : null;
      move({ type: 'submit-lineup', lineupIds: v.lastLineupIds, sixthManId: benchCandidate?.id || null });
    }
  }
  assert.equal(v.status, 'complete');
  return { view: v, receipt: s.receipt };
};
const r1 = runFull('K7P9X2');
const r2 = runFull('K7P9X2');
assert.deepEqual(r1, r2, 'Seeded v3 runs must be bit-for-bit deterministic!');
console.log(`✓ Determinism, HOT/COLD chip hygiene, and full v3 state-machine replay passed (round ${r1.view.round}).`);

// 5. HTTP Ranked Integrity & Lifecycle Test (isolated temp file, loopback only)
const fixture = await mkdtemp(join(tmpdir(), 'hoopduel-v3-'));
const port = 41958;
const origin = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ['server/index.js'], {
  env: { ...process.env, PORT: String(port), DATABASE_URL: '', SUPABASE_DB_URL: '', HOOPDUEL_LOCAL_DATA_FILE: join(fixture, 'data.json'), NODE_ENV: 'test' },
  stdio: ['ignore', 'ignore', 'pipe'],
});
let errLog = '';
server.stderr.on('data', d => { errLog += d; });
const stop = async () => { if (server.exitCode === null && !server.signalCode) await new Promise(res => { server.once('exit', res); server.kill('SIGTERM'); }); };

try {
  let up = false;
  for (let i = 0; i < 80; i++) {
    const h = await fetch(`${origin}/api/health`).then(r => r.json(), () => null);
    if (h?.ok) { up = true; break; }
    await setTimeout(50);
  }
  assert.ok(up, errLog || 'Server failed to start');

  const feat = await fetch(`${origin}/api/daily-feature`).then(r => r.json());
  assertZeroOvr(feat, 'daily-feature');

  const dateKey = getTodayDateKey();
  const boardRes = await fetch(`${origin}/api/dynasty/v3/board?mode=daily&dateKey=${dateKey}`).then(r => r.json());
  assert.equal(boardRes.ok, true);
  assertZeroOvr(boardRes.board, 'v3-board');
  assert.equal(boardRes.board.bracketPreview.length, 2);

  const clientId = 'dynasty-v3-ranked-client';
  const send = async (type, fields = {}) => {
    const res = await fetch(`${origin}/api/dynasty/v3/attempt`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'daily', dateKey, clientId, type, ...fields }),
    });
    return { status: res.status, ...(await res.json()) };
  };

  const started = await send('start');
  assert.equal(started.status, 200);
  assertZeroOvr(started.attempt, 'started');

  // Forged leaderboard submit must 422
  const forged = await fetch(`${origin}/api/leaderboard/dynasty`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dateKey, clientId, name: 'Test', audience: 'global', score: 9 }),
  });
  assert.equal(forged.status, 422);

  // Pick a legal $15 lineup (all $3 row)
  const legalIds = boardRes.board.rows[2].players.map(p => p.id);
  const act = { revision: 0, lineupIds: legalIds };
  const race = await Promise.all([send('submit-lineup', act), send('submit-lineup', act)]);
  assert.deepEqual(race.map(r => r.status).sort(), [200, 409]);

  let v = race.find(r => r.ok).attempt;
  assert.equal(v.status, 'pretip');
  for (let steps = 0; steps < 60 && v.status !== 'complete'; steps++) {
    let res;
    if (v.status === 'pretip') res = await send('tip-off', { revision: v.revision, ...v.hierarchy });
    else if (v.status === 'coach') {
      assert.ok(v.series?.pauseReason?.pill, 'HTTP coach state must include pauseReason.pill');
      assert.ok((v.series?.pausesUsed || 0) <= 2, 'HTTP at most 2 pauses per series');
      res = await send('sim-rest', { revision: v.revision, ...v.hierarchy });
    } else if (v.status === 'champion') {
      assert.equal(v.roundResults.at(-1)?.won, true);
      assert.ok((v.roundResults.at(-1)?.games?.length || 0) >= 3);
      res = await send('finish', { revision: v.revision });
    } else if (v.status === 'locker' && !v.locker.cardPicked) {
      assert.equal(v.roundResults.at(-1)?.won, true);
      assert.ok((v.roundResults.at(-1)?.games?.length || 0) >= 3);
      assert.equal(v.activeStarters?.length, 5);
      const offer = v.locker.cardOffers.find(c => c.id !== 'hand-him-the-keys') || v.locker.cardOffers[0];
      res = await send('locker-pick', {
        revision: v.revision, cardId: offer.id, replaceSystemId: v.systems[0]?.id,
        keysPlayerId: offer.id === 'hand-him-the-keys' ? v.locker.eligibleKeysIds[0] : undefined,
      });
    } else if (v.status === 'locker') {
      res = await send('submit-lineup', { revision: v.revision, lineupIds: v.lastLineupIds });
    }
    assert.equal(res.status, 200, JSON.stringify(res));
    v = res.attempt;
  }
  assert.equal(v.status, 'complete');
  const post = await fetch(`${origin}/api/leaderboard/dynasty`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dateKey, clientId, name: 'V3 Tester', audience: 'global', score: v.rings }),
  });
  assert.equal(post.status, 200, await post.text());
  const boardCheck = await fetch(`${origin}/api/leaderboard/dynasty?dateKey=${dateKey}&clientId=${clientId}`).then(r => r.json());
  const posted = boardCheck.myEntry || (boardCheck.top || []).find(e => e.name === 'V3 Tester');
  assert.ok(posted, 'Posted v3 leaderboard entry must be returned');
  assert.equal(posted.meta?.version, 30, `Expected stored meta.version === 30, got ${posted.meta?.version}`);
  console.log('✓ HTTP v3 lifecycle, zero-OVR endpoints, race 409, forged 422, verified leaderboard 200, and meta.version=30 passed.');
} finally {
  await stop();
  await rm(fixture, { recursive: true, force: true });
}
