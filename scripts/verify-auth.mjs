import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { sanitizeReturnTo, validateEmail, validatePassword, sanitizeAvatarUrl } from '../shared/authValidation.js';

// Unit assertions for shared validation helpers
assert.equal(sanitizeReturnTo('/account'), '/account');
assert.equal(sanitizeReturnTo('/rankings?game=final24'), '/rankings?game=final24');
assert.equal(sanitizeReturnTo('https://evil.com'), '/');
assert.equal(sanitizeReturnTo('//evil.com/phish'), '/');
assert.equal(sanitizeReturnTo('javascript:alert(1)'), '/');
assert.equal(sanitizeReturnTo('/\\evil.com'), '/');
assert.equal(sanitizeReturnTo('/login'), '/');
assert.equal(sanitizeReturnTo('/signup?foo=bar'), '/');
assert.equal(validatePassword('1234567').ok, false);
assert.equal(validatePassword('12345678').ok, true);
assert.equal(validatePassword('abcdefgh').ok, true); // no uppercase/symbol complexity wall
assert.equal(validateEmail('TEST@Example.com').email, 'test@example.com');
assert.equal(validateEmail('not-an-email').ok, false);
assert.equal(sanitizeAvatarUrl('javascript:alert(1)').ok, false);
assert.equal(sanitizeAvatarUrl('https://example.com/pic.png').ok, true);
console.log('Validation helper checks passed.');

const fixture = await mkdtemp(join(tmpdir(), 'hoopduel-auth-'));
const port = 21948;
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
      FINAL24_DRAFT_START_TEST: '2099-01-01',
      AUTH_TEST_MODE: '1',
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
    try {
      if (await fn()) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 50));
  } while (Date.now() < end);
  assert.fail(`Timed out waiting for isolated auth server: ${log}`);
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
  return Object.entries(jar)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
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

  // 1. Health + SSR routes
  const health = await reqJson('/api/health');
  assert.equal(health.res.status, 200);
  assert.equal(health.data.authConfigured, true);
  for (const route of ['/login', '/signup', '/forgot-password', '/reset-password', '/account']) {
    const page = await fetch(`${origin}${route}`);
    assert.equal(page.status, 200, route);
    const html = await page.text();
    assert.match(html, /noindex,\s*nofollow/i, `${route} should be noindex`);
  }

  // 2. Unauthenticated protected route checks
  const unauthProfile = await reqJson('/api/account/profile', {
    method: 'PATCH',
    body: { userId: 'spoofed-id', displayName: 'Hacker' },
  });
  assert.equal(unauthProfile.res.status, 401);
  assert.equal((await reqJson('/api/account/email', { method: 'POST', body: { email: 'a@b.com' } })).res.status, 401);
  assert.equal((await reqJson('/api/account/password', { method: 'POST', body: { newPassword: 'password123' } })).res.status, 401);
  assert.equal((await reqJson('/api/account', { method: 'DELETE', body: { confirmation: 'DELETE' } })).res.status, 401);

  // 3. Signup password min-length check (7 fails, 8 succeeds immediately with HttpOnly cookies)
  const jar = {};
  const shortPw = await reqJson('/api/auth/signup', {
    method: 'POST',
    body: { email: 'hooper@example.test', password: 'shortpw' },
    jar,
  });
  assert.equal(shortPw.res.status, 400);

  const signup = await reqJson('/api/auth/signup', {
    method: 'POST',
    body: { email: 'hooper@example.test', password: 'password', displayName: 'Court General' },
    jar,
  });
  assert.equal(signup.res.status, 200, JSON.stringify(signup.data));
  assert.equal(signup.data.ok, true);
  assert.equal(signup.data.profile.displayName, 'Court General');
  assert.ok(signup.setCookies.some((c) => /^hd_at=.*HttpOnly.*SameSite=Lax/i.test(c)), 'hd_at must be HttpOnly SameSite=Lax');
  assert.ok(signup.setCookies.some((c) => /^hd_rt=.*HttpOnly.*SameSite=Lax/i.test(c)), 'hd_rt must be HttpOnly SameSite=Lax');

  // 4. Duplicate email signup rejected (409)
  const dup = await reqJson('/api/auth/signup', {
    method: 'POST',
    body: { email: 'hooper@example.test', password: 'anotherpassword' },
  });
  assert.equal(dup.res.status, 409);

  // 5. Session persistence via /api/me
  const me = await reqJson('/api/me', { jar });
  assert.equal(me.res.status, 200);
  assert.equal(me.data.authenticated, true);
  assert.equal(me.data.user.email, 'hooper@example.test');
  assert.equal(me.data.profile.displayName, 'Court General');
  assert.match(me.res.headers.get('cache-control') || '', /no-store/i);

  // 6. Profile edit ignores spoofed userId
  const userId = me.data.user.id;
  const edit = await reqJson('/api/account/profile', {
    method: 'PATCH',
    body: { userId: 'someone-else', displayName: 'Point God', avatarUrl: 'https://example.test/pg.png' },
    jar,
  });
  assert.equal(edit.res.status, 200);
  assert.equal(edit.data.profile.userId, userId);
  assert.equal(edit.data.profile.displayName, 'Point God');
  assert.equal(edit.data.profile.avatarUrl, 'https://example.test/pg.png');

  // Reject unsafe avatar URL
  const badAvatar = await reqJson('/api/account/profile', {
    method: 'PATCH',
    body: { displayName: 'Point God', avatarUrl: 'javascript:alert(1)' },
    jar,
  });
  assert.equal(badAvatar.res.status, 400);

  // 7. Email update
  const updEmail = await reqJson('/api/account/email', {
    method: 'POST',
    body: { email: 'pointgod@example.test' },
    jar,
  });
  assert.equal(updEmail.res.status, 200);
  assert.equal(updEmail.data.email, 'pointgod@example.test');

  // 8. Forgot + Reset password invalidates existing session cookies
  const oldJar = { ...jar };
  const forgot = await reqJson('/api/auth/forgot-password', {
    method: 'POST',
    body: { email: 'pointgod@example.test' },
  });
  assert.equal(forgot.res.status, 200);
  const resetMeta = await reqJson('/api/auth/__test/last-reset');
  assert.equal(resetMeta.res.status, 200);
  const reset = await reqJson('/api/auth/reset-password', {
    method: 'POST',
    body: { password: 'newpassword1', code: resetMeta.data.code },
  });
  assert.equal(reset.res.status, 200);
  const afterResetOld = await reqJson('/api/me', { jar: oldJar });
  assert.equal(afterResetOld.data.authenticated, false, 'Old session must be invalidated after password reset');

  // Log in with new password
  const reloginJar = {};
  const relogin = await reqJson('/api/auth/login', {
    method: 'POST',
    body: { email: 'pointgod@example.test', password: 'newpassword1' },
    jar: reloginJar,
  });
  assert.equal(relogin.res.status, 200);

  // 9. Account password change
  const pwChange = await reqJson('/api/account/password', {
    method: 'POST',
    body: { currentPassword: 'newpassword1', newPassword: 'finalpassword2' },
    jar: reloginJar,
  });
  assert.equal(pwChange.res.status, 200);

  // 10. Delete account requires DELETE confirmation & deletes profile + session
  const badDel = await reqJson('/api/account', { method: 'DELETE', body: { confirmation: 'nope' }, jar: reloginJar });
  assert.equal(badDel.res.status, 400);
  const del = await reqJson('/api/account', { method: 'DELETE', body: { confirmation: 'DELETE' }, jar: reloginJar });
  assert.equal(del.res.status, 200);
  const afterDel = await reqJson('/api/me', { jar: reloginJar });
  assert.equal(afterDel.data.authenticated, false);

  // 11. OAuth Google & Discord PKCE flows create profiles + block email/password hijacking
  for (const provider of ['google', 'discord']) {
    const oauthJar = {};
    const startRes = await fetch(`${origin}/api/auth/oauth/${provider}?returnTo=${encodeURIComponent('/account')}`, {
      redirect: 'manual',
    });
    assert.equal(startRes.status, 302);
    mergeCookies(oauthJar, startRes);
    const loc = startRes.headers.get('location');
    assert.ok(loc && loc.includes('/api/auth/oauth/callback?code='), loc);

    const cbRes = await fetch(loc, {
      headers: { Cookie: cookieHeader(oauthJar) },
      redirect: 'manual',
    });
    assert.equal(cbRes.status, 302);
    assert.equal(cbRes.headers.get('location'), '/account');
    mergeCookies(oauthJar, cbRes);

    const oauthMe = await reqJson('/api/me', { jar: oauthJar });
    assert.equal(oauthMe.data.authenticated, true);
    assert.ok(oauthMe.data.user.providers.includes(provider));
    assert.match(oauthMe.data.profile.displayName, new RegExp(provider, 'i'));
    assert.ok(oauthMe.data.profile.avatarUrl.startsWith('https://example.test/avatars/'));

    // Unverified password signup cannot hijack existing social login email
    const hijack = await reqJson('/api/auth/signup', {
      method: 'POST',
      body: { email: oauthMe.data.user.email, password: 'hijackpassword' },
    });
    assert.equal(hijack.res.status, 409);

    // Logout clears cookies
    const out = await reqJson('/api/auth/logout', { method: 'POST', jar: oauthJar });
    assert.equal(out.res.status, 200);
    assert.equal((await reqJson('/api/me', { jar: oauthJar })).data.authenticated, false);
  }

  // 12. Rate limiting on login (15 / 15 min)
  let got429 = false;
  for (let i = 0; i < 20; i++) {
    const r = await reqJson('/api/auth/login', {
      method: 'POST',
      body: { email: 'missing@example.test', password: 'wrongpassword' },
    });
    if (r.res.status === 429) {
      got429 = true;
      break;
    }
  }
  assert.equal(got429, true, 'Login rate limiter must trigger 429');

  console.log('ALL AUTH VERIFICATION CHECKS PASSED');
} finally {
  server.kill();
  await Promise.race([once(server, 'exit'), new Promise((r) => setTimeout(r, 3000))]);
  await rm(fixture, { recursive: true, force: true });
}
