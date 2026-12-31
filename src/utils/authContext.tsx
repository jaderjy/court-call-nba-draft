import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { local } from './browserStorage';

export interface AuthUser {
  id: string;
  email: string;
  providers: string[];
  hasPassword: boolean;
}

export interface UserProfile {
  userId: string;
  displayName: string;
  avatarUrl: string;
  createdAt: number;
  updatedAt: number;
}

interface AuthContextValue {
  user: AuthUser | null;
  profile: UserProfile | null;
  loading: boolean;
  authConfigured: boolean;
  refresh: () => Promise<void>;
  setSessionData: (user: AuthUser | null, profile: UserProfile | null) => void;
  logout: () => Promise<void>;
}

const NAME_STORAGE_KEY = 'cc_name';
const SYNCED_NAME_KEY = 'hd_auth_synced_name';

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

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [authConfigured, setAuthConfigured] = useState(true);
  const mountedRef = useRef(true);

  const setSessionData = useCallback((nextUser: AuthUser | null, nextProfile: UserProfile | null) => {
    setUser(nextUser);
    setProfile(nextProfile);
    if (nextUser && nextProfile?.displayName) {
      syncDisplayNamePref(nextProfile.displayName);
    }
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
      if (data.authenticated && data.user) {
        setSessionData(data.user, data.profile || null);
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

  const logout = useCallback(async () => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
      });
    } catch {}
    setUser(null);
    setProfile(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, profile, loading, authConfigured, refresh, setSessionData, logout }}>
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
