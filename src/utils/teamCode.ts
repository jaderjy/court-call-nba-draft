const LEGACY_TEAM_CODE_MAP: Record<string, string> = {
  BRK: 'BKN',
  PHO: 'PHX',
  CHO: 'CHA',
};

/**
 * Normalizes historical Basketball-Reference team abbreviations
 * (BRK -> BKN, PHO -> PHX, CHO -> CHA) for consistent display.
 */
export function normalizeTeamCode(code?: string): string {
  if (!code) return '';
  const trimmed = code.trim();
  return LEGACY_TEAM_CODE_MAP[trimmed.toUpperCase()] ?? trimmed;
}

/**
 * Replaces legacy team codes inside season labels (e.g. "2021 BRK" -> "2021 BKN").
 */
export function normalizeSeasonLabel(label?: string): string {
  if (!label) return '';
  return label
    .replace(/\bBRK\b/g, 'BKN')
    .replace(/\bPHO\b/g, 'PHX')
    .replace(/\bCHO\b/g, 'CHA');
}
