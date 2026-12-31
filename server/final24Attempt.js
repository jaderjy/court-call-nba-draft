// Server-authoritative Final 24 daily attempt state machine
// Enforces: 3 tries/day, Bank vs Forfeit & Replay (permanent discard + blocked trio IDs),
// Try 3 auto-lock, and strict status-first leaderboard verification.

import {
  evaluateFinal24,
  getFinal24DailyPuzzle,
  validateFinal24Submission,
} from '../shared/final24Engine.js';

export const MAX_FINAL24_TRIES = 3;

export function newFinal24Attempt(dateKey, now = Date.now()) {
  return {
    version: 'f24-attempt-v1',
    dateKey,
    startedAt: now,
    updatedAt: now,
    status: 'active', // 'active' | 'pending_decision' | 'complete'
    triesUsed: 0,
    tries: [], // array of { tryNumber, recalledIds, playId, playName, winProb, avgUnderdog, multiplier, score, status, takeaway, made, clockLeft, replay, roleList, recalledBreakdown, formulaText, targetWinProb, multiplierDisplay }
    pendingTry: null,
    blockedPlayerIds: [],
    forfeitedScores: [],
    lastForfeitTryIndex: 0, // official SHORT fallback considers only tries[lastForfeitTryIndex..]
    lastTry: null,
    officialResult: null,
  };
}

function finalizeAttempt(state, resultEntry, lastTryEntry = null) {
  state.status = 'complete';
  state.pendingTry = null;
  const effectiveLastTry = lastTryEntry || resultEntry;
  state.lastTry = effectiveLastTry;
  const lastForfeit = state.forfeitedScores.length > 0
    ? state.forfeitedScores[state.forfeitedScores.length - 1]
    : null;
  state.officialResult = {
    status: resultEntry.status,
    cleared: resultEntry.status === 'CLEARED',
    score: resultEntry.score,
    winProb: resultEntry.winProb,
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
    clockLeft: resultEntry.clockLeft ?? 0.4,
    takeaway: resultEntry.takeaway,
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

export function applyFinal24Action(state, action, { dateKey, now = Date.now() }) {
  if (!state) return null;
  const type = action?.type;

  if (type === 'start' || type === 'sync') {
    state.updatedAt = now;
    return { ok: true, attempt: state };
  }

  if (state.status === 'complete') {
    return { ok: false, error: 'Your official Final 24 run for today is already locked.', attempt: state };
  }

  if (type === 'bank') {
    if (state.status !== 'pending_decision' || !state.pendingTry) {
      return { ok: false, error: 'No cleared try waiting to bank.', attempt: state };
    }
    finalizeAttempt(state, state.pendingTry);
    state.updatedAt = now;
    return { ok: true, attempt: state };
  }

  if (type === 'forfeit') {
    if (state.status !== 'pending_decision' || !state.pendingTry) {
      return { ok: false, error: 'No cleared try to forfeit.', attempt: state };
    }
    if (state.triesUsed >= MAX_FINAL24_TRIES) {
      return { ok: false, error: 'No tries left — Try 3 locks automatically.', attempt: state };
    }
    // Permanently discard this win & score and block all 3 recalled players for remaining tries!
    const dropped = state.pendingTry;
    state.forfeitedScores.push(dropped.score);
    const blockedSet = new Set(state.blockedPlayerIds || []);
    for (const id of dropped.recalledIds || []) blockedSet.add(id);
    state.blockedPlayerIds = [...blockedSet];
    state.lastForfeitTryIndex = state.tries.length;
    state.pendingTry = null;
    state.officialResult = null;
    state.status = 'active';
    state.updatedAt = now;
    return { ok: true, attempt: state };
  }

  if (type === 'submit') {
    if (state.status === 'pending_decision') {
      return { ok: false, error: 'Bank or forfeit your cleared try before running again.', attempt: state };
    }
    if (state.triesUsed >= MAX_FINAL24_TRIES) {
      return { ok: false, error: 'All 3 tries are already used for today.', attempt: state };
    }
    const recalledIds = action.recalledIds;
    const playId = ['flare', 'pnr', 'iso'].includes(action.playId) ? action.playId : 'flare';
    const puzzle = getFinal24DailyPuzzle(dateKey);

    const check = validateFinal24Submission(puzzle, recalledIds, state.blockedPlayerIds);
    if (!check.ok) {
      return { ok: false, error: check.error, attempt: state };
    }

    const evalRes = evaluateFinal24(puzzle, recalledIds, playId);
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

    if (tryNumber === MAX_FINAL24_TRIES) {
      // Try 3 locks automatically: official = Try 3 if CLEARED, else highest-scoring attempt since last forfeit!
      if (entry.status === 'CLEARED') {
        finalizeAttempt(state, entry, entry);
      } else {
        const eligible = state.tries.slice(state.lastForfeitTryIndex || 0);
        const best = eligible.reduce((acc, cur) => (!acc || cur.score > acc.score || (cur.score === acc.score && cur.winProb > acc.winProb) ? cur : acc), entry);
        finalizeAttempt(state, { ...best, status: 'SHORT' }, entry);
      }
    } else if (entry.status === 'CLEARED') {
      // Try 1 or 2 CLEARED -> explicit Bank vs Forfeit & Replay decision
      state.pendingTry = entry;
      state.status = 'pending_decision';
    } else {
      // SHORT on Try 1 or 2 -> advance to next try (can freely reuse/swap players!)
      state.status = 'active';
    }

    return { ok: true, attempt: state, latestTry: entry };
  }

  return { ok: false, error: 'Invalid Final 24 action.', attempt: state };
}

export function verifyFinal24Leaderboard(dateKey, attemptState) {
  if (!attemptState || attemptState.dateKey !== dateKey || attemptState.status !== 'complete' || !attemptState.officialResult) {
    return null;
  }
  const r = attemptState.officialResult;
  const cleared = r.status === 'CLEARED' && r.winProb >= (r.targetWinProb ?? 50);
  const score = Math.max(0, Math.round(Number(r.score || 0) * 10) / 10);
  const winProb = Math.max(0, Math.min(100, Math.round(Number(r.winProb || 0))));
  return {
    score,
    tiebreaker: winProb,
    cleared,
    meta: {
      cleared,
      status: cleared ? 'CLEARED' : 'SHORT',
      winProb,
      multiplierDisplay: r.multiplierDisplay || Number(r.multiplier || 1).toFixed(2),
      playName: String(r.playName || '').slice(0, 32),
      triesUsed: Math.max(1, Math.min(3, Math.round(Number(r.triesUsed || 1)))),
      forfeitedScore: r.forfeitedScore != null ? Math.round(Number(r.forfeitedScore) * 10) / 10 : null,
      made: Boolean(r.made),
      clockLeft: Number(r.clockLeft ?? 0.4),
    },
  };
}
