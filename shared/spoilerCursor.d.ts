export type ShowdownCursorStage = 'regular' | 'finals' | 'final';

export interface ShowdownCursor {
  matchId: string | null;
  stage: ShowdownCursorStage;
  gameIdx: number;
  playIdx: number;
}

export type SpoilerVisibility = 'visible' | 'silent-hold' | 'hidden-later-game';

export const STAGE_RANK: Readonly<Record<ShowdownCursorStage, number>>;
export const GAME_END_PLAY_IDX: number;
export const FINAL_GAME_IDX: number;

export function normalizeShowdownCursor(
  raw: unknown,
  fallbackMatchId?: string | null
): ShowdownCursor | null;

export function compareShowdownCursors(
  a: ShowdownCursor | null | undefined,
  b: ShowdownCursor | null | undefined
): -1 | 0 | 1;

export function clampShowdownCursor(
  candidate: ShowdownCursor | null,
  ceiling: ShowdownCursor | null
): ShowdownCursor | null;

export function classifySpoilerVisibility(
  msgCursor: ShowdownCursor | null | undefined,
  viewerCursor: ShowdownCursor | null | undefined,
  currentMatchId?: string | null
): SpoilerVisibility;

export function containsMatchRecapLink(text: unknown): boolean;
