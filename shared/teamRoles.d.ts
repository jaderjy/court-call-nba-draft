export type TeamRole = 'primary' | 'secondary' | 'stopper';
export interface TeamRoles {
  primaryId: string | null;
  secondaryId: string | null;
  stopperId: string | null;
}
export const ROLE_TIP: string;
export const MIN_ROLE_MINUTES: number;
export function roleCandidates<P>(roster: readonly { isBench?: boolean; minutes?: number; pick?: { player: P } | null }[], options?: { minutesEnabled?: boolean }): P[];
export function assignRole(roles: TeamRoles, role: TeamRole, playerId: string): TeamRoles;
