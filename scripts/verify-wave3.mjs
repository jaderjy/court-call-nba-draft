// Wave 3 Verification Suite — Performance & Load Speed (P0 + P1)
// Covers:
// 1. Build bundle audit: homepage index-*.js excludes allPlayers/simProfiles; manual chunks exist cleanly.
// 2. Non-blocking server startup: HTTP port binds and answers / & /api/health immediately even if DB is unreachable.
// 3. Compression & Cache-Control headers: br/gzip Content-Encoding on HTML/JS/CSS/JSON, skipped on PNG,
//    immutable on /assets/*, 7d on /night-court/*, no-cache on /, no-store on user-specific API routes.
// 4. Non-blocking UI & preloading source contracts.

import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import zlib from 'node:zlib';
import { getTodayDateKey } from '../shared/dailyCalendar.js';

const read = (p) => readFileSync(p, 'utf8');

// =========================================================================
// 1. Build Bundle Audit
// =========================================================================
{
  const assetsDir = join('dist', 'assets');
  const files = readdirSync(assetsDir);
  const indexJs = files.find((f) => /^index-.*\.js$/.test(f));
  const nbaDirJs = files.find((f) => /^nba-directory-.*\.js$/.test(f));
  const simProfJs = files.find((f) => /^sim-profiles-.*\.js$/.test(f));
  const kernelJs = files.find((f) => /^possession-kernel-.*\.js$/.test(f));
  const soloEngineJs = files.find((f) => /^solo-engine-.*\.js$/.test(f));

  assert.ok(indexJs, 'Missing homepage index-*.js chunk');
  assert.ok(nbaDirJs, 'Missing isolated nba-directory-*.js chunk');
  assert.ok(simProfJs, 'Missing isolated sim-profiles-*.js chunk');
  assert.ok(kernelJs, 'Missing isolated possession-kernel-*.js chunk');
  assert.ok(soloEngineJs, 'Missing isolated solo-engine-*.js chunk');

  const entryContent = read(join(assetsDir, indexJs));
  assert.ok(!entryContent.includes('ALL_NBA_DIRECTORY'), 'Homepage bundle must not inline ALL_NBA_DIRECTORY');
  assert.ok(!entryContent.includes('COMPILED_SIM_PROFILES_BY_NBA_ID'), 'Homepage bundle must not inline COMPILED_SIM_PROFILES_BY_NBA_ID');
  assert.ok(!entryContent.includes('HISTORICAL_DEFENSE_SUMMARIES'), 'Homepage bundle must not inline HISTORICAL_DEFENSE_SUMMARIES');

  // Verify entry chunk does not statically import the heavy data/kernel chunks
  for (const heavy of [nbaDirJs, simProfJs, kernelJs, soloEngineJs]) {
    const heavyRef = new RegExp(`import\\s*[^;]*['"]\\./${heavy.replace(/\./g, '\\.')}['"]`);
    assert.ok(!heavyRef.test(entryContent), `Homepage entry must not statically import ${heavy}`);
  }

  const sizeKb = (name) => (statSync(join(assetsDir, name)).size / 1024).toFixed(1) + ' kB';
  console.log(
    `✓ Bundle split audit passed (index=${sizeKb(indexJs)}, nba-directory=${sizeKb(nbaDirJs)}, sim-profiles=${sizeKb(simProfJs)}, possession-kernel=${sizeKb(kernelJs)}, solo-engine=${sizeKb(soloEngineJs)}).`
  );

  // Save indexJs name for HTTP check below
  globalThis.__wave3IndexJs = indexJs;
}

// =========================================================================
// 2. Non-blocking UI & Preloading Source Contracts
// =========================================================================
{
  const preload = read('src/utils/preloadRoutes.ts');
  assert.match(preload, /function memoizeLoader/, 'preloadRoutes must memoize loaders');
  assert.match(preload, /saveData/, 'preloadRoutes must respect navigator.connection.saveData');
  assert.match(preload, /requestIdleCallback/, 'preloadRoutes must use requestIdleCallback with fallback');
  assert.match(preload, /window\.setTimeout\(\(\) => \{[\s\S]*requestIdleCallback/, 'scheduleIdlePreload must delay via setTimeout before scheduling requestIdleCallback');
  const homeIdleMatch = preload.match(/export function preloadHomeIdle\(\): void \{([\s\S]*?)\}/);
  assert.ok(homeIdleMatch && !homeIdleMatch[1].includes('loadFinal24'), 'preloadHomeIdle must not eagerly preload Final24 heavy data chunks');

  const app = read('src/App.tsx');
  assert.match(app, /from '\.\/utils\/preloadRoutes'/, 'App.tsx must reuse preloadRoutes loaders');
  assert.ok(!app.includes('#141a1b'), 'App.tsx LazyFallback/rejoining must use themed tokens instead of hardcoded #141a1b');

  const f24 = read('src/components/Final24Game.tsx');
  assert.ok(!f24.includes('Loading today’s Final 24…'), 'Final24Game must not block behind full-screen loading gate');
  assert.match(f24, /dailySyncing \? 'SYNCING RUN…'/, 'Final24Game run button must show its syncing label');
  assert.match(f24, /aria-busy=/, 'Final24Game must set aria-busy while syncing/submitting');

  const dc = read('src/components/DailyCapGame.tsx');
  assert.ok(!dc.includes('Promise.all(['), 'DailyCapGame must not block board render on Promise.all with sync');
  assert.match(dc, /hd_dynasty_board_v3:/, 'DailyCapGame must cache daily board by mode|dateKey|seed');
  assert.match(dc, /syncPending=\{!syncReady\}/, 'DailyCapGame must disable Lock five until sync completes');

  const board = read('src/components/dynasty/DynastyDraftBoard.tsx');
  assert.match(board, /syncPending \? 'Syncing run…' : 'Sim Series'/, 'DynastyDraftBoard must display Syncing run… until synced');

  const sock = read('src/utils/socket.ts');
  assert.match(sock, /transports:\s*\['websocket',\s*'polling'\]/, 'socket.ts should prefer WebSocket first');

  const storeSrc = read('server/leaderboardStore.js');
  assert.match(storeSrc, /to_regclass\('public\.final24_leaderboard_entries'\)/, 'LeaderboardStore must fast-path check tables via to_regclass');
  assert.match(storeSrc, /_lastInitAttemptAt/, 'LeaderboardStore must track degraded retry cooldown');
  assert.match(storeSrc, /finally\s*\{\s*this\._lastInitAttemptAt = Date\.now\(\);/, 'LeaderboardStore must refresh _lastInitAttemptAt in finally so cooldown starts after timeout');
  assert.match(storeSrc, /connectionTimeoutMillis:\s*10000/, 'LeaderboardStore should allow 10s Neon cold-start connect timeout');

  const { LeaderboardStore } = await import('../server/leaderboardStore.js');
  const cooldownStore = new LeaderboardStore({ databaseUrl: 'postgres://127.0.0.1:1/unreachable' });
  const firstMode = await cooldownStore.init();
  assert.equal(firstMode, 'degraded');
  assert.ok(Date.now() - cooldownStore._lastInitAttemptAt < 1000, 'Cooldown timestamp must be refreshed after failure');
  let initCalls = 0;
  const origInit = cooldownStore.init.bind(cooldownStore);
  cooldownStore.init = async () => { initCalls++; return origInit(); };
  const secondMode = await cooldownStore.ensureReady();
  assert.equal(secondMode, 'degraded');
  assert.equal(initCalls, 0, 'Immediate ensureReady() must honor degraded cooldown without re-invoking init()');

  console.log('✓ Non-blocking UI, preloading & socket source assertions passed.');
}

// =========================================================================
// 3. Non-Blocking Server Startup with Unreachable Postgres
// =========================================================================
{
  const port = 21971;
  const origin = `http://127.0.0.1:${port}`;
  const t0 = Date.now();
  const server = spawn(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      "import net from 'node:net';const old=net.Server.prototype.listen;net.Server.prototype.listen=function(p,h,...args){return old.call(this,p,'127.0.0.1',...args)};await import('./server/index.js')",
    ],
    {
      env: { ...process.env, PORT: String(port), FINAL24_DRAFT_START_TEST: '2099-01-01', DATABASE_URL: 'postgres://127.0.0.1:1/unreachable', SUPABASE_DB_URL: '' },
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );
  let log = '';
  const waitForHttp = async (url, timeout = 3000) => {
    const end = Date.now() + timeout;
    do {
      try {
        const res = await fetch(url);
        return res;
      } catch {}
      await new Promise((r) => setTimeout(r, 30));
    } while (Date.now() < end);
    assert.fail('Server did not bind quickly when DB was unreachable: ' + log);
  };
  try {
    server.stdout.on('data', (d) => (log += d));
    server.stderr.on('data', (d) => (log += d));
    const rootRes = await waitForHttp(`${origin}/`);
    const bindMs = Date.now() - t0;
    assert.equal(rootRes.status, 200, 'GET / must return 200 immediately');
    assert.ok(bindMs < 2500, `Expected immediate bind (<2500ms) even with unreachable DB, got ${bindMs}ms`);
    const healthRes = await fetch(`${origin}/api/health`);
    const healthJson = await healthRes.json();
    assert.ok(['initializing', 'degraded'].includes(healthJson.leaderboardStorage), `Unexpected storage state: ${healthJson.leaderboardStorage}`);
    console.log(`✓ Non-blocking startup passed (GET / answered 200 in ${bindMs}ms, storage=${healthJson.leaderboardStorage}).`);
  } finally {
    server.kill();
    await Promise.race([once(server, 'exit'), new Promise((r) => setTimeout(r, 3000))]);
  }
}

// =========================================================================
// 4. Compression & Cache-Control Header Verification (Raw Node HTTP)
// =========================================================================
{
  const fixture = await mkdtemp(join(tmpdir(), 'hoopduel-wave3-srv-'));
  const port = 21972;
  const origin = `http://127.0.0.1:${port}`;
  const server = spawn(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      "import net from 'node:net';const old=net.Server.prototype.listen;net.Server.prototype.listen=function(p,h,...args){return old.call(this,p,'127.0.0.1',...args)};await import('./server/index.js')",
    ],
    {
      env: { ...process.env, PORT: String(port), FINAL24_DRAFT_START_TEST: '2099-01-01', DATABASE_URL: '', SUPABASE_DB_URL: '', HOOPDUEL_LOCAL_DATA_FILE: join(fixture, 'data.json') },
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );
  let log = '';
  const waitFor = async (fn, timeout = 12000) => {
    const end = Date.now() + timeout;
    do { try { if (await fn()) return; } catch {} await new Promise((r) => setTimeout(r, 40)); } while (Date.now() < end);
    assert.fail('Timed out waiting for isolated server: ' + log);
  };

  // Raw HTTP GET that does NOT auto-decompress so we can verify Content-Encoding + exact byte parity
  const http = await import('node:http');
  const rawGet = (path, acceptEncoding = '') => new Promise((resolve, reject) => {
    const headers = acceptEncoding ? { 'Accept-Encoding': acceptEncoding } : {};
    const req = http.get({ host: '127.0.0.1', port, path, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
  });

  try {
    server.stdout.on('data', (d) => (log += d));
    server.stderr.on('data', (d) => (log += d));
    await waitFor(() => log.includes('server running'));

    // GET /
    const rootRes = await rawGet('/', 'br, gzip');
    assert.equal(rootRes.status, 200);
    assert.equal(rootRes.headers['cache-control'], 'no-cache');
    assert.equal(rootRes.headers['content-encoding'], 'br');
    assert.match(String(rootRes.headers['vary'] || ''), /Accept-Encoding/i);
    const rootHtml = zlib.brotliDecompressSync(rootRes.body).toString('utf8');
    assert.match(rootHtml, /HoopDuel/i);

    // GET /assets/index-*.js with br and gzip
    const indexPath = `/assets/${globalThis.__wave3IndexJs}`;
    const diskBytes = readFileSync(join('dist', 'assets', globalThis.__wave3IndexJs));
    const brAsset = await rawGet(indexPath, 'br');
    assert.equal(brAsset.status, 200);
    assert.equal(brAsset.headers['content-encoding'], 'br');
    assert.match(String(brAsset.headers['cache-control'] || ''), /public,\s*max-age=31536000,\s*immutable/);
    assert.deepEqual(zlib.brotliDecompressSync(brAsset.body), diskBytes, 'Brotli asset bytes must match disk exactly');

    const gzAsset = await rawGet(indexPath, 'gzip');
    assert.equal(gzAsset.status, 200);
    assert.equal(gzAsset.headers['content-encoding'], 'gzip');
    assert.deepEqual(zlib.gunzipSync(gzAsset.body), diskBytes, 'Gzip asset bytes must match disk exactly');

    // Accept-Encoding quality q=0 must exclude br and fall back to gzip
    const q0Asset = await rawGet(indexPath, 'br;q=0, gzip');
    assert.equal(q0Asset.status, 200);
    assert.equal(q0Asset.headers['content-encoding'], 'gzip', 'br;q=0 must honor quality weight and select gzip');
    assert.deepEqual(zlib.gunzipSync(q0Asset.body), diskBytes);

    // No Accept-Encoding must still emit Vary: Accept-Encoding on compressible assets
    const noEncAsset = await rawGet(indexPath, '');
    assert.equal(noEncAsset.status, 200);
    assert.equal(noEncAsset.headers['content-encoding'], undefined);
    assert.match(String(noEncAsset.headers['vary'] || ''), /Accept-Encoding/i, 'Missing Accept-Encoding must still send Vary: Accept-Encoding');

    // Tiny <1KB static JS asset must skip compression
    const tinyJs = readdirSync(join('dist', 'assets')).find((f) => /^chevron-down-.*\.js$/.test(f));
    if (tinyJs) {
      const tinyRes = await rawGet(`/assets/${tinyJs}`, 'br, gzip');
      assert.equal(tinyRes.status, 200);
      assert.equal(tinyRes.headers['content-encoding'], undefined, 'Tiny <1KB static asset must skip compression');
      assert.match(String(tinyRes.headers['vary'] || ''), /Accept-Encoding/i);
    }

    // GET /night-court/fox.png — already compressed binary image must NOT get Content-Encoding
    const pngRes = await rawGet('/night-court/fox.png', 'br, gzip');
    assert.equal(pngRes.status, 200);
    assert.equal(pngRes.headers['content-encoding'], undefined, 'PNG must not be re-compressed');
    assert.match(String(pngRes.headers['cache-control'] || ''), /max-age=604800/);

    // GET /api/daily-feature & /api/dynasty/v3/board
    const today = getTodayDateKey();
    const featRes = await rawGet('/api/daily-feature', 'gzip');
    assert.equal(featRes.status, 200);
    assert.match(String(featRes.headers['cache-control'] || ''), /public,\s*max-age=60/);
    const featRaw = featRes.headers['content-encoding'] === 'gzip' ? zlib.gunzipSync(featRes.body).toString('utf8') : featRes.body.toString('utf8');
    const featJson = JSON.parse(featRaw);
    for (const p of featJson.players) {
      assert.ok(!('ovr' in p) && !('ratings' in p), 'No OVR leakage in /api/daily-feature');
    }

    const boardRes = await rawGet(`/api/dynasty/v3/board?mode=daily&dateKey=${today}`, 'gzip');
    assert.equal(boardRes.status, 200);
    assert.equal(boardRes.headers['content-encoding'], 'gzip');
    assert.match(String(boardRes.headers['cache-control'] || ''), /public,\s*max-age=300/);
    const boardJson = JSON.parse(zlib.gunzipSync(boardRes.body).toString('utf8'));
    assert.equal(boardJson.ok, true);

    // User-specific routes must be no-store
    const f24Res = await rawGet('/api/final24/daily?clientId=wave3TestClient1', 'gzip');
    assert.equal(f24Res.status, 200);
    assert.equal(f24Res.headers['cache-control'], 'no-store');
    const lbRes = await rawGet(`/api/leaderboard/final24?dateKey=${today}`, 'gzip');
    assert.equal(lbRes.status, 200);
    assert.equal(lbRes.headers['cache-control'], 'no-store');

    const ratio = ((brAsset.body.length / diskBytes.length) * 100).toFixed(1);
    console.log(
      `✓ Compression & Cache-Control passed (index.js raw=${(diskBytes.length / 1024).toFixed(1)}kB -> br=${(brAsset.body.length / 1024).toFixed(1)}kB [${ratio}%], gz=${(gzAsset.body.length / 1024).toFixed(1)}kB).`
    );
  } finally {
    server.kill();
    await Promise.race([once(server, 'exit'), new Promise((r) => setTimeout(r, 3000))]);
    await rm(fixture, { recursive: true, force: true });
  }
}

console.log('WAVE 3 VERIFICATION PASSED');
