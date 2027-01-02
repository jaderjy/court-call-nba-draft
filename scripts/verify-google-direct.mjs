// Direct Google sign-in: real Supabase adapter against a stand-in Google + Supabase (no network).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';

const sha = (v, enc) => createHash('sha256').update(v).digest(enc);
const fixture = await mkdtemp(join(tmpdir(), 'hoopduel-google-'));
const USER = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'hooper@example.test',
  app_metadata: { provider: 'google', providers: ['google'] },
  user_metadata: { full_name: 'Existing Hooper' },
};
const session = { access_token: 'sb_at', refresh_token: 'sb_rt', token_type: 'bearer', expires_in: 3600, user: USER };
let authorize = null; // last URL the server sent the player to
let failGoogle = false;
let failSupabase = false;
const calls = [];

const fake = createServer(async (req, res) => {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  const url = new URL(req.url, 'http://fake');
  const send = (status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  if (url.pathname === '/google/token') {
    const form = new URLSearchParams(raw);
    calls.push('google');
    if (failGoogle) return send(401, { error: 'invalid_client' });
    assert.equal(form.get('client_secret'), 'test-secret');
    assert.equal(form.get('redirect_uri'), authorize.searchParams.get('redirect_uri'));
    assert.equal(sha(form.get('code_verifier'), 'base64url'), authorize.searchParams.get('code_challenge'));
    return send(200, { id_token: 'google-id-token', access_token: 'google-at' });
  }
  if (url.pathname === '/auth/v1/token') {
    const body = JSON.parse(raw);
    const grant = url.searchParams.get('grant_type');
    calls.push(grant);
    if (grant === 'id_token') {
      if (failSupabase) return send(400, { error: 'invalid request', error_description: 'Unacceptable audience' });
      assert.equal(body.provider, 'google');
      assert.equal(body.id_token, 'google-id-token');
      assert.equal(body.access_token, 'google-at');
      // Same comparison Supabase makes against the ID token's nonce claim
      assert.equal(sha(body.nonce, 'hex'), authorize.searchParams.get('nonce'));
    }
    return send(200, session);
  }
  if (url.pathname === '/auth/v1/user') return send(200, USER);
  return send(404, {});
});
fake.listen(0, '127.0.0.1');
await once(fake, 'listening');
const fakeOrigin = `http://127.0.0.1:${fake.address().port}`;

async function withServer(port, extraEnv, fn) {
  const origin = `http://127.0.0.1:${port}`;
  const server = spawn(process.execPath, ['--input-type=module', '-e', `
    import net from 'node:net';
    const listen = net.Server.prototype.listen;
    net.Server.prototype.listen = function (p, h, ...a) { return listen.call(this, p, '127.0.0.1', ...a); };
    const realFetch = globalThis.fetch;
    globalThis.fetch = (u, o) => realFetch(String(u) === 'https://oauth2.googleapis.com/token' ? '${fakeOrigin}/google/token' : u, o);
    await import('./server/index.js');`], {
    env: {
      ...process.env,
      NODE_ENV: 'development',
      AUTH_TEST_MODE: '1',
      PORT: String(port),
      PUBLIC_URL: '',
      CANONICAL_URL: origin,
      SUPABASE_URL: fakeOrigin,
      SUPABASE_ANON_KEY: 'anon',
      SUPABASE_SERVICE_ROLE_KEY: '',
      SUPABASE_JWT_SECRET: '',
      DATABASE_URL: '',
      SUPABASE_DB_URL: '',
      GOOGLE_OAUTH_CLIENT_ID: '',
      GOOGLE_OAUTH_CLIENT_SECRET: '',
      GOOGLE_OAUTH_DIRECT: '',
      HOOPDUEL_LOCAL_DATA_FILE: join(fixture, `${port}.json`),
      ...extraEnv,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  server.stdout.on('data', (d) => (log += d));
  server.stderr.on('data', (d) => (log += d));
  try {
    const end = Date.now() + 15000;
    while (!log.includes('server running')) {
      assert.ok(Date.now() < end && server.exitCode === null, `Server did not start: ${log}`);
      await new Promise((r) => setTimeout(r, 50));
    }
    await fn(origin);
  } finally {
    server.kill();
    await Promise.race([once(server, 'exit'), new Promise((r) => setTimeout(r, 3000))]);
  }
}

const go = async (url, cookie = '') => {
  const res = await fetch(url, { redirect: 'manual', headers: cookie ? { Cookie: cookie } : {} });
  const jar = res.headers.getSetCookie().filter((c) => !/max-age=0/i.test(c)).map((c) => c.split(';')[0]).join('; ');
  return { location: res.headers.get('location') || '', jar };
};
const start = async (origin, query = '') => {
  const r = await go(`${origin}/api/auth/oauth/google?returnTo=%2Faccount${query}`);
  authorize = new URL(r.location);
  return r;
};
const isDirect = (loc) => loc.startsWith('https://accounts.google.com/');
const isLegacy = (loc) => loc.startsWith(`${fakeOrigin}/auth/v1/authorize`);
const callback = (origin, jar, params) => go(`${origin}/api/auth/google/callback?${new URLSearchParams(params)}`, jar);
const creds = { GOOGLE_OAUTH_CLIENT_ID: 'test-client', GOOGLE_OAUTH_CLIENT_SECRET: 'test-secret' };

try {
  // 1. Nothing configured: exactly today's behaviour, even on the test link
  await withServer(21961, {}, async (origin) => {
    assert.ok(isLegacy((await start(origin)).location));
    assert.ok(isLegacy((await start(origin, '&via=direct')).location));
    assert.match((await callback(origin, '', { code: 'x', state: 'y' })).location, /^\/login\?authError=/);
  });

  // 2. Credentials only: players keep the Supabase route, the test link uses the direct one
  await withServer(21962, creds, async (origin) => {
    assert.ok(isLegacy((await start(origin)).location));
    const s = await start(origin, '&via=direct');
    assert.ok(isDirect(s.location));
    failSupabase = true;
    const bad = await callback(origin, s.jar, { code: 'c', state: authorize.searchParams.get('state') });
    assert.match(bad.location, /^\/login\?authError=Direct/, 'test link must surface the failure');
    failSupabase = false;
  });

  // 3. Switched on
  await withServer(21963, { ...creds, GOOGLE_OAUTH_DIRECT: '1' }, async (origin) => {
    const s = await start(origin);
    assert.ok(isDirect(s.location));
    assert.equal(authorize.searchParams.get('redirect_uri'), `${origin}/api/auth/google/callback`);
    const state = authorize.searchParams.get('state');

    // Forged state or a missing cookie never reaches Google or Supabase
    calls.length = 0;
    assert.match((await callback(origin, s.jar, { code: 'c', state: 'forged' })).location, /authError=Sign-in/);
    assert.match((await callback(origin, '', { code: 'c', state })).location, /authError=Sign-in/);
    assert.match((await callback(origin, s.jar, { error: 'access_denied', state })).location, /cancelled/);
    assert.deepEqual(calls, []);

    const done = await callback(origin, s.jar, { code: 'c', state });
    assert.equal(done.location, '/account');
    assert.deepEqual(calls, ['google', 'id_token']);
    assert.match(done.jar, /hd_at=sb_at/);
    const me = async (jar) => (await fetch(`${origin}/api/me`, { headers: { Cookie: jar } })).json();
    const viaDirect = await me(done.jar);
    assert.equal(viaDirect.user.id, USER.id);

    // A sign-in begun on the old route still completes after the switch, into the same profile
    const old = await start(origin, '&via=supabase');
    assert.ok(isLegacy(old.location));
    const oldDone = await go(`${origin}/api/auth/oauth/callback?code=c`, old.jar);
    assert.equal(oldDone.location, '/account');
    assert.equal((await me(oldDone.jar)).profile.userId, viaDirect.profile.userId);

    // A failure on the new route sends the player through the old one
    for (const which of ['google', 'supabase']) {
      failGoogle = which === 'google';
      failSupabase = which === 'supabase';
      const f = await start(origin);
      const back = await callback(origin, f.jar, { code: 'c', state: authorize.searchParams.get('state') });
      assert.equal(back.location, '/api/auth/oauth/google?via=supabase&returnTo=%2Faccount');
      assert.ok(isLegacy((await go(origin + back.location)).location));
    }
    failGoogle = failSupabase = false;

    // Discord is untouched
    assert.match((await go(`${origin}/api/auth/oauth/discord`)).location, /provider=discord/);
  });

  // 4. Another host (backup/run.app) keeps the old route: its cookie would not reach hoopduel.app
  await withServer(21964, { ...creds, GOOGLE_OAUTH_DIRECT: '1', CANONICAL_URL: 'https://hoopduel.app' }, async (origin) => {
    assert.ok(isLegacy((await start(origin)).location));
  });

  console.log('ALL DIRECT GOOGLE SIGN-IN CHECKS PASSED');
} finally {
  fake.close();
  await rm(fixture, { recursive: true, force: true });
}
