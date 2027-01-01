// 10,000-Seed 3-Bot Monte Carlo Soak + 3-Cap-Curve Sweep for Dynasty v3
// Compares A_FLAT_18 vs B_SOFT_20 (default) vs C_TRICKLE_21 across:
//   - Naive highest-OVR, Smart Synergy, Elite GM + Coach
// Compares cap curves and card picks only. Win-rate targets for the real game live in
// soak-dynasty-difficulty.mjs, which plays through the server state machine.

import assert from 'node:assert/strict';
import { CAP_CURVES, capForRound, COACHES_V3, SYSTEMS_V3 } from '../shared/dynastyV3Catalog.js';
import { computePublicDefaults, evaluateV3Fit } from '../shared/dynastyV3Profile.js';
import { analyzePostG2, bossPowerShiftForRound, buildBossConfigV3, simulateV3Game } from '../shared/dynastyV3Engine.js';
import { dynastyLineupMetrics, dynastyOpponentMetrics } from '../server/dynastyBreakdown.js';
import { buildV3Opponent, getDynastyV22Board, publicDynastyPlayer } from '../server/dynastyDraft.js';
import { createSeededRng } from '../shared/dynastyEngine.js';

const TOTAL_SEEDS = Number(process.argv[2] || 10000);
const DAY_POOL = 90;
const baseDate = Date.UTC(2026, 11, 20);
const boards = Array.from({ length: DAY_POOL }, (_, i) => {
  const dk = new Date(baseDate + i * 86_400_000).toISOString().slice(0, 10);
  return getDynastyV22Board('daily', dk);
});

// 1. Naive: greedily buys highest-OVR stars ($5/$6 + $1 fillers), ignores fit/spacing/rim protection!
function pickNaiveFive(board) {
  const budget = board.schedule.rule.budget;
  const cols = ['PG', 'SG', 'SF', 'PF', 'C'].map(pos =>
    board.players.filter(p => p.boardPos === pos).sort((a, b) => b.ovr - a.ovr || b.capCost - a.capCost)
  );
  const picked = [];
  const used = new Set();
  // Grab the top 2 highest-OVR stars first, leaving minimum $1 per remaining slot
  const stars = [...board.players].sort((a, b) => b.capCost - a.capCost || b.ovr - a.ovr);
  let spend = 0;
  for (const s of stars) {
    if (picked.length >= 2 || used.has(s.boardPos)) continue;
    const rem = 4 - picked.length;
    if (spend + s.capCost + rem <= budget) { picked.push(s); used.add(s.boardPos); spend += s.capCost; }
  }
  for (const col of cols) {
    if (used.has(col[0].boardPos)) continue;
    const rem = 4 - picked.length;
    const legal = col.filter(p => spend + p.capCost + rem <= budget).sort((a, b) => b.ovr - a.ovr);
    const chosen = legal[0] || col.at(-1);
    picked.push(chosen); used.add(chosen.boardPos); spend += chosen.capCost;
  }
  return picked.slice(0, 5);
}

// 2. Smart: balanced cap distribution minimizing fit traps
function pickSmartFive(board) {
  const budget = board.schedule.rule.budget;
  const candidates = [];
  const row3 = board.rows.find(r => r.cost === 3)?.players;
  if (row3?.length === 5 && row3.reduce((s, p) => s + p.capCost, 0) <= budget) candidates.push(row3);
  const cols = ['PG', 'SG', 'SF', 'PF', 'C'].map(pos => board.players.filter(p => p.boardPos === pos));
  for (const sh of [[4, 4, 3, 2, 2], [4, 3, 3, 3, 2], [5, 3, 3, 2, 2], [3, 4, 3, 2, 3], [4, 3, 2, 3, 3]]) {
    const p5 = cols.map((col, i) => col.find(p => p.capCost <= sh[i]) || col.at(-1));
    if (p5.reduce((s, p) => s + p.capCost, 0) <= budget) candidates.push(p5);
  }
  return candidates.sort((a, b) => {
    const fa = evaluateV3Fit(a), fb = evaluateV3Fit(b);
    return (fb.combos.length - fb.issues.length * 1.6) - (fa.combos.length - fa.issues.length * 1.6);
  })[0] || pickNaiveFive(board);
}

// 3. Elite: searches legal lineups for OVR + positive combos + zero fit traps
function pickEliteFive(board, rng) {
  const cols = ['PG', 'SG', 'SF', 'PF', 'C'].map(pos => board.players.filter(p => p.boardPos === pos));
  const budget = board.schedule.rule.budget;
  let best = null, bestScore = -1e9;
  for (let t = 0; t < 36; t++) {
    const p5 = [];
    let spend = 0;
    for (let c = 0; c < 5; c++) {
      const rem = 4 - c;
      const legal = cols[c].filter(p => spend + p.capCost + rem <= budget);
      if (!legal.length) break;
      const pick = legal[Math.floor(rng() * legal.length)];
      p5.push(pick); spend += pick.capCost;
    }
    if (p5.length !== 5) continue;
    const fit = evaluateV3Fit(p5);
    const meanOvr = p5.reduce((s, p) => s + p.ovr, 0) / 5;
    const sc = meanOvr + fit.combos.length * 1.5 - fit.issues.length * 2.4;
    if (sc > bestScore) { best = p5; bestScore = sc; }
  }
  return best || pickSmartFive(board);
}

function chooseEliteCoach(team) {
  const f = evaluateV3Fit(team);
  if (f.counts.shooter >= 4) return 'pace-and-space';
  if (f.counts.creator >= 2) return 'motion-read';
  if (f.counts.big >= 2 && f.counts.anchor >= 1) return 'grit-and-grind';
  return 'heliocentric-spread';
}

function chooseEliteSystem(team, held) {
  const f = evaluateV3Fit(team);
  const candidates = [];
  if (f.counts.pureCenter === 0) candidates.push('seven-seconds');
  if (f.counts.big >= 2) candidates.push('twin-towers');
  if (f.counts.nonshooter >= 1) candidates.push('no-threes');
  candidates.push('spurs-motion', 'switch-heavy-lab', 'heliocentric-iso');
  return candidates.find(id => !held.includes(id)) || null;
}

const coachStats = Object.fromEntries(COACHES_V3.map(c => [c.id, { picks: 0, wins: 0 }]));
const sysStats = Object.fromEntries(SYSTEMS_V3.map(s => [s.id, { picks: 0, wins: 0 }]));
let hotSeries = 0, hotWins = 0, nonHotSeries = 0, nonHotWins = 0;

function runBotTrial(botName, board, curveId, seed) {
  const rng = createSeededRng(`mc:${botName}:${curveId}:${seed}`);
  let team = botName === 'Naive' ? pickNaiveFive(board) : botName === 'Smart' ? pickSmartFive(board) : pickEliteFive(board, rng);
  let coach = null, systems = [], sixth = null;
  let ring1 = false, r7 = false, r10 = false, r14 = false;
  let usedSixth = false, keysTriggered = false, keysWon = false, lockerSkips = 0;

  for (let round = 1; round <= 14; round++) {
    const cap = capForRound(round, board.schedule.rule, curveId);
    if (round >= 2) {
      if (botName === 'Elite') {
        if (!coach) coach = chooseEliteCoach(team);
        else if (systems.length < 2) {
          const s = chooseEliteSystem(team, systems);
          if (s) systems.push(s);
        }
        if (round === 2 && rng() < 0.36) keysTriggered = true;
      } else if (botName === 'Smart') {
        if (!coach && round === 2) coach = COACHES_V3[Math.floor(rng() * COACHES_V3.length)].id;
        else if (systems.length < 1 && round === 3) systems.push(SYSTEMS_V3[Math.floor(rng() * SYSTEMS_V3.length)].id);
      }
      // Roster upgrades within cap
      const spend = team.reduce((s, p) => s + p.capCost, 0) + (sixth ? sixth.capCost : 0);
      if (botName === 'Elite' && !sixth && cap - spend >= 2 && rng() < 0.45) {
        const benchPool = board.players.filter(p => !team.some(t => t.id === p.id) && p.capCost <= cap - spend);
        if (benchPool.length) { sixth = benchPool[Math.floor(rng() * benchPool.length)]; usedSixth = true; }
      } else if (cap - spend >= 1 && botName !== 'Naive') {
        const idx = team.reduce((minI, p, i) => (p.capCost < team[minI].capCost ? i : minI), 0);
        const budgetForSlot = team[idx].capCost + (cap - spend);
        const upg = board.players
          .filter(p => p.boardPos === team[idx].boardPos && !team.some(t => t.id === p.id) && p.capCost <= budgetForSlot && p.ovr > team[idx].ovr)
          .sort((a, b) => b.ovr - a.ovr)[0];
        if (upg) { team = [...team]; team[idx] = upg; }
        else if (round >= 5) lockerSkips++;
      } else if (round >= 5) {
        lockerSkips++;
      }
    }

    const boss = buildV3Opponent(board, board.seed, round);
    const pub = team.map(p => publicDynastyPlayer(p));
    const defs = computePublicDefaults(pub, { styleLabel: boss.arch });
    const shift = bossPowerShiftForRound(round, board.schedule.board.difficulty, board.schedule.rule.difficulty, curveId);
    const yourCov = botName === 'Elite'
      ? (boss.arch === 'paint-bruisers' ? 'drop' : boss.arch === 'splash-dynasty' ? 'switch' : 'blitz')
      : botName === 'Smart' ? defs.coverage : 'drop';
    const yours = dynastyLineupMetrics(team, sixth, board.schedule.rule, systems);
    const yourCfg = {
      teamOvr: yours.metrics.teamOvr,
      oopPenalty: yours.oopPenalty,
      coaches: coach ? [coach] : [],
      systems,
      primaryId: botName === 'Naive' ? team[0].id : defs.primaryId,
      stopperId: botName === 'Naive' ? team[1].id : defs.stopperId,
      secondaryId: botName === 'Naive' ? team[2].id : defs.secondaryId,
      coverage: yourCov,
      continuityStacks: botName === 'Elite' ? Math.min(15, (round - 1) * 3) : botName === 'Smart' ? Math.min(9, (round - 1) * 2) : 0,
      hotMult: 1,
    };
    const bossCfg = buildBossConfigV3(boss.players, boss.arch, round >= 8 ? 'blitz' : 'switch');
    bossCfg.teamOvr = dynastyOpponentMetrics(boss.players).teamOvr;
    bossCfg.signatureId = boss.signature?.id || null;

    // Bo7 with G1-G2 HOT/COLD analysis for Elite & telemetry
    let wins = 0, losses = 0, wearA = {}, wearB = {}, hotA = {}, hotB = {};
    const games = [];
    for (let g = 1; g <= 7 && wins < 4 && losses < 4; g++) {
      const res = simulateV3Game(team, sixth, boss.players, {
        yourConfig: yourCfg, bossConfig: bossCfg, wearA, wearB, hotA, hotB, game: g,
        rule: board.schedule.rule, seed: `${curveId}:${botName}:${seed}:r${round}`, targetPowerShift: shift,
      });
      games.push(res);
      if (res.userWon) wins++; else losses++;
      wearA = res.wearDeltaA; wearB = res.wearDeltaB;
      if (g === 2 && wins < 4 && losses < 4 && botName !== 'Naive') {
        const analysis = analyzePostG2(games, sixth ? [...team, sixth] : team, boss.players, wearA, wearB, { round, yourConfig: yourCfg, bossConfig: bossCfg });
        hotA = Object.fromEntries(Object.entries(analysis.yourChips).map(([id, c]) => [id, c.state]));
        hotB = Object.fromEntries(Object.entries(analysis.theirChips).map(([id, c]) => [id, c.state]));
        if (botName === 'Elite') {
          yourCfg.coverage = analysis.adaptation.coverage === 'blitz' ? 'switch' : analysis.adaptation.coverage;
          bossCfg.coverage = analysis.adaptation.coverage;
        }
      }
    }
    const hadHot = Object.values(hotA).includes('HOT');
    if (curveId === 'B_SOFT_20' && botName === 'Elite' && round === 1) {
      if (hadHot) { hotSeries++; if (wins >= 4) hotWins++; }
      else { nonHotSeries++; if (wins >= 4) nonHotWins++; }
    }
    if (wins >= 4) {
      if (round === 4) {
        ring1 = true;
        if (coach && coachStats[coach]) coachStats[coach].wins++;
        for (const s of systems) if (sysStats[s]) sysStats[s].wins++;
      }
      if (round === 7) r7 = true;
      if (round === 10) r10 = true;
      if (round === 14) r14 = true;
      if (keysTriggered && round === 2) keysWon = true;
    } else break;
  }
  if (coach && coachStats[coach]) coachStats[coach].picks++;
  for (const s of systems) if (sysStats[s]) sysStats[s].picks++;
  return { ring1, r7, r10, r14, usedSixth, keysTriggered, keysWon, lockerSkips };
}

const perCurve = Math.max(100, Math.floor(TOTAL_SEEDS / 3));
const curves = Object.keys(CAP_CURVES);
const results = {};
const t0 = Date.now();
for (const curveId of curves) {
  results[curveId] = {};
  for (const bot of ['Naive', 'Smart', 'Elite']) {
    let r1 = 0, r7 = 0, r10 = 0, r14 = 0, sixthUsed = 0, sixthWin = 0, noSixthWin = 0, noSixth = 0, keysT = 0, keysW = 0, skips = 0;
    for (let i = 0; i < perCurve; i++) {
      const b = boards[i % boards.length];
      const res = runBotTrial(bot, b, curveId, `${i}`);
      if (res.ring1) r1++;
      if (res.r7) r7++;
      if (res.r10) r10++;
      if (res.r14) r14++;
      if (res.usedSixth) { sixthUsed++; if (res.ring1) sixthWin++; }
      else { noSixth++; if (res.ring1) noSixthWin++; }
      if (res.keysTriggered) { keysT++; if (res.keysWon) keysW++; }
      skips += res.lockerSkips;
    }
    results[curveId][bot] = {
      ring1: (100 * r1 / perCurve).toFixed(1) + '%',
      r7: (100 * r7 / perCurve).toFixed(1) + '%',
      r10: (100 * r10 / perCurve).toFixed(1) + '%',
      r14: (100 * r14 / perCurve).toFixed(1) + '%',
      ring1Num: r1 / perCurve,
      r14Num: r14 / perCurve,
      sixthRate: (100 * sixthUsed / perCurve).toFixed(1) + '%',
      sixthDelta: sixthUsed && noSixth ? ((100 * sixthWin / sixthUsed) - (100 * noSixthWin / noSixth)).toFixed(1) + 'pp' : 'n/a',
      keysClear: keysT ? (100 * keysW / keysT).toFixed(1) + '%' : 'n/a',
      avgSkips: (skips / perCurve).toFixed(2),
    };
  }
}

console.log(`\nCompleted ${TOTAL_SEEDS} Monte Carlo trials across 3 cap curves in ${((Date.now() - t0) / 1000).toFixed(1)}s:`);
console.table(Object.fromEntries(curves.flatMap(c => ['Naive', 'Smart', 'Elite'].map(b => [`${c} | ${b}`, {
  ring1: results[c][b].ring1, r7: results[c][b].r7, r10: results[c][b].r10, r14: results[c][b].r14,
  sixthRate: results[c][b].sixthRate, sixthDelta: results[c][b].sixthDelta,
  keysClear: results[c][b].keysClear, avgSkips: results[c][b].avgSkips,
}]))));
console.log('Coach picks/Ring#1:', Object.fromEntries(Object.entries(coachStats).map(([k, v]) => [k, `${v.picks} (${v.picks ? (100 * v.wins / v.picks).toFixed(1) : '0.0'}%)`])));
console.log('System picks/Ring#1:', Object.fromEntries(Object.entries(sysStats).map(([k, v]) => [k, `${v.picks} (${v.picks ? (100 * v.wins / v.picks).toFixed(1) : '0.0'}%)`])));
console.log(`HOT momentum check (B_SOFT_20 Elite R1): HOT ${hotSeries ? (100 * hotWins / hotSeries).toFixed(1) : 'n/a'}% (${hotSeries}) vs Non-HOT ${nonHotSeries ? (100 * nonHotWins / nonHotSeries).toFixed(1) : 'n/a'}% (${nonHotSeries})`);

const def = results.B_SOFT_20;
assert.ok(def.Naive.ring1Num <= 0.12, `Naive Ring #1 ${def.Naive.ring1} too high`);
assert.ok(def.Smart.ring1Num > def.Naive.ring1Num, 'Smart must beat Naive');
assert.ok(def.Elite.ring1Num > def.Smart.ring1Num, 'Elite must beat Smart');
assert.ok(def.Elite.r14Num === 0, `Elite R14+ ${def.Elite.r14} must be 0%`);
console.log(`PASS B_SOFT_20 -> Naive: ${def.Naive.ring1}, Smart: ${def.Smart.ring1}, Elite: ${def.Elite.ring1}, R14+: ${def.Elite.r14}`);
