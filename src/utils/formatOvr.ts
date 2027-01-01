/** Team ratings always show one decimal, so 91 reads as 91.0 beside 94.9. Player card ratings stay whole. */
export function formatTeamOvr(value: number | string | null | undefined): string {
  const n = Number(value);
  return Number.isFinite(n) ? n.toFixed(1) : '—';
}
