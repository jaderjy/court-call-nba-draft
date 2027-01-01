import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import {
  sanitizeJerseyConfig,
  sanitizePinnedBanners,
  validateHandle,
} from '../shared/authValidation.js';
import {
  AUTH_PROMPT_COOLDOWN_MS,
  isSoftPromptInCooldown,
  shouldShowSoftPrompt,
} from '../shared/softPromptCooldown.js';
import { LeaderboardStore } from '../server/leaderboardStore.js';
import { getOgCacheStats, ogPngCache, renderCompareOgPng, renderDefaultOgPng } from '../server/ogRenderer.js';
import { getTodayDateKey } from '../shared/dailyCalendar.js';
import { getFinal24DailyPuzzle, validateFinal24PartialPick } from '../shared/final24Engine.js';
import { PLAYERS } from '../shared/players.js';
import { getDynastyV22Board } from '../server/dynastyDraft.js';

// 1. Unit tests: handle, jersey config, pinned banners, soft prompt cooldown
{
  assert.deepEqual(validateHandle(''), { ok: true, handle: null });
  assert.deepEqual(validateHandle(null), { ok: true, handle: null });
  assert.deepEqual(validateHandle('@Court_GM9'), { ok: true, handle: 'Court_GM9' });
  assert.equal(validateHandle('ab').ok, false);
  assert.equal(validateHandle('a'.repeat(21)).ok, false);
  assert.equal(validateHandle('bad-handle').ok, false);
  assert.equal(validateHandle('bad space').ok, false);
  for (const reserved of ['admin', 'API', 'login', 'signup', 'account', 'daily', 'final-24', 'final24', 'gm', 'c', 'match', 'hoopduel', 'rankings']) {
    assert.equal(validateHandle(reserved).ok, false, `Expected reserved handle rejected: ${reserved}`);
  }

  assert.deepEqual(sanitizeJerseyConfig({}), { ok: true, jerseyConfig: {} });
  assert.deepEqual(sanitizeJerseyConfig({ number: '00', color: '#ff5a1f' }), { ok: true, jerseyConfig: { number: '00', color: '#FF5A1F' } });
  assert.deepEqual(sanitizeJerseyConfig({ number: '23' }), { ok: true, jerseyConfig: { number: '23', color: '#D24B0C' } });
  assert.equal(sanitizeJerseyConfig({ number: '100', color: '#D24B0C' }).ok, false);
  assert.equal(sanitizeJerseyConfig({ number: '7', color: 'orange' }).ok, false);

  assert.deepEqual(sanitizePinnedBanners(['a', 'b', 'a', 'c']), { ok: true, pinnedBanners: ['a', 'b', 'c'] });
  assert.equal(sanitizePinnedBanners(['a', 'b', 'c', 'd']).ok, false);

  const now = 1_700_000_000_000;
  assert.equal(isSoftPromptInCooldown(String(now - 1000), now), true);
  assert.equal(isSoftPromptInCooldown(String(now - AUTH_PROMPT_COOLDOWN_MS - 1), now), false);
  assert.equal(shouldShowSoftPrompt({ authenticated: true, authConfigured: true, dismissedAtRaw: null, now }), false);
  assert.equal(shouldShowSoftPrompt({ authenticated: false, authConfigured: false, dismissedAtRaw: null, now }), false);
  assert.equal(shouldShowSoftPrompt({ authenticated: false, authConfigured: true, dismissedAtRaw: String(now - 1000), now }), false);
  assert.equal(shouldShowSoftPrompt({ authenticated: false, authConfigured: true, bypassCooldown: true, dismissedAtRaw: String(now - 1000), now }), true);
  assert.equal(shouldShowSoftPrompt({ authenticated: false, authConfigured: true, dismissedAtRaw: String(now - AUTH_PROMPT_COOLDOWN_MS - 1000), now }), true);
}
console.log('1/6 Validation & soft-prompt cooldown unit checks passed.');

// 2. OG renderer unit check: PNG magic bytes & LRU cache hit + cap < 15 MB
{
  const before = getOgCacheStats();
  const png1 = await renderDefaultOgPng({ view: 'final-24', dailyNumber: 42 });
  assert.equal(png1[0], 0x89);
  assert.equal(png1[1], 0x50);
  assert.equal(png1[2], 0x4e);
  assert.equal(png1[3], 0x47);
  const mid = getOgCacheStats();
  assert.ok(mid.misses > before.misses);
  assert.ok(mid.bytes < 15 * 1024 * 1024);
  const png2 = await renderDefaultOgPng({ view: 'final-24', dailyNumber: 42 });
  const after = getOgCacheStats();
  assert.equal(after.hits, mid.hits + 1);
  assert.equal(Buffer.compare(png1, png2), 0);

  const cmpPng = await renderCompareOgPng({
    token: 'testtok123',
    mode: 'final24',
    challengeNumber: 42,
    senderName: 'TestGM',
    senderHandle: 'test_gm',
    summary: { score: 88.4, winProb: 74, multiplierDisplay: '1.19' },
  });
  assert.equal(cmpPng[0], 0x89);
  assert.equal(cmpPng[1], 0x50);
  assert.ok(ogPngCache.maxBytes < 15 * 1024 * 1024);
}
console.log('2/6 Satori PNG OG rendering & LRU cache checks passed.');

// Helper to find a valid Final 24 trio for today
function findValidTrio(dateKey) {
  const puzzle = getFinal24DailyPuzzle(dateKey);
  const lockedSet = new Set(puzzle.lockedPair.map((p) => p.id));
  const pool = PLAYERS.filter((p) => p?.id && !lockedSet.has(p.id)).map((p) => p.id);
  const picks = [];
  for (const id of pool) {
    if (picks.length === 0) {
      if (validateFinal24PartialPick(puzzle, [null, null, null], 0, id, []).ok) picks.push(id);
    } else if (picks.length === 1) {
      if (validateFinal24PartialPick(puzzle, [picks[0], null, null], 1, id, []).ok) picks.push(id);
    } else if (picks.length === 2) {
      if (validateFinal24PartialPick(puzzle, [picks[0], picks[1], null], 2, id, []).ok) {
        picks.push(id);
        return picks;
      }
    }
  }
  throw new Error('Could not find valid Final 24 trio for test');
}

function makeCookieJar() {
  const map = new Map();
  return {
    capture(res) {
      const list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
      for (const raw of list) {
        const pair = raw.split(';')[0];
        const idx = pair.indexOf('=');
        if (idx <= 0) continue;
        const name = pair.slice(0, idx).trim();
        const val = pair.slice(idx + 1).trim();
        if (!val || /Max-Age=0/i.test(raw)) map.delete(name);
        else map.set(name, val);
      }
    },
    header() {
      return Array.from(map.entries()).map(([k, v]) => `${k}=${v}`).join('; ');
    },
    has(name) {
      return map.has(name);
    },
  };
}

async function req(origin, jar, path, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (jar?.header()) headers.Cookie = jar.header();
  if (opts.body !== undefined && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${origin}${path}`, {
    ...opts,
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    redirect: 'manual',
  });
  jar?.capture(res);
  return res;
}

const fixture = await mkdtemp(join(tmpdir(), 'hoopduel-stage2-'));
const dataFile = join(fixture, 'leaderboards.json');
const today = getTodayDateKey();
const board = getDynastyV22Board('daily', today);
const sampleLineup = board.players.slice(0, 5);

// Seed guest milestones BEFORE starting the server so the server loads them on boot
{
  const seedStore = new LeaderboardStore({ databaseUrl: '', dataFile });
  await seedStore.recordDynastyMilestones({
    userId: null,
    clientId: 'guest_rafter_01',
    dateKey: '2026-12-20',
    rings: 2,
    totalWins: 8,
    totalLosses: 2,
    lineup: sampleLineup,
    houseRule: 'Test House Rule',
    boardLayout: 'Balanced Board',
    challengeNumber: 120,
  });
  await seedStore.recordDynastyMilestones({
    userId: null,
    clientId: 'guest_rafter_a',
    dateKey: '2026-12-25',
    rings: 3, // awards ring_1, back_to_back, 3peat
    totalWins: 12,
    totalLosses: 3,
    lineup: sampleLineup,
    houseRule: 'Holiday Cap',
    boardLayout: 'Classic Board',
    challengeNumber: 125,
  });
}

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
      NODE_ENV: 'test',
      AUTH_TEST_MODE: '1',
      DATABASE_URL: '',
      SUPABASE_DB_URL: '',
      SUPABASE_URL: '',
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
    await new Promise((r) => setTimeout(r, 60));
  } while (Date.now() < end);
  assert.fail(`Timed out waiting for server: ${log}`);
};

try {
  await waitFor(() => log.includes('server running'));

  // 3. Bootstrap guest cookies matching seeded rafters, then signup User A & User B
  const jarA = makeCookieJar();
  const jarB = makeCookieJar();
  const jarGuest = makeCookieJar();

  // Bootstrap real hd_gid cookies from existing unclaimed guest IDs
  const bootA = await (await req(origin, jarA, '/api/daily-status?clientId=guest_rafter_a')).json();
  assert.equal(bootA.ok, true);
  assert.equal(bootA.milestones.length, 3);
  const bootB = await (await req(origin, jarB, '/api/daily-status?clientId=guest_rafter_01')).json();
  assert.equal(bootB.ok, true);
  assert.equal(bootB.milestones.length, 2);

  const suA = await (await req(origin, jarA, '/api/auth/signup', {
    method: 'POST',
    body: { email: 'gma@example.test', password: 'password123', displayName: 'Alpha GM' },
  })).json();
  assert.equal(suA.ok, true);

  const suB = await (await req(origin, jarB, '/api/auth/signup', {
    method: 'POST',
    body: { email: 'gmb@example.test', password: 'password123', displayName: 'Beta GM' },
  })).json();
  assert.equal(suB.ok, true);

  const updA = await req(origin, jarA, '/api/account/profile', {
    method: 'PATCH',
    body: {
      displayName: 'Alpha GM',
      avatarUrl: '',
      handle: '@Alpha_GM',
      jerseyConfig: { number: '23', color: '#FF5A1F' },
      isPublic: false,
    },
  });
  assert.equal(updA.status, 200);
  const updAJson = await updA.json();
  assert.equal(updAJson.profile.handle, 'Alpha_GM');
  assert.deepEqual(updAJson.profile.jerseyConfig, { number: '23', color: '#FF5A1F' });
  assert.equal(updAJson.profile.isPublic, false);

  // Case-insensitive duplicate handle -> 409
  const dupB = await req(origin, jarB, '/api/account/profile', {
    method: 'PATCH',
    body: { displayName: 'Beta GM', avatarUrl: '', handle: 'alpha_gm' },
  });
  assert.equal(dupB.status, 409);

  // Private profile -> 404 for anonymous/other, 200 for owner
  assert.equal((await req(origin, jarGuest, '/api/gm/Alpha_GM')).status, 404);
  assert.equal((await req(origin, jarB, '/api/gm/Alpha_GM')).status, 404);
  const ownerPreview = await req(origin, jarA, '/api/gm/Alpha_GM');
  assert.equal(ownerPreview.status, 200);
  assert.equal((await ownerPreview.json()).isOwner, true);
  // Private SSR -> 404 + noindex
  const privSsr = await req(origin, jarGuest, '/gm/Alpha_GM');
  assert.equal(privSsr.status, 404);
  assert.match(await privSsr.text(), /noindex, nofollow/);

  // Flip User A to public
  const pubRes = await req(origin, jarA, '/api/account/profile', {
    method: 'PATCH',
    body: { displayName: 'Alpha GM', avatarUrl: '', isPublic: true },
  });
  assert.equal(pubRes.status, 200);
  console.log('3/6 Handle claim, 409 uniqueness & public/private visibility checks passed.');

  // 4. Test milestones guest claim via live API, /api/me, /api/daily-status & pin cap (<=3)
  const claimARes = await req(origin, jarA, '/api/auth/claim-guest', {
    method: 'POST',
    body: { clientId: 'guest_rafter_a' },
  });
  assert.equal(claimARes.status, 200);
  const claimA = await claimARes.json();
  assert.equal(claimA.ok, true);
  assert.equal(claimA.milestones.length, 3); // ring_1, back_to_back, 3peat
  const aMilestones = claimA.milestones;

  const claimBRes = await req(origin, jarB, '/api/auth/claim-guest', {
    method: 'POST',
    body: { clientId: 'guest_rafter_01' },
  });
  assert.equal(claimBRes.status, 200);
  const claimB = await claimBRes.json();
  assert.equal(claimB.ok, true);
  assert.equal(claimB.milestones.length, 2); // ring_1 + back_to_back

  // Pinning > 3 banners returns 400
  const tooManyPins = await req(origin, jarA, '/api/account/profile', {
    method: 'PATCH',
    body: { displayName: 'Alpha GM', avatarUrl: '', pinnedBanners: ['x1', 'x2', 'x3', 'x4'] },
  });
  assert.equal(tooManyPins.status, 400);

  // Pinning valid earned banners persists
  const pinIds = aMilestones.slice(0, 3).map((m) => m.id);
  const validPins = await req(origin, jarA, '/api/account/profile', {
    method: 'PATCH',
    body: { displayName: 'Alpha GM', avatarUrl: '', pinnedBanners: pinIds },
  });
  assert.equal(validPins.status, 200);
  const dailyStatusA = await (await req(origin, jarA, '/api/daily-status')).json();
  assert.equal(dailyStatusA.milestones.length, 3);
  const meA = await (await req(origin, jarA, '/api/me')).json();
  assert.equal(meA.milestones.length, 3);
  console.log('4/6 Arena Rafters award, claim-guest, /api/me & 3-banner pin cap checks passed.');

  // 5. Complete Final 24 for User A, verify GM profile aggregation & spoiler-free Compare links
  const unauthCmp = await req(origin, jarGuest, '/api/compare', {
    method: 'POST',
    body: { mode: 'final24', dateKey: today },
  });
  assert.equal(unauthCmp.status, 401);

  const preRunCmp = await req(origin, jarA, '/api/compare', {
    method: 'POST',
    body: { mode: 'final24', dateKey: today },
  });
  assert.equal(preRunCmp.status, 409);

  const trio = findValidTrio(today);
  const subA = await (await req(origin, jarA, '/api/final24/attempt', {
    method: 'POST',
    body: { type: 'submit', dateKey: today, recalledIds: trio, playId: 'flare' },
  })).json();
  assert.equal(subA.ok, true);
  const bankA = await (await req(origin, jarA, '/api/final24/attempt', {
    method: 'POST',
    body: { type: 'bank', dateKey: today },
  })).json();
  assert.equal(bankA.ok, true);
  assert.equal(bankA.attempt.status, 'complete');

  // GM public API + SSR
  const gmPub = await req(origin, jarGuest, '/api/gm/alpha_gm');
  assert.equal(gmPub.status, 200);
  const gmJson = await gmPub.json();
  assert.equal(gmJson.stats.final24.runsCompleted, 1);
  assert.ok(gmJson.signaturePlayers.final24?.name, 'Signature Final 24 player should be populated');
  assert.equal(gmJson.rafters.pinned.length, 3);
  const gmSsr = await req(origin, jarGuest, '/gm/alpha_gm');
  assert.equal(gmSsr.status, 200);
  const gmHtml = await gmSsr.text();
  assert.match(gmHtml, /index, follow/);
  assert.match(gmHtml, /\/api\/og\/gm\/Alpha_GM\.png/);

  // Create Compare link (tamper payload must be ignored — server uses persisted snapshot!)
  const cmp1 = await (await req(origin, jarA, '/api/compare', {
    method: 'POST',
    body: { mode: 'final24', dateKey: today, score: 999.9, recalledIds: ['fake'] },
  })).json();
  assert.equal(cmp1.ok, true);
  const cmp2 = await (await req(origin, jarA, '/api/compare', {
    method: 'POST',
    body: { mode: 'final24', dateKey: today },
  })).json();
  assert.equal(cmp1.token, cmp2.token, 'Compare token must be idempotent per (user, mode, date)');

  // Unfinished viewer sees ZERO spoilers in JSON or SSR
  const lockedView = await (await req(origin, jarGuest, `/api/compare/${cmp1.token}`)).json();
  assert.equal(lockedView.unlocked, false);
  assert.equal(lockedView.senderFull, undefined);
  assert.equal(lockedView.senderSummary.score, bankA.attempt.officialResult.score);
  const lockedStr = JSON.stringify(lockedView);
  for (const pid of trio) {
    assert.ok(!lockedStr.includes(pid), `Spoiler leak in locked compare JSON: ${pid}`);
  }
  assert.ok(!lockedStr.includes('"recalledPlayers"'));
  assert.ok(!lockedStr.includes('"playName"'));
  assert.ok(!lockedStr.includes('"playId"'));

  const cmpSsr = await (await req(origin, jarGuest, `/c/${cmp1.token}`)).text();
  assert.match(cmpSsr, new RegExp(`/api/og/compare/${cmp1.token}\\.png`));
  for (const pid of trio) assert.ok(!cmpSsr.includes(pid));

  // Sender sees unlocked view
  const senderView = await (await req(origin, jarA, `/api/compare/${cmp1.token}`)).json();
  assert.equal(senderView.unlocked, true);
  assert.equal(senderView.isSender, true);
  assert.ok(senderView.senderFull?.recalledPlayers?.length === 3);

  // Viewer B finishes today's Final 24 -> unlocks both sender & viewer runs!
  await req(origin, jarB, '/api/final24/attempt', {
    method: 'POST',
    body: { type: 'submit', dateKey: today, recalledIds: trio, playId: 'pnr' },
  });
  await req(origin, jarB, '/api/final24/attempt', {
    method: 'POST',
    body: { type: 'bank', dateKey: today },
  });
  const unlockedB = await (await req(origin, jarB, `/api/compare/${cmp1.token}`)).json();
  assert.equal(unlockedB.unlocked, true);
  assert.equal(unlockedB.isSender, false);
  assert.equal(unlockedB.senderFull?.recalledPlayers?.length, 3);
  assert.equal(unlockedB.viewerFull?.recalledPlayers?.length, 3);
  console.log('5/6 GM profile aggregation, Signature Players & spoiler-free Compare checks passed.');

  // 6. All 4 PNG OG routes return valid PNG magic bytes + Cache-Control + no Set-Cookie
  for (const ogPath of [
    '/api/og/default.png',
    `/api/og/compare/${cmp1.token}.png`,
    '/api/og/match/MUNKNOWN.png',
    '/api/og/gm/Alpha_GM.png',
    '/api/og/gm/does_not_exist.png',
  ]) {
    const r = await fetch(`${origin}${ogPath}`);
    assert.equal(r.status, 200, ogPath);
    assert.equal(r.headers.get('content-type'), 'image/png', ogPath);
    assert.equal(r.headers.get('cache-control'), 'public, max-age=300', ogPath);
    assert.equal(r.headers.get('set-cookie'), null, `Unexpected Set-Cookie on ${ogPath}`);
    const bytes = new Uint8Array(await r.arrayBuffer());
    assert.equal(bytes[0], 0x89, ogPath);
    assert.equal(bytes[1], 0x50, ogPath);
    assert.equal(bytes[2], 0x4e, ogPath);
    assert.equal(bytes[3], 0x47, ogPath);
    assert.ok(bytes.byteLength > 5000, `${ogPath} PNG unexpectedly small: ${bytes.byteLength}`);
  }
  console.log('6/6 All PNG OG endpoints verified (magic bytes, headers, no Set-Cookie).');
  console.log('STAGE 2 IDENTITY, RAFTERS, COMPARE & OG VERIFICATION PASSED');
} finally {
  server.kill();
  await Promise.race([once(server, 'exit'), new Promise((r) => setTimeout(r, 3000))]);
  await rm(fixture, { recursive: true, force: true });
}
