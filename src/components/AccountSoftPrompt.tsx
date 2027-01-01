import { useState } from 'react';
import { sanitizeReturnTo } from '../../shared/authValidation.js';
import { AUTH_PROMPT_DISMISS_KEY, shouldShowSoftPrompt } from '../../shared/softPromptCooldown.js';
import { useAuth } from '../utils/authContext';
import { local } from '../utils/browserStorage';

export type SoftPromptTrigger =
  | 'dynasty_ring1'
  | 'streak_3'
  | 'compare_link'
  | 'friend_group'
  | 'match_recap';

const PROMPT_COPY: Record<SoftPromptTrigger, { title: string; body: string }> = {
  dynasty_ring1: {
    title: 'Hang this banner permanently',
    body: 'Save Ring #1 to your Arena Rafters across every device.',
  },
  streak_3: {
    title: 'Lock in your 3-day streak',
    body: 'Sign in free so your streak and Coach’s Timeouts sync everywhere.',
  },
  compare_link: {
    title: 'Send a spoiler-free Compare link',
    body: 'Log in once so friends only see your picks after they finish today.',
  },
  friend_group: {
    title: 'Keep this friend group synced',
    body: 'Back up your group standings and display name with a free account.',
  },
  match_recap: {
    title: 'Save this draft to your GM Resume',
    body: 'Track live draft titles, streaks, and rafters on your public profile.',
  },
};

interface AccountSoftPromptProps {
  trigger: SoftPromptTrigger;
  returnTo: string;
  bypassCooldown?: boolean;
  onDismiss?: () => void;
  className?: string;
}

export function AccountSoftPrompt({
  trigger,
  returnTo,
  bypassCooldown = false,
  onDismiss,
  className = '',
}: AccountSoftPromptProps) {
  const { user, loading, authConfigured } = useAuth();
  const [dismissed, setDismissed] = useState(false);

  const dismissedAtRaw = (() => {
    try {
      return local.getItem(AUTH_PROMPT_DISMISS_KEY);
    } catch {
      return null;
    }
  })();

  if (
    dismissed ||
    !shouldShowSoftPrompt({
      authenticated: Boolean(user),
      authConfigured,
      loading,
      bypassCooldown,
      dismissedAtRaw,
    })
  ) {
    return null;
  }

  const safeReturnTo = encodeURIComponent(sanitizeReturnTo(returnTo));
  const copy = PROMPT_COPY[trigger];

  const handleLater = () => {
    try {
      local.setItem(AUTH_PROMPT_DISMISS_KEY, String(Date.now()));
    } catch {}
    setDismissed(true);
    onDismiss?.();
  };

  return (
    <aside className={`hd-soft-prompt ${className}`} role="region" aria-label={copy.title}>
      <div className="hd-soft-prompt-copy">
        <strong>{copy.title}</strong>
        <span>{copy.body}</span>
      </div>
      <div className="hd-soft-prompt-actions">
        <a
          href={`/api/auth/oauth/google?returnTo=${safeReturnTo}`}
          className="hd-soft-prompt-oauth"
        >
          Google
        </a>
        <a
          href={`/api/auth/oauth/discord?returnTo=${safeReturnTo}`}
          className="hd-soft-prompt-oauth"
        >
          Discord
        </a>
        <a
          href={`/signup?returnTo=${safeReturnTo}`}
          className="hd-soft-prompt-email"
        >
          Email
        </a>
        <button
          type="button"
          onClick={handleLater}
          className="hd-soft-prompt-later"
        >
          Later
        </button>
      </div>
    </aside>
  );
}
