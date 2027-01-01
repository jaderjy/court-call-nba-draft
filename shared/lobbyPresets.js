import { clampRosterSize } from './gameEngine.js';

// A signed-in host's saved lobby setups, stored in profiles.preferences.lobbyPresets.
export const MAX_LOBBY_PRESETS = 2;

const CHOICES = {
  mode: ['blind-clue', 'open-auction', 'mystery-stats', 'sealed-bid', 'team-auction', 'draft-class-auction', 'salary-cap', 'deep-cut-duel'],
  positionMode: ['strict', 'flex'],
  budgetRule: ['shorts-zero', 'reserve-one'],
  blindRevealTiming: ['end', 'on-win'],
  hostMode: ['auto', 'custom-host'],
};
const SWITCHES = [
  'oopPenaltyEnabled', 'minutesAllocationEnabled', 'injuriesEnabled', 'allowForceDump', 'powerUpsEnabled', 'packageDealsEnabled',
  'salaryCapExclusive', 'pureBallKnowledge', 'seasonVariantsEnabled', 'showRatings', 'showStats', 'allowSealedTableTalk', 'allowSpectatorChat',
];

/** Keeps known lobby settings only. The room still checks every value when a preset is applied. */
export function pickPresetSettings(raw) {
  const settings = {};
  for (const [key, allowed] of Object.entries(CHOICES)) if (allowed.includes(raw?.[key])) settings[key] = raw[key];
  for (const key of SWITCHES) if (typeof raw?.[key] === 'boolean') settings[key] = raw[key];
  if (Number.isFinite(raw?.rosterSize)) settings.rosterSize = clampRosterSize(raw.rosterSize);
  if (Number.isFinite(raw?.startingBudget)) settings.startingBudget = Math.min(120, Math.max(10, Math.round(raw.startingBudget)));
  if (Number.isFinite(raw?.shotClockSeconds)) settings.shotClockSeconds = Math.min(45, Math.max(6, Math.round(raw.shotClockSeconds)));
  if ([1, 3, 5, 7].includes(raw?.seriesLength)) settings.seriesLength = raw.seriesLength;
  if (typeof raw?.poolPreset === 'string' && /^[a-zA-Z0-9_-]{1,40}$/.test(raw.poolPreset)) settings.poolPreset = raw.poolPreset;
  if (typeof raw?.leagueCode === 'string' && /^[A-Z0-9]{0,10}$/.test(raw.leagueCode)) settings.leagueCode = raw.leagueCode;
  return settings;
}

/** Returns clean presets, or null when the list is not valid. */
export function sanitizeLobbyPresets(raw) {
  if (!Array.isArray(raw) || raw.length > MAX_LOBBY_PRESETS) return null;
  const presets = raw.map((item) => ({
    name: String(item?.name || '').replace(/\s+/g, ' ').trim().slice(0, 24),
    settings: pickPresetSettings(item?.settings),
  }));
  return presets.every((preset) => preset.name && preset.settings.mode) ? presets : null;
}
