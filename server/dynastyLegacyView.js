import { CLUTCH_CALLS, getDynastyBoard, MID_SERIES_ADJUSTMENTS, sanitizeBoardForClient } from '../shared/dynastyEngine.js';

export function legacyDynastyBoard(dateKey, attempt) {
  return {
    rows: sanitizeBoardForClient(getDynastyBoard('daily', dateKey)).map(({ cost, players }) => ({
      cost, players: players.map(p => ({ ...p, capCost: cost, boardPos: p.primaryPos, role: p.dualPosLabel || p.primaryPos })),
    })),
    archetype: { id: 'v2', name: 'Legacy Daily board' },
    rule: { id: attempt.houseRule.id, name: attempt.houseRule.name, desc: attempt.houseRule.desc, budget: attempt.cap,
      slots: ['G','G','F','F','FLEX'], premiumAt: 5, maxPremium: 5 },
    spotlight: [], market: null, signature: null,
  };
}

export function legacyDynastyAction(action, state) {
  if (action.type === 'choose-coaching') return state.status === 'clutch'
    ? { ...action, type: 'choose-clutch', clutchCallId: action.choiceId }
    : { ...action, type: 'choose-adjustment', adjustmentId: action.choiceId };
  return action;
}

export function publicLegacyDynastyView(attempt) {
  if (!attempt || attempt.stale) return attempt?.stale ? { stale: true, attempt: publicLegacyDynastyView(attempt.attempt) } : null;
  const current = attempt.activeSeries;
  const phase = ['games12','clutch'].includes(attempt.status) ? 'coach' : attempt.status;
  const stage = attempt.boss?.stage || attempt.stageLabel;
  const round = attempt.status === 'offseason' ? attempt.round - 1 : attempt.round;
  return {
    version: 2, mode: 'daily', engineVersion: '2.0', seed: attempt.dateKey, dateKey: attempt.dateKey, status: phase,
    revision: attempt.revision, cap: attempt.cap, round, totalWins: attempt.totalWins, totalLosses: attempt.totalLosses,
    rings: attempt.rings, continuity: attempt.continuityMap, rankedBoard: legacyDynastyBoard(attempt.dateKey, attempt),
    lastLineupIds: attempt.lastLineupIds, recruited: attempt.recruitedFas,
    perks: attempt.perks, scheme: attempt.scheme,
    boss: { name: stage, strength: attempt.boss?.strength, weakness: attempt.boss?.weakness, squad: attempt.boss?.squad ?? [] },
    series: current ? {
      wins: current.userWins, losses: current.bossWins, target: 4, trigger: phase === 'coach' ? attempt.status === 'clutch' ? 'clutch' : 'pivot' : null,
      headStart: 0, decisions: [], games: (current.games || []).map(g => ({
        game: g.game, scoreFor: g.userScore, scoreAgainst: g.bossScore, userWon: g.userWon, overtime: g.ot,
      })),
    } : null,
    options: phase === 'coach' ? attempt.status === 'clutch' ? CLUTCH_CALLS : MID_SERIES_ADJUSTMENTS : [],
    offseason: attempt.offers ? { freeAgents: attempt.offers.faOffers, perkOffers: attempt.offers.perkOffers,
      perkPicked: attempt.offers.pickedPerk, faPicked: attempt.offers.pickedFa, boss: { name: stage, squad: attempt.boss?.squad ?? [] } } : null,
    roundResults: (attempt.roundResults || []).map(r => ({ round: r.round, stage: r.stage,
      wins: r.userWins, losses: r.bossWins, won: r.won, games: [], decisions: [] })),
    report: null,
  };
}
