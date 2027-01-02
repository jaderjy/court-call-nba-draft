// Wave 1 Regression Verification Suite
// Covers: #33, #01, #02, #03, #04, #05, #07, #42, #43, #48, #49 + Site-Wide Typography Pass.

import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { io } from 'socket.io-client';

import {
  normalizeFinal24SearchText,
  searchFinal24Players,
} from '../shared/final24Engine.js';
import { shouldIgnoreGlobalShortcut } from '../shared/keyboardGuards.js';
import { parseRoomCodeInput } from '../shared/roomCode.js';
import { computeDailyTriggerY, getActiveHomeSection } from '../shared/navScroll.js';
import {
  applyDynastyV3Action,
  newDynastyV3Attempt,
  publicDynastyV3Attempt,
} from '../server/dynastyRun30.js';
import { getDynastyV22Board } from '../server/dynastyDraft.js';
import { canCompleteDynastyRoster } from '../shared/dynastyLineup.js';

function read(path) {
  return readFileSync(path, 'utf8');
}

function listFiles(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) listFiles(full, out);
    else out.push(full);
  }
  return out;
}

// =========================================================================
// 1. #05 — Final 24 Unicode diacritic/punctuation search
// =========================================================================
{
  assert.equal(normalizeFinal24SearchText('Luka Dončić'), 'luka doncic');
  assert.equal(normalizeFinal24SearchText("Shaquille O'Neal"), 'shaquille oneal');
  assert.equal(normalizeFinal24SearchText('Karl-Anthony Towns'), 'karl anthony towns');

  const cases = [
    ['Luka Doncic', 'Luka Dončić'],
    ['Nikola Jokic', 'Nikola Jokić'],
    ['Nikola Vucevic', 'Nikola Vučević'],
    ['Dennis Schroder', 'Dennis Schröder'],
    ['Kristaps Porzingis', 'Kristaps Porziņģis'],
    ['Shaquille ONeal', "Shaquille O'Neal"],
    ['Karl Anthony Towns', 'Karl-Anthony Towns'],
  ];

  for (const [q, expectedDisplay] of cases) {
    const hits = searchFinal24Players(q, [], 8);
    assert.ok(hits.length > 0, `Expected hits for "${q}"`);
    const match = hits.find((h) => h.displayName === expectedDisplay);
    assert.ok(match, `Expected "${expectedDisplay}" for query "${q}", got: ${hits.map((h) => h.displayName).join(', ')}`);
    assert.deepEqual(Object.keys(match).sort(), ['displayName', 'id'], 'Blind search must return strictly { id, displayName }');

    // Exclusion check
    const excludedHits = searchFinal24Players(q, [match.id], 8);
    assert.ok(!excludedHits.some((h) => h.id === match.id), `Excluded id must not reappear for "${q}"`);
  }
  console.log('✓ #05 Final 24 diacritic/punctuation blind search passed.');
}

// =========================================================================
// 2. #48 — 4-character room code & HoopDuel invite URL parser
// =========================================================================
{
  assert.deepEqual(parseRoomCodeInput('abcd'), { ok: true, code: 'ABCD' });
  assert.deepEqual(parseRoomCodeInput('  a b 3 4  '), { ok: true, code: 'AB34' });
  assert.deepEqual(
    parseRoomCodeInput('https://hoopduel.app/?room=xk9p'),
    { ok: true, code: 'XK9P' }
  );
  assert.deepEqual(
    parseRoomCodeInput('https://hoopduel-485273708777.us-central1.run.app/?room=m7q2'),
    { ok: true, code: 'M7Q2' }
  );
  assert.deepEqual(
    parseRoomCodeInput('http://localhost:5173/?room=w2n8'),
    { ok: true, code: 'W2N8' }
  );
  assert.deepEqual(
    parseRoomCodeInput('https://custom.example.test/?room=r4t9', 'custom.example.test'),
    { ok: true, code: 'R4T9' }
  );

  // Rejections
  assert.equal(parseRoomCodeInput('').ok, false);
  assert.equal(parseRoomCodeInput('ABC').ok, false);
  assert.equal(parseRoomCodeInput('ABCDE').ok, false);
  assert.equal(parseRoomCodeInput('ABCDEF').ok, false);
  assert.equal(parseRoomCodeInput('AB-D').ok, false);
  assert.equal(parseRoomCodeInput('https://evil.example/?room=ABCD').ok, false);
  assert.equal(parseRoomCodeInput('https://hoopduel.app/final-24').ok, false);
  assert.equal(parseRoomCodeInput('https://hoopduel.app/?room=ABCDE').ok, false);
  console.log('✓ #48 4-char room code & invite URL parsing passed.');
}

// =========================================================================
// 3. #49 — Daily nav scroll threshold clamped to reachable maxY
// =========================================================================
{
  // Tall desktop where section sits near bottom so sectionTop - headerH > maxY
  const desktop = {
    sectionTopDoc: 1120,
    headerHeight: 64,
    scrollHeight: 1600,
    clientHeight: 900,
    margin: 12,
  };
  const yDesktop = computeDailyTriggerY(desktop);
  assert.equal(yDesktop, 700, 'Trigger must clamp to maxY = scrollHeight - clientHeight');
  assert.equal(getActiveHomeSection({ ...desktop, scrollY: 0 }), 'draft');
  assert.equal(getActiveHomeSection({ ...desktop, scrollY: 690 }), 'draft');
  assert.equal(getActiveHomeSection({ ...desktop, scrollY: 700 }), 'daily');

  // Normal scrollable page (mobile / shorter viewport)
  const mobile = {
    sectionTopDoc: 1200,
    headerHeight: 64,
    scrollHeight: 2400,
    clientHeight: 844,
    margin: 12,
  };
  assert.equal(computeDailyTriggerY(mobile), 1124);
  assert.equal(getActiveHomeSection({ ...mobile, scrollY: 1000 }), 'draft');
  assert.equal(getActiveHomeSection({ ...mobile, scrollY: 1124 }), 'daily');

  // Non-scrollable page stays on 'draft'
  const flat = { sectionTopDoc: 400, headerHeight: 64, scrollHeight: 800, clientHeight: 900, margin: 12 };
  assert.equal(computeDailyTriggerY(flat), 0);
  assert.equal(getActiveHomeSection({ ...flat, scrollY: 0 }), 'draft');
  console.log('✓ #49 Daily nav scroll trigger clamping passed.');
}

// =========================================================================
// 4. #04 — Global keyboard shortcut scoping guards
// =========================================================================
{
  const div = { tagName: 'DIV', isContentEditable: false, closest: () => null };
  assert.equal(shouldIgnoreGlobalShortcut({ target: div }), false);
  assert.equal(shouldIgnoreGlobalShortcut({ target: div, shiftKey: true }), true);
  assert.equal(shouldIgnoreGlobalShortcut({ target: div, shiftKey: true }, { allowShift: true }), false);

  assert.equal(shouldIgnoreGlobalShortcut({ target: div, defaultPrevented: true }), true);
  assert.equal(shouldIgnoreGlobalShortcut({ target: div, repeat: true }), true);
  assert.equal(shouldIgnoreGlobalShortcut({ target: div, isComposing: true }), true);
  assert.equal(shouldIgnoreGlobalShortcut({ target: div, keyCode: 229 }), true);
  assert.equal(shouldIgnoreGlobalShortcut({ target: div, ctrlKey: true }), true);
  assert.equal(shouldIgnoreGlobalShortcut({ target: div, metaKey: true }), true);
  assert.equal(shouldIgnoreGlobalShortcut({ target: div, altKey: true }), true);

  for (const tagName of ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A']) {
    assert.equal(shouldIgnoreGlobalShortcut({ target: { tagName } }), true, `Must ignore ${tagName}`);
  }
  assert.equal(shouldIgnoreGlobalShortcut({ target: { tagName: 'DIV', isContentEditable: true } }), true);
  assert.equal(
    shouldIgnoreGlobalShortcut({ target: { tagName: 'SPAN', closest: (sel) => (sel.includes('[role="button"]') ? {} : null) } }),
    true
  );

  // Open dialog guard
  const prevDoc = globalThis.document;
  globalThis.document = { querySelector: () => ({}) };
  try {
    assert.equal(shouldIgnoreGlobalShortcut({ target: div }), true, 'Must ignore when dialog is open');
  } finally {
    globalThis.document = prevDoc;
  }
  console.log('✓ #04 Keyboard shortcut guard unit tests passed.');
}

// =========================================================================
// 5. #33 — Dynasty Short Rotation clearing hidden 6th man (server contract)
// =========================================================================
{
  const seed = 'W2N8P3';
  const dateKey = '2026-12-30';
  const state = newDynastyV3Attempt({ mode: 'random', seed, dateKey, clientId: 'wave1-test' });
  const board = getDynastyV22Board('random', seed);
  const pool = board.rows.flatMap((r) => r.players);

  // Pick a legal 5-man lineup
  let starters = [];
  for (const row of [...board.rows].reverse()) {
    for (const p of row.players) {
      if (starters.length >= 5) break;
      const cand = [...starters, p];
      if (canCompleteDynastyRoster(cand, pool, board.schedule.rule, state.cap)) {
        starters = cand;
      }
    }
  }
  assert.equal(starters.length, 5, 'Should construct legal opening five');

  // Force into R2 locker with thibs-ironman offered and a 6th man already set
  const sixthCand = pool.find((p) => !starters.some((s) => s.id === p.id) && p.capCost <= 2);
  assert.ok(sixthCand, 'Should find a 6th man candidate');
  state.round = 2;
  state.cap = 20;
  state.lastLineupIds = starters.map((p) => p.id);
  state.sixthManId = sixthCand.id;
  state.status = 'locker';
  state.locker = {
    cardOffers: [{ id: 'thibs-ironman', name: 'Short Rotation', desc: 'No 6th man.' }],
    keysOffered: false,
    eligibleKeysIds: [],
    cardPicked: false,
    faPicked: true,
    freeAgents: [],
    bossIds: board.rows[0].players.slice(0, 5).map((p) => p.id),
    nextRound: 3,
  };

  const before = publicDynastyV3Attempt(state);
  assert.equal(before.sixthUnlocked, true);
  assert.equal(before.sixthMan?.id, sixthCand.id);

  const afterPick = applyDynastyV3Action(
    state,
    { type: 'locker-pick', cardId: 'thibs-ironman', revision: state.revision },
    { clientId: 'wave1-test' }
  );
  assert.equal(afterPick.sixthUnlocked, false);
  assert.equal(afterPick.sixthMan, null);

  // Stale sixthManId must be rejected by server
  const rejected = applyDynastyV3Action(
    state,
    { type: 'submit-lineup', lineupIds: starters.map((p) => p.id), sixthManId: sixthCand.id, revision: state.revision },
    { clientId: 'wave1-test' }
  );
  assert.equal(rejected, null, 'Server must reject stale 6th man when Short Rotation is active');

  // Null sixthManId succeeds cleanly
  const accepted = applyDynastyV3Action(
    state,
    { type: 'submit-lineup', lineupIds: starters.map((p) => p.id), sixthManId: null, revision: state.revision },
    { clientId: 'wave1-test' }
  );
  assert.equal(accepted.status, 'pretip');
  assert.equal(accepted.sixthMan, null);
  console.log('✓ #33 Dynasty Short Rotation server reconciliation passed.');
}

// =========================================================================
// 6. Source assertions for #01, #02, #03, #07, #33, #42, #43, #48, #49
// =========================================================================
{
  const f24 = read('src/components/Final24Game.tsx');
  assert.match(f24, /new AbortController\(\)/, '#01 AbortController missing');
  assert.match(f24, /requestGenRef/, '#01 request generation guard missing');
  assert.match(f24, /resetTransientState/, '#01 transient reset missing');
  assert.match(f24, /url\.searchParams\.set\('mode', 'practice'\)/, '#01 URL sync missing');
  assert.match(f24, /reconcileDailyAttempt/, '#02 read-only attempt reconciliation missing');
  assert.match(f24, /role="combobox"/, '#05 combobox role missing');
  assert.match(f24, /aria-activedescendant/, '#05 aria-activedescendant missing');
  assert.match(f24, /aria-controls="f24-player-listbox"/, '#05 aria-controls missing');
  assert.ok(!f24.includes('Locked into slot'), '#07 stale "Locked into slot" copy remains');
  assert.ok(!f24.includes('role="button"'), '#07 nested div role="button" remains');
  assert.match(f24, /f24-swap-pill/, '#07 Swap affordance pill missing');

  const dailyCap = read('src/components/DailyCapGame.tsx');
  assert.match(dailyCap, /reconcileRosterFromAttempt/, '#33 roster reconciliation missing');
  assert.match(dailyCap, /Short Rotation removed/, '#33 Short Rotation notice missing');
  const draftBoard = read('src/components/dynasty/DynastyDraftBoard.tsx');
  assert.match(draftBoard, /effectiveSixth = sixthUnlocked \? sixthMan : null/, '#33 effectiveSixth single source of truth missing');

  const app = read('src/App.tsx');
  assert.ok(!app.includes('Reconnecting to room {room.code}'), '#03 disconnect banner leaks room code');
  assert.ok(!app.includes('Reconnecting to room {activeSessionRef.current?.code'), '#03 reconnecting screen leaks room code');
  assert.match(app, /if \(room\.isHost\) void callAction\('reveal:next'\)/, '#42 App reveal:next host gate missing');
  assert.match(app, /if \(room\.isHost\) void callAction\('reveal:all'\)/, '#42 App reveal:all host gate missing');

  const copyTs = read('src/utils/copyText.ts');
  assert.match(copyTs, /maskFallback/, '#03 copyText maskFallback missing');

  const topBar = read('src/components/TopBar.tsx');
  assert.match(topBar, /maskFallback:\s*streamerMode/, '#03 TopBar maskFallback missing');
  assert.match(topBar, /aria-current=\{ariaCurrent\}/, '#49 aria-current missing');
  assert.match(topBar, /getActiveHomeSection/, '#49 getActiveHomeSection missing');
  assert.match(topBar, /prefers-reduced-motion/, '#49 reduced motion check missing');

  const home = read('src/components/HomeScreen.tsx');
  assert.match(home, /parseRoomCodeInput/, '#48 HomeScreen parser missing');
  assert.ok(!/maxLength=\{6\}/.test(home), '#48 stale maxLength={6} remains in HomeScreen');
  assert.match(home, /Resume room •••• →/, '#03 HomeScreen resume masking missing');

  const reveal = read('src/components/RevealCeremony.tsx');
  assert.match(reveal, /shouldIgnoreGlobalShortcut/, '#04 RevealCeremony keyboard guard missing');
  assert.match(reveal, /Waiting for the host · /, '#42 non-host reveal status missing');

  const auction = read('src/components/AuctionStage.tsx');
  assert.match(auction, /shouldIgnoreGlobalShortcut/, '#04 AuctionStage keyboard guard missing');
  assert.match(auction, /shortcutRef\.current\.enabled = false;/, '#04 shortcut reset before early returns missing');

  const showdown = read('src/components/ShowdownScreen.tsx');
  assert.match(showdown, /shouldIgnoreGlobalShortcut/, '#04 ShowdownScreen keyboard guard missing');

  const duel = read('src/components/DeepCutDuelStage.tsx');
  assert.match(duel, /Clock paused by host/, '#43 DeepCutDuelStage paused banner missing');

  console.log('✓ Wave 1 source contract assertions passed.');
}

// =========================================================================
// 7. Typography Pass assertions
// =========================================================================
{
  const srcFiles = listFiles('src').filter((f) => /\.(tsx|ts)$/.test(f));
  const fauxBoldHits = [];
  for (const file of srcFiles) {
    const lines = read(file).split(/\r?\n/);
    lines.forEach((line, idx) => {
      if (/font-mono-num.*font-extrabold|font-extrabold.*font-mono-num/.test(line)) {
        fauxBoldHits.push(`${file}:${idx + 1}: ${line.trim()}`);
      }
    });
  }
  assert.equal(fauxBoldHits.length, 0, `Found synthetic faux-bold mono classes:\n${fauxBoldHits.join('\n')}`);

  const indexCss = read('src/index.css');
  assert.ok(!/\.font-display\s*\{[^}]*letter-spacing:\s*-/.test(indexCss), 'index.css .font-display has negative letter-spacing');
  assert.ok(!/\.broadcast-total\s*\{[^}]*letter-spacing:\s*-/.test(indexCss), 'index.css .broadcast-total has negative letter-spacing');

  const ncCss = read('src/night-court.css');
  assert.ok(!/\.eb-display,\s*\.nc-display\s*\{[^}]*letter-spacing:\s*-/.test(ncCss), 'night-court.css .eb-display has negative letter-spacing');
  assert.ok(!/\.eb-bc-clock-val\s*\{[^}]*letter-spacing:\s*-/.test(ncCss), 'night-court.css .eb-bc-clock-val has negative letter-spacing');

  const dvCss = read('src/dynasty-v22.css');
  assert.ok(!/\.dv-page h1[^}]*line-height:\s*0?\.[0-9]/.test(dvCss), 'dynasty-v22.css has sub-1.0 line-height on headings');

  console.log('✓ Typography pass assertions passed.');
}

// =========================================================================
// 8. Isolated Socket.IO checks for #42 (non-host reveal) & #43 (clockPaused)
// =========================================================================
{
  const fixture = await mkdtemp(join(tmpdir(), 'hoopduel-wave1-'));
  const port = 21951;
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
        FINAL24_DRAFT_START_TEST: '2099-01-01',
        DATABASE_URL: '',
        SUPABASE_DB_URL: '',
        HOOPDUEL_LOCAL_DATA_FILE: join(fixture, 'data.json'),
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );
  const sockets = [];
  let log = '';
  const waitFor = async (fn, timeout = 12000) => {
    const end = Date.now() + timeout;
    do {
      try { if (await fn()) return; } catch {}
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
  const emit = async (s, event, payload = {}) => s.timeout(8000).emitWithAck(event, payload);

  try {
    server.stderr.on('data', (d) => { log += d; });
    server.stdout.on('data', (d) => { log += d; });
    await waitFor(() => log.includes('server running'));

    const host = await connect('wave1Host');
    const guest = await connect('wave1Guest');

    // Test #43: Shotclock Duel pause gating
    const dcRoom = await emit(host, 'room:create', {
      hostName: 'Host',
      memberId: 'wave1Host',
      playStyle: 'online',
      initialSettings: { mode: 'deep-cut-duel' },
      requestId: 'wave1_dc_1',
    });
    assert.equal(dcRoom.ok, true);
    const dcJoin = await emit(guest, 'room:join', {
      code: dcRoom.code,
      name: 'Guest',
      memberId: 'wave1Guest',
    });
    assert.equal(dcJoin.ok, true);
    assert.equal((await emit(host, 'room:start')).ok, true);
    assert.equal((await emit(host, 'room:togglePause')).clockPaused, true);
    const guestMgrId = dcJoin.state.managers.find((m) => m.isYou)?.id;
    const guessPaused = await emit(guest, 'deepcut:guess', { managerId: guestMgrId, guess: 'LeBron James' });
    assert.equal(guessPaused.ok, false, 'Paused Shotclock Duel must reject guesses');
    const skipPaused = await emit(guest, 'deepcut:skip', { managerId: guestMgrId });
    assert.equal(skipPaused.ok, false, 'Paused Shotclock Duel must reject skips');
    await emit(host, 'room:leave', { code: dcRoom.code });

    // Test #43: Random Team Snake pause gating
    const snRoom = await emit(host, 'room:create', {
      hostName: 'Host',
      memberId: 'wave1Host',
      playStyle: 'online',
      initialSettings: { mode: 'random-team-snake' },
      requestId: 'wave1_sn_1',
    });
    assert.equal(snRoom.ok, true);
    await emit(guest, 'room:join', { code: snRoom.code, name: 'Guest', memberId: 'wave1Guest' });
    assert.equal((await emit(host, 'room:start')).ok, true);
    assert.equal((await emit(host, 'room:togglePause')).clockPaused, true);
    const spinPaused = await emit(host, 'snake:spinWheel', {});
    assert.equal(spinPaused.ok, false, 'Paused Snake must reject spinWheel');
    const wildPaused = await emit(host, 'snake:wildcard', {});
    assert.equal(wildPaused.ok, false, 'Paused Snake must reject wildcard');
    await emit(host, 'room:leave', { code: snRoom.code });

    // Test #42: Non-host reveal rejection
    const revRoom = await emit(host, 'room:create', {
      hostName: 'Host',
      memberId: 'wave1Host',
      playStyle: 'online',
      initialSettings: { mode: 'blind-clue', blindRevealTiming: 'end', startingBudget: 10 },
      requestId: 'wave1_rev_1',
    });
    assert.equal(revRoom.ok, true);
    await emit(guest, 'room:join', { code: revRoom.code, name: 'Guest', memberId: 'wave1Guest' });
    assert.equal((await emit(host, 'room:start')).ok, true);
    const gRevNext = await emit(guest, 'reveal:next', {});
    const gRevAll = await emit(guest, 'reveal:all', {});
    assert.equal(gRevNext.ok, false, 'Non-host reveal:next must be rejected');
    assert.equal(gRevAll.ok, false, 'Non-host reveal:all must be rejected');
    await emit(host, 'room:leave', { code: revRoom.code });

    console.log('✓ #42 & #43 Socket.IO server guard tests passed.');
  } finally {
    sockets.forEach((s) => s.disconnect());
    server.kill();
    await Promise.race([once(server, 'exit'), new Promise((r) => setTimeout(r, 3000))]);
    await rm(fixture, { recursive: true, force: true });
  }
}

console.log('WAVE 1 VERIFICATION PASSED');
