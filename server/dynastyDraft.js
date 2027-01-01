import { getPlayerArchetype, getPlayerBallProfile } from '../shared/gameEngine.js';
import { BOSS_ARCHETYPES, DYNASTY_PERKS, DYNASTY_SCHEMES, seededShuffleV2 } from '../shared/dynastyEngine.js';
import { canCompleteDynastyRoster, dynastyIdentity, DYNASTY_POSITIONS, pureCentre } from '../shared/dynastyLineup.js';
import { isOnBall } from '../shared/dynastyStarTiers.js';
import { COACHES_V3, cardForRules, EVOLUTION_PAIRS, HAND_HIM_THE_KEYS_CARD, isKeysEligibleId, OPPONENT_STYLE_LABELS, SYSTEMS_V3, usesStrategyRules } from '../shared/dynastyV3Catalog.js';
import { classifyDynastyProfile } from '../shared/dynastyV3Profile.js';
import { dynastyOpponentMetrics } from './dynastyBreakdown.js';
import { DYNASTY_CATALOG, DYNASTY_CATALOG_BY_ID } from './dynastyChapters.js';
import { BOSS_IDS, dynastyRandom, getDynastySchedule } from './dynastyVariety.js';

const marketPerks = [
  ['second-side', 'Second Side', 'Secondary creators punish help defense.'],
  ['screen-navigation', 'Screen Navigation', 'Wing stoppers fight through screens.'],
  ['transition-wall', 'Transition Wall', 'Speed and length get back on defense.'],
  ['extra-pass', 'Extra Pass', 'Low-usage teammates keep the ball moving.'],
  ['corner-gravity', 'Corner Gravity', 'Three shooters create wider driving lanes.'],
  ['rim-runway', 'Rim Runway', 'A rim anchor and a creator open the roll.'],
  ['road-tested', 'Road Tested', 'Veteran lineups steady road and elimination games.'],
];
export const PERKS_V22 = [
  ...DYNASTY_PERKS.map(p => ({ id: p.id, name: p.name, desc: ({
    'cap-spike': 'Gain $2 cap room when drafted.',
    'five-out-pace': 'Four shooters pull defenders out of the paint.',
    'twin-towers-tax': 'Two frontcourt players control the glass.',
    'ball-movement-clinic': 'Shared creation softens usage clashes.',
    'wing-switch-army': 'Two wing defenders stunt at scorers.',
    'dynasty-core': 'Returning players build chemistry faster.',
    'clutch-dna': 'Closers get a late-series lift.',
    'draft-wire': 'Open another market slot and soften positional penalties.',
    'playoff-whistle': 'Interior pressure gets to the line.',
  })[p.id] })),
  ...marketPerks.map(([id, name, desc]) => ({ id, name, desc })),
];
export const SCHEMES_V22 = DYNASTY_SCHEMES.map(({ id, name }) => ({
  id, name, desc: ({
    'seven-seconds': 'Trade half-court defense for quicker attacks.',
    'grit-and-grind': 'Protect the rim and slow the game down.',
    'switch-iso': 'Switch more often and trust a lead scorer.',
  })[id],
}));
const ARCHETYPES = new Map(BOSS_ARCHETYPES.map(a => [a.id, a]));
const PERK_LOOKUP = new Map(PERKS_V22.map(p => [p.id, p]));
const PANTHEON = DYNASTY_CATALOG.filter(p => p.pantheon);
const BASE_POOL = DYNASTY_CATALOG.filter(p => !p.trap);
const boardCache = new Map();
const profileCache = new Map();

export function dynastyPlayerProfile(player) {
  if (profileCache.has(player.id)) return profileCache.get(player.id);
  const f = classifyDynastyProfile(player);
  const old = f.year <= 2005;
  const specialist = player.ovr <= 84 && (f.shooter || f.stopper || f.anchor || f.creator);
  const weakdefense = (player.ratings?.defense ?? 76) < 80;
  const forwardhub = f.creator && ['SF', 'PF'].includes(f.pos);
  const role = f.anchor && f.shooter ? 'Stretch rim anchor'
    : f.anchor ? 'Rim anchor'
      : f.floorGeneral ? 'Floor general'
        : f.shortRollBig ? 'Playmaking big'
          : f.stopper && f.shooter ? '3-and-D wing'
            : f.stopper ? 'Wing stopper'
              : f.shooter ? 'Floor spacer'
                : f.glass ? 'Rebounder'
                  : 'Shot creator';
  const result = {
    ...f,
    old,
    modern: !old,
    noanchor: !f.anchor,
    noplaymaker: !f.creator,
    scorer: (player.ratings?.offense ?? 80) >= 87,
    specialist,
    weakdefense,
    forwardhub,
    role,
    era: Math.floor((f.year - 1) / 10),
  };
  profileCache.set(player.id, result);
  return result;
}

function weightedOrder(players, rng, weight) {
  return players.map(p => [p, -Math.log(Math.max(rng(), 1e-9)) / weight(p)]).sort((a, b) => a[1] - b[1]).map(([p]) => p);
}

function themeAffinity(player, board) {
  const profile = dynastyPlayerProfile(player);
  return board.themes.some(theme => profile[theme]) ? board.on : board.off;
}

function chooseDistinct(choices, excluded) {
  const picked = Array(choices.length);
  const order = [...choices.keys()].sort((a, b) => choices[a].length - choices[b].length);
  function fill(index) {
    if (index === order.length) return true;
    const slot = order[index];
    for (const p of choices[slot]) {
      const key = dynastyIdentity(p);
      if (excluded.has(key)) continue;
      excluded.add(key);
      picked[slot] = p;
      if (fill(index + 1)) return true;
      excluded.delete(key);
    }
    return false;
  }
  return fill(0) ? picked : null;
}

function generateBoard(schedule, seed, strategy) {
  const { board, rule } = schedule;
  const eligible = BASE_POOL.filter(p => !rule.noPureCentre || !pureCentre(p));
  const rng = dynastyRandom(seed, 'pantheon-count');
  const premiums = rng() < .42 ? 2 : 1;
  const premiumPlayers = weightedOrder(PANTHEON.filter(p => !rule.noPureCentre || !pureCentre(p)), rng, p => themeAffinity(p, board));
  const premiumBySlot = new Map();
  const excluded = new Set();
  for (const p of premiumPlayers) {
    const position = [p.primaryPos, ...p.eligiblePos].find(pos => !premiumBySlot.has(pos));
    if (!position) continue;
    premiumBySlot.set(position, p);
    excluded.add(dynastyIdentity(p));
    if (premiumBySlot.size === premiums) break;
  }
  const rows = [];
  // Lower rows depend most on position specialists, so reserve those cards first.
  const targets = strategy ? { 1: 76, 2: 78, 3: 82, 4: 87, 5: 91 } : { 1: 77, 2: 80, 3: 84, 4: 89, 5: 94 };
  for (let price = 1; price <= 5; price++) {
    const target = targets[price];
    const cols = DYNASTY_POSITIONS.filter(pos => price !== 5 || !premiumBySlot.has(pos));
    let selected = null;
    let rowTarget;
    for (const center of seededShuffleV2([target - 1, target, target + 1], dynastyRandom(seed, `row-band-${price}`))
      .concat([target - 2, target + 2])) {
      const band = eligible.filter(p => !p.pantheon && Math.abs(p.ovr - center) <= 1 &&
        !excluded.has(dynastyIdentity(p)));
      const candidates = cols.map(pos => weightedOrder(band.filter(p => p.primaryPos === pos || p.eligiblePos.includes(pos)),
        dynastyRandom(seed, `row-${price}-${pos}-${center}`), p => themeAffinity(p, board) *
          (p.primaryPos === pos ? 1.8 : .85) * (p.seasonLabel ? 1.25 : 1) *
          // A $2 player should do one thing well.
          (strategy && price === 2 && dynastyPlayerProfile(p).publicTraits.length ? 3 : 1)));
      selected = chooseDistinct(candidates, excluded);
      if (selected) { rowTarget = center; break; }
    }
    if (!selected) throw new Error(`No legal ${board.id}/${rule.id} bracket at $${price}`);
    const picks = new Map(cols.map((pos, index) => [pos, selected[index]]));
    const players = DYNASTY_POSITIONS.map(pos => {
      const premium = price === 5 ? premiumBySlot.get(pos) : null;
      return { ...(premium || picks.get(pos)), capCost: premium ? 6 : price, boardPos: pos };
    });
    rows.unshift({ cost: price, target: rowTarget, players });
  }
  const flat = rows.flatMap(row => row.players);
  if (!canCompleteDynastyRoster([], flat, rule, rule.budget)) throw new Error('Generated board has no legal opening lineup');
  return { schedule, rows, players: flat, seed, strategy };
}

// A daily's seed is its date, so the date alone decides which rules its board follows.
export function getDynastyV22Board(mode, seed, strategy = usesStrategyRules(mode === 'random' ? 'random' : 'daily', seed)) {
  const boardSeed = `${mode === 'random' ? 'random' : 'daily'}:${seed}`;
  const key = `${boardSeed}:${strategy}`;
  if (boardCache.has(key)) return boardCache.get(key);
  const value = generateBoard(getDynastySchedule(mode, seed), boardSeed, strategy);
  if (boardCache.size >= 192) boardCache.delete(boardCache.keys().next().value);
  boardCache.set(key, value);
  return value;
}

export function publicDynastyPlayer(player, slot) {
  const fit = dynastyPlayerProfile(player);
  const { id, basePlayerKey, name, nbaId, seasonLabel, team, teamName, teamColor, secondaryColor, jersey, primaryPos, eligiblePos } = player;
  return {
    id, basePlayerKey, name, nbaId, seasonLabel, team, teamName, teamColor, secondaryColor, jersey, primaryPos, eligiblePos,
    capCost: player.capCost ?? 0, ...(player.draftCost ? { draftCost: player.draftCost } : {}), boardPos: player.boardPos, slot,
    era: Number.isFinite(fit.era) ? `${fit.era * 10}s` : '',
    traits: fit.publicTraits || [],
    publicCreation: fit.publicCreation ?? 0,
    publicDefense: fit.publicDefense ?? 0,
    keysEligible: isKeysEligibleId(id),
    statLine: { points: player.stats?.ppg ?? null, rebounds: player.stats?.rpg ?? null, assists: player.stats?.apg ?? null,
      // Real season numbers only. Most cards don't have them, and an estimate must not look like a stat.
      usage: player.stats?.usage ?? null, threesAttempted: player.stats?.threesAttempted ?? null },
  };
}

export const stageForRound = round => ['First Round', 'Conference Semis', 'Conference Finals', 'NBA Finals'][round - 1] || `Title Defense #${round - 4}`;

function archetypeWeights(p, id) {
  const f = dynastyPlayerProfile(p);
  return ({
    'paint-bruisers': f.big && (f.anchor || f.glass), 'splash-dynasty': f.shooter,
    'iso-superteam': f.usage || f.closer, 'lockdown-factory': f.stopper || f.anchor,
    'small-ball-chaos': f.creator || f.wing && f.shooter,
  })[id] ? 7.2 : 1;
}

export function buildV22Opponent(board, seed, round, extraExcluded = [], variant = 0) {
  const { schedule } = board;
  const rng = dynastyRandom(seed, `opponent-${round}${variant ? `-v${variant}` : ''}`);
  const possible = BOSS_IDS.filter(id => !schedule.rule.forbidArchetypes.includes(id));
  const arch = round === 4 ? schedule.finals.archetypeId : round > 4 ?
    possible[(possible.indexOf(schedule.finals.archetypeId) + round - 4) % possible.length]
    : seededShuffleV2(possible, dynastyRandom(seed, 'act-one-archetypes'))[round - 1];
  const archData = ARCHETYPES.get(arch);
  const band = round === 1 ? [80, 87] : round === 2 ? [83, 91] : round === 3 ? [85, 94] :
    [88 + Math.min(4, Math.floor((round - 4) / 2)), 99];
  const excluded = new Set([...board.players, ...extraExcluded].map(dynastyIdentity));
  const choices = DYNASTY_POSITIONS.map(pos => weightedOrder(BASE_POOL.filter(p =>
    p.ovr >= band[0] && p.ovr <= band[1] && p.eligiblePos.includes(pos) && !excluded.has(dynastyIdentity(p))),
  rng, p => archetypeWeights(p, arch) * (p.primaryPos === pos ? 2 : .7)));
  const players = chooseDistinct(choices, excluded);
  if (!players) throw new Error('No legal opponent roster');
  const signature = round >= 4 ? (round === 4 ? schedule.finals.signature :
    V22_FINALE[(V22_FINALE.findIndex(s => s.id === schedule.finals.signature.id) + round - 4) % 6]) : null;
  return { players, arch, name: archData.name, stage: stageForRound(round), strength: archData.strength, weakness: archData.weakness, signature };
}
import { FINALS_SIGNATURES as V22_FINALE } from './dynastyVariety.js';

// Team OVR each v3 opponent is built toward. Without a target the same round could draw an
// 82 or an 88, and the soft draws were where easy sweeps came from.
const V3_OPPONENT_OVR = [87.5, 90.5, 92.5, 95];
const V3_OPPONENT_DRAWS = 10;
// Strategy rules: opponents come down with the boards and avoid starting two ball-dominant stars.
const STRATEGY_OPPONENT_OVR = [84.5, 87.5, 90, 92.5];
const STRATEGY_OPPONENT_DRAWS = 30;
const EXTRA_ON_BALL_GAP = 3;
const opponentCache = new Map();

export function buildV3Opponent(board, seed, round, extraExcluded = []) {
  const { strategy } = board;
  const key = `${strategy}:${seed}:${round}:${extraExcluded.map(dynastyIdentity).sort().join(',')}`;
  let variant = opponentCache.get(key);
  if (variant === undefined) {
    const targets = strategy ? STRATEGY_OPPONENT_OVR : V3_OPPONENT_OVR;
    const target = targets[round - 1] ?? Math.min(targets[3] + 2.5, targets[3] + (round - 4) * 0.5);
    const draws = strategy ? STRATEGY_OPPONENT_DRAWS : V3_OPPONENT_DRAWS;
    let bestGap = Infinity;
    for (let v = 0; v < draws && bestGap > 0.3; v++) {
      const { players } = buildV22Opponent(board, seed, round, extraExcluded, v);
      const gap = Math.abs(dynastyOpponentMetrics(players, strategy).teamOvr - target)
        + (strategy ? EXTRA_ON_BALL_GAP * Math.max(0, players.filter(isOnBall).length - 1) : 0);
      if (gap < bestGap) { bestGap = gap; variant = v; }
    }
    if (opponentCache.size >= 2048) opponentCache.delete(opponentCache.keys().next().value);
    opponentCache.set(key, variant);
  }
  return buildV22Opponent(board, seed, round, extraExcluded, variant);
}

export function publicV22Opponent(boss) {
  return {
    name: boss.stage,
    stage: boss.stage,
    styleLabel: OPPONENT_STYLE_LABELS[boss.arch] || 'Balanced Five',
    signature: boss.signature,
    strength: boss.strength,
    weakness: boss.weakness,
    squad: boss.players.map((p, i) => publicDynastyPlayer(p, DYNASTY_POSITIONS[i])),
  };
}

export function buildV3BracketPreview(board, seed, startRound, extraExcluded = []) {
  return [startRound + 1, startRound + 2].map(r => {
    const opp = buildV3Opponent(board, seed, r, extraExcluded);
    const stars = [...opp.players].sort((a, b) => (b.stats?.ppg ?? 0) - (a.stats?.ppg ?? 0)).slice(0, 2);
    return {
      round: r,
      stage: opp.stage,
      styleLabel: OPPONENT_STYLE_LABELS[opp.arch] || 'Balanced Five',
      keyPlayers: stars.map(p => ({ id: p.id, name: p.name, seasonLabel: p.seasonLabel })),
      signature: opp.signature ? { id: opp.signature.id, name: opp.signature.name } : null,
    };
  });
}

const FA_NEEDS = [
  ['3&D Wing', f => f.wing && f.stopper && f.shooter],
  ['Rim Protector', f => f.anchor],
  ['POA Stopper', f => f.stopper && f.height <= 80],
  ['Stretch Big', f => f.big && f.shooter],
  ['Floor General', f => f.floorGeneral || (f.guard && f.creator)],
  ['Microwave 6th Man', f => !f.big && f.ppg >= 14 && f.ppg < 22],
];

// Strategy rules: each free agent fills a different need at $1 to $3. About one market in seven has one $4 player.
function specialistFreeAgents(eligible, unseen, blocked, rng, count, market) {
  const withFour = rng() < 0.15;
  const used = new Set(blocked);
  const out = [];
  for (const [need, fits] of seededShuffleV2(FA_NEEDS, rng)) {
    if (out.length === count) break;
    const [low, high] = withFour && !out.length ? [85, 88] : [76, 84];
    for (const source of [unseen, eligible]) {
      const pool = source.filter(p => p.ovr >= low && p.ovr <= high && !used.has(dynastyIdentity(p)) && fits(dynastyPlayerProfile(p)));
      if (!pool.length) continue;
      const pick = weightedOrder(pool, rng, p => (p.ovr >= 81 ? 2 : 1) * (market.themes.some(t => dynastyPlayerProfile(p)[t]) ? 1.5 : 1))[0];
      used.add(dynastyIdentity(pick));
      out.push({ id: pick.id, capCost: pick.ovr >= 85 ? 4 : pick.ovr >= 81 ? 3 : pick.ovr >= 78 ? 2 : 1, need });
      break;
    }
  }
  return out;
}

export function v3LockerOffers(board, seed, nextRound, { recruited = [], evolvedKeys = [], seen = [], activeCoach = null, activeSystems = [], activeLineup = [], boss = null, keysOfferedAlready = false } = {}) {
  const { schedule } = board;
  const rng = dynastyRandom(seed, `v3-locker-${nextRound}`);
  const hasSpurs = activeSystems.includes('spurs-motion');
  const eligibleKeysPlayers = activeLineup.filter(p => isKeysEligibleId(p.id) && !evolvedKeys.includes(dynastyIdentity(p)));
  const rollKeys = !keysOfferedAlready && nextRound <= 3 && eligibleKeysPlayers.length > 0 && !hasSpurs && rng() < 0.36;

  // Build 3-card Coach/System offer (never flat +OVR, zero contradictions!)
  const availableCoaches = COACHES_V3.filter(c => c.id !== activeCoach);
  const availableSystems = SYSTEMS_V3.filter(s => !activeSystems.includes(s.id) && !(rollKeys && s.id === 'spurs-motion'));
  const offers = [];
  if (rollKeys) offers.push({ ...HAND_HIM_THE_KEYS_CARD });
  // Ensure at least 1 Head Coach if none held yet
  if (!activeCoach && availableCoaches.length) {
    offers.push({ ...seededShuffleV2(availableCoaches, rng)[0] });
  }
  const restPool = seededShuffleV2([
    ...availableCoaches.filter(c => !offers.some(o => o.id === c.id)),
    ...availableSystems.filter(s => !offers.some(o => o.id === s.id)),
  ], rng);
  for (const card of restPool) {
    if (offers.length >= 3) break;
    offers.push({ ...card });
  }

  // Fresh Free Agents (3 standard, 4 under R10) excluding board, recruited, evolved, and next opponent
  const blocked = new Set([...board.players.map(dynastyIdentity), ...recruited.map(dynastyIdentity), ...evolvedKeys, ...(boss?.players || []).map(dynastyIdentity)]);
  const eligible = BASE_POOL.filter(p => !blocked.has(dynastyIdentity(p)) && (!schedule.rule.noPureCentre || !pureCentre(p)));
  const unseen = eligible.filter(p => !seen.includes(dynastyIdentity(p)));
  const fresh = unseen.filter(p => p.ovr >= (nextRound >= 5 ? 88 : 83) && p.ovr <= (nextRound >= 5 ? 97 : 92));
  const count = schedule.rule.offerCount || 3;
  const rolePools = [
    fresh.filter(p => dynastyPlayerProfile(p).guard),
    fresh.filter(p => dynastyPlayerProfile(p).wing),
    fresh.filter(p => dynastyPlayerProfile(p).big),
    fresh,
  ].slice(0, count);
  const options = rolePools.map(pool => weightedOrder(pool, rng, p => schedule.market.themes.some(t => dynastyPlayerProfile(p)[t]) ? 2.2 : 1));
  const reserve = eligible.filter(p => p.ovr >= 80).sort((a, b) => b.ovr - a.ovr);
  const selected = chooseDistinct(options, blocked) ||
    chooseDistinct(options.map(pool => pool.concat(fresh, reserve)), blocked);
  const freeAgents = board.strategy ? specialistFreeAgents(eligible, unseen, blocked, rng, count, schedule.market) : (selected || []).map(p => ({
    id: p.id,
    capCost: p.pantheon ? 6 : p.ovr >= 91 ? 5 : p.ovr >= 86 ? 4 : p.ovr >= 82 ? 3 : 2,
  }));
  return {
    cardOffers: offers.map(card => cardForRules(card, board.strategy)),
    keysOffered: rollKeys,
    eligibleKeysIds: rollKeys ? eligibleKeysPlayers.map(p => p.id) : [],
    // Players whose prime season runs the offense when this one doesn't: say so before the gamble.
    keysLeadIds: rollKeys && board.strategy ? eligibleKeysPlayers.filter(p => !isOnBall(p) && isOnBall(findDynastyPlayer(EVOLUTION_PAIRS[p.id]))).map(p => p.id) : [],
    freeAgents,
    cardPicked: false,
    faPicked: false,
  };
}

export function v22Offers(board, seed, round, recruited, seen, perks, scheme, boss, cap = 15) {
  const { schedule } = board;
  const rng = dynastyRandom(seed, `market-${round}`);
  const held = new Map(perks.map(item => [item.id, item.tier]));
  const active = schedule.perks.map(id => PERK_LOOKUP.get(id)).filter(p => !(p.id === 'cap-spike' && cap >= 24));
  const upgrades = active.filter(p => held.get(p.id) === 1);
  const offerPerks = seededShuffleV2(active.filter(p => held.get(p.id) !== 2), rng).slice(0, 2);
  if (round >= 5 && upgrades.length && !offerPerks.some(p => held.has(p.id))) offerPerks[0] = upgrades[Math.floor(rng() * upgrades.length)];
  const schemeOffer = seededShuffleV2(SCHEMES_V22.filter(p => scheme?.id !== p.id || scheme.tier === 1), rng)[0];
  const perkOffers = [...new Map(offerPerks.map(p => [p.id, p])).values(), schemeOffer].map(p => ({
    ...p, kind: p === schemeOffer ? 'scheme' : 'perk',
    tier: (held.has(p.id) || scheme?.id === p.id || schedule.rule.tierTwo || schedule.spotlight.includes(p.id)) ? 2 : 1,
  }));
  const blocked = new Set([...board.players, ...recruited, ...boss.players].map(dynastyIdentity));
  const eligible = BASE_POOL.filter(p => !blocked.has(dynastyIdentity(p)) && (!schedule.rule.noPureCentre || !pureCentre(p)));
  const unseen = eligible.filter(p => !seen.includes(dynastyIdentity(p)));
  const fresh = unseen.filter(p => p.ovr >= (round >= 5 ? 91 : 86) && p.ovr <= (round >= 5 ? 98 : 93));
  const count = Math.min(4, Math.max(schedule.rule.offerCount || 3, held.has('draft-wire') ? 4 : 3));
  const counters = { 'paint-bruisers':'shooter', 'splash-dynasty':'stopper', 'iso-superteam':'stopper',
    'lockdown-factory':'creator', 'small-ball-chaos':'glass' };
  const rolePools = [fresh.filter(p => dynastyPlayerProfile(p).guard), fresh.filter(p => dynastyPlayerProfile(p).wing),
    fresh.filter(p => dynastyPlayerProfile(p).big), fresh].slice(0, count);
  const options = rolePools.map((pool, i) => weightedOrder(pool, rng, p => {
    const f = dynastyPlayerProfile(p);
    return (schedule.market.themes.some(theme => f[theme]) ? 2.5 : 1) *
      (f[counters[boss.arch]] ? (i === 1 ? 6 : 2) : .8);
  }));
  const rankedReserve = unseen.filter(p => p.ovr >= 83).sort((a, b) => b.ovr - a.ovr);
  const reserve = eligible.filter(p => p.ovr >= 83).sort((a, b) => b.ovr - a.ovr);
  const selected = chooseDistinct(options, blocked) ||
    chooseDistinct(options.map(pool => pool.concat(fresh, rankedReserve, reserve)), blocked);
  const freeAgents = (selected || []).map(p => ({ id: p.id, capCost: round >= 5 || p.ovr >= 91 ? 5 : 4 }));
  if (freeAgents.length !== count) throw new Error('Free agent market empty');
  return { perkOffers, freeAgents, perkPicked: false, faPicked: false };
}

export function findDynastyPlayer(id) {
  return DYNASTY_CATALOG_BY_ID.get(id);
}
