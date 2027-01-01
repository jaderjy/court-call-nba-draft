import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import {
  GUEST_COOKIE_MAX_AGE,
  GUEST_ID_COOKIE,
  signGuestCookieValue,
  verifyGuestCookieValue,
} from '../server/authCookies.js';
import { LeaderboardStore } from '../server/leaderboardStore.js';
import { addDays, computeUnifiedStreak, isDynastyR1Won } from '../shared/streakEngine.js';
import { getEasternGraceDate, getTodayDateKey } from '../shared/dailyCalendar.js';
import { getFinal24DailyPuzzle, validateFinal24Submission } from '../shared/final24Engine.js';

// 1. Unit tests: HMAC signed hd_gid cookie & tamper rejection
process.env.GUEST_COOKIE_SECRET = 'stage1-test-secret-key-0123456789';
const sampleCid = 'hd_unit_client_01';
const signed = signGuestCookieValue(sampleCid);
assert.equal(verifyGuestCookieValue(signed), sampleCid);
assert.equal(verifyGuestCookieValue(`${sampleCid}.tampered_signature`), null);
assert.equal(verifyGuestCookieValue(`hd_other_client.${signed.split('.')[1]}`), null);
assert.equal(verifyGuestCookieValue('not-a-signed-cookie'), null);
assert.equal(verifyGuestCookieValue('a.b.c'), null);
assert.equal(verifyGuestCookieValue('short.sig'), null);
console.log('1/7 hd_gid HMAC signing & tamper rejection passed.');

// 2. Unit tests: unified streakEngine.js
assert.equal(isDynastyR1Won({ rings: 0, round: 1, roundResults: [{ round: 1, won: false }] }), false);
assert.equal(isDynastyR1Won({ rings: 0, round: 2, roundResults: [{ round: 1, won: true }] }), true);
assert.equal(isDynastyR1Won({ rings: 1, round: 4, roundResults: [] }), true);

// 3:00 AM ET grace date check (2027-01-02T06:30:00Z = 01:30 AM EST -> still 2027-01-01; 08:30Z = 03:30 AM EST -> 2027-01-02)
assert.equal(getEasternGraceDate(new Date('2027-01-02T06:30:00Z')), '2027-01-01');
assert.equal(getEasternGraceDate(new Date('2027-01-02T08:30:00Z')), '2027-01-02');

// Start with 1 timeout, earn +1 timeout after 7 pts (Daily Double = 2 pts)
{
  const rows = [
    { dateKey: '2027-01-01', didFinal24: true, didDynasty: true }, // 2 pts
    { dateKey: '2027-01-02', didFinal24: true, didDynasty: true }, // 4 pts
    { dateKey: '2027-01-03', didFinal24: true, didDynasty: true }, // 6 pts
    { dateKey: '2027-01-04', didLiveDraft: true },                 // 7 pts -> +1 timeout (cap 2), progress 0
  ];
  const s = computeUnifiedStreak(rows, { todayDate: '2027-01-04', graceDate: '2027-01-04' });
  assert.equal(s.currentStreak, 4);
  assert.equal(s.maxStreak, 4);
  assert.equal(s.timeoutsAvailable, 2);
  assert.equal(s.timeoutProgress, 0);
  assert.equal(s.todayStatus.liveDraft, true);
  assert.equal(s.todayStatus.dailyDouble, false);
}

// Auto-consumption of Coach's Timeout on 1 missed day preserves streak
{
  const rows = [
    { dateKey: '2027-01-01', didFinal24: true },
    { dateKey: '2027-01-02', didDynasty: true },
    // 2027-01-03 missed -> consumes starting 1 timeout
    { dateKey: '2027-01-04', didFinal24: true, didDynasty: true },
  ];
  const s = computeUnifiedStreak(rows, { todayDate: '2027-01-04', graceDate: '2027-01-04' });
  assert.equal(s.currentStreak, 3);
  assert.equal(s.timeoutsAvailable, 0);
  assert.equal(s.timeoutProgress, 4);
  assert.equal(s.todayStatus.dailyDouble, true);
}

// Play-In Redemption: arms when >=4-day streak drops 1 day with 0 timeouts, redeems via Daily Double, once per month
{
  // Use 2 missed days after 4 active days: day 5 consumes timeout (0 left), day 6 drops 4-day streak -> Play-In armed on day 7
  const baseRows = [
    { dateKey: '2027-01-01', didFinal24: true },
    { dateKey: '2027-01-02', didFinal24: true },
    { dateKey: '2027-01-03', didFinal24: true },
    { dateKey: '2027-01-04', didFinal24: true },
    // 2027-01-05 missed -> timeout 1 -> 0
    // 2027-01-06 missed -> streak 4 dropped, Play-In armed for 2027-01-07
  ];
  const armed = computeUnifiedStreak(baseRows, { todayDate: '2027-01-07', graceDate: '2027-01-07' });
  assert.equal(armed.playIn.armed, true);
  assert.equal(armed.playIn.droppedStreak, 4);
  assert.equal(armed.playIn.targetDate, '2027-01-07');

  // Finishing only Final 24 keeps Play-In armed on today
  const partial = computeUnifiedStreak(
    [...baseRows, { dateKey: '2027-01-07', didFinal24: true }],
    { todayDate: '2027-01-07', graceDate: '2027-01-07' }
  );
  assert.equal(partial.playIn.armed, true);
  assert.equal(partial.playIn.final24Done, true);
  assert.equal(partial.playIn.dynastyDone, false);

  // Finishing Daily Double (Final 24 + Dynasty R1+) redeems and restores streak to 5
  const redeemed = computeUnifiedStreak(
    [...baseRows, { dateKey: '2027-01-07', didFinal24: true, didDynasty: true }],
    { todayDate: '2027-01-07', graceDate: '2027-01-07' }
  );
  assert.equal(redeemed.playIn.armed, false);
  assert.equal(redeemed.playIn.redeemed, true);
  assert.equal(redeemed.playIn.eligibleThisMonth, false);
  assert.equal(redeemed.currentStreak, 5);

  // Once per month: dropping again later in Jan 2027 does NOT arm a second Play-In
  const secondDropRows = [
    ...baseRows,
    { dateKey: '2027-01-07', didFinal24: true, didDynasty: true },
    // 2027-01-08 missed -> streak 5 dropped with 0 timeouts, already used Jan Play-In!
  ];
  const noSecond = computeUnifiedStreak(secondDropRows, { todayDate: '2027-01-09', graceDate: '2027-01-09' });
  assert.equal(noSecond.playIn.armed, false);
  assert.equal(noSecond.playIn.eligibleThisMonth, false);
  assert.equal(noSecond.currentStreak, 0);
}

// Grace window keeps previous day open until 3:00 AM ET
{
  const rows = [
    { dateKey: '2027-01-01', didFinal24: true },
    { dateKey: '2027-01-02', didFinal24: true },
  ];
  // 2027-01-04 01:00 AM ET -> todayDate=2027-01-04, graceDate=2027-01-03
  // Day 01-03 is NOT closed yet, so timeout is NOT consumed yet!
  const duringGrace = computeUnifiedStreak(rows, { todayDate: '2027-01-04', graceDate: '2027-01-03' });
  assert.equal(duringGrace.currentStreak, 2);
  assert.equal(duringGrace.timeoutsAvailable, 1);
}
console.log('2/7 unified streakEngine.js checks passed.');

// Helper to find 3 valid recalled player IDs for today's Final 24 puzzle
async function pickValidFinal24Trio(dateKey) {
  const puzzle = getFinal24DailyPuzzle(dateKey);
  const { PLAYERS } = await import('../shared/players.js');
  const { validateFinal24PartialPick } = await import('../shared/final24Engine.js');
  const exclude = new Set(puzzle.lockedPair.map((p) => p.id));
  const candidates = [];
  for (const p of PLAYERS) {
    if (p?.id && !exclude.has(p.id)) {
      candidates.push(p.id);
      exclude.add(p.id);
    }
  }
  // Pick greedily using validateFinal24PartialPick
  const eligible = [];
  for (const id of candidates) {
    if (validateFinal24PartialPick(puzzle, [null, null, null], 0, id, []).ok) {
      eligible.push(id);
      if (eligible.length >= 60) break;
    }
  }
  for (let i = 0; i < eligible.length; i++) {
    for (let j = i + 1; j < eligible.length; j++) {
      for (let k = j + 1; k < eligible.length; k++) {
        const trio = [eligible[i], eligible[j], eligible[k]];
        if (validateFinal24Submission(puzzle, trio, []).ok) return trio;
      }
    }
  }
  throw new Error('Could not find valid Final 24 trio for test.');
}

// 3. Direct JSON-fallback persistence parity test (past-day union & reload)
const fixture = await mkdtemp(join(tmpdir(), 'hoopduel-stage1-'));
const dataFile = join(fixture, 'data.json');
const today = getTodayDateKey();
const grace = getEasternGraceDate();
const dMinus1 = addDays(today, -1);
const dMinus2 = addDays(today, -2);
const dMinus3 = addDays(today, -3);

{
  const storeA = new LeaderboardStore({ databaseUrl: '', dataFile });
  await storeA.ensureProfile({ userId: 'u_union_test', displayName: 'Union GM', avatarUrl: '' });
  await storeA.recordDailyActivity({ userId: 'u_union_test', dateKey: dMinus3, mode: 'final24', todayDate: today, graceDate: grace });
  await storeA.recordDailyActivity({ userId: 'u_union_test', dateKey: dMinus1, mode: 'dynasty', todayDate: today, graceDate: grace });
  await storeA.recordDailyActivity({ clientId: 'guest_union_01', dateKey: dMinus2, mode: 'liveDraft', todayDate: today, graceDate: grace });
  await storeA.recordDailyActivity({ clientId: 'guest_union_01', dateKey: dMinus1, mode: 'final24', todayDate: today, graceDate: grace });

  const claimRes = await storeA.claimGuestIntoAccount({
    userId: 'u_union_test',
    clientId: 'guest_union_01',
    claimIpHash: 'testhash',
    todayDateKey: today,
    graceDateKey: grace,
  });
  assert.equal(claimRes.ok, true);
  assert.equal(claimRes.claimed, true);
  assert.equal(claimRes.mergedConflict, false);
  assert.equal(claimRes.streak.currentStreak, 3);
  assert.equal(claimRes.streak.totalActiveDays, 3);

  // Reload from disk to verify JSON fallback persistence parity
  const storeB = new LeaderboardStore({ databaseUrl: '', dataFile });
  const reloaded = await storeB.getDailyStreak({ userId: 'u_union_test', todayDate: today, graceDate: grace });
  assert.equal(reloaded.currentStreak, 3);
  assert.equal(reloaded.totalActiveDays, 3);
  const link = await storeB.getClientLink('guest_union_01');
  assert.equal(link?.userId, 'u_union_test');
  console.log('3/7 JSON fallback persistence & past-day union passed.');
}

// 4-7. Live HTTP server integration tests
const port = 41957;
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
      NODE_ENV: 'development',
      PORT: String(port),
      AUTH_TEST_MODE: '1',
      GUEST_COOKIE_SECRET: 'stage1-test-secret-key-0123456789',
      SUPABASE_URL: '',
      SUPABASE_ANON_KEY: '',
      SUPABASE_PUBLISHABLE_KEY: '',
      SUPABASE_SERVICE_ROLE_KEY: '',
      SUPABASE_SECRET_KEY: '',
      DATABASE_URL: '',
      SUPABASE_DB_URL: '',
      HOOPDUEL_LOCAL_DATA_FILE: dataFile,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  }
);

let log = '';
server.stdout.on('data', (d) => (log += d));
server.stderr.on('data', (d) => (log += d));

const waitFor = async (fn, timeout = 12000) => {
  const end = Date.now() + timeout;
  do {
    try {
      if (await fn()) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 50));
  } while (Date.now() < end);
  assert.fail(`Timed out waiting for Stage 1 server: ${log}`);
};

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
  return list;
}

function cookieHeader(jar) {
  return Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
}

async function reqJson(path, { method = 'GET', body, jar } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (jar) {
    const ch = cookieHeader(jar);
    if (ch) headers.Cookie = ch;
  }
  const res = await fetch(`${origin}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    redirect: 'manual',
  });
  const setCookies = jar ? mergeCookies(jar, res) : [];
  const data = await res.json().catch(() => null);
  return { res, data, setCookies };
}

try {
  await waitFor(() => log.includes('server running'));

  // 4. OG SVG copy scrub
  for (const p of ['/api/og.svg', '/api/og.svg?view=shotclock', '/api/og.svg?view=final-24']) {
    const svgRes = await fetch(`${origin}${p}`);
    assert.equal(svgRes.status, 200);
    assert.equal(svgRes.headers.get('set-cookie'), null, `${p} must not set cookies`);
    const svg = await svgRes.text();
    assert.ok(!/shotclock/i.test(svg), `${p} must not mention Shotclock`);
  }
  // Public board route also must not emit Set-Cookie
  const pubRes = await fetch(`${origin}/api/daily-feature`);
  assert.equal(pubRes.status, 200);
  assert.equal(pubRes.headers.get('set-cookie'), null);
  console.log('4/7 /api/og.svg scrub & no Set-Cookie on public routes passed.');

  // 5. Guest cookie mint & unclaimed bootstrap migration
  const jarFresh = {};
  const firstStatus = await reqJson('/api/daily-status', { jar: jarFresh });
  assert.equal(firstStatus.res.status, 200);
  assert.equal(firstStatus.data.ok, true);
  const gidCookie = firstStatus.setCookies.find((c) => c.startsWith(`${GUEST_ID_COOKIE}=`));
  assert.ok(gidCookie, 'hd_gid cookie must be set');
  assert.match(gidCookie, /HttpOnly/i);
  assert.match(gidCookie, /SameSite=Lax/i);
  assert.match(gidCookie, new RegExp(`Max-Age=${GUEST_COOKIE_MAX_AGE}`, 'i'));

  const jarBoot = {};
  const bootCid = 'legacy_guest_boot_01';
  const bootRes = await reqJson(`/api/daily-status?clientId=${bootCid}`, { jar: jarBoot });
  assert.equal(bootRes.res.status, 200);
  assert.equal(verifyGuestCookieValue(decodeURIComponent(jarBoot[GUEST_ID_COOKIE])), bootCid);

  // Tampered cookie is rejected and replaced with a fresh signed cookie
  const jarTampered = { [GUEST_ID_COOKIE]: encodeURIComponent('legacy_guest_boot_01.bad_sig') };
  const tampRes = await reqJson('/api/daily-status', { jar: jarTampered });
  assert.equal(tampRes.res.status, 200);
  const replacedCid = verifyGuestCookieValue(decodeURIComponent(jarTampered[GUEST_ID_COOKIE]));
  assert.ok(replacedCid && replacedCid !== 'legacy_guest_boot_01');
  console.log('5/7 hd_gid mint, bootstrap migration & tamper replacement passed.');

  // 6. Fast read auth cache vs live mutations + immediate eviction
  const jarAcct = {};
  const su = await reqJson('/api/auth/signup', {
    method: 'POST',
    body: { email: 'stage1@example.test', password: 'password123', displayName: 'Stage One' },
    jar: jarAcct,
  });
  assert.equal(su.res.status, 200);

  const stats0 = (await reqJson('/api/auth/__test/stats')).data.getUserCalls;
  assert.equal((await reqJson('/api/me', { jar: jarAcct })).data.authenticated, true);
  assert.equal((await reqJson('/api/me', { jar: jarAcct })).data.authenticated, true);
  assert.equal((await reqJson('/api/daily-status', { jar: jarAcct })).data.authenticated, true);
  const statsAfterReads = (await reqJson('/api/auth/__test/stats')).data.getUserCalls;
  assert.equal(statsAfterReads, stats0, 'Read endpoints must use verified token cache without hitting getUser');

  // Mutation endpoint (preferences) must hit live getUser()
  const prefRes = await reqJson('/api/account/preferences', {
    method: 'PATCH',
    body: { theme: 'light', avatarMode: 'jerseys' },
    jar: jarAcct,
  });
  assert.equal(prefRes.res.status, 200);
  assert.equal(prefRes.data.preferences.theme, 'light');
  assert.equal(prefRes.data.preferences.avatarMode, 'jerseys');
  const statsAfterMut = (await reqJson('/api/auth/__test/stats')).data.getUserCalls;
  assert.ok(statsAfterMut > statsAfterReads, 'Mutation endpoints must verify live via getUser');

  // Verify preferences hydrated on /api/me
  const meAfterPref = await reqJson('/api/me', { jar: jarAcct });
  assert.equal(meAfterPref.data.profile.preferences.theme, 'light');
  assert.equal(meAfterPref.data.profile.preferences.avatarMode, 'jerseys');

  // Logout immediately evicts cached token
  const oldAcctJar = { ...jarAcct };
  await reqJson('/api/auth/logout', { method: 'POST', jar: jarAcct });
  const afterLogout = await reqJson('/api/me', { jar: oldAcctJar });
  assert.equal(afterLogout.data.authenticated, false);
  console.log('6/7 Fast auth reads, live mutation checks, preferences & eviction passed.');

  // 7. Claim-guest, Account-First conflict precedence, cross-device sync & 5-device cap
  const trio = await pickValidFinal24Trio(today);

  // Device 1 (guest plays Final 24 -> banks score A -> signs up/logs in -> claims)
  const jarDev1 = {};
  const loginDev1 = await reqJson('/api/auth/login', {
    method: 'POST',
    body: { email: 'stage1@example.test', password: 'password123' },
    jar: jarDev1,
  });
  assert.equal(loginDev1.res.status, 200);

  // Submit & bank official Final 24 attempt for Account A
  const subA = await reqJson('/api/final24/attempt', {
    method: 'POST',
    body: { type: 'submit', dateKey: today, recalledIds: trio, playId: 'flare' },
    jar: jarDev1,
  });
  assert.equal(subA.res.status, 200);
  const bankA = await reqJson('/api/final24/attempt', {
    method: 'POST',
    body: { type: 'bank', dateKey: today },
    jar: jarDev1,
  });
  assert.equal(bankA.res.status, 200);
  assert.equal(bankA.data.attempt.status, 'complete');
  const scoreA = bankA.data.attempt.officialResult.score;
  assert.equal(bankA.data.streak.todayStatus.final24, true);

  // Post Account A score to leaderboard
  const postLbA = await reqJson('/api/leaderboard/final24', {
    method: 'POST',
    body: { dateKey: today, name: 'Account A', audience: 'global', score: scoreA },
    jar: jarDev1,
  });
  assert.equal(postLbA.res.status, 200);

  // Claim device 1 into account (no conflict)
  const claim1 = await reqJson('/api/auth/claim-guest', { method: 'POST', body: {}, jar: jarDev1 });
  assert.equal(claim1.res.status, 200);
  assert.equal(claim1.data.claimed, true);
  assert.equal(claim1.data.mergedConflict, false);

  // Device 2: Separate guest completes today's Final 24 BEFORE logging in -> conflict!
  const jarDev2 = {};
  const subB = await reqJson('/api/final24/attempt', {
    method: 'POST',
    body: { type: 'submit', dateKey: today, recalledIds: trio, playId: 'iso' },
    jar: jarDev2,
  });
  assert.equal(subB.res.status, 200);
  const bankB = await reqJson('/api/final24/attempt', {
    method: 'POST',
    body: { type: 'bank', dateKey: today },
    jar: jarDev2,
  });
  assert.equal(bankB.res.status, 200);
  const scoreB = bankB.data.attempt.officialResult.score;
  const postLbB = await reqJson('/api/leaderboard/final24', {
    method: 'POST',
    body: { dateKey: today, name: 'Guest B Conflict', audience: 'global', score: scoreB },
    jar: jarDev2,
  });
  assert.equal(postLbB.res.status, 200);

  // Guest B logs into Account A and claims -> Account-First precedence!
  const loginDev2 = await reqJson('/api/auth/login', {
    method: 'POST',
    body: { email: 'stage1@example.test', password: 'password123' },
    jar: jarDev2,
  });
  assert.equal(loginDev2.res.status, 200);
  const claim2 = await reqJson('/api/auth/claim-guest', { method: 'POST', body: {}, jar: jarDev2 });
  assert.equal(claim2.res.status, 200);
  assert.equal(claim2.data.claimed, true);
  assert.equal(claim2.data.mergedConflict, true);

  // Confirm superseded guest row is excluded from standings and Account A keeps score A
  const lbAfter = await reqJson(`/api/leaderboard/final24?dateKey=${today}`, { jar: jarDev2 });
  assert.equal(lbAfter.res.status, 200);
  assert.equal(lbAfter.data.totalEntries, 1, 'Superseded guest row must be excluded from standings');
  assert.equal(lbAfter.data.myEntry.name, 'Account A');
  assert.equal(lbAfter.data.myEntry.score, scoreA);

  // Confirm unclaimed bootstrap refuses to adopt an already-claimed guest clientId
  const claimedDev1Cid = verifyGuestCookieValue(decodeURIComponent(jarDev1[GUEST_ID_COOKIE]));
  const jarHijack = {};
  await reqJson(`/api/daily-status?clientId=${claimedDev1Cid}`, { jar: jarHijack });
  const hijackCid = verifyGuestCookieValue(decodeURIComponent(jarHijack[GUEST_ID_COOKIE]));
  assert.notEqual(hijackCid, claimedDev1Cid, 'Already-claimed clientId must not be adopted via bootstrap');

  // Enforce <= 5 device cap (already linked dev1 + dev2 = 2; link 3 more -> ok; 6th -> 409)
  for (let i = 3; i <= 5; i++) {
    const j = {};
    await reqJson('/api/auth/login', {
      method: 'POST',
      body: { email: 'stage1@example.test', password: 'password123' },
      jar: j,
    });
    const c = await reqJson('/api/auth/claim-guest', { method: 'POST', body: {}, jar: j });
    assert.equal(c.res.status, 200, `Device ${i} should succeed`);
    assert.equal(c.data.claimed, true);
  }
  const jar6 = {};
  await reqJson('/api/auth/login', {
    method: 'POST',
    body: { email: 'stage1@example.test', password: 'password123' },
    jar: jar6,
  });
  const claim6 = await reqJson('/api/auth/claim-guest', { method: 'POST', body: {}, jar: jar6 });
  assert.equal(claim6.res.status, 409, '6th device must be rejected with 409');
  assert.equal(claim6.data.deviceCapReached, true);

  console.log('7/7 claim-guest, Account-First conflict, bootstrap protection & 5-device cap passed.');
  console.log('ALL STAGE 1 RETENTION VERIFICATION CHECKS PASSED');
} finally {
  server.kill();
  await Promise.race([once(server, 'exit'), new Promise((r) => setTimeout(r, 3000))]);
  await rm(fixture, { recursive: true, force: true });
}
