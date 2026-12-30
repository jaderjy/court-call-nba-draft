import { local } from './browserStorage';

export interface DeepCutChallenge {
  n: string;
  d: string;
  pts: number;
  hits: number;
  mult: number;
  sq: string;
}

export interface DynastyChallenge {
  n: string;
  d: string;
  r: number;
  w: number;
  l: number;
  ovr?: number; // Read compatibility for older links.
}

const CLIENT_ID_KEY = 'hd_cid';

export function getOrCreateClientId(): string {
  try {
    const existing = local.getItem(CLIENT_ID_KEY);
    if (existing && existing.length >= 8) return existing;
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `hd_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    local.setItem(CLIENT_ID_KEY, generated);
    return generated;
  } catch {
    return `hd_tmp_${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function encodeChallengePayload(payload: object): string {
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeChallengePayload<T>(encoded: string): T | null {
  try {
    const padded = encoded.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    const binary = atob(padded + '='.repeat(padLen));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json);
    return parsed && typeof parsed === 'object' ? (parsed as T) : null;
  } catch {
    return null;
  }
}

export function buildChallengeUrl(path: '/shotclock' | '/deep-cut' | '/daily' | '/15-dollar-dynasty', payload: object): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://hoopduel.app';
  const token = encodeChallengePayload(payload);
  return `${origin}${path}?c=${encodeURIComponent(token)}`;
}

export function readChallengeFromUrl<T>(): T | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('c');
  if (!raw) return null;
  return decodeChallengePayload<T>(raw);
}
