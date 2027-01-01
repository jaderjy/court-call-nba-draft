// $15 Dynasty strategy rules: start date, star clashes, cap and raises, boards, free agents, and old dailies unchanged.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isStartSafe } from './final24-start-guard.mjs';
import { capForRound, DYNASTY_STRATEGY_START, returningPrice, STRATEGY_CAP_CURVE, usesStrategyRules } from '../shared/dynastyV3Catalog.js';
import { starTier } from '../shared/dynastyStarTiers.js';
import { evaluateV3Fit } from '../shared/dynastyV3Profile.js';
import { RULES } from '../server/dynastyVariety.js';
import { buildV3Opponent, findDynastyPlayer, getDynastyV22Board, v3LockerOffers } from '../server/dynastyDraft.js';
import * as ours from '../server/dynastyRun30.js';

// ---- Start date
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64e6 });
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
let mainCatalog = null;
try { mainCatalog = git('show', 'origin/main:shared/dynastyV3Catalog.js'); } catch { console.log("• origin/main isn't available here, so live dailies were not compared."); }
if (mainCatalog) {
  const live = mainCatalog.match(/DYNASTY_STRATEGY_START = '([\d-]+)'/)?.[1] ?? null;
  assert.ok(isStartSafe(DYNASTY_STRATEGY_START, live, today),
    `DYNASTY_STRATEGY_START is ${DYNASTY_STRATEGY_START} but today is ${today}. Move it to a future day before releasing, or today's daily changes mid-run.`);
}
const shift = (key, days) => new Date(Date.parse(`${key}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
assert.equal(usesStrategyRules('daily', shift(DYNASTY_STRATEGY_START, -1)), false);
assert.equal(usesStrategyRules('daily', DYNASTY_STRATEGY_START), true);
assert.equal(usesStrategyRules('archive', shift(DYNASTY_STRATEGY_START, -1)), false);
assert.equal(usesStrategyRules('random', null), true);

// ---- A scripted run: cheapest legal five, first offers, whole series at once
function play(mod, board, env) {
  const state = mod.newDynastyV3Attempt(env);
  const views = [];
  let v = mod.applyDynastyV3Action(state, { type: 'start' }, env);
  const act = (fields) => {
    const next = mod.applyDynastyV3Action(state, { ...fields, revision: v.revision }, env);
    if (next) { v = next; views.push(v); }
    return next;
  };
  while (v.status !== 'complete' && v.round < 7) {
    if (v.status === 'build' || (v.status === 'locker' && v.locker.cardPicked && v.locker.faPicked)) {
      const pool = [...board.players, ...v.recruited];
      const options = [v.lastLineupIds, ...[4, 3, 2, 1].map((cost) => pool.filter((p) => p.capCost === cost).map((p) => p.id).slice(0, 5)),
        ...[3, 2, 1].map((cost) => ['PG', 'SG', 'SF', 'PF', 'C'].map((pos) => pool.find((p) => p.boardPos === pos && p.capCost === cost)?.id))];
      assert.ok(options.some((ids) => ids.length === 5 && act({ type: 'submit-lineup', lineupIds: ids, simSeries: true })), 'no legal scripted lineup');
    } else if (v.status === 'champion') act({ type: 'locker-pick', defend: true });
    else if (!v.locker.cardPicked) {
      act({ type: 'locker-pick', cardId: v.locker.cardOffers[0].id, replaceSystemId: v.systems[0]?.id, keysPlayerId: v.locker.eligibleKeysIds[0] });
    } else act({ type: 'locker-pick', faId: v.locker.freeAgents[0].id });
  }
  return views;
}

// ---- Dailies before the start date match the live site exactly
if (mainCatalog) {
  const dir = mkdtempSync(join(tmpdir(), 'dynasty-main-'));
  try {
    execFileSync('sh', ['-c', `git archive origin/main shared server package.json | tar -x -C "${dir}"`]);
    const at = (file) => import(pathToFileURL(join(dir, file)).href);
    const [main, mainDraft] = await Promise.all([at('server/dynastyRun30.js'), at('server/dynastyDraft.js')]);
    // Only fields the old client never read were added.
    const added = new Set(['strategy', 'curveId', 'usage', 'threesAttempted', 'keysLeadIds', 'touches', 'need']);
    const clean = (value) => JSON.stringify(value, (key, x) => (added.has(key) && (x === null || typeof x !== 'object' || key === 'keysLeadIds') ? undefined : x));
    process.env.DYNASTY_DAILY_SECRET = 'compare';
    for (let back = 1; back <= 12; back += 1) {
      const dateKey = shift(DYNASTY_STRATEGY_START, -back);
      const env = { mode: 'archive', seed: dateKey, dateKey, clientId: 'compare' };
      const a = play(ours, getDynastyV22Board('daily', dateKey), env);
      const b = play(main, mainDraft.getDynastyV22Board('daily', dateKey), env);
      assert.equal(a.length, b.length, `${dateKey}: run length`);
      a.forEach((view, i) => assert.equal(clean(view), clean(b[i]), `${dateKey} step ${i} differs from the live site`));
    }
    console.log('✓ 12 dailies before the start date play exactly like the live site.');
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

// A run saved before this release has no rules marker and keeps the old board, prices and cap.
{
  const env = { mode: 'random', seed: 'K7P9X2', dateKey: null, clientId: 'x' };
  const state = ours.newDynastyV3Attempt(env);
  delete state.strategy; state.curveId = 'B_SOFT_20';
  const old = ours.publicDynastyV3Attempt(state);
  assert.equal(old.rankedBoard.strategy, false);
  assert.notDeepEqual(old.rankedBoard.rows, ours.publicDynastyV3Attempt(ours.newDynastyV3Attempt(env)).rankedBoard.rows);
}

// ---- Cap and raises
const caps = (rule) => [1, 2, 3, 4, 5, 6, 9].map((r) => capForRound(r, rule, STRATEGY_CAP_CURVE));
assert.deepEqual(caps(RULES.find((r) => r.id === 'R00')), [15, 16, 17, 18, 22, 22, 22]);
assert.deepEqual(['R06', 'R07', 'R19'].map((id) => caps(RULES.find((r) => r.id === id)).at(-1)), [20, 23, 20]);
assert.deepEqual([1, 2, 3, 4, 5, 6].map(returningPrice), [1, 2, 4, 5, 7, 8]);
{
  const env = { mode: 'random', seed: 'K7P9X2', dateKey: null, clientId: 'x' };
  const board = getDynastyV22Board('random', env.seed);
  const ids = [5, 4, 3, 2, 1].map((cost) => board.rows.find((r) => r.cost === cost).players.find((p) => p.capCost === cost).id);
  const state = { ...ours.newDynastyV3Attempt(env), round: 4, titleTeamIds: ids, lastLineupIds: ids, hierarchy: null };
  const price = (s, id) => ours.publicDynastyV3Attempt(s).rankedBoard.rows.flatMap((r) => r.players).find((p) => p.id === id).capCost;
  assert.deepEqual(ids.map((id) => price({ ...state, status: 'pretip' }, id)), [5, 4, 3, 2, 1], 'no raise during the Finals');
  assert.deepEqual(ids.map((id) => price({ ...state, status: 'champion' }, id)), [7, 5, 4, 2, 1], 'raises show as soon as the title is won');
  assert.deepEqual(ids.map((id) => price({ ...state, status: 'pretip', round: 8 }, id)), [7, 5, 4, 2, 1]);
  assert.equal(price({ ...state, status: 'pretip', round: 8 }, board.players.find((p) => !ids.includes(p.id) && p.capCost === 4).id), 4, 'only the title team costs more');
}

// ---- Star clashes
const star = (id) => ({ id, basePlayerKey: id, ovr: 95, primaryPos: 'PG', stats: { ppg: 27, apg: 8 }, ratings: {} });
const role = (id) => ({ id, ovr: 80, primaryPos: 'SF', stats: { ppg: 12, apg: 3, height: `6'8"` }, ratings: {} });
const touches = (names, opts = {}) => evaluateV3Fit([...names.map(star), ...Array.from({ length: 5 - names.length }, (_, i) => role(`r${i}`))], { strategy: true, ...opts })
  .issues.find((i) => /touches|primary creator/.test(i.label));
assert.equal(touches(['luka-doncic']), undefined, 'one lead star is the normal case');
assert.equal(touches(['luka-doncic', 'stephen-curry']), undefined);
const two = touches(['luka-doncic', 'james-harden']);
const three = touches(['luka-doncic', 'james-harden', 'chris-paul']);
assert.equal(two.label, 'Crowded touches');
assert.ok(three.penalty > two.penalty * 2);
assert.equal(touches(['stephen-curry']).label, 'Needs a primary creator');
assert.equal(touches(['luka-doncic', 'james-harden'], { systems: ['spurs-motion'] }), undefined, 'Spurs removes the clash');
for (const opts of [{ coaches: ['motion-read'] }, { systems: ['heliocentric-iso'] }]) {
  assert.equal(touches(['luka-doncic', 'james-harden'], opts).penalty, two.penalty, 'nothing but Spurs softens it');
}
assert.equal(starTier(findDynastyPlayer('dv22-james-harden-2012-okc')), 'neutral');
assert.equal(starTier(findDynastyPlayer('dv22-james-harden-2019-hou')), 'on_ball');

// ---- Boards, opponents and free agents over 40 seeds
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
let superstars = 0; let fourDollar = 0; let doubles = 0;
const SEEDS = 40;
for (let i = 0; i < SEEDS; i += 1) {
  const seed = `SP${ABC[i % 32]}${ABC[(i * 7) % 32]}${ABC[(i * 13) % 32]}Q`;
  const board = getDynastyV22Board('random', seed);
  superstars += board.players.filter((p) => p.ovr >= 94).length;
  doubles += Number(buildV3Opponent(board, board.seed, 1 + (i % 4)).players.filter((p) => starTier(p) === 'on_ball').length > 1);
  const { freeAgents } = v3LockerOffers(board, board.seed, 2 + (i % 5));
  assert.equal(freeAgents.length, board.schedule.rule.offerCount || 3);
  assert.equal(new Set(freeAgents.map((f) => f.need)).size, freeAgents.length, 'each free agent fills a different need');
  assert.ok(freeAgents.every((f) => f.capCost <= 4) && freeAgents.filter((f) => f.capCost === 4).length <= 1);
  fourDollar += Number(freeAgents.some((f) => f.capCost === 4));
  // Hidden information never reaches the browser.
  assert.ok(!/on_ball|off_ball|"ovr"/.test(JSON.stringify(ours.publicV3Board(board))));
}
console.log(`94+ players per board ${(superstars / SEEDS).toFixed(1)}, markets with a $4 player ${fourDollar}/${SEEDS}, opponents with two lead stars ${doubles}/${SEEDS}`);
assert.ok(superstars / SEEDS < 2.2);
assert.ok(fourDollar / SEEDS < 0.35);
assert.ok(doubles / SEEDS <= 0.25);
assert.ok(!/dynastyStarTiers|dynastyV3Profile/.test(git('grep', '-h', 'import', '--', 'src').toString()), 'the browser code must not import the tiers');
assert.match(readFileSync(new URL('../src/components/dynasty/DynastyDraftBoard.tsx', import.meta.url), 'utf8'), /Two or more ball-dominant stars slow your offense unless you hold Spurs Motion\./);
console.log('verify-dynasty-strategy: PASS');
