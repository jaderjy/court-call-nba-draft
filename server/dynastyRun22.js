import { randomBytes, createHmac } from 'node:crypto';
import { dynastyIdentity, dynastyRosterAllowed, slotDynastyPlayers } from '../shared/dynastyLineup.js';
import { buildV22Opponent, findDynastyPlayer, getDynastyV22Board, PERKS_V22, publicDynastyPlayer,
  publicV22Opponent, SCHEMES_V22, stageForRound, v22Offers } from './dynastyDraft.js';
import { ADJUSTMENTS, calibrateDynasty, CLUTCH_OPTIONS, decideDynastyStop, digestDynastyActions, dynastyFit,
  dynastyGame, estimateSeriesWin, opponentCounter, powerForMatchup } from './dynastySimulation.js';
import { DYNASTY_VERSION, getDynastySchedule, parseDynastyDate } from './dynastyVariety.js';

export const RUN_VERSION = 22;
export const V22_ACTIONS = ['start','sync','submit-lineup','choose-coaching','offseason-select','finish'];
const practice = new Map();
const practiceTTL = 36 * 60 * 60_000;
const MAX_PRACTICES = 512;

export function newDynastyV22Attempt({ mode, seed, dateKey, clientId }) {
  const schedule = getDynastySchedule(mode, seed);
  const secret = process.env.DYNASTY_DAILY_SECRET || randomBytes(32);
  return {
    version: RUN_VERSION, engineVersion: DYNASTY_VERSION, mode, seed, dateKey, revision: 0,
    rngKey: mode === 'daily' ? createHmac('sha256', secret).update(`dynasty-v22:${dateKey}:${clientId}:${randomBytes(16).toString('hex')}`).digest('hex') : null,
    status: 'build', cap: schedule.rule.budget, round: 1, rings: 0, momentum: 0, continuity: {},
    perks: [], scheme: null, recruited: [], seen: [], lastLineupIds: [], bossIds: null, series: null,
    roundResults: [], log: [], receipt: null, totalWins: 0, totalLosses: 0,
  };
}

export function updatePracticeV22(key, start, update, now = Date.now()) {
  const prior = practice.get(key);
  const current = prior && prior.updatedAt + practiceTTL >= now ? prior.state : null;
  const state = current ? structuredClone(current) : start;
  const result = update(state);
  if (state && result && !result.stale) {
    if (!prior && practice.size >= MAX_PRACTICES) practice.delete(practice.keys().next().value);
    practice.delete(key);
    practice.set(key, { updatedAt: now, state });
  }
  return result;
}

function getBoard(state) {
  return getDynastyV22Board(state.mode === 'random' ? 'random' : 'daily', state.seed);
}

function getRecruit(item) {
  return { ...findDynastyPlayer(item.id), capCost: item.capCost };
}

function getBoss(state, board) {
  const boss = buildV22Opponent(board, board.seed, state.round, state.recruited.map(getRecruit));
  if (state.bossIds) boss.players = state.bossIds.map(findDynastyPlayer);
  return boss;
}

function rosterForIds(state, board, ids) {
  if (!Array.isArray(ids) || ids.length !== 5 || ids.some(id => typeof id !== 'string') || new Set(ids).size !== 5) return null;
  const allowed = new Map([...board.players, ...state.recruited.map(getRecruit)].map(p => [p.id, p]));
  const players = ids.map(id => allowed.get(id));
  const wire = state.perks.find(p => p.id === 'draft-wire')?.tier || 0;
  if (players.some(p => !p) || !dynastyRosterAllowed(players, board.schedule.rule, state.cap, wire)) return null;
  return slotDynastyPlayers(players, board.schedule.rule, wire).map(slot => slot.player);
}

function applyFinishedSeries(state, board, boss) {
  const series = state.series;
  const won = series.wins >= series.target;
  const { rule } = board.schedule;
  state.totalWins += series.games.filter(game => game.userWon).length;
  state.totalLosses += series.games.filter(game => !game.userWon).length + series.headStart;
  state.roundResults.push({ round: state.round, stage: boss.stage,
    wins: series.wins, losses: series.losses, won, games: series.games, decisions: series.decisions });
  if (!won) {
    state.status = 'complete';
    state.receipt = digestDynastyActions(state);
    return;
  }
  if (state.round >= 4) state.rings++;
  const reward = state.round <= 3 ? 2 : 1;
  const cap = state.cap + Math.max(0, reward - Number(Boolean(rule.smallerRaise)));
  if (cap > 25 || state.cap === 25) state.momentum = Math.min(1.5, state.momentum + .5);
  state.cap = Math.min(25, cap);
  const previous = state.continuity;
  const limit = state.perks.some(p => p.id === 'dynasty-core' && p.tier === 2) ? 4 : 3;
  state.continuity = Object.fromEntries(state.lastLineupIds.map(id => {
    const player = findDynastyPlayer(id);
    return [dynastyIdentity(player), Math.min(limit, (previous[dynastyIdentity(player)] || 0) + (rule.continuity || 1))];
  }));
  state.status = state.round === 4 ? 'champion' : 'offseason';
  const next = state.round + 1;
  const nextBoss = buildV22Opponent(board, board.seed, next, state.recruited.map(getRecruit));
  state.offseason = v22Offers(board, board.seed, next, state.recruited.map(getRecruit), state.seen, state.perks, state.scheme, nextBoss, state.cap);
  state.offseason.bossIds = nextBoss.players.map(p => p.id);
  state.seen.push(...state.offseason.freeAgents.map(p => dynastyIdentity(findDynastyPlayer(p.id))));
}

function playUntilBreak(state, board, players, boss, env) {
  const series = state.series;
  const calibration = calibrateDynasty(board, `${state.mode === 'random' ? 'random' : 'daily'}:${state.seed}`);
  while (series.wins < series.target && series.losses < series.target) {
    const number = series.games.length + 1;
    const game = dynastyGame(board, players, boss, state, calibration,
      { ranked: state.mode === 'daily', secret: state.rngKey, clientId: env.clientId }, number);
    series.games.push(game);
    if (game.userWon) series.wins++;
    else series.losses++;
    let trigger = decideDynastyStop({ games: series.games, decisions: series.decisions, wins: series.wins,
      losses: series.losses, target: series.target, rule: board.schedule.rule, round: state.round });
    if (trigger === 'counter') {
      series.counter = opponentCounter(series.adjustment);
      if (board.schedule.rule.preScheme) {
        series.decisions.push({ trigger, game: number, choice: series.scheme });
        trigger = null;
      }
    }
    if (trigger) {
      state.status = 'coach';
      series.trigger = trigger;
      return;
    }
  }
  series.trigger = null;
  applyFinishedSeries(state, board, boss);
}

function publicGame(game) {
  const { predicted, fitIssues, ...view } = game;
  return { ...view, fitNotes: fitIssues.map(({ label, copy }) => ({ label, copy })) };
}

function publicRound(result) {
  return { ...result, games: result.games.map(publicGame) };
}

export function dynastyProgressScore(round, rings) {
  return rings >= 2 ? 5 : rings >= 1 ? 4 : Math.min(3, Math.max(0, round - 1));
}

function coverStyle(players, fit) {
  if (players.filter(p => p.capCost >= 5).length >= 2) return 'Stars & Scrubs';
  if (fit.shooter >= 4) return 'Five-Out';
  if (fit.creator >= 3) return 'Playmaking Committee';
  if (fit.big >= 3) return 'Three Bigs';
  if (fit.anchor && fit.shooter >= 3) return 'Inside-Out';
  if (fit.stopper >= 3) return 'Wing Clamps';
  if (fit.glass >= 3) return 'Glass Cleaners';
  if (fit.creator >= 2 && fit.glue) return 'Two Creators';
  if (fit.guard >= 3) return 'Guard First';
  return 'Balanced Five';
}

function finishReport(state, board) {
  const calibration = calibrateDynasty(board, `${state.mode === 'random' ? 'random' : 'daily'}:${state.seed}`);
  const rule = board.schedule.rule;
  const opening = state.log.find(event => event.type === 'lineup');
  const players = (opening?.ids || []).map(findDynastyPlayer).filter(Boolean);
  const fit = dynastyFit(players, rule);
  const evaluate = (f, offset = 0) => calibration.stages.reduce((chance, stage, index) =>
    chance * estimateSeriesWin(powerForMatchup(f, stage.arch, rule) + index * 1.43 + offset, stage.difficulty, index + 1, rule), 1);
  const builds = calibration.records.filter(record => record.spend <= rule.budget);
  const wholeGame = state.roundResults.flatMap(result => result.games);
  const expectedWins = wholeGame.reduce((sum, game) => sum + game.predicted, 0);
  const originalKeys = new Set(players.map(dynastyIdentity));
  const alternate = builds.filter(record => record.players.filter(p => originalKeys.has(dynastyIdentity(p))).length <= 2 &&
    coverStyle(record.players, record.fit) !== coverStyle(players, fit))
    .map(record => ({ players: record.players, chance: evaluate(record.fit) })).filter(record => record.chance >= .45)
    .sort((first, second) => second.chance - first.chance)[0];
  const own = evaluate(fit);
  const superior = builds.filter(record => evaluate(record.fit) < own - 1e-8).length;
  const distinct = wholeGame.reduce((sum, game) => sum + Number(game.userWon), 0);
  const swing = [...wholeGame].sort((a, b) => Math.abs(a.scoreFor - a.scoreAgainst) - Math.abs(b.scoreFor - b.scoreAgainst))[0];
  const maxShotPlayers = players.slice().sort((a, b) => b.ovr - a.ovr);
  const tomorrow = parseDynastyDate(state.dateKey);
  if (tomorrow) tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const next = state.mode === 'daily' && tomorrow && getDynastySchedule('daily', tomorrow.toISOString().slice(0, 10));
  return { distribution: calibration.distribution, sample: builds.length, measured: 0,
    band: dynastyProgressScore(state.roundResults.at(-1)?.round || state.round, state.rings),
    draftIq: (superior + builds.filter(r => Math.abs(evaluate(r.fit) - own) <= 1e-8).length * .5) / Math.max(1, builds.length),
    expectedWins, playedWins: distinct, initialWinChance: own,
    fit: { strength: fit.strength, issues: fit.issues.map(({label,copy}) => ({label,copy})), roster: maxShotPlayers.map(p => ({
      ...publicDynastyPlayer(p), overall: p.ovr, strengths: Object.entries(p.ratings).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([id]) => id),
    })) },
    capShape: players.map(p => p.capCost).sort((a,b) => b-a),
    style: coverStyle(players, fit),
    turningPoint: swing?.keyPlay || swing?.diagnostic || null,
    alternate: alternate ? { chance: alternate.chance, players: alternate.players.map(p => publicDynastyPlayer(p)) } : null,
    tomorrow: next ? { board: next.board.name, rule: next.rule.name, modifier: next.finals.signature.name } : null,
  };
}

export function publicV22Board(board) {
  const { board: archetype, rule, finals, market, spotlight } = board.schedule;
  return {
    rows: board.rows.map(row => ({ cost: row.cost, players: row.players.map(p => publicDynastyPlayer(p)) })),
    archetype: { id: archetype.id, name: archetype.name },
    rule: { id: rule.id, name: rule.name, desc: rule.desc, budget: rule.budget, slots: rule.slots, strict: Boolean(rule.strict),
      noPureCentre: Boolean(rule.noPureCentre), maxPremium: rule.maxPremium, premiumAt: rule.premiumAt, preScheme: Boolean(rule.preScheme) },
    signature: finals.signature,
    market: market.name,
    openingBoss: publicV22Opponent(buildV22Opponent(board, board.seed, 1)),
    spotlight: spotlight.map(id => PERKS_V22.find(p => p.id === id)).filter(Boolean),
  };
}

export function publicDynastyV22Attempt(state) {
  if (!state) return null;
  const board = getBoard(state);
  const offseason = state.offseason;
  const nextBoss = offseason ? buildV22Opponent(board, board.seed, state.round + 1, state.recruited.map(getRecruit)) : null;
  if (nextBoss && offseason.bossIds) nextBoss.players = offseason.bossIds.map(findDynastyPlayer);
  const series = state.series;
  return {
    version: RUN_VERSION, engineVersion: state.engineVersion, mode: state.mode, seed: state.seed, dateKey: state.dateKey,
    status: state.status, revision: state.revision, cap: state.cap, round: state.round,
    rings: state.rings, totalWins: state.totalWins, totalLosses: state.totalLosses, continuity: state.continuity,
    lastLineupIds: state.lastLineupIds, recruited: state.recruited.map(getRecruit).map(p => publicDynastyPlayer(p)),
    perks: state.perks.map(item => ({ ...PERKS_V22.find(p => p.id === item.id), tier: item.tier })),
    scheme: state.scheme ? { ...SCHEMES_V22.find(p => p.id === state.scheme.id), tier: state.scheme.tier } : null,
    boss: publicV22Opponent(getBoss(state, board)),
    offseason: offseason ? { perkOffers: offseason.perkOffers, perkPicked: offseason.perkPicked, faPicked: offseason.faPicked, freeAgents: offseason.freeAgents.map(item => publicDynastyPlayer(getRecruit(item))),
      boss: publicV22Opponent(nextBoss) } : null,
    series: series ? { wins: series.wins, losses: series.losses, target: series.target, headStart: series.headStart,
      trigger: series.trigger, decisions: series.decisions, counter: series.counter ? { name: series.counter.name, copy: series.counter.copy } : null,
      games: series.games.map(publicGame) } : null,
    roundResults: state.roundResults.map(publicRound),
    options: state.status === 'coach' ? series.trigger === 'clutch' ? CLUTCH_OPTIONS : ADJUSTMENTS : [],
    report: state.status === 'complete' ? finishReport(state, board) : null,
  };
}

export function applyDynastyV22Action(state, action, env) {
  if (!state || state.version !== RUN_VERSION) return null;
  if (action.type === 'start' || action.type === 'sync') return publicDynastyV22Attempt(state);
  if (action.revision !== state.revision) return { stale: true, attempt: publicDynastyV22Attempt(state) };
  const board = getBoard(state);
  const { rule } = board.schedule;
  if (action.type === 'submit-lineup') {
    const ready = state.status === 'build' || (['offseason','champion'].includes(state.status) &&
      state.offseason?.perkPicked && state.offseason?.faPicked);
    if (!ready) return null;
    const players = rosterForIds(state, board, action.lineupIds);
    if (!players) return null;
    if (rule.preScheme && !SCHEMES_V22.some(scheme => scheme.id === action.schemeId)) return null;
    if (state.status !== 'build') state.round++;
    const boss = buildV22Opponent(board, board.seed, state.round, state.recruited.map(getRecruit));
    if (state.offseason?.bossIds) boss.players = state.offseason.bossIds.map(findDynastyPlayer);
    state.bossIds = boss.players.map(p => p.id);
    state.lastLineupIds = players.map(p => p.id);
    const headStart = rule.startsDown && state.round <= 4 ? 1 : 0;
    state.series = { games: [], decisions: [], wins: 0, losses: headStart, headStart,
      scheme: rule.preScheme ? action.schemeId : null, target: ((state.round <= 2 ? rule.bestOfFirst || 7 : 7) + 1) / 2 };
    state.offseason = null;
    state.log.push({ type: 'lineup', round: state.round, ids: state.lastLineupIds, boss: state.bossIds, scheme: state.series.scheme });
    playUntilBreak(state, board, players, boss, env);
  } else if (action.type === 'choose-coaching') {
    if (state.status !== 'coach') return null;
    const { series } = state;
    const choices = series.trigger === 'clutch' ? CLUTCH_OPTIONS : ADJUSTMENTS;
    if (!choices.some(choice => choice.id === action.choiceId)) return null;
    const decision = { trigger: series.trigger, game: series.games.length, choice: action.choiceId };
    series.decisions.push(decision);
    if (series.trigger === 'clutch') series.clutch = action.choiceId;
    else series.adjustment = action.choiceId;
    state.log.push({ type: 'coaching', round: state.round, ...decision });
    playUntilBreak(state, board, rosterForIds(state, board, state.lastLineupIds), getBoss(state, board), env);
  } else if (action.type === 'offseason-select') {
    if (!['offseason','champion'].includes(state.status) || !state.offseason) return null;
    const { offseason } = state;
    if (action.defend === true && state.status === 'champion' && action.perkId == null && action.faId == null) {
      state.log.push({ type: 'defend', round: state.round });
    } else if (action.perkId != null) {
      if (offseason.perkPicked) return null;
      const offer = offseason.perkOffers.find(p => p.id === action.perkId);
      if (!offer) return null;
      if (offer.kind === 'scheme') state.scheme = { id: offer.id, tier: offer.tier };
      else {
        const held = state.perks.findIndex(p => p.id === offer.id);
        const swap = state.perks.findIndex(p => p.id === action.replacePerkId);
        if (held >= 0) state.perks[held].tier = offer.tier;
        else if (state.perks.length < 4) state.perks.push({ id: offer.id, tier: offer.tier });
        else if (swap >= 0) state.perks[swap] = { id: offer.id, tier: offer.tier };
        else return null;
        if (offer.id === 'cap-spike') {
          const nextCap = state.cap + 2;
          if (nextCap > 25) state.momentum = Math.min(1.5, state.momentum + (nextCap - 25) * 0.5);
          state.cap = Math.min(25, nextCap);
        }
      }
      offseason.perkPicked = true;
      state.log.push({ type: 'perk', round: state.round + 1, id: offer.id, tier: offer.tier, replace: action.replacePerkId ?? null });
    } else if (action.faId != null) {
      if (offseason.faPicked) return null;
      const item = offseason.freeAgents.find(player => player.id === action.faId);
      if (!item) return null;
      offseason.faPicked = true;
      state.recruited.push(item);
      state.log.push({ type: 'recruit', round: state.round + 1, id: item.id });
    } else return null;
    if (state.status === 'champion') state.status = 'offseason';
  } else if (action.type === 'finish') {
    if (!['champion','offseason'].includes(state.status) || state.rings < 1) return null;
    state.status = 'complete';
    state.log.push({ type: 'finish', round: state.round });
    state.receipt = digestDynastyActions(state);
  } else return null;
  state.revision++;
  return publicDynastyV22Attempt(state);
}

export function verifyDynastyV22Result(dateKey, state, acceptedDate) {
  if (dateKey !== acceptedDate || state?.version !== RUN_VERSION ||
      state.mode !== 'daily' || state.status !== 'complete' || state.dateKey !== dateKey ||
      !Array.isArray(state.log) || !state.receipt || state.receipt !== digestDynastyActions(state)) return null;

  const rings = Math.max(0, Math.min(99, state.rings));
  const furthestRound = Math.max(1, Math.min(99, state.round));
  return {
    score: rings, tiebreaker: furthestRound * 10_000 + Math.min(999, state.totalWins),
    meta: { version: RUN_VERSION, rings, furthestRound, gamesRecord: `${state.totalWins}-${state.totalLosses}`,
      stageLabel: stageForRound(furthestRound) },
  };
}

export function blendDynastyDistribution(report, verified) {
  const real = Number(verified?.reduce((sum, count) => sum + count, 0)) || 0;
  const modelWeight = Math.max(0, 120 - real);
  const distribution = report.distribution.map((fraction, index) =>
    (fraction * modelWeight + (verified?.[index] ?? 0)) / Math.max(1, modelWeight + real));
  return { ...report, distribution, measured: real,
    source: real >= 120 ? 'Verified Daily finishes' : real > 0 ? 'Verified and estimated finishes' : 'Estimated from simulated builds',
    percentile: distribution.slice(0, report.band).reduce((sum, n) => sum + n, 0) + .5 * distribution[report.band] };
}
