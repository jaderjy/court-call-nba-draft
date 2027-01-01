import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { UnifiedStreak } from '../../shared/streakEngine.js';
import type { LobbyPreset } from '../../shared/lobbyPresets.js';
import type { JerseyConfig } from '../../shared/authValidation.js';
import { setAvatarMode, type AvatarMode } from './avatarPrefs';
import { local, session } from './browserStorage';
import { getOrCreateClientId } from './challengeLink';
import { syncSocketIdentity } from './socket';
import { setSavedTheme, type ThemeMode } from './themePrefs';

export interface AuthUser {
  id: string;
  email: string;
  providers: string[];
  hasPassword: boolean;
}

export interface UserPreferences {
  theme?: ThemeMode;
  avatarMode?: AvatarMode;
  lobbyPresets?: LobbyPreset[];
}

export interface ArenaMilestonePlayer {
  id: string;
  name: string;
  seasonLabel?: string;
  pos?: string;
  capCost?: number | null;
  team?: string;
  teamColor?: string;
  secondaryColor?: string;
  jersey?: string;
}

export interface ArenaMilestone {
  id: string;
  userId?: string | null;
  clientId?: string | null;
  kind: 'dynasty_ring_1' | 'dynasty_back_to_back' | 'dynasty_3peat' | 'dynasty_5ring' | string;
  dateKey: string;
  meta: {
    rings?: number;
    record?: string;
    houseRule?: string;
    boardLayout?: string;
    challengeNumber?: number;
    lineup?: ArenaMilestonePlayer[];
  };
  createdAt: number;
}

export interface UserProfile {
  userId: string;
  displayName: string;
  avatarUrl: string;
  handle?: string | null;
  jerseyConfig?: JerseyConfig;
  pinnedBanners?: string[];
  isPublic?: boolean;
  preferences?: UserPreferences;
  createdAt: number;
  updatedAt: number;
}

interface AuthContextValue {
  user: AuthUser | null;
  profile: UserProfile | null;
  streak: UnifiedStreak | null;
  milestones: ArenaMilestone[];
  loading: boolean;
  authConfigured: boolean;
  mergeNotice: string | null;
  dismissMergeNotice: () => void;
  refresh: () => Promise<void>;
  refreshDailyStatus: () => Promise<void>;
  updateStreak: (next: UnifiedStreak | null | undefined) => void;
  updateMilestones: (next: ArenaMilestone[] | null | undefined) => void;
  setSessionData: (user: AuthUser | null, profile: UserProfile | null, streak?: UnifiedStreak | null) => void;
  logout: () => Promise<void>;
}

const NAME_STORAGE_KEY = 'cc_name';
const SYNCED_NAME_KEY = 'hd_auth_synced_name';
const CLAIMED_UID_KEY = 'hd_claimed_uid';

const AuthContext = createContext<AuthContextValue | null>(null);

function syncDisplayNamePref(displayName: string | undefined | null) {
  const clean = String(displayName || '').trim().slice(0, 20);
  if (!clean) return;
  try {
    const existing = (local.getItem(NAME_STORAGE_KEY) || '').trim();
    const prevSynced = (local.getItem(SYNCED_NAME_KEY) || '').trim();
    if (!existing || existing === prevSynced) {
      local.setItem(NAME_STORAGE_KEY, clean);
      local.setItem(SYNCED_NAME_KEY, clean);
    }
  } catch {}
}

function hydratePreferences(prefs?: UserPreferences | null) {
  if (!prefs || typeof prefs !== 'object') return;
  if (prefs.avatarMode === 'caricatures' || prefs.avatarMode === 'jerseys') {
    setAvatarMode(prefs.avatarMode, { silent: true });
  }
  if (prefs.theme === 'dark' || prefs.theme === 'light') {
    setSavedTheme(prefs.theme, { silent: true });
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [streak, setStreak] = useState<UnifiedStreak | null>(null);
  const [milestones, setMilestones] = useState<ArenaMilestone[]>([]);
  const [loading, setLoading] = useState(true);
  const [authConfigured, setAuthConfigured] = useState(true);
  const [mergeNotice, setMergeNotice] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const claimingUidRef = useRef<string | null>(null);
  const userRef = useRef<AuthUser | null>(null);
  userRef.current = user;

  const dismissMergeNotice = useCallback(() => setMergeNotice(null), []);

  const updateStreak = useCallback((next: UnifiedStreak | null | undefined) => {
    if (next) setStreak(next);
  }, []);

  const updateMilestones = useCallback((next: ArenaMilestone[] | null | undefined) => {
    if (Array.isArray(next)) setMilestones(next);
  }, []);

  const runClaimGuestOnce = useCallback(async (userId: string) => {
    if (!userId || claimingUidRef.current === userId) return;
    try {
      if (session.getItem(CLAIMED_UID_KEY) === userId) return;
    } catch {}
    claimingUidRef.current = userId;
    try {
      const res = await fetch('/api/auth/claim-guest', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId: getOrCreateClientId() }),
      });
      const data = await res.json().catch(() => null);
      if (!mountedRef.current || userRef.current?.id !== userId) return;
      if (res.ok && data?.ok) {
        try { session.setItem(CLAIMED_UID_KEY, userId); } catch {}
        if (data.streak) setStreak(data.streak);
        if (Array.isArray(data.milestones)) setMilestones(data.milestones);
        if (data.mergedConflict) {
          setMergeNotice('Signed in — kept your account’s official run for today.');
        }
      }
    } catch {
      // Transient failure; safe to retry on next reload
    } finally {
      if (claimingUidRef.current === userId) claimingUidRef.current = null;
    }
  }, []);

  const setSessionData = useCallback((nextUser: AuthUser | null, nextProfile: UserProfile | null, nextStreak?: UnifiedStreak | null) => {
    setUser(nextUser);
    setProfile(nextProfile);
    if (nextStreak !== undefined) setStreak(nextStreak);
    if (nextUser) {
      if (nextProfile?.displayName) syncDisplayNamePref(nextProfile.displayName);
      hydratePreferences(nextProfile?.preferences);
      void runClaimGuestOnce(nextUser.id);
    }
  }, [runClaimGuestOnce]);

  const refreshDailyStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/daily-status', {
        method: 'GET',
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return;
      const data = await res.json().catch(() => null);
      if (mountedRef.current && data?.ok) {
        if (data.streak) setStreak(data.streak);
        if (Array.isArray(data.milestones)) setMilestones(data.milestones);
      }
    } catch {}
  }, []);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/me', {
        method: 'GET',
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return;
      const data = await res.json().catch(() => null);
      if (!mountedRef.current || !data) return;
      setAuthConfigured(data.authConfigured !== false);
      if (data.streak) setStreak(data.streak);
      if (Array.isArray(data.milestones)) setMilestones(data.milestones);
      if (data.authenticated && data.user) {
        setSessionData(data.user, data.profile || null, data.streak ?? undefined);
      } else {
        setUser(null);
        setProfile(null);
      }
    } catch {
      // Leave auth state empty on transient network errors; guest play stays unaffected.
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [setSessionData]);

  useEffect(() => {
    mountedRef.current = true;
    void refresh();
    return () => {
      mountedRef.current = false;
    };
  }, [refresh]);

  const userId = user?.id ?? null;
  useEffect(() => {
    if (!loading) syncSocketIdentity(userId);
  }, [loading, userId]);

  useEffect(() => {
    const onPrefChange = (e: Event) => {
      const detail = (e as CustomEvent<UserPreferences>).detail;
      if (!detail || !userRef.current) return;
      const patch: UserPreferences = {};
      if (detail.theme === 'dark' || detail.theme === 'light') patch.theme = detail.theme;
      if (detail.avatarMode === 'caricatures' || detail.avatarMode === 'jerseys') patch.avatarMode = detail.avatarMode;
      if (Object.keys(patch).length === 0) return;
      fetch('/api/account/preferences', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (mountedRef.current && data?.ok && data.profile) {
            setProfile(data.profile);
          }
        })
        .catch(() => {});
    };
    window.addEventListener('hoopduel:pref-user-change', onPrefChange);
    return () => window.removeEventListener('hoopduel:pref-user-change', onPrefChange);
  }, []);

  const logout = useCallback(async () => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
      });
    } catch {}
    try { session.removeItem(CLAIMED_UID_KEY); } catch {}
    setMergeNotice(null);
    setUser(null);
    setProfile(null);
    setMilestones([]);
    void refreshDailyStatus();
  }, [refreshDailyStatus]);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        streak,
        milestones,
        loading,
        authConfigured,
        mergeNotice,
        dismissMergeNotice,
        refresh,
        refreshDailyStatus,
        updateStreak,
        updateMilestones,
        setSessionData,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside <AuthProvider>.');
  }
  return ctx;
}
