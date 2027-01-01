import crypto from 'node:crypto';
import express from 'express';
import { createClient } from '@supabase/supabase-js';
import {
  sanitizeAvatarUrl,
  sanitizeDisplayName,
  sanitizeJerseyConfig,
  sanitizePinnedBanners,
  sanitizeReturnTo,
  validateEmail,
  validateHandle,
  validatePassword,
} from '../shared/authValidation.js';
import { MAX_LOBBY_PRESETS, sanitizeLobbyPresets } from '../shared/lobbyPresets.js';
import {
  ACCESS_TOKEN_COOKIE,
  clearAuthCookies,
  clearOAuthPkceCookie,
  isValidGuestClientId,
  parseCookies,
  readOAuthPkceCookie,
  REFRESH_TOKEN_COOKIE,
  setAuthCookies,
  setOAuthPkceCookie,
} from './authCookies.js';
import { CANONICAL_ORIGIN } from './seoPrerender.js';
import { getEasternGraceDate, getTodayDateKey } from '../shared/dailyCalendar.js';

const OAUTH_PROVIDERS = new Set(['google', 'discord']);
const GOOGLE_AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_CALLBACK_URL = `${CANONICAL_ORIGIN}/api/auth/google/callback`;
const RATE_WINDOW_MS = 15 * 60 * 1000;

function createSlidingLimiter(maxHits, windowMs = RATE_WINDOW_MS) {
  const hits = new Map();
  return function check(key) {
    const now = Date.now();
    const bucketKey = String(key || 'unknown').slice(0, 128);
    const list = (hits.get(bucketKey) || []).filter((ts) => now - ts < windowMs);
    if (list.length >= maxHits) {
      hits.set(bucketKey, list);
      return false;
    }
    list.push(now);
    hits.set(bucketKey, list);
    if (hits.size > 2000) {
      for (const [k, vals] of hits.entries()) {
        const fresh = vals.filter((ts) => now - ts < windowMs);
        if (fresh.length === 0) hits.delete(k);
        else hits.set(k, fresh);
      }
    }
    return true;
  };
}

function base64Url(buf) {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function createPkcePair() {
  const verifier = base64Url(crypto.randomBytes(32));
  const challenge = base64Url(crypto.createHash('sha256').update(verifier).digest());
  return { verifier, challenge };
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a || ''), 'utf8');
  const right = Buffer.from(String(b || ''), 'utf8');
  return left.length > 0 && left.length === right.length && crypto.timingSafeEqual(left, right);
}

/**
 * Direct Google sign-in: Google returns to hoopduel.app instead of <project>.supabase.co, so the
 * consent screen names our domain. Supabase still owns the accounts. It matches the same Google
 * identity (`sub`) whichever route the player used, so existing accounts carry over.
 */
function createGoogleDirectClient() {
  const clientId = String(process.env.GOOGLE_OAUTH_CLIENT_ID || '').trim();
  const clientSecret = String(process.env.GOOGLE_OAUTH_CLIENT_SECRET || '').trim();
  if (!clientId || !clientSecret) return null;
  return {
    // Credentials alone only enable the ?via=direct test link; this flag switches every player over.
    enabledForAll: process.env.GOOGLE_OAUTH_DIRECT === '1',
    buildUrl({ state, nonce, challenge }) {
      const qs = new URLSearchParams({
        client_id: clientId,
        redirect_uri: GOOGLE_CALLBACK_URL,
        response_type: 'code',
        scope: 'openid email profile',
        state,
        // Supabase hashes the raw nonce (SHA-256 hex) and compares it with the ID token's claim.
        nonce: crypto.createHash('sha256').update(nonce).digest('hex'),
        code_challenge: challenge,
        code_challenge_method: 'S256',
      });
      return `${GOOGLE_AUTHORIZE_URL}?${qs.toString()}`;
    },
    async exchangeCode({ code, verifier }) {
      const resp = await fetch(GOOGLE_TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: GOOGLE_CALLBACK_URL,
          code_verifier: verifier,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      const body = await resp.json().catch(() => ({}));
      if (!resp.ok || !body?.id_token) {
        return { error: `Google token exchange failed (${body?.error || resp.status})` };
      }
      return { idToken: body.id_token, accessToken: body.access_token };
    },
  };
}

function extractProviders(user) {
  const set = new Set();
  const metaProviders = user?.app_metadata?.providers;
  if (Array.isArray(metaProviders)) {
    for (const p of metaProviders) if (typeof p === 'string' && p) set.add(p.toLowerCase());
  }
  const primary = user?.app_metadata?.provider;
  if (typeof primary === 'string' && primary) set.add(primary.toLowerCase());
  if (Array.isArray(user?.identities)) {
    for (const ident of user.identities) {
      if (typeof ident?.provider === 'string' && ident.provider) set.add(ident.provider.toLowerCase());
    }
  }
  if (set.size === 0 && user?.email) set.add('email');
  return Array.from(set);
}

function formatPublicUser(user) {
  if (!user) return null;
  const providers = extractProviders(user);
  return {
    id: String(user.id),
    email: String(user.email || ''),
    providers,
    hasPassword: providers.includes('email'),
  };
}

function extractSocialSeed(user) {
  const meta = user?.user_metadata || {};
  const rawName = meta.full_name || meta.name || meta.preferred_username || meta.user_name || meta.custom_claims?.global_name || '';
  const rawAvatar = meta.avatar_url || meta.picture || '';
  const avatarRes = sanitizeAvatarUrl(rawAvatar);
  return {
    displayName: sanitizeDisplayName(rawName, user?.email || ''),
    avatarUrl: avatarRes.ok ? avatarRes.avatarUrl : '',
  };
}

function createSupabaseAdapter() {
  const url = String(process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const anonKey = String(process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || '').trim();
  const serviceKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '').trim();
  if (!url || !anonKey) return null;

  const clientOpts = {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  };
  const publicClient = () => createClient(url, anonKey, clientOpts);
  const adminClient = serviceKey ? createClient(url, serviceKey, clientOpts) : null;

  const findUserByEmailAdmin = async (email) => {
    if (!adminClient) return null;
    const target = email.toLowerCase();
    // Supabase listUsers paginates; scan up to 5 pages (500 users per page) safely
    for (let page = 1; page <= 5; page++) {
      const { data, error } = await adminClient.auth.admin.listUsers({ page, perPage: 500 });
      if (error) return null;
      const users = data?.users || [];
      const found = users.find((u) => String(u.email || '').toLowerCase() === target);
      if (found) return found;
      if (users.length < 500) break;
    }
    return null;
  };

  return {
    kind: 'supabase',
    hasAdmin: Boolean(adminClient),
    async findExistingUserByEmail(email) {
      return findUserByEmailAdmin(email);
    },
    async signUp({ email, password, displayName }) {
      const client = publicClient();
      const { data, error } = await client.auth.signUp({
        email,
        password,
        options: { data: { full_name: displayName } },
      });
      if (error) {
        const msg = String(error.message || '');
        if (/already registered|already exists|duplicate/i.test(msg)) {
          return { conflict: true, error: 'An account with this email already exists. Log in with your password or social provider instead.' };
        }
        return { error: msg || 'Could not create your account.' };
      }
      const user = data?.user;
      if (!user) return { error: 'Could not create your account.' };
      // When Confirm Email is enabled, Supabase returns an obfuscated user with empty identities on duplicates
      if (Array.isArray(user.identities) && user.identities.length === 0) {
        return { conflict: true, error: 'An account with this email already exists. Log in with your password or social provider instead.' };
      }
      if (!data?.session) {
        return {
          needsEmailConfirmConfig: true,
          error: 'Instant signup requires "Confirm email" to be disabled in Supabase Auth settings.',
        };
      }
      return { user, session: data.session };
    },
    async signInWithPassword({ email, password }) {
      const client = publicClient();
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error || !data?.session || !data?.user) {
        return { error: 'Invalid email or password.' };
      }
      return { user: data.user, session: data.session };
    },
    async getUserFromAccessToken(accessToken) {
      if (!accessToken) return null;
      const client = publicClient();
      const { data, error } = await client.auth.getUser(accessToken);
      if (error || !data?.user) return null;
      return data.user;
    },
    async refreshSession(refreshToken) {
      if (!refreshToken) return null;
      const client = publicClient();
      const { data, error } = await client.auth.refreshSession({ refresh_token: refreshToken });
      if (error || !data?.session || !data?.user) return null;
      return { user: data.user, session: data.session };
    },
    async signOutToken(accessToken) {
      if (!accessToken) return;
      if (adminClient) {
        try {
          await adminClient.auth.admin.signOut(accessToken, 'local');
          return;
        } catch {}
      }
      try {
        const client = createClient(url, anonKey, {
          ...clientOpts,
          global: { headers: { Authorization: `Bearer ${accessToken}` } },
        });
        await client.auth.signOut({ scope: 'local' });
      } catch {}
    },
    async globalSignOut(accessToken, userId) {
      if (adminClient && accessToken) {
        try {
          await adminClient.auth.admin.signOut(accessToken, 'global');
          return true;
        } catch {}
      }
      if (accessToken) {
        try {
          const client = createClient(url, anonKey, {
            ...clientOpts,
            global: { headers: { Authorization: `Bearer ${accessToken}` } },
          });
          await client.auth.signOut({ scope: 'global' });
          return true;
        } catch {}
      }
      // Best-effort note: if service role is configured without an accessToken, GoTrue requires JWT for admin.signOut
      void userId;
      return false;
    },
    buildOAuthUrl({ provider, redirectTo, challenge }) {
      const qs = new URLSearchParams({
        provider,
        redirect_to: redirectTo,
        code_challenge: challenge,
        code_challenge_method: 's256',
      });
      return `${url}/auth/v1/authorize?${qs.toString()}`;
    },
    async exchangePkceCode({ code, verifier }) {
      const resp = await fetch(`${url}/auth/v1/token?grant_type=pkce`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: anonKey,
        },
        body: JSON.stringify({ auth_code: code, code_verifier: verifier }),
      });
      const body = await resp.json().catch(() => ({}));
      if (!resp.ok || !body?.access_token || !body?.user) {
        return { error: body?.error_description || body?.msg || 'Could not complete social sign-in.' };
      }
      return {
        user: body.user,
        session: {
          access_token: body.access_token,
          refresh_token: body.refresh_token,
          expires_in: body.expires_in,
        },
      };
    },
    async signInWithGoogleIdToken({ idToken, accessToken, nonce }) {
      const client = publicClient();
      const { data, error } = await client.auth.signInWithIdToken({
        provider: 'google',
        token: idToken,
        access_token: accessToken,
        nonce,
      });
      if (error || !data?.session || !data?.user) {
        return { error: error?.message || 'Could not complete social sign-in.' };
      }
      return { user: data.user, session: data.session };
    },
    async requestPasswordReset({ email, redirectTo }) {
      const client = publicClient();
      await client.auth.resetPasswordForEmail(email, { redirectTo });
      return { ok: true };
    },
    async resetPasswordWithTokens({ password, accessToken, refreshToken }) {
      if (!accessToken || !refreshToken) {
        return { error: 'This password reset link is invalid or expired. Please request a new one.' };
      }
      const client = publicClient();
      const { data: setData, error: setErr } = await client.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });
      if (setErr || !setData?.user || !setData?.session) {
        return { error: 'This password reset link is invalid or expired. Please request a new one.' };
      }
      const { error: updErr } = await client.auth.updateUser({ password });
      if (updErr) return { error: updErr.message || 'Could not update your password.' };
      await this.globalSignOut(setData.session.access_token, setData.user.id);
      return { ok: true, userId: setData.user.id };
    },
    async updateEmail({ userId, accessToken, refreshToken, newEmail }) {
      if (adminClient) {
        const { data, error } = await adminClient.auth.admin.updateUserById(userId, {
          email: newEmail,
          email_confirm: true,
        });
        if (error) {
          if (/already/i.test(String(error.message || ''))) {
            return { conflict: true, error: 'That email address is already in use.' };
          }
          return { error: error.message || 'Could not update your email.' };
        }
        return { ok: true, email: data?.user?.email || newEmail };
      }
      if (!accessToken || !refreshToken) return { error: 'Session expired. Please log in again.' };
      const client = publicClient();
      const { error: setErr } = await client.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });
      if (setErr) return { error: 'Session expired. Please log in again.' };
      const { data, error } = await client.auth.updateUser({ email: newEmail });
      if (error) {
        if (/already/i.test(String(error.message || ''))) {
          return { conflict: true, error: 'That email address is already in use.' };
        }
        return { error: error.message || 'Could not update your email.' };
      }
      return { ok: true, email: data?.user?.email || newEmail, pendingConfirmation: true };
    },
    async updatePassword({ userId, accessToken, refreshToken, email, hasPassword, currentPassword, newPassword }) {
      if (hasPassword) {
        const check = await this.signInWithPassword({ email, password: currentPassword });
        if (check.error) return { error: 'Current password is incorrect.' };
      }
      if (adminClient) {
        const { error } = await adminClient.auth.admin.updateUserById(userId, { password: newPassword });
        if (error) return { error: error.message || 'Could not change your password.' };
        await this.globalSignOut(accessToken, userId);
        const reauth = await this.signInWithPassword({ email, password: newPassword });
        if (reauth.session) return { ok: true, session: reauth.session, user: reauth.user };
        return { ok: true, session: null };
      }
      if (!accessToken || !refreshToken) return { error: 'Session expired. Please log in again.' };
      const client = publicClient();
      const { error: setErr } = await client.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });
      if (setErr) return { error: 'Session expired. Please log in again.' };
      const { error } = await client.auth.updateUser({ password: newPassword });
      if (error) return { error: error.message || 'Could not change your password.' };
      await this.globalSignOut(accessToken, userId);
      const reauth = await this.signInWithPassword({ email, password: newPassword });
      return { ok: true, session: reauth.session || null, user: reauth.user || null };
    },
    async deleteUser(userId) {
      if (!adminClient) {
        return { error: 'Account deletion requires SUPABASE_SERVICE_ROLE_KEY to be configured on the server.' };
      }
      const { error } = await adminClient.auth.admin.deleteUser(userId);
      if (error) return { error: error.message || 'Could not delete your account.' };
      return { ok: true };
    },
  };
}

function createTestAuthAdapter() {
  const usersById = new Map();
  const userIdByEmail = new Map();
  const accessTokens = new Map(); // token -> { userId, expiresAt }
  const refreshTokens = new Map(); // token -> { userId }
  const pkceCodes = new Map(); // code -> { challenge, provider, email, fullName, avatarUrl }
  const resetTokens = new Map(); // code -> { userId, accessToken, refreshToken, expiresAt }
  let lastResetIssued = null;
  let getUserCalls = 0;

  const hashPw = (password, salt = crypto.randomBytes(12).toString('hex')) => {
    const hash = crypto.scryptSync(password, salt, 32).toString('hex');
    return `${salt}:${hash}`;
  };
  const verifyPw = (password, stored) => {
    if (!stored) return false;
    const [salt, hash] = stored.split(':');
    if (!salt || !hash) return false;
    const attempt = crypto.scryptSync(password, salt, 32);
    const expected = Buffer.from(hash, 'hex');
    return attempt.length === expected.length && crypto.timingSafeEqual(attempt, expected);
  };
  const toPublic = (u) => ({
    id: u.id,
    email: u.email,
    app_metadata: { provider: u.providers[0], providers: u.providers },
    user_metadata: u.user_metadata || {},
    identities: u.providers.map((provider) => ({ provider })),
  });
  const issueSession = (userId) => {
    const at = `test_at_${crypto.randomBytes(18).toString('hex')}`;
    const rt = `test_rt_${crypto.randomBytes(18).toString('hex')}`;
    accessTokens.set(at, { userId, rt, expiresAt: Date.now() + 3600_000 });
    refreshTokens.set(rt, { userId });
    return { access_token: at, refresh_token: rt, expires_in: 3600 };
  };
  const revokeAllForUser = (userId) => {
    for (const [k, v] of accessTokens.entries()) if (v.userId === userId) accessTokens.delete(k);
    for (const [k, v] of refreshTokens.entries()) if (v.userId === userId) refreshTokens.delete(k);
  };

  return {
    kind: 'test',
    hasAdmin: true,
    __getLastReset() {
      return lastResetIssued;
    },
    __getStats() {
      return { getUserCalls };
    },
    async findExistingUserByEmail(email) {
      const id = userIdByEmail.get(email.toLowerCase());
      return id ? toPublic(usersById.get(id)) : null;
    },
    async signUp({ email, password, displayName }) {
      const key = email.toLowerCase();
      if (userIdByEmail.has(key)) {
        return { conflict: true, error: 'An account with this email already exists. Log in with your password or social provider instead.' };
      }
      const id = `usr_${crypto.randomBytes(8).toString('hex')}`;
      const u = {
        id,
        email: key,
        passwordHash: hashPw(password),
        providers: ['email'],
        user_metadata: { full_name: displayName },
      };
      usersById.set(id, u);
      userIdByEmail.set(key, id);
      return { user: toPublic(u), session: issueSession(id) };
    },
    async signInWithPassword({ email, password }) {
      const id = userIdByEmail.get(email.toLowerCase());
      const u = id ? usersById.get(id) : null;
      if (!u || !u.passwordHash || !verifyPw(password, u.passwordHash)) {
        return { error: 'Invalid email or password.' };
      }
      return { user: toPublic(u), session: issueSession(u.id) };
    },
    async getUserFromAccessToken(token) {
      getUserCalls += 1;
      const rec = accessTokens.get(token);
      if (!rec || rec.expiresAt < Date.now()) return null;
      const u = usersById.get(rec.userId);
      return u ? toPublic(u) : null;
    },
    async refreshSession(rt) {
      const rec = refreshTokens.get(rt);
      if (!rec) return null;
      const u = usersById.get(rec.userId);
      if (!u) return null;
      refreshTokens.delete(rt);
      return { user: toPublic(u), session: issueSession(u.id) };
    },
    async signOutToken(token) {
      const rec = accessTokens.get(token);
      if (rec?.rt) refreshTokens.delete(rec.rt);
      accessTokens.delete(token);
    },
    async globalSignOut(_token, userId) {
      if (userId) revokeAllForUser(userId);
      return true;
    },
    buildOAuthUrl({ provider, redirectTo, challenge }) {
      const code = `pkce_${crypto.randomBytes(10).toString('hex')}`;
      const email = provider === 'discord' ? 'discord-hooper@example.test' : 'google-hooper@example.test';
      const fullName = provider === 'discord' ? 'Discord Hooper' : 'Google Hooper';
      const avatarUrl = `https://example.test/avatars/${provider}.png`;
      pkceCodes.set(code, { challenge, provider, email, fullName, avatarUrl });
      const sep = redirectTo.includes('?') ? '&' : '?';
      return `${redirectTo}${sep}code=${encodeURIComponent(code)}`;
    },
    async exchangePkceCode({ code, verifier }) {
      const entry = pkceCodes.get(code);
      pkceCodes.delete(code);
      if (!entry) return { error: 'Invalid or expired social sign-in code.' };
      const computed = base64Url(crypto.createHash('sha256').update(verifier).digest());
      if (computed !== entry.challenge) return { error: 'PKCE verification failed.' };
      let id = userIdByEmail.get(entry.email);
      let u = id ? usersById.get(id) : null;
      if (u && !u.providers.includes(entry.provider)) {
        // Safe account linking: do not silently attach social provider to an unverified password account
        return { error: 'An account with this email already exists. Log in with your existing sign-in method.' };
      }
      if (!u) {
        id = `usr_${crypto.randomBytes(8).toString('hex')}`;
        u = {
          id,
          email: entry.email,
          passwordHash: null,
          providers: [entry.provider],
          user_metadata: { full_name: entry.fullName, avatar_url: entry.avatarUrl },
        };
        usersById.set(id, u);
        userIdByEmail.set(entry.email, id);
      }
      return { user: toPublic(u), session: issueSession(u.id) };
    },
    async requestPasswordReset({ email }) {
      const id = userIdByEmail.get(email.toLowerCase());
      if (id) {
        const sess = issueSession(id);
        const code = `rst_${crypto.randomBytes(10).toString('hex')}`;
        const rec = { userId: id, code, accessToken: sess.access_token, refreshToken: sess.refresh_token, expiresAt: Date.now() + 600_000 };
        resetTokens.set(code, rec);
        lastResetIssued = rec;
      }
      return { ok: true };
    },
    async resetPasswordWithTokens({ password, code, accessToken }) {
      let rec = null;
      if (code && resetTokens.has(code)) {
        rec = resetTokens.get(code);
        resetTokens.delete(code);
      } else if (accessToken) {
        for (const [k, v] of resetTokens.entries()) {
          if (v.accessToken === accessToken) {
            rec = v;
            resetTokens.delete(k);
            break;
          }
        }
      }
      if (!rec || rec.expiresAt < Date.now()) {
        return { error: 'This password reset link is invalid or expired. Please request a new one.' };
      }
      const u = usersById.get(rec.userId);
      if (!u) return { error: 'Account not found.' };
      u.passwordHash = hashPw(password);
      if (!u.providers.includes('email')) u.providers.push('email');
      revokeAllForUser(u.id);
      return { ok: true, userId: u.id };
    },
    async updateEmail({ userId, newEmail }) {
      const key = newEmail.toLowerCase();
      const owner = userIdByEmail.get(key);
      if (owner && owner !== userId) {
        return { conflict: true, error: 'That email address is already in use.' };
      }
      const u = usersById.get(userId);
      if (!u) return { error: 'Account not found.' };
      userIdByEmail.delete(u.email);
      u.email = key;
      userIdByEmail.set(key, userId);
      return { ok: true, email: key };
    },
    async updatePassword({ userId, hasPassword, currentPassword, newPassword }) {
      const u = usersById.get(userId);
      if (!u) return { error: 'Account not found.' };
      if (hasPassword && (!currentPassword || !verifyPw(currentPassword, u.passwordHash))) {
        return { error: 'Current password is incorrect.' };
      }
      u.passwordHash = hashPw(newPassword);
      if (!u.providers.includes('email')) u.providers.push('email');
      revokeAllForUser(userId);
      return { ok: true, session: issueSession(userId), user: toPublic(u) };
    },
    async deleteUser(userId) {
      const u = usersById.get(userId);
      if (!u) return { ok: true };
      revokeAllForUser(userId);
      userIdByEmail.delete(u.email);
      usersById.delete(userId);
      return { ok: true };
    },
  };
}

const TOKEN_CACHE_MAX = 2000;
const TOKEN_CACHE_TTL_MS = 60_000;

function hashTokenKey(token) {
  return crypto.createHash('sha256').update(String(token || '')).digest('base64url');
}

function decodeJwtPayload(token) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

function tryVerifyLocalSupabaseJwt(accessToken) {
  const secret = String(process.env.SUPABASE_JWT_SECRET || '').trim();
  if (!secret || typeof accessToken !== 'string') return null;
  const parts = accessToken.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) return null;
  try {
    const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
    if (header?.alg !== 'HS256') return null;
    const expected = crypto
      .createHmac('sha256', secret)
      .update(`${headerB64}.${payloadB64}`)
      .digest('base64url');
    const actualBuf = Buffer.from(sigB64, 'utf8');
    const expectedBuf = Buffer.from(expected, 'utf8');
    if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
      return null;
    }
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    const nowSec = Math.floor(Date.now() / 1000);
    if (!payload?.sub || !payload?.exp || Number(payload.exp) <= nowSec) return null;
    return {
      id: String(payload.sub),
      email: String(payload.email || ''),
      app_metadata: payload.app_metadata || {},
      user_metadata: payload.user_metadata || {},
      identities: Array.isArray(payload.app_metadata?.providers)
        ? payload.app_metadata.providers.map((provider) => ({ provider }))
        : undefined,
    };
  } catch {
    return null;
  }
}

export function createAuthRouter({ leaderboardStore, getSiteOrigin }) {
  const isTestMode = process.env.AUTH_TEST_MODE === '1' && process.env.NODE_ENV !== 'production' && !process.env.SUPABASE_URL;
  const adapter = createSupabaseAdapter() || (isTestMode ? createTestAuthAdapter() : null);

  const googleDirect = adapter?.signInWithGoogleIdToken ? createGoogleDirectClient() : null;

  const router = express.Router();
  const limitSignup = createSlidingLimiter(10);
  const limitLogin = createSlidingLimiter(15);
  const limitForgotIp = createSlidingLimiter(5);
  const limitForgotEmail = createSlidingLimiter(3);
  const limitReset = createSlidingLimiter(10);
  const limitAccount = createSlidingLimiter(20);

  // Short-TTL verified token cache avoids a Supabase network hop on every read route.
  const verifiedTokenCache = new Map(); // tokenHash -> { user, userId, expiresAt }

  function cacheVerifiedUser(accessToken, rawUser) {
    if (!accessToken || !rawUser) return null;
    const publicUser = formatPublicUser(rawUser);
    if (!publicUser) return null;
    const now = Date.now();
    const jwtPayload = decodeJwtPayload(accessToken);
    const jwtExpMs = jwtPayload?.exp ? Number(jwtPayload.exp) * 1000 : now + TOKEN_CACHE_TTL_MS;
    const expiresAt = Math.min(now + TOKEN_CACHE_TTL_MS, jwtExpMs);
    if (expiresAt <= now) return publicUser;
    const key = hashTokenKey(accessToken);
    if (verifiedTokenCache.size >= TOKEN_CACHE_MAX) {
      for (const [k, entry] of verifiedTokenCache.entries()) {
        if (entry.expiresAt <= now) verifiedTokenCache.delete(k);
      }
      if (verifiedTokenCache.size >= TOKEN_CACHE_MAX) {
        verifiedTokenCache.delete(verifiedTokenCache.keys().next().value);
      }
    }
    verifiedTokenCache.set(key, { user: publicUser, userId: publicUser.id, expiresAt });
    return publicUser;
  }

  function readCachedUser(accessToken) {
    if (!accessToken) return null;
    const key = hashTokenKey(accessToken);
    const entry = verifiedTokenCache.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      verifiedTokenCache.delete(key);
      return null;
    }
    return entry.user;
  }

  function evictToken(accessToken) {
    if (!accessToken) return;
    verifiedTokenCache.delete(hashTokenKey(accessToken));
  }

  function evictUserTokens(userId) {
    if (!userId) return;
    const target = String(userId);
    for (const [k, entry] of verifiedTokenCache.entries()) {
      if (entry.userId === target) verifiedTokenCache.delete(k);
    }
  }

  const noStore = (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  };

  async function resolveSession(req, res, { allowCache = true } = {}) {
    if (!adapter) return null;
    const cookies = parseCookies(req);
    const at = cookies[ACCESS_TOKEN_COOKIE] || '';
    const rt = cookies[REFRESH_TOKEN_COOKIE] || '';
    if (!at && !rt) return null;

    if (at) {
      if (allowCache) {
        const cached = readCachedUser(at);
        if (cached) {
          req.authAccessToken = at;
          req.authRefreshToken = rt;
          return cached;
        }
        const localUser = tryVerifyLocalSupabaseJwt(at);
        if (localUser) {
          req.authAccessToken = at;
          req.authRefreshToken = rt;
          return cacheVerifiedUser(at, localUser);
        }
      }
      const user = await adapter.getUserFromAccessToken(at);
      if (user) {
        req.authAccessToken = at;
        req.authRefreshToken = rt;
        return cacheVerifiedUser(at, user);
      }
      evictToken(at);
    }
    if (rt) {
      const refreshed = await adapter.refreshSession(rt);
      if (refreshed?.user && refreshed?.session) {
        setAuthCookies(req, res, {
          accessToken: refreshed.session.access_token,
          refreshToken: refreshed.session.refresh_token,
          expiresIn: refreshed.session.expires_in,
        });
        req.authAccessToken = refreshed.session.access_token;
        req.authRefreshToken = refreshed.session.refresh_token;
        return cacheVerifiedUser(refreshed.session.access_token, refreshed.user);
      }
    }
    clearAuthCookies(req, res);
    return null;
  }

  /**
   * Identifies the account behind a Socket.IO handshake. A handshake cannot set cookies, so it never refreshes
   * a session: an expired token reads as signed out until the page refreshes it and reconnects.
   */
  async function getHandshakeUser(cookieHeader) {
    if (!adapter) return null;
    const token = parseCookies({ headers: { cookie: cookieHeader || '' } })[ACCESS_TOKEN_COOKIE] || '';
    if (!token) return null;
    const known = readCachedUser(token);
    if (known) return known;
    try {
      const user = tryVerifyLocalSupabaseJwt(token) || await adapter.getUserFromAccessToken(token);
      return user ? cacheVerifiedUser(token, user) : null;
    } catch {
      return null;
    }
  }

  async function attachAuthUser(req, res, next) {
    try {
      req.authUser = await resolveSession(req, res, { allowCache: true });
    } catch {
      req.authUser = null;
    }
    next();
  }

  async function requireAuth(req, res, next) {
    res.setHeader('Cache-Control', 'no-store');
    if (!adapter) {
      return res.status(503).json({ ok: false, error: 'Account service is not configured yet.' });
    }
    try {
      const user = await resolveSession(req, res, { allowCache: false });
      if (!user) {
        return res.status(401).json({ ok: false, error: 'Please log in to continue.' });
      }
      req.authUser = user;
      return next();
    } catch {
      return res.status(401).json({ ok: false, error: 'Please log in to continue.' });
    }
  }

  async function fetchStreakSafe(userId, clientId) {
    try {
      return await leaderboardStore.getDailyStreak({
        userId: userId || null,
        clientId: clientId || null,
        todayDate: getTodayDateKey(),
        graceDate: getEasternGraceDate(),
      });
    } catch {
      return null;
    }
  }

  async function fetchMilestonesSafe(userId, clientId) {
    try {
      return await leaderboardStore.listMilestones({
        userId: userId || null,
        clientId: clientId || null,
      });
    } catch {
      return [];
    }
  }

  router.get('/api/me', noStore, attachAuthUser, async (req, res) => {
    const guestClientId = req.guestClientId || null;
    if (!adapter) {
      const [streak, milestones] = await Promise.all([
        fetchStreakSafe(null, guestClientId),
        fetchMilestonesSafe(null, guestClientId),
      ]);
      return res.json({ ok: true, authConfigured: false, authenticated: false, user: null, profile: null, streak, milestones });
    }
    if (!req.authUser) {
      const [streak, milestones] = await Promise.all([
        fetchStreakSafe(null, guestClientId),
        fetchMilestonesSafe(null, guestClientId),
      ]);
      return res.json({ ok: true, authConfigured: true, authenticated: false, user: null, profile: null, streak, milestones });
    }
    try {
      const [profile, streak, milestones] = await Promise.all([
        leaderboardStore.ensureProfile({
          userId: req.authUser.id,
          displayName: sanitizeDisplayName('', req.authUser.email),
          avatarUrl: '',
        }),
        fetchStreakSafe(req.authUser.id, guestClientId),
        fetchMilestonesSafe(req.authUser.id, guestClientId),
      ]);
      return res.json({
        ok: true,
        authConfigured: true,
        authenticated: true,
        user: req.authUser,
        profile,
        streak,
        milestones,
      });
    } catch (err) {
      console.error('GET /api/me profile error:', err?.message || err);
      const [streak, milestones] = await Promise.all([
        fetchStreakSafe(req.authUser.id, guestClientId),
        fetchMilestonesSafe(req.authUser.id, guestClientId),
      ]);
      return res.json({
        ok: true,
        authConfigured: true,
        authenticated: true,
        user: req.authUser,
        profile: {
          userId: req.authUser.id,
          displayName: sanitizeDisplayName('', req.authUser.email),
          avatarUrl: '',
          handle: null,
          jerseyConfig: {},
          pinnedBanners: [],
          preferences: {},
          isPublic: false,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
        streak,
        milestones,
      });
    }
  });

  router.post('/api/auth/signup', noStore, async (req, res) => {
    if (!adapter) return res.status(503).json({ ok: false, error: 'Account service is not configured yet.' });
    if (!limitSignup(req.ip)) {
      return res.status(429).json({ ok: false, error: 'Too many signup attempts. Please wait a bit and try again.' });
    }
    const emailRes = validateEmail(req.body?.email);
    if (!emailRes.ok) return res.status(400).json({ ok: false, error: emailRes.error });
    const pwRes = validatePassword(req.body?.password);
    if (!pwRes.ok) return res.status(400).json({ ok: false, error: pwRes.error });
    const displayName = sanitizeDisplayName(req.body?.displayName, emailRes.email);

    try {
      const existing = await adapter.findExistingUserByEmail(emailRes.email);
      if (existing) {
        return res.status(409).json({
          ok: false,
          error: 'An account with this email already exists. Log in with your password or social provider instead.',
        });
      }
      const outcome = await adapter.signUp({
        email: emailRes.email,
        password: pwRes.password,
        displayName,
      });
      if (outcome.conflict) return res.status(409).json({ ok: false, error: outcome.error });
      if (outcome.error || !outcome.user || !outcome.session) {
        return res.status(400).json({ ok: false, error: outcome.error || 'Could not create your account.' });
      }
      setAuthCookies(req, res, {
        accessToken: outcome.session.access_token,
        refreshToken: outcome.session.refresh_token,
        expiresIn: outcome.session.expires_in,
      });
      const user = cacheVerifiedUser(outcome.session.access_token, outcome.user) || formatPublicUser(outcome.user);
      const profile = await leaderboardStore.ensureProfile({
        userId: user.id,
        displayName,
        avatarUrl: '',
      });
      return res.json({ ok: true, user, profile });
    } catch (err) {
      console.error('POST /api/auth/signup error:', err?.message || err);
      return res.status(503).json({ ok: false, error: 'Could not create your account right now. Please try again.' });
    }
  });

  router.post('/api/auth/login', noStore, async (req, res) => {
    if (!adapter) return res.status(503).json({ ok: false, error: 'Account service is not configured yet.' });
    if (!limitLogin(req.ip)) {
      return res.status(429).json({ ok: false, error: 'Too many login attempts. Please wait a bit and try again.' });
    }
    const emailRes = validateEmail(req.body?.email);
    if (!emailRes.ok) return res.status(400).json({ ok: false, error: emailRes.error });
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password) return res.status(400).json({ ok: false, error: 'Please enter your password.' });

    try {
      const outcome = await adapter.signInWithPassword({ email: emailRes.email, password });
      if (outcome.error || !outcome.user || !outcome.session) {
        return res.status(401).json({ ok: false, error: 'Invalid email or password.' });
      }
      setAuthCookies(req, res, {
        accessToken: outcome.session.access_token,
        refreshToken: outcome.session.refresh_token,
        expiresIn: outcome.session.expires_in,
      });
      const user = cacheVerifiedUser(outcome.session.access_token, outcome.user) || formatPublicUser(outcome.user);
      const profile = await leaderboardStore.ensureProfile({
        userId: user.id,
        displayName: sanitizeDisplayName('', user.email),
        avatarUrl: '',
      });
      return res.json({ ok: true, user, profile });
    } catch (err) {
      console.error('POST /api/auth/login error:', err?.message || err);
      return res.status(503).json({ ok: false, error: 'Login is temporarily unavailable. Please try again.' });
    }
  });

  router.post('/api/auth/logout', noStore, async (req, res) => {
    const cookies = parseCookies(req);
    const at = cookies[ACCESS_TOKEN_COOKIE] || '';
    const cached = at ? readCachedUser(at) : null;
    if (at) evictToken(at);
    if (cached?.id) evictUserTokens(cached.id);
    if (adapter && at) {
      try {
        await adapter.signOutToken(at);
      } catch {}
    }
    clearAuthCookies(req, res);
    return res.json({ ok: true });
  });

  async function completeSocialSignIn(req, res, outcome) {
    setAuthCookies(req, res, {
      accessToken: outcome.session.access_token,
      refreshToken: outcome.session.refresh_token,
      expiresIn: outcome.session.expires_in,
    });
    const user = cacheVerifiedUser(outcome.session.access_token, outcome.user) || formatPublicUser(outcome.user);
    const seed = extractSocialSeed(outcome.user);
    await leaderboardStore.ensureProfile({
      userId: user.id,
      displayName: seed.displayName,
      avatarUrl: seed.avatarUrl,
    });
  }

  router.get('/api/auth/oauth/callback', noStore, async (req, res) => {
    const pkce = readOAuthPkceCookie(req);
    clearOAuthPkceCookie(req, res);
    const returnTo = sanitizeReturnTo(pkce?.returnTo);
    if (!adapter) {
      return res.redirect(302, '/login?authError=Account+service+is+not+configured+yet.');
    }
    const errorDesc = req.query.error_description || req.query.error;
    if (errorDesc) {
      return res.redirect(302, `/login?authError=${encodeURIComponent(String(errorDesc).slice(0, 140))}`);
    }
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    if (!code || !pkce?.verifier) {
      return res.redirect(302, '/login?authError=Sign-in+session+expired.+Please+try+again.');
    }
    try {
      const outcome = await adapter.exchangePkceCode({ code, verifier: pkce.verifier });
      if (outcome.error || !outcome.user || !outcome.session) {
        return res.redirect(302, `/login?authError=${encodeURIComponent(outcome.error || 'Could not complete social sign-in.')}`);
      }
      await completeSocialSignIn(req, res, outcome);
      return res.redirect(302, returnTo);
    } catch (err) {
      console.error('GET /api/auth/oauth/callback error:', err?.message || err);
      return res.redirect(302, '/login?authError=Social+sign-in+failed.+Please+try+again.');
    }
  });

  router.get('/api/auth/google/callback', noStore, async (req, res) => {
    const flow = readOAuthPkceCookie(req);
    clearOAuthPkceCookie(req, res);
    const returnTo = sanitizeReturnTo(flow?.returnTo);
    const fail = (message) => res.redirect(302, `/login?authError=${encodeURIComponent(message)}`);
    if (!googleDirect) return fail('Social sign-in is not configured yet.');
    if (!flow?.nonce || !safeEqual(flow.state, req.query.state)) {
      return fail('Sign-in session expired. Please try again.');
    }
    if (req.query.error === 'access_denied') return fail('Google sign-in was cancelled.');
    try {
      const code = typeof req.query.code === 'string' ? req.query.code : '';
      if (!code) throw new Error(`Google returned no code (${String(req.query.error || 'unknown').slice(0, 60)})`);
      const tokens = await googleDirect.exchangeCode({ code, verifier: flow.verifier });
      if (tokens.error) throw new Error(tokens.error);
      const outcome = await adapter.signInWithGoogleIdToken({ ...tokens, nonce: flow.nonce });
      if (outcome.error) throw new Error(outcome.error);
      await completeSocialSignIn(req, res, outcome);
      return res.redirect(302, returnTo);
    } catch (err) {
      console.error('GET /api/auth/google/callback error:', err?.message || err);
      // The owner's test link must show the failure; players are sent through the Supabase route instead.
      if (flow.preview) return fail('Direct Google sign-in test failed. Check the server log.');
      return res.redirect(302, `/api/auth/oauth/google?via=supabase&returnTo=${encodeURIComponent(returnTo)}`);
    }
  });

  router.get('/api/auth/oauth/:provider', noStore, (req, res) => {
    const provider = String(req.params.provider || '').toLowerCase();
    if (!OAUTH_PROVIDERS.has(provider)) {
      return res.redirect(302, '/login?authError=Unsupported+sign-in+provider.');
    }
    if (!adapter) {
      return res.redirect(302, '/login?authError=Social+sign-in+is+not+configured+yet.');
    }
    const returnTo = sanitizeReturnTo(req.query.returnTo);
    const { verifier, challenge } = createPkcePair();
    if (provider === 'google' && googleDirect && req.query.via !== 'supabase') {
      const preview = req.query.via === 'direct';
      // The flow cookie is per-host, so only start here on the host Google will return to.
      const onCanonicalHost = req.get('host') === new URL(CANONICAL_ORIGIN).host;
      if (onCanonicalHost && (preview || googleDirect.enabledForAll)) {
        const state = base64Url(crypto.randomBytes(24));
        const nonce = base64Url(crypto.randomBytes(24));
        setOAuthPkceCookie(req, res, { verifier, returnTo, provider, state, nonce, preview });
        return res.redirect(302, googleDirect.buildUrl({ state, nonce, challenge }));
      }
    }
    const origin = getSiteOrigin(req);
    const callbackUrl = `${origin}/api/auth/oauth/callback`;
    setOAuthPkceCookie(req, res, { verifier, returnTo, provider });
    const targetUrl = adapter.buildOAuthUrl({ provider, redirectTo: callbackUrl, challenge });
    return res.redirect(302, targetUrl);
  });

  router.post('/api/auth/forgot-password', noStore, async (req, res) => {
    if (!adapter) return res.status(503).json({ ok: false, error: 'Account service is not configured yet.' });
    if (!limitForgotIp(req.ip)) {
      return res.status(429).json({ ok: false, error: 'Too many reset requests. Please wait a bit and try again.' });
    }
    const emailRes = validateEmail(req.body?.email);
    if (!emailRes.ok) return res.status(400).json({ ok: false, error: emailRes.error });
    if (!limitForgotEmail(emailRes.email)) {
      return res.json({ ok: true });
    }
    try {
      const origin = getSiteOrigin(req);
      await adapter.requestPasswordReset({
        email: emailRes.email,
        redirectTo: `${origin}/reset-password`,
      });
    } catch (err) {
      console.error('POST /api/auth/forgot-password error:', err?.message || err);
    }
    // Always return 200 to avoid leaking whether an email is registered
    return res.json({ ok: true });
  });

  router.post('/api/auth/reset-password', noStore, async (req, res) => {
    if (!adapter) return res.status(503).json({ ok: false, error: 'Account service is not configured yet.' });
    if (!limitReset(req.ip)) {
      return res.status(429).json({ ok: false, error: 'Too many attempts. Please wait a bit and try again.' });
    }
    const pwRes = validatePassword(req.body?.password);
    if (!pwRes.ok) return res.status(400).json({ ok: false, error: pwRes.error });
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const accessToken = typeof req.body?.accessToken === 'string' ? req.body.accessToken.trim() : '';
    const refreshToken = typeof req.body?.refreshToken === 'string' ? req.body.refreshToken.trim() : '';
    if (!code && (!accessToken || !refreshToken)) {
      return res.status(400).json({ ok: false, error: 'This password reset link is invalid or expired. Please request a new one.' });
    }
    try {
      const outcome = await adapter.resetPasswordWithTokens({
        password: pwRes.password,
        code,
        accessToken,
        refreshToken,
      });
      if (outcome.error) return res.status(400).json({ ok: false, error: outcome.error });
      if (outcome.userId) evictUserTokens(outcome.userId);
      clearAuthCookies(req, res);
      return res.json({ ok: true });
    } catch (err) {
      console.error('POST /api/auth/reset-password error:', err?.message || err);
      return res.status(503).json({ ok: false, error: 'Could not reset your password right now.' });
    }
  });

  router.patch('/api/account/profile', requireAuth, async (req, res) => {
    if (!limitAccount(req.ip)) {
      return res.status(429).json({ ok: false, error: 'Too many updates. Please wait a moment.' });
    }
    const displayName = sanitizeDisplayName(req.body?.displayName, req.authUser.email);
    const avatarRes = sanitizeAvatarUrl(req.body?.avatarUrl);
    if (!avatarRes.ok) return res.status(400).json({ ok: false, error: avatarRes.error });

    let handle;
    if (req.body?.handle !== undefined) {
      const handleRes = validateHandle(req.body.handle);
      if (!handleRes.ok) return res.status(400).json({ ok: false, error: handleRes.error });
      handle = handleRes.handle;
    }

    let jerseyConfig;
    if (req.body?.jerseyConfig !== undefined) {
      const jcRes = sanitizeJerseyConfig(req.body.jerseyConfig);
      if (!jcRes.ok) return res.status(400).json({ ok: false, error: jcRes.error });
      jerseyConfig = jcRes.jerseyConfig;
    }

    let isPublic;
    if (req.body?.isPublic !== undefined) {
      isPublic = Boolean(req.body.isPublic);
    }

    let pinnedBanners;
    if (req.body?.pinnedBanners !== undefined) {
      const pinRes = sanitizePinnedBanners(req.body.pinnedBanners);
      if (!pinRes.ok) return res.status(400).json({ ok: false, error: pinRes.error });
      if (pinRes.pinnedBanners.length > 0) {
        const earned = await leaderboardStore.listMilestones({ userId: req.authUser.id });
        const earnedIds = new Set(earned.map((m) => m.id));
        const unknown = pinRes.pinnedBanners.find((id) => !earnedIds.has(id));
        if (unknown) {
          return res.status(400).json({ ok: false, error: 'You can only pin banners you have earned.' });
        }
      }
      pinnedBanners = pinRes.pinnedBanners;
    }

    try {
      const profile = await leaderboardStore.updateProfile({
        userId: req.authUser.id,
        displayName,
        avatarUrl: avatarRes.avatarUrl,
        handle,
        jerseyConfig,
        isPublic,
        pinnedBanners,
      });
      if (profile?.conflict) {
        return res.status(409).json({ ok: false, error: profile.error || 'That @handle is already taken.' });
      }
      return res.json({ ok: true, profile });
    } catch (err) {
      console.error('PATCH /api/account/profile error:', err?.message || err);
      return res.status(503).json({ ok: false, error: 'Could not save your profile right now.' });
    }
  });

  router.post('/api/account/email', requireAuth, async (req, res) => {
    if (!limitAccount(req.ip)) {
      return res.status(429).json({ ok: false, error: 'Too many updates. Please wait a moment.' });
    }
    const emailRes = validateEmail(req.body?.email);
    if (!emailRes.ok) return res.status(400).json({ ok: false, error: emailRes.error });
    try {
      const outcome = await adapter.updateEmail({
        userId: req.authUser.id,
        accessToken: req.authAccessToken,
        refreshToken: req.authRefreshToken,
        newEmail: emailRes.email,
      });
      if (outcome.conflict) return res.status(409).json({ ok: false, error: outcome.error });
      if (outcome.error) return res.status(400).json({ ok: false, error: outcome.error });
      evictUserTokens(req.authUser.id);
      return res.json({
        ok: true,
        email: outcome.email,
        pendingConfirmation: Boolean(outcome.pendingConfirmation),
      });
    } catch (err) {
      console.error('POST /api/account/email error:', err?.message || err);
      return res.status(503).json({ ok: false, error: 'Could not update your email right now.' });
    }
  });

  router.post('/api/account/password', requireAuth, async (req, res) => {
    if (!limitAccount(req.ip)) {
      return res.status(429).json({ ok: false, error: 'Too many updates. Please wait a moment.' });
    }
    const pwRes = validatePassword(req.body?.newPassword);
    if (!pwRes.ok) return res.status(400).json({ ok: false, error: pwRes.error });
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    if (req.authUser.hasPassword && !currentPassword) {
      return res.status(400).json({ ok: false, error: 'Please enter your current password.' });
    }
    try {
      const outcome = await adapter.updatePassword({
        userId: req.authUser.id,
        accessToken: req.authAccessToken,
        refreshToken: req.authRefreshToken,
        email: req.authUser.email,
        hasPassword: req.authUser.hasPassword,
        currentPassword,
        newPassword: pwRes.password,
      });
      if (outcome.error) return res.status(400).json({ ok: false, error: outcome.error });
      evictUserTokens(req.authUser.id);
      if (outcome.session) {
        setAuthCookies(req, res, {
          accessToken: outcome.session.access_token,
          refreshToken: outcome.session.refresh_token,
          expiresIn: outcome.session.expires_in,
        });
        cacheVerifiedUser(outcome.session.access_token, outcome.user || req.authUser);
      }
      return res.json({ ok: true, user: outcome.user ? formatPublicUser(outcome.user) : req.authUser });
    } catch (err) {
      console.error('POST /api/account/password error:', err?.message || err);
      return res.status(503).json({ ok: false, error: 'Could not change your password right now.' });
    }
  });

  router.delete('/api/account', requireAuth, async (req, res) => {
    if (!limitAccount(req.ip)) {
      return res.status(429).json({ ok: false, error: 'Too many requests. Please wait a moment.' });
    }
    if (req.body?.confirmation !== 'DELETE') {
      return res.status(400).json({ ok: false, error: 'Please type DELETE to confirm account deletion.' });
    }
    try {
      const del = await adapter.deleteUser(req.authUser.id);
      if (del.error) return res.status(503).json({ ok: false, error: del.error });
      evictUserTokens(req.authUser.id);
      await leaderboardStore.deleteProfile(req.authUser.id);
      clearAuthCookies(req, res);
      return res.json({ ok: true });
    } catch (err) {
      console.error('DELETE /api/account error:', err?.message || err);
      return res.status(503).json({ ok: false, error: 'Could not delete your account right now.' });
    }
  });

  router.post('/api/auth/claim-guest', requireAuth, async (req, res) => {
    if (!limitAccount(req.ip)) {
      return res.status(429).json({ ok: false, error: 'Too many requests. Please wait a moment.' });
    }
    const candidateCid = isValidGuestClientId(req.guestClientId)
      ? req.guestClientId
      : isValidGuestClientId(req.body?.clientId)
        ? req.body.clientId
        : '';
    if (!candidateCid) {
      return res.status(400).json({ ok: false, error: 'Missing guest identifier.' });
    }
    const claimIpHash = crypto
      .createHash('sha256')
      .update(String(req.ip || 'unknown'))
      .digest('hex')
      .slice(0, 16);
    try {
      const outcome = await leaderboardStore.claimGuestIntoAccount({
        userId: req.authUser.id,
        clientId: candidateCid,
        claimIpHash,
        todayDateKey: getTodayDateKey(),
        graceDateKey: getEasternGraceDate(),
      });
      if (outcome.deviceCapReached) {
        return res.status(409).json({ ok: false, deviceCapReached: true, error: outcome.error });
      }
      if (!outcome.ok) {
        return res.status(400).json({ ok: false, error: outcome.error || 'Could not claim guest data.' });
      }
      return res.json({
        ok: true,
        claimed: Boolean(outcome.claimed),
        mergedConflict: Boolean(outcome.mergedConflict),
        alreadyClaimedByOther: Boolean(outcome.alreadyClaimedByOther),
        streak: outcome.streak,
        milestones: outcome.milestones || [],
      });
    } catch (err) {
      console.error('POST /api/auth/claim-guest error:', err?.message || err);
      return res.status(503).json({ ok: false, error: 'Could not sync guest history right now.' });
    }
  });

  router.patch('/api/account/preferences', requireAuth, async (req, res) => {
    if (!limitAccount(req.ip)) {
      return res.status(429).json({ ok: false, error: 'Too many updates. Please wait a moment.' });
    }
    const patch = {};
    if (req.body?.theme !== undefined) {
      if (req.body.theme !== 'dark' && req.body.theme !== 'light') {
        return res.status(400).json({ ok: false, error: 'Invalid theme preference.' });
      }
      patch.theme = req.body.theme;
    }
    if (req.body?.avatarMode !== undefined) {
      if (req.body.avatarMode !== 'caricatures' && req.body.avatarMode !== 'jerseys') {
        return res.status(400).json({ ok: false, error: 'Invalid portrait style preference.' });
      }
      patch.avatarMode = req.body.avatarMode;
    }
    if (req.body?.lobbyPresets !== undefined) {
      const lobbyPresets = sanitizeLobbyPresets(req.body.lobbyPresets);
      if (!lobbyPresets) {
        return res.status(400).json({ ok: false, error: `You can save up to ${MAX_LOBBY_PRESETS} named lobby presets.` });
      }
      patch.lobbyPresets = lobbyPresets;
    }
    if (Object.keys(patch).length === 0) {
      return res.status(400).json({ ok: false, error: 'No valid preference fields provided.' });
    }
    try {
      const profile = await leaderboardStore.updateProfilePreferences(req.authUser.id, patch);
      return res.json({ ok: true, preferences: profile.preferences, profile });
    } catch (err) {
      console.error('PATCH /api/account/preferences error:', err?.message || err);
      return res.status(503).json({ ok: false, error: 'Could not save preferences right now.' });
    }
  });

  // Exposed strictly for automated verification when AUTH_TEST_MODE=1 in non-production
  if (isTestMode && adapter?.__getLastReset) {
    router.get('/api/auth/__test/last-reset', noStore, (_req, res) => {
      const rec = adapter.__getLastReset();
      if (!rec) return res.status(404).json({ ok: false });
      return res.json({ ok: true, code: rec.code, accessToken: rec.accessToken, refreshToken: rec.refreshToken });
    });
  }
  if (isTestMode && adapter?.__getStats) {
    router.get('/api/auth/__test/stats', noStore, (_req, res) => {
      return res.json({ ok: true, ...adapter.__getStats() });
    });
  }

  return {
    router,
    attachAuthUser,
    getHandshakeUser,
    requireAuth,
    isAuthConfigured: () => Boolean(adapter),
  };
}
