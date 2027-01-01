import { useEffect, useState } from 'react';
import { local } from './browserStorage';

export type ThemeMode = 'dark' | 'light';

export const LIGHT_THEME_ENABLED: boolean = false;

const THEME_KEY = 'hd_theme_v1';

export function getSystemTheme(): ThemeMode {
  if (!LIGHT_THEME_ENABLED) return 'dark';
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  return 'dark';
}

export function getSavedTheme(): ThemeMode {
  if (!LIGHT_THEME_ENABLED) return 'dark';
  const saved = local.getItem(THEME_KEY);
  if (saved === 'dark' || saved === 'light') return saved;
  return getSystemTheme();
}

export function applyTheme(theme: ThemeMode): void {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = LIGHT_THEME_ENABLED ? theme : 'dark';
  }
}

export function applyInitialTheme(): ThemeMode {
  const theme = getSavedTheme();
  applyTheme(theme);
  return theme;
}

export function setSavedTheme(next: ThemeMode, opts?: { silent?: boolean }): void {
  if (typeof window === 'undefined') return;
  local.setItem(THEME_KEY, next);
  if (LIGHT_THEME_ENABLED) {
    applyTheme(next);
    window.dispatchEvent(new CustomEvent<ThemeMode>('hd-theme-change', { detail: next }));
  } else {
    applyTheme('dark');
  }
  if (!opts?.silent) {
    window.dispatchEvent(new CustomEvent('hoopduel:pref-user-change', { detail: { theme: next } }));
  }
}

export function useThemeMode(): [ThemeMode, () => void] {
  const [theme, setTheme] = useState<ThemeMode>(() => getSavedTheme());

  useEffect(() => {
    if (!LIGHT_THEME_ENABLED) {
      applyTheme('dark');
      return;
    }
    applyTheme(theme);
    const onStorage = (e: StorageEvent) => {
      if (e.key === THEME_KEY) {
        const next = e.newValue === 'dark' || e.newValue === 'light' ? e.newValue : getSystemTheme();
        setTheme(next);
        applyTheme(next);
      }
    };
    const onCustom = (e: Event) => {
      const detail = (e as CustomEvent<ThemeMode>).detail;
      const next = detail === 'dark' || detail === 'light' ? detail : getSystemTheme();
      setTheme(next);
      applyTheme(next);
    };
    const mql =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-color-scheme: light)')
        : null;
    const onSystemChange = () => {
      const saved = local.getItem(THEME_KEY);
      if (saved !== 'dark' && saved !== 'light') {
        const next = getSystemTheme();
        setTheme(next);
        applyTheme(next);
      }
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('hd-theme-change', onCustom);
    mql?.addEventListener?.('change', onSystemChange);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('hd-theme-change', onCustom);
      mql?.removeEventListener?.('change', onSystemChange);
    };
  }, [theme]);

  const toggle = () => {
    if (!LIGHT_THEME_ENABLED) return;
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    setSavedTheme(next);
  };

  return [theme, toggle];
}
