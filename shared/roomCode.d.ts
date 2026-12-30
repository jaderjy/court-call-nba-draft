export type ParseRoomCodeResult =
  | { ok: true; code: string }
  | { ok: false; error: string };

export function parseRoomCodeInput(raw: string | null | undefined, currentHostname?: string): ParseRoomCodeResult;
