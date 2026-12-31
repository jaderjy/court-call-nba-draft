export const ACCESS_TOKEN_COOKIE = 'hd_at';
export const REFRESH_TOKEN_COOKIE = 'hd_rt';
export const OAUTH_PKCE_COOKIE = 'hd_oauth_pkce';

const REFRESH_COOKIE_MAX_AGE = 60 * 60 * 24 * 30; // 30 days
const OAUTH_PKCE_MAX_AGE = 60 * 10; // 10 minutes

export function parseCookies(req) {
  const header = req?.headers?.cookie;
  const out = {};
  if (!header || typeof header !== 'string') return out;
  const parts = header.split(';');
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const rawVal = part.slice(eq + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}

export function serializeCookie(name, value, opts = {}) {
  const segments = [`${name}=${encodeURIComponent(String(value ?? ''))}`];
  segments.push(`Path=${opts.path || '/'}`);
  if (typeof opts.maxAge === 'number' && Number.isFinite(opts.maxAge)) {
    segments.push(`Max-Age=${Math.max(0, Math.floor(opts.maxAge))}`);
  }
  if (opts.httpOnly !== false) {
    segments.push('HttpOnly');
  }
  if (opts.secure) {
    segments.push('Secure');
  }
  segments.push(`SameSite=${opts.sameSite || 'Lax'}`);
  return segments.join('; ');
}

export function appendSetCookie(res, cookieStr) {
  const existing = res.getHeader('Set-Cookie');
  if (!existing) {
    res.setHeader('Set-Cookie', [cookieStr]);
  } else if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing, cookieStr]);
  } else {
    res.setHeader('Set-Cookie', [String(existing), cookieStr]);
  }
}

export function isSecureRequest(req) {
  if (process.env.NODE_ENV === 'production') return true;
  if (req?.secure) return true;
  const xfProto = String(req?.headers?.['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return xfProto === 'https';
}

export function setAuthCookies(req, res, { accessToken, refreshToken, expiresIn }) {
  const secure = isSecureRequest(req);
  const accessMaxAge = Number.isFinite(Number(expiresIn)) && Number(expiresIn) > 0
    ? Math.max(60, Math.floor(Number(expiresIn)))
    : 3600;
  if (accessToken) {
    appendSetCookie(res, serializeCookie(ACCESS_TOKEN_COOKIE, accessToken, {
      httpOnly: true,
      secure,
      sameSite: 'Lax',
      path: '/',
      maxAge: accessMaxAge,
    }));
  }
  if (refreshToken) {
    appendSetCookie(res, serializeCookie(REFRESH_TOKEN_COOKIE, refreshToken, {
      httpOnly: true,
      secure,
      sameSite: 'Lax',
      path: '/',
      maxAge: REFRESH_COOKIE_MAX_AGE,
    }));
  }
}

export function clearAuthCookies(req, res) {
  const secure = isSecureRequest(req);
  appendSetCookie(res, serializeCookie(ACCESS_TOKEN_COOKIE, '', {
    httpOnly: true,
    secure,
    sameSite: 'Lax',
    path: '/',
    maxAge: 0,
  }));
  appendSetCookie(res, serializeCookie(REFRESH_TOKEN_COOKIE, '', {
    httpOnly: true,
    secure,
    sameSite: 'Lax',
    path: '/',
    maxAge: 0,
  }));
}

export function setOAuthPkceCookie(req, res, payload) {
  const secure = isSecureRequest(req);
  appendSetCookie(res, serializeCookie(OAUTH_PKCE_COOKIE, JSON.stringify(payload), {
    httpOnly: true,
    secure,
    sameSite: 'Lax',
    path: '/api/auth',
    maxAge: OAUTH_PKCE_MAX_AGE,
  }));
}

export function readOAuthPkceCookie(req) {
  const cookies = parseCookies(req);
  const raw = cookies[OAUTH_PKCE_COOKIE];
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    if (typeof parsed.verifier !== 'string' || typeof parsed.provider !== 'string') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearOAuthPkceCookie(req, res) {
  const secure = isSecureRequest(req);
  appendSetCookie(res, serializeCookie(OAUTH_PKCE_COOKIE, '', {
    httpOnly: true,
    secure,
    sameSite: 'Lax',
    path: '/api/auth',
    maxAge: 0,
  }));
}
