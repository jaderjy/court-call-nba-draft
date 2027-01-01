// Server-authoritative Final 24 daily attempt state machine
// Enforces: 3 tries/day. The best try (score DESC, winProb DESC) is the official result after every try, so the
// run is 'complete' from Try 1 on; `finished` means no tries are left or the player stopped early.

import {
  evaluateFinal24,
  getFinal24DailyPuzzle,
  validateFinal24Submission,
} from '../shared/final24Engine.js';
import { isFinal24StrongClear } from './masteryLedgers.js';

export const MAX_FINAL24_TRIES = 3;

export function newFinal24Attempt(dateKey, now = Date.now()) {
  return {
    version: 'f24-attempt-v2',
    dateKey,
    startedAt: now,
    updatedAt: now,
    status: 'active', // 'active' | 'complete'
    finished: false,
    triesUsed: 0,
    tries: [], // array of { tryNumber, recalledIds, playId, playName, winProb, avgUnderdog, multiplier, score, status, takeaway, made, clockLeft, replay, roleList, recalledBreakdown, formulaText, targetWinProb, multiplierDisplay }
    // Only runs started under the old bank-or-forfeit rules fill these in
    blockedPlayerIds: [],
    forfeitedScores: [],
    lastForfeitTryIndex: 0,
    lastTry: null,
    officialResult: null,
  };
}

function finalizeAttempt(state, resultEntry, lastTryEntry = null) {
  state.status = 'complete';
  const effectiveLastTry = lastTryEntry || resultEntry;
  state.lastTry = effectiveLastTry;
  const lastForfeit = state.forfeitedScores.length > 0
    ? state.forfeitedScores[state.forfeitedScores.length - 1]
    : null;
  state.officialResult = {
    status: 'CLEARED',
    cleared: true,
    score: resultEntry.score,
    winProb: resultEntry.winProb,
    // Saved with the run so later changes to the rotation or the bar never move a mastery stamp
    defenseId: getFinal24DailyPuzzle(state.dateKey).defenseId,
    // Any counted (not forfeited) try earns it, even when a riskier try scores higher
    strongClear: state.tries.slice(state.lastForfeitTryIndex || 0).some(isFinal24StrongClear),
    avgUnderdog: resultEntry.avgUnderdog,
    multiplier: resultEntry.multiplier,
    multiplierDisplay: resultEntry.multiplierDisplay,
    formulaText: resultEntry.formulaText,
    playId: resultEntry.playId,
    playName: resultEntry.playName,
    triesUsed: state.triesUsed,
    bestTryNumber: resultEntry.tryNumber ?? state.triesUsed,
    forfeitedScore: lastForfeit,
    made: Boolean(resultEntry.made),
    outcome: resultEntry.replay?.outcome,
    clockLeft: resultEntry.clockLeft ?? 0.4,
    takeaway: resultEntry.takeaway,
    makeChance: resultEntry.makeChance,
    overtimeChance: resultEntry.overtimeChance,
    targetWinProb: resultEntry.targetWinProb,
    ...(effectiveLastTry && effectiveLastTry.tryNumber !== resultEntry.tryNumber
      ? {
          lastTry: {
            tryNumber: effectiveLastTry.tryNumber,
            playId: effectiveLastTry.playId,
            playName: effectiveLastTry.playName,
            winProb: effectiveLastTry.winProb,
            score: effectiveLastTry.score,
            takeaway: effectiveLastTry.takeaway,
            replay: effectiveLastTry.replay,
          },
        }
      : {}),
  };
}

function bestTry(state) {
  return state.tries.slice(state.lastForfeitTryIndex || 0).reduce(
    (acc, cur) =>
      !acc || cur.score > acc.score || (cur.score === acc.score && cur.winProb > acc.winProb) ? cur : acc,
    null
  );
}

// Runs started under the old rules: an undecided try now counts, and a banked run stays final.
export function upgradeFinal24Attempt(state) {
  if (!state || state.version === 'f24-attempt-v2') return state || null;
  state.version = 'f24-attempt-v2';
  state.finished = state.status === 'complete';
  if (state.status === 'pending_decision') finalizeAttempt(state, bestTry(state), state.tries[state.tries.length - 1]);
  delete state.pendingTry;
  return state;
}

export function applyFinal24Action(state, action, { dateKey, now = Date.now() }) {
  if (!state) return null;
  upgradeFinal24Attempt(state);
  const type = action?.type;

  if (type === 'start' || type === 'sync') {
    state.updatedAt = now;
    return { ok: true, attempt: state };
  }

  // 'bank' is what tabs opened before this version send
  if (type === 'finish' || type === 'bank') {
    if (state.status !== 'complete') return { ok: false, error: 'Run a play first.', attempt: state };
    state.finished = true;
    state.updatedAt = now;
    return { ok: true, attempt: state };
  }

  if (state.finished) {
    return { ok: false, error: 'Your official Final 24 run for today is already locked.', attempt: state };
  }

  if (type === 'submit') {
    if (state.triesUsed >= MAX_FINAL24_TRIES) {
      return { ok: false, error: 'All 3 tries are already used for today.', attempt: state };
    }
    const recalledIds = action.recalledIds;
    const puzzle = getFinal24DailyPuzzle(dateKey);

    const check = validateFinal24Submission(puzzle, recalledIds, state.blockedPlayerIds);
    if (!check.ok) {
      return { ok: false, error: check.error, attempt: state };
    }

    const evalRes = evaluateFinal24(puzzle, recalledIds, action.playId);
    const sameFive = (ids) => ids.length === 3 && ids.every((id) => recalledIds.includes(id));
    if (state.tries.some((t) => t.playId === evalRes.playId && sameFive(t.recalledIds))) {
      return { ok: false, error: 'You already ran that lineup and call. Change a player or switch the call.', attempt: state };
    }
    const tryNumber = state.triesUsed + 1;
    const entry = {
      tryNumber,
      recalledIds: [...recalledIds],
      playId: evalRes.playId,
      playName: evalRes.playName,
      playSubtitle: evalRes.playSubtitle,
      winProb: evalRes.winProb,
      avgUnderdog: evalRes.avgUnderdog,
      multiplier: evalRes.multiplier,
      multiplierDisplay: evalRes.multiplierDisplay,
      formulaText: evalRes.formulaText,
      score: evalRes.score,
      makeChance: evalRes.makeChance,
      overtimeChance: evalRes.overtimeChance,
      status: evalRes.status,
      targetWinProb: evalRes.targetWinProb,
      takeaway: evalRes.takeaway,
      roleList: evalRes.roleList,
      recalledBreakdown: evalRes.recalledBreakdown,
      made: evalRes.replay.made,
      clockLeft: evalRes.replay.clockLeft,
      replay: evalRes.replay,
    };

    state.tries.push(entry);
    state.triesUsed = tryNumber;
    state.updatedAt = now;

    finalizeAttempt(state, bestTry(state), entry);
    state.finished = tryNumber >= MAX_FINAL24_TRIES;

    return { ok: true, attempt: state, latestTry: entry };
  }

  return { ok: false, error: 'Invalid Final 24 action.', attempt: state };
}

export function verifyFinal24Leaderboard(dateKey, attemptState) {
  if (!attemptState || attemptState.dateKey !== dateKey || attemptState.status !== 'complete' || !attemptState.officialResult) {
    return null;
  }
  const r = attemptState.officialResult;
  const score = Math.max(0, Math.round(Number(r.score || 0) * 10) / 10);
  const winProb = Math.max(0, Math.min(100, Math.round(Number(r.winProb || 0))));
  return {
    score,
    tiebreaker: winProb,
    cleared: true, // neutral boolean kept solely for DB column compatibility
    meta: {
      cleared: true,
      winProb,
      multiplierDisplay: r.multiplierDisplay || Number(r.multiplier || 1).toFixed(2),
      playName: String(r.playName || '').slice(0, 32),
      triesUsed: Math.max(1, Math.min(3, Math.round(Number(r.triesUsed || 1)))),
      forfeitedScore: r.forfeitedScore != null ? Math.round(Number(r.forfeitedScore) * 10) / 10 : null,
      made: Boolean(r.made),
      outcome: r.outcome,
      clockLeft: Number(r.clockLeft ?? 0.4),
    },
  };
}
