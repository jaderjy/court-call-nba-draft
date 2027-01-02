import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { io } from 'socket.io-client';

function sha8(str) {
  return crypto.createHash('sha256').update(str).digest('hex').slice(0, 8);
}

async function getFreePortBelow32768() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const candidate = 20000 + Math.floor(Math.random() * 12000);
    const ok = await new Promise((resolve) => {
      const s = createServer();
      s.once('error', () => resolve(false));
      s.listen(candidate, '127.0.0.1', () => {
        s.close(() => resolve(true));
      });
    });
    if (ok) return candidate;
  }
  throw new Error('Could not find a free port below 32768');
}

const fixture = await mkdtemp(join(tmpdir(), 'hoopduel-room-invites-'));
const port = await getFreePortBelow32768();
assert.ok(port > 0 && port < 32768, `Port ${port} must be below 32768`);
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

const sockets = [];
const waitFor = async (fn, timeout = 12000) => {
  const end = Date.now() + timeout;
  do {
    try {
      if (await fn()) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 50));
  } while (Date.now() < end);
  assert.fail(`Timed out waiting for isolated server: ${log}`);
};

const connect = async (presenceId) => {
  const s = io(origin, { forceNew: true, reconnection: false, transports: ['websocket'], auth: { presenceId } });
  sockets.push(s);
  await waitFor(() => s.connected);
  return s;
};

const emit = async (s, event, payload = {}) => {
  const r = await s.timeout(8000).emitWithAck(event, payload);
  assert.equal(r.ok, true, r.error || event);
  return r;
};

async function fetchPngBytes(url) {
  const res = await fetch(url);
  assert.equal(res.status, 200, url);
  assert.match(res.headers.get('content-type') || '', /^image\/png/, url);
  return Buffer.from(await res.arrayBuffer());
}

try {
  await waitFor(() => log.includes('server running'));

  const s1 = await connect('inviteTestHost01');
  const s2 = await connect('inviteTestGuest02');

  // 1. Online room hosted by Sam
  const samRoom = await emit(s1, 'room:create', {
    hostName: 'Sam',
    playStyle: 'online',
    memberId: 'inviteTestHost01',
    initialSettings: { mode: 'open-auction' },
  });
  const samCode = samRoom.code;
  const samRes = await fetch(`${origin}/?room=${encodeURIComponent(samCode)}`);
  assert.equal(samRes.status, 200);
  const samHtml = await samRes.text();
  assert.ok(samHtml.includes('<title>Join Sam&#39;s draft | HoopDuel</title>'), 'Sam title');
  assert.ok(samHtml.includes('<meta property="og:title" content="Join Sam&#39;s draft | HoopDuel" />'), 'Sam og:title');
  assert.ok(
    samHtml.includes('content="Sam is hosting a live NBA draft on HoopDuel. Join free in your browser."'),
    'Sam description'
  );
  assert.ok(samHtml.includes(`<h1 class="eb-display">Join Sam's draft</h1>`), 'Sam heading');
  assert.ok(samHtml.includes('<meta name="robots" content="noindex, follow" />'), 'noindex, follow');
  assert.ok(samHtml.includes('<link rel="canonical" href="https://hoopduel.app/" />'), 'canonical URL');
  assert.ok(
    samHtml.includes(`/api/og/default.png?room=${encodeURIComponent(samCode)}&amp;v=${sha8('Sam')}`),
    'Sam og:image has version hash'
  );

  const samPng = await fetchPngBytes(`${origin}/api/og/default.png?room=${encodeURIComponent(samCode)}`);
  const spoofPng = await fetchPngBytes(`${origin}/api/og/default.png?room=${encodeURIComponent(samCode)}&hostName=Spoofed&v=12345678`);
  assert.ok(samPng.equals(spoofPng), 'OG image ignores query hostName and v');
  console.log('1/4 Sam online invite preview verified.');

  // 2. Gone room, local room, and generic host names keep today's wording
  const checkGeneric = async (code, label) => {
    const res = await fetch(`${origin}/?room=${encodeURIComponent(code)}`);
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.ok(html.includes('<title>Join a HoopDuel 1v1 NBA Draft Room</title>'), `${label} title`);
    assert.ok(html.includes('<h1 class="eb-display">Join a HoopDuel Draft Room</h1>'), `${label} heading`);
    assert.ok(!html.includes(`/api/og/default.png?room=${encodeURIComponent(code)}&amp;v=`), `${label} omits v=`);
  };

  await checkGeneric('ZZZZNOPE', 'Missing room');
  const nopePng = await fetchPngBytes(`${origin}/api/og/default.png?room=${encodeURIComponent(samCode)}_MISSING`);
  const plainMissingPng = await fetchPngBytes(`${origin}/api/og/default.png?room=ZZZZNOPE`);
  assert.ok(!samPng.equals(plainMissingPng), 'Sam PNG differs from missing room PNG');
  assert.ok(nopePng.byteLength > 100);

  const localRoom = await emit(s1, 'room:create', {
    hostName: 'Sam',
    playStyle: 'local',
    memberId: 'inviteTestHost01',
    initialSettings: { mode: 'open-auction' },
  });
  await checkGeneric(localRoom.code, 'Local same-screen room');
  await emit(s1, 'room:leave', {});

  for (const generic of ['Guest', 'Hooper']) {
    const r = await emit(s1, 'room:create', {
      hostName: generic,
      playStyle: 'online',
      memberId: 'inviteTestHost01',
      initialSettings: { mode: 'open-auction' },
    });
    await checkGeneric(r.code, `Generic host ${generic}`);
    await emit(s1, 'room:leave', {});
  }
  console.log('2/4 Missing, local, and generic-host fallbacks verified.');

  // 3. Host transfer updates page text and picture on next request
  const xferRoom = await emit(s1, 'room:create', {
    hostName: 'Sam',
    playStyle: 'online',
    memberId: 'inviteTestHost01',
    initialSettings: { mode: 'open-auction' },
  });
  const xferCode = xferRoom.code;
  await emit(s2, 'room:join', { code: xferCode, name: 'Jordan', memberId: 'inviteTestGuest02' });
  const beforePng = await fetchPngBytes(`${origin}/api/og/default.png?room=${encodeURIComponent(xferCode)}`);
  await emit(s1, 'room:leave', {});

  const afterRes = await fetch(`${origin}/?room=${encodeURIComponent(xferCode)}`);
  const afterHtml = await afterRes.text();
  assert.ok(afterHtml.includes('<title>Join Jordan&#39;s draft | HoopDuel</title>'), 'Transferred host title');
  assert.ok(afterHtml.includes(`<h1 class="eb-display">Join Jordan's draft</h1>`), 'Transferred host heading');
  assert.ok(
    afterHtml.includes(`/api/og/default.png?room=${encodeURIComponent(xferCode)}&amp;v=${sha8('Jordan')}`),
    'Transferred host v= hash'
  );
  const afterPng = await fetchPngBytes(`${origin}/api/og/default.png?room=${encodeURIComponent(xferCode)}`);
  assert.ok(!beforePng.equals(afterPng), 'Transferred host PNG differs');
  await emit(s2, 'room:leave', {});
  console.log('3/4 Host transfer preview update verified.');

  // 4. HTML escaping with no double-escaping
  const xssName = '<b>"A&B"</b>';
  const xssRoom = await emit(s1, 'room:create', {
    hostName: xssName,
    playStyle: 'online',
    memberId: 'inviteTestHost01',
    initialSettings: { mode: 'open-auction' },
  });
  const xssRes = await fetch(`${origin}/?room=${encodeURIComponent(xssRoom.code)}`);
  const xssHtml = await xssRes.text();
  const escaped = '&lt;b&gt;&quot;A&amp;B&quot;&lt;/b&gt;';
  assert.ok(xssHtml.includes(`<title>Join ${escaped}&#39;s draft | HoopDuel</title>`), 'Escaped title');
  assert.ok(
    xssHtml.includes(`content="${escaped} is hosting a live NBA draft on HoopDuel. Join free in your browser."`),
    'Escaped description'
  );
  assert.ok(xssHtml.includes(`<h1 class="eb-display">Join ${escaped}'s draft</h1>`), 'Escaped heading');
  assert.ok(!xssHtml.includes('<b>"A&B"</b>'), 'No raw HTML injected');
  assert.ok(!xssHtml.includes('&amp;lt;'), 'No double-escaping');
  console.log('4/4 HTML escaping verified.');

  console.log('ROOM INVITE PREVIEW VERIFICATION PASSED');
} finally {
  for (const s of sockets) s.disconnect();
  server.kill();
  await rm(fixture, { recursive: true, force: true });
}
