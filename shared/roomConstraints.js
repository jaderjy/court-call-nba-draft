// Zero-dependency shared room constraint helpers used by both server & Lobby UI.

export function getMaxRosterSizeForRoom(mode, activeDrafterCount = 2, { salaryCapExclusive = false } = {}) {
  const d = Math.max(2, Math.round(Number(activeDrafterCount) || 2));
  if (mode === 'salary-cap') {
    return salaryCapExclusive ? (d <= 3 ? 7 : d === 4 ? 6 : 5) : 7;
  }
  return d <= 3 ? 10 : d === 4 ? 8 : 7;
}

export function getMinBudgetForSettings(mode, rosterSize = 5, budgetRule = 'shorts-zero') {
  const r = Math.max(5, Math.min(10, Math.round(Number(rosterSize) || 5)));
  if (mode === 'salary-cap') {
    return Math.max(10, r * 2); // 5P -> $10, 6P -> $12, 7P -> $14
  }
  if (budgetRule === 'reserve-one') {
    return Math.max(10, r);
  }
  return 10;
}

export function getMinPoolSizeForDraft(mode, activeDrafterCount = 2, rosterSize = 5, { salaryCapExclusive = false } = {}) {
  if (mode === 'deep-cut-duel') return 0;
  const d = Math.max(2, Math.round(Number(activeDrafterCount) || 2));
  const r = Math.max(5, Math.min(10, Math.round(Number(rosterSize) || 5)));
  if (mode === 'salary-cap') {
    return salaryCapExclusive ? Math.max(25, d * r + 8) : 25;
  }
  return Math.ceil(d * r * 1.25);
}
