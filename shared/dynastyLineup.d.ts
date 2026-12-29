export const DYNASTY_POSITIONS: readonly ['PG', 'SG', 'SF', 'PF', 'C'];
export const DYNASTY_FLEX_SLOTS: readonly ['G', 'G', 'F', 'F', 'FLEX'];
export interface DynastyRosterPlayer {
  id: string;
  basePlayerKey?: string;
  primaryPos: string;
  eligiblePos?: string[];
  capCost: number;
}
export interface DynastyRosterRule {
  slots?: readonly string[];
  strict?: boolean;
  noPureCentre?: boolean;
  premiumAt?: number;
  maxPremium?: number;
}
export function dynastyIdentity(player: DynastyRosterPlayer): string;
export function pureCentre(player: DynastyRosterPlayer): boolean;
export function slotDynastyPlayers<T extends DynastyRosterPlayer>(players: T[], rule: DynastyRosterRule, wire?: number): ({player: T; slot: string; penalty: number} | null)[] | null;
export function dynastyRosterAllowed<T extends DynastyRosterPlayer>(players: T[], rule: DynastyRosterRule, cap: number, wire?: number): boolean;
export function canCompleteDynastyRoster<T extends DynastyRosterPlayer>(selected: T[], available: T[], rule: DynastyRosterRule, cap: number): boolean;
