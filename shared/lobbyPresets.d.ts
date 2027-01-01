import type { RoomSettings } from '../src/types';

export interface LobbyPreset {
  name: string;
  settings: Partial<RoomSettings>;
}
export const MAX_LOBBY_PRESETS: number;
export function pickPresetSettings(raw: unknown): Partial<RoomSettings>;
export function sanitizeLobbyPresets(raw: unknown): LobbyPreset[] | null;
