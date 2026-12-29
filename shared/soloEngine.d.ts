export const ALL_NBA_DIRECTORY: any[];
export const DEEP_CUT_PROMPTS: any[];
export function searchAllPlayers(query: string, excludeIds?: string[], limit?: number): any[];
export function resolveTypedPlayer(rawInput: string, excludeIds?: string[]): {
  status: 'matched' | 'ambiguous' | 'duplicate' | 'not-found';
  player?: any;
  autocorrected?: boolean;
  distance?: number;
  count?: number;
  query?: string;
  options?: any[];
};
export const SHOTCLOCK_V3_START: string;
export function getTodayDateKey(date?: Date): string;
export function getDailyChallengeNumber(dateKey?: string): number;
export function parseHeightInches(h?: string): number;
export function getDeepCutRoundPrompts(opts?: { mode?: string; dateKey?: string; seed?: number | null }): any[];
export function computePlayerRarity(player: any, matchingPlayers: any[]): any;
export function getRarestValidPlayer(prompt: any): {
  rarestAnswer: any | null;
  topRarest: any[];
  matchCount: number;
};
export function evaluateDeepCutAnswer(prompt: any, playerId: string | null, usedPlayerIds?: string[]): any;
export function formatRarityOdds(totalMultiplier: number): string;
export function getDeepCutRank(totalPoints: number, hits: number): { label: string; tone: string };
export function buildDeepCutShareText(opts: any): string;
export function buildDailySalaryCapBoard(dateKey?: string): any[];
export function simulateDailyCapSeason(selectedPlayers: any[], boardTiers: any[], dateKey?: string, cap?: number): any;
export function buildGauntletBosses(dateKey?: string): any[];
export function simulateGauntletSeries(userSquadByPos: Record<string, any>, boss: any, roundIdx?: number, seedKey?: string): any;
export function buildGauntletShareText(opts: any): string;
export function buildDynastyBoss(roundNumber?: number, seedKey?: string, excludeIds?: string[]): any;
export function simulateDynastySeries(
  userSquadByPos: Record<string, any>,
  boss: any,
  roundNumber?: number,
  seedKey?: string,
  userChemBonus?: number
): any;
export function buildDynastyShareText(opts: any): string;
