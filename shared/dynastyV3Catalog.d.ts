export interface DynastyCapRule {
  budget?: number;
  smallerRaise?: boolean;
  name?: string;
}

export interface DynastyCoverageOption {
  id: 'drop' | 'switch' | 'blitz';
  label: string;
  stops: string;
  givesUp: string;
  subtitle: string;
}

export const COVERAGES_V3: readonly DynastyCoverageOption[];

export function capForRound(round: number, rule?: DynastyCapRule | null, curveId?: string): number;
export function capChangeNote(round: number, rule?: DynastyCapRule | null, curveId?: string): { raise: number; note: string };
