export interface DynastyCapRule {
  budget?: number;
  smallerRaise?: boolean;
}

export function capForRound(round: number, rule?: DynastyCapRule | null, curveId?: string): number;
