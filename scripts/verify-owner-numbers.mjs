import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LeaderboardStore } from '../server/leaderboardStore.js';
import { RoomManager } from '../server/roomManager.js';
import { cleanVisitSourceUrl } from '../src/utils/visitSource.ts';

async function getFreePortBelow32768() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const candidate = 20000 + Math.floor(Math.random() * 12000);
    const ok = await new Promise((resolve) => {
      const s = createServer();
      s.once('error', () => resolve(false));
      s.listen(candidate, '127.0.0.1', () => s.close(() => resolve(true)));
    });
    if (ok) return candidate;
  }
  throw new Error('Could not find a free port below 32768');
}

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

// 1. Unit tests for URL cleaning helper
{
  const cleaned = cleanVisitSourceUrl('/', '?from=webgames&room=ABCD', '#top');
  assert.equal(cleaned.source, 'webgames');
  assert.equal(cleaned.hadFrom, true);
  assert.equal(cleaned.nextUrl, '/?room=ABCD#top');

  const upper = cleanVisitSourceUrl('/', '?from=Reddit-NBA&x=1', '');
  assert.equal(upper.source, 'reddit-nba');
  assert.equal(upper.nextUrl, '/?x=1');

  const bad = cleanVisitSourceUrl('/', '?from=bad_tag!&room=WXYZ', '');
  assert.equal(bad.source, null);
  assert.equal(bad.hadFrom, true);
  assert.equal(bad.nextUrl, '/?room=WXYZ');

  const tooLong = cleanVisitSourceUrl('/', '?from=abcdefghijklmnopqrstuvwxyz&room=1234', '');
  assert.equal(tooLong.source, null);
  assert.equal(tooLong.nextUrl, '/?room=1234');

  const none = cleanVisitSourceUrl('/rankings', '?game=final24', '#list');
  assert.equal(none.source, null);
  assert.equal(none.hadFrom, false);
  assert.equal(none.nextUrl, '/rankings?game=final24#list');
}
console.log('1/4 Visit source URL helper checks passed.');

// 2. Unit tests for LeaderboardStore counting, fixed dates, sources & deleteProfile cleanup
const unitDir = await mkdtemp(join(tmpdir(), 'hoopduel-owner-unit-'));
try {
  const store = new LeaderboardStore({ databaseUrl: '', dataFile: join(unitDir, 'unit.json') });
  await store.ensureReady();

  // Guest plays Monday (2026-12-21), signs up & claims guest, plays Tuesday (2026-12-22)
  assert.equal((await store.recordVisitSource({ clientId: 'cid_alice', source: 'reddit', dateKey: '2026-12-21' })).saved, true);
  // First source stays
  assert.equal((await store.recordVisitSource({ clientId: 'cid_alice', source: 'twitter', dateKey: '2026-12-21' })).saved, false);
  await store.recordDailyActivity({ clientId: 'cid_alice', dateKey: '2026-12-21', mode: 'final24', todayDate: '2026-12-21', graceDate: '2026-12-21' });
  await store.ensureProfile({ userId: 'user_alice', displayName: 'Alice', avatarUrl: '' });
  await store.claimGuestIntoAccount({ userId: 'user_alice', clientId: 'cid_alice', todayDateKey: '2026-12-22', graceDateKey: '2026-12-22' });
  await store.recordDailyActivity({ userId: 'user_alice', dateKey: '2026-12-22', mode: 'dynasty', todayDate: '2026-12-22', graceDate: '2026-12-22' });
  // Linked browser ignores a new source
  assert.equal((await store.recordVisitSource({ clientId: 'cid_alice', source: 'discord', dateKey: '2026-12-22' })).saved, false);

  // Returning browser without source tries to record one later -> ignored
  await store.recordDailyActivity({ clientId: 'cid_bob', dateKey: '2026-12-21', mode: 'liveDraft', todayDate: '2026-12-21', graceDate: '2026-12-21' });
  assert.equal((await store.recordVisitSource({ clientId: 'cid_bob', source: 'late-tag', dateKey: '2026-12-22' })).saved, false);

  // Unfinished-game visitor with tag
  assert.equal((await store.recordVisitSource({ clientId: 'cid_lurker', source: 'reddit', dateKey: '2026-12-22' })).saved, true);

  // Older player who came back on day 5 (within 7 days, not next day)
  await store.recordDailyActivity({ clientId: 'cid_carol', dateKey: '2026-12-14', mode: 'final24', todayDate: '2026-12-14', graceDate: '2026-12-14' });
  await store.recordDailyActivity({ clientId: 'cid_carol', dateKey: '2026-12-19', mode: 'dynasty', todayDate: '2026-12-19', graceDate: '2026-12-19' });

  // Drafts started and finished
  await store.recordLiveDraftStart({ matchId: 'MUNIT1', dateKey: '2026-12-21', people: 2 });
  await store.recordLiveDraftStart({ matchId: 'MUNIT2', dateKey: '2026-12-21', people: 3 });
  await store.recordLiveDraftFinish({ matchId: 'MUNIT1' });
  // Finish with no saved start is ignored
  assert.equal((await store.recordLiveDraftFinish({ matchId: 'MNOSTART' })).updated, false);

  const nums = await store.getOwnerNumbers({ todayDate: '2026-12-23' });
  assert.equal(nums.todayDate, '2026-12-23');
  assert.equal(nums.firstTrackingDate, '2026-12-21');
  assert.equal(nums.days.length, 30);
  assert.equal(nums.days[0].dateKey, '2026-12-23');
  assert.equal(nums.days[0].isToday, true);

  const mon = nums.days.find((d) => d.dateKey === '2026-12-21');
  assert.equal(mon.newPlayers, 2, 'Alice (guest+account) + Bob = 2');
  assert.equal(mon.nextDayReady, true);
  assert.equal(mon.nextDayReturned, 1, 'Alice returned Tuesday');
  assert.equal(mon.within7Ready, false);
  assert.equal(mon.within7Returned, null, 'Window not over shows null, not 0');
  assert.equal(mon.final24Players, 1);
  assert.equal(mon.liveDraftPlayers, 1);
  assert.equal(mon.draftsStarted, 2);
  assert.equal(mon.draftsFinished, 1);

  const tue = nums.days.find((d) => d.dateKey === '2026-12-22');
  assert.equal(tue.newPlayers, 0);
  assert.equal(tue.nextDayReady, false);
  assert.equal(tue.nextDayReturned, null);
  assert.equal(tue.dynastyPlayers, 1);

  const carolDay = nums.days.find((d) => d.dateKey === '2026-12-14');
  assert.equal(carolDay.newPlayers, 1);
  assert.equal(carolDay.nextDayReady, true);
  assert.equal(carolDay.nextDayReturned, 0);
  assert.equal(carolDay.within7Ready, true);
  assert.equal(carolDay.within7Returned, 1);

  assert.deepEqual(nums.sources, [
    { source: 'reddit', arrived: 2, finishedGame: 1, cameBackLater: 1 },
  ]);

  // No names, ids, room codes, or match ids in response
  const raw = JSON.stringify(nums);
  for (const leak of ['Alice', 'user_alice', 'cid_alice', 'cid_bob', 'cid_carol', 'cid_lurker', 'MUNIT1', 'MUNIT2']) {
    assert.ok(!raw.includes(leak), `Response leaked ${leak}`);
  }

  // deleteProfile deletes player_sources for linked browsers
  assert.equal(await store.deleteProfile('user_alice'), true);
  const afterDelete = await store.getOwnerNumbers({ todayDate: '2026-12-23' });
  assert.deepEqual(afterDelete.sources, [
    { source: 'reddit', arrived: 1, finishedGame: 0, cameBackLater: 0 },
  ]);
  console.log('2/4 Store counting, retention windows, sources & deleteProfile checks passed.');
} finally {
  await rm(unitDir, { recursive: true, force: true });
}

// 3. RoomManager onDraftStart/onDraftComplete callbacks (online 2+ vs CPU vs local)
{
  const started = [];
  const completed = [];
  const rmgr = new RoomManager(() => {}, {
    onDraftStart: (info) => started.push(info),
    onDraftComplete: (humans, meta) => completed.push({ humans, meta }),
  });

  // Online 2-person draft counts
  const onlineRoom = rmgr.createRoom({ hostSocketId: 's1', hostName: 'One', playStyle: 'online', initialSettings: { mode: 'open-auction' } });
  rmgr.joinRoom({ code: onlineRoom.code, socketId: 's2', name: 'Two' });
  assert.equal(rmgr.startDraft(onlineRoom, 's1').ok, true);
  assert.equal(started.length, 1);
  assert.equal(started[0].matchId, onlineRoom.matchId);
  assert.equal(started[0].people, 2);
  // Complete the draft and confirm onDraftComplete receives { matchId }
  onlineRoom.simulation = {
    championId: onlineRoom.managers[0].id,
    standings: onlineRoom.managers.map((m, idx) => ({ id: m.id, wins: idx === 0 ? 4 : 2, losses: idx === 0 ? 2 : 4 })),
  };
  rmgr.recordSessionResult(onlineRoom);
  assert.equal(completed.length, 1);
  assert.equal(completed[0].meta?.matchId, onlineRoom.matchId);

  // CPU draft does not count
  const cpuRoom = rmgr.createRoom({ hostSocketId: 's3', hostName: 'Solo', playStyle: 'online', initialSettings: { mode: 'open-auction' } });
  rmgr.addBot(cpuRoom, 's3');
  assert.equal(rmgr.startDraft(cpuRoom, 's3').ok, true);
  assert.equal(started.length, 1);

  // Local same-screen draft does not count
  const localRoom = rmgr.createRoom({ hostSocketId: 's4', hostName: 'Local1', playStyle: 'local', initialSettings: { mode: 'open-auction' } });
  assert.equal(rmgr.startDraft(localRoom, 's4').ok, true);
  assert.equal(started.length, 1);

  for (const room of rmgr.rooms.values()) rmgr.clearTimers(room);
  clearInterval(rmgr.cleanupInterval);
  console.log('3/4 RoomManager online 2+ vs CPU/local draft start checks passed.');
}

// 4. Isolated HTTP server tests for access control & /api/visit-source cookie binding
async function runServerTest({ ownerIdsEnv, expectOwnerAccess }) {
  const fixture = await mkdtemp(join(tmpdir(), 'hoopduel-owner-srv-'));
  const port = await getFreePortBelow32768();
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
        OWNER_USER_IDS: ownerIdsEnv,
        SUPABASE_URL: '',
        SUPABASE_ANON_KEY: '',
        SUPABASE_SERVICE_ROLE_KEY: '',
        DATABASE_URL: '',
        SUPABASE_DB_URL: '',
        HOOPDUEL_LOCAL_DATA_FILE: join(fixture, 'data.json'),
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
      try { if (await fn()) return; } catch {}
      await new Promise((r) => setTimeout(r, 50));
    } while (Date.now() < end);
    assert.fail(`Timed out waiting for isolated server: ${log}`);
  };
  try {
    await waitFor(() => log.includes('server running'));

    // Guest gets 404 + no-store
    const guestRes = await fetch(`${origin}/api/owner/numbers`);
    assert.equal(guestRes.status, 404);
    assert.equal(guestRes.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await guestRes.json(), { ok: false });

    // HTML /owner/numbers looks identical to unknown page
    const ownerHtmlRes = await fetch(`${origin}/owner/numbers`);
    const missingHtmlRes = await fetch(`${origin}/definitely-missing-page`);
    assert.equal(ownerHtmlRes.status, 404);
    const ownerHtml = await ownerHtmlRes.text();
    const missingHtml = await missingHtmlRes.text();
    assert.ok(ownerHtml.includes('Page not found | HoopDuel'));
    assert.ok(ownerHtml.includes('noindex, nofollow'));
    assert.ok(missingHtml.includes('Page not found | HoopDuel'));

    // Sign up user
    const jar = {};
    const signupRes = await fetch(`${origin}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'owner-test@example.com', password: 'password123', displayName: 'Tester' }),
    });
    assert.equal(signupRes.status, 200);
    mergeCookies(jar, signupRes);
    const signupData = await signupRes.json();
    const userId = signupData.user.id;

    // Visit source binds to req.guestClientId cookie (ignores body clientId)
    const guestJar = {};
    const srcRes = await fetch(`${origin}/api/visit-source`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source: 'webgames', clientId: 'spoofed_client_id' }),
    });
    assert.equal(srcRes.status, 200);
    mergeCookies(guestJar, srcRes);
    assert.ok(guestJar.hd_gid, 'Sets hd_gid cookie');

    const badSrcRes = await fetch(`${origin}/api/visit-source`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieHeader(guestJar) },
      body: JSON.stringify({ source: 'BAD_TAG!' }),
    });
    assert.equal(badSrcRes.status, 400);

    // Check /api/owner/numbers access
    if (expectOwnerAccess) {
      // Restart check with exact userId not needed when we pass userId in a separate test
      return { userId, guestJar, dataFile: join(fixture, 'data.json') };
    }
    const authRes = await fetch(`${origin}/api/owner/numbers`, {
      headers: { Cookie: cookieHeader(jar) },
    });
    assert.equal(authRes.status, 404);
    assert.equal(authRes.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await authRes.json(), { ok: false });
    return { userId, guestJar, dataFile: join(fixture, 'data.json') };
  } finally {
    server.kill();
    await rm(fixture, { recursive: true, force: true });
  }
}

await runServerTest({ ownerIdsEnv: '', expectOwnerAccess: false });

// Now test owner access with a known pre-seeded OWNER_USER_IDS match
{
  const fixture = await mkdtemp(join(tmpdir(), 'hoopduel-owner-ok-'));
  const port = await getFreePortBelow32768();
  const origin = `http://127.0.0.1:${port}`;
  const dataFile = join(fixture, 'data.json');
  const startServer = async (ownerIds) => {
    const srv = spawn(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        "import net from 'node:net';process.stdin.on('data',d=>{const v=d.toString().trim();if(v.startsWith('OWNER='))process.env.OWNER_USER_IDS=v.slice(6);});const old=net.Server.prototype.listen;net.Server.prototype.listen=function(p,h,...args){return old.call(this,p,'127.0.0.1',...args)};await import('./server/index.js')",
      ],
      {
        env: {
          ...process.env,
          NODE_ENV: 'development',
          PORT: String(port),
          AUTH_TEST_MODE: '1',
          OWNER_USER_IDS: ownerIds,
          SUPABASE_URL: '',
          SUPABASE_ANON_KEY: '',
          SUPABASE_SERVICE_ROLE_KEY: '',
          DATABASE_URL: '',
          SUPABASE_DB_URL: '',
          HOOPDUEL_LOCAL_DATA_FILE: dataFile,
        },
        stdio: ['pipe', 'pipe', 'pipe'],
      }
    );
    let log = '';
    srv.stdout.on('data', (d) => (log += d));
    srv.stderr.on('data', (d) => (log += d));
    const end = Date.now() + 12000;
    while (!log.includes('server running') && Date.now() < end) {
      await new Promise((r) => setTimeout(r, 50));
    }
    assert.ok(log.includes('server running'), `Server failed to start: ${log}`);
    return srv;
  };

  let srv = null;
  try {
    // Pass 1: discover test user id
    srv = await startServer('some_other_owner_id');
    const jar = {};
    const signup = await fetch(`${origin}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'check-owner@example.com', password: 'password123', displayName: 'Owner' }),
    });
    assert.equal(signup.status, 200);
    mergeCookies(jar, signup);
    const { user } = await signup.json();

    // Non-owner gets 404
    const denied = await fetch(`${origin}/api/owner/numbers`, { headers: { Cookie: cookieHeader(jar) } });
    assert.equal(denied.status, 404);
    assert.deepEqual(await denied.json(), { ok: false });

    // Record visit source after /api/me settles hd_gid cookie (ignoring spoofed body clientId)
    const guestJar = {};
    const meRes = await fetch(`${origin}/api/me`);
    assert.equal(meRes.status, 200);
    mergeCookies(guestJar, meRes);
    const meCid = decodeURIComponent(guestJar.hd_gid || '').split('.')[0];
    assert.ok(meCid, '/api/me sets hd_gid cookie');

    const srcRes = await fetch(`${origin}/api/visit-source`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieHeader(guestJar) },
      body: JSON.stringify({ source: 'webgames', clientId: 'spoofed_id_999' }),
    });
    assert.equal(srcRes.status, 200);
    mergeCookies(guestJar, srcRes);
    const rawCid = decodeURIComponent(guestJar.hd_gid || '').split('.')[0];
    assert.equal(rawCid, meCid, 'Uses same hd_gid cookie id as /api/me');
    assert.ok(rawCid && rawCid !== 'spoofed_id_999', 'Ignores body clientId');

    // Now authorize this exact account id via OWNER_USER_IDS and verify HTTP 200 + no-store + totals only
    srv.stdin.write(`OWNER=${user.id}\n`);
    await new Promise((r) => setTimeout(r, 150));
    const allowed = await fetch(`${origin}/api/owner/numbers`, { headers: { Cookie: cookieHeader(jar) } });
    assert.equal(allowed.status, 200);
    assert.equal(allowed.headers.get('cache-control'), 'no-store');
    const body = await allowed.json();
    assert.equal(body.ok, true);
    assert.deepEqual(body.sources, [{ source: 'webgames', arrived: 1, finishedGame: 0, cameBackLater: 0 }]);
    const serialized = JSON.stringify(body);
    assert.ok(!serialized.includes('check-owner@example.com'));
    assert.ok(!serialized.includes(user.id));
    assert.ok(!serialized.includes(rawCid));
    assert.ok(!serialized.includes('spoofed_id_999'));

    // Also verify email alone never grants access
    srv.stdin.write('OWNER=check-owner@example.com\n');
    await new Promise((r) => setTimeout(r, 150));
    const deniedAgain = await fetch(`${origin}/api/owner/numbers`, { headers: { Cookie: cookieHeader(jar) } });
    assert.equal(deniedAgain.status, 404);
    assert.deepEqual(await deniedAgain.json(), { ok: false });

    srv.kill();
    await new Promise((r) => setTimeout(r, 200));

    // Verify saved dataFile directly
    const store = new LeaderboardStore({ databaseUrl: '', dataFile });
    await store.ensureReady();
    assert.ok(!store.data.__playerSources?.spoofed_id_999, 'Ignored body clientId');
    assert.ok(store.data.__playerSources?.[rawCid], 'Saved under hd_gid cookie clientId');
  } finally {
    if (srv) srv.kill();
    await rm(fixture, { recursive: true, force: true });
  }
}
console.log('4/4 Access control & /api/visit-source cookie binding checks passed.');
console.log('OWNER NUMBERS VERIFICATION PASSED');
