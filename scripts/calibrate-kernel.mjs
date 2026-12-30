// Fast local calibration & accounting invariant script for shared/possessionKernel.js
// Runs ~1,840 games (~2-4s) checking zero-tolerance invariants, modern NBA scoring/splits,
// and 7 controlled matchup/tactical sensitivity tests.
//
// Usage: node scripts/calibrate-kernel.mjs

import assert from 'node:assert/strict';
import { getSimProfile, getSimProfileByNbaId } from '../shared/simProfiles.js';
import { ALL_PLAYERS_RAW } from '../shared/allPlayers.js';
import { createSfc32, simulateFullGame } from '../shared/possessionKernel.js';

const normSlug = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const nameToRow = new Map(ALL_PLAYERS_RAW.map((r) => [normSlug(r[1]), r]));
const p = (slug) => {
  let prof = getSimProfile(slug);
  if (!prof) {
    const r = nameToRow.get(normSlug(slug));
    if (r) prof = getSimProfileByNbaId(Number(r[0]));
  }
  if (!prof) throw new Error(`Missing sim profile for ${slug}`);
  return { ...prof, id: slug, name: prof.name || slug };
};

// Modern NBA representative balanced rosters (average-to-good starters + bench)
const TEAM_A = {
  name: 'Balanced A',
  starters: [p('derrick-white'), p('klay-thompson'), p('mikal-bridges'), p('kevin-love'), p('al-horford')],
  bench: [p('danny-green'), p('trevor-ariza'), p('boris-diaw')],
  coverage: 'switch',
};
const TEAM_B = {
  name: 'Balanced B',
  starters: [p('mike-conley'), p('devin-booker'), p('og-anunoby'), p('aaron-gordon'), p('brook-lopez')],
  bench: [p('kyle-korver'), p('jae-crowder'), p('bruce-bowen')],
  coverage: 'drop',
};
const TEAM_C = {
  name: 'Balanced C',
  starters: [p('jamal-murray'), p('desmond-bane'), p('khris-middleton'), p('pascal-siakam'), p('myles-turner')],
  bench: [p('alex-caruso'), p('robert-covington'), p('steven-adams')],
  coverage: 'switch',
};
const TEAM_D = {
  name: 'Balanced D',
  starters: [p('tyrese-haliburton'), p('jaylen-brown'), p('franz-wagner'), p('lauri-markkanen'), p('jarrett-allen')],
  bench: [], // Exercises replacement-bench scoring & finite wear invariant!
  coverage: 'blitz',
};

const POOL = [TEAM_A, TEAM_B, TEAM_C, TEAM_D];

// 1. 1,000-game baseline & zero-tolerance accounting check
const t0 = performance.now();
let totPts = 0, totFgm = 0, totFga = 0, totTpm = 0, totTpa = 0;
let totRimM = 0, totRimA = 0, totMidM = 0, totMidA = 0;
let totFtm = 0, totFta = 0, totTov = 0, totOreb = 0, totDreb = 0, totAst = 0;
let totPoss = 0, repPts = 0, repTeams = 0, otGames = 0;
let teamGameCount = 0;

function checkInvariants(box, score, poss, ot, label) {
  let sumPts = 0, sumMin = 0;
  for (const r of box) {
    for (const [k, v] of Object.entries(r)) {
      if (typeof v === 'number') assert.ok(Number.isFinite(v), `${label} non-finite ${k}=${v} for ${r.name}`);
    }
    assert.ok(r.fgm <= r.fga, `${label} fgm>fga`);
    assert.ok(r.tpm <= r.tpa, `${label} tpm>tpa`);
    assert.ok(r.tpm <= r.fgm, `${label} tpm>fgm`);
    assert.ok(r.ftm <= r.fta, `${label} ftm>fta`);
    assert.equal(r.pts, 2 * r.fgm + r.tpm + r.ftm, `${label} pts mismatch for ${r.name}`);
    assert.equal(r.reb, r.oreb + r.dreb, `${label} reb mismatch for ${r.name}`);
    sumPts += r.pts;
    sumMin += r.min;
    if (r.isReplacement) repPts += r.pts;
  }
  assert.equal(sumPts, score, `${label} team score mismatch`);
  assert.equal(sumMin, 240 + ot * 25, `${label} team minutes mismatch (${sumMin} vs ${240 + ot * 25})`);
  if (box.some((r) => r.isReplacement)) repTeams++;
  assert.ok(poss > 0);
}

const GAMES = 1000;
for (let i = 0; i < GAMES; i++) {
  const h = POOL[i % POOL.length];
  const a = POOL[(i + 1 + Math.floor(i / 4) % 3) % POOL.length];
  const g = simulateFullGame(h, a, { seed: `cal-base-${i}` });
  if (g.overtime > 0) otGames++;
  checkInvariants(g.homeBox, g.homeScore, g.homePoss, g.overtime, `g${i}-home`);
  checkInvariants(g.awayBox, g.awayScore, g.awayPoss, g.overtime, `g${i}-away`);
  for (const [box, sc, poss] of [[g.homeBox, g.homeScore, g.homePoss], [g.awayBox, g.awayScore, g.awayPoss]]) {
    teamGameCount++;
    totPts += sc;
    totPoss += poss;
    for (const r of box) {
      totFgm += r.fgm; totFga += r.fga;
      totTpm += r.tpm; totTpa += r.tpa;
      totRimM += r.rimM; totRimA += r.rimA;
      totMidM += r.midM; totMidA += r.midA;
      totFtm += r.ftm; totFta += r.fta;
      totTov += r.tov; totOreb += r.oreb; totDreb += r.dreb; totAst += r.ast;
    }
  }
}
const dt = performance.now() - t0;

const avgPpg = totPts / teamGameCount;
const avgPace = totPoss / teamGameCount;
const fgPct = totFgm / totFga;
const rimPct = totRimM / totRimA;
const midPct = totMidM / totMidA;
const tpPct = totTpm / totTpa;
const ftPct = totFtm / totFta;
const tovPct = totTov / (totFga + 0.44 * totFta + totTov);
const orbPct = totOreb / (totOreb + totDreb);
const astPg = totAst / teamGameCount;
const tpShare = totTpa / totFga;
const rimShare = totRimA / totFga;
const repPpg = repTeams > 0 ? repPts / repTeams : 0;

console.log(`=== 1,000-Game Modern Calibration (${dt.toFixed(0)}ms) ===`);
console.log({
  PPG: +avgPpg.toFixed(1),
  Pace: +avgPace.toFixed(1),
  'FG%': +(fgPct * 100).toFixed(1),
  'Rim%': +(rimPct * 100).toFixed(1),
  'Mid%': +(midPct * 100).toFixed(1),
  '3PT%': +(tpPct * 100).toFixed(1),
  'FT%': +(ftPct * 100).toFixed(1),
  'TOV%': +(tovPct * 100).toFixed(1),
  'ORB%': +(orbPct * 100).toFixed(1),
  APG: +astPg.toFixed(1),
  'RimShare%': +(rimShare * 100).toFixed(1),
  '3PShare%': +(tpShare * 100).toFixed(1),
  'RepBenchPPG': +repPpg.toFixed(1),
  'OT%': +((otGames / GAMES) * 100).toFixed(1),
});

assert.ok(avgPpg >= 108 && avgPpg <= 117, `PPG out of range: ${avgPpg.toFixed(1)}`);
assert.ok(fgPct >= 0.44 && fgPct <= 0.505, `FG% out of range: ${(fgPct * 100).toFixed(1)}%`);
assert.ok(rimPct >= 0.61 && rimPct <= 0.72, `Rim% out of range: ${(rimPct * 100).toFixed(1)}%`);
assert.ok(midPct >= 0.38 && midPct <= 0.48, `Mid% out of range: ${(midPct * 100).toFixed(1)}%`);
assert.ok(tpPct >= 0.335 && tpPct <= 0.395, `3PT% out of range: ${(tpPct * 100).toFixed(1)}%`);
assert.ok(tovPct >= 0.095 && tovPct <= 0.148, `TOV% out of range: ${(tovPct * 100).toFixed(1)}%`);
assert.ok(orbPct >= 0.19 && orbPct <= 0.29, `ORB% out of range: ${(orbPct * 100).toFixed(1)}%`);
assert.ok(avgPace >= 93 && avgPace <= 105, `Pace out of range: ${avgPace.toFixed(1)}`);
assert.ok(repPpg > 0.5, `Replacement bench must score positively, got ${repPpg}`);

// 2. Seven controlled paired matchup & tactical sensitivity tests
function runPaired(aTeam, bTeam, n = 120, tag = 'test') {
  let aWins = 0, aPts = 0, bPts = 0, aTov = 0, bTov = 0, aFga = 0, bFga = 0, aFtm = 0, bFtm = 0;
  let a3pa = 0, a3pm = 0, bRimM = 0, bRimA = 0, aRimM = 0, aRimA = 0;
  for (let i = 0; i < n; i++) {
    const swap = i % 2 === 1;
    const g = swap
      ? simulateFullGame(bTeam, aTeam, { seed: `${tag}-${i}` })
      : simulateFullGame(aTeam, bTeam, { seed: `${tag}-${i}` });
    const aWon = swap ? g.winner === 'away' : g.winner === 'home';
    if (aWon) aWins++;
    const aBox = swap ? g.awayBox : g.homeBox;
    const bBox = swap ? g.homeBox : g.awayBox;
    aPts += swap ? g.awayScore : g.homeScore;
    bPts += swap ? g.homeScore : g.awayScore;
    for (const r of aBox) { aTov += r.tov; aFga += r.fga; aFtm += r.ftm; a3pa += r.tpa; a3pm += r.tpm; aRimM += r.rimM; aRimA += r.rimA; }
    for (const r of bBox) { bTov += r.tov; bFga += r.fga; bFtm += r.ftm; bRimM += r.rimM; bRimA += r.rimA; }
  }
  return {
    aWinPct: +(aWins / n * 100).toFixed(1),
    aPpg: +(aPts / n).toFixed(1),
    bPpg: +(bPts / n).toFixed(1),
    aTovPg: +(aTov / n).toFixed(1),
    bTovPg: +(bTov / n).toFixed(1),
    aFtmPg: +(aFtm / n).toFixed(1),
    a3paPg: +(a3pa / n).toFixed(1),
    a3pPct: a3pa ? +(a3pm / a3pa * 100).toFixed(1) : 0,
    bRimPct: bRimA ? +(bRimM / bRimA * 100).toFixed(1) : 0,
    aRimPct: aRimA ? +(aRimM / aRimA * 100).toFixed(1) : 0,
  };
}

console.log('\n=== 7 Controlled Matchup & Tactical Sensitivity Tests ===');

// T1: Mirror matchup fairness (n=300, SE ~ 2.8%)
const t1 = runPaired(TEAM_A, TEAM_A, 300, 'mirror');
console.log('T1 Mirror:', t1);
assert.ok(t1.aWinPct >= 42 && t1.aWinPct <= 58, `Mirror skew: ${t1.aWinPct}%`);

// T2: Elite spacing vs 3-non-shooter lineup (matched defense to strictly isolate spacing!)
const spacedFive = {
  name: 'Spaced',
  starters: TEAM_A.starters.map((x) => ({ ...x })),
  coverage: 'switch',
};
const cloggedFive = {
  name: 'Clogged',
  starters: TEAM_A.starters.map((x, idx) =>
    idx >= 2
      ? { ...x, gravity: 0.14, threeShare: 0.03, threePct: 0.24, rimShare: Math.min(0.68, x.rimShare + 0.25), catchShoot: 0.22, flaws: [...new Set([...(x.flaws || []), 'Non-shooter'])] }
      : { ...x }
  ),
  coverage: 'switch',
};
const t2 = runPaired(spacedFive, cloggedFive, 200, 'spacing');
console.log('T2 Elite Spacing vs Clogged:', t2);
assert.ok(t2.aWinPct > 55 && t2.aPpg > t2.bPpg, `Elite spacing should beat clogged lineup (got ${t2.aWinPct}%)`);

// T3: Elite rim protector vs weak interior defense
const withAnchor = {
  name: 'Rim Anchor',
  starters: [p('mike-conley'), p('klay-thompson'), p('og-anunoby'), p('pascal-siakam'), p('rudy-gobert')],
  coverage: 'drop',
};
const weakRim = {
  name: 'Weak Rim',
  starters: [p('mike-conley'), p('klay-thompson'), p('og-anunoby'), p('pascal-siakam'), p('nikola-vucevic')],
  coverage: 'drop',
};
const t3a = runPaired(TEAM_A, withAnchor, 120, 'anchor-a');
const t3b = runPaired(TEAM_A, weakRim, 120, 'anchor-b');
console.log('T3 Rim Protection vs A: anchorAllows=', t3a.aPpg, 'rim%:', t3a.aRimPct, '| weakAllows=', t3b.aPpg, 'rim%:', t3b.aRimPct);
assert.ok(t3a.aRimPct < t3b.aRimPct, 'Elite rim protector must lower opponent rim FG%');

// T4: Blitz vs Switch delta (tunnel-vision handlers vs elite passers + short-roll big)
const tunnelTeam = {
  name: 'Tunnel',
  starters: [p('carmelo-anthony'), p('jordan-clarkson'), p('corey-maggette'), p('julius-randle'), p('andre-drummond')],
  coverage: 'switch',
};
const passerTeam = {
  name: 'Passer',
  starters: [p('chris-paul'), p('klay-thompson'), p('derrick-white'), p('boris-diaw'), p('nikola-jokic')],
  coverage: 'switch',
};
const blitzer = { ...TEAM_B, coverage: 'blitz' };
const switcher = { ...TEAM_B, coverage: 'switch' };
const t4aB = runPaired(tunnelTeam, blitzer, 200, 'blitz-tun-b');
const t4aS = runPaired(tunnelTeam, switcher, 200, 'blitz-tun-s');
const t4bB = runPaired(passerTeam, blitzer, 200, 'blitz-pass-b');
const t4bS = runPaired(passerTeam, switcher, 200, 'blitz-pass-s');
const tunnelBlitzDelta = +(t4aB.aTovPg - t4aS.aTovPg).toFixed(2);
const passerBlitzDelta = +(t4bB.aTovPg - t4bS.aTovPg).toFixed(2);
console.log('T4 Blitz vs Switch TOV delta: tunnel=', tunnelBlitzDelta, `(${t4aS.aTovPg}->${t4aB.aTovPg}, ppg=${t4aB.aPpg}) | passer=`, passerBlitzDelta, `(${t4bS.aTovPg}->${t4bB.aTovPg}, ppg=${t4bB.aPpg})`);
assert.ok(tunnelBlitzDelta > passerBlitzDelta + 1.0 && t4bB.aPpg > t4aB.aPpg, 'Blitz must hurt tunnel-vision lineup more than elite passers');

// T5: Drop vs Switch against elite pull-up shooters
const pullupFive = {
  name: 'PullUp',
  starters: [p('stephen-curry'), p('damian-lillard'), p('klay-thompson'), p('kevin-durant'), p('al-horford')],
  coverage: 'switch',
};
const t5Drop = runPaired(pullupFive, { ...TEAM_B, coverage: 'drop' }, 120, 'drop-pu');
const t5Switch = runPaired(pullupFive, { ...TEAM_B, coverage: 'switch' }, 120, 'switch-pu');
console.log('T5 PullUp vs Drop vs Switch: drop3p=', t5Drop.a3pPct, '3pa=', t5Drop.a3paPg, '| switch3p=', t5Switch.a3pPct, '3pa=', t5Switch.a3paPg);
assert.ok(t5Drop.a3paPg > t5Switch.a3paPg || t5Drop.a3pPct > t5Switch.a3pPct, 'Drop should concede more/better 3s to pull-up shooters than Switch');

// T6: Portable star trio vs ball-dominant ISO trio (matched frontcourt to strictly isolate portability!)
const portableTrio = {
  name: 'Portable',
  starters: [p('stephen-curry'), p('klay-thompson'), p('kevin-durant'), p('draymond-green'), p('al-horford')],
  coverage: 'switch',
};
const clashTrio = {
  name: 'Clash',
  starters: [p('allen-iverson'), p('carmelo-anthony'), p('russell-westbrook'), p('draymond-green'), p('al-horford')],
  coverage: 'switch',
};
const t6 = runPaired(portableTrio, clashTrio, 160, 'portability');
console.log('T6 Portable vs Clash:', t6);
assert.ok(t6.aWinPct > 55 && t6.aPpg > t6.bPpg, `Portable star trio should outperform ball-dominant clash trio (got ${t6.aWinPct}%)`);

// T7: Shaky FT% impact
const goodFt = {
  name: 'GoodFT',
  starters: TEAM_A.starters.map((x) => ({ ...x, ftPctSim: 0.88 })),
  coverage: 'switch',
};
const badFt = {
  name: 'BadFT',
  starters: TEAM_A.starters.map((x) => ({ ...x, ftPctSim: 0.52 })),
  coverage: 'switch',
};
const t7a = runPaired(goodFt, TEAM_B, 120, 'ft-good');
const t7b = runPaired(badFt, TEAM_B, 120, 'ft-bad');
console.log('T7 FT impact: goodFtm=', t7a.aFtmPg, 'ppg=', t7a.aPpg, '| badFtm=', t7b.aFtmPg, 'ppg=', t7b.aPpg);
assert.ok(t7a.aFtmPg > t7b.aFtmPg + 3.0, 'Good FT shooting should yield substantially more FT points');

console.log('\nALL KERNEL CALIBRATION & SENSITIVITY GATES PASSED!');
