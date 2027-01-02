// Server-authoritative state machine and response serializer for Final 24 card draft runs.
// Server only. Never import from src/.

import {
  FINAL24_DRAFT_CALLS,
  FINAL24_DRAFT_VERSION,
  heightLabel,
  playerGrades,
  publicCard,
  scorePlay,
} from './final24Draft.js';
import { resolveDefense } from '../shared/final24Engine.js';
import { ALL_NBA_DIRECTORY } from '../shared/soloEngine.js';
import { FINAL24_SEASON_STATS } from './final24SeasonStats.js';

export const FINAL24_DRAFT_RUN_VERSION = 'f24-draft-run-v1';

export const FINAL24_DRAFT_CALL_NAMES = {
  three: 'Go for the Win (3)',
  two: 'Play for Overtime (2)',
};

const DIRECTORY_BY_ID = new Map(ALL_NBA_DIRECTORY.map((entry) => [entry.id, entry]));

// Lineups run guard to center. The 2017 Warriors are the exception: Green was the big, not Iguodala.
const DEFENDER_SPOTS = { '2017-gsw': ['G', 'G', 'F', 'C', 'F'] };

export function defenderPositions(def) {
  return DEFENDER_SPOTS[def.id] || def.players.map((p) => (p.pos === 'C' ? 'C' : p.pos.endsWith('G') ? 'G' : 'F'));
}

/** "Bobby Jones (1976–85)" is only needed in search, where two players share a name. */
export const defenderName = (p) => (p.displayName || p.name).replace(/\s*\(.*\)$/, '');

function publicDefense(defenseId) {
  const def = resolveDefense(defenseId);
  return {
    id: def.id,
    name: def.name,
    fullName: def.fullName,
    coverage: def.coverage,
    players: def.players.map(defenderName),
    positions: defenderPositions(def),
    heights: def.players.map((p) => heightLabel(p.sim.heightIn)),
  };
}

export function playerSeasonStats(id) {
  const entry = DIRECTORY_BY_ID.get(id);
  const nbaId = entry?.nbaId ?? (typeof id === 'string' && id.startsWith('nba_') ? Number(id.slice(4)) : null);
  const row = nbaId != null ? FINAL24_SEASON_STATS[nbaId] : null;
  if (!row) return {};
  const [, ppg, rpg, apg, threePct] = row;
  return { ppg, rpg, apg, threePct };
}

function bestScreenerId(puzzle, fiveIds, shooterId, setUpId) {
  let bestId = null;
  let bestVal = -1;
  for (const id of fiveIds) {
    if (id === shooterId || id === setUpId) continue;
    const val = puzzle.values?.[id]?.screening ?? -1;
    if (val > bestVal) {
      bestVal = val;
      bestId = id;
    }
  }
  return bestId;
}

function buildOfficialResult(puzzle, run, finalPlay) {
  return {
    status: 'CLEARED',
    cleared: true,
    score: finalPlay.score,
    beats: finalPlay.beats,
    triesUsed: run.plays.length,
    call: finalPlay.call,
    shooterId: finalPlay.shooterId,
    picks: [...finalPlay.picks],
    defenseId: puzzle.defense.id,
  };
}

export function newFinal24DraftRun(dateKey, now = Date.now()) {
  return {
    version: FINAL24_DRAFT_RUN_VERSION,
    dateKey,
    stage: 'round1',
    picks: [],
    plays: [],
    gaveUp: false,
    droppedId: null,
    tookId: null,
    status: 'active',
    officialResult: null,
    startedAt: now,
    updatedAt: now,
    revision: 0,
  };
}

// The new rules can switch on partway through a day, so a saved attempt may belong to the old game.
export const isFinal24DraftRun = (state) => state?.version === FINAL24_DRAFT_RUN_VERSION;

export function applyFinal24DraftAction(puzzle, run, action, { now = Date.now() } = {}) {
  if (!run) return null;
  const type = String(action?.type || '');

  if (!isFinal24DraftRun(run)) {
    if (type !== 'start' && !(type === 'pick' && Number(action?.round) === 1)) return null;
    // Replace it in place, because the store saves this same object when its revision changes.
    const revision = (Number(run.revision) || 0) + 1;
    for (const key of Object.keys(run)) delete run[key];
    Object.assign(run, newFinal24DraftRun(puzzle.dateKey, now), { revision });
  }

  if (type === 'start') {
    return { ok: true, idempotent: true, run };
  }

  if (type === 'pick') {
    const round = Number(action?.round);
    const playerId = String(action?.playerId || '');
    if (![1, 2, 3].includes(round) || !playerId) {
      return { ok: false, status: 400, error: 'Invalid round or player.', run };
    }
    const origPicks = run.plays.length > 0 ? run.plays[0].picks : run.picks;
    if (origPicks.length >= round) {
      if (origPicks[round - 1] === playerId) {
        return { ok: true, idempotent: true, run };
      }
      return { ok: false, status: 409, error: 'That round is already picked.', run };
    }
    if (run.stage !== `round${round}`) {
      return { ok: false, status: 409, error: 'Out of order.', run };
    }
    if (!puzzle.rounds[round - 1].includes(playerId)) {
      return { ok: false, status: 400, error: 'That player is not in this round.', run };
    }
    run.picks.push(playerId);
    run.stage = round < 3 ? `round${round + 1}` : 'setup1';
    run.revision += 1;
    run.updatedAt = now;
    return { ok: true, run };
  }

  if (type === 'play') {
    const attempt = Number(action?.attempt);
    const shooterId = String(action?.shooterId || '');
    const call = String(action?.call || '');
    if (attempt !== 1 && attempt !== 2) {
      return { ok: false, status: 400, error: 'Invalid attempt.', run };
    }
    if (!FINAL24_DRAFT_CALLS.includes(call)) {
      return { ok: false, status: 400, error: 'Invalid call.', run };
    }

    if (attempt === 1 && run.plays.length >= 1) {
      if (run.plays[0].shooterId === shooterId && run.plays[0].call === call) {
        return { ok: true, idempotent: true, run };
      }
      return { ok: false, status: 409, error: 'First play is already locked.', run };
    }
    if (attempt === 2 && run.plays.length >= 2) {
      if (run.plays[1].shooterId === shooterId && run.plays[1].call === call) {
        return { ok: true, idempotent: true, run };
      }
      return { ok: false, status: 409, error: 'Second play is already locked.', run };
    }

    if (attempt === 1 && run.stage !== 'setup1') {
      return { ok: false, status: 409, error: 'Finish picking your team first.', run };
    }
    if (attempt === 2 && run.stage !== 'second' && run.stage !== 'setup2') {
      return { ok: false, status: 409, error: 'Not ready for the second play.', run };
    }

    const fiveIds = [...puzzle.locked, ...run.picks];
    if (!fiveIds.includes(shooterId)) {
      return { ok: false, status: 400, error: 'Shooter must be in your five.', run };
    }

    if (attempt === 2) {
      const p1 = run.plays[0];
      const sameFive = p1
        && p1.picks.length === run.picks.length
        && p1.picks.every((id) => run.picks.includes(id));
      if (sameFive && p1.shooterId === shooterId && p1.call === call) {
        return { ok: false, status: 400, error: 'Change something first.', run };
      }
    }

    const scored = scorePlay(puzzle, { picks: run.picks, shooterId, call });
    const entry = {
      attempt,
      picks: [...run.picks],
      shooterId,
      call,
      score: scored.score,
      beats: scored.beats,
      review: scored.review,
    };
    run.plays.push(entry);
    run.revision += 1;
    run.updatedAt = now;

    if (attempt === 1) {
      run.stage = 'review';
      return { ok: true, run, firstPlayJustCompleted: true };
    }

    run.stage = 'done';
    run.status = 'complete';
    run.officialResult = buildOfficialResult(puzzle, run, entry);
    return { ok: true, run };
  }

  if (type === 'keep') {
    if (run.stage === 'done' && !run.gaveUp) {
      return { ok: true, idempotent: true, run };
    }
    if (run.stage !== 'review') {
      return { ok: false, status: 409, error: 'Nothing to keep right now.', run };
    }
    const play1 = run.plays[0];
    run.stage = 'done';
    run.status = 'complete';
    run.officialResult = buildOfficialResult(puzzle, run, play1);
    run.revision += 1;
    run.updatedAt = now;
    return { ok: true, run };
  }

  if (type === 'giveUp') {
    if (run.gaveUp) {
      return { ok: true, idempotent: true, run };
    }
    if (run.stage !== 'review') {
      return { ok: false, status: 409, error: 'Cannot give up right now.', run };
    }
    run.gaveUp = true;
    run.stage = 'second';
    run.revision += 1;
    run.updatedAt = now;
    return { ok: true, run };
  }

  if (type === 'drop') {
    const playerId = String(action?.playerId || '');
    if (!playerId) {
      return { ok: false, status: 400, error: 'Choose a pick to give up.', run };
    }
    if (run.droppedId === playerId) {
      return { ok: true, idempotent: true, run };
    }
    if (run.stage !== 'second') {
      return { ok: false, status: 409, error: 'Cannot give up a pick right now.', run };
    }
    if (!run.picks.includes(playerId)) {
      return { ok: false, status: 400, error: 'Choose one of your three picks to give up.', run };
    }
    run.droppedId = playerId;
    run.picks = run.picks.filter((id) => id !== playerId);
    run.stage = 'pack';
    run.revision += 1;
    run.updatedAt = now;
    return { ok: true, run };
  }

  if (type === 'take') {
    const playerId = String(action?.playerId || '');
    if (!playerId) {
      return { ok: false, status: 400, error: 'Choose a card from the pack.', run };
    }
    if (run.tookId === playerId) {
      return { ok: true, idempotent: true, run };
    }
    if (run.stage !== 'pack') {
      return { ok: false, status: 409, error: 'Not choosing from the pack right now.', run };
    }
    if (!puzzle.pack.includes(playerId)) {
      return { ok: false, status: 400, error: 'That player is not in the pack.', run };
    }
    run.tookId = playerId;
    run.picks = [...run.picks, playerId];
    run.stage = 'setup2';
    run.revision += 1;
    run.updatedAt = now;
    return { ok: true, run };
  }

  return { ok: false, status: 400, error: 'Invalid Final 24 action.', run };
}

/**
 * The only function allowed to serialize a Final 24 draft run for the browser.
 * Never leaks later rounds, the pack before `pack`, the given-up score before `done`,
 * grades/stats before `done`, or raw formula results (`puzzle.key.results`, `puzzle.values`).
 */
export function viewRun(puzzle, run) {
  const effectiveRun = run || newFinal24DraftRun(puzzle.dateKey ?? null);
  const out = {
    version: FINAL24_DRAFT_VERSION,
    dateKey: puzzle.dateKey ?? null,
    challengeNumber: puzzle.challengeNumber ?? null,
    defense: publicDefense(puzzle.defense.id),
    locked: puzzle.locked.map(publicCard),
    stage: effectiveRun.stage,
    status: effectiveRun.status,
    picks: effectiveRun.picks.map(publicCard),
    gaveUp: Boolean(effectiveRun.gaveUp),
    droppedId: effectiveRun.droppedId || null,
    tookId: effectiveRun.tookId || null,
    revision: effectiveRun.revision ?? 0,
    calls: { ...FINAL24_DRAFT_CALL_NAMES },
  };

  if (effectiveRun.stage === 'round1') {
    out.round = 1;
    out.options = puzzle.rounds[0].map(publicCard);
  } else if (effectiveRun.stage === 'round2') {
    out.round = 2;
    out.options = puzzle.rounds[1].map(publicCard);
  } else if (effectiveRun.stage === 'round3') {
    out.round = 3;
    out.options = puzzle.rounds[2].map(publicCard);
  } else if (effectiveRun.stage === 'review' && !effectiveRun.gaveUp && effectiveRun.plays[0]) {
    const play1 = effectiveRun.plays[0];
    out.review = {
      score: play1.score,
      beats: play1.beats,
      histogram: [...puzzle.key.histogram],
      shooterId: play1.shooterId,
      call: play1.call,
      callName: FINAL24_DRAFT_CALL_NAMES[play1.call],
    };
  } else if (effectiveRun.stage === 'second' && effectiveRun.plays[0]) {
    const play1 = effectiveRun.plays[0];
    out.firstChoice = {
      shooterId: play1.shooterId,
      call: play1.call,
    };
  } else if (effectiveRun.stage === 'pack') {
    out.pack = puzzle.pack.map(publicCard);
    out.droppedCard = effectiveRun.droppedId ? publicCard(effectiveRun.droppedId) : null;
  } else if (effectiveRun.stage === 'setup2') {
    out.droppedCard = effectiveRun.droppedId ? publicCard(effectiveRun.droppedId) : null;
    out.tookCard = effectiveRun.tookId ? publicCard(effectiveRun.tookId) : null;
  } else if (effectiveRun.stage === 'done' && effectiveRun.plays.length > 0) {
    const finalPlay = effectiveRun.plays[effectiveRun.plays.length - 1];
    const finalFiveIds = [...puzzle.locked, ...finalPlay.picks];
    const screenerId = bestScreenerId(puzzle, finalFiveIds, finalPlay.shooterId, finalPlay.review.setUpId);
    const seenEntries = [
      ...puzzle.locked.map((id) => ({ id, source: 'locked' })),
      ...puzzle.rounds[0].map((id) => ({ id, source: 'round1' })),
      ...puzzle.rounds[1].map((id) => ({ id, source: 'round2' })),
      ...puzzle.rounds[2].map((id) => ({ id, source: 'round3' })),
      ...(effectiveRun.droppedId ? puzzle.pack.map((id) => ({ id, source: 'pack' })) : []),
    ];
    const finalPickSet = new Set(finalFiveIds);

    out.final = {
      score: finalPlay.score,
      beats: finalPlay.beats,
      triesUsed: effectiveRun.plays.length,
      histogram: [...puzzle.key.histogram],
      call: finalPlay.call,
      callName: FINAL24_DRAFT_CALL_NAMES[finalPlay.call],
      shooterId: finalPlay.shooterId,
      shooterName: publicCard(finalPlay.shooterId).name,
      five: finalFiveIds.map(publicCard),
      givenUpScore: effectiveRun.gaveUp ? effectiveRun.plays[0].score : null,
      plays: effectiveRun.plays.map((p) => ({
        attempt: p.attempt,
        score: p.score,
        beats: p.beats,
        call: p.call,
        callName: FINAL24_DRAFT_CALL_NAMES[p.call],
        shooterId: p.shooterId,
        shooterName: publicCard(p.shooterId).name,
        picks: [...p.picks],
      })),
      parts: { ...finalPlay.review.parts },
      averages: { ...finalPlay.review.averages },
      reason: {
        ...finalPlay.review.reason,
        setUpId: finalPlay.review.setUpId,
        setUpName: publicCard(finalPlay.review.setUpId).name,
        shooterId: finalPlay.shooterId,
        shooterName: publicCard(finalPlay.shooterId).name,
        screenerId,
        screenerName: screenerId ? publicCard(screenerId).name : null,
      },
      bestPlay: {
        five: [...puzzle.locked, ...puzzle.key.best.picks].map(publicCard),
        picks: puzzle.key.best.picks.map(publicCard),
        shooterId: puzzle.key.best.shooterId,
        shooterName: publicCard(puzzle.key.best.shooterId).name,
        call: puzzle.key.best.call,
        callName: FINAL24_DRAFT_CALL_NAMES[puzzle.key.best.call],
      },
      cardsSeen: seenEntries.map(({ id, source }) => ({
        ...publicCard(id),
        source,
        picked: finalPickSet.has(id),
        dropped: id === effectiveRun.droppedId,
        grades: playerGrades({ values: puzzle.values[id] }),
        stats: playerSeasonStats(id),
      })),
    };
  }

  return out;
}

export function verifyFinal24DraftLeaderboard(dateKey, attemptState) {
  if (
    !attemptState
    || attemptState.version !== FINAL24_DRAFT_RUN_VERSION
    || attemptState.dateKey !== dateKey
    || attemptState.status !== 'complete'
    || !attemptState.officialResult
  ) {
    return null;
  }
  const r = attemptState.officialResult;
  const score = Math.max(0, Math.min(100, Math.round(Number(r.score || 0))));
  const beats = Math.max(0, Math.min(100, Math.round(Number(r.beats || 0))));
  const triesUsed = Math.max(1, Math.min(2, Math.round(Number(r.triesUsed || 1))));
  return {
    score,
    tiebreaker: 0,
    cleared: true,
    meta: {
      version: FINAL24_DRAFT_VERSION,
      beats,
      triesUsed,
    },
  };
}

