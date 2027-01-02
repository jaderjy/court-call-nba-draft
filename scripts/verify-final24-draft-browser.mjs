// Real-browser end-to-end verification for the Final 24 card draft game.
// Uses headless Chrome/Chromium over native CDP (zero extra packages).
// Usage: node scripts/verify-final24-draft-browser.mjs

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { getTodayDateKey } from '../shared/dailyCalendar.js';
import { publicCard } from '../server/final24Draft.js';
import { playerSeasonStats } from '../server/final24DraftRun.js';
import { shotFrame, timing } from '../src/components/final24/rimShotFrame.js';

// Physics & timing invariants from shot.js (must pass for all 4 endings)
{
  const endings = ['miss', 'bank', 'roll', 'swish'];

  // 1. On a bank, the ball never rises after the top of its arc (once s > 0.68, y never goes up).
  let prevY = Infinity;
  for (let t = 0; t <= 8000; t++) {
    const f = shotFrame(t, 'bank');
    if (f.s > 0.68) {
      assert.ok(f.y <= prevY + 1e-12, `bank rose at t=${t}, s=${f.s}: ${f.y} > ${prevY}`);
      prevY = f.y;
    }
  }

  // 2. For the first 900 ms, all four endings give exactly the same x, y, and z.
  for (let t = 0; t <= 900; t++) {
    const base = shotFrame(t, 'miss');
    for (const k of ['bank', 'roll', 'swish']) {
      const f = shotFrame(t, k);
      assert.equal(f.x, base.x, `${k} x diverged from miss at t=${t}`);
      assert.equal(f.y, base.y, `${k} y diverged from miss at t=${t}`);
      assert.equal(f.z, base.z, `${k} z diverged from miss at t=${t}`);
    }
  }

  // 3. Time never jumps: consecutive ms deltas of s differ by <= 0.00001.
  // 4. Strip is off before timing(k).lights and fully on at the end.
  for (const k of endings) {
    const marks = timing(k);
    const endT = marks.score + 900;
    let prevS = shotFrame(0, k).s;
    let prevDs = shotFrame(1, k).s - prevS;
    prevS = shotFrame(1, k).s;
    for (let t = 2; t <= endT; t++) {
      const f = shotFrame(t, k);
      if (f.s < 4.08) {
        const ds = f.s - prevS;
        assert.ok(
          Math.abs(ds - prevDs) <= 0.00001,
          `${k} time jumped at t=${t}: ds=${ds}, prevDs=${prevDs}`
        );
        prevDs = ds;
      }
      prevS = f.s;
      if (t < marks.lights) {
        assert.equal(f.lights, 0, `${k} strip turned on early at t=${t} (lights=${marks.lights})`);
      }
    }
    assert.equal(shotFrame(0, k).lights, 0, `${k} strip must start off`);
    assert.equal(shotFrame(endT, k).lights, 1, `${k} strip must be fully on at end`);
  }
}

function findBrowserBinary() {
  const candidates = process.platform === 'win32'
    ? [
        process.env.CHROME_PATH,
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
        'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      ]
    : [
        process.env.CHROME_PATH,
        '/usr/bin/google-chrome',
        '/usr/bin/google-chrome-stable',
        '/usr/bin/chromium',
        '/usr/bin/chromium-browser',
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      ];
  return candidates.find((p) => p && existsSync(p)) || null;
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

async function waitForUrl(url, ms = 15000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const res = await fetch(url);
      if (res.ok) return res;
    } catch {}
    await new Promise((r) => setTimeout(r, 80));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

class CdpClient {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 0;
    this.pending = new Map();
    this.listeners = new Map();
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method) {
        for (const fn of this.listeners.get(msg.method) || []) fn(msg.params);
      }
    });
  }
  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(fn);
  }
  send(method, params = {}) {
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const res = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'Eval failed');
    }
    return res.result?.value;
  }
  async waitFor(expression, timeout = 12000) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      const val = await this.eval(expression);
      if (val) return val;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error(`waitFor timed out: ${expression}`);
  }
  async setViewport(width, height) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: width <= 500,
    });
    await new Promise((r) => setTimeout(r, 80));
  }
}

const browserBin = findBrowserBinary();
if (!browserBin) {
  console.log('SKIP verify-final24-draft-browser: no local Chrome/Chromium binary found.');
  process.exit(0);
}

const today = getTodayDateKey();
const fixture = await mkdtemp(join(tmpdir(), 'hoopduel-f24-browser-'));
const chromeProfile = await mkdtemp(join(tmpdir(), 'hoopduel-f24-chrome-'));
const port = await getFreePort();
const cdpPort = await getFreePort();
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
      NODE_ENV: 'production',
      PORT: String(port),
      FINAL24_DRAFT_START_TEST: today,
      DATABASE_URL: '',
      SUPABASE_DB_URL: '',
      HOOPDUEL_LOCAL_DATA_FILE: join(fixture, 'data.json'),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  }
);

const chrome = spawn(
  browserBin,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    `--remote-debugging-port=${cdpPort}`,
    `--user-data-dir=${chromeProfile}`,
    'about:blank',
  ],
  { stdio: 'ignore' }
);

try {
  await waitForUrl(`${origin}/api/health`);
  const targets = await (await waitForUrl(`http://127.0.0.1:${cdpPort}/json/list`)).json();
  const page = targets.find((t) => t.type === 'page');
  assert.ok(page?.webSocketDebuggerUrl, 'No CDP page target found');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await once(ws, 'open');
  const cdp = new CdpClient(ws);

  const requestedUrls = [];
  await cdp.send('Page.enable');
  await cdp.send('Network.enable');
  await cdp.send('Runtime.enable');
  cdp.on('Network.requestWillBeSent', (p) => requestedUrls.push(p.request.url));

  const assertNoGradesOrStats = async (stageLabel) => {
    const text = await cdp.eval(`(document.querySelector('.f24d-stage') || document.querySelector('.f24d-shot-stage'))?.innerText || ''`);
    assert.ok(!/\b(High|Some|Low|Shooting|Playmaking|Defense)\b/.test(text), `${stageLabel}: grade leaked before final screen!`);
    assert.ok(!/\b(PPG|RPG|APG|3P%|from three|Career:?)\b|\d+(?:\.\d+)?\s+pts\b/i.test(text), `${stageLabel}: stat leaked before final screen!`);
  };

  const check320NoOverflow = async (stageLabel) => {
    await cdp.setViewport(320, 844);
    const sw = await cdp.eval(`document.documentElement.scrollWidth`);
    assert.ok(sw <= 320, `${stageLabel}: 320px horizontal overflow (${sw} > 320)`);
    await cdp.setViewport(390, 844);
  };

  const checkMobileFit = async (label) => {
    const m = await cdp.eval(`(() => {
      const stage = document.querySelector('.f24d-wrap') || document.querySelector('.f24d-shot-in');
      const btns = [...document.querySelectorAll('.f24d-stage button:not(.f24d-new-puzzle-btn), .f24d-shot-stage button:not(.f24d-shot-skip-layer)')]
        .filter(b => !b.closest('[role="group"][aria-label="Final 24 mode"]'))
        .map(b => Math.round(b.getBoundingClientRect().height));
      const bottomEl = document.querySelector('.f24d-review-actions') || document.querySelector('.f24d-go') || stage;
      return {
        bottom: Math.round(bottomEl.getBoundingClientRect().bottom),
        sw: document.documentElement.scrollWidth,
        cw: document.documentElement.clientWidth,
        minBtn: btns.length ? Math.min(...btns) : 44,
      };
    })()`);
    assert.ok(m.bottom <= 844, `${label}: exceeds 390x844 viewport (${m.bottom}px)`);
    assert.ok(m.sw <= m.cw, `${label}: horizontal overflow ${m.sw} > ${m.cw}`);
    assert.ok(m.minBtn >= 44, `${label}: button shorter than 44px (${m.minBtn}px)`);
  };

  // 1. Mobile 390x844 full two-try draft run + layout + focus + reload + leak checks
  await cdp.setViewport(390, 844);
  await cdp.send('Page.navigate', { url: `${origin}/final-24` });
  await cdp.waitFor(`document.querySelector('.f24d-stage-title')?.textContent?.includes('Round 1 of 3')`);

  await assertNoGradesOrStats('Round 1');
  await checkMobileFit('Round 1');
  await check320NoOverflow('Round 1');

  // Round 1 -> Round 2 (focus moves)
  await cdp.eval(`document.querySelectorAll('.f24d-card')[0].click()`);
  await cdp.waitFor(`document.querySelector('.f24d-stage-title')?.textContent?.includes('Round 2 of 3')`);
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(await cdp.eval(`document.activeElement?.textContent?.trim()`), 'Round 2 of 3');
  await assertNoGradesOrStats('Round 2');
  await checkMobileFit('Round 2');

  // Round 2 -> Round 3 -> reload stays on Round 3
  await cdp.eval(`document.querySelectorAll('.f24d-card')[1].click()`);
  await cdp.waitFor(`document.querySelector('.f24d-stage-title')?.textContent?.includes('Round 3 of 3')`);
  await cdp.send('Page.reload');
  await cdp.waitFor(`document.querySelector('.f24d-stage-title')?.textContent?.includes('Round 3 of 3')`);
  await assertNoGradesOrStats('Round 3');
  await checkMobileFit('Round 3');

  // Round 3 -> Setup 1 -> Finalise Possession disabled until both chosen
  await cdp.eval(`document.querySelectorAll('.f24d-card')[2].click()`);
  await cdp.waitFor(`document.querySelector('.f24d-stage-title')?.textContent?.includes('Who takes the shot?')`);
  await assertNoGradesOrStats('Setup 1');
  await checkMobileFit('Setup 1');
  await check320NoOverflow('Setup 1');
  assert.equal(await cdp.eval(`document.querySelector('.f24d-go').disabled`), true);

  await cdp.eval(`document.querySelectorAll('.f24d-shooter-btn')[0].click(); document.querySelectorAll('.f24d-call-btn')[0].click();`);
  assert.equal(await cdp.eval(`document.querySelector('.f24d-go').disabled`), false);
  await cdp.eval(`document.querySelector('.f24d-go').click()`);

  // RimShot plays once -> skip -> review -> exact button text -> give up confirm -> reload never returns score
  await cdp.waitFor(`Boolean(document.querySelector('.f24d-shot-skip-layer'))`);
  await cdp.eval(`document.querySelector('.f24d-shot-skip-layer').click()`);
  await cdp.waitFor(`Boolean(document.querySelector('.f24d-review-actions'))`);
  await assertNoGradesOrStats('Review');
  await checkMobileFit('Review');
  await check320NoOverflow('Review');
  const firstScore = await cdp.eval(`document.querySelector('.f24d-score-num').textContent.trim()`);
  const giveUpBtnText = await cdp.eval(`document.querySelector('.f24d-review-actions .f24d-btn-outline').textContent.trim()`);
  assert.equal(giveUpBtnText, 'Give it up and try again', 'Give-up button wording must match exactly');

  await cdp.eval(`document.querySelector('.f24d-review-actions .f24d-btn-outline').click()`);
  await cdp.waitFor(`Boolean(document.querySelector('.f24d-confirm-box'))`);
  await cdp.eval(`document.querySelector('.f24d-confirm-actions .f24d-btn-outline').click()`);
  await cdp.waitFor(`document.querySelector('.f24d-stage-title')?.textContent?.includes('Which pick goes?')`);
  await cdp.send('Page.reload');
  await cdp.waitFor(`document.querySelector('.f24d-stage-title')?.textContent?.includes('Which pick goes?')`);
  await assertNoGradesOrStats('Drop');
  assert.equal(await cdp.eval(`Boolean(document.querySelector('.f24d-score-num'))`), false);

  const heavyBefore = requestedUrls.filter((u) => /allPlayers|nba-directory|sim-profiles|Final24Game/i.test(u));
  assert.deepEqual(heavyBefore, [], `Unexpected heavy chunks loaded during the game: ${heavyBefore.join(', ')}`);

  // Leaving mid-game never shows a made-up score of 0 on the homepage
  await cdp.send('Page.navigate', { url: `${origin}/` });
  await cdp.waitFor(`document.querySelector('#daily-card-final24')?.textContent?.includes('started today’s game')`);
  assert.ok(!/better than|\d try|today’s result/i.test(await cdp.eval(`document.querySelector('#daily-card-final24').textContent`)));
  requestedUrls.length = 0; // the homepage loads its own player list; only the game page is checked below
  await cdp.send('Page.navigate', { url: `${origin}/final-24` });
  await cdp.waitFor(`document.querySelector('.f24d-stage-title')?.textContent?.includes('Which pick goes?')`);

  // Drop pick -> pack ("Take one") -> take -> setup 2 -> play -> skip -> final result
  await cdp.eval(`document.querySelectorAll('.f24d-card')[0].click()`);
  await cdp.waitFor(`document.querySelector('.f24d-stage-title')?.textContent?.trim() === 'Take one'`);
  await assertNoGradesOrStats('Pack');
  await cdp.eval(`document.querySelectorAll('.f24d-card')[0].click()`);
  await cdp.waitFor(`document.querySelector('.f24d-stage-title')?.textContent?.includes('Who takes the shot?')`);
  await assertNoGradesOrStats('Setup 2');
  await cdp.eval(`document.querySelectorAll('.f24d-shooter-btn')[2].click(); document.querySelectorAll('.f24d-call-btn')[1].click();`);
  await cdp.eval(`document.querySelector('.f24d-go').click()`);
  await cdp.waitFor(`Boolean(document.querySelector('.f24d-shot-skip-layer'))`);
  await cdp.eval(`document.querySelector('.f24d-shot-skip-layer').click()`);
  await cdp.waitFor(`Boolean(document.querySelector('.f24d-result'))`);

  const finalCheck = await cdp.eval(`(() => {
    const cards = [...document.querySelectorAll('.f24d-seen-card')];
    const cardTexts = cards.map(c => c.innerText);
    return {
      reasonTop: Math.round(document.querySelector('[data-final-part="reason"]').getBoundingClientRect().top),
      subline: document.querySelector('.f24d-score-subline')?.textContent?.trim(),
      seen: cards.length,
      hasCareerWord: cardTexts.some(t => /\\bCareer\\b/i.test(t)),
      missingPtsCount: cardTexts.filter(t => !/\\d+(?:\\.\\d+)?\\s+pts\\b/.test(t)).length,
    };
  })()`);
  assert.ok(finalCheck.reasonTop < 844, `Final screen reason should appear on screen: ${finalCheck.reasonTop}`);
  assert.equal(finalCheck.subline, `First try: ${firstScore}, given up.`);
  assert.equal(finalCheck.seen, 17);
  assert.equal(finalCheck.hasCareerWord, false, 'Final screen cards must not contain the word "Career"');
  assert.equal(finalCheck.missingPtsCount, 0, 'All 17 final screen cards must show points');
  const iggyCard = publicCard('nba_2738');
  const iggyStats = playerSeasonStats('nba_2738');
  assert.equal(iggyCard.season, '2007–08');
  assert.deepEqual(
    { ppg: iggyStats.ppg, rpg: iggyStats.rpg, apg: iggyStats.apg },
    { ppg: 19.9, rpg: 5.4, apg: 4.8 },
    'Andre Iguodala 2007–08 must read 19.9, 5.4 and 4.8'
  );
  await check320NoOverflow('Final result');

  // Reload on done -> RimShot never replays
  await cdp.send('Page.reload');
  await cdp.waitFor(`Boolean(document.querySelector('.f24d-result'))`);
  assert.equal(await cdp.eval(`Boolean(document.querySelector('.f24d-rimshot'))`), false);

  // 2. Zero heavy allPlayers / nba-directory / Final24Game chunks downloaded!
  const heavy = requestedUrls.filter((u) => /allPlayers|nba-directory|sim-profiles|Final24Game/i.test(u));
  assert.deepEqual(heavy, [], `Unexpected heavy chunks loaded on new-rules day: ${heavy.join(', ')}`);

  // 3. Free Play full run on desktop (1440x900) + reload persistence
  await cdp.setViewport(1440, 900);
  await cdp.eval(`[...document.querySelectorAll('[aria-label="Final 24 mode"] button')].find(b => b.textContent.includes('Free Play')).click()`);
  await cdp.waitFor(`document.querySelector('.f24d-stage-title')?.textContent?.includes('Round 1 of 3')`);
  await cdp.eval(`document.querySelectorAll('.f24d-card')[0].click()`);
  await cdp.waitFor(`document.querySelector('.f24d-stage-title')?.textContent?.includes('Round 2 of 3')`);
  await cdp.send('Page.reload');
  await cdp.waitFor(`document.querySelector('.f24d-stage-title')?.textContent?.includes('Round 2 of 3')`);
  await cdp.eval(`document.querySelectorAll('.f24d-card')[0].click()`);
  await cdp.waitFor(`document.querySelector('.f24d-stage-title')?.textContent?.includes('Round 3 of 3')`);
  await cdp.eval(`document.querySelectorAll('.f24d-card')[0].click()`);
  await cdp.waitFor(`document.querySelector('.f24d-stage-title')?.textContent?.includes('Who takes the shot?')`);
  await cdp.eval(`document.querySelectorAll('.f24d-shooter-btn')[1].click(); document.querySelectorAll('.f24d-call-btn')[0].click();`);
  await cdp.eval(`document.querySelector('.f24d-go').click()`);
  await cdp.waitFor(`Boolean(document.querySelector('.f24d-shot-skip-layer'))`);
  await cdp.eval(`document.querySelector('.f24d-shot-skip-layer').click()`);
  await cdp.waitFor(`Boolean(document.querySelector('.f24d-review-actions'))`);
  await cdp.eval(`document.querySelector('.f24d-review-actions .f24d-btn-cream').click()`);
  await cdp.waitFor(`Boolean(document.querySelector('.f24d-result'))`);

  // 4. Homepage card equal height & post-play summary
  await cdp.send('Page.navigate', { url: `${origin}/` });
  await cdp.waitFor(`document.querySelector('#daily-card-final24 .hd-f24-desc')?.textContent?.includes('Pick 3 teammates')`);
  const home = await cdp.eval(`(() => {
    const f24 = document.querySelector('#daily-card-final24');
    const dyn = document.querySelector('#daily-card-dynasty');
    return {
      f24H: Math.round(f24.getBoundingClientRect().height),
      dynH: Math.round(dyn.getBoundingClientRect().height),
      f24Text: f24.textContent,
    };
  })()`);
  assert.ok(Math.abs(home.f24H - home.dynH) <= 2, `Card height mismatch: ${home.f24H} vs ${home.dynH}`);
  assert.match(home.f24Text, /(better than \d+% of plays|the best play there is today)/i);
  assert.ok(!/name 3 players|house rule|win chance|underdog|3 tries|24\.0s|clutch situation/i.test(home.f24Text));

  console.log('✓ Real-browser Final 24 draft E2E (mobile fit, 320px, zero grades/stats before end, exact give-up wording, focus, RimShot skip, reload, Free Play desktop, zero allPlayers, homepage card) passed.');
  ws.close();
} finally {
  chrome.kill('SIGTERM');
  server.kill('SIGTERM');
  await new Promise((r) => setTimeout(r, 300));
  await rm(fixture, { recursive: true, force: true }).catch(() => {});
  await rm(chromeProfile, { recursive: true, force: true }).catch(() => {});
}
