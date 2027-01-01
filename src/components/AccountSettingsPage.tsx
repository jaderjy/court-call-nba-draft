import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, ExternalLink, Eye, EyeOff, Loader2, LogOut, Trash2 } from 'lucide-react';
import { JERSEY_COLOR_PRESETS } from '../../shared/authValidation.js';
import { useAuth } from '../utils/authContext';
import { CONTAINER } from '../utils/layout';

type AccountNavView = 'home' | 'login' | 'account';

interface AccountSettingsPageProps {
  onNavigate: (view: AccountNavView, search?: URLSearchParams) => void;
  onNavigatePath?: (path: string) => void;
}

const MILESTONE_LABELS: Record<string, string> = {
  dynasty_ring_1: 'Ring #1',
  dynasty_back_to_back: 'Back-to-Back',
  dynasty_3peat: '3-Peat',
  dynasty_5ring: '5-Ring Dynasty',
};

function MiniJerseyBadge({ number, color }: { number: string; color: string }) {
  return (
    <svg width="44" height="48" viewBox="0 0 44 48" aria-hidden="true" className="shrink-0">
      <path
        d="M11 4h6l5 6 5-6h6l5 10-4 4v26H10V18l-4-4 5-10Z"
        fill={color || '#D24B0C'}
        stroke="rgba(255,244,228,0.28)"
        strokeWidth="1.5"
      />
      <text
        x="22"
        y="31"
        textAnchor="middle"
        fill="#FFFFFF"
        fontFamily="Barlow Condensed, sans-serif"
        fontWeight="700"
        fontSize="16"
      >
        {number || 'HD'}
      </text>
    </svg>
  );
}

function getInitials(name: string, email: string): string {
  const src = (name || email || 'H').trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return src.slice(0, 2).toUpperCase();
}

export function AccountSettingsPage({ onNavigate, onNavigatePath }: AccountSettingsPageProps) {
  const { user, profile, milestones, loading, setSessionData, logout, refresh } = useAuth();

  const [displayName, setDisplayName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [handle, setHandle] = useState('');
  const [jerseyNumber, setJerseyNumber] = useState('');
  const [jerseyColor, setJerseyColor] = useState(JERSEY_COLOR_PRESETS[0]);
  const [isPublic, setIsPublic] = useState(false);
  const [pinnedBanners, setPinnedBanners] = useState<string[]>([]);
  const [avatarBroken, setAvatarBroken] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  const [newEmail, setNewEmail] = useState('');
  const [emailSaving, setEmailSaving] = useState(false);
  const [emailMsg, setEmailMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [pwSaving, setPwSaving] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteText, setDeleteText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteErr, setDeleteErr] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && !user) {
      const params = new URLSearchParams();
      params.set('returnTo', '/account');
      onNavigate('login', params);
    }
  }, [loading, user, onNavigate]);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName || '');
      setAvatarUrl(profile.avatarUrl || '');
      setHandle(profile.handle || '');
      setJerseyNumber(profile.jerseyConfig?.number || '');
      setJerseyColor(profile.jerseyConfig?.color || JERSEY_COLOR_PRESETS[0]);
      setIsPublic(Boolean(profile.isPublic));
      setPinnedBanners(Array.isArray(profile.pinnedBanners) ? profile.pinnedBanners : []);
      setAvatarBroken(false);
    }
    if (user) {
      setNewEmail(user.email || '');
    }
  }, [profile, user]);

  if (loading || !user) {
    return (
      <main className={`${CONTAINER} flex min-h-[50vh] items-center justify-center py-12`}>
        <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-card)] px-4 py-2.5 text-xs font-medium text-[var(--text-secondary)]">
          Loading account…
        </div>
      </main>
    );
  }

  const togglePinnedBanner = (id: string) => {
    setPinnedBanners((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 3) return prev;
      return [...prev, id];
    });
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setProfileMsg(null);
    setProfileSaving(true);
    try {
      const payload: Record<string, unknown> = {
        displayName: displayName.trim(),
        avatarUrl: avatarUrl.trim(),
        handle: handle.trim().replace(/^@/, ''),
        jerseyConfig: jerseyNumber.trim()
          ? { number: jerseyNumber.trim(), color: jerseyColor }
          : { color: jerseyColor },
        isPublic,
        pinnedBanners,
      };
      const res = await fetch('/api/account/profile', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        setProfileMsg({ tone: 'err', text: data?.error || 'Could not save profile.' });
        return;
      }
      setSessionData(user, data.profile);
      setAvatarBroken(false);
      setProfileMsg({ tone: 'ok', text: 'Profile saved.' });
    } catch {
      setProfileMsg({ tone: 'err', text: 'Network error. Please try again.' });
    } finally {
      setProfileSaving(false);
    }
  };

  const handleUpdateEmail = async (e: FormEvent) => {
    e.preventDefault();
    setEmailMsg(null);
    setEmailSaving(true);
    try {
      const res = await fetch('/api/account/email', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: newEmail.trim().toLowerCase() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        setEmailMsg({ tone: 'err', text: data?.error || 'Could not update email.' });
        return;
      }
      await refresh();
      setEmailMsg({
        tone: 'ok',
        text: data.pendingConfirmation
          ? 'Confirmation email sent to your new address.'
          : 'Email updated.',
      });
    } catch {
      setEmailMsg({ tone: 'err', text: 'Network error. Please try again.' });
    } finally {
      setEmailSaving(false);
    }
  };

  const handleUpdatePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwMsg(null);
    if (newPassword.length < 8) {
      setPwMsg({ tone: 'err', text: 'New password must be at least 8 characters.' });
      return;
    }
    setPwSaving(true);
    try {
      const res = await fetch('/api/account/password', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        setPwMsg({ tone: 'err', text: data?.error || 'Could not change password.' });
        return;
      }
      setCurrentPassword('');
      setNewPassword('');
      if (data.user) setSessionData(data.user, profile);
      setPwMsg({ tone: 'ok', text: 'Password updated and other sessions signed out.' });
    } catch {
      setPwMsg({ tone: 'err', text: 'Network error. Please try again.' });
    } finally {
      setPwSaving(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    onNavigate('home');
  };

  const handleDeleteAccount = async () => {
    setDeleteErr(null);
    if (deleteText !== 'DELETE') {
      setDeleteErr('Type DELETE in all caps to confirm.');
      return;
    }
    setDeleting(true);
    try {
      const res = await fetch('/api/account', {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmation: 'DELETE' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        setDeleteErr(data?.error || 'Could not delete account.');
        return;
      }
      setSessionData(null, null);
      onNavigate('home');
    } catch {
      setDeleteErr('Network error. Please try again.');
    } finally {
      setDeleting(false);
    }
  };

  const showImg = Boolean(avatarUrl.trim() && !avatarBroken);

  return (
    <main className={`${CONTAINER} max-w-[760px] py-8 pb-20 sm:py-12`}>
      <button
        type="button"
        onClick={() => onNavigate('home')}
        className="mb-5 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to HoopDuel
      </button>

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="eb-display text-[36px] leading-[1.04] tracking-[0.015em] text-[var(--text-primary)]">
            Account Settings
          </h1>
          <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
            Manage your profile, sign-in email, password, and session.
          </p>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-card)] px-3.5 text-xs font-semibold text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)]"
        >
          <LogOut className="h-3.5 w-3.5" />
          Log out
        </button>
      </div>

      <div className="space-y-5">
        {/* Profile */}
        <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5 sm:p-6">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">Profile</h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Used to pre-fill your name in Live Drafts and Daily Leaderboards.
          </p>

          <form onSubmit={handleSaveProfile} className="mt-4 space-y-4">
            <div className="flex items-center gap-4">
              {showImg ? (
                <img
                  src={avatarUrl.trim()}
                  alt="Your avatar"
                  onError={() => setAvatarBroken(true)}
                  className="h-14 w-14 shrink-0 rounded-full border border-[var(--border-subtle)] object-cover"
                />
              ) : (
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--surface-pill)] text-sm font-bold text-[var(--text-primary)]">
                  {getInitials(displayName || profile?.displayName || '', user.email)}
                </div>
              )}
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-[var(--text-primary)]">
                  {profile?.displayName || displayName || 'Hooper'}
                </div>
                <div className="truncate text-xs text-[var(--text-tertiary)]">
                  {user.email} · {user.providers.join(', ')}
                </div>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="acct-display-name" className="block text-xs font-semibold text-[var(--text-primary)]">
                  Display name
                </label>
                <input
                  id="acct-display-name"
                  type="text"
                  maxLength={32}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="mt-1.5 min-h-[42px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-input)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent-court)] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="acct-avatar-url" className="block text-xs font-semibold text-[var(--text-primary)]">
                  Avatar URL <span className="font-normal text-[var(--text-tertiary)]">(optional)</span>
                </label>
                <input
                  id="acct-avatar-url"
                  type="url"
                  maxLength={500}
                  value={avatarUrl}
                  onChange={(e) => {
                    setAvatarUrl(e.target.value);
                    setAvatarBroken(false);
                  }}
                  placeholder="https://..."
                  className="mt-1.5 min-h-[42px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-input)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--accent-court)] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="acct-handle" className="block text-xs font-semibold text-[var(--text-primary)]">
                  @handle <span className="font-normal text-[var(--text-tertiary)]">(3–20 chars, letters/numbers/_)</span>
                </label>
                <div className="relative mt-1.5">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono-num text-sm text-[var(--text-tertiary)]">@</span>
                  <input
                    id="acct-handle"
                    type="text"
                    maxLength={20}
                    value={handle}
                    onChange={(e) => setHandle(e.target.value.replace(/^@/, '').replace(/[^a-zA-Z0-9_]/g, ''))}
                    placeholder="court_gm"
                    className="min-h-[42px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-input)] pl-7 pr-3 font-mono-num text-sm text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--accent-court)] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-end">
                {profile?.handle ? (
                  <a
                    href={`/gm/${encodeURIComponent(profile.handle)}`}
                    onClick={(e) => {
                      if (onNavigatePath && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                        e.preventDefault();
                        onNavigatePath(`/gm/${encodeURIComponent(profile.handle!)}`);
                      }
                    }}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-pill)] px-3.5 text-xs font-semibold text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)]"
                  >
                    View GM Profile →
                    <ExternalLink className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                  </a>
                ) : (
                  <p className="pb-2 text-xs text-[var(--text-tertiary)]">
                    Claim a handle to unlock your <span className="font-mono-num">/gm/:handle</span> resume.
                  </p>
                )}
              </div>
            </div>

            {/* Jersey badge config */}
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-input)] p-3.5">
              <div className="flex flex-wrap items-center gap-4">
                <MiniJerseyBadge number={jerseyNumber} color={jerseyColor} />
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-3">
                    <label htmlFor="acct-jersey-num" className="text-xs font-semibold text-[var(--text-primary)]">
                      Jersey #
                    </label>
                    <input
                      id="acct-jersey-num"
                      type="text"
                      inputMode="numeric"
                      maxLength={2}
                      value={jerseyNumber}
                      onChange={(e) => setJerseyNumber(e.target.value.replace(/[^0-9]/g, '').slice(0, 2))}
                      placeholder="23"
                      className="min-h-[34px] w-16 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-card)] px-2 text-center font-mono-num text-sm text-[var(--text-primary)] focus:border-[var(--accent-court)] focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Jersey color">
                    {JERSEY_COLOR_PRESETS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        aria-label={`Select jersey color ${hex}`}
                        aria-pressed={jerseyColor.toUpperCase() === hex.toUpperCase()}
                        onClick={() => setJerseyColor(hex)}
                        className={`h-6 w-6 rounded-full border-2 transition ${
                          jerseyColor.toUpperCase() === hex.toUpperCase()
                            ? 'scale-110 border-white'
                            : 'border-transparent opacity-80 hover:opacity-100'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Public GM Resume toggle */}
            <div className="flex items-center justify-between gap-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-input)] px-3.5 py-3">
              <div>
                <div className="text-xs font-semibold text-[var(--text-primary)]">Public GM Resume</div>
                <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                  Let anyone view your career stats, signature players, and rafters at <span className="font-mono-num">/gm/{handle || 'handle'}</span>.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={isPublic}
                onClick={() => setIsPublic((v) => !v)}
                className={`relative h-6 w-11 shrink-0 rounded-full border transition ${
                  isPublic
                    ? 'border-[var(--accent-court)] bg-[var(--accent-court)]'
                    : 'border-[var(--border-strong)] bg-[var(--surface-pill)]'
                }`}
              >
                <span
                  className={`absolute top-0.5 h-4.5 w-4.5 rounded-full bg-white transition ${
                    isPublic ? 'left-[22px]' : 'left-0.5'
                  }`}
                />
              </button>
            </div>

            {/* Pinned Arena Rafters (max 3) */}
            {milestones.length > 0 && (
              <div className="space-y-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-input)] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">Pinned Arena Rafters</span>
                  <span className="font-mono-num text-[11px] text-[var(--text-tertiary)]">{pinnedBanners.length}/3 pinned</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {milestones.map((m) => {
                    const active = pinnedBanners.includes(m.id);
                    const disabled = !active && pinnedBanners.length >= 3;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        disabled={disabled}
                        aria-pressed={active}
                        onClick={() => togglePinnedBanner(m.id)}
                        className={`rounded-md border px-2.5 py-1.5 font-mono-num text-[11px] font-semibold transition ${
                          active
                            ? 'border-[#E5B54F] bg-[#821D24]/80 text-[#F5F1EA]'
                            : 'border-[var(--border-subtle)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40'
                        }`}
                      >
                        #{m.meta?.challengeNumber || m.dateKey} · {MILESTONE_LABELS[m.kind] || m.kind}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={profileSaving}
                className="hd-tactile-btn inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[var(--accent-court)] px-4 text-xs font-semibold text-white transition hover:bg-[var(--accent-court-hi)] disabled:bg-[var(--disabled-bg)] disabled:text-[var(--disabled-ink)]"
              >
                {profileSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save Profile
              </button>
              {profileMsg && (
                <span
                  role={profileMsg.tone === 'err' ? 'alert' : 'status'}
                  className={`text-xs font-medium ${profileMsg.tone === 'err' ? 'text-[#EF4444]' : 'text-[var(--accent-success)]'}`}
                >
                  {profileMsg.text}
                </span>
              )}
            </div>
          </form>
        </section>

        {/* Email */}
        <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5 sm:p-6">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">Email address</h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Update your email anytime if you made a typo during signup.
          </p>
          <form onSubmit={handleUpdateEmail} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label htmlFor="acct-email" className="block text-xs font-semibold text-[var(--text-primary)]">
                Email
              </label>
              <input
                id="acct-email"
                type="email"
                autoComplete="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                className="mt-1.5 min-h-[42px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-input)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent-court)] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={emailSaving}
              className="hd-tactile-btn inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-pill)] px-4 text-xs font-semibold text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)] disabled:opacity-60"
            >
              {emailSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Update Email
            </button>
          </form>
          {emailMsg && (
            <p
              role={emailMsg.tone === 'err' ? 'alert' : 'status'}
              className={`mt-2.5 text-xs font-medium ${emailMsg.tone === 'err' ? 'text-[#EF4444]' : 'text-[var(--accent-success)]'}`}
            >
              {emailMsg.text}
            </p>
          )}
        </section>

        {/* Password */}
        <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5 sm:p-6">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            {user.hasPassword ? 'Change password' : 'Set a password'}
          </h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Minimum 8 characters. Updating your password signs out other active devices.
          </p>
          <form onSubmit={handleUpdatePassword} className="mt-4 space-y-3">
            {user.hasPassword && (
              <div>
                <label htmlFor="acct-cur-pw" className="block text-xs font-semibold text-[var(--text-primary)]">
                  Current password
                </label>
                <input
                  id="acct-cur-pw"
                  type={showPw ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="mt-1.5 min-h-[42px] w-full max-w-sm rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-input)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent-court)] focus:outline-none"
                />
              </div>
            )}
            <div>
              <label htmlFor="acct-new-pw" className="block text-xs font-semibold text-[var(--text-primary)]">
                New password
              </label>
              <div className="relative mt-1.5 max-w-sm">
                <input
                  id="acct-new-pw"
                  type={showPw ? 'text' : 'password'}
                  autoComplete="new-password"
                  minLength={8}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  className="min-h-[42px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-input)] px-3 pr-10 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--accent-court)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                  className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                >
                  {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="acct-handle" className="block text-xs font-semibold text-[var(--text-primary)]">
                  @handle <span className="font-normal text-[var(--text-tertiary)]">(3–20 chars, letters/numbers/_)</span>
                </label>
                <div className="relative mt-1.5">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono-num text-sm text-[var(--text-tertiary)]">@</span>
                  <input
                    id="acct-handle"
                    type="text"
                    maxLength={20}
                    value={handle}
                    onChange={(e) => setHandle(e.target.value.replace(/^@/, '').replace(/[^a-zA-Z0-9_]/g, ''))}
                    placeholder="court_gm"
                    className="min-h-[42px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-input)] pl-7 pr-3 font-mono-num text-sm text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--accent-court)] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-end">
                {profile?.handle ? (
                  <a
                    href={`/gm/${encodeURIComponent(profile.handle)}`}
                    onClick={(e) => {
                      if (onNavigatePath && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                        e.preventDefault();
                        onNavigatePath(`/gm/${encodeURIComponent(profile.handle!)}`);
                      }
                    }}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-pill)] px-3.5 text-xs font-semibold text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)]"
                  >
                    View GM Profile →
                    <ExternalLink className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                  </a>
                ) : (
                  <p className="pb-2 text-xs text-[var(--text-tertiary)]">
                    Claim a handle to unlock your <span className="font-mono-num">/gm/:handle</span> resume.
                  </p>
                )}
              </div>
            </div>

            {/* Jersey badge config */}
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-input)] p-3.5">
              <div className="flex flex-wrap items-center gap-4">
                <MiniJerseyBadge number={jerseyNumber} color={jerseyColor} />
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-3">
                    <label htmlFor="acct-jersey-num" className="text-xs font-semibold text-[var(--text-primary)]">
                      Jersey #
                    </label>
                    <input
                      id="acct-jersey-num"
                      type="text"
                      inputMode="numeric"
                      maxLength={2}
                      value={jerseyNumber}
                      onChange={(e) => setJerseyNumber(e.target.value.replace(/[^0-9]/g, '').slice(0, 2))}
                      placeholder="23"
                      className="min-h-[34px] w-16 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-card)] px-2 text-center font-mono-num text-sm text-[var(--text-primary)] focus:border-[var(--accent-court)] focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Jersey color">
                    {JERSEY_COLOR_PRESETS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        aria-label={`Select jersey color ${hex}`}
                        aria-pressed={jerseyColor.toUpperCase() === hex.toUpperCase()}
                        onClick={() => setJerseyColor(hex)}
                        className={`h-6 w-6 rounded-full border-2 transition ${
                          jerseyColor.toUpperCase() === hex.toUpperCase()
                            ? 'scale-110 border-white'
                            : 'border-transparent opacity-80 hover:opacity-100'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Public GM Resume toggle */}
            <div className="flex items-center justify-between gap-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-input)] px-3.5 py-3">
              <div>
                <div className="text-xs font-semibold text-[var(--text-primary)]">Public GM Resume</div>
                <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                  Let anyone view your career stats, signature players, and rafters at <span className="font-mono-num">/gm/{handle || 'handle'}</span>.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={isPublic}
                onClick={() => setIsPublic((v) => !v)}
                className={`relative h-6 w-11 shrink-0 rounded-full border transition ${
                  isPublic
                    ? 'border-[var(--accent-court)] bg-[var(--accent-court)]'
                    : 'border-[var(--border-strong)] bg-[var(--surface-pill)]'
                }`}
              >
                <span
                  className={`absolute top-0.5 h-4.5 w-4.5 rounded-full bg-white transition ${
                    isPublic ? 'left-[22px]' : 'left-0.5'
                  }`}
                />
              </button>
            </div>

            {/* Pinned Arena Rafters (max 3) */}
            {milestones.length > 0 && (
              <div className="space-y-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-input)] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">Pinned Arena Rafters</span>
                  <span className="font-mono-num text-[11px] text-[var(--text-tertiary)]">{pinnedBanners.length}/3 pinned</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {milestones.map((m) => {
                    const active = pinnedBanners.includes(m.id);
                    const disabled = !active && pinnedBanners.length >= 3;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        disabled={disabled}
                        aria-pressed={active}
                        onClick={() => togglePinnedBanner(m.id)}
                        className={`rounded-md border px-2.5 py-1.5 font-mono-num text-[11px] font-semibold transition ${
                          active
                            ? 'border-[#E5B54F] bg-[#821D24]/80 text-[#F5F1EA]'
                            : 'border-[var(--border-subtle)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40'
                        }`}
                      >
                        #{m.meta?.challengeNumber || m.dateKey} · {MILESTONE_LABELS[m.kind] || m.kind}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={pwSaving}
                className="hd-tactile-btn inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-pill)] px-4 text-xs font-semibold text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)] disabled:opacity-60"
              >
                {pwSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {user.hasPassword ? 'Update Password' : 'Save Password'}
              </button>
              {pwMsg && (
                <span
                  role={pwMsg.tone === 'err' ? 'alert' : 'status'}
                  className={`text-xs font-medium ${pwMsg.tone === 'err' ? 'text-[#EF4444]' : 'text-[var(--accent-success)]'}`}
                >
                  {pwMsg.text}
                </span>
              )}
            </div>
          </form>
        </section>

        {/* Danger Zone */}
        <section className="rounded-xl border border-[#EF4444]/30 bg-[var(--surface-card)] p-5 sm:p-6">
          <h2 className="text-sm font-semibold text-[#EF4444]">Delete account</h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Permanently remove your login and profile record. This cannot be undone.
          </p>

          {!deleteOpen ? (
            <button
              type="button"
              onClick={() => setDeleteOpen(true)}
              className="mt-4 inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#EF4444]/40 bg-transparent px-4 text-xs font-semibold text-[#EF4444] transition hover:bg-[#EF4444]/10"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete Account
            </button>
          ) : (
            <div className="mt-4 space-y-3 rounded-lg border border-[#EF4444]/30 bg-[#EF4444]/5 p-4">
              <label htmlFor="acct-delete-confirm" className="block text-xs font-medium text-[var(--text-primary)]">
                Type <strong>DELETE</strong> to permanently delete your account:
              </label>
              <input
                id="acct-delete-confirm"
                type="text"
                value={deleteText}
                onChange={(e) => setDeleteText(e.target.value)}
                placeholder="DELETE"
                className="min-h-[40px] w-full max-w-[220px] rounded-lg border border-[#EF4444]/40 bg-[var(--surface-input)] px-3 font-mono-num text-sm text-[var(--text-primary)] focus:border-[#EF4444] focus:outline-none"
              />
              {deleteErr && (
                <p role="alert" className="text-xs font-medium text-[#EF4444]">
                  {deleteErr}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={deleting || deleteText !== 'DELETE'}
                  onClick={handleDeleteAccount}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#EF4444] px-4 text-xs font-semibold text-white transition hover:bg-[#DC2626] disabled:cursor-not-allowed disabled:bg-[var(--disabled-bg)] disabled:text-[var(--disabled-ink)]"
                >
                  {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Confirm Delete
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteOpen(false);
                    setDeleteText('');
                    setDeleteErr(null);
                  }}
                  className="min-h-[40px] rounded-lg border border-[var(--border-subtle)] px-3.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
