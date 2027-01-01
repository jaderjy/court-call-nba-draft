import crypto from 'node:crypto';

export const ACCESS_TOKEN_COOKIE = 'hd_at';
export const REFRESH_TOKEN_COOKIE = 'hd_rt';
export const OAUTH_PKCE_COOKIE = 'hd_oauth_pkce';
export const GUEST_ID_COOKIE = 'hd_gid';

const REFRESH_COOKIE_MAX_AGE = 60 * 60 * 24 * 30; // 30 days
const OAUTH_PKCE_MAX_AGE = 60 * 10; // 10 minutes
export const GUEST_COOKIE_MAX_AGE = 60 * 60 * 24 * 365; // 1 year

const GUEST_CLIENT_ID_RE = /^[a-zA-Z0-9_-]{8,64}$/;
let ephemeralGuestSecret = null;

function getGuestCookieSecret() {
  const explicit = String(process.env.GUEST_COOKIE_SECRET || '').trim();
  if (explicit) return Buffer.from(explicit, 'utf8');
  const serviceKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '').trim();
  if (serviceKey) {
    return crypto.createHmac('sha256', serviceKey).update('hoopduel:guest-cookie:v1').digest();
  }
  if (!ephemeralGuestSecret) {
    ephemeralGuestSecret = crypto.randomBytes(32);
  }
  return ephemeralGuestSecret;
}

export function isValidGuestClientId(raw) {
  return typeof raw === 'string' && GUEST_CLIENT_ID_RE.test(raw);
}

export function mintGuestClientId() {
  return `hd_${crypto.randomBytes(16).toString('base64url')}`;
}

export function signGuestCookieValue(clientId) {
  if (!isValidGuestClientId(clientId)) {
    throw new Error('Invalid guest clientId for cookie signing.');
  }
  const sig = crypto
    .createHmac('sha256', getGuestCookieSecret())
    .update(`hd_gid:v1:${clientId}`)
    .digest('base64url');
  return `${clientId}.${sig}`;
}

export function verifyGuestCookieValue(raw) {
  if (typeof raw !== 'string' || !raw) return null;
  const dot = raw.indexOf('.');
  if (dot <= 0 || dot !== raw.lastIndexOf('.')) return null;
  const clientId = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  if (!isValidGuestClientId(clientId) || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', getGuestCookieSecret())
    .update(`hd_gid:v1:${clientId}`)
    .digest('base64url');
  const actualBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (actualBuf.length !== expectedBuf.length) return null;
  return crypto.timingSafeEqual(actualBuf, expectedBuf) ? clientId : null;
}

export function readGuestCookieFromHeader(cookieHeader) {
  if (!cookieHeader || typeof cookieHeader !== 'string') return null;
  const parsed = parseCookies({ headers: { cookie: cookieHeader } });
  return verifyGuestCookieValue(parsed[GUEST_ID_COOKIE]);
}

export function readGuestCookie(req) {
  const cookies = parseCookies(req);
  return verifyGuestCookieValue(cookies[GUEST_ID_COOKIE]);
}

export function setGuestCookie(req, res, clientId) {
  const secure = isSecureRequest(req);
  const signed = signGuestCookieValue(clientId);
  appendSetCookie(res, serializeCookie(GUEST_ID_COOKIE, signed, {
    httpOnly: true,
    secure,
    sameSite: 'Lax',
    path: '/',
    maxAge: GUEST_COOKIE_MAX_AGE,
  }));
}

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
