export function createEmptyRoster(rosterSize?: number, positionMode?: string): any[];
export function calculateTeamMetrics(roster: any[], oopPenaltyEnabled?: boolean): any;
export function computeMatchupAdjustments(teamA: any, teamB: any, oopPenaltyEnabled?: boolean): {
  deltaA: number;
  deltaB: number;
  matchupEdges: string[];
};
