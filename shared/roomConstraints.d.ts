export function getMaxRosterSizeForRoom(
  mode: string,
  activeDrafterCount?: number,
  options?: { salaryCapExclusive?: boolean }
): number;

export function getMinBudgetForSettings(
  mode: string,
  rosterSize?: number,
  budgetRule?: string
): number;

export function getMinPoolSizeForDraft(
  mode: string,
  activeDrafterCount?: number,
  rosterSize?: number,
  options?: { salaryCapExclusive?: boolean }
): number;
