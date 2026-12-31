export function sanitizeReturnTo(raw: unknown): string;
export function validateEmail(raw: unknown): { ok: true; email: string } | { ok: false; error: string };
export function validatePassword(raw: unknown): { ok: true; password: string } | { ok: false; error: string };
export function sanitizeDisplayName(raw: unknown, fallbackEmail?: string): string;
export function sanitizeAvatarUrl(raw: unknown): { ok: true; avatarUrl: string } | { ok: false; error: string };
