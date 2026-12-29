import { getTodayDateKey } from '../shared/dailyCalendar.js';
import {
  buildDailySalaryCapBoard, buildDynastyBoss, evaluateDeepCutAnswer, getDeepCutRoundPrompts, simulateDynastySeries,
} from '../shared/soloEngine.js';

const POSITIONS = ['PG', 'SG', 'SF', 'PF', 'C'];
const PROMPT_MS = 25_000;
const ATTEMPT_MS = 20 * 60_000;

export function newShotclockAttempt(now) {
  return { startedAt: now, deadlineAt: now + PROMPT_MS, revision: 0, round: 0, status: 'question', misses: [], entries: [] };
}

export function applyShotclockAction(state, action, { dateKey, now, receivedAt = now }) {
  if (!state) return null;
  const lock = (entry) => {
    state.entries.push(entry);
    state.deadlineAt = 0;
    state.status = state.entries.length === 7 ? 'complete' : 'review';
    state.revision++;
  };
  if (!['complete', 'expired'].includes(state.status) && receivedAt >= state.startedAt + ATTEMPT_MS) {
    state.status = 'expired';
    state.revision++;
  }
  if (state.status === 'question' && receivedAt >= state.deadlineAt) lock({ id: null });
  const current = action.revision === state.revision;
  if (current && state.status === 'question' && action.type === 'skip') lock({ id: null, skipped: true });
  if (current && state.status === 'review' && action.type === 'next') {
    state.round++;
    state.status = 'question';
    state.deadlineAt = now + PROMPT_MS;
    state.misses = [];
    state.revision++;
  }
  if (current && state.status === 'question' && action.type === 'guess' && typeof action.playerId === 'string') {
    const used = state.entries.filter(entry => entry.valid).map(entry => entry.id);
    const id = action.playerId;
    if (!used.includes(id) && !state.misses.includes(id)) {
      const prompt = getDeepCutRoundPrompts({ mode: 'daily', dateKey })[state.round];
      const checked = evaluateDeepCutAnswer(prompt, id, used);
      if (checked.valid) lock({ id, valid: true, autocorrected: action.autocorrected === true });
      else if (checked.player && state.misses.length >= 2) {
        state.misses.push(id);
        lock({ id, autocorrected: action.autocorrected === true });
      } else if (checked.player) {
        state.misses.push(id);
        state.revision++;
      }
    }
  }
  return {
    dateKey, round: state.round, status: state.status, revision: state.revision,
    timeLeft: Math.max(0, state.deadlineAt - now), misses: state.misses, entries: state.entries,
  };
}

export function verifyDailyResult(mode, dateKey, meta, today = getTodayDateKey()) {
  if (dateKey !== today || !meta || typeof meta !== 'object') return null;

  if (mode === 'deep-cut') {
    if (!Array.isArray(meta.answers) || meta.answers.length !== 7) return null;
    const prompts = getDeepCutRoundPrompts({ mode: 'daily', dateKey });
    const used = [];
    let score = 0;
    let rarity = 1;
    for (const [index, id] of meta.answers.entries()) {
      if (id === null) continue;
      if (typeof id !== 'string') return null;
      const checked = evaluateDeepCutAnswer(prompts[index], id, used);
      if (!checked.valid) return null;
      used.push(id);
      score += checked.points;
      rarity *= Math.max(1, checked.multiplier);
    }
    return { score, tiebreaker: rarity, meta: { hits: used.length } };
  }

  if (mode !== 'dynasty' || !Array.isArray(meta.lineups) || !meta.lineups.length || meta.lineups.length > 100) return null;
  const tiers = buildDailySalaryCapBoard(dateKey);
  let cap = 15;
  let boost = 0;
  let wins = 0;
  let losses = 0;
  let score = 0;
  for (const [index, ids] of meta.lineups.entries()) {
    if (!Array.isArray(ids) || ids.length !== POSITIONS.length || new Set(ids).size !== POSITIONS.length) return null;
    const lineup = {};
    let spend = 0;
    for (const [positionIndex, position] of POSITIONS.entries()) {
      const tier = tiers.find(row => row.players[positionIndex]?.id === ids[positionIndex]);
      if (!tier) return null;
      lineup[position] = { ...tier.players[positionIndex], capCost: tier.cost };
      spend += tier.cost;
    }
    if (spend > cap) return null;

    const round = index + 1;
    const boss = buildDynastyBoss(round, dateKey, ids);
    const outcome = simulateDynastySeries(lineup, boss, round, dateKey, boost);
    wins += outcome.userWins;
    losses += outcome.bossWins;
    if (outcome.won) {
      score++;
      if (cap < 25) cap++;
      else boost = Number((boost + .6).toFixed(1));
    }
    const last = index === meta.lineups.length - 1;
    if (last === outcome.won) return null;
  }
  return { score, tiebreaker: wins * 1000, meta: { gamesRecord: `${wins}-${losses}` } };
}
