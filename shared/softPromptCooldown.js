export const AUTH_PROMPT_DISMISS_KEY = 'hd_auth_prompt_dismissed_at';
export const AUTH_PROMPT_COOLDOWN_MS = 72 * 60 * 60 * 1000;

export function isSoftPromptInCooldown(dismissedAtRaw, now = Date.now()) {
  if (dismissedAtRaw == null || dismissedAtRaw === '') return false;
  const ts = Number(dismissedAtRaw);
  if (!Number.isFinite(ts) || ts <= 0) return false;
  if (now < ts) return false;
  return now - ts < AUTH_PROMPT_COOLDOWN_MS;
}

export function shouldShowSoftPrompt({
  authenticated = false,
  authConfigured = true,
  loading = false,
  bypassCooldown = false,
  dismissedAtRaw = null,
  now = Date.now(),
} = {}) {
  if (authenticated || !authConfigured || loading) return false;
  if (bypassCooldown) return true;
  return !isSoftPromptInCooldown(dismissedAtRaw, now);
}
