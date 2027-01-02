// Final 24 card draft server run verification suite
// Usage: node scripts/verify-final24-draft-run.mjs

import { HISTORICAL_DEFENSES, resolveDefense } from '../shared/final24Engine.js';
import { heightLabel } from '../server/final24Draft.js';
import { defenderName, defenderPositions } from '../server/final24DraftRun.js';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { getTodayDateKey } from '../shared/dailyCalendar.js';
import { LeaderboardStore } from '../server/leaderboardStore.js';
import { buildFrontOffice } from '../server/frontOffice.js';
import { FINAL24_SEASON_STATS } from '../server/final24SeasonStats.js';
import { FINAL24_DRAFT_START, buildDailyPuzzle, publicCard } from '../server/final24Draft.js';
import { applyFinal24DraftAction, playerSeasonStats } from '../server/final24DraftRun.js';
import { ALL_NBA_DIRECTORY } from '../shared/soloEngine.js';

const fixture = await mkdtemp(join(tmpdir(), 'hoopduel-f24-draft-run-'));
const dataFile = join(fixture, 'data.json');
const today = getTodayDateKey();

function mergeCookies(jar, res) {
  const list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  for (const raw of list) {
    const first = raw.split(';')[0];
    const eq = first.indexOf('=');
    if (eq <= 0) continue;
    const key = first.slice(0, eq).trim();
    const val = first.slice(eq + 1).trim();
    if (/max-age=0/i.test(raw) || val === '') delete jar[key];
    else jar[key] = val;
  }
}

function cookieHeader(jar) {
  return Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
}

function startServer(port, extraEnv = {}) {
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
        NODE_ENV: 'development',
        PORT: String(port),
        AUTH_TEST_MODE: '1',
        SUPABASE_URL: '',
        SUPABASE_ANON_KEY: '',
        SUPABASE_SERVICE_ROLE_KEY: '',
        DATABASE_URL: '',
        SUPABASE_DB_URL: '',
        HOOPDUEL_LOCAL_DATA_FILE: dataFile,
        ...extraEnv,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );
  let log = '';
  server.stdout.on('data', (d) => (log += d));
  server.stderr.on('data', (d) => (log += d));

  const origin = `http://127.0.0.1:${port}`;
  const ready = (async () => {
    const end = Date.now() + 15000;
    while (Date.now() < end) {
      try {
        const res = await fetch(`${origin}/api/health`);
        if (res.ok) return;
      } catch {}
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error(`Timed out waiting for server on ${port}: ${log}`);
  })();

  const req = async (path, { method = 'GET', body, jar = {} } = {}) => {
    const headers = { Accept: 'application/json' };
    const cookie = cookieHeader(jar);
    if (cookie) headers.Cookie = cookie;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(`${origin}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    mergeCookies(jar, res);
    const json = await res.json().catch(() => null);
    return { status: res.status, json, jar };
  };

  const stop = async () => {
    if (server.exitCode !== null) return;
    server.kill('SIGTERM');
    await Promise.race([once(server, 'exit'), new Promise((r) => setTimeout(r, 3000))]);
    if (server.exitCode === null) server.kill('SIGKILL');
  };

  return { origin, ready, req, stop, getLog: () => log };
}

function assertNoLeaks(payload, forbiddenCardIds, stageLabel) {
  const serialized = JSON.stringify(payload);
  for (const id of forbiddenCardIds) {
    assert.ok(!serialized.includes(`"${id}"`), `${stageLabel}: leaked future/unseen card id ${id}`);
  }
  assert.ok(!serialized.includes('"grades"'), `${stageLabel}: leaked grades before done`);
  assert.ok(!serialized.includes('"High"'), `${stageLabel}: leaked High grade before done`);
  assert.ok(!serialized.includes('"Some"'), `${stageLabel}: leaked Some grade before done`);
  assert.ok(!serialized.includes('"Low"'), `${stageLabel}: leaked Low grade before done`);
  assert.ok(!serialized.includes('"bestPlay"'), `${stageLabel}: leaked bestPlay before done`);
  assert.ok(!serialized.includes('"results"'), `${stageLabel}: leaked puzzle.key.results`);
  assert.ok(!serialized.includes('"values"'), `${stageLabel}: leaked puzzle.values`);
  assert.ok(!serialized.includes('"parts"'), `${stageLabel}: leaked parts before done`);
  assert.ok(!serialized.includes('"averages"'), `${stageLabel}: leaked averages before done`);
  assert.ok(!serialized.includes('"reason"'), `${stageLabel}: leaked reason before done`);
  // Check every visible card only has the 5 allowed public fields
  const checkCards = (cards) => {
    if (!Array.isArray(cards)) return;
    for (const c of cards) {
      assert.deepEqual(Object.keys(c).sort(), ['height', 'id', 'name', 'position', 'season'], `${stageLabel}: extra card keys`);
    }
  };
  checkCards(payload?.run?.locked);
  checkCards(payload?.run?.picks);
  checkCards(payload?.run?.options);
  checkCards(payload?.run?.pack);
}

let srv = null;
try {
  // ---------- Phase 1: New-rules server starting today ----------
  srv = startServer(21961, { FINAL24_DRAFT_START_TEST: today });
  await srv.ready;

  // Trigger daily puzzle generation & read stored puzzle to know exact unseen card IDs for leak tests
  const jar1 = {};
  const init1 = await srv.req('/api/final24/daily', { jar: jar1 });
  assert.equal(init1.status, 200);
  assert.equal(init1.json.version, 'f24-draft-v1');
  assert.equal(init1.json.dateKey, today);
  assert.equal(init1.json.run.stage, 'round1');

  const rawStore = JSON.parse(await readFile(dataFile, 'utf8'));
  const savedPuzzle = rawStore._final24DraftPuzzles?.[today]?.puzzle;
  assert.ok(savedPuzzle, 'Daily puzzle must be saved to _final24DraftPuzzles');
  const [r1Ids, r2Ids, r3Ids] = savedPuzzle.rounds;
  const packIds = savedPuzzle.pack;

  // Leak check at round1
  assertNoLeaks(init1.json, [...r2Ids, ...r3Ids, ...packIds], 'GET round1');

  // --- Full one-try run + reload at every stage + repeat idempotency + two-tab conflict ---
  const startRes = await srv.req('/api/final24/attempt', {
    method: 'POST',
    body: { type: 'start', dateKey: today },
    jar: jar1,
  });
  assert.equal(startRes.status, 200);
  assert.equal(startRes.json.run.stage, 'round1');
  assertNoLeaks(startRes.json, [...r2Ids, ...r3Ids, ...packIds], 'start round1');

  // Invalid card id in round 1 -> 400
  const badPick = await srv.req('/api/final24/attempt', {
    method: 'POST',
    body: { type: 'pick', dateKey: today, round: 1, playerId: r2Ids[0] },
    jar: jar1,
  });
  assert.equal(badPick.status, 400);

  // Pick round 1
  const p1 = await srv.req('/api/final24/attempt', {
    method: 'POST',
    body: { type: 'pick', dateKey: today, round: 1, playerId: r1Ids[0] },
    jar: jar1,
  });
  assert.equal(p1.status, 200);
  assert.equal(p1.json.run.stage, 'round2');
  const revAfterP1 = p1.json.run.revision;
  assertNoLeaks(p1.json, [...r3Ids, ...packIds], 'round2');

  // Repeat same pick -> 200, revision unchanged
  const p1Repeat = await srv.req('/api/final24/attempt', {
    method: 'POST',
    body: { type: 'pick', dateKey: today, round: 1, playerId: r1Ids[0] },
    jar: jar1,
  });
  assert.equal(p1Repeat.status, 200);
  assert.equal(p1Repeat.json.run.revision, revAfterP1);

  // Second tab sends different pick for round 1 -> 409 with current run, revision unchanged
  const p1Tab2 = await srv.req('/api/final24/attempt', {
    method: 'POST',
    body: { type: 'pick', dateKey: today, round: 1, playerId: r1Ids[1] },
    jar: jar1,
  });
  assert.equal(p1Tab2.status, 409);
  assert.equal(p1Tab2.json.run.stage, 'round2');
  assert.equal(p1Tab2.json.run.picks[0].id, r1Ids[0]);
  assert.equal(p1Tab2.json.run.revision, revAfterP1);

  // Reload at round2
  const reloadR2 = await srv.req('/api/final24/daily', { jar: jar1 });
  assert.equal(reloadR2.json.run.stage, 'round2');
  assertNoLeaks(reloadR2.json, [...r3Ids, ...packIds], 'reload round2');

  // Pick round 2 & round 3
  const p2 = await srv.req('/api/final24/attempt', {
    method: 'POST',
    body: { type: 'pick', dateKey: today, round: 2, playerId: r2Ids[0] },
    jar: jar1,
  });
  assert.equal(p2.status, 200);
  assert.equal(p2.json.run.stage, 'round3');
  assertNoLeaks(p2.json, packIds, 'round3');

  const reloadR3 = await srv.req('/api/final24/daily', { jar: jar1 });
  assert.equal(reloadR3.json.run.stage, 'round3');

  const p3 = await srv.req('/api/final24/attempt', {
    method: 'POST',
    body: { type: 'pick', dateKey: today, round: 3, playerId: r3Ids[0] },
    jar: jar1,
  });
  assert.equal(p3.status, 200);
  assert.equal(p3.json.run.stage, 'setup1');
  assertNoLeaks(p3.json, packIds, 'setup1');

  const reloadSetup1 = await srv.req('/api/final24/daily', { jar: jar1 });
  assert.equal(reloadSetup1.json.run.stage, 'setup1');

  // Invalid shooter not in five -> 400
  const badShooter = await srv.req('/api/final24/attempt', {
    method: 'POST',
    body: { type: 'play', dateKey: today, attempt: 1, shooterId: packIds[0], call: 'three' },
    jar: jar1,
  });
  assert.equal(badShooter.status, 400);

  // Play attempt 1 -> review, and streak counts immediately!
  const play1 = await srv.req('/api/final24/attempt', {
    method: 'POST',
    body: { type: 'play', dateKey: today, attempt: 1, shooterId: r1Ids[0], call: 'three' },
    jar: jar1,
  });
  assert.equal(play1.status, 200);
  assert.equal(play1.json.run.stage, 'review');
  assert.equal(play1.json.run.status, 'active');
  assert.ok(Number.isInteger(play1.json.run.review.score));
  assert.equal(play1.json.run.review.histogram.length, 20);
  assert.ok(play1.json.streak?.currentStreak >= 1, 'Daily streak must count from first play');
  assertNoLeaks(play1.json, packIds, 'review');

  const reloadReview = await srv.req('/api/final24/daily', { jar: jar1 });
  assert.equal(reloadReview.json.run.stage, 'review');
  assert.equal(reloadReview.json.run.review.score, play1.json.run.review.score);

  // Keep -> done
  const keepRes = await srv.req('/api/final24/attempt', {
    method: 'POST',
    body: { type: 'keep', dateKey: today },
    jar: jar1,
  });
  assert.equal(keepRes.status, 200);
  assert.equal(keepRes.json.run.stage, 'done');
  assert.equal(keepRes.json.run.status, 'complete');
  assert.equal(keepRes.json.run.final.score, play1.json.run.review.score);
  assert.equal(keepRes.json.run.final.triesUsed, 1);
  assert.equal(keepRes.json.run.final.givenUpScore, null);
  assert.equal(keepRes.json.run.final.cardsSeen.length, 14, 'One-try run saw 2 locked + 12 round cards');
  assert.ok(!/Career/i.test(JSON.stringify(keepRes.json.run.final.cardsSeen)), 'Season stats must not contain the word Career');
  for (const card of keepRes.json.run.final.cardsSeen) {
    assert.equal(typeof card.stats?.ppg, 'number', `${card.id}: missing ppg`);
    assert.equal(typeof card.stats?.rpg, 'number', `${card.id}: missing rpg`);
    assert.equal(typeof card.stats?.apg, 'number', `${card.id}: missing apg`);
    assert.ok(card.stats?.threePct === null || typeof card.stats?.threePct === 'number', `${card.id}: invalid threePct`);
  }
  assert.ok(!JSON.stringify(keepRes.json).includes('"results"'), 'Never expose raw formula results at done');
  assert.ok(!JSON.stringify(keepRes.json).includes('"values"'), 'Never expose raw puzzle values at done');
  // Repeat keep -> 200 idempotent
  const keepRepeat = await srv.req('/api/final24/attempt', {
    method: 'POST',
    body: { type: 'keep', dateKey: today },
    jar: jar1,
  });
  assert.equal(keepRepeat.status, 200);
  assert.equal(keepRepeat.json.run.revision, keepRes.json.run.revision);
  // Trying giveUp after keep -> 409
  const badGiveUp = await srv.req('/api/final24/attempt', {
    method: 'POST',
    body: { type: 'giveUp', dateKey: today },
    jar: jar1,
  });
  assert.equal(badGiveUp.status, 409);
  console.log('✓ Full one-try run, reload at every stage, repeat idempotency, two-tab conflict & zero leaks passed.');

  // --- Full two-try run with giveUp, drop, pack, take, setup2, plus "Change something first." ---
  const jar2 = {};
  await srv.req('/api/final24/daily', { jar: jar2 });
  await srv.req('/api/final24/attempt', { method: 'POST', body: { type: 'pick', dateKey: today, round: 1, playerId: r1Ids[1] }, jar: jar2 });
  await srv.req('/api/final24/attempt', { method: 'POST', body: { type: 'pick', dateKey: today, round: 2, playerId: r2Ids[1] }, jar: jar2 });
  await srv.req('/api/final24/attempt', { method: 'POST', body: { type: 'pick', dateKey: today, round: 3, playerId: r3Ids[1] }, jar: jar2 });
  const p2_1 = await srv.req('/api/final24/attempt', {
    method: 'POST',
    body: { type: 'play', dateKey: today, attempt: 1, shooterId: r1Ids[1], call: 'two' },
    jar: jar2,
  });
  const givenUpScore = p2_1.json.run.review.score;

  // Give up -> second; first score must NEVER come back before done
  const gu = await srv.req('/api/final24/attempt', {
    method: 'POST',
    body: { type: 'giveUp', dateKey: today },
    jar: jar2,
  });
  assert.equal(gu.status, 200);
  assert.equal(gu.json.run.stage, 'second');
  assert.equal(gu.json.run.review, undefined, 'Given-up score must not be returned in second');
  assertNoLeaks(gu.json, packIds, 'second');

  const reloadSecond = await srv.req('/api/final24/daily', { jar: jar2 });
  assert.equal(reloadSecond.json.run.stage, 'second');
  assert.equal(reloadSecond.json.run.review, undefined, 'Reload in second must not return given-up score');
  assert.equal(reloadSecond.json.run.final, undefined);

  // Same five, same shooter, same call -> 400 "Change something first.", revision unchanged
  const revSecond = reloadSecond.json.run.revision;
  const samePlay = await srv.req('/api/final24/attempt', {
    method: 'POST',
    body: { type: 'play', dateKey: today, attempt: 2, shooterId: r1Ids[1], call: 'two' },
    jar: jar2,
  });
  assert.equal(samePlay.status, 400);
  assert.equal(samePlay.json.error, 'Change something first.');
  assert.equal(samePlay.json.run.stage, 'second');
  assert.equal(samePlay.json.run.revision, revSecond);

  // Cannot drop a locked teammate -> 400
  const badDrop = await srv.req('/api/final24/attempt', {
    method: 'POST',
    body: { type: 'drop', dateKey: today, playerId: savedPuzzle.locked[0] },
    jar: jar2,
  });
  assert.equal(badDrop.status, 400);

  // Drop pick -> pack
  const dropRes = await srv.req('/api/final24/attempt', {
    method: 'POST',
    body: { type: 'drop', dateKey: today, playerId: r3Ids[1] },
    jar: jar2,
  });
  assert.equal(dropRes.status, 200);
  assert.equal(dropRes.json.run.stage, 'pack');
  assert.equal(dropRes.json.run.pack.length, 3);
  assert.equal(dropRes.json.run.review, undefined);
  assertNoLeaks(dropRes.json, [], 'pack');

  const reloadPack = await srv.req('/api/final24/daily', { jar: jar2 });
  assert.equal(reloadPack.json.run.stage, 'pack');
  assert.equal(reloadPack.json.run.review, undefined);

  // Invalid take -> 400
  const badTake = await srv.req('/api/final24/attempt', {
    method: 'POST',
    body: { type: 'take', dateKey: today, playerId: r3Ids[2] },
    jar: jar2,
  });
  assert.equal(badTake.status, 400);

  // Take from pack -> setup2
  const takeRes = await srv.req('/api/final24/attempt', {
    method: 'POST',
    body: { type: 'take', dateKey: today, playerId: packIds[0] },
    jar: jar2,
  });
  assert.equal(takeRes.status, 200);
  assert.equal(takeRes.json.run.stage, 'setup2');
  assert.equal(takeRes.json.run.review, undefined);
  assertNoLeaks(takeRes.json, [], 'setup2');

  const reloadSetup2 = await srv.req('/api/final24/daily', { jar: jar2 });
  assert.equal(reloadSetup2.json.run.stage, 'setup2');
  assert.equal(reloadSetup2.json.run.review, undefined);

  // Play attempt 2 -> done
  const play2 = await srv.req('/api/final24/attempt', {
    method: 'POST',
    body: { type: 'play', dateKey: today, attempt: 2, shooterId: packIds[0], call: 'three' },
    jar: jar2,
  });
  assert.equal(play2.status, 200);
  assert.equal(play2.json.run.stage, 'done');
  assert.equal(play2.json.run.status, 'complete');
  assert.equal(play2.json.run.final.triesUsed, 2);
  assert.equal(play2.json.run.final.givenUpScore, givenUpScore);
  assert.equal(play2.json.run.final.cardsSeen.length, 17, 'Drop+take run saw all 17 cards');
  assert.ok(!/Career/i.test(JSON.stringify(play2.json.run.final.cardsSeen)), 'Two-try final cards must not contain Career');
  for (const card of play2.json.run.final.cardsSeen) {
    assert.equal(typeof card.stats?.ppg, 'number', `${card.id}: missing ppg on 17-card final screen`);
  }
  assert.equal(play2.json.run.final.plays.length, 2);
  console.log('✓ Full two-try run (giveUp -> drop -> pack -> take -> setup2 -> done) & given-up score secrecy passed.');

  // --- Two-try keeping the same five, changing only call ---
  const jar3 = {};
  await srv.req('/api/final24/daily', { jar: jar3 });
  await srv.req('/api/final24/attempt', { method: 'POST', body: { type: 'pick', dateKey: today, round: 1, playerId: r1Ids[2] }, jar: jar3 });
  await srv.req('/api/final24/attempt', { method: 'POST', body: { type: 'pick', dateKey: today, round: 2, playerId: r2Ids[2] }, jar: jar3 });
  await srv.req('/api/final24/attempt', { method: 'POST', body: { type: 'pick', dateKey: today, round: 3, playerId: r3Ids[2] }, jar: jar3 });
  await srv.req('/api/final24/attempt', { method: 'POST', body: { type: 'play', dateKey: today, attempt: 1, shooterId: r1Ids[2], call: 'three' }, jar: jar3 });
  await srv.req('/api/final24/attempt', { method: 'POST', body: { type: 'giveUp', dateKey: today }, jar: jar3 });
  const sameFivePlay2 = await srv.req('/api/final24/attempt', {
    method: 'POST',
    body: { type: 'play', dateKey: today, attempt: 2, shooterId: r1Ids[2], call: 'two' },
    jar: jar3,
  });
  assert.equal(sameFivePlay2.status, 200);
  assert.equal(sameFivePlay2.json.run.stage, 'done');
  assert.equal(sameFivePlay2.json.run.final.triesUsed, 2);
  assert.equal(sameFivePlay2.json.run.final.cardsSeen.length, 14, 'Kept same five without opening pack saw 14 cards');
  console.log('✓ Two-try run keeping the same five passed.');

  // --- Guest starts halfway, signs up & claims guest -> keeps one run ---
  const jar4 = {};
  await srv.req('/api/final24/daily', { jar: jar4 });
  const gP1 = await srv.req('/api/final24/attempt', {
    method: 'POST',
    body: { type: 'pick', dateKey: today, round: 1, playerId: r1Ids[3] },
    jar: jar4,
  });
  assert.equal(gP1.json.run.stage, 'round2');

  const signup = await srv.req('/api/auth/signup', {
    method: 'POST',
    body: { email: 'f24draft@example.com', password: 'password123', displayName: 'DraftTester' },
    jar: jar4,
  });
  assert.equal(signup.status, 200);
  const claim = await srv.req('/api/auth/claim-guest', { method: 'POST', body: {}, jar: jar4 });
  assert.equal(claim.status, 200);

  // Reloading now signed in keeps the exact same round2 run with r1Ids[3]
  const afterSignIn = await srv.req('/api/final24/daily', { jar: jar4 });
  assert.equal(afterSignIn.json.run.stage, 'round2');
  assert.equal(afterSignIn.json.run.picks[0].id, r1Ids[3]);
  // Continue and finish signed in
  const gP2 = await srv.req('/api/final24/attempt', {
    method: 'POST',
    body: { type: 'pick', dateKey: today, round: 2, playerId: r2Ids[3] },
    jar: jar4,
  });
  assert.equal(gP2.status, 200);
  assert.equal(gP2.json.run.stage, 'round3');
  console.log('✓ Guest signing in halfway keeps one continuous run.');

  // --- Free Play: 10 games in a row, same seed = same cards, never touches daily or streak ---
  const freeJar = {};
  const beforeFreeDaily = await srv.req('/api/final24/daily', { jar: freeJar });
  assert.equal(beforeFreeDaily.json.started, false);
  assert.equal(beforeFreeDaily.json.streak?.currentStreak ?? 0, 0);

  for (let g = 0; g < 10; g++) {
    const seed = `free-verify-${g}`;
    const initA = await srv.req('/api/final24/practice', {
      method: 'POST',
      body: { seed, actions: [] },
      jar: freeJar,
    });
    const initB = await srv.req('/api/final24/practice', {
      method: 'POST',
      body: { seed, actions: [] },
      jar: freeJar,
    });
    assert.equal(initA.status, 200);
    assert.equal(initA.json.version, 'f24-draft-v1');
    assert.deepEqual(initA.json.run.locked, initB.json.run.locked, `Seed ${seed} must repeat locked cards`);
    assert.deepEqual(initA.json.run.options, initB.json.run.options, `Seed ${seed} must repeat round 1 cards`);

    const actions = [{ type: 'pick', round: 1, playerId: initA.json.run.options[0].id }];
    const step2 = await srv.req('/api/final24/practice', { method: 'POST', body: { seed, actions }, jar: freeJar });
    assert.equal(step2.json.run.stage, 'round2');
    actions.push({ type: 'pick', round: 2, playerId: step2.json.run.options[0].id });
    const step3 = await srv.req('/api/final24/practice', { method: 'POST', body: { seed, actions }, jar: freeJar });
    assert.equal(step3.json.run.stage, 'round3');
    actions.push({ type: 'pick', round: 3, playerId: step3.json.run.options[0].id });
    const setup = await srv.req('/api/final24/practice', { method: 'POST', body: { seed, actions }, jar: freeJar });
    assert.equal(setup.json.run.stage, 'setup1');
    actions.push({ type: 'play', attempt: 1, shooterId: setup.json.run.picks[0].id, call: g % 2 === 0 ? 'three' : 'two' });
    const rev = await srv.req('/api/final24/practice', { method: 'POST', body: { seed, actions }, jar: freeJar });
    assert.equal(rev.json.run.stage, 'review');
    actions.push({ type: 'keep' });
    const fin = await srv.req('/api/final24/practice', { method: 'POST', body: { seed, actions }, jar: freeJar });
    assert.equal(fin.status, 200);
    assert.equal(fin.json.run.stage, 'done');
    assert.ok(Number.isInteger(fin.json.run.final.score));
  }
  const afterFreeDaily = await srv.req('/api/final24/daily', { jar: freeJar });
  assert.equal(afterFreeDaily.json.started, false, 'Free Play must never start or modify daily run');
  assert.equal(afterFreeDaily.json.streak?.currentStreak ?? 0, 0, 'Free Play must never touch daily streak');
  console.log('✓ 10 Free Play games in a row, deterministic seeds, and zero daily/streak side effects passed.');

  // --- Task 6: Posting, tie ranks (1,2,2,4), mastery, GM profile, compare, crews ---
  // 1. Direct store tie-rank check (90, 86, 86, 70 -> ranks 1, 2, 2, 4 for list and myRank)
  const tieStore = new LeaderboardStore({ databaseUrl: '', dataFile: join(fixture, 'ties.json') });
  const futureDraftDate = '2027-02-01';
  await tieStore.submit({ mode: 'final24', dateKey: futureDraftDate, name: 'Alice', score: 90, tiebreaker: 0, meta: { version: 'f24-draft-v1', beats: 96, triesUsed: 1 }, clientId: 'tie_alice_001', scoped: true });
  await tieStore.submit({ mode: 'final24', dateKey: futureDraftDate, name: 'Bob', score: 86, tiebreaker: 0, meta: { version: 'f24-draft-v1', beats: 90, triesUsed: 1 }, clientId: 'tie_bob_00002', scoped: true });
  await tieStore.submit({ mode: 'final24', dateKey: futureDraftDate, name: 'Cara', score: 86, tiebreaker: 0, meta: { version: 'f24-draft-v1', beats: 90, triesUsed: 2 }, clientId: 'tie_cara_0003', scoped: true });
  await tieStore.submit({ mode: 'final24', dateKey: futureDraftDate, name: 'Dan', score: 70, tiebreaker: 0, meta: { version: 'f24-draft-v1', beats: 60, triesUsed: 2 }, clientId: 'tie_dan_00004', scoped: true });
  const boardDan = await tieStore.getBoard({ mode: 'final24', dateKey: futureDraftDate, clientId: 'tie_dan_00004' });
  const boardCara = await tieStore.getBoard({ mode: 'final24', dateKey: futureDraftDate, clientId: 'tie_cara_0003' });
  assert.deepEqual(boardDan.top.map((r) => r.rank), [1, 2, 2, 4], 'Tied scores 90,86,86,70 must rank 1,2,2,4');
  assert.equal(boardCara.myRank, 2, 'Tied player myRank must be 2');
  assert.equal(boardDan.myRank, 4, 'Fourth player after a tie must have myRank 4');
  assert.equal(boardDan.scoringVersion, 'f24-draft-v1');

  // 2. Front Office Cup gives equal cup points for equal scores on a new-rules day
  const cupRes = buildFrontOffice({
    final24: [
      { dateKey: futureDraftDate, clientId: 'c1', userId: null, name: 'Alice', score: 90, tiebreaker: 0, at: 1 },
      { dateKey: futureDraftDate, clientId: 'c2', userId: null, name: 'Bob', score: 86, tiebreaker: 80, at: 2 },
      { dateKey: futureDraftDate, clientId: 'c3', userId: null, name: 'Cara', score: 86, tiebreaker: 10, at: 3 },
      { dateKey: futureDraftDate, clientId: 'c4', userId: null, name: 'Dan', score: 70, tiebreaker: 0, at: 4 },
    ],
    dynasty: [],
    drafts: [],
    links: [],
  }, { openDate: '2027-02-02' });
  const bobCup = cupRes.cup.rows.find((r) => r.name === 'Bob');
  const caraCup = cupRes.cup.rows.find((r) => r.name === 'Cara');
  assert.equal(bobCup.final24, 7);
  assert.equal(caraCup.final24, 7, 'Equal scores on new-rules day must earn equal cup points');
  console.log('✓ Leaderboard tie ranks (1, 2, 2, 4) & equal crew cup points passed.');

  // 3. HTTP leaderboard posting verifies against saved run and leaks zero picks
  const f1Score = keepRes.json.run.final.score;
  const f1Beats = keepRes.json.run.final.beats;
  const bogusPost = await srv.req('/api/leaderboard/final24', {
    method: 'POST',
    body: { dateKey: today, name: 'Cheater', audience: 'global', score: f1Score === 100 ? 99 : 100, meta: { version: 'f24-draft-v1', beats: 99, triesUsed: 1 } },
    jar: jar1,
  });
  assert.equal(bogusPost.status, 422, 'Fake score must be rejected by server verification');
  const goodPost = await srv.req('/api/leaderboard/final24', {
    method: 'POST',
    body: { dateKey: today, name: 'P1', audience: 'global', score: f1Score, meta: { version: 'f24-draft-v1', beats: f1Beats, triesUsed: 1, picks: ['should-be-stripped'] } },
    jar: jar1,
  });
  assert.equal(goodPost.status, 200);
  const lbPublic = await srv.req(`/api/leaderboard/final24?dateKey=${today}`, { jar: {} });
  assert.equal(lbPublic.status, 200);
  assert.equal(lbPublic.json.scoringVersion, 'f24-draft-v1');
  const lbSerialized = JSON.stringify(lbPublic.json);
  assert.ok(!lbSerialized.includes('should-be-stripped') && !lbSerialized.includes(r1Ids[0]), 'Public leaderboard must never leak picks');
  assert.equal(lbPublic.json.top[0].meta.beats, f1Beats);
  assert.equal(lbPublic.json.top[0].meta.triesUsed, 1);

  // 4. Mastery: finishing stamps today's defense, and getMasteryToday reads the new puzzle's defense
  const masteryRes = await srv.req('/api/mastery', { jar: jar1 });
  assert.equal(masteryRes.status, 200);
  assert.equal(masteryRes.json.today.defenseId, savedPuzzle.defense.id);
  assert.equal(masteryRes.json.ledgers.final24DraftActive, true);
  const stampedDef = masteryRes.json.ledgers.defenses.items.find((d) => d.id === savedPuzzle.defense.id);
  assert.equal(stampedDef?.stampedOn, today, 'Finishing the daily must stamp today’s defense');

  // 5. Compare link: opens only after finishing; spoiler-free before viewer finishes; unlocks both fives/shooter/call/score
  // Finish jar4 (signed-in DraftTester) so jar4 can create a Compare link
  await srv.req('/api/final24/attempt', { method: 'POST', body: { type: 'pick', dateKey: today, round: 3, playerId: r3Ids[3] }, jar: jar4 });
  await srv.req('/api/final24/attempt', { method: 'POST', body: { type: 'play', dateKey: today, attempt: 1, shooterId: r1Ids[3], call: 'three' }, jar: jar4 });
  const preDoneCompare = await srv.req('/api/compare', { method: 'POST', body: { mode: 'final24', dateKey: today }, jar: jar4 });
  assert.equal(preDoneCompare.status, 409, 'Compare link must not open while run is still in review');
  await srv.req('/api/final24/attempt', { method: 'POST', body: { type: 'keep', dateKey: today }, jar: jar4 });
  const cmpCreate = await srv.req('/api/compare', { method: 'POST', body: { mode: 'final24', dateKey: today }, jar: jar4 });
  assert.equal(cmpCreate.status, 200);
  const cmpToken = cmpCreate.json.token;

  // Unfinished viewer sees spoiler-free summary only
  const cmpLocked = await srv.req(`/api/compare/${cmpToken}`, { jar: {} });
  assert.equal(cmpLocked.status, 200);
  assert.equal(cmpLocked.json.unlocked, false);
  assert.ok(!JSON.stringify(cmpLocked.json).includes(r1Ids[3]), 'Locked compare must never leak picks');

  // Finished viewer (jar1) sees both fives, shooter, call, and score!
  const cmpUnlocked = await srv.req(`/api/compare/${cmpToken}`, { jar: jar1 });
  assert.equal(cmpUnlocked.status, 200);
  assert.equal(cmpUnlocked.json.unlocked, true);
  assert.equal(cmpUnlocked.json.senderFull.five.length, 5);
  assert.equal(cmpUnlocked.json.viewerFull.five.length, 5);
  assert.ok(cmpUnlocked.json.senderFull.shooterName && cmpUnlocked.json.senderFull.callName);
  assert.ok(cmpUnlocked.json.viewerFull.shooterName && cmpUnlocked.json.viewerFull.callName);

  // 6. GM profile: set handle on jar4 and verify new-rules best/avg & signature pick
  await srv.req('/api/account/profile', {
    method: 'PATCH',
    body: { handle: 'drafttester', isPublic: true },
    jar: jar4,
  });
  const gmRes = await srv.req('/api/gm/drafttester', { jar: {} });
  assert.equal(gmRes.status, 200);
  assert.equal(gmRes.json.stats.final24.scoringVersion, 'f24-draft-v1');
  assert.ok(Number.isInteger(gmRes.json.stats.final24.bestScore));
  assert.ok(gmRes.json.signaturePlayers.final24, 'GM profile must record signature pick from draft run');
  console.log('✓ Posting, mastery stamping, spoiler-free compare, and GM profile checks passed.');

  // 7. Task 7: /api/daily-feature and SSR on new-rules day
  const featNew = await srv.req('/api/daily-feature', { jar: {} });
  assert.equal(featNew.status, 200);
  // Opponents: every lineup shows five full names, real spots and heights, with one or more bigs in the right place.
  for (const d of HISTORICAL_DEFENSES) {
    const def = resolveDefense(d.id);
    const spots = defenderPositions(def);
    assert.equal(spots.length, 5, d.id);
    assert.ok(spots.every((x) => ['G', 'F', 'C'].includes(x)), d.id);
    for (const player of def.players) {
      assert.ok(!defenderName(player).includes('('), `${d.id}: ${player.name}`);
      assert.match(heightLabel(player.sim.heightIn), /^[5-7]'\d{1,2}"$/, `${d.id}: ${player.name}`);
    }
  }
  assert.deepEqual(defenderPositions(resolveDefense('2014-sas')), ['G', 'G', 'F', 'F', 'C']);
  assert.deepEqual(defenderPositions(resolveDefense('2017-gsw')), ['G', 'G', 'F', 'C', 'F']);
  assert.deepEqual(Object.keys(featNew.json.final24).sort(), ['coverage', 'defenders', 'defenseId', 'defenseName', 'positions', 'scenarioLabel', 'version']);
  assert.equal(featNew.json.final24.version, 'f24-draft-v1');
  assert.equal(featNew.json.final24.scenarioLabel, 'Down 2');
  assert.ok(['drop', 'switch', 'blitz'].includes(featNew.json.final24.coverage));
  assert.equal(Array.isArray(featNew.json.final24.defenders), true);
  assert.equal(featNew.json.final24.defenders.length, 5);
  assert.ok(!JSON.stringify(featNew.json.final24).includes('ovr') && !JSON.stringify(featNew.json.final24).includes('ratings'));

  const ssrF24 = await (await fetch(`${srv.origin}/final-24`)).text();
  assert.ok(ssrF24.includes('"final24DraftActive":true'));
  assert.ok(!/Recall 3 NBA players|3 tries|win chance/i.test(ssrF24), 'New-rules SSR /final-24 must not mention legacy rules');

  const ssrGuide = await (await fetch(`${srv.origin}/how-to-play`)).text();
  assert.ok(/Grades stay hidden on purpose/i.test(ssrGuide), 'New-rules SSR /how-to-play must note grades stay hidden');
  assert.ok(!/Recall 3 NBA players|3 tries/i.test(ssrGuide), 'New-rules SSR /how-to-play must not mention legacy Final 24 rules');
  console.log('✓ New-rules /api/daily-feature and SSR copy checks passed.');

  // --- Server restart returns the exact same saved puzzle ---
  const beforeRestart = await srv.req('/api/final24/daily', { jar: {} });
  await srv.stop();

  srv = startServer(21962, { FINAL24_DRAFT_START_TEST: today });
  await srv.ready;
  const afterRestart = await srv.req('/api/final24/daily', { jar: {} });
  assert.deepEqual(afterRestart.json.run.defense, beforeRestart.json.run.defense);
  assert.deepEqual(afterRestart.json.run.locked, beforeRestart.json.run.locked);
  assert.deepEqual(afterRestart.json.run.options, beforeRestart.json.run.options);
  console.log('✓ Server restart returns the exact same saved puzzle.');
  await srv.stop();

  // --- An old-game attempt saved earlier the same day restarts under the new rules ---
  {
    const puzzle = buildDailyPuzzle(today);
    const old = { dateKey: today, status: 'active', tries: [{ tryNumber: 1 }], revision: 3 };
    assert.equal(applyFinal24DraftAction(puzzle, old, { type: 'keep' }), null);
    const out = applyFinal24DraftAction(puzzle, old, { type: 'start' });
    assert.ok(out.ok && out.run === old && old.stage === 'round1' && old.revision === 4 && !('tries' in old));
    console.log('✓ An old-game attempt from earlier the same day restarts cleanly.');
  }

  // --- Day before start date still gets the old puzzle, old daily-feature, and old SSR ---
  srv = startServer(21963, { FINAL24_DRAFT_START_TEST: '2099-01-01' });
  await srv.ready;
  const oldDaily = await srv.req('/api/final24/daily', { jar: {} });
  assert.equal(oldDaily.status, 200);
  assert.notEqual(oldDaily.json.version, 'f24-draft-v1');
  assert.ok(oldDaily.json.puzzle, 'Day before start date must still return legacy puzzle');
  assert.ok(oldDaily.json.puzzle.lockedPair?.length === 2, 'Legacy puzzle must include lockedPair');
  const oldFeat = await srv.req('/api/daily-feature', { jar: {} });
  assert.equal(oldFeat.status, 200);
  assert.ok(oldFeat.json.final24.ruleSummary, 'Day before start date must keep legacy ruleSummary');
  assert.equal(oldFeat.json.final24.version, undefined);
  console.log('✓ Day before start date still returns the old Final 24 puzzle and daily-feature.');
  await srv.stop();

  // --- Andre Iguodala 2007-08 stats & 365-day season stats coverage ---
  const iggyCard = publicCard('nba_2738');
  assert.equal(iggyCard.season, '2007–08', 'Andre Iguodala card should show 2007–08');
  const iggyStats = playerSeasonStats('nba_2738');
  assert.equal(iggyStats.ppg, 19.9, 'Andre Iguodala 2007–08 ppg must be 19.9');
  assert.equal(iggyStats.rpg, 5.4, 'Andre Iguodala 2007–08 rpg must be 5.4');
  assert.equal(iggyStats.apg, 4.8, 'Andre Iguodala 2007–08 apg must be 4.8');
  const dirById = new Map(ALL_NBA_DIRECTORY.map((entry) => [entry.id, entry]));
  for (let day = 0; day < 365; day++) {
    const dateKey = new Date(Date.parse(FINAL24_DRAFT_START) + day * 86400000).toISOString().slice(0, 10);
    const puzzle = buildDailyPuzzle(dateKey);
    const allIds = [...puzzle.locked, ...puzzle.rounds.flat(), ...puzzle.pack];
    for (const id of allIds) {
      const card = publicCard(id);
      const nbaId = dirById.get(id)?.nbaId ?? (typeof id === 'string' && id.startsWith('nba_') ? Number(id.slice(4)) : null);
      const row = nbaId != null ? FINAL24_SEASON_STATS[nbaId] : null;
      assert.ok(row, `${dateKey}: missing FINAL24_SEASON_STATS row for ${id} (nbaId=${nbaId})`);
      const rowSeason = `${row[0] - 1}–${String(row[0]).slice(-2)}`;
      assert.equal(rowSeason, card.season, `${dateKey}: season mismatch for ${id} (${rowSeason} vs ${card.season})`);
      assert.equal(typeof row[1], 'number', `${dateKey}: missing ppg for ${id}`);
      assert.equal(typeof row[2], 'number', `${dateKey}: missing rpg for ${id}`);
      assert.equal(typeof row[3], 'number', `${dateKey}: missing apg for ${id}`);
    }
  }
  console.log('✓ All 365 days of puzzles match server/final24SeasonStats.js for the exact same season.');

  console.log('ALL FINAL 24 DRAFT RUN CHECKS PASSED.');
} finally {
  if (srv) await srv.stop();
  await rm(fixture, { recursive: true, force: true });
}
