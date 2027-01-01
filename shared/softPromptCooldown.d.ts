export const AUTH_PROMPT_DISMISS_KEY: string;
export const AUTH_PROMPT_COOLDOWN_MS: number;

export function isSoftPromptInCooldown(dismissedAtRaw: unknown, now?: number): boolean;

export function shouldShowSoftPrompt(opts?: {
  authenticated?: boolean;
  authConfigured?: boolean;
  loading?: boolean;
  bypassCooldown?: boolean;
  dismissedAtRaw?: unknown;
  now?: number;
}): boolean;
