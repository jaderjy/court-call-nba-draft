// Server-authoritative Dynasty v3 state machine (RUN_VERSION = 30)
// Clean 1-loop: build -> pretip -> coach (Post-G2 Chess) -> locker/champion -> complete
// Zero pre-completion OVR leakage; HMAC-SHA256 secret daily seed; tuple-encoded JSONB-safe receipt.

import { createHash, createHmac, randomBytes } from 'node:crypto';
import { dynastyIdentity, dynastyV3RosterAllowed, slotDynastyPlayers } from '../shared/dynastyLineup.js';
import {
  ALL_COACH_IDS, ALL_MODIFIER_LOOKUP, ALL_SYSTEM_IDS, capForRound, cardForRules, COACHES_V3,
  COVERAGES_V3, DEFAULT_CAP_CURVE, EVOLUTION_PAIRS, isKeysEligibleId, returningPrice, ruleText,
  STRATEGY_CAP_CURVE, SYSTEMS_V3, usesStrategyRules,
} from '../shared/dynastyV3Catalog.js';
import { computePublicDefaults, evaluateV3Fit } from '../shared/dynastyV3Profile.js';
import {
  analyzePostG2, bossPowerShiftForRound, buildBossConfigV3, simulateV3Game,
} from '../shared/dynastyV3Engine.js';
import {
  buildV3Opponent, buildV3BracketPreview, findDynastyPlayer, getDynastyV22Board,
  publicDynastyPlayer, publicV22Opponent, v3LockerOffers,
} from './dynastyDraft.js';
import { buildSeriesBreakdown, dynastyLineupMetrics, dynastyOpponentMetrics, suggestCard, touchesNote } from './dynastyBreakdown.js';
import { DYNASTY_VERSION, getDynastySchedule, parseDynastyDate } from './dynastyVariety.js';

export const RUN_VERSION_V3 = 30;
export const V3_ACTIONS = ['start', 'sync', 'submit-lineup', 'tip-off', 'sim-rest', 'locker-pick', 'finish'];

const practice = new Map();
const practiceTTL = 36 * 60 * 60_000;
const MAX_PRACTICES = 512;

export function newDynastyV3Attempt({ mode, seed, dateKey, clientId, strategy = usesStrategyRules(mode, dateKey), curveId = strategy ? STRATEGY_CAP_CURVE : DEFAULT_CAP_CURVE }) {
  const schedule = getDynastySchedule(mode, seed);
  const secret = process.env.DYNASTY_DAILY_SECRET || randomBytes(32);
  const startSystems = schedule.rule.tierTwo ? [SYSTEMS_V3[Math.floor(createHash('sha256').update(String(seed)).digest()[0] % SYSTEMS_V3.length)].id] : [];
  return {
    version: RUN_VERSION_V3,
    engineVersion: `3.0-${DYNASTY_VERSION}`,
    curveId,
    strategy,           // missing on runs started before the strategy rules, which keep the old ones
    mode,
    seed,
    dateKey,
    revision: 0,
    rngKey: mode === 'daily'
      ? createHmac('sha256', secret).update(`dynasty-v3:${dateKey}:${clientId}:${randomBytes(16).toString('hex')}`).digest('hex')
      : null,
    status: 'build', // 'build' | 'pretip' | 'coach' | 'locker' | 'champion' | 'complete'
    cap: capForRound(1, schedule.rule, curveId),
    round: 1,
    rings: 0,
    continuity: {},
    coach: null,        // 0 or 1 Head Coach id
    systems: startSystems, // 0..2 System ids
    keysActive: null,   // { playerId, targetId, originalCost } while gambling next series
    keysOfferedAlready: false,
    evolvedKeys: [],    // basePlayerKeys already evolved (prevents duplicates!)
    recruited: [],      // [{ id, capCost }]
    titleTeamIds: [],   // first title team, whose $3+ players cost more from Round 5
    seen: [],           // basePlayerKeys seen in FA markets
    lastLineupIds: [],  // 5 starter IDs
    sixthManId: null,   // optional 6th Man ID (unlocked after R1 unless thibs-ironman)
    closingSwapOutId: null,
    hierarchy: null,    // { primaryId, stopperId, secondaryId, coverage }
    bossIds: null,
    series: null,
    locker: null,
    roundResults: [],
    log: [],
    receipt: null,
    totalWins: 0,
    totalLosses: 0,
  };
}

export function updatePracticeV3(key, start, update, now = Date.now()) {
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
  return getDynastyV22Board(state.mode === 'random' ? 'random' : 'daily', state.seed, Boolean(state.strategy));
}

// Act II raise for a player from the first title team. Applies as soon as Round 5 is being built.
function withRaise(state, player) {
  const building = state.round + (state.status === 'locker' || state.status === 'champion' ? 1 : 0);
  if (!state.strategy || building < 5 || !state.titleTeamIds?.includes(player.id)) return player;
  const capCost = returningPrice(player.capCost);
  return capCost === player.capCost ? player : { ...player, capCost, draftCost: player.capCost };
}

function resolveCatalogPlayer(state, id, board) {
  const fromBoard = board.players.find(p => p.id === id);
  if (fromBoard) return withRaise(state, fromBoard);
  const rec = state.recruited.find(r => r.id === id);
  if (rec) {
    const base = findDynastyPlayer(rec.id);
    if (base) return withRaise(state, { ...base, capCost: rec.capCost });
  }
  return findDynastyPlayer(id);
}

function getBoss(state, board) {
  const extra = state.recruited.map(r => ({ ...findDynastyPlayer(r.id), capCost: r.capCost })).filter(Boolean);
  const boss = buildV3Opponent(board, board.seed, state.round, extra);
  if (state.bossIds?.length === 5) boss.players = state.bossIds.map(id => findDynastyPlayer(id)).filter(Boolean);
  return boss;
}

function validateLineup(state, board, starterIds, sixthManId = null) {
  if (!Array.isArray(starterIds) || starterIds.length !== 5 || new Set(starterIds).size !== 5) return null;
  const allowedIds = new Set([
    ...board.players.map(p => p.id),
    ...state.recruited.map(r => r.id),
  ]);
  if (starterIds.some(id => !allowedIds.has(id))) return null;
  if (sixthManId && (!allowedIds.has(sixthManId) || state.round === 1 || state.systems.includes('thibs-ironman'))) return null;
  const starters = starterIds.map(id => resolveCatalogPlayer(state, id, board));
  const sixth = sixthManId ? resolveCatalogPlayer(state, sixthManId, board) : null;
  if (starters.some(p => !p) || (sixthManId && !sixth)) return null;
  if (!dynastyV3RosterAllowed(starters, sixth, board.schedule.rule, state.cap, state.systems)) return null;
  const slotted = slotDynastyPlayers(starters, board.schedule.rule, 0, state.systems);
  return { starters: slotted.map(s => s.player), sixth };
}

function seriesSeed(state, env) {
  if (state.mode === 'daily' && state.rngKey) {
    return createHmac('sha256', state.rngKey).update(`v3:${state.seed}:${env.clientId}:r${state.round}`).digest('hex');
  }
  return `v3:${state.seed}:r${state.round}`;
}

function addWear(acc, delta) {
  const next = structuredClone(acc || {});
  for (const [id, d] of Object.entries(delta || {})) {
    next[id] = {
      fatigue: Number(((next[id]?.fatigue || 0) + d.fatigue).toFixed(2)),
      foul: Number(((next[id]?.foul || 0) + d.foul).toFixed(2)),
    };
  }
  return next;
}

function simulateGamesRange(state, board, starters, sixth, boss, env, count) {
  const series = state.series;
  const rule = board.schedule.rule;
  const shift = bossPowerShiftForRound(state.round, board.schedule.board.difficulty, rule.difficulty, state.curveId || DEFAULT_CAP_CURVE);
  const contStacks = starters.reduce((s, p) => s + (state.continuity?.[dynastyIdentity(p)] || 0), 0);
  const hotMult = rule.id === 'R23' ? 2.0 : 1.0;

  const yourSystems = [...state.systems];
  if (state.keysActive) yourSystems.push('__keys_lock');

  const yours = dynastyLineupMetrics(starters, sixth, rule, state.systems, state.strategy);
  const yourCfg = {
    strategy: state.strategy,
    teamOvr: yours.metrics.teamOvr,
    oopPenalty: yours.oopPenalty,
    coaches: state.coach ? [state.coach] : [],
    systems: yourSystems,
    primaryId: state.hierarchy.primaryId,
    stopperId: state.hierarchy.stopperId,
    secondaryId: state.hierarchy.secondaryId,
    coverage: state.hierarchy.coverage,
    closingSwapOutId: state.closingSwapOutId,
    continuityStacks: contStacks,
    hotMult,
  };
  const bossCfg = buildBossConfigV3(boss.players, boss.arch, series.bossCoverage || 'switch');
  bossCfg.filmRoom = rule.id === 'R21' && (series.pausesUsed || 0) > 0;
  bossCfg.signatureId = boss.signature?.id || null;
  bossCfg.strategy = state.strategy;
  bossCfg.teamOvr = dynastyOpponentMetrics(boss.players, state.strategy).teamOvr;
  const sSeed = seriesSeed(state, env);

  for (let i = 0; i < count && series.wins < series.target && series.losses < series.target; i++) {
    const gameNum = series.games.length + 1;
    const game = simulateV3Game(starters, sixth, boss.players, {
      yourConfig: yourCfg,
      bossConfig: bossCfg,
      wearA: series.wearA,
      wearB: series.wearB,
      hotA: series.hotA,
      hotB: series.hotB,
      game: gameNum,
      rule,
      seed: sSeed,
      targetPowerShift: shift,
    });
    series.games.push(game);
    series.wearA = addWear(series.wearA, game.wearDeltaA);
    series.wearB = addWear(series.wearB, game.wearDeltaB);
    if (game.userWon) series.wins++;
    else series.losses++;
  }
}

function findTurningPointReason(state, rule) {
  const series = state.series;
  if (!series || rule.preScheme) return null;
  const played = series.games.length;
  const lastGame = series.games[played - 1];
  if (!lastGame) return null;

  if (series.pausesUsed === 0) {
    if (played === 1) {
      const topOppPts = Math.max(0, ...(lastGame.theirBox || []).map(r => r.pts || 0));
      const marginLoss = lastGame.scoreAgainst - lastGame.scoreFor;
      if (!lastGame.userWon && (marginLoss >= 12 || topOppPts >= 35)) {
        return { code: 'AMBUSH', pill: 'GAME 1 AMBUSH', note: 'Dropped Game 1 hard — adjust before going down 0–2.' };
      }
      if (rule.id === 'R17' && state.round <= 2) {
        return { code: 'EARLY_READ', pill: 'GAME 2 PIVOT', note: 'Short series adjustment.' };
      }
      return null;
    }
    if (played === 2) {
      const g0 = series.games[0];
      const g1 = series.games[1];
      const avgMargin = ((g0.scoreFor - g0.scoreAgainst) + (g1.scoreFor - g1.scoreAgainst)) / 2;
      if (series.wins === 2 && series.losses === 0 && avgMargin >= 10) return null;
      return { code: 'EARLY_READ', pill: 'GAME 3 PIVOT', note: 'Two games in — counter their Game 3 adjustment.' };
    }
    if (played >= 3 && series.losses >= 1) {
      return { code: 'PUSHBACK', pill: `OPP PUSHBACK · GAME ${played + 1}`, note: 'Opponent stole one — answer their counter.' };
    }
    return null;
  }

  if (series.pausesUsed === 1 && series.target >= 4) {
    if (series.wins === 3 && series.losses === 3) {
      return { code: 'GAME_7', pill: 'GAME 7', note: 'Winner takes all — set your Game 7 call.' };
    }
    if (series.losses === series.target - 1) {
      return { code: 'ELIMINATION', pill: `ELIMINATION · GAME ${played + 1}`, note: 'Win or go home — make your final counter.' };
    }
    if (series.wins === 2 && series.losses === 2 && played === 4 && series.firstPauseGame === 1) {
      return { code: 'SWING_G5', pill: 'TIED 2–2 · GAME 5', note: 'Pivotal Game 5 — adjust for the stretch run.' };
    }
  }
  return null;
}

// autoSim plays the whole series in one go. The opponent still adapts at every turning point,
// so the result is identical to clicking through each pause without changing a call.
function advanceSeriesToTurningPoint(state, board, starters, sixth, boss, env, autoSim = false) {
  const series = state.series;
  const rule = board.schedule.rule;
  while (series.wins < series.target && series.losses < series.target) {
    simulateGamesRange(state, board, starters, sixth, boss, env, 1);
    if (series.wins >= series.target || series.losses >= series.target) break;
    const reason = findTurningPointReason(state, rule);
    if (reason) {
      const played = series.games.length;
      if (series.pausesUsed === 0) series.firstPauseGame = played;
      series.pausesUsed = (series.pausesUsed || 0) + 1;
      series.pauseReason = reason;
      const rosterA = sixth ? [...starters, sixth] : starters;
      const bossCfg = buildBossConfigV3(boss.players, boss.arch, series.bossCoverage || 'switch');
      const analysis = analyzePostG2(series.games, rosterA, boss.players, series.wearA, series.wearB, {
        round: state.round,
        yourConfig: state.hierarchy,
        bossConfig: bossCfg,
        rule,
      });
      series.analysis = analysis;
      analysis.touches = touchesNote(starters, state.coach, state.systems, state.strategy);
      series.bossCoverage = analysis.adaptation.coverage;
      series.hotA = Object.fromEntries(Object.entries(analysis.yourChips).map(([id, c]) => [id, c.state]));
      series.hotB = Object.fromEntries(Object.entries(analysis.theirChips).map(([id, c]) => [id, c.state]));
      if (autoSim) continue;
      state.status = 'coach';
      return;
    }
  }
  finalizeSeries(state, board, boss);
}

function evolveKeysIfWon(state, board) {
  if (!state.keysActive) return null;
  const { playerId, targetId, originalCost } = state.keysActive;
  const prime = findDynastyPlayer(targetId);
  const prev = findDynastyPlayer(playerId);
  state.keysActive = null;
  if (!prime || !prev) return null;
  const key = dynastyIdentity(prev);
  if (!state.evolvedKeys.includes(key)) state.evolvedKeys.push(key);
  // Replace in recruited shelf / board reference via recruited override at original $2-$3 price!
  const existingIdx = state.recruited.findIndex(r => r.id === playerId);
  if (existingIdx >= 0) state.recruited[existingIdx] = { id: targetId, capCost: originalCost };
  else state.recruited.push({ id: targetId, capCost: originalCost });
  state.lastLineupIds = state.lastLineupIds.map(id => (id === playerId ? targetId : id));
  if (state.sixthManId === playerId) state.sixthManId = targetId;
  state.log.push({ type: 'evolve', round: state.round, from: playerId, to: targetId, cost: originalCost });
  return { from: prev.seasonLabel || prev.name, to: prime.seasonLabel || prime.name, name: prime.name, cost: originalCost };
}

function finalizeSeries(state, board, boss) {
  const series = state.series;
  const won = series.wins >= series.target;
  const rule = board.schedule.rule;
  state.totalWins += series.games.filter(g => g.userWon).length;
  state.totalLosses += series.games.filter(g => !g.userWon).length + (series.headStart || 0);

  const starters = state.lastLineupIds.map(id => resolveCatalogPlayer(state, id, board)).filter(Boolean);
  const breakdown = buildSeriesBreakdown({
    games: series.games,
    won,
    starters,
    sixth: state.sixthManId ? resolveCatalogPlayer(state, state.sixthManId, board) : null,
    rule,
    coach: state.coach,
    systems: state.systems,
    bossPlayers: boss.players,
    strategy: state.strategy,
  });

  let evolved = null;
  if (won) evolved = evolveKeysIfWon(state, board);

  state.roundResults.push({
    round: state.round,
    stage: boss.stage,
    wins: series.wins,
    losses: series.losses,
    won,
    evolved,
    breakdown,
    games: series.games.map(sanitizePublicGame),
  });

  if (!won) {
    state.status = 'complete';
    state.receipt = digestDynastyV3Actions(state);
    return;
  }

  if (state.round >= 4) state.rings++;
  if (state.round === 4) state.titleTeamIds = [...state.lastLineupIds, state.sixthManId].filter(Boolean);
  const maxStacks = 3;
  const prevCont = state.continuity || {};
  const nextCont = {};
  const inc = rule.continuity || 1;
  for (const id of state.lastLineupIds) {
    const p = resolveCatalogPlayer(state, id, board);
    if (!p) continue;
    const k = dynastyIdentity(p);
    nextCont[k] = Math.min(maxStacks, (prevCont[k] || 0) + inc);
  }
  state.continuity = nextCont;

  const nextRound = state.round + 1;
  state.cap = capForRound(nextRound, rule, state.curveId || DEFAULT_CAP_CURVE);

  const recruitedFull = state.recruited.map(r => ({ ...findDynastyPlayer(r.id), capCost: r.capCost })).filter(Boolean);
  const nextBoss = buildV3Opponent(board, board.seed, nextRound, recruitedFull);
  const activeLineup = state.lastLineupIds.map(id => resolveCatalogPlayer(state, id, board)).filter(Boolean);
  const offers = v3LockerOffers(board, board.seed, nextRound, {
    recruited: recruitedFull,
    evolvedKeys: state.evolvedKeys,
    seen: state.seen,
    activeCoach: state.coach,
    activeSystems: state.systems,
    activeLineup,
    boss: nextBoss,
    keysOfferedAlready: state.keysOfferedAlready,
  });
  if (offers.keysOffered) state.keysOfferedAlready = true;
  state.locker = {
    ...offers,
    bossIds: nextBoss.players.map(p => p.id),
    nextRound,
  };
  state.seen.push(...offers.freeAgents.map(fa => dynastyIdentity(findDynastyPlayer(fa.id))));
  state.status = state.round === 4 ? 'champion' : 'locker';
}

function sanitizePublicGame(g) {
  return {
    game: g.game,
    userWon: g.userWon,
    scoreFor: g.scoreFor,
    scoreAgainst: g.scoreAgainst,
    overtime: g.overtime,
    diagnostic: g.diagnostic,
    keyPlay: g.keyPlay,
    channels: g.channels,
    zones: g.zones,
    yourBox: g.yourBox.map(({ clampedShots, openThreeMiss, isReplacement, ...rest }) => rest),
    theirBox: g.theirBox.map(({ clampedShots, openThreeMiss, isReplacement, ...rest }) => rest),
  };
}

export function digestDynastyV3Actions(state) {
  const actions = state.log.map(ev => [
    ev.type, ev.round, ev.ids, ev.sixth, ev.coverage, ev.primaryId, ev.stopperId, ev.secondaryId, ev.cardId, ev.faId, ev.from, ev.to,
  ]);
  return createHash('sha256').update(JSON.stringify([
    state.version, state.dateKey, state.seed, state.rings, state.round, state.totalWins, state.totalLosses, actions,
  ])).digest('hex');
}

export function publicV3Board(board, state = null) {
  const { board: archetype, rule, finals, market } = board.schedule;
  const { strategy } = board;
  return {
    version: RUN_VERSION_V3,
    rows: board.rows.map(row => ({ cost: row.cost, players: row.players.map(p => publicDynastyPlayer(state ? withRaise(state, p) : p)) })),
    strategy,
    curveId: strategy ? STRATEGY_CAP_CURVE : DEFAULT_CAP_CURVE,
    archetype: { id: archetype.id, name: archetype.name },
    rule: {
      id: rule.id, name: rule.name, desc: ruleText(rule, strategy), budget: rule.budget, slots: rule.slots,
      strict: Boolean(rule.strict), noPureCentre: Boolean(rule.noPureCentre), maxPremium: rule.maxPremium,
      premiumAt: rule.premiumAt, preScheme: Boolean(rule.preScheme), smallerRaise: Boolean(rule.smallerRaise),
    },
    signature: finals.signature,
    market: market.name,
    openingBoss: publicV22Opponent(buildV3Opponent(board, board.seed, 1)),
    bracketPreview: buildV3BracketPreview(board, board.seed, 1),
    spotlight: [],
  };
}

const STRATEGY_DISTRIBUTION = [0.12, 0.13, 0.16, 0.11, 0.22, 0.26];

function finishReportV3(state, board) {
  const opening = state.log.find(e => e.type === 'lineup');
  const openingPlayers = (opening?.ids || state.lastLineupIds).map(id => resolveCatalogPlayer(state, id, board)).filter(Boolean);
  const fit = evaluateV3Fit(openingPlayers, { coaches: state.coach ? [state.coach] : [], systems: state.systems, strategy: state.strategy });
  const band = state.rings >= 2 ? 5 : state.rings >= 1 ? 4 : Math.min(3, Math.max(0, state.round - 1));
  // Furthest-round shares from scripts/soak-dynasty-difficulty.mjs (300 runs per bot, averaged). Update after retuning.
  const distribution = state.strategy ? STRATEGY_DISTRIBUTION : [0.14, 0.15, 0.14, 0.13, 0.18, 0.26];
  const percentile = distribution.slice(0, band).reduce((s, n) => s + n, 0) + 0.5 * distribution[band];
  const tomorrowDate = parseDynastyDate(state.dateKey);
  if (tomorrowDate) tomorrowDate.setUTCDate(tomorrowDate.getUTCDate() + 1);
  const next = state.mode === 'daily' && tomorrowDate && getDynastySchedule('daily', tomorrowDate.toISOString().slice(0, 10));

  return {
    distribution,
    sample: 900,
    measured: 0,
    band,
    percentile,
    source: 'Estimated from calibrated runs',
    // Heuristic opening-five fit score (0.05-0.99), not a Monte Carlo percentile.
    draftIq: Math.min(0.99, Math.max(0.05, 0.58 - fit.issues.length * 0.14 + fit.combos.length * 0.08)),
    expectedWins: Number(((state.totalWins + state.totalLosses) * (0.56 - fit.issues.length * 0.06)).toFixed(1)),
    playedWins: state.totalWins,
    initialWinChance: Math.min(0.88, Math.max(0.08, 0.42 - fit.issues.length * 0.10 + fit.combos.length * 0.06)),
    capShape: openingPlayers.map(p => p.draftCost ?? p.capCost).sort((a, b) => b - a),
    style: fit.style,
    turningPoint: state.roundResults.at(-1)?.games?.at(-1)?.diagnostic || null,
    fit: {
      strength: fit.combos.length ? fit.combos.join(' · ') : 'Balanced Five',
      issues: fit.issues.map(({ label, copy }) => ({ label, copy })),
      roster: openingPlayers.sort((a, b) => b.ovr - a.ovr).map(p => ({
        ...publicDynastyPlayer(p),
        overall: p.ovr,
        strengths: Object.entries(p.ratings || {}).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k]) => k),
      })),
    },
    alternate: null,
    tomorrow: next ? { board: next.board.name, rule: next.rule.name, modifier: next.finals.signature.name } : null,
  };
}

export function publicDynastyV3Attempt(state) {
  if (!state) return null;
  const board = getBoard(state);
  const boss = getBoss(state, board);
  const recruitedFull = state.recruited.map(r => resolveCatalogPlayer(state, r.id, board)).filter(Boolean);
  const locker = state.locker;
  let nextBossPub = null;
  if (locker) {
    const nb = buildV3Opponent(board, board.seed, locker.nextRound, recruitedFull);
    if (locker.bossIds?.length === 5) nb.players = locker.bossIds.map(id => findDynastyPlayer(id)).filter(Boolean);
    nextBossPub = publicV22Opponent(nb);
  }
  const activeStarters = state.lastLineupIds.map(id => publicDynastyPlayer(resolveCatalogPlayer(state, id, board))).filter(Boolean);
  const sixthPub = state.sixthManId ? publicDynastyPlayer(resolveCatalogPlayer(state, state.sixthManId, board)) : null;

  return {
    version: RUN_VERSION_V3,
    engineVersion: state.engineVersion,
    mode: state.mode,
    seed: state.seed,
    dateKey: state.dateKey,
    status: state.status,
    revision: state.revision,
    cap: state.cap,
    round: state.round,
    rings: state.rings,
    totalWins: state.totalWins,
    totalLosses: state.totalLosses,
    continuity: state.continuity,
    coach: cardForRules(ALL_MODIFIER_LOOKUP.get(state.coach), state.strategy) || null,
    systems: state.systems.map(id => cardForRules(ALL_MODIFIER_LOOKUP.get(id), state.strategy)).filter(Boolean),
    keysActive: state.keysActive ? { playerId: state.keysActive.playerId, originalCost: state.keysActive.originalCost } : null,
    evolvedKeys: state.evolvedKeys,
    lastLineupIds: state.lastLineupIds,
    activeStarters,
    sixthMan: sixthPub,
    closingSwapOutId: state.closingSwapOutId,
    sixthUnlocked: state.round >= 2 && !state.systems.includes('thibs-ironman'),
    hierarchy: state.hierarchy,
    coverages: COVERAGES_V3,
    recruited: recruitedFull.map(p => publicDynastyPlayer(p)),
    boss: publicV22Opponent(boss),
    bracketPreview: buildV3BracketPreview(board, board.seed, locker ? locker.nextRound : state.round, recruitedFull),
    locker: locker ? {
      cardOffers: locker.cardOffers,
      keysOffered: locker.keysOffered,
      eligibleKeysIds: locker.eligibleKeysIds,
      keysLeadIds: locker.keysLeadIds || [],
      suggestedCard: suggestCard(locker.cardOffers, state.lastLineupIds.map(id => resolveCatalogPlayer(state, id, board)).filter(Boolean), state.coach),
      cardPicked: locker.cardPicked,
      faPicked: locker.faPicked,
      freeAgents: locker.freeAgents.map(fa => ({ ...publicDynastyPlayer({ ...findDynastyPlayer(fa.id), capCost: fa.capCost }), need: fa.need })),
      boss: nextBossPub,
      nextRound: locker.nextRound,
    } : null,
    series: state.series ? {
      wins: state.series.wins,
      losses: state.series.losses,
      target: state.series.target,
      headStart: state.series.headStart || 0,
      pausesUsed: state.series.pausesUsed || 0,
      pauseReason: state.series.pauseReason || null,
      games: state.series.games.map(sanitizePublicGame),
      analysis: state.series.analysis || null,
    } : null,
    roundResults: state.roundResults,
    report: state.status === 'complete' ? finishReportV3(state, board) : null,
    rankedBoard: publicV3Board(board, state),
  };
}

function tipOffSeries(state, action, board, env) {
  const rule = board.schedule.rule;
  const starterSet = new Set(state.lastLineupIds);
  const primaryId = state.keysActive && starterSet.has(state.keysActive.playerId)
    ? state.keysActive.playerId
    : (starterSet.has(action.primaryId) ? action.primaryId : state.hierarchy.primaryId);
  const stopperId = starterSet.has(action.stopperId) ? action.stopperId : state.hierarchy.stopperId;
  const coverage = ['drop', 'switch', 'blitz'].includes(action.coverage) ? action.coverage : state.hierarchy.coverage;
  const closingSwapOutId = state.sixthManId && starterSet.has(action.closingSwapOutId) ? action.closingSwapOutId : null;
  const wantedSecond = starterSet.has(action.secondaryId) ? action.secondaryId : state.hierarchy.secondaryId;
  const secondaryId = wantedSecond === primaryId
    ? (state.lastLineupIds.find(id => id !== primaryId) || primaryId)
    : wantedSecond;
  state.hierarchy = { primaryId, stopperId, secondaryId, coverage };
  state.closingSwapOutId = closingSwapOutId;

  const bestOf = state.round <= 2 ? (rule.bestOfFirst || 7) : 7;
  const headStart = rule.startsDown && state.round <= 4 ? 1 : 0;
  state.series = {
    games: [],
    wins: 0,
    losses: headStart,
    headStart,
    target: (bestOf + 1) / 2,
    wearA: {},
    wearB: {},
    hotA: {},
    hotB: {},
    bossCoverage: 'switch',
    pausesUsed: 0,
    firstPauseGame: null,
    pauseReason: null,
    analysis: null,
  };

  const starters = state.lastLineupIds.map(id => resolveCatalogPlayer(state, id, board)).filter(Boolean);
  const sixth = state.sixthManId ? resolveCatalogPlayer(state, state.sixthManId, board) : null;
  const boss = getBoss(state, board);
  state.log.push({ type: 'tip', round: state.round, primaryId, stopperId, secondaryId, coverage });
  advanceSeriesToTurningPoint(state, board, starters, sixth, boss, env, action.simSeries === true);
}

export function applyDynastyV3Action(state, action, env) {
  if (!state || state.version !== RUN_VERSION_V3) return null;
  if (action.type === 'start' || action.type === 'sync') return publicDynastyV3Attempt(state);
  if (action.revision !== state.revision) return { stale: true, attempt: publicDynastyV3Attempt(state) };
  const board = getBoard(state);
  const rule = board.schedule.rule;

  if (action.type === 'submit-lineup') {
    const allowed = state.status === 'build' || (state.status === 'locker' && state.locker?.cardPicked);
    if (!allowed) return null;
    const valid = validateLineup(state, board, action.lineupIds, action.sixthManId || null);
    if (!valid) return null;
    if (state.status === 'locker') {
      state.round++;
    }
    const boss = state.locker?.bossIds?.length === 5
      ? (() => {
        const b = buildV3Opponent(board, board.seed, state.round, []);
        b.players = state.locker.bossIds.map(id => findDynastyPlayer(id)).filter(Boolean);
        return b;
      })()
      : getBoss(state, board);
    state.bossIds = boss.players.map(p => p.id);
    state.lastLineupIds = valid.starters.map(p => p.id);
    state.sixthManId = valid.sixth ? valid.sixth.id : null;
    state.closingSwapOutId = valid.sixth && action.closingSwapOutId && state.lastLineupIds.includes(action.closingSwapOutId) ? action.closingSwapOutId : null;
    state.locker = null;

    // Auto-compute strictly ZERO-OVR smart post-lock defaults!
    const pubStarters = valid.starters.map(p => publicDynastyPlayer(p));
    const defaults = computePublicDefaults(pubStarters, publicV22Opponent(boss), state.continuity, { strategy: state.strategy });
    // If Hand Him the Keys is active, FORCE that player as #1 Option!
    if (state.keysActive && state.lastLineupIds.includes(state.keysActive.playerId)) {
      defaults.primaryId = state.keysActive.playerId;
      if (defaults.secondaryId === defaults.primaryId) {
        defaults.secondaryId = state.lastLineupIds.find(id => id !== defaults.primaryId) || defaults.primaryId;
      }
    }
    state.hierarchy = defaults;
    state.status = 'pretip';
    state.log.push({ type: 'lineup', round: state.round, ids: state.lastLineupIds, sixth: state.sixthManId, ...defaults });
    if (action.simSeries === true) tipOffSeries(state, { closingSwapOutId: state.closingSwapOutId, simSeries: true }, board, env);
  } else if (action.type === 'tip-off') {
    if (state.status !== 'pretip') return null;
    tipOffSeries(state, action, board, env);
  } else if (action.type === 'sim-rest') {
    if (state.status !== 'coach' || !state.series) return null;
    const starterSet = new Set(state.lastLineupIds);
    const primaryId = state.keysActive && starterSet.has(state.keysActive.playerId)
      ? state.keysActive.playerId
      : (starterSet.has(action.primaryId) ? action.primaryId : state.hierarchy.primaryId);
    const stopperId = starterSet.has(action.stopperId) ? action.stopperId : state.hierarchy.stopperId;
    const secondaryId = starterSet.has(action.secondaryId) && action.secondaryId !== primaryId
      ? action.secondaryId
      : (state.hierarchy.secondaryId === primaryId ? state.lastLineupIds.find(id => id !== primaryId) || primaryId : state.hierarchy.secondaryId);
    const coverage = ['drop', 'switch', 'blitz'].includes(action.coverage) ? action.coverage : state.hierarchy.coverage;
    const closingSwapOutId = state.sixthManId && starterSet.has(action.closingSwapOutId) ? action.closingSwapOutId : null;
    state.hierarchy = { primaryId, stopperId, secondaryId, coverage };
    state.closingSwapOutId = closingSwapOutId;

    const starters = state.lastLineupIds.map(id => resolveCatalogPlayer(state, id, board)).filter(Boolean);
    const sixth = state.sixthManId ? resolveCatalogPlayer(state, state.sixthManId, board) : null;
    const boss = getBoss(state, board);
    state.log.push({ type: 'pivot', round: state.round, game: state.series.games.length + 1, primaryId, stopperId, secondaryId, coverage });
    advanceSeriesToTurningPoint(state, board, starters, sixth, boss, env, action.simSeries === true);
  } else if (action.type === 'locker-pick') {
    if (!['locker', 'champion'].includes(state.status) || !state.locker) return null;
    const locker = state.locker;
    if (action.defend === true && state.status === 'champion') {
      state.status = 'locker';
      state.log.push({ type: 'defend', round: state.round });
    } else if (action.cardId != null) {
      if (locker.cardPicked) return null;
      const offer = locker.cardOffers.find(c => c.id === action.cardId);
      if (!offer) return null;
      if (offer.id === 'hand-him-the-keys') {
        const targetPlayerId = action.keysPlayerId;
        if (!locker.eligibleKeysIds.includes(targetPlayerId)) return null;
        const p = resolveCatalogPlayer(state, targetPlayerId, board);
        const targetId = EVOLUTION_PAIRS[targetPlayerId];
        if (!p || !targetId) return null;
        state.keysActive = { playerId: targetPlayerId, targetId, originalCost: p.draftCost ?? p.capCost };
      } else if (ALL_COACH_IDS.has(offer.id)) {
        state.coach = offer.id;
      } else if (ALL_SYSTEM_IDS.has(offer.id)) {
        if (state.systems.includes(offer.id)) return null;
        if (state.systems.length < 2) state.systems.push(offer.id);
        else if (state.systems.includes(action.replaceSystemId)) {
          state.systems = state.systems.map(id => (id === action.replaceSystemId ? offer.id : id));
        } else return null;
        if (offer.id === 'thibs-ironman') {
          state.sixthManId = null;
          state.closingSwapOutId = null;
        }
      } else return null;
      locker.cardPicked = true;
      if (state.status === 'champion') state.status = 'locker';
      state.log.push({ type: 'card', round: locker.nextRound, cardId: offer.id });
    } else if (action.skipFa === true && !locker.faPicked) {
      locker.faPicked = true;
      state.log.push({ type: 'fa-skip', round: locker.nextRound });
    } else if (action.faId != null) {
      if (locker.faPicked) return null;
      const fa = locker.freeAgents.find(item => item.id === action.faId);
      if (!fa) return null;
      locker.faPicked = true;
      state.recruited.push(fa);
      state.log.push({ type: 'fa', round: locker.nextRound, faId: fa.id });
    } else return null;
  } else if (action.type === 'finish') {
    if (!['champion', 'locker'].includes(state.status) || state.rings < 1) return null;
    state.status = 'complete';
    state.log.push({ type: 'finish', round: state.round });
    state.receipt = digestDynastyV3Actions(state);
  } else return null;

  state.revision++;
  return publicDynastyV3Attempt(state);
}

export function verifyDynastyV3Result(dateKey, state, acceptedDate) {
  if (dateKey !== acceptedDate || state?.version !== RUN_VERSION_V3 ||
    state.mode !== 'daily' || state.status !== 'complete' || state.dateKey !== dateKey ||
    !Array.isArray(state.log) || !state.receipt || state.receipt !== digestDynastyV3Actions(state)) return null;
  const rings = Math.max(0, Math.min(99, state.rings));
  const furthestRound = Math.max(1, Math.min(99, state.round));
  return {
    score: rings,
    tiebreaker: furthestRound * 10_000 + Math.min(999, state.totalWins),
    meta: { version: RUN_VERSION_V3, rings, furthestRound, gamesRecord: `${state.totalWins}-${state.totalLosses}` },
  };
}
