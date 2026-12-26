export function createEmptyRoster(rosterSize?: number, positionMode?: string): any[];
export function optimizeRosterMinutes(roster: any[], options?: { injuriesEnabled?: boolean }): number[];
export function calculateTeamMetrics(roster: any[], oopPenaltyEnabled?: boolean): any;
export function getPlayerBallProfile(player: any): any;
export function evaluateBenchUnit(roster: any[], oopPenaltyEnabled?: boolean): any;
export function getDefaultClosingSlots(roster: any[]): number[];
export function normalizeClosingSlots(closingSlots: any, rosterLength?: number): number[];
export function evaluateClosingFive(roster: any[], closingSlots?: number[] | null, oopPenaltyEnabled?: boolean): any;
export function buildSeriesTakeaways(teamA: any, teamB: any, seriesResult: any, oopPenaltyEnabled?: boolean): string[];
export function computeMatchupAdjustments(teamA: any, teamB: any, oopPenaltyEnabled?: boolean): {
  deltaA: number;
  deltaB: number;
  matchupEdges: string[];
};
