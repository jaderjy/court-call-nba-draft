export function sanitizeReturnTo(raw: unknown): string;
export function validateEmail(raw: unknown): { ok: true; email: string } | { ok: false; error: string };
export function validatePassword(raw: unknown): { ok: true; password: string } | { ok: false; error: string };
export function sanitizeDisplayName(raw: unknown, fallbackEmail?: string): string;
export function sanitizeAvatarUrl(raw: unknown): { ok: true; avatarUrl: string } | { ok: false; error: string };

export const RESERVED_HANDLES: Set<string>;
export const JERSEY_COLOR_PRESETS: string[];

export interface JerseyConfig {
  number?: string;
  color?: string;
}

export function validateHandle(raw: unknown): { ok: true; handle: string | null } | { ok: false; error: string };
export function sanitizeJerseyConfig(raw: unknown): { ok: true; jerseyConfig: JerseyConfig } | { ok: false; error: string };
export function sanitizePinnedBanners(raw: unknown): { ok: true; pinnedBanners: string[] } | { ok: false; error: string };
