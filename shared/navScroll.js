// Pure scroll threshold math for the homepage Draft / Daily navigation indicator.

export function computeDailyTriggerY({
  sectionTopDoc,
  headerHeight,
  scrollHeight,
  clientHeight,
  margin = 12,
}) {
  const maxY = Math.max(0, Number(scrollHeight || 0) - Number(clientHeight || 0));
  const raw = Number(sectionTopDoc || 0) - Number(headerHeight || 0) - Number(margin || 0);
  return Math.max(0, Math.min(maxY, raw));
}

export function getActiveHomeSection({
  scrollY,
  sectionTopDoc,
  headerHeight,
  scrollHeight,
  clientHeight,
  margin = 12,
}) {
  const yDaily = computeDailyTriggerY({
    sectionTopDoc,
    headerHeight,
    scrollHeight,
    clientHeight,
    margin,
  });
  if (yDaily <= 0) return 'draft';
  return Number(scrollY || 0) >= Math.max(0, yDaily - 4) ? 'daily' : 'draft';
}
