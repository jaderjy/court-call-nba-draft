export const DYNASTY_SLOTS: readonly ['G', 'G', 'F', 'F', 'FLEX'];
export const BOARD_POS_COLS: readonly ['PG', 'SG', 'SF', 'PF', 'C'];
export const MAX_HELD_PERKS: number;
export const MAX_CAP_LIMIT: number;
export const MAX_MOMENTUM: number;
export const DYNASTY_HOUSE_RULES: any[];
export const DYNASTY_PERKS: any[];
export const DYNASTY_SCHEMES: any[];
export const BOSS_ARCHETYPES: any[];
export const BOSS_TARGET_OVR: Record<number, number>;
export const MID_SERIES_ADJUSTMENTS: any[];
export const CLUTCH_CALLS: any[];

export function sha256Words(input: string): number[];
export function sha256Hex(input: string): string;
export function createSeededRng(seedString: string): () => number;
export function seededShuffleV2<T>(list: T[], rng: () => number): T[];
export function getDynastyPlayerById(id: string): any | null;
export function getDualPosLabel(player: any): string | null;
export function evaluateDynastySlotFit(
  player: any,
  slotType: string,
  opts?: { draftWireTier?: number }
): {
  fit: 'empty' | 'natural' | 'stretch' | 'severe';
  tier: number;
  penalty: number;
  rawPenalty: number;
  severe: boolean;
  label: string;
};
export function optimizeDynastySlots(players: any[], opts?: { draftWireTier?: number }): (any | null)[];
export function getDailyHouseRule(seedKey?: string): any;
export function getStartingCapForRule(houseRule: any): number;
export function getCapRewardForWin(roundCompleted: number, houseRule: any): number;
export function getModifierMeta(id: string): any | null;
export function evaluatePerkCondition(
  perkId: string,
  slottedPlayers: any[]
): { conditional: boolean; active: boolean; needLabel: string };
export function getPerkTier(perks: any[], perkId: string): number;
export function getMaxContinuityStacks(perks: any[]): number;
export function getContinuityPerStack(perks: any[]): number;
export function getBossTargetOvr(round: number): number;
export function getRoundMeta(round: number): {
  round: number;
  act: number;
  stage: string;
  short: string;
  awardsRing: boolean;
  ringLabel: string | null;
};
export function getStageReachedLabel(round: number): string;
export function getDynastyBoard(mode?: 'daily' | 'random', seedKey?: string): any[];
export function flattenBoardPlayers(tiers: any[]): any[];
export function sanitizePlayerForClient(player: any): any;
export function sanitizeBoardForClient(tiers: any[]): any[];
export function buildDynastyV2Boss(
  round?: number,
  seedKey?: string,
  opts?: { excludeIds?: string[]; baseBoardPlayers?: any[] | null }
): any;
export function sanitizeBossForClient(boss: any): any;
export function buildOffseasonOffers(opts: {
  nextRound: number;
  seedKey?: string;
  nextBoss: any;
  baseBoardIds?: string[];
  recruitedFaIds?: string[];
  previousOfferedFaIds?: string[];
  heldPerks?: any[];
  heldScheme?: any;
}): { nextRound: number; perkOffers: any[]; faOffers: any[] };
export function updateContinuityAfterRound(
  prevMap: Record<string, number>,
  slottedPlayers: any[],
  maxStacks?: number
): Record<string, number>;
export function evaluateDynastyMatchup(params: any): any;
export function buildSeriesBoxScore(slottedPlayers: any[], bossSquad: any[], games: any[], won: boolean): any;
export function simulateSeriesBeat1(params: any, rng: () => number): any;
export function simulateSeriesBeat2(beat1State: any, params: any, adjustmentId: string, rng: () => number): any;
export function simulateSeriesBeat3(beat2State: any, params: any, clutchCallId: string, rng: () => number): any;
export function buildDynastyV2ShareText(opts: {
  mode?: 'daily' | 'random';
  challengeNum?: number;
  rings?: number;
  furthestRound?: number;
  stageLabel?: string | null;
  totalWins?: number;
  totalLosses?: number;
  roundResults?: any[];
  perks?: any[];
  scheme?: any;
  houseRule?: any;
  challengeUrl?: string;
}): string;
