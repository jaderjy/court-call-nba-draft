import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Eye, EyeOff, Loader2 } from 'lucide-react';
import { sanitizeReturnTo } from '../../shared/authValidation.js';
import { useAuth } from '../utils/authContext';
import { CONTAINER } from '../utils/layout';

type AuthNavView = 'home' | 'login' | 'signup' | 'forgot-password' | 'reset-password' | 'account';

interface AuthPageProps {
  initialTab: 'login' | 'signup';
  routeSearch: string;
  onNavigate: (view: AuthNavView, search?: URLSearchParams) => void;
  onRedirect: (relativePath: string) => void;
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3h3.86c2.26-2.08 3.56-5.15 3.56-8.87Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09A12 12 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.27 14.29a7.17 7.17 0 0 1 0-4.58V6.62H1.29a12 12 0 0 0 0 10.76l3.98-3.09Z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75Z" />
    </svg>
  );
}

function DiscordIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="#5865F2" aria-hidden="true">
      <path d="M20.32 4.37A19.79 19.79 0 0 0 15.44 3c-.22.39-.46.91-.63 1.32a18.27 18.27 0 0 0-5.62 0C9.02 3.91 8.77 3.39 8.55 3a19.74 19.74 0 0 0-4.88 1.37C.53 9.05-.32 13.58.1 18.06a19.9 19.9 0 0 0 5.99 3.03c.48-.66.91-1.36 1.28-2.1-.7-.26-1.38-.58-2.02-.95.17-.12.33-.25.49-.39a14.2 14.2 0 0 0 12.32 0c.16.14.32.27.49.39-.64.37-1.32.69-2.02.95.37.74.8 1.44 1.28 2.1a19.86 19.86 0 0 0 5.99-3.03c.5-5.18-.84-9.68-3.58-13.69ZM8.02 15.33c-1.18 0-2.16-1.08-2.16-2.42 0-1.33.95-2.42 2.16-2.42 1.21 0 2.18 1.09 2.16 2.42 0 1.34-.95 2.42-2.16 2.42Zm7.96 0c-1.18 0-2.16-1.08-2.16-2.42 0-1.33.95-2.42 2.16-2.42 1.21 0 2.18 1.09 2.16 2.42 0 1.34-.95 2.42-2.16 2.42Z" />
    </svg>
  );
}

export function AuthPage({ initialTab, routeSearch, onNavigate, onRedirect }: AuthPageProps) {
  const { user, loading, authConfigured, setSessionData } = useAuth();
  const [tab, setTab] = useState<'login' | 'signup'>(initialTab);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const params = new URLSearchParams(routeSearch);
  const returnTo = sanitizeReturnTo(params.get('returnTo'));
  const authErrorParam = params.get('authError');
  const resetSuccess = params.get('reset') === '1';

  useEffect(() => {
    setTab(initialTab);
    setError(null);
  }, [initialTab]);

  useEffect(() => {
    if (!loading && user) {
      onRedirect(returnTo);
    }
  }, [loading, user, returnTo, onRedirect]);

  const switchTab = (next: 'login' | 'signup') => {
    setTab(next);
    setError(null);
    const nextParams = new URLSearchParams();
    if (returnTo !== '/') nextParams.set('returnTo', returnTo);
    onNavigate(next, nextParams);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (tab === 'signup' && password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }
    setSubmitting(true);
    try {
      const endpoint = tab === 'signup' ? '/api/auth/signup' : '/api/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          tab === 'signup'
            ? { email: cleanEmail, password, displayName: displayName.trim() }
            : { email: cleanEmail, password }
        ),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        setError(data?.error || 'Could not sign you in. Please try again.');
        return;
      }
      setSessionData(data.user, data.profile || null);
      onRedirect(returnTo);
    } catch {
      setError('Network error. Please try again in a moment.');
    } finally {
      setSubmitting(false);
    }
  };

  const oauthHref = (provider: 'google' | 'discord') =>
    `/api/auth/oauth/${provider}?returnTo=${encodeURIComponent(returnTo)}`;

  return (
    <main className={`${CONTAINER} flex min-h-[70vh] items-start justify-center py-10 pb-20 sm:py-14`}>
      <div className="w-full max-w-[440px]">
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="mb-5 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to HoopDuel
        </button>

        <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 shadow-sm sm:p-7">
          <div className="flex rounded-lg bg-[var(--surface-pill)] p-1" role="tablist" aria-label="Account access">
            {([
              { id: 'login' as const, label: 'Log In' },
              { id: 'signup' as const, label: 'Sign Up' },
            ]).map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                onClick={() => switchTab(item.id)}
                className={`flex-1 rounded-md py-2 text-xs font-semibold transition ${
                  tab === item.id
                    ? 'bg-[var(--surface-card)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="mt-5">
            <h1 className="eb-display text-[34px] leading-[1.04] tracking-[0.015em] text-[var(--text-primary)]">
              {tab === 'signup' ? 'Create Account' : 'Welcome Back'}
            </h1>
            <p className="mt-2 text-sm text-[var(--text-secondary)]">
              {tab === 'signup'
                ? 'Optional, instant signup — no email confirmation wall.'
                : 'Sign in to manage your HoopDuel profile and preferences.'}
            </p>
          </div>

          {!authConfigured && (
            <div className="mt-4 rounded-lg border border-[var(--accent-gold)]/40 bg-[var(--surface-pill)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
              Account sign-in is being configured for this server. Guest drafts and daily games work normally without an account.
            </div>
          )}

          {resetSuccess && (
            <div className="mt-4 rounded-lg border border-[var(--accent-success)]/40 bg-[var(--accent-success)]/10 px-3.5 py-2.5 text-xs font-medium text-[var(--text-primary)]" role="status">
              Password updated. Log in with your new password.
            </div>
          )}

          {(error || authErrorParam) && (
            <div className="mt-4 rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 px-3.5 py-2.5 text-xs font-medium text-[#EF4444]" role="alert">
              {error || authErrorParam}
            </div>
          )}

          {/* Social login buttons at the top */}
          <div className="mt-5 space-y-2.5">
            <a
              href={oauthHref('google')}
              className="hd-tactile-btn flex min-h-[44px] w-full items-center justify-center gap-2.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-card)] px-4 text-sm font-semibold text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)]"
            >
              <GoogleIcon />
              Continue with Google
            </a>
            <a
              href={oauthHref('discord')}
              className="hd-tactile-btn flex min-h-[44px] w-full items-center justify-center gap-2.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-card)] px-4 text-sm font-semibold text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)]"
            >
              <DiscordIcon />
              Continue with Discord
            </a>
          </div>

          <div className="my-5 flex items-center gap-3 text-[11px] font-medium uppercase tracking-wider text-[var(--text-tertiary)]">
            <span className="h-px flex-1 bg-[var(--border-subtle)]" />
            <span>or email</span>
            <span className="h-px flex-1 bg-[var(--border-subtle)]" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {tab === 'signup' && (
              <div>
                <label htmlFor="auth-display-name" className="block text-xs font-semibold text-[var(--text-primary)]">
                  Display name <span className="font-normal text-[var(--text-tertiary)]">(optional)</span>
                </label>
                <input
                  id="auth-display-name"
                  name="name"
                  type="text"
                  autoComplete="nickname"
                  maxLength={32}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="How you appear in drafts"
                  className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-input)] px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--accent-court)] focus:outline-none"
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-semibold text-[var(--text-primary)]">
                Email
              </label>
              <input
                id="auth-email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-input)] px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--accent-court)] focus:outline-none"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="auth-password" className="block text-xs font-semibold text-[var(--text-primary)]">
                  Password
                </label>
                {tab === 'login' && (
                  <button
                    type="button"
                    onClick={() => onNavigate('forgot-password')}
                    className="text-xs font-medium text-[var(--accent-court)] hover:underline"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="relative mt-1.5">
                <input
                  id="auth-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={tab === 'signup' ? 'new-password' : 'current-password'}
                  minLength={tab === 'signup' ? 8 : undefined}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={tab === 'signup' ? 'At least 8 characters' : 'Your password'}
                  className="min-h-[44px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-input)] px-3.5 pr-11 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--accent-court)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {tab === 'signup' && (
                <p className="mt-1.5 text-[11px] text-[var(--text-tertiary)]">
                  8+ characters. No uppercase or symbol requirements.
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="hd-tactile-btn flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent-court)] px-4 text-sm font-semibold text-white transition hover:bg-[var(--accent-court-hi)] disabled:cursor-not-allowed disabled:bg-[var(--disabled-bg)] disabled:text-[var(--disabled-ink)]"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {tab === 'signup' ? 'Create Account' : 'Log In'}
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-[var(--text-tertiary)]">
            No account needed to play — drafts and daily games stay open to guests.
          </p>
        </section>
      </div>
    </main>
  );
}

export function ForgotPasswordPage({ onNavigate }: { onNavigate: (view: AuthNavView) => void }) {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        setError(data?.error || 'Could not send reset link right now.');
        return;
      }
      setSent(true);
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className={`${CONTAINER} flex min-h-[70vh] items-start justify-center py-10 pb-20 sm:py-14`}>
      <div className="w-full max-w-[440px]">
        <button
          type="button"
          onClick={() => onNavigate('login')}
          className="mb-5 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Log In
        </button>

        <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 shadow-sm sm:p-7">
          <h1 className="eb-display text-[32px] leading-[1.04] tracking-[0.015em] text-[var(--text-primary)]">
            Reset Password
          </h1>
          <p className="mt-2 text-sm text-[var(--text-secondary)]">
            Enter your account email and we&apos;ll send a one-time reset link.
          </p>

          {error && (
            <div className="mt-4 rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 px-3.5 py-2.5 text-xs font-medium text-[#EF4444]" role="alert">
              {error}
            </div>
          )}

          {sent ? (
            <div className="mt-5 rounded-lg border border-[var(--accent-success)]/40 bg-[var(--accent-success)]/10 p-4 text-sm text-[var(--text-primary)]" role="status">
              If an account matches <strong>{email.trim().toLowerCase()}</strong>, we&apos;ve sent a password reset link. Check your inbox and spam folder.
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
              <div>
                <label htmlFor="forgot-email" className="block text-xs font-semibold text-[var(--text-primary)]">
                  Email
                </label>
                <input
                  id="forgot-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-input)] px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--accent-court)] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="hd-tactile-btn flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent-court)] px-4 text-sm font-semibold text-white transition hover:bg-[var(--accent-court-hi)] disabled:cursor-not-allowed disabled:bg-[var(--disabled-bg)] disabled:text-[var(--disabled-ink)]"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                Send Reset Link
              </button>
            </form>
          )}
        </section>
      </div>
    </main>
  );
}

export function ResetPasswordPage({
  routeSearch,
  onNavigate,
}: {
  routeSearch: string;
  onNavigate: (view: AuthNavView, search?: URLSearchParams) => void;
}) {
  const { refresh } = useAuth();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tokens, setTokens] = useState<{ code: string; accessToken: string; refreshToken: string }>({
    code: '',
    accessToken: '',
    refreshToken: '',
  });

  useEffect(() => {
    const searchParams = new URLSearchParams(routeSearch);
    const hashStr = typeof window !== 'undefined' ? window.location.hash.replace(/^#/, '') : '';
    const hashParams = new URLSearchParams(hashStr);
    setTokens({
      code: searchParams.get('code') || '',
      accessToken: hashParams.get('access_token') || searchParams.get('access_token') || '',
      refreshToken: hashParams.get('refresh_token') || searchParams.get('refresh_token') || '',
    });
  }, [routeSearch]);

  const hasToken = Boolean(tokens.code || (tokens.accessToken && tokens.refreshToken));

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          password,
          code: tokens.code,
          accessToken: tokens.accessToken,
          refreshToken: tokens.refreshToken,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        setError(data?.error || 'Could not reset your password.');
        return;
      }
      await refresh();
      const nextParams = new URLSearchParams();
      nextParams.set('reset', '1');
      onNavigate('login', nextParams);
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className={`${CONTAINER} flex min-h-[70vh] items-start justify-center py-10 pb-20 sm:py-14`}>
      <div className="w-full max-w-[440px]">
        <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 shadow-sm sm:p-7">
          <h1 className="eb-display text-[32px] leading-[1.04] tracking-[0.015em] text-[var(--text-primary)]">
            Set New Password
          </h1>
          <p className="mt-2 text-sm text-[var(--text-secondary)]">
            Choose a new 8+ character password. All previous sessions will be signed out.
          </p>

          {!hasToken && (
            <div className="mt-4 rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 px-3.5 py-2.5 text-xs font-medium text-[#EF4444]" role="alert">
              This reset link is missing or expired.{' '}
              <button
                type="button"
                onClick={() => onNavigate('forgot-password')}
                className="underline"
              >
                Request a new one
              </button>
              .
            </div>
          )}

          {error && (
            <div className="mt-4 rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 px-3.5 py-2.5 text-xs font-medium text-[#EF4444]" role="alert">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
            <div>
              <label htmlFor="reset-password" className="block text-xs font-semibold text-[var(--text-primary)]">
                New password
              </label>
              <div className="relative mt-1.5">
                <input
                  id="reset-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  minLength={8}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  className="min-h-[44px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-input)] px-3.5 pr-11 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--accent-court)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="reset-confirm" className="block text-xs font-semibold text-[var(--text-primary)]">
                Confirm new password
              </label>
              <input
                id="reset-confirm"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                minLength={8}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repeat your password"
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-input)] px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--accent-court)] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || !hasToken}
              className="hd-tactile-btn flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent-court)] px-4 text-sm font-semibold text-white transition hover:bg-[var(--accent-court-hi)] disabled:cursor-not-allowed disabled:bg-[var(--disabled-bg)] disabled:text-[var(--disabled-ink)]"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Update Password
            </button>
          </form>
        </section>
      </div>
    </main>
  );
}
