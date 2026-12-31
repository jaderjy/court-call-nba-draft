export const STAGE_RANK = Object.freeze({
  regular: 0,
  finals: 1,
  final: 2,
});

export const GAME_END_PLAY_IDX = 999999;
export const FINAL_GAME_IDX = 999;

const MATCH_RECAP_RE = /\/match\/[a-z0-9_-]+/i;

function toNonNegInt(value, fallback = 0) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.floor(n);
}

/**
 * Validate and normalize a showdown playback cursor.
 * Returns null if raw is missing or does not contain a recognized stage.
 */
export function normalizeShowdownCursor(raw, fallbackMatchId = null) {
  if (!raw || typeof raw !== 'object') return null;
  const stage = raw.stage;
  if (stage !== 'regular' && stage !== 'finals' && stage !== 'final') {
    return null;
  }
  const matchId =
    typeof raw.matchId === 'string' && raw.matchId.trim()
      ? raw.matchId.trim().slice(0, 64)
      : typeof fallbackMatchId === 'string' && fallbackMatchId.trim()
      ? fallbackMatchId.trim().slice(0, 64)
      : null;

  if (stage === 'final') {
    return {
      matchId,
      stage: 'final',
      gameIdx: FINAL_GAME_IDX,
      playIdx: GAME_END_PLAY_IDX,
    };
  }

  return {
    matchId,
    stage,
    gameIdx: Math.min(FINAL_GAME_IDX, toNonNegInt(raw.gameIdx, 0)),
    playIdx: Math.min(GAME_END_PLAY_IDX, toNonNegInt(raw.playIdx, 0)),
  };
}

/**
 * Compare two normalized showdown cursors.
 * Returns -1 if a < b, 0 if equal, 1 if a > b.
 */
export function compareShowdownCursors(a, b) {
  const rankA = STAGE_RANK[a?.stage] ?? -1;
  const rankB = STAGE_RANK[b?.stage] ?? -1;
  if (rankA !== rankB) return rankA < rankB ? -1 : 1;

  const gameA = toNonNegInt(a?.gameIdx, 0);
  const gameB = toNonNegInt(b?.gameIdx, 0);
  if (gameA !== gameB) return gameA < gameB ? -1 : 1;

  const playA = toNonNegInt(a?.playIdx, 0);
  const playB = toNonNegInt(b?.playIdx, 0);
  if (playA !== playB) return playA < playB ? -1 : 1;

  return 0;
}

/**
 * Clamp candidate cursor so it never exceeds ceiling.
 */
export function clampShowdownCursor(candidate, ceiling) {
  if (!ceiling) return candidate;
  if (!candidate) return ceiling;
  return compareShowdownCursors(candidate, ceiling) > 0 ? ceiling : candidate;
}

/**
 * Determine whether a message/reaction stamped with msgCursor is visible
 * to a viewer currently at viewerCursor.
 *
 * Returns:
 * - 'visible'           : safe to deliver/render immediately
 * - 'silent-hold'       : same stage & game, ahead by play/speed — hold silently (NO notice)
 * - 'hidden-later-game' : later stage/game or final — strip text & increment quarantine count
 */
export function classifySpoilerVisibility(msgCursor, viewerCursor, currentMatchId = null) {
  if (!msgCursor) return 'visible';
  if (currentMatchId && msgCursor.matchId && msgCursor.matchId !== currentMatchId) {
    return 'visible';
  }
  if (!viewerCursor) return 'hidden-later-game';

  const cmp = compareShowdownCursors(msgCursor, viewerCursor);
  if (cmp <= 0) return 'visible';

  if (msgCursor.stage === viewerCursor.stage && msgCursor.gameIdx === viewerCursor.gameIdx) {
    return 'silent-hold';
  }
  return 'hidden-later-game';
}

export function containsMatchRecapLink(text) {
  return MATCH_RECAP_RE.test(String(text || ''));
}
