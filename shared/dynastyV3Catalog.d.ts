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
export const DYNASTY_STRATEGY_START: string;
export const STRATEGY_CAP_CURVE: string;
export function usesStrategyRules(mode: string, dateKey?: string | null): boolean;
export function returningPrice(price: number): number;
