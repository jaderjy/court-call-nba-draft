import assert from 'node:assert/strict';
import { LeaderboardStore } from '../server/leaderboardStore.js';
import { applyShotclockAction, newShotclockAttempt } from '../server/rankedDaily.js';

const url = new URL(process.env.HOOPDUEL_PG_TEST_URL);
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname));
assert.ok(url.pathname.startsWith('/hoopduel_audit'), 'Use the disposable audit database');
const store = new LeaderboardStore({ databaseUrl: url.href });
const unavailable = new LeaderboardStore({ databaseUrl: new URL('/hoopduel_missing_database', url).href });
try {
  assert.equal(await unavailable.init(), 'degraded');
  await assert.rejects(unavailable.recordLeagueMatch('FIXTURE', [{ name: 'A' }], 'MFAIL'));
  assert.equal(await store.init(), 'postgres');
  const scope = 'AUDITPG';
  const rows = [
    { playerKey: 'fixtureMember1', name: 'Alex Doe', won: true, ovr: 87 },
    { playerKey: 'fixtureMember2', name: 'alexdoe', won: false, ovr: 86 },
  ];
  await store.pool.query("ALTER TABLE league_standings ADD CHECK (display_name <> 'alexdoe')");
  await assert.rejects(store.recordLeagueMatch(scope, rows, 'MROLLBACK'));
  assert.equal((await store.getLeagueStandings(scope)).length, 0, 'Second failure rolls back every seat');
  await store.pool.query('ALTER TABLE league_standings DROP CONSTRAINT league_standings_display_name_check');
  await Promise.all([store.recordLeagueMatch(scope, rows, 'MROLLBACK'), store.recordLeagueMatch(scope, rows, 'MROLLBACK')]);
  const saved = await store.getLeagueStandings(scope);
  assert.equal(saved.length, 2);
  assert.ok(saved.every(row => row.draftsPlayed === 1));
  assert.equal(saved.find(row => row.titles === 1).name, 'Alex Doe');

  const payload = {
    mode: 'open-auction',
    championId: 'coach-a',
    championName: 'A',
    teams: [{ id: 'coach-a', name: 'A' }, { id: 'coach-b', name: 'B' }],
    series: { teamA: { id: 'coach-a', name: 'A' }, teamB: { id: 'coach-b', name: 'B' }, games: [{ scoreA: 100, scoreB: 90 }] },
  };
  const results = await Promise.all([store.saveMatchRecap(payload, 'MPOSTGRES'), store.saveMatchRecap(payload, 'MPOSTGRES')]);
  assert.ok(results.every(row => row.id === 'MPOSTGRES'));
  await Promise.all(Array.from({ length: 20 }, (_, i) => store.voteMatchRecap('MPOSTGRES', `fixtureVoter${i}`, 'coach-a')));
  const voted = await store.voteMatchRecap('MPOSTGRES', 'fixtureVoter0', 'coach-b');
  assert.deepEqual(voted.voteCounts, { 'coach-a': 19, 'coach-b': 1 });
  assert.equal(voted.totalVotes, 20);

  await store.pool.query(`
    INSERT INTO daily_leaderboard_entries
    (mode, date_key, scope_key, client_id, name, score, tiebreaker, meta, updated_at)
    SELECT 'deep-cut', '2026-12-28', '', 'fixtureBoard' || i, 'Fixture', 700-(i%700), 0, '{}', i
    FROM generate_series(1, 20000) i
  `);
  const board = await store.getBoard({ mode: 'deep-cut', dateKey: '2026-12-28', clientId: 'fixtureBoard20000' });
  assert.equal(board.totalEntries, 20_000);
  assert.equal(board.top.length, 20);
  assert.ok(board.myRank > 20);
  assert.equal(board.top[0].updatedAt, 700, 'Tied scores preserve earliest update');
  const post = {
    mode: 'dynasty', dateKey: '2026-12-28', clientId: 'fixtureDynasty', name: 'Gouache',
    groupCode: 'GROUPONLY', scoped: true, score: 2, tiebreaker: 4000, meta: { gamesRecord: '4-5', finalOvr: 88 },
  };
  const dynasty = await store.submit(post);
  assert.equal(dynasty.myRank, 1);
  assert.equal(dynasty.entry.meta.finalOvr, undefined);
  assert.equal(dynasty.entry.tiebreaker, 0);
  assert.equal((await store.getBoard({ mode: 'dynasty', dateKey: post.dateKey })).totalEntries, 0);
  assert.equal((await store.submit({ ...post, score: 3 })).conflict, true);
  const day = '2026-12-28';
  const clientId = 'fixtureRankedTiming';
  const now = 10_000;
  const command = (type, revision, at, source = store) => source.updateShotclockAttempt(
    day, clientId, type === 'start' ? newShotclockAttempt(at) : null,
    state => applyShotclockAction(state, { type, revision }, { dateKey: day, now: at })
  );
  const start = await command('start', undefined, now);
  assert.equal(start.timeLeft, 25_000);
  const replayedStarts = await Promise.all([command('start', undefined, now + 5_000), command('start', undefined, now + 5_000)]);
  assert.ok(replayedStarts.every(attempt => attempt.timeLeft === 20_000));
  const duplicateSkips = await Promise.all([command('skip', 0, now + 6_000), command('skip', 0, now + 6_000)]);
  assert.ok(duplicateSkips.every(attempt => attempt.revision === 1 && attempt.entries.length === 1));
  unavailable.databaseUrl = url.href;
  assert.equal(await unavailable.init(), 'postgres');
  const resumed = await command('sync', undefined, now + 8_000, unavailable);
  assert.equal(resumed.status, 'review');
  assert.deepEqual(resumed.entries, [{ id: null, skipped: true }]);
  console.log('PostgreSQL verified: degraded startup and recovery, league rollback and retry, stable seat identities, 20 concurrent recap votes, bounded 20,000-row standings, group-only daily receipts, and durable ranked timing with duplicate commands.');
} finally {
  await Promise.all([store.close(), unavailable.close()]);
}
