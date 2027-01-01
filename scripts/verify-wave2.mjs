// Wave 2 Verification Suite
// Covers:
// 1. Final 24 FLARE SCREEN 3 Curry > Hauser shooter selection + pnr roller + distinct flare/pnr/iso scores
// 2. Final 24 bank / forfeit flow, Try 3 auto-lock server metadata & UI callout contract
// 3. Superstar definition in ruleSummary
// 4. Anonymous-default leaderboard auto-post + clientId name-update upsert (zero duplicates)
// 5. Layout-stability CSS & TSX assertions (w-full on all .eb-app page wrappers, zero shrink-wrap)
// 6. Final 24 Daily <-> Free Play tab sync, 0.75x timers, Audit #08/#09, default vs explicit placeholder

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import {
  assignFinal24Roles,
  buildFinal24Puzzle,
  evaluateFinal24,
  getFinal24DailyPuzzle,
  resolveFinal24Player,
  searchFinal24Players,
  validateFinal24Submission,
} from '../shared/final24Engine.js';
import { applyFinal24Action, newFinal24Attempt } from '../server/final24Attempt.js';
import { LeaderboardStore } from '../server/leaderboardStore.js';
import { getTodayDateKey } from '../shared/dailyCalendar.js';

const read = (p) => readFileSync(p, 'utf8');

// =========================================================================
// 1. Final 24 FLARE SCREEN 3 Curry > Hauser + PnR roller + distinct scores
// =========================================================================
{
  const lookup = (name) => {
    const hit = searchFinal24Players(name, [], 1)[0];
    assert.ok(hit, `Missing player: ${name}`);
    return resolveFinal24Player(hit.id);
  };

  const curry = lookup('Stephen Curry');
  const brooks = lookup('Aaron Brooks');
  const capela = lookup('Clint Capela');
  const hauser = lookup('Sam Hauser');
  const bassey = lookup('Charles Bassey');
  const five = [curry, brooks, capela, hauser, bassey];

  const flareRoles = assignFinal24Roles(five, 'flare');
  assert.equal(flareRoles.finisher.name, 'Stephen Curry', `Expected Curry as flare finisher, got ${flareRoles.finisher.name}`);
  assert.notEqual(flareRoles.handler.name, 'Stephen Curry', 'Curry should not be forced into flare passer role');

  const pnrRoles = assignFinal24Roles(five, 'pnr');
  assert.equal(pnrRoles.handler.name, 'Stephen Curry', `Expected Curry as PnR handler, got ${pnrRoles.handler.name}`);
  assert.equal(pnrRoles.screener.name, 'Clint Capela', `Expected Capela as PnR screener/roller, got ${pnrRoles.screener.name}`);

  const isoRoles = assignFinal24Roles(five, 'iso');
  assert.equal(isoRoles.handler.name, 'Stephen Curry', `Expected Curry as ISO handler, got ${isoRoles.handler.name}`);

  // Evaluate against '08 Celtics
  const basePuz = getFinal24DailyPuzzle('2026-12-30');
  const reproPuz = {
    ...basePuz,
    defenseId: '2008-bos',
    defense: undefined,
    lockedPair: [hauser, bassey],
  };
  const recalledIds = [curry.id, brooks.id, capela.id];
  const rFlare = evaluateFinal24(reproPuz, recalledIds, 'flare');
  const rPnr = evaluateFinal24(reproPuz, recalledIds, 'pnr');
  const rIso = evaluateFinal24(reproPuz, recalledIds, 'iso');

  assert.equal(rFlare.replay.shooterName, 'Stephen Curry', 'Flare replay shooter must be Stephen Curry');
  assert.ok(
    new Set([rFlare.winProb, rPnr.winProb, rIso.winProb]).size >= 2,
    `Expected distinct play outcomes across flare/pnr/iso, got ${rFlare.winProb}/${rPnr.winProb}/${rIso.winProb}`
  );
  console.log(`✓ FLARE SCREEN 3 Curry finisher & PnR/ISO verified (flare=${rFlare.winProb}%/${rFlare.replay.shooterName}, pnr=${rPnr.winProb}%/${rPnr.replay.shooterName}, iso=${rIso.winProb}%/${rIso.replay.shooterName}).`);

  // Verify a second distinct lineup produces different outcomes across plays
  const shaq = lookup("Shaquille O'Neal");
  const kobe = lookup('Kobe Bryant');
  const fisher = lookup('Derek Fisher');
  const horry = lookup('Robert Horry');
  const fox = lookup('Rick Fox');
  const puz2 = { ...reproPuz, lockedPair: [fisher, fox] };
  const trio2 = [shaq.id, kobe.id, horry.id];
  const l2F = evaluateFinal24(puz2, trio2, 'flare');
  const l2P = evaluateFinal24(puz2, trio2, 'pnr');
  const l2I = evaluateFinal24(puz2, trio2, 'iso');
  assert.ok(
    new Set([l2F.winProb, l2P.winProb, l2I.winProb]).size >= 2,
    `Expected distinct outcomes on Shaq/Kobe lineup, got ${l2F.winProb}/${l2P.winProb}/${l2I.winProb}`
  );
  console.log(`✓ Second lineup (Shaq/Kobe) play separation verified (flare=${l2F.winProb}%/${l2F.replay.shooterName}, pnr=${l2P.winProb}%/${l2P.replay.shooterName}, iso=${l2I.winProb}%/${l2I.replay.shooterName}).`);
}

// =========================================================================
// 2. Superstar definition in ruleSummary
// =========================================================================
{
  let foundTier15Label = false;
  let checkedCapped = 0;
  for (let d = 0; d < 28; d++) {
    const dt = new Date(Date.UTC(2026, 11, 1 + d));
    const dk = dt.toISOString().slice(0, 10);
    const puz = buildFinal24Puzzle({ dateKey: dk });
    if (puz.starCapId === 'max-1-tier15') {
      foundTier15Label = true;
      assert.ok(
        puz.ruleSummary.includes('Max 1 superstar (All-NBA / 3× All-Star)'),
        `Missing superstar definition on ${dk}: ${puz.ruleSummary}`
      );
    }
    if (puz.starCapId === 'max-1-allnba' || puz.starCapId === 'max-1-ring') {
      checkedCapped++;
      assert.ok(
        puz.ruleSummary.includes('Max 1 superstar (All-NBA / 3× All-Star)'),
        `Missing superstar cap note on ${dk}: ${puz.ruleSummary}`
      );
    }
  }
  assert.ok(foundTier15Label, 'Expected to encounter max-1-tier15 day in 28-day window');
  assert.ok(checkedCapped > 0, 'Expected to encounter allnba/ring capped days');
  console.log('✓ Superstar definition (All-NBA / 3× All-Star) verified in ruleSummary.');
}

// =========================================================================
// 3. Bank / forfeit decision after Try 1 & Try 2, then Try 3 auto-lock metadata
// =========================================================================
{
  const dateKey = getTodayDateKey();
  const puz = getFinal24DailyPuzzle(dateKey);
  const act = (state, action) => applyFinal24Action(state, action, { dateKey });

  // A forfeit blocks all 3 recalled players, so three tries need three disjoint legal trios.
  const lockedIds = puz.lockedPair.map((p) => p.id);
  const candidates = [];
  for (const q of ['Sam', 'Aaron', 'Joe', 'Mike', 'Chris', 'Jeff', 'Tim', 'Grant', 'Ryan', 'Alex']) {
    for (const item of searchFinal24Players(q, lockedIds, 12)) {
      if (!candidates.includes(item.id)) candidates.push(item.id);
    }
  }
  const findTrio = (used) => {
    const pool = candidates.filter((id) => !used.includes(id));
    for (let i = 0; i < pool.length; i++) {
      for (let j = i + 1; j < pool.length; j++) {
        for (let k = j + 1; k < pool.length; k++) {
          const ids = [pool[i], pool[j], pool[k]];
          if (validateFinal24Submission(puz, ids).ok) return ids;
        }
      }
    }
    assert.fail(`Could not find 3 disjoint legal trios for ${dateKey}`);
  };
  const trios = [];
  while (trios.length < 3) trios.push(findTrio(trios.flat()));

  // Forfeit path: Try 1 -> forfeit -> Try 2 -> forfeit -> Try 3 locks automatically.
  const state = newFinal24Attempt(dateKey);
  const scores = [];
  for (const [i, playId] of ['flare', 'pnr', 'iso'].entries()) {
    const res = act(state, { type: 'submit', recalledIds: trios[i], playId });
    assert.equal(res.ok, true, res.error);
    scores.push(res.latestTry.score);
    if (i === 2) break;

    assert.equal(state.status, 'pending_decision', `Try ${i + 1} must wait for bank or forfeit`);
    const early = act(state, { type: 'submit', recalledIds: trios[i + 1], playId });
    assert.equal(early.ok, false, 'A new try must be refused until the current one is banked or forfeited');
    assert.equal(state.triesUsed, i + 1, 'A refused submit must not use a try');

    assert.equal(act(state, { type: 'forfeit' }).ok, true);
    assert.equal(state.status, 'active');
    const reuse = act(state, { type: 'submit', recalledIds: trios[i], playId });
    assert.equal(reuse.ok, false, 'Forfeited players must stay blocked');
  }
  assert.equal(state.status, 'complete');
  assert.equal(state.triesUsed, 3);
  assert.deepEqual(state.forfeitedScores, scores.slice(0, 2));
  assert.equal(state.lastTry.tryNumber, 3);
  assert.equal(state.officialResult.bestTryNumber, 3, 'Forfeited tries must never become the official result');
  assert.equal(state.officialResult.score, scores[2]);
  assert.equal(state.officialResult.forfeitedScore, scores[1]);

  // Bank path: banking Try 1 ends the run with that score.
  const banked = newFinal24Attempt(dateKey);
  const first = act(banked, { type: 'submit', recalledIds: trios[0], playId: 'flare' });
  assert.equal(act(banked, { type: 'bank' }).ok, true);
  assert.equal(banked.status, 'complete');
  assert.equal(banked.officialResult.bestTryNumber, 1);
  assert.equal(banked.officialResult.score, first.latestTry.score);
  assert.equal(act(banked, { type: 'submit', recalledIds: trios[1], playId: 'pnr' }).ok, false, 'A banked run must stay locked');

  console.log(`✓ Final 24 bank / forfeit flow and Try 3 auto-lock verified (scores=${scores.join('/')}).`);
}

// =========================================================================
// 4. Anonymous-default leaderboard auto-post + clientId name-update upsert
// =========================================================================
{
  const dir = await mkdtemp(join(tmpdir(), 'hoopduel-wave2-lb-'));
  try {
    const dk = getTodayDateKey();
    const lb = new LeaderboardStore({ databaseUrl: '', dataFile: join(dir, 'lb.json') });
    await lb.submit({
      mode: 'final24', dateKey: dk, clientId: 'anonUser01', name: 'Anonymous',
      score: 64.2, tiebreaker: 52, meta: { cleared: true, winProb: 52, triesUsed: 1, playName: 'Flare Screen 3' },
    });
    let board = await lb.getBoard({ mode: 'final24', dateKey: dk, clientId: 'anonUser01' });
    assert.equal(board.totalEntries, 1);
    assert.equal(board.top[0].name, 'Anonymous');

    // Update display name for the same clientId -> MUST replace in place (zero duplicates!)
    await lb.submit({
      mode: 'final24', dateKey: dk, clientId: 'anonUser01', name: 'CourtVision',
      score: 64.2, tiebreaker: 52, meta: { cleared: true, winProb: 52, triesUsed: 1, playName: 'Flare Screen 3' },
    });
    board = await lb.getBoard({ mode: 'final24', dateKey: dk, clientId: 'anonUser01' });
    assert.equal(board.totalEntries, 1, 'Name update must not duplicate final24 row');
    assert.equal(board.top[0].name, 'CourtVision');

    // Dynasty mode upsert check
    await lb.submit({ mode: 'dynasty', dateKey: dk, clientId: 'anonUser02', name: 'Anonymous', score: 1, tiebreaker: 8, meta: { gamesRecord: '8-4' } });
    await lb.submit({ mode: 'dynasty', dateKey: dk, clientId: 'anonUser02', name: 'RingChaser', score: 1, tiebreaker: 8, meta: { gamesRecord: '8-4' } });
    const dBoard = await lb.getBoard({ mode: 'dynasty', dateKey: dk, clientId: 'anonUser02' });
    assert.equal(dBoard.totalEntries, 1, 'Name update must not duplicate dynasty row');
    assert.equal(dBoard.top[0].name, 'RingChaser');
    console.log('✓ LeaderboardStore anonymous-default + in-place name upsert verified (0 duplicates).');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// =========================================================================
// 5. Layout Stability & Wave 2 UI source assertions
// =========================================================================
{
  const ncCss = read('src/night-court.css');
  assert.match(ncCss, /\.eb-app\s*>\s*:is\(main,\s*div:not\(\.fixed\),\s*section\)\s*\{\s*width:\s*100%;/, 'Missing .eb-app safety net');
  assert.match(ncCss, /\.f24-error-slot\s*\{[^}]*min-height:\s*22px;/, 'Missing reserved .f24-error-slot');
  assert.match(ncCss, /\.f24-end-top-grid/, 'Missing compact .f24-end-top-grid');
  assert.match(ncCss, /\.f24-swap-pill/, 'Missing .f24-swap-pill');
  assert.match(ncCss, /\.eb-sample-lot-actions\s*\{[^}]*min-height:\s*48px;/, 'Missing sample lot actions min-height');
  assert.match(ncCss, /\.eb-sample-lot-result\s*\{[^}]*min-height:\s*48px;/, 'Missing sample lot result min-height');

  const indexCss = read('src/index.css');
  assert.match(indexCss, /\.home-ledger\s*\{[^}]*width:\s*100%;/, 'Missing .home-ledger width: 100%');

  assert.match(read('src/utils/layout.ts'), /CONTAINER = 'mx-auto w-full max-w-/, 'Shared CONTAINER must keep w-full');
  const wFullFiles = [
    ['src/App.tsx', /<main className=\{`\$\{CONTAINER\} /],
    ['src/App.tsx', /role="alert" className="mx-auto w-full max-w-5xl/],
    ['src/App.tsx', /role="status" className="mx-auto w-full max-w-5xl/],
    ['src/components/PrepScreen.tsx', /prep-ledger mx-auto w-full max-w-7xl/],
    ['src/components/RevealCeremony.tsx', /animate-page-in mx-auto w-full max-w-7xl/],
    ['src/components/ShowdownScreen.tsx', /mx-auto w-full max-w-7xl space-y-6/],
    ['src/components/LobbyScreen.tsx', /<div className=\{`\$\{CONTAINER\} py-5/],
    ['src/components/LeagueSaveNotice.tsx', /mx-auto w-full max-w-7xl divide-y/],
    ['src/components/MatchRecapPage.tsx', /mx-auto w-full max-w-4xl/],
    ['src/components/MatchRecapPage.tsx', /mx-auto w-full max-w-3xl/],
    ['src/components/MatchRecapPage.tsx', /mx-auto w-full max-w-6xl/],
    ['src/components/GuidePages.tsx', /<main className=\{`\$\{CONTAINER\} /],
    ['src/components/LegalFooter.tsx', /mx-auto w-full max-w-3xl/],
  ];
  for (const [file, re] of wFullFiles) {
    assert.match(read(file), re, `Missing w-full wrapper in ${file}`);
  }

  const autoSet = read('src/components/AutoSetMenu.tsx');
  assert.match(autoSet, /confirmedLabel/, 'AutoSetMenu missing inline confirmedLabel');
  const prep = read('src/components/PrepScreen.tsx');
  assert.match(prep, /confirmedLabel=\{autoSetNotice\[m\.id\] \|\| null\}/, 'PrepScreen must show Auto-Set confirmation inside AutoSetMenu');

  const topBar = read('src/components/TopBar.tsx');
  assert.ok(!topBar.includes('hidden h-3.5 w-3.5 text-[#57534E] sm:inline'), 'TopBar Copy icon must stay visible on mobile');
  assert.match(topBar, /sm:min-w-\[88px\]/, 'TopBar Pause/Resume missing fixed min-w');

  const home = read('src/components/HomeScreen.tsx');
  assert.match(home, /setCode\(pasted\.replace\(\/\\s\+\/g, ''\)\.toUpperCase\(\)\.slice\(0, 48\)\)/, 'HomeScreen invalid paste must stay editable');

  const app = read('src/App.tsx');
  assert.match(app, /onSyncSearch=\{\(search: string\) => setRouteSearch\(search\)\}/, 'App.tsx missing onSyncSearch prop');

  const f24 = read('src/components/Final24Game.tsx');
  assert.match(f24, /prevInitialPracticeRef/, 'Final24Game missing prevInitialPracticeRef');
  assert.match(f24, /onSyncSearch\?\.\(url\.search\)/, 'Final24Game switchMode missing onSyncSearch');
  assert.match(f24, /Enter player name to fill positions\.\.\./, 'Final24Game missing default generic placeholder');
  assert.match(f24, /explicitSlotTarget/, 'Final24Game missing explicitSlotTarget');
  assert.match(f24, /Keeping your best try: Try/, 'Final24Game missing Try 3 best-try-kept callout');
  assert.match(f24, /contentAnchorRef/, 'Final24Game missing Audit #08 phase scroll anchor');
  assert.match(f24, /f24-leaderboard/, 'Final24Game missing leaderboard anchor');

  const sim = read('src/components/Final24CourtSim.tsx');
  assert.ok(!sim.includes('result.winProb - 18'), 'Audit #09: fabricated interim WP - 18 must be removed');
  assert.ok(!sim.includes("beat === 3 ? '02.5'"), 'Audit #08: conflicting 02.5 clock must be removed');
  assert.match(sim, /setBeat\(1\), 470/, '0.75x beat 1 timer missing');
  assert.match(sim, /setBeat\(2\), 1800/, '0.75x beat 2 timer missing');
  assert.match(sim, /3130\)/, '0.75x beat 3 timer missing');
  assert.match(sim, /6900\)/, '0.75x safety timeout missing');
  assert.match(sim, /speedScale=\{0\.75\}/, '0.75x backboard speedScale missing');

  const lbPanel = read('src/components/DailyLeaderboardPanel.tsx');
  assert.match(lbPanel, /autoPostedKeys/, 'DailyLeaderboardPanel missing StrictMode auto-post guard');
  assert.match(lbPanel, /'Anonymous'/, 'DailyLeaderboardPanel must default to Anonymous');
  assert.ok(!lbPanel.includes("'Guest'"), 'DailyLeaderboardPanel must never default to Guest');
  assert.match(lbPanel, /Put a name to your result on the leaderboard!/, 'DailyLeaderboardPanel missing exact caption');
  assert.match(lbPanel, /mySubmissionRef/, 'DailyLeaderboardPanel must keep mySubmission in a ref to prevent refetch loops');
  assert.match(lbPanel, /autoPostedKeys\.set\(autoKey, 'failed'\)/, 'DailyLeaderboardPanel must mark failed auto-POSTs instead of deleting');
  assert.ok(!lbPanel.includes('autoPostedKeys.delete(autoKey)'), 'DailyLeaderboardPanel must not delete autoKey on failure');
  assert.match(lbPanel, /\[fetchBoard, scope, mode, dateKey, autoKey, hasSubmission, submissionScore, submissionTiebreaker\]/, 'DailyLeaderboardPanel auto-post effect must depend on primitives only');

  assert.match(ncCss, /@media \(max-width: 640px\)\s*\{\s*\.eb-sample-lot-actions,\s*\.eb-sample-lot-result\s*\{\s*min-height:\s*54px;/, 'Missing mobile min-height: 54px for sample lot');
  assert.match(prep, /warnings\.join\(' · '\)/, 'PrepScreen must join simultaneous OOP and heavy-minutes warnings');
  assert.match(sim, /timersRef\.current\.push\(window\.setTimeout\(finishOnce, 700\)\)/, 'Final24CourtSim must track onShotResolve timeout in timersRef');

  const dailyCap = read('src/components/DailyCapGame.tsx');
  assert.ok(!dailyCap.includes('<output>{copied}</output>'), 'DailyCapGame inline <output> should be replaced with button label');
  const rafterHeader = read('src/components/dynasty/DynastyRafterHeader.tsx');
  assert.match(rafterHeader, /\{copied \|\| 'Copy board link'\}/, 'DynastyRafterHeader must confirm the copy inside the button label');

  console.log('✓ Layout stability & Wave 2 UI source assertions passed.');
}

// =========================================================================
// 6. Isolated HTTP API test for Final 24 leaderboard anonymous auto-post + rename
// =========================================================================
{
  const fixture = await mkdtemp(join(tmpdir(), 'hoopduel-wave2-srv-'));
  const port = 41962;
  const origin = `http://127.0.0.1:${port}`;
  const server = spawn(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      "import net from 'node:net';const old=net.Server.prototype.listen;net.Server.prototype.listen=function(p,h,...args){return old.call(this,p,'127.0.0.1',...args)};await import('./server/index.js')",
    ],
    {
      env: { ...process.env, PORT: String(port), DATABASE_URL: '', SUPABASE_DB_URL: '', HOOPDUEL_LOCAL_DATA_FILE: join(fixture, 'data.json') },
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );
  let log = '';
  const waitFor = async (fn, timeout = 12000) => {
    const end = Date.now() + timeout;
    do { try { if (await fn()) return; } catch {} await new Promise((r) => setTimeout(r, 50)); } while (Date.now() < end);
    assert.fail('Timed out waiting for server: ' + log);
  };
  try {
    server.stdout.on('data', (d) => (log += d));
    server.stderr.on('data', (d) => (log += d));
    await waitFor(() => log.includes('server running'));

    const dk = getTodayDateKey();
    const puz = getFinal24DailyPuzzle(dk);
    const lockedIds = new Set(puz.lockedPair.map((p) => p.id));
    const names = ['Sam', 'Aaron', 'Joe', 'Mike', 'Chris', 'Jeff', 'Tim', 'Grant'];
    const cands = [];
    for (const q of names) {
      for (const item of searchFinal24Players(q, [...lockedIds], 10)) {
        if (!cands.some((c) => c.id === item.id)) cands.push(item);
      }
    }
    let legalTrio = null;
    for (let i = 0; i < cands.length && !legalTrio; i++) {
      for (let j = i + 1; j < cands.length && !legalTrio; j++) {
        for (let k = j + 1; k < cands.length && !legalTrio; k++) {
          const ids = [cands[i].id, cands[j].id, cands[k].id];
          const chk = applyFinal24Action(newFinal24Attempt(dk), { type: 'submit', recalledIds: ids, playId: 'flare' }, { dateKey: dk });
          if (chk.ok) legalTrio = ids;
        }
      }
    }
    assert.ok(legalTrio, 'Could not find legal trio for HTTP test');

    const cid = 'wave2AnonClient1';
    let lastAttempt = null;
    for (let t = 0; t < 3; t++) {
      const r = await (await fetch(`${origin}/api/final24/attempt`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'submit', dateKey: dk, clientId: cid, recalledIds: legalTrio, playId: ['flare', 'pnr', 'iso'][t] }),
      })).json();
      assert.equal(r.ok, true);
      lastAttempt = r.attempt;
      if (lastAttempt.status === 'pending_decision') {
        const b = await (await fetch(`${origin}/api/final24/attempt`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'bank', dateKey: dk, clientId: cid }),
        })).json();
        assert.equal(b.ok, true);
        lastAttempt = b.attempt;
        break;
      }
      if (lastAttempt.status === 'complete') break;
    }
    assert.equal(lastAttempt.status, 'complete');
    const off = lastAttempt.officialResult;

    // 1. Auto-post as Anonymous
    const post1 = await (await fetch(`${origin}/api/leaderboard/final24`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dateKey: dk, name: 'Anonymous', audience: 'global', groupCode: '', score: off.score, meta: off, clientId: cid }),
    })).json();
    assert.equal(post1.ok, true, post1.error);
    assert.equal(post1.totalEntries, 1);
    assert.equal(post1.top[0].name, 'Anonymous');

    // 2. Rename same clientId -> still 1 entry, updated name
    const post2 = await (await fetch(`${origin}/api/leaderboard/final24`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dateKey: dk, name: 'SplashBro', audience: 'global', groupCode: '', score: off.score, meta: off, clientId: cid }),
    })).json();
    assert.equal(post2.ok, true, post2.error);
    assert.equal(post2.totalEntries, 1, 'Renaming on HTTP leaderboard must not create duplicate row');
    assert.equal(post2.top[0].name, 'SplashBro');

    console.log('✓ HTTP Final 24 anonymous auto-post + in-place rename verified.');
  } finally {
    server.kill();
    await Promise.race([once(server, 'exit'), new Promise((r) => setTimeout(r, 3000))]);
    await rm(fixture, { recursive: true, force: true });
  }
}

console.log('WAVE 2 VERIFICATION PASSED');
