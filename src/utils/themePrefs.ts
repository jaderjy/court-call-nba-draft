import { useEffect, useState } from 'react';
import { local } from './browserStorage';

export type ThemeMode = 'dark' | 'light';

const THEME_KEY = 'hd_theme_v1';

export function getSavedTheme(): ThemeMode {
  const saved = local.getItem(THEME_KEY);
  return saved === 'light' ? 'light' : 'dark';
}

export function applyTheme(theme: ThemeMode): void {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = theme;
  }
}

export function applyInitialTheme(): ThemeMode {
  const theme = getSavedTheme();
  applyTheme(theme);
  return theme;
}

export function useThemeMode(): [ThemeMode, () => void] {
  const [theme, setTheme] = useState<ThemeMode>(() => getSavedTheme());

  useEffect(() => {
    applyTheme(theme);
    const onStorage = (e: StorageEvent) => {
      if (e.key === THEME_KEY) {
        const next = e.newValue === 'light' ? 'light' : 'dark';
        setTheme(next);
        applyTheme(next);
      }
    };
    const onCustom = (e: Event) => {
      const next = (e as CustomEvent<ThemeMode>).detail === 'light' ? 'light' : 'dark';
      setTheme(next);
      applyTheme(next);
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('hd-theme-change', onCustom);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('hd-theme-change', onCustom);
    };
  }, [theme]);

  const toggle = () => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    applyTheme(next);
    local.setItem(THEME_KEY, next);
    window.dispatchEvent(new CustomEvent<ThemeMode>('hd-theme-change', { detail: next }));
  };

  return [theme, toggle];
}
