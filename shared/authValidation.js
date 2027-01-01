const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const AUTH_LOOP_PATHS = new Set(['/login', '/signup', '/forgot-password', '/reset-password']);

export function sanitizeReturnTo(raw) {
  if (typeof raw !== 'string') return '/';
  const s = raw.trim();
  if (!s) return '/';
  if (!s.startsWith('/') || s.startsWith('//') || s.includes('\\')) return '/';
  if (/[\u0000-\u001f\u007f]/.test(s)) return '/';
  // Reject schemes like /foo?bar or embedded protocol prefixes just in case
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(s)) return '/';
  let parsed;
  try {
    parsed = new URL(s, 'https://hoopduel.local');
  } catch {
    return '/';
  }
  if (parsed.origin !== 'https://hoopduel.local') return '/';
  const pathname = (parsed.pathname || '/').replace(/\/+$/, '') || '/';
  if (AUTH_LOOP_PATHS.has(pathname)) return '/';
  return `${pathname}${parsed.search || ''}${parsed.hash || ''}`;
}

export function validateEmail(raw) {
  if (typeof raw !== 'string') return { ok: false, error: 'Please enter a valid email address.' };
  const email = raw.trim().toLowerCase();
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  return { ok: true, email };
}

export function validatePassword(raw) {
  if (typeof raw !== 'string') return { ok: false, error: 'Password must be at least 8 characters.' };
  if (raw.length < 8) return { ok: false, error: 'Password must be at least 8 characters.' };
  if (raw.length > 128) return { ok: false, error: 'Password must be 128 characters or fewer.' };
  return { ok: true, password: raw };
}

export function sanitizeDisplayName(raw, fallbackEmail = '') {
  const cleaned = String(raw || '').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 32);
  if (cleaned) return cleaned;
  if (typeof fallbackEmail === 'string' && fallbackEmail.includes('@')) {
    const localPart = fallbackEmail.split('@')[0].replace(/[^a-zA-Z0-9 ._-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 32);
    if (localPart) return localPart;
  }
  return 'Hooper';
}

export function sanitizeAvatarUrl(raw) {
  if (raw == null || raw === '') return { ok: true, avatarUrl: '' };
  if (typeof raw !== 'string') return { ok: false, error: 'Avatar URL must be a valid web link.' };
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, avatarUrl: '' };
  if (trimmed.length > 500) return { ok: false, error: 'Avatar URL is too long (max 500 characters).' };
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Avatar URL must start with https:// or http://.' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'Avatar URL must start with https:// or http://.' };
  }
  return { ok: true, avatarUrl: parsed.toString() };
}

export const RESERVED_HANDLES = new Set([
  'admin', 'administrator', 'api', 'app', 'auth', 'account', 'accounts', 'about',
  'billing', 'blog', 'c', 'challenge', 'compare', 'contact', 'daily',
  'deep-cut', 'deep_cut', 'deepcut', 'draft', 'dynasty',
  '15-dollar-dynasty', '15_dollar_dynasty', '1v1-nba-draft', '1v1_nba_draft',
  'final-24', 'final_24', 'final24', 'forgot-password', 'forgot_password',
  'gm', 'guest', 'help', 'home', 'hoopduel', 'hoopduelapp',
  'how-to-play', 'how_to_play', 'league', 'leagues', 'legal', 'live',
  'lobby', 'login', 'logout', 'match', 'matches', 'me', 'mod', 'moderator',
  'official', 'play', 'privacy', 'pro', 'profile', 'profiles', 'rankings',
  'reset-password', 'reset_password', 'robots', 'root', 'room', 'rooms',
  'settings', 'shotclock', 'signin', 'signout', 'signup', 'sitemap',
  'staff', 'status', 'support', 'system', 'terms', 'user', 'users', 'www',
]);

export const JERSEY_COLOR_PRESETS = [
  '#D24B0C',
  '#1D4ED8',
  '#98002E',
  '#15803D',
  '#552583',
  '#E5B54F',
  '#0F766E',
  '#27272A',
];

const HANDLE_RE = /^[a-zA-Z0-9_]{3,20}$/;
const JERSEY_NUMBER_RE = /^(?:00|[0-9]{1,2})$/;
const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;
const BANNER_ID_RE = /^[a-zA-Z0-9_:-]{1,80}$/;

export function validateHandle(raw) {
  if (raw == null) return { ok: true, handle: null };
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Handles must be 3–20 characters using letters, numbers, or underscores.' };
  }
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, handle: null };
  const handle = trimmed.startsWith('@') ? trimmed.slice(1).trim() : trimmed;
  if (!HANDLE_RE.test(handle)) {
    return { ok: false, error: 'Handles must be 3–20 characters using letters, numbers, or underscores.' };
  }
  if (RESERVED_HANDLES.has(handle.toLowerCase())) {
    return { ok: false, error: 'That handle is reserved. Please choose another.' };
  }
  return { ok: true, handle };
}

export function sanitizeJerseyConfig(raw) {
  if (raw == null || raw === '') return { ok: true, jerseyConfig: {} };
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Invalid jersey configuration.' };
  }
  const rawNum = raw.number == null ? '' : String(raw.number).trim();
  const rawColor = raw.color == null ? '' : String(raw.color).trim();
  if (rawNum && !JERSEY_NUMBER_RE.test(rawNum)) {
    return { ok: false, error: 'Jersey number must be 00 or 0–99.' };
  }
  if (rawColor && !HEX_COLOR_RE.test(rawColor)) {
    return { ok: false, error: 'Jersey color must be a valid 6-digit hex color.' };
  }
  if (!rawNum && !rawColor) return { ok: true, jerseyConfig: {} };
  const color = rawColor ? rawColor.toUpperCase() : '#D24B0C';
  return {
    ok: true,
    jerseyConfig: rawNum ? { number: rawNum, color } : { color },
  };
}

export function sanitizePinnedBanners(raw) {
  if (raw == null) return { ok: true, pinnedBanners: [] };
  if (!Array.isArray(raw)) {
    return { ok: false, error: 'Pinned banners must be a list.' };
  }
  const seen = new Set();
  const unique = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const id = item.trim();
    if (!id) continue;
    if (!BANNER_ID_RE.test(id)) {
      return { ok: false, error: 'Invalid banner identifier.' };
    }
    if (!seen.has(id)) {
      seen.add(id);
      unique.push(id);
    }
  }
  if (unique.length > 3) {
    return { ok: false, error: 'You can pin at most 3 championship banners.' };
  }
  return { ok: true, pinnedBanners: unique };
}
