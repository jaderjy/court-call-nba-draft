// Mastery Ledgers: stamping rules, totals, guest claim, and the saved-run queries.
// Set HOOPDUEL_PG_TEST_URL (a local database named hoopduel_audit*) to also check the Postgres queries.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LeaderboardStore } from '../server/leaderboardStore.js';
import { applyFinal24Action, newFinal24Attempt } from '../server/final24Attempt.js';
import { buildMasteryLedgers, getMasteryToday } from '../server/masteryLedgers.js';
import { BOARDS, RULES, getDynastySchedule } from '../server/dynastyVariety.js';
import { FINAL24_DOWN2_START, FINAL24_STRONG_CLEAR_WIN_PROB, HISTORICAL_DEFENSES } from '../shared/final24Engine.js';

const stampedIds = (ledger) => ledger.items.filter((i) => i.stampedOn).map((i) => i.id);

// 1. Totals follow the catalogs; every rule, board and defense comes up within 18 months of dailies
{
  const empty = buildMasteryLedgers();
  assert.deepEqual(
    [empty.houseRules.total, empty.boardLayouts.total, empty.defenses.total],
    [RULES.length, BOARDS.length, HISTORICAL_DEFENSES.length]
  );
  assert.equal(empty.houseRules.stamped + empty.boardLayouts.stamped + empty.defenses.stamped, 0);
  const seen = { rules: new Set(), boards: new Set(), defenses: new Set() };
  for (let i = 0; i < 550; i++) {
    const t = getMasteryToday(new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10));
    seen.rules.add(t.houseRuleId); seen.boards.add(t.boardLayoutId); seen.defenses.add(t.defenseId);
  }
  assert.deepEqual([seen.rules.size, seen.boards.size, seen.defenses.size], [RULES.length, BOARDS.length, HISTORICAL_DEFENSES.length]);
}

// The bar players see is the one that day's run is judged by
{
  const shownBar = (dateKey) => buildMasteryLedgers({ dateKey }).strongClearWinProb;
  const dayBefore = new Date(Date.parse(FINAL24_DOWN2_START) - 86_400_000).toISOString().slice(0, 10);
  assert.equal(shownBar(dayBefore), 70);
  assert.equal(shownBar(FINAL24_DOWN2_START), FINAL24_STRONG_CLEAR_WIN_PROB);
}

// 2. Stamps: ids first, then old display names, then the date's schedule; repeats count once
{
  const date = '2026-12-29';
  const { rule, board } = getDynastySchedule('daily', date);
  const l = buildMasteryLedgers({
    ringMilestones: [
      { dateKey: '2026-12-27', meta: { houseRuleId: 'R18', boardLayoutId: 'B09' } },
      { dateKey: '2026-12-26', meta: { houseRule: 'Dead Legs', boardLayout: 'Center Tax' } },
    ],
    ringDates: ['2026-12-26', '2026-12-27', date],
  });
  assert.deepEqual(new Set(stampedIds(l.houseRules)), new Set(['R18', rule.id]));
  assert.deepEqual(new Set(stampedIds(l.boardLayouts)), new Set(['B09', board.id]));
  assert.equal(l.houseRules.items.find((i) => i.id === 'R18').stampedOn, '2026-12-26');

  const f = buildMasteryLedgers({
    final24Runs: [
      { dateKey: '2026-12-29', winProb: 70, defenseId: null }, // #10, original rotation -> first defense
      { dateKey: '2026-12-30', winProb: 69, defenseId: null },
      { dateKey: '2027-03-01', winProb: 40, defenseId: '2017-gsw', strongClear: true },
      { dateKey: '2027-03-02', winProb: 95, defenseId: '2024-min', strongClear: false },
    ],
  });
  assert.deepEqual(stampedIds(f.defenses), ['2004-det', '2017-gsw']);
}

// 3. A finished Final 24 run saves its defense, and a strong clear from any counted try
{
  const date = '2027-01-01';
  const finish = (winProbs, { forfeited = 0, targetWinProb = 50 } = {}) => {
    const state = newFinal24Attempt(date);
    state.tries = winProbs.map((winProb, i) => ({ tryNumber: i + 1, winProb, targetWinProb, score: 50 + i }));
    state.lastForfeitTryIndex = forfeited;
    state.version = 'f24-attempt-v1'; // an undecided run from the old bank-or-forfeit rules is finalized on its next action
    state.status = 'pending_decision';
    state.pendingTry = state.tries.at(-1);
    applyFinal24Action(state, { type: 'bank' }, { dateKey: date });
    assert.equal(state.officialResult.defenseId, getMasteryToday(date).defenseId);
    return state.officialResult.strongClear;
  };
  assert.equal(finish([69]), false);
  assert.equal(finish([70]), true);
  assert.equal(finish([80, 55]), true);
  assert.equal(finish([80, 55], { forfeited: 1 }), false);
  assert.equal(finish([FINAL24_STRONG_CLEAR_WIN_PROB], { targetWinProb: 40 }), true);
  assert.equal(finish([FINAL24_STRONG_CLEAR_WIN_PROB - 1], { targetWinProb: 40 }), false);
}
console.log('Mastery stamping rules passed.');

// 4. Saved runs: only the player's own finished runs count, and a guest's stamps move to their account
async function verifyStore(store, label) {
  const run = Date.now().toString(36);
  const guest = `guest_mastery_${run}`;
  const userId = `user_mastery_${run}`;
  const saveRun = (method, dateKey, clientId, state) =>
    store[method](dateKey, clientId, state, (s) => s, {});
  const final24 = (strongClear, status = 'complete') => ({
    status, tries: [], officialResult: { winProb: 80, score: 80, defenseId: '2013-mia', strongClear },
  });

  await saveRun('updateDynastyAttempt', '2026-12-28', guest, { version: 30, status: 'complete', rings: 1 });
  await saveRun('updateDynastyAttempt', '2026-12-29', guest, { version: 30, status: 'complete', rings: 0 });
  await store.recordDynastyMilestones({
    clientId: guest, dateKey: '2026-12-28', rings: 1, houseRuleId: 'R18', boardLayoutId: 'B09',
  });
  await saveRun('updateFinal24Attempt', '2026-12-28', guest, final24(true));
  await saveRun('updateFinal24Attempt', '2026-12-29', guest, { ...final24(true, 'active'), officialResult: null });
  await saveRun('updateFinal24Attempt', '2026-12-28', `other_${run}`, final24(true));

  const check = (l, expected) => assert.deepEqual(
    [stampedIds(l.houseRules), stampedIds(l.boardLayouts), stampedIds(l.defenses)], expected
  );
  const earned = [['R18'], ['B09'], ['2013-mia']];
  check(await store.getMasteryLedgers({ clientId: guest }), earned);
  check(await store.getMasteryLedgers({ clientId: `nobody_${run}` }), [[], [], []]);
  check(await store.getMasteryLedgers(), [[], [], []]);

  await store.ensureProfile({ userId, displayName: 'Mastery' });
  const claim = await store.claimGuestIntoAccount({ userId, clientId: guest });
  assert.equal(claim.ok, true);
  check(await store.getMasteryLedgers({ userId }), earned);
  check(await store.getMasteryLedgers({ clientId: guest }), [[], [], []]);
  await store.deleteProfile(userId);
  console.log(`Mastery saved-run checks passed (${label}).`);
}

const dir = await mkdtemp(join(tmpdir(), 'hoopduel-mastery-'));
try {
  await verifyStore(new LeaderboardStore({ databaseUrl: '', dataFile: join(dir, 'leaderboards.json') }), 'file');
} finally {
  await rm(dir, { recursive: true, force: true });
}

const pgUrl = process.env.HOOPDUEL_PG_TEST_URL;
if (pgUrl) {
  const { hostname, pathname } = new URL(pgUrl);
  assert.ok(['localhost', '127.0.0.1'].includes(hostname) && pathname.startsWith('/hoopduel_audit'), 'Use a local hoopduel_audit* database.');
  const store = new LeaderboardStore({ databaseUrl: pgUrl });
  try {
    await verifyStore(store, 'postgres');
  } finally {
    await store.close();
  }
}
