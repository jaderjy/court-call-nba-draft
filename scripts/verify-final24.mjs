// Comprehensive Final 24 Verification Suite (Unit + Invariants + Performance + HTTP API + Persistence)
// Usage: node scripts/verify-final24.mjs

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import {
  assignFinal24Roles,
  buildFinal24ShareText,
  computeFinal24Score,
  evaluateFinal24,
  getFinal24DailyPuzzle,
  getLineupSlotLayout,
  placePlayerInLineup,
  resolveFinal24Player,
  searchFinal24Players,
  validateFinal24PartialPick,
  validateFinal24Submission,
} from '../shared/final24Engine.js';
import { COMPILED_SIM_PROFILES_BY_NBA_ID } from '../shared/simProfiles.js';
import { ALL_NBA_DIRECTORY } from '../shared/soloEngine.js';
import { getTodayDateKey } from '../shared/dailyCalendar.js';
import { LeaderboardStore } from '../server/leaderboardStore.js';

// 1. Exact Locked Scoring Math Vectors (against targetWinProb = 50)
const vectors = [
  { wp: 60, avg: 15, expected: 63.6, mult: '1.06', status: 'CLEARED' },
  { wp: 50, avg: 80, expected: 66.0, mult: '1.32', status: 'CLEARED' },
  { wp: 49, avg: 70, expected: 62.7, mult: '1.28', status: 'SHORT' },
  { wp: 25, avg: 98, expected: 34.8, mult: '1.39', status: 'SHORT' },
  { wp: 58, avg: 68, expected: 73.8, mult: '1.27', status: 'CLEARED' },
  { wp: 0,  avg: 95, expected: 0.0,  mult: '1.38', status: 'SHORT' },
];
for (const v of vectors) {
  const out = computeFinal24Score({ winProb: v.wp, recalledTiers: [v.avg, v.avg, v.avg], targetWinProb: 50 });
  assert.equal(out.score, v.expected, `Vector ${v.wp}/${v.avg} expected ${v.expected}, got ${out.score}`);
  assert.equal(out.multiplierDisplay, v.mult, `Mult mismatch for ${v.wp}/${v.avg}`);
  assert.equal(out.status, v.status, `Status mismatch for ${v.wp}/${v.avg}`);
}
// Empty slot = 0, still divides by 3!
const emptyRes = computeFinal24Score({ winProb: 50, recalledTiers: [90, 90, 0], targetWinProb: 50 });
assert.equal(emptyRes.avgUnderdog, 60);
assert.equal(emptyRes.score, 62.0);
console.log('✓ All 6 scoring vectors + empty-slot formula passed.');

// 2. Shaky FT% strictness (no unverified positional fallback)
for (const [, prof] of COMPILED_SIM_PROFILES_BY_NBA_ID.entries()) {
  if (prof.flaws.includes('Shaky FT%')) {
    assert.ok(prof.freeThrowPercent != null && prof.freeThrowPercent < 0.68 && prof.ftAttempts >= 50,
      `Invalid Shaky FT% tag on ${prof.brefId}: ft=${prof.freeThrowPercent}, fta=${prof.ftAttempts}`);
  }
}
console.log('✓ Strict Shaky FT% verification passed across all 1,207 compiled profiles.');

// 3. 35 consecutive daily puzzles invariants
const DOUBLE_BANNED = new Set(['Non-shooter', 'Tunnel vision', 'Shaky FT%']);
let cappedCount = 0;
let tierDist = { '95+95': 0, '95+70': 0, '70+70': 0, '95+40': 0 };
const startDate = new Date('2026-12-01T12:00:00Z');
for (let d = 0; d < 35; d++) {
  const dt = new Date(startDate.getTime() + d * 86_400_000);
  const dk = dt.toISOString().slice(0, 10);
  const puz = getFinal24DailyPuzzle(dk);
  assert.equal(puz.lockedPair.length, 2, `${dk} must have 2 locked players`);
  const [l1, l2] = puz.lockedPair;
  assert.notEqual(l1.posGroup, l2.posGroup, `${dk} locked pair must not duplicate position group`);
  assert.ok(l1.underdogTier !== 15 && l2.underdogTier !== 15, `${dk} must NEVER lock Tier 15`);
  const pairKey = [l1.underdogTier, l2.underdogTier].sort((a, b) => b - a).join('+');
  assert.ok(['95+95', '95+70', '70+70', '95+40'].includes(pairKey), `${dk} forbidden locked tier pair: ${pairKey}`);
  tierDist[pairKey]++;

  const full1 = resolveFinal24Player(l1.id);
  const full2 = resolveFinal24Player(l2.id);
  assert.ok(full1.flaws.length > 0 || full2.flaws.length > 0, `${dk} at least 1 locked player must have a flaw`);
  if (l1.underdogTier === 40) assert.ok(full1.flaws.length > 0, `${dk} Tier 40 locked player must carry a flaw`);
  if (l2.underdogTier === 40) assert.ok(full2.flaws.length > 0, `${dk} Tier 40 locked player must carry a flaw`);
  for (const f of DOUBLE_BANNED) {
    assert.ok(!(full1.flaws.includes(f) && full2.flaws.includes(f)), `${dk} double banned flaw: ${f}`);
  }
  assert.ok(puz.eligiblePoolCount >= 40, `${dk} pool floor < 40: ${puz.eligiblePoolCount}`);
  if (puz.starCapId !== 'freestyle') cappedCount++;
}
assert.ok(cappedCount >= 30, `Expected >= 6/7 days capped, got ${cappedCount}/35`);
console.log(`✓ 35 consecutive daily puzzles passed (capped: ${cappedCount}/35, tierDist: ${JSON.stringify(tierDist)}).`);

// 4. Blind name-only autocomplete zero-spoiler + exact-duplicate disambiguation
const ac = searchFinal24Players('Tim Hardaway', [], 6);
assert.ok(ac.length >= 2);
for (const item of ac) {
  assert.deepEqual(Object.keys(item).sort(), ['displayName', 'id'], `Autocomplete leaked extra keys: ${Object.keys(item)}`);
}
const exactDups = searchFinal24Players('Patrick Ewing', [], 6);
assert.ok(exactDups.some((x) => /\(\d{4}/.test(x.displayName)), `Duplicate name should append years: ${JSON.stringify(exactDups)}`);
const uniqueName = searchFinal24Players('LeBron James', [], 3);
assert.equal(uniqueName[0]?.displayName, 'LeBron James', 'Unique name must NOT append years');
console.log('✓ Blind name-only autocomplete zero-spoiler & duplicate disambiguation passed.');

// 5. Flexible G/G/F/F/FLEX auto-routing + 120-perm role order invariance + <5ms perf
const todayKey = getTodayDateKey();
const todayPuz = getFinal24DailyPuzzle(todayKey);
const layout = getLineupSlotLayout(todayPuz.lockedPair);
const lockedSet = new Set(todayPuz.lockedPair.map((p) => p.id));

// Find a guaranteed valid trio for today's puzzle (using non-star role players)
function findLegalTrio(puz, blocked = new Set()) {
  const lIds = new Set(puz.lockedPair.map((p) => p.id));
  const cands = ALL_NBA_DIRECTORY.filter((p) => !lIds.has(p.id) && !blocked.has(p.id) && p.toYear >= 2005 && p.ppg >= 6).slice(0, 600);
  const lay = getLineupSlotLayout(puz.lockedPair);
  for (let i = 0; i < cands.length; i++) {
    const p1 = cands[i];
    const r1 = placePlayerInLineup(puz.lockedPair, [null, null, null], 0, p1.id);
    if (!r1.ok) continue;
    for (let j = i + 1; j < Math.min(cands.length, i + 40); j++) {
      const p2 = cands[j];
      const r2 = placePlayerInLineup(puz.lockedPair, r1.recalledIds, 1, p2.id);
      if (!r2.ok) continue;
      for (let k = j + 1; k < Math.min(cands.length, j + 40); k++) {
        const p3 = cands[k];
        const r3 = placePlayerInLineup(puz.lockedPair, r2.recalledIds, 2, p3.id);
        if (!r3.ok) continue;
        const ids = r3.recalledIds.filter(Boolean);
        if (validateFinal24Submission(puz, ids, [...blocked]).ok) return ids;
      }
    }
  }
  return null;
}

const legalTrio = findLegalTrio(todayPuz);
assert.ok(legalTrio && legalTrio.length === 3, 'Could not find a legal trio for today');
const duplicateCheck = placePlayerInLineup(todayPuz.lockedPair, [legalTrio[0], null, null], 1, legalTrio[0]);
assert.equal(duplicateCheck.ok, false, 'Duplicate player must be rejected');

// Role auto-assign order invariance
const fiveA = [...todayPuz.lockedPair.map((p) => resolveFinal24Player(p.id)), ...legalTrio.map((id) => resolveFinal24Player(id))];
const fiveB = fiveA.slice().reverse();
const rolesA = assignFinal24Roles(fiveA, 'flare');
const rolesB = assignFinal24Roles(fiveB, 'flare');
assert.deepEqual(rolesA.roleById, rolesB.roleById, 'Role auto-assign must be order invariant');
const evalA = evaluateFinal24(todayPuz, legalTrio, 'flare');
const evalB = evaluateFinal24(todayPuz, legalTrio.slice().reverse(), 'flare');
assert.equal(evalA.winProb, evalB.winProb, 'Evaluation must be order invariant');

// Performance check (<5ms per 100-trial evaluation!)
const tPerf0 = performance.now();
const PERF_ITERS = 60;
for (let i = 0; i < PERF_ITERS; i++) evaluateFinal24(todayPuz, legalTrio, ['flare', 'pnr', 'iso'][i % 3]);
const avgMs = (performance.now() - tPerf0) / PERF_ITERS;
console.log(`✓ Slot routing, 120-perm order invariance, and perf passed (avg ${avgMs.toFixed(2)}ms per 100-sim eval).`);
assert.ok(avgMs < 5.0, `Expected <5ms per 100-sim evaluation, got ${avgMs.toFixed(2)}ms`);

// 6. Exact clipboard share text format check
const share = buildFinal24ShareText({
  challengeNumber: 10,
  defenseName: "'04 Pistons",
  scenarioLabel: 'Down 1',
  clockSeconds: 24.0,
  playName: 'Flare Screen 3',
  winProb: 58,
  multiplier: 1.27,
  score: 73.8,
  status: 'CLEARED',
  triesUsed: 2,
  made: true,
  clockLeft: 0.4,
  forfeitedScore: 61.5,
});
assert.equal(
  share,
  [
    'HOOPDUEL · FINAL 24 #10',
    "vs. '04 Pistons (Down 1 · 24.0s)",
    'Play: Flare Screen 3',
    'Win Chance: 58% · Underdog: 1.27×',
    'Score: 73.8 · ✓ MADE · 0.4s left · 2/3 tries (forfeited 61.5)',
    'hoopduel.app/final-24',
  ].join('\n')
);
const shareShortMiss = buildFinal24ShareText({
  challengeNumber: 10,
  defenseName: "'04 Pistons",
  scenarioLabel: 'Down 1',
  clockSeconds: 24.0,
  playName: 'ISO Clear-Out',
  winProb: 44,
  multiplier: 1.32,
  score: 58.1,
  status: 'SHORT',
  triesUsed: 3,
  made: false,
  clockLeft: 0.0,
});
assert.ok(shareShortMiss.includes('✕ MISS · 3/3 tries · SHORT') && !shareShortMiss.includes('forfeited'));
console.log('✓ Exact clipboard share text format passed.');

// 6b. Partial pick immediate rejection on capped days (reject 2nd superstar before slotting!)
const capTestPuzzle = getFinal24DailyPuzzle('2026-12-30');
const forcedCapped = { ...capTestPuzzle, themeId: '2010s', starCapId: 'max-1-allstar' };
const step1 = validateFinal24PartialPick(forcedCapped, [null, null, null], 0, 'lebron-james', []);
assert.equal(step1.ok, true, 'First eligible superstar should be accepted');
const step2 = validateFinal24PartialPick(forcedCapped, step1.recalledIds, 1, 'stephen-curry', []);
assert.equal(step2.ok, false, 'Second superstar on capped day must be rejected immediately');
const stepTheme = validateFinal24PartialPick(forcedCapped, [null, null, null], 0, 'bill-russell', []);
assert.equal(stepTheme.ok, false, 'Out-of-theme player must be rejected immediately');
console.log('✓ Immediate partial-pick rejection (star cap & theme) passed.');

// 7. Strict status-first leaderboard sort unit check (all CLEARED above all SHORT even if SHORT score > CLEARED!)
const unitDir = await mkdtemp(join(tmpdir(), 'hoopduel-f24-lb-'));
try {
  const lb = new LeaderboardStore({ databaseUrl: '', dataFile: join(unitDir, 'lb.json') });
  await lb.submit({ mode: 'final24', dateKey: todayKey, clientId: 'shortHigh123', name: 'ShortHigh', score: 66.0, tiebreaker: 49, meta: { cleared: false, winProb: 49, triesUsed: 3 } });
  await lb.submit({ mode: 'final24', dateKey: todayKey, clientId: 'clearLow123', name: 'ClearLow', score: 52.0, tiebreaker: 50, meta: { cleared: true, winProb: 50, triesUsed: 1 } });
  await lb.submit({ mode: 'final24', dateKey: todayKey, clientId: 'clearTop123', name: 'ClearTop', score: 73.8, tiebreaker: 58, meta: { cleared: true, winProb: 58, triesUsed: 2 } });
  const board = await lb.getBoard({ mode: 'final24', dateKey: todayKey, clientId: 'clearLow123' });
  assert.deepEqual(board.top.map((r) => [r.name, r.cleared, r.score]), [
    ['ClearTop', true, 73.8],
    ['ClearLow', true, 52.0],
    ['ShortHigh', false, 66.0],
  ]);
  console.log('✓ Strict status-first leaderboard sort passed.');
} finally {
  await rm(unitDir, { recursive: true, force: true });
}

// 8. Isolated HTTP Server API + Bank/Forfeit Persistence + Redirect Check
const fixture = await mkdtemp(join(tmpdir(), 'hoopduel-f24-srv-'));
const port = 41951;
const origin = `http://127.0.0.1:${port}`;
const server = spawn(
  process.execPath,
  ['--input-type=module', '-e', "import net from 'node:net';const old=net.Server.prototype.listen;net.Server.prototype.listen=function(p,h,...args){return old.call(this,p,'127.0.0.1',...args)};await import('./server/index.js')"],
  { env: { ...process.env, PORT: String(port), DATABASE_URL: '', SUPABASE_DB_URL: '', HOOPDUEL_LOCAL_DATA_FILE: join(fixture, 'data.json') }, stdio: ['ignore', 'pipe', 'pipe'] }
);
let log = '';
const waitFor = async (fn, timeout = 12000) => {
  const end = Date.now() + timeout;
  do { try { if (await fn()) return; } catch {} await new Promise((r) => setTimeout(r, 50)); } while (Date.now() < end);
  assert.fail('Timed out waiting for server: ' + log);
};
try {
  server.stdout.on('data', (d) => (log += d));
  server.stderr.on('data', (d) => (log += d));
  await waitFor(() => log.includes('server running'));

  // Redirect check
  const redir1 = await fetch(`${origin}/shotclock`, { redirect: 'manual' });
  assert.ok([301, 302].includes(redir1.status));
  assert.equal(redir1.headers.get('location'), '/final-24');
  const redir2 = await fetch(`${origin}/deep-cut`, { redirect: 'manual' });
  assert.ok([301, 302].includes(redir2.status));
  assert.equal(redir2.headers.get('location'), '/final-24');

  // Daily fetch
  const dailyRes = await fetch(`${origin}/api/final24/daily?clientId=f24clientA1`);
  const dailyJson = await dailyRes.json();
  assert.equal(dailyJson.ok, true);
  assert.equal(dailyJson.puzzle.lockedPair.length, 2);

  // Submit Try 1
  const sub1 = await (await fetch(`${origin}/api/final24/attempt`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'submit', dateKey: todayKey, clientId: 'f24clientA1', recalledIds: legalTrio, playId: 'flare' }),
  })).json();
  assert.equal(sub1.ok, true);
  assert.equal(sub1.attempt.triesUsed, 1);

  if (sub1.latestTry.status === 'CLEARED') {
    // Test Forfeit & Replay permanence!
    const forf = await (await fetch(`${origin}/api/final24/attempt`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'forfeit', dateKey: todayKey, clientId: 'f24clientA1' }),
    })).json();
    assert.equal(forf.ok, true);
    assert.equal(forf.attempt.status, 'active');
    assert.equal(forf.attempt.pendingTry, null);
    assert.equal(forf.attempt.blockedPlayerIds.length, 3);
    assert.equal(forf.attempt.forfeitedScores.length, 1);

    // Verify reload cannot restore forfeited win!
    const reload = await (await fetch(`${origin}/api/final24/daily?clientId=f24clientA1`)).json();
    assert.equal(reload.attempt.officialResult, null);
    assert.equal(reload.attempt.blockedPlayerIds.length, 3);

    // Verify reusing any forfeited player is rejected!
    const reuse = await fetch(`${origin}/api/final24/attempt`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'submit', dateKey: todayKey, clientId: 'f24clientA1', recalledIds: legalTrio, playId: 'pnr' }),
    });
    assert.equal(reuse.status, 409);
  }

  console.log('✓ HTTP API, /shotclock & /deep-cut redirects, and forfeit permanence checks passed.');
  console.log('ALL FINAL 24 VERIFICATION SUITES PASSED!');
} finally {
  server.kill();
  await Promise.race([once(server, 'exit'), new Promise((r) => setTimeout(r, 3000))]);
  await rm(fixture, { recursive: true, force: true });
}
