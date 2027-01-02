// Final 24, the card draft version: the formula and the daily puzzles.
// Server only. It loads the full player directory and holds the answers, so never import it from src/.
// Design and build steps: docs/final24-tasks.md. Check: node scripts/verify-final24-draft.mjs

import { HISTORICAL_DEFENSES, resolveDefense, resolveFinal24Player } from '../shared/final24Engine.js';
import { COMPILED_SIM_PROFILES_BY_NBA_ID } from '../shared/simProfiles.js';
import { ALL_NBA_DIRECTORY } from '../shared/soloEngine.js';
import { getDailyChallengeNumber } from '../shared/dailyCalendar.js';

export const FINAL24_DRAFT_VERSION = 'f24-draft-v1';
/** First US Eastern day on the new rules. Move it later if the release slips. Never move it once that day has begun. */
export const FINAL24_DRAFT_START = '2027-01-02';
// Tests and local previews can start the new rules on another day. The live site ignores this.
const ACTIVE_START = (!process.env.K_SERVICE && !process.env.RENDER && process.env.FINAL24_DRAFT_START_TEST) || FINAL24_DRAFT_START;
export const isFinal24DraftDay = (dateKey) => dateKey >= ACTIVE_START;
export const FINAL24_DRAFT_CALLS = ['three', 'two'];

const SKILLS = [
  'creation', 'passing', 'ballSecurity', 'rimPressure', 'rimPct', 'gravity', 'catchShoot', 'pullup', 'screenQuality',
  'defensiveRebound', 'perimeterDefense', 'interiorDefense', 'helpDefense', 'switchDefense', 'stealRate', 'screenNavigation',
];
const CURVE = 1.25;
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
const logistic = (x) => 1 / (1 + Math.exp(-x));

// ---------- Players ----------

const directory = new Map(ALL_NBA_DIRECTORY.map((entry) => [entry.id, entry]));
const ratedPlayers = [...COMPILED_SIM_PROFILES_BY_NBA_ID].flatMap(([nbaId, profile]) => {
  const player = resolveFinal24Player(`nba_${nbaId}`);
  if (!player) return [];
  const entry = directory.get(player.id);
  return [{ ...player, season: profile.seasonYear, known: Boolean(entry?.curated) || entry?.ppg >= 10 }];
});

// Every skill becomes the share of rated players with a lower value, 0 to 1.
const sortedSkills = Object.fromEntries(
  SKILLS.map((skill) => [skill, ratedPlayers.map((player) => player.sim[skill] ?? 0).sort((a, b) => a - b)])
);
function percentile(skill, value) {
  const sorted = sortedSkills[skill];
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (sorted[middle] < value) low = middle + 1;
    else high = middle;
  }
  return low / sorted.length;
}
const toPercentiles = (sim) => Object.fromEntries(SKILLS.map((skill) => [skill, percentile(skill, sim[skill] ?? 0)]));

/** The numbers the formula uses for one player, from their skill percentiles. */
export function playerValues(r) {
  return {
    shooting: 0.7 * r.gravity + 0.3 * r.pullup,
    shootingVsDrop: 0.5 * r.gravity + 0.5 * r.pullup,
    playmaking: 0.6 * r.passing + 0.4 * r.creation,
    playmakingVsBlitz: 0.5 * r.passing + 0.2 * r.creation + 0.3 * r.ballSecurity,
    screening: r.screenQuality,
    finishing: 0.55 * r.rimPressure + 0.2 * r.rimPct + 0.25 * r.creation,
    spacing: r.gravity,
    creation: r.creation,
    offense: mean([r.creation, r.passing, r.rimPressure, r.ballSecurity]),
    defense: mean([r.perimeterDefense, r.interiorDefense, r.helpDefense, r.switchDefense, r.defensiveRebound, r.stealRate]),
  };
}

function cardTypes(r) {
  const types = [];
  if (r.gravity >= 0.75 && r.catchShoot >= 0.75) types.push('spacer');
  if (r.creation >= 0.55 && r.passing >= 0.5) types.push('creator');
  if (Math.max(r.perimeterDefense, r.interiorDefense) >= 0.75 || (r.rimPressure >= 0.75 && r.screenQuality >= 0.65)) types.push('defender');
  return types;
}

const playersById = new Map();
for (const player of ratedPlayers) {
  const percentiles = toPercentiles(player.sim);
  playersById.set(player.id, { ...player, types: cardTypes(percentiles), values: playerValues(percentiles) });
}

// Better-known players since 1980: current-era starters and role players, plus All-Stars from any year. No superstars.
const pool = [...playersById.values()].filter((player) =>
  player.known && player.season >= 1980 && player.underdogTier >= 40 && (player.season >= 2012 || player.underdogTier === 40));
const poolOnly = (type) => pool.filter((player) => player.types.length === 1 && player.types[0] === type);
const pools = {
  any: pool,
  spacer: poolOnly('spacer'),
  creator: poolOnly('creator'),
  defender: poolOnly('defender'),
  allRounder: pool.filter((player) => player.types.length > 1),
  locked: pool.filter((player) => player.underdogTier >= 70),
};

const grade = (value) => (value >= 0.67 ? 'High' : value >= 0.34 ? 'Some' : 'Low');
/** Shown on the final screen only. Never send these while a run is still going. */
export function playerGrades({ values }) {
  return { shooting: grade(values.shooting), playmaking: grade(values.playmaking), defense: grade(values.defense) };
}

// ---------- Defenses ----------

const top = (values, count) => [...values].sort((a, b) => b - a).slice(0, count);
const defenses = HISTORICAL_DEFENSES.map(({ id }) => {
  const defense = resolveDefense(id);
  const five = defense.players.map((player) => toPercentiles(player.sim));
  const all = (skill) => five.map((r) => r[skill]);
  const help = mean(all('helpDefense'));
  return {
    id,
    coverage: defense.coverage,
    playerIds: defense.players.map((player) => player.id),
    strength: {
      outside: 0.5 * mean(top(all('perimeterDefense'), 4)) + 0.25 * help + 0.25 * mean(top(all('screenNavigation'), 4)),
      inside: 0.55 * Math.max(...all('interiorDefense')) + 0.25 * mean(all('interiorDefense')) + 0.2 * help,
      overall: mean(['perimeterDefense', 'interiorDefense', 'helpDefense', 'defensiveRebound', 'creation', 'passing', 'rimPressure', 'ballSecurity'].map((skill) => mean(all(skill)))),
    },
  };
});

// ---------- The formula ----------

/**
 * How good one play is, 0 to 1. The set-up player is whichever teammate gives the best result.
 * @param five     five players' values
 * @param shooter  index of who takes the shot
 * @param call     'three' (win) or 'two' (overtime)
 */
export function evaluatePlay(five, shooter, call, { coverage, strength }) {
  const takesShot = five[shooter];
  const spacing = mean(five.filter((_, index) => index !== shooter).map((player) => player.spacing));
  const team = mean(five.map((player) => (player.offense + player.defense) / 2));
  const overtime = 0.2 + 0.65 * logistic(12 * (team - 0.475 - 0.5 * (strength.overall - 0.611)));
  const vsSwitch = coverage === 'switch';
  let best = null;
  five.forEach((setUp, setUpIndex) => {
    if (setUpIndex === shooter) return;
    const screening = Math.max(...five.filter((_, index) => index !== shooter && index !== setUpIndex).map((player) => player.screening));
    const playmaking = coverage === 'blitz' ? setUp.playmakingVsBlitz : setUp.playmaking;
    let result;
    let parts;
    if (call === 'three') {
      const shooting = coverage === 'drop' ? takesShot.shootingVsDrop : takesShot.shooting;
      const weighted = 0.32 * shooting + 0.36 * playmaking + (vsSwitch ? 0.14 : 0.22) * screening + 0.1 * spacing + (vsSwitch ? 0.08 * takesShot.creation : 0);
      const weakest = Math.min(playmaking, spacing, vsSwitch ? 1 : screening);
      const quality = 0.85 * weighted + 0.15 * weakest - 0.35 * (strength.outside - 0.758);
      result = 0.08 + 0.6 * logistic(9 * (quality - 0.656));
      parts = { shooter: shooting, setUp: playmaking, screen: screening, spacing };
    } else {
      const weighted = 0.32 * takesShot.finishing + 0.32 * playmaking + 0.22 * screening + 0.14 * spacing;
      const quality = 0.85 * weighted + 0.15 * Math.min(playmaking, spacing, screening) - 0.35 * (strength.inside - 0.847);
      result = (0.35 + 0.6 * logistic(9 * (quality - 0.55))) * overtime;
      parts = { shooter: takesShot.finishing, setUp: playmaking, screen: screening, spacing, overtime: team };
    }
    if (!best || result > best.result) best = { result, setUpIndex, parts };
  });
  return best;
}

const PART_WEIGHTS = {
  three: { shooter: 0.32, setUp: 0.36, screen: 0.22, spacing: 0.1 },
  two: { shooter: 0.32, setUp: 0.32, screen: 0.22, spacing: 0.14, overtime: 0.45 },
};

/** All 640 plays from the first 12 cards: 64 lineups, 5 shooters, 2 calls. */
function allPlays(puzzle) {
  const plays = [];
  const values = (id) => puzzle.values[id];
  for (const a of puzzle.rounds[0]) for (const b of puzzle.rounds[1]) for (const c of puzzle.rounds[2]) {
    const picks = [a, b, c];
    const five = [...puzzle.locked, ...picks].map(values);
    for (const call of FINAL24_DRAFT_CALLS) for (let shooter = 0; shooter < 5; shooter++) {
      plays.push({ picks, shooter, call, ...evaluatePlay(five, shooter, call, puzzle.defense) });
    }
  }
  return plays;
}

const toScore = (result, low, high) => Math.round(Math.min(1, Math.max(0, (result - low) / (high - low))) ** CURVE * 100);

/** What the server keeps with a puzzle so a play can be scored without working out all 640 again. */
function buildAnswerKey(plays, locked) {
  const results = plays.map((play) => play.result).sort((a, b) => a - b);
  const low = results[0];
  const high = results.at(-1);
  const histogram = Array(20).fill(0);
  for (const result of results) histogram[Math.min(19, Math.floor(toScore(result, low, high) / 5))]++;
  const averages = {};
  for (const call of FINAL24_DRAFT_CALLS) {
    const ofCall = plays.filter((play) => play.call === call);
    averages[call] = Object.fromEntries(Object.keys(PART_WEIGHTS[call]).map((part) => [part, mean(ofCall.map((play) => play.parts[part]))]));
  }
  const best = plays.find((play) => play.result === high);
  return { results, histogram, averages, best: { picks: best.picks, shooterId: [...locked, ...best.picks][best.shooter], call: best.call } };
}

/**
 * Score one play. `picks` are three player ids: the first try's, or the second try's with one changed.
 * Returns the public part (score, beats) and the part that stays on the server until the run is over (review).
 */
export function scorePlay(puzzle, { picks, shooterId, call }) {
  const ids = [...puzzle.locked, ...picks];
  const five = ids.map((id) => puzzle.values[id]);
  const shooter = ids.indexOf(shooterId);
  const played = evaluatePlay(five, shooter, call, puzzle.defense);
  const { results, averages } = puzzle.key;
  const score = (result) => toScore(result, results[0], results.at(-1));
  const own = score(played.result);
  const beats = Math.min(100, Math.round((results.filter((result) => result < played.result - 1e-9).length / (results.length - 1)) * 100));

  let bestShooter = own;
  ids.forEach((_, index) => { bestShooter = Math.max(bestShooter, score(evaluatePlay(five, index, call, puzzle.defense).result)); });
  const otherCall = score(evaluatePlay(five, shooter, call === 'three' ? 'two' : 'three', puzzle.defense).result);
  const effects = Object.entries(PART_WEIGHTS[call]).map(([part, weight]) => [part, weight * (played.parts[part] - averages[call][part])]);
  const [part, effect] = effects.sort((a, b) => (own >= 65 ? b[1] - a[1] : a[1] - b[1]))[0];
  const reason = otherCall - own >= 10 && otherCall >= bestShooter ? { kind: 'call' }
    : bestShooter - own >= 10 ? { kind: 'shooter' }
      : { kind: 'part', part, helped: effect > 0 };
  return { score: own, beats, review: { parts: played.parts, averages: averages[call], setUpId: ids[played.setUpIndex], reason } };
}

// ---------- Daily puzzles ----------

// 15 Drop, 8 Switch and 7 Blitz in every 30 days, spread out so no two Blitz or Switch days touch.
const COVERAGE_CYCLE = 'dsdbdsdbdsdbdsdbdsdbdsdbdsdbds'.split('').map((letter) => ({ d: 'drop', s: 'switch', b: 'blitz' })[letter]);
const LOCKED_PAIRS = [['G', 'F'], ['G', 'C'], ['F', 'C']];
const RECENT_DAYS = 10;
const MAX_TRIES = 2000;

function seededRandom(text) {
  let hash = 2166136261;
  for (const letter of text) hash = Math.imul(hash ^ letter.charCodeAt(0), 16777619);
  return () => {
    hash = (hash + 0x6d2b79f5) | 0;
    let t = Math.imul(hash ^ (hash >>> 15), 1 | hash);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffled(items, random) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function dealPuzzle(random, defense, index, avoid) {
  const used = new Set([...defense.playerIds, ...avoid]);
  const take = (from) => {
    const open = from.filter((player) => !used.has(player.id));
    const player = open[Math.floor(random() * open.length)];
    used.add(player.id);
    return player.id;
  };
  const [first, second] = LOCKED_PAIRS[index % 3];
  const locked = [
    take(pools.locked.filter((player) => player.posGroup === first && player.flaws.length)),
    take(pools.locked.filter((player) => player.posGroup === second)),
  ];
  const wildRound = Math.floor(random() * 3);
  const rounds = [0, 1, 2].map((round) => shuffled(
    [pools.spacer, pools.creator, pools.defender, round === wildRound ? pools.allRounder : pools.any].map(take), random));
  const pack = shuffled([pools.spacer, pools.defender, pools.creator].map(take), random);
  const values = Object.fromEntries([...locked, ...rounds.flat(), ...pack].map((id) => [id, playersById.get(id).values]));
  return { locked, rounds, pack, values, defense: { id: defense.id, coverage: defense.coverage, strength: defense.strength } };
}

/** A fair puzzle has a close 3-or-2 decision, both calls in play, and no card every good lineup needs. */
function isFair(plays, wantedCall) {
  const lineups = [];
  for (let i = 0; i < plays.length; i += 10) {
    const best = (from) => Math.max(...plays.slice(from, from + 5).map((play) => play.result));
    lineups.push({ picks: plays[i].picks, three: best(i), two: best(i + 5) });
  }
  const bestThree = Math.max(...lineups.map((lineup) => lineup.three));
  const bestTwo = Math.max(...lineups.map((lineup) => lineup.two));
  if (Math.abs(bestThree - bestTwo) > 0.06) return false;
  if (wantedCall && (bestThree > bestTwo ? 'three' : 'two') !== wantedCall) return false;
  const threeShare = lineups.filter((lineup) => lineup.three > lineup.two).length / lineups.length;
  if (threeShare < 0.25 || threeShare > 0.75) return false;
  const leaders = lineups.sort((a, b) => Math.max(b.three, b.two) - Math.max(a.three, a.two)).slice(0, 8);
  return [0, 1, 2].every((round) => leaders.some((lineup) => lineup.picks[round] !== leaders[0].picks[round]));
}

function findPuzzle(seed, defense, index, { avoid = [], wantedCall = null } = {}) {
  const random = seededRandom(seed);
  for (let tries = 1; tries <= MAX_TRIES; tries++) {
    const puzzle = dealPuzzle(random, defense, index, avoid);
    const plays = allPlays(puzzle);
    if (isFair(plays, wantedCall)) return { ...puzzle, version: FINAL24_DRAFT_VERSION, key: buildAnswerKey(plays, puzzle.locked), tries };
  }
  throw new Error(`No fair Final 24 puzzle found for ${seed}.`);
}

const byCoverage = (coverage) => shuffled(defenses.filter((defense) => defense.coverage === coverage), seededRandom(`${FINAL24_DRAFT_VERSION}:${coverage}`));
const defenseOrder = { drop: byCoverage('drop'), switch: byCoverage('switch'), blitz: byCoverage('blitz') };
function defenseForDay(index) {
  const coverage = COVERAGE_CYCLE[index % 30];
  const perCycle = COVERAGE_CYCLE.filter((item) => item === coverage).length;
  const before = COVERAGE_CYCLE.slice(0, index % 30).filter((item) => item === coverage).length;
  const order = defenseOrder[coverage];
  return order[(Math.floor(index / 30) * perCycle + before) % order.length];
}
// Five days of each best call in every ten, in an order nobody can predict from the date.
function wantedCallForDay(index) {
  const block = Math.floor(index / 10);
  return shuffled(Array.from({ length: 10 }, (_, i) => FINAL24_DRAFT_CALLS[i % 2]), seededRandom(`${FINAL24_DRAFT_VERSION}:calls:${block}`))[index % 10];
}

const dayIndex = (dateKey) => Math.round((Date.parse(dateKey) - Date.parse(ACTIVE_START)) / 86400000);
const dailyChain = [];

/**
 * The daily for a US Eastern date. Days are worked out in order so cards don't come back within a week.
 * Save the result the first time a day is needed and use the saved copy afterwards: player data updates
 * would otherwise change a puzzle people are playing.
 */
export function buildDailyPuzzle(dateKey) {
  const index = dayIndex(dateKey);
  if (!(index >= 0)) throw new Error(`${dateKey} is before the new Final 24 starts.`);
  while (dailyChain.length <= index) {
    const day = dailyChain.length;
    const avoid = dailyChain.slice(-(RECENT_DAYS - 1)).flatMap((puzzle) => Object.keys(puzzle.values));
    dailyChain.push(findPuzzle(`${FINAL24_DRAFT_VERSION}:${day}`, defenseForDay(day), day, { avoid, wantedCall: wantedCallForDay(day) }));
  }
  return { ...dailyChain[index], dateKey, challengeNumber: getDailyChallengeNumber(dateKey) };
}

export function buildPracticePuzzle(seed) {
  const random = seededRandom(`practice:${seed}`);
  const coverage = COVERAGE_CYCLE[Math.floor(random() * 30)];
  const options = defenseOrder[coverage];
  return { ...findPuzzle(`practice:${seed}`, options[Math.floor(random() * options.length)], Math.floor(random() * 3)), dateKey: null, challengeNumber: null };
}

const POSITION_WORDS = { G: 'Guard', F: 'Forward', C: 'Center' };

/** "Forward-Center" for big men listed at both spots, so a true wing and a big don't read the same. Display only. */
function positionLabel(player) {
  const main = player.posGroup;
  const other = main === 'F' ? 'C' : main === 'C' ? 'F' : null;
  const both = other && String(directory.get(player.id)?.pos || '').split('-').includes(other);
  return both ? `${POSITION_WORDS[main]}-${POSITION_WORDS[other]}` : POSITION_WORDS[main];
}

export function heightLabel(heightIn) {
  const inches = Math.round(heightIn);
  return `${Math.floor(inches / 12)}'${inches % 12}"`;
}

/** What a card may show while a run is still going. */
export function publicCard(id) {
  const player = playersById.get(id);
  return {
    id: player.id,
    name: player.displayName || player.name,
    position: positionLabel(player),
    height: heightLabel(player.sim.heightIn),
    season: `${player.season - 1}–${String(player.season).slice(-2)}`,
  };
}
