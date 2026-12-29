import { createHash, createHmac } from 'node:crypto';
import { calculateTeamMetrics, createEmptyRoster, simulateDynastyMatchGame } from '../shared/gameEngine.js';
import { createSeededRng, MID_SERIES_ADJUSTMENTS, CLUTCH_CALLS } from '../shared/dynastyEngine.js';
import { dynastyRosterAllowed, slotDynastyPlayers } from '../shared/dynastyLineup.js';
import { buildV22Opponent, dynastyPlayerProfile } from './dynastyDraft.js';
import { dynastyRandom, DYNASTY_VERSION } from './dynastyVariety.js';

export { MID_SERIES_ADJUSTMENTS as ADJUSTMENTS, CLUTCH_CALLS as CLUTCH_OPTIONS };
export const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const average = values => values.reduce((sum, n) => sum + n, 0) / Math.max(1, values.length);
const lookupTier = (perks, id) => perks.find(p => p.id === id)?.tier || 0;
const POWER_TO_MARGIN = 0.95;
const calibrationCache = new Map();

export function dynastyFit(players, rule, wire = 0) {
  const roles = players.map(dynastyPlayerProfile);
  const counts = Object.fromEntries(['shooter','nonshooter','creator','anchor','stopper','usage','glue','glass','big','closer','guard','wing']
    .map(trait => [trait, roles.filter(role => role[trait]).length]));
  const eras = roles.map(role => role.era).filter(Number.isFinite);
  const sharedEra = eras.some(era => eras.filter(other => other === era).length >= 3);
  const assignment = slotDynastyPlayers(players, rule, wire);
  const positionPenalty = (assignment || []).reduce((sum, p) => sum + (p?.penalty || 0), 0) / 5;
  const issues = [
    ...(counts.usage >= 3 ? [{ label: 'Usage Clash', penalty: 1.4, copy: 'Three stars need the ball to do their best work.' }] : []),
    ...(counts.nonshooter >= 2 ? [{ label: 'Clogged Paint', penalty: 1.1, copy: 'Two non-shooters let defenders crowd the lane.' }] : []),
    ...(!counts.anchor ? [{ label: 'No Rim Anchor', penalty: 1.2, copy: 'There’s no established rim protector in the five.' }] : []),
    ...(!counts.creator ? [{ label: 'No Floor General', penalty: 1.1, copy: 'Nobody consistently creates shots for teammates.' }] : []),
  ];
  const strength = counts.shooter >= 4 ? 'Five-Out Spacing' : counts.stopper >= 3 ? 'Wing Clamps'
    : counts.anchor && counts.shooter >= 3 ? 'Inside-Out' : counts.creator >= 2 ? 'Two Creators' : 'Balanced Five';
  return { ...counts, sharedEra, positionPenalty, issues, strength,
    mean: average(players.map(p => p.ovr)), offense: average(players.map(p => p.ratings.offense)),
    defense: average(players.map(p => p.ratings.defense)), playmaking: average(players.map(p => p.ratings.playmaking)),
    rebounding: average(players.map(p => p.ratings.rebounding)), clutch: average(players.map(p => p.ratings.clutch)),
    freeThrow: average(players.map(p => p.stats.freeThrowPercent ?? .75)),
  };
}

export function powerForMatchup(fit, arch, rule) {
  const issue = label => fit.issues.find(item => item.label === label)?.penalty || 0;
  let tactical = [
    'paint-bruisers', 'splash-dynasty', 'iso-superteam', 'lockdown-factory', 'small-ball-chaos',
  ].includes(arch) ? ({
    'paint-bruisers': fit.anchor ? (fit.shooter >= 4 ? .95 : .25) : -.65,
    'splash-dynasty': fit.stopper >= 2 ? .95 : -.60,
    'iso-superteam': fit.stopper ? .60 : -.55,
    'lockdown-factory': fit.creator >= 2 && fit.glue ? .95 : fit.usage >= 3 ? -.7 : 0,
    'small-ball-chaos': fit.creator >= 2 || fit.creator && fit.glass >= 2 ? .85 : -.65,
  })[arch] : 0;
  if (rule.id === 'R01') tactical += (fit.defense - 79) / 10;
  if (rule.id === 'R02') tactical += (fit.playmaking - 75) / 8 - .25;
  if (rule.id === 'R03') tactical += .35 * (fit.shooter - 2);
  if (rule.id === 'R04') tactical += .50 * (fit.anchor + fit.glass - 2);
  if (rule.id === 'R12' && fit.shooter >= 4) tactical += 1.3;
  const identity =
    (fit.shooter >= 4 ? .50 : 0) +
    (fit.stopper >= 3 ? .55 : 0) +
    (fit.glass >= 3 ? .50 : 0) +
    (fit.creator >= 3 ? .50 : fit.creator >= 2 ? .28 : 0) +
    (fit.anchor && fit.shooter >= 3 ? .38 : 0) +
    (fit.closer >= 2 && fit.defense >= 81 ? .38 : 0) +
    Math.min(.55, .20 * fit.glue);
  return 82 + (fit.mean - 82) * (rule.id === 'R24' ? .62 : 1) +
    identity - fit.positionPenalty -
    issue('Usage Clash') - issue('Clogged Paint') - issue('No Rim Anchor') - issue('No Floor General') +
    (rule.id === 'R14' && fit.sharedEra ? 2.1 : 0) + clamp(tactical, -1.8, 1.8);
}

const adjustmentSwing = (id, arch, f) => ({
  'double-star': arch === 'iso-superteam'
    ? (f.stopper >= 1 || f.defense >= 82 ? 1.35 : 0.8)
    : arch === 'splash-dynasty'
      ? (f.stopper >= 2 ? -0.75 : -1.25)
      : (f.stopper >= 1 && f.anchor ? 0.45 : -0.2),
  'chase-off-arc': arch === 'splash-dynasty'
    ? (f.stopper >= 2 ? 1.55 : (f.stopper >= 1 && f.anchor ? 1.15 : 0.35))
    : arch === 'paint-bruisers'
      ? (f.anchor ? -0.65 : -1.15)
      : (f.stopper >= 2 ? 0.35 : -0.2),
  'crash-glass': arch === 'small-ball-chaos'
    ? (f.glass >= 2 || f.big >= 2 ? 1.45 : 0.4)
    : arch === 'paint-bruisers'
      ? (f.glass >= 2 && f.big >= 2 ? 1.05 : -0.35)
      : (f.glass >= 2 ? 0.5 : -0.4),
  'push-pace': arch === 'paint-bruisers' || arch === 'lockdown-factory'
    ? (f.creator >= 1 && f.shooter >= 3 ? 1.45 : f.creator >= 1 ? 0.85 : -0.25)
    : arch === 'small-ball-chaos'
      ? -0.85
      : (f.creator >= 2 && f.shooter >= 3 ? 0.45 : -0.3),
  'attack-weak-link': arch === 'lockdown-factory'
    ? (f.creator >= 2 && f.shooter >= 3 ? -0.45 : -1.25)
    : (f.creator >= 2 || f.closer >= 2 ? 1.15 : 0.25),
  'stay-course': f.issues.length === 0 ? 0.4 : 0.05,
})[id] ?? 0;

const signatureSwing = (id, f, game) => ({
  press: f.creator >= 2 ? .55 : -.75,
  drop: f.shooter >= 3 ? .65 : -.55,
  'box-one': f.glue && f.creator >= 2 ? .55 : -.8,
  small: game >= 4 ? f.glass >= 2 ? .62 : -.72 : 0,
  hack: game >= 4 ? (f.freeThrow - .79) * 4.5 : 0,
  crowd: game % 3 === 1 ? f.closer >= 2 ? .35 : -.7 : 0,
})[id] ?? 0;

export function tacticalPlan(fit, format, boss) {
  return MID_SERIES_ADJUSTMENTS.map(choice => ({
    ...choice, value: adjustmentSwing(choice.id, boss.arch, fit) * (format.id === 'R23' ? 2 : 1),
  })).sort((a, b) => b.value - a.value);
}

function perkImpact(fit, perks, game) {
  const values = {
    'five-out-pace': fit.shooter >= 4 ? .66 : 0,
    'twin-towers-tax': fit.big >= 2 ? .54 : 0,
    'ball-movement-clinic': fit.usage >= 3 ? .95 : .35,
    'wing-switch-army': fit.stopper >= 2 ? .7 : 0,
    'clutch-dna': game >= 5 ? .56 : 0,
    'playoff-whistle': fit.big >= 2 ? .40 : 0,
    'second-side': fit.creator >= 2 ? .5 : 0,
    'screen-navigation': fit.stopper >= 2 ? .55 : 0,
    'transition-wall': fit.guard + fit.wing >= 3 ? .38 : 0,
    'extra-pass': fit.glue >= 2 ? .58 : 0,
    'corner-gravity': fit.shooter >= 3 ? .42 : 0,
    'rim-runway': fit.anchor && fit.creator ? .52 : 0,
    'road-tested': game >= 5 && fit.closer ? .61 : .2,
  };
  return clamp(perks.reduce((sum, perk) => sum + (values[perk.id] || 0) * (perk.tier === 2 ? 1.45 : 1), 0), 0, 1.9);
}

export function gameStrength(players, fit, boss, rule, state, game) {
  const schemeId = state.series?.scheme || state.scheme?.id;
  const scheme = ({ 'seven-seconds': fit.shooter >= 3 ? .56 : -.27, 'grit-and-grind': fit.anchor || fit.stopper >= 2 ? .48 : -.25,
    'switch-iso': fit.closer && fit.stopper ? .53 : -.15 })[schemeId] ?? 0;
  const adjustment = state.series?.adjustment;
  const clutch = state.series?.clutch;
  const clutchSwing = ({
    'feed-closer': fit.closer ? .67 : -.35, 'lockdown-stop': fit.defense >= 81 ? .63 : -.3,
    'trust-system': fit.creator && fit.usage < 3 ? .56 : -.1,
  })[clutch] ?? 0;
  const count = players.reduce((sum, p) => sum + (state.continuity?.[p.basePlayerKey] || 0), 0);
  const continuity = Math.min(1.2, count * (lookupTier(state.perks, 'dynasty-core') ? .12 : .085));
  const rookies = rule.id === 'R08' ? players.filter(p => p.capCost <= 2).length * .6 : 0;
  const fatigue = rule.id === 'R18' && game > 3 ? .30 * fit.usage * (game - 3) : 0;
  const venue = rule.id === 'R16' ? 0 : [1, 2, 5, 7].includes(game) ? -.22 : .22;
  const counter = state.series?.counter?.penalty || 0;
  const modifiers = clamp(
    scheme + adjustmentSwing(adjustment, boss.arch, fit) * (rule.id === 'R23' ? 2 : 1) +
    signatureSwing(boss.signature?.id, fit, game) + clutchSwing * (rule.id === 'R05' ? 1.6 : 1) +
    perkImpact(fit, state.perks, game) + venue - counter, -2, 2
  );
  return powerForMatchup(fit, boss.arch, rule) + modifiers + rookies - fatigue + continuity + state.momentum -
    (rule.id === 'R07' ? 1 : 0);
}

export function estimateGameWin(margin, spread = 11) {
  const step = clamp(Math.abs(margin) / (2 * spread), 0, 1);
  const edge = step - step * step / 2;
  return .5 + Math.sign(margin) * edge;
}

export function bestOfWinProbability(p, target, userWins = 0, bossWins = 0) {
  if (userWins >= target) return 1;
  if (bossWins >= target) return 0;
  return p * bestOfWinProbability(p, target, userWins + 1, bossWins) +
    (1 - p) * bestOfWinProbability(p, target, userWins, bossWins + 1);
}

export function estimateSeriesWin(power, targetPower, round, rule) {
  const bestOf = round <= 2 ? rule.bestOfFirst || 7 : 7;
  const target = (bestOf + 1) / 2;
  const edge = (power - targetPower) * POWER_TO_MARGIN;
  return bestOfWinProbability(estimateGameWin(edge), target, 0, rule.startsDown && round <= 4 ? 1 : 0);
}

export function sampleCalibrationLineups(board, seed, count = 192) {
  const rng = dynastyRandom(seed, 'calibration-builds');
  const items = board.players;
  const rule = board.schedule.rule;
  const seen = new Set();
  const records = [];
  const next = () => rng();
  for (let sample = 0; sample < count * 10 && records.length < count; sample++) {
    const cap = Math.min(25, rule.budget + [0, 0, 0, 2, 4, 6][sample % 6]);
    const picked = [];
    const seenPos = new Set();
    let spend = 0;
    for (let slot = 0; slot < 5; slot++) {
      const weighted = items.map(p => {
        const dupe = picked.includes(p);
        const canBuy = spend + p.capCost + (4 - slot) <= cap;
        const profile = dynastyPlayerProfile(p);
        const style = sample % 4;
        const styleBonus = style === 0 ? 0 : style === 1 ? Number(profile.shooter || profile.anchor) * .65
          : style === 2 ? Number(profile.creator || profile.stopper) * .65 : p.capCost / 6;
        return [p, dupe || !canBuy ? -1 : next() + styleBonus + (seenPos.has(p.boardPos) ? 0 : .48)];
      }).sort((a, b) => b[1] - a[1]);
      const player = weighted.find(([p, weight]) => weight >= 0 && dynastyRosterAllowed([...picked, p], rule, cap))?.[0];
      if (!player) break;
      picked.push(player);
      seenPos.add(player.boardPos);
      spend += player.capCost;
    }
    if (picked.length < 5) continue;
    const key = picked.map(p => p.id).sort().join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    records.push({ players: picked, fit: dynastyFit(picked, rule), spend });
  }
  return records;
}

export function calibrateDynasty(board, seed) {
  if (calibrationCache.has(seed)) return calibrationCache.get(seed);
  const rule = board.schedule.rule;
  const records = sampleCalibrationLineups(board, seed, 192);
  const openingRecords = records.filter(record => record.spend <= rule.budget);
  if (!openingRecords.length) throw new Error('Opening calibration sampled no legal builds');
  const stageLift = round => (round - 1) * (rule.smallerRaise ? .72 : 1.15);
  const stages = [1, 2, 3, 4].map(round => {
    const boss = buildV22Opponent(board, seed, round);
    const cap = rule.budget + (round - 1) * (rule.smallerRaise ? 1 : 2);
    const openingPowers = openingRecords.map(({ fit }) => powerForMatchup(fit, boss.arch, rule)).sort((a, b) => a - b);
    const p95 = openingPowers[Math.floor((openingPowers.length - 1) * .95)];
    const targetDelta = [4.65, 4.10, 3.55, 3.05][round - 1];
    const difficulty = p95 + stageLift(round) - targetDelta + clamp(.08 * (board.schedule.board.difficulty + rule.difficulty), -.2, .2);
    return { cap, p95, difficulty, arch: boss.arch };
  });
  const defenseBoss = buildV22Opponent(board, board.seed, 5);
  const defenseTarget = stages[3].difficulty + 1.12;
  const results = [0, 0, 0, 0, 0, 0];
  for (const record of openingRecords) {
    let alive = 1;
    for (let i = 0; i < stages.length; i++) {
      const stage = stages[i];
      const p = estimateSeriesWin(powerForMatchup(record.fit, stage.arch, rule) + stageLift(i + 1), stage.difficulty, i + 1, rule);
      results[i] += alive * (1 - p);
      alive *= p;
    }
    const defend = estimateSeriesWin(powerForMatchup(record.fit, defenseBoss.arch, rule) + stageLift(5), defenseTarget, 5, rule);
    results[4] += alive * (1 - defend);
    results[5] += alive * defend;
  }
  const total = results.reduce((a, b) => a + b, 0);
  const value = { stages, records, distribution: results.map(count => count / total) };
  if (calibrationCache.size >= 96) calibrationCache.delete(calibrationCache.keys().next().value);
  calibrationCache.set(seed, value);
  return value;
}

export function targetForRound(calibration, round) {
  if (round <= 4) return calibration.stages[round - 1].difficulty;
  return calibration.stages[3].difficulty + .90 * (round - 4) + .22 * (round - 4) ** 2;
}

function adjustedRoster(players, rule, game, perks) {
  const roster = createEmptyRoster(5, 'strict');
  players.forEach((player, index) => {
    const p = dynastyPlayerProfile(player);
    const boost = rule.id === 'R08' && player.capCost <= 2 ? 3 : 0;
    const fatigue = rule.id === 'R18' && p.usage ? Math.max(0, game - 3) * .6 : 0;
    const attack = rule.id === 'R03' && p.shooter || rule.id === 'R04' && p.big ? 1.2 : 0;
    const defense = rule.id === 'R01' && (p.anchor || p.stopper) ? 1.5 : 0;
    roster[index].pick = { revealed: true, pricePaid: player.capCost, pickId: player.id, player: {
      ...player, ovr: clamp(player.ovr + boost, 45, 99), ratings: {
        ...player.ratings, defense: clamp(player.ratings.defense + defense, 45, 99),
        offense: clamp(player.ratings.offense + attack + boost - fatigue, 45, 99),
        playmaking: clamp(player.ratings.playmaking + (lookupTier(perks, 'extra-pass') && p.glue ? 1 : 0), 45, 99),
      },
    } };
    roster[index].minutes = 48;
  });
  return roster;
}

export function dynastyGame(board, players, boss, state, calibration, env, game) {
  const { rule } = board.schedule;
  const wire = lookupTier(state.perks, 'draft-wire');
  const fit = dynastyFit(players, rule, wire);
  const yourPower = gameStrength(players, fit, boss, rule, state, game);
  const bossPower = targetForRound(calibration, state.round);
  const lhs = adjustedRoster(players, rule, game, state.perks);
  const rhs = adjustedRoster(boss.players, rule, game, []);
  const metricsA = calculateTeamMetrics(lhs, false);
  const metricsB = calculateTeamMetrics(rhs, false);
  const rawRatingEdge = 1.4 * (metricsA.teamOvr - metricsB.teamOvr) +
    .55 * (metricsA.offense - metricsB.offense) + .32 * (metricsA.defense - metricsB.defense);
  const adjustment = ((yourPower - bossPower) * POWER_TO_MARGIN - rawRatingEdge) / 2;
  const randomSeed = env.ranked
    ? createHmac('sha256', env.secret).update(`dynasty:${DYNASTY_VERSION}:${state.seed}:${env.clientId}`).digest('hex')
    : state.seed;
  const result = simulateDynastyMatchGame(
    { id: 'your-five', name: 'Your five', roster: lhs, metrics: metricsA },
    { id: 'opponent', name: boss.stage, roster: rhs, metrics: metricsB }, game, {
      random: createSeededRng(`hoopduel:dynasty:v${DYNASTY_VERSION}:game:${randomSeed}:${state.round}:${game}`),
      variance: rule.id === 'R23' ? 1.09 : state.scheme?.id === 'grit-and-grind' ? .93 : 1,
      scoreOffsetA: adjustment, scoreOffsetB: -adjustment,
    }
  );
  const userWon = result.winnerId === 'your-five';
  const row = [...result.boxScoreB].sort((a,b) => b.pts - a.pts)[0];
  const diagnostic = row?.pts >= 30
    ? `${row.name} scored ${row.pts} with ${row.reb} rebounds on ${row.fgm}-for-${row.fga} shooting.`
    : `Your five shot ${result.boxScoreA.reduce((n,p)=>n+p.tpm,0)}-for-${result.boxScoreA.reduce((n,p)=>n+p.tpa,0)} from three.`;
  const box = rows => rows.map(({ playerId, name, min, pts, reb, ast, stl, blk, fgm, fga, tpm, tpa }) =>
    ({ playerId, name, min, pts, reb, ast, stl, blk, fgm, fga, tpm, tpa, ftm: pts - 2 * fgm - tpm }));
  return { game, userWon, scoreFor: result.scoreA, scoreAgainst: result.scoreB, overtime: result.overtime,
    yourBox: box(result.boxScoreA), theirBox: box(result.boxScoreB), diagnostic,
    keyPlay: result.plays.findLast(play => play.points && play.type === 'clutch')?.text || null,
    predicted: estimateGameWin((yourPower - bossPower) * POWER_TO_MARGIN), fitIssues: fit.issues,
  };
}

export function decideDynastyStop({ games, decisions, wins, losses, target, rule, round }) {
  if (wins >= target || losses >= target) return null;
  const number = games.length;
  const last = games.at(-1);
  if (!last) return null;
  const previouslyAdjusted = decisions.some(entry => ['ambush','pivot','swing'].includes(entry.trigger));
  if (number === 4 && (round >= 4 || rule.id === 'R21') && !decisions.some(entry => entry.trigger === 'counter')) return 'counter';
  if (rule.id !== 'R22') {
    const decisive = losses === target - 1;
    if (decisive && number >= (target === 3 ? 3 : 4) && decisions.filter(entry => entry.trigger === 'clutch').length < 1) return 'clutch';
    const margin = Math.abs(last.scoreFor - last.scoreAgainst);
    if (!previouslyAdjusted && number === 1 && (
      margin >= 14 && !last.userWon || last.theirBox.some(p => p.pts >= 35) ||
      last.fitIssues.some(issue => issue.penalty >= 1.1) && !last.userWon ||
      rule.id === 'R17' && round <= 2
    )) return 'ambush';
    if (!previouslyAdjusted && number === 2 && (
      losses >= 2 || wins === 2 && games.some(game => Math.abs(game.scoreFor - game.scoreAgainst) < 8) ||
      wins === 1 && losses === 1 && games.some(game => Math.abs(game.scoreFor - game.scoreAgainst) >= 8)
    )) return 'pivot';
    if (!previouslyAdjusted && number === 3 && Math.min(wins, losses) > 0) return 'swing';
  }
  return null;
}

export function opponentCounter(adjustment) {
  return ({
    'double-star': { name: 'The skip pass', copy: 'They put their star on the weak side and move the ball out of the double.', penalty: .55 },
    'chase-off-arc': { name: 'Backdoor cuts', copy: 'They cut behind hard closeouts for looks at the rim.', penalty: .50 },
    'crash-glass': { name: 'Early outlets', copy: 'Their guards leak out while your bigs crash.', penalty: .48 },
    'push-pace': { name: 'Set defense', copy: 'They get two players back to take away the break.', penalty: .55 },
    'attack-weak-link': { name: 'Pre-switch', copy: 'They put their best wing in the screening action.', penalty: .48 },
    'stay-course': { name: 'Change of pace', copy: 'They changed the tempo and kept the same lineup.', penalty: .25 },
  })[adjustment || 'stay-course'];
}

export function digestDynastyActions(state) {
  // PostgreSQL JSONB can reorder object keys. Encode each action as an ordered tuple.
  const actions = state.log.map(event => [
    event.type, event.round, event.ids, event.boss, event.scheme, event.trigger,
    event.game, event.choice, event.id, event.tier, event.replace,
  ]);
  return createHash('sha256').update(JSON.stringify([state.version, state.dateKey, state.seed, state.rings,
    state.round, state.totalWins, state.totalLosses, actions])).digest('hex');
}
