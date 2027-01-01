import { local } from './browserStorage';
import { useState, useEffect } from 'react';

export type AvatarMode = 'caricatures' | 'jerseys';

const AVATAR_KEY = 'hd_avatar_mode_v2';
const STREAMER_KEY = 'hd_streamer_mode';
const PREFS_EVENT = 'hoopduel:prefs';

export function getAvatarMode(): AvatarMode {
  if (typeof window === 'undefined') return 'caricatures';
  const raw = local.getItem(AVATAR_KEY);
  if (raw === 'jerseys') return 'jerseys';
  return 'caricatures';
}

export function setAvatarMode(mode: AvatarMode, opts?: { silent?: boolean }) {
  if (typeof window === 'undefined') return;
  local.setItem(AVATAR_KEY, mode);
  window.dispatchEvent(new Event(PREFS_EVENT));
  if (!opts?.silent) {
    window.dispatchEvent(new CustomEvent('hoopduel:pref-user-change', { detail: { avatarMode: mode } }));
  }
}

export function getStreamerMode(): boolean {
  if (typeof window === 'undefined') return false;
  return local.getItem(STREAMER_KEY) === '1';
}

export function setStreamerMode(enabled: boolean) {
  if (typeof window === 'undefined') return;
  local.setItem(STREAMER_KEY, enabled ? '1' : '0');
  window.dispatchEvent(new Event(PREFS_EVENT));
}

export function useAvatarMode(): [AvatarMode, (m: AvatarMode) => void] {
  const [mode, setMode] = useState<AvatarMode>(() => getAvatarMode());
  useEffect(() => {
    const sync = () => setMode(getAvatarMode());
    window.addEventListener(PREFS_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(PREFS_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  return [mode, setAvatarMode];
}

export function useStreamerMode(): [boolean, (v: boolean) => void] {
  const [enabled, setEnabled] = useState<boolean>(() => getStreamerMode());
  useEffect(() => {
    const sync = () => setEnabled(getStreamerMode());
    window.addEventListener(PREFS_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(PREFS_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  return [enabled, setStreamerMode];
}
