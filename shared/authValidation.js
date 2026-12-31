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
