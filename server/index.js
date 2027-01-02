import path from 'node:path';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import express from 'express';
import { Server } from 'socket.io';
import { PLAYERS, NBA_TEAMS } from '../shared/players.js';
import { getDailyChallengeNumber, getEasternGraceDate, getTodayDateKey } from '../shared/dailyCalendar.js';
import { isDynastyR1Won } from '../shared/streakEngine.js';
import { CANONICAL_ORIGIN, escapeHtml, getRouteSeoData, injectSeoIntoHtml, isStagingHost } from './seoPrerender.js';
import {
  classifySpoilerVisibility,
  clampShowdownCursor,
  normalizeShowdownCursor,
} from '../shared/spoilerCursor.js';
import { RoomManager } from './roomManager.js';
import { CHALLENGE_ID_RE, buildDraftSnapshot, publicChallengeView } from './draftChallenge.js';
import { buildFrontOffice } from './frontOffice.js';
import { applyDynastyAction, applyShotclockAction, newDynastyAttempt, newShotclockAttempt, verifyDailyResult } from './rankedDaily.js';
import { applyFinal24Action, newFinal24Attempt, upgradeFinal24Attempt, verifyFinal24Leaderboard } from './final24Attempt.js';
import { FINAL24_DRAFT_VERSION, buildPracticePuzzle, isFinal24DraftDay } from './final24Draft.js';
import { applyFinal24DraftAction, defenderName, defenderPositions, isFinal24DraftRun, newFinal24DraftRun, verifyFinal24DraftLeaderboard, viewRun } from './final24DraftRun.js';
import { createAuthRouter } from './auth.js';
import {
  isValidGuestClientId,
  mintGuestClientId,
  readGuestCookie,
  readGuestCookieFromHeader,
  setGuestCookie,
} from './authCookies.js';
import { evaluateFinal24, getFinal24DailyPuzzle, getFinal24PracticePuzzle, resolveDefense, sanitizeFinal24PuzzleForClient } from '../shared/final24Engine.js';
import { validateHandle } from '../shared/authValidation.js';
import { LeaderboardStore, VALID_LEADERBOARD_MODES } from './leaderboardStore.js';
import { renderChallengeOgPng, renderCompareOgPng, renderDefaultOgPng, renderGmOgPng, renderMatchOgPng } from './ogRenderer.js';

import { getDynastyV22Board } from './dynastyDraft.js';
import { getMasteryToday } from './masteryLedgers.js';
import { applyDynastyV22Action, blendDynastyDistribution, newDynastyV22Attempt, publicV22Board,
  RUN_VERSION, updatePracticeV22, V22_ACTIONS, verifyDynastyV22Result } from './dynastyRun22.js';
import { applyDynastyV3Action, newDynastyV3Attempt, publicV3Board,
  RUN_VERSION_V3, updatePracticeV3, V3_ACTIONS, verifyDynastyV3Result } from './dynastyRun30.js';
import { DYNASTY_VERSION, normalizeRandomSeed, parseDynastyDate } from './dynastyVariety.js';
import { legacyDynastyAction, publicLegacyDynastyView } from './dynastyLegacyView.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
if (process.env.NODE_ENV !== 'production' && process.env.AUTH_TEST_MODE !== '1') {
  const localEnvPath = path.join(ROOT, '.env.local');
  if (fs.existsSync(localEnvPath) && typeof process.loadEnvFile === 'function') {
    try {
      process.loadEnvFile(localEnvPath);
    } catch {}
  }
}
const DIST = path.join(ROOT, 'dist');
const SHARE_MODE = process.argv.includes('--share') || process.env.SHARE_TUNNEL === '1';

const COMPRESSIBLE_CT_RE = /^(?:text\/|application\/(?:json|javascript|x-javascript|xml|xhtml\+xml)|image\/svg\+xml)/i;
const MIN_COMPRESS_BYTES = 1024;

function pickResponseEncoding(acceptEncodingHeader) {
  const header = String(acceptEncodingHeader || '').toLowerCase();
  if (!header) return null;
  let brQ = null;
  let gzQ = null;
  for (const part of header.split(',')) {
    const segs = part.trim().split(';').map((s) => s.trim());
    const name = segs[0];
    if (name !== 'br' && name !== 'gzip') continue;
    let q = 1;
    for (let i = 1; i < segs.length; i++) {
      const m = segs[i].match(/^q=([0-9]*\.?[0-9]+)$/);
      if (m) q = Number(m[1]);
    }
    if (!Number.isFinite(q)) continue;
    if (name === 'br') brQ = q;
    else if (name === 'gzip') gzQ = q;
  }
  if (brQ !== null && brQ > 0) return 'br';
  if (gzQ !== null && gzQ > 0) return 'gzip';
  return null;
}

function appendVaryAcceptEncoding(res) {
  const existing = res.getHeader('Vary');
  if (!existing) {
    res.setHeader('Vary', 'Accept-Encoding');
    return;
  }
  const str = Array.isArray(existing) ? existing.join(', ') : String(existing);
  if (!/accept-encoding/i.test(str)) {
    res.setHeader('Vary', `${str}, Accept-Encoding`);
  }
}

function shouldCompressResponse(req, res) {
  if (res.headersSent) return false;
  if (res.statusCode === 204 || res.statusCode === 304 || res.statusCode === 206) return false;
  if (res.getHeader('Content-Encoding')) return false;
  const cc = String(res.getHeader('Cache-Control') || '');
  if (/no-transform/i.test(cc)) return false;
  const ct = String(res.getHeader('Content-Type') || '');
  if (!ct || !COMPRESSIBLE_CT_RE.test(ct)) return false;
  if (req.method === 'HEAD') return false;
  return true;
}

function compressionMiddleware(req, res, next) {
  if (req.method === 'HEAD' || req.path.startsWith('/socket.io') || req.headers.upgrade || req.headers.range) {
    return next();
  }
  const encoding = pickResponseEncoding(req.headers['accept-encoding']);

  const origWrite = res.write.bind(res);
  const origEnd = res.end.bind(res);
  let decided = false;
  let compressor = null;
  let passthrough = false;

  const initCompressor = () => {
    appendVaryAcceptEncoding(res);
    res.removeHeader('Content-Length');
    res.removeHeader('Accept-Ranges');
    res.setHeader('Content-Encoding', encoding);
    const stream = encoding === 'br'
      ? zlib.createBrotliCompress({ params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } })
      : zlib.createGzip({ level: 6 });
    stream.on('data', (chunk) => {
      if (res.destroyed) return;
      if (!origWrite(chunk)) {
        stream.pause();
        res.once('drain', () => {
          if (!stream.destroyed) stream.resume();
        });
      }
    });
    stream.on('drain', () => {
      if (!res.destroyed) res.emit('drain');
    });
    stream.on('end', () => {
      if (!res.destroyed) origEnd();
    });
    stream.on('error', () => {
      if (!res.destroyed) res.destroy();
    });
    res.on('close', () => {
      if (!res.writableEnded && !stream.destroyed) stream.destroy();
    });
    return stream;
  };

  res.write = (chunk, encOrCb, maybeCb) => {
    if (!decided) {
      decided = true;
      const compressible = shouldCompressResponse(req, res);
      if (compressible) appendVaryAcceptEncoding(res);
      const contentLen = Number(res.getHeader('Content-Length'));
      const tooSmall = Number.isFinite(contentLen) && contentLen > 0 && contentLen < MIN_COMPRESS_BYTES;
      if (!encoding || !compressible || tooSmall) {
        passthrough = true;
      } else {
        compressor = initCompressor();
      }
    }
    if (passthrough || !compressor) {
      return origWrite(chunk, encOrCb, maybeCb);
    }
    const enc = typeof encOrCb === 'string' ? encOrCb : undefined;
    const cb = typeof encOrCb === 'function' ? encOrCb : maybeCb;
    return compressor.write(chunk, enc, cb);
  };

  res.end = (chunk, encOrCb, maybeCb) => {
    if (!decided) {
      decided = true;
      const compressible = shouldCompressResponse(req, res);
      if (compressible) appendVaryAcceptEncoding(res);
      const enc = typeof encOrCb === 'string' ? encOrCb : undefined;
      const hasChunk = chunk !== undefined && chunk !== null && chunk !== '';
      const byteLen = hasChunk
        ? (Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(chunk, enc || 'utf8'))
        : 0;
      const contentLen = Number(res.getHeader('Content-Length'));
      const tooSmall = (!Number.isFinite(contentLen) || contentLen <= 0) ? byteLen < MIN_COMPRESS_BYTES : contentLen < MIN_COMPRESS_BYTES;
      if (!encoding || !compressible || tooSmall) {
        passthrough = true;
      } else {
        compressor = initCompressor();
      }
    }
    if (passthrough || !compressor) {
      return origEnd(chunk, encOrCb, maybeCb);
    }
    const enc = typeof encOrCb === 'string' ? encOrCb : undefined;
    const cb = typeof encOrCb === 'function' ? encOrCb : maybeCb;
    if (chunk !== undefined && chunk !== null && chunk !== '') {
      compressor.end(chunk, enc, cb);
    } else {
      compressor.end(cb);
    }
    return res;
  };

  return next();
}

const app = express();
app.set('trust proxy', 1);
app.use((req, res, next) => {
  if (isStagingHost(req)) {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    if (
      process.env.REDIRECT_STAGING_HOST === '1' &&
      (req.method === 'GET' || req.method === 'HEAD') &&
      !req.path.startsWith('/api/') &&
      !req.path.startsWith('/socket.io/')
    ) {
      return res.redirect(301, `${CANONICAL_ORIGIN}${req.originalUrl}`);
    }
  }
  return next();
});
app.use(compressionMiddleware);
const smallJsonParser = express.json({ limit: '16kb' });
app.use((req, res, next) => {
  if (req.method === 'POST' && req.path === '/api/match') return next();
  return smallJsonParser(req, res, next);
});

// Lightweight in-memory rate limiters
const lbRateMap = new Map();
const reactionRateMap = new Map();
const chatRateMap = new Map();
const shotclockRateMap = new Map();
const final24RateMap = new Map();
const dynastyRateMap = new Map();
const compareRateMap = new Map();
const visitSourceRateMap = new Map();

function getOwnerUserIds() {
  return new Set(
    String(process.env.OWNER_USER_IDS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  );
}

function checkVisitSourceRateLimit(ip) {
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const maxReqs = 20;
  const key = String(ip || 'unknown');
  const prev = (visitSourceRateMap.get(key) || []).filter((ts) => now - ts < windowMs);
  if (prev.length >= maxReqs) return false;
  prev.push(now);
  visitSourceRateMap.set(key, prev);
  if (visitSourceRateMap.size > 1000) {
    for (const [k, list] of visitSourceRateMap.entries()) {
      const fresh = list.filter((ts) => now - ts < windowMs);
      if (fresh.length === 0) visitSourceRateMap.delete(k);
      else visitSourceRateMap.set(k, fresh);
    }
  }
  return true;
}

function checkCompareRateLimit(ip) {
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const maxReqs = 20;
  const key = String(ip || 'unknown');
  const prev = (compareRateMap.get(key) || []).filter((ts) => now - ts < windowMs);
  if (prev.length >= maxReqs) return false;
  prev.push(now);
  compareRateMap.set(key, prev);
  if (compareRateMap.size > 1000) {
    for (const [k, list] of compareRateMap.entries()) {
      const fresh = list.filter((ts) => now - ts < windowMs);
      if (fresh.length === 0) compareRateMap.delete(k);
      else compareRateMap.set(k, fresh);
    }
  }
  return true;
}

function allowFinal24Action(ip, starting, now) {
  const window = Math.floor(now / 60_000);
  if (final24RateMap.size > 500) {
    for (const [key, limit] of final24RateMap) if (limit.window !== window) final24RateMap.delete(key);
  }
  const limit = final24RateMap.get(ip);
  const current = limit?.window === window ? limit : { window, requests: 0, starts: 0 };
  current.requests++;
  if (starting) current.starts++;
  final24RateMap.set(ip, current);
  return current.requests <= 240 && current.starts <= 60;
}

function allowDynastyAction(ip, starting, now) {
  const window = Math.floor(now / 60_000);
  if (dynastyRateMap.size > 500) {
    for (const [key, limit] of dynastyRateMap) if (limit.window !== window) dynastyRateMap.delete(key);
  }
  const limit = dynastyRateMap.get(ip);
  const current = limit?.window === window ? limit : { window, requests: 0, starts: 0 };
  current.requests++;
  if (starting) current.starts++;
  dynastyRateMap.set(ip, current);
  return current.requests <= 240 && current.starts <= 45;
}

function allowShotclockAction(ip, starting, now) {
  const window = Math.floor(now / 60_000);
  if (shotclockRateMap.size > 500) {
    for (const [key, limit] of shotclockRateMap) if (limit.window !== window) shotclockRateMap.delete(key);
  }
  const limit = shotclockRateMap.get(ip);
  const current = limit?.window === window ? limit : { window, requests: 0, starts: 0 };
  current.requests++;
  if (starting) current.starts++;
  shotclockRateMap.set(ip, current);
  return current.requests <= 240 && current.starts <= 45;
}

function checkLeaderboardRateLimit(ip) {
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const maxReqs = 20;
  const key = String(ip || 'unknown');
  const prev = (lbRateMap.get(key) || []).filter((ts) => now - ts < windowMs);
  if (prev.length >= maxReqs) return false;
  prev.push(now);
  lbRateMap.set(key, prev);
  if (lbRateMap.size > 1000) {
    for (const [k, list] of lbRateMap.entries()) {
      const fresh = list.filter((ts) => now - ts < windowMs);
      if (fresh.length === 0) lbRateMap.delete(k);
      else lbRateMap.set(k, fresh);
    }
  }
  return true;
}

let activePublicUrl = process.env.PUBLIC_URL || null;
let activeTunnel = null;

function withPublicMeta(state) {
  return { ...state, publicUrl: activePublicUrl };
}

const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
});

const socketRoomMap = new Map();
const leaderboardStore = new LeaderboardStore();
const GUEST_SKIP_PATHS = new Set([
  '/api/daily-feature',
  '/api/dynasty/v22/board',
  '/api/dynasty/v3/board',
  '/api/og.svg',
  '/api/teams',
  '/api/health',
  '/api/play-metric',
]);

async function guestIdentityMiddleware(req, res, next) {
  const reqPath = req.path || '';
  if (!reqPath.startsWith('/api/') || GUEST_SKIP_PATHS.has(reqPath) || reqPath.startsWith('/api/og/')) {
    return next();
  }
  const cookieCid = readGuestCookie(req);
  if (cookieCid) {
    req.guestClientId = cookieCid;
    req.hasValidGuestCookie = true;
    return next();
  }
  const incomingRaw = req.body?.clientId ?? req.query?.clientId;
  const incoming = typeof incomingRaw === 'string' ? incomingRaw.trim() : '';
  if (isValidGuestClientId(incoming)) {
    let alreadyClaimed = false;
    try {
      const link = await leaderboardStore.getClientLink(incoming);
      alreadyClaimed = Boolean(link);
    } catch {
      alreadyClaimed = false;
    }
    if (!alreadyClaimed) {
      req.guestClientId = incoming;
      req.hasValidGuestCookie = false;
      setGuestCookie(req, res, incoming);
      return next();
    }
  }
  const minted = mintGuestClientId();
  req.guestClientId = minted;
  req.hasValidGuestCookie = false;
  setGuestCookie(req, res, minted);
  return next();
}

app.use(guestIdentityMiddleware);
const auth = createAuthRouter({ leaderboardStore, getSiteOrigin });
app.use(auth.router);
const quickQueue = new Map(); // mode -> [{ socketId, name, joinedAt }]

function pruneQuickQueue() {
  for (const [mode, list] of quickQueue.entries()) {
    const alive = list.filter((item) => io.sockets.sockets.has(item.socketId) && !socketRoomMap.has(item.socketId));
    if (alive.length === 0) quickQueue.delete(mode);
    else quickQueue.set(mode, alive);
  }
}

function removeFromQuickQueue(socketId, requestId) {
  for (const [mode, list] of quickQueue.entries()) {
    const filtered = list.filter(item => item.socketId !== socketId || (requestId && item.requestId !== requestId));
    if (filtered.length === 0) quickQueue.delete(mode);
    else quickQueue.set(mode, filtered);
  }
}

function getPresenceSnapshot() {
  pruneQuickQueue();
  return {
    online: new Set(Array.from(io.sockets.sockets.values(), socket => socket.data.presenceId || socket.id)).size,
    inRooms: socketRoomMap.size,
    queue: {
      'open-auction': (quickQueue.get('open-auction') || []).length,
      'blind-clue': (quickQueue.get('blind-clue') || []).length,
      'open-auction-pro': (quickQueue.get('open-auction-pro') || []).length,
      'blind-clue-pro': (quickQueue.get('blind-clue-pro') || []).length,
    },
  };
}

let presenceTimer = null;
function broadcastPresence() {
  if (presenceTimer) return;
  presenceTimer = setTimeout(() => {
    presenceTimer = null;
    io.emit('presence:update', getPresenceSnapshot());
  }, 200);
}

const roomManager = new RoomManager(
  (room) => {
    // Broadcast individually sanitized snapshots per connected socket so blind clues never leak!
    const socketsInRoom = io.sockets.adapter.rooms.get(room.code);
    if (!socketsInRoom) return;
    for (const sid of socketsInRoom) {
      const sock = io.sockets.sockets.get(sid);
      if (sock) {
        sock.emit('room:state', withPublicMeta(roomManager.getPublicRoomState(room, sid)));
        const unlockedRx = roomManager.drainUnlockedReactions(room, sid);
        for (const rx of unlockedRx) {
          sock.emit('room:reaction', rx);
        }
      }
    }
  },
  {
    managedShowdown: true,
    onLeagueRecord: (leagueCode, entries, matchId) => leaderboardStore.recordLeagueMatch(leagueCode, entries, matchId),
    onLeagueFetch: (leagueCode) => leaderboardStore.getLeagueStandings(leagueCode),
    onChallengeResult: saveChallengeResult,
    onMatchParticipants: saveMatchParticipants,
    onDraftStart: ({ matchId, people }) => {
      leaderboardStore.recordLiveDraftStart({
        matchId,
        dateKey: getTodayDateKey(),
        people,
      }).catch(() => {});
    },
    onDraftComplete: (humans, meta) => {
      if (meta?.matchId) {
        leaderboardStore.recordLiveDraftFinish({ matchId: meta.matchId }).catch(() => {});
      }
      const todayDate = getTodayDateKey();
      const graceDate = getEasternGraceDate();
      for (const h of humans) {
        const sock = h.socketId ? io.sockets.sockets.get(h.socketId) : null;
        const cid = sock?.data?.guestClientId || (isValidGuestClientId(h.memberId) ? h.memberId : null);
        if (!cid) continue;
        Promise.resolve().then(async () => {
          const link = await leaderboardStore.getClientLink(cid).catch(() => null);
          await leaderboardStore.recordDailyActivity({
            userId: link?.userId || null,
            clientId: cid,
            dateKey: todayDate,
            mode: 'liveDraft',
            todayDate,
            graceDate,
          });
        }).catch(() => {});
      }
    },
  }
);

function getRoomHostName(roomCode) {
  const room = roomManager.getRoom(roomCode);
  if (!room || room.playStyle !== 'online') return null;
  const host = room.managers.find((m) => m.socketId === room.hostSocketId && !m.isBot);
  if (!host) return null;
  const clean = String(host.name || '').replace(/\s+/g, ' ').trim().slice(0, 20);
  if (!clean || /^(guest|host|hooper|manager)$/i.test(clean)) return null;
  return clean;
}

// A seat belongs to the account its socket proved at connect, or to the account this browser is linked to.
async function identifySeat({ socketId, memberId }) {
  const sock = socketId ? io.sockets.sockets.get(socketId) : null;
  const clientId = sock?.data?.guestClientId || (isValidGuestClientId(memberId) ? memberId : null);
  const user = await sock?.data?.authUser;
  const userId = user?.id || (clientId ? (await leaderboardStore.getClientLink(clientId))?.userId : null) || null;
  return { clientId, userId };
}

async function saveMatchParticipants(match, humans, attempt = 1) {
  match.dateKey ??= getTodayDateKey();
  try {
    // Resolved once, because a retry can come after they leave.
    humans = await Promise.all(humans.map(async (seat) => seat.identity ? seat : { ...seat, identity: await identifySeat(seat) }));
    const seats = humans.filter((seat) => seat.identity.clientId).map(({ identity, ...finish }) => ({ ...finish, ...identity }));
    await leaderboardStore.recordMatchParticipants(match, seats);
  } catch (err) {
    if (attempt < 3) {
      setTimeout(() => saveMatchParticipants(match, humans, attempt + 1), attempt * 3000).unref();
      return;
    }
    console.error('Career record save error:', err?.message || err);
  }
}

function saveRoomRecap(room) {
  const state = roomManager.getPublicRoomState(room, room.hostSocketId);
  return leaderboardStore.saveMatchRecap({
    ...room.simulation,
    mode: room.settings.mode,
    poolPreset: room.settings.poolPreset,
    teams: state.managers.filter(manager => !manager.isHostOnly).map(manager => ({
      ...manager,
      roster: manager.roster.filter(slot => slot.pick).map(slot => ({
        slotType: slot.slotType, isBench: slot.isBench, pricePaid: slot.pick.pricePaid,
        playerName: slot.pick.player.name, nbaId: slot.pick.player.nbaId,
        teamColor: slot.pick.player.teamColor, jersey: slot.pick.player.jersey,
        ovr: slot.pick.player.ovr, archetype: slot.pick.player.archetype,
      })),
    })),
  }, room.matchId);
}

async function saveChallengeResult(room, { socketId, memberId, ...result }, attempt = 1) {
  let clientId = null;
  try {
    const seat = await identifySeat({ socketId, memberId });
    clientId = seat.clientId;
    const { userId } = seat;
    if (!clientId) throw new Error('No guest identity for this seat.');
    const challenge = await leaderboardStore.getDraftChallenge(result.challengeId);
    if (!challenge) throw new Error('Challenge was deleted.');
    // Owners can rerun their own board without landing on its results.
    const isOwner = [clientId, memberId].includes(challenge.clientId) || (userId && challenge.userId === userId);
    // A rematch can start before a retry, and the room then holds a different match.
    if (room.matchId === result.matchId) await saveRoomRecap(room);
    if (!isOwner) await leaderboardStore.recordDraftChallengeResult({ ...result, clientId, userId });
    roomManager.setChallengeSave(room, result.matchId, isOwner ? null : 'saved');
  } catch (err) {
    if (clientId && attempt < 3) {
      setTimeout(() => saveChallengeResult(room, { socketId, memberId, ...result }, attempt + 1), attempt * 3000).unref();
      return;
    }
    console.error('Challenge result save error:', err?.message || err);
    roomManager.setChallengeSave(room, result.matchId, 'failed');
  }
}

function replyErr(cb, error) {
  if (typeof cb === 'function') cb({ ok: false, error });
}

function replyOk(cb, payload = {}) {
  if (typeof cb === 'function') cb({ ok: true, ...payload });
}

const playMetrics = new Map();
const metricsEnabled = process.env.HOOPDUEL_PLAY_METRICS === '1';
if (metricsEnabled) {
  const flushMetrics = setInterval(() => {
    if (playMetrics.size) console.log('HoopDuel play metrics', JSON.stringify(Object.fromEntries(playMetrics)));
    playMetrics.clear();
  }, 60_000);
  flushMetrics.unref();
}
app.post('/api/play-metric', (req, res) => {
  if (!metricsEnabled) return res.status(404).end();
  const { event, surface, time, device } = req.body || {};
  if (!['entry', 'first_action', 'completed', 'rematch', 'share'].includes(event) ||
      !['home', 'draft', 'shotclock', 'dynasty'].includes(surface) ||
      !['10s', '60s', 'later'].includes(time) || !['compact', 'wide'].includes(device)) return res.status(400).end();
  const bucket = `${event}:${surface}:${device}:${time}`;
  playMetrics.set(bucket, (playMetrics.get(bucket) || 0) + 1);
  return res.status(204).end();
});

app.get('/api/health', async (_req, res) => {
  if (leaderboardStore.storageMode !== 'postgres' && leaderboardStore.storageMode !== 'file') {
    await Promise.race([
      leaderboardStore.ensureReady().catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, 2000)),
    ]);
  }
  const presence = getPresenceSnapshot();
  const isHealthy = leaderboardStore.storageMode !== 'degraded';
  res.setHeader('Cache-Control', 'no-store');
  res.status(isHealthy ? 200 : 503).json({
    ok: isHealthy,
    players: PLAYERS.length,
    teams: NBA_TEAMS.length,
    rooms: roomManager.rooms.size,
    online: presence.online,
    queue: presence.queue,
    leaderboardStorage: leaderboardStore.storageMode,
    authConfigured: auth.isAuthConfigured(),
    publicUrl: activePublicUrl,
  });
});

app.get('/api/daily-feature', async (_req, res) => {
  const dateKey = getTodayDateKey();
  const fullBoard = getDynastyV22Board('daily', dateKey);
  const board = fullBoard.rows;
  const positions = ['PG', 'SG', 'SF', 'PF', 'C'];
  const portraitDir = fs.existsSync(path.join(DIST, 'caricatures')) ? path.join(DIST, 'caricatures') : path.join(ROOT, 'public', 'caricatures');
  const illustrated = new Set((fs.existsSync(portraitDir) ? fs.readdirSync(portraitDir) : []).filter(name => name.endsWith('.jpg')).map(name => name.slice(0, -4)));
  const candidates = board.flatMap(tier => tier.players.flatMap((player, index) => {
    if (!player) return [];
    const slug = String(player.name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    const portrait = illustrated.has(player.id) ? player.id : illustrated.has(slug) ? slug : null;
    const stats = player.stats || {};
    const mvps = Number(stats.mvps) || 0;
    const rings = Number(stats.rings) || 0;
    const allStars = Number(stats.allStars) || 0;
    const tag = mvps >= 2
      ? `${mvps}× MVP`
      : rings >= 2
        ? `${rings}× Champ`
        : rings === 1
          ? 'NBA Champ'
          : allStars >= 5
            ? `${allStars}× All-Star`
            : (player.teamName || 'All-Time');
    return portrait ? [{
      id: player.id,
      name: player.name,
      teamColor: player.teamColor,
      secondaryColor: player.secondaryColor,
      team: player.team || '',
      jersey: player.jersey || '',
      tag,
      position: positions[index],
      cost: player.capCost,
      portrait,
    }] : [];
  })).sort((a, b) => b.cost - a.cost);
  const players = [];
  for (const player of candidates) if (!players.some(p => p.position === player.position || p.id === player.id) && players.length < 3) players.push(player);
  let final24;
  if (isFinal24DraftDay(dateKey)) {
    const draftPuzzle = await leaderboardStore.getFinal24DraftPuzzle(dateKey);
    const def = resolveDefense(draftPuzzle.defense.id);
    const rawNames = def.players.map(defenderName);
    const surnames = rawNames.map((n) => {
      if (n === 'Yao Ming') return n;
      const parts = String(n).trim().split(/\s+/);
      return parts.length < 2 ? String(n).trim() : parts.slice(1).join(' ');
    });
    const defenders = rawNames.map((n, i) =>
      surnames.filter((l) => l === surnames[i]).length > 1 ? `${n[0]}. ${surnames[i]}` : surnames[i]
    );
    final24 = {
      version: FINAL24_DRAFT_VERSION,
      scenarioLabel: 'Down 2',
      defenseId: def.id,
      defenseName: def.name,
      coverage: draftPuzzle.defense.coverage,
      defenders,
      positions: defenderPositions(def),
    };
  } else {
    const f24Daily = getFinal24DailyPuzzle(dateKey);
    final24 = {
      ruleSummary: f24Daily.ruleSummary,
      scenarioLabel: f24Daily.scenario.label,
      defenseName: f24Daily.defense.name,
      defenseHeadline: f24Daily.defense.headline,
    };
  }
  res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
  res.json({
    dateKey,
    players,
    brief: {
      board: fullBoard.schedule.board.name,
      rule: fullBoard.schedule.rule.name,
      budget: fullBoard.schedule.rule.budget,
      finals: fullBoard.schedule.finals.signature.name,
    },
    final24,
  });
});

app.get('/api/teams', (_req, res) => {
  res.json({ teams: NBA_TEAMS });
});

const crewViewer = (req) => ({
  clientIds: [req.guestClientId, req.query.clientId].filter((id) => isValidGuestClientId(id)),
  userId: req.authUser?.id || null,
});

// Weekly cup and head-to-head records.
app.get('/api/league/:code/front-office', auth.attachAuthUser, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const code = String(req.params.code || '').toUpperCase();
  if (!/^[A-Z0-9]{1,10}$/.test(code)) return res.status(400).json({ ok: false, error: 'League codes have up to 10 letters or digits.' });
  try {
    const activity = await leaderboardStore.getCrewActivity(code);
    // Late finishers can post until 3 AM Eastern, so the grace date is the day still open.
    return res.json({ ok: true, ...buildFrontOffice(activity, { openDate: getEasternGraceDate(), ...crewViewer(req) }) });
  } catch (err) {
    console.error('GET /api/league front-office error:', err?.message || err);
    return res.status(503).json({ ok: false, error: 'Crew records are temporarily unavailable.' });
  }
});

// Crew scores for one day. Each game's scores stay hidden until the viewer has finished that game.
app.get('/api/league/:code/daily', auth.attachAuthUser, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const code = String(req.params.code || '').toUpperCase();
  const dateKey = String(req.query.dateKey || getTodayDateKey());
  if (!/^[A-Z0-9]{1,10}$/.test(code) || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
    return res.status(400).json({ ok: false, error: 'Check the crew code and date.' });
  }
  try {
    const { clientIds, userId } = crewViewer(req);
    const daily = async (mode) => {
      const [board, runs] = await Promise.all([
        leaderboardStore.getBoard({ mode, dateKey, groupCode: code, clientId: clientIds[0], userId }),
        Promise.all((clientIds.length ? clientIds : [null]).map((clientId) => leaderboardStore.getCompletedRunSnapshot({ mode, dateKey, clientId, userId }))),
      ]);
      const finished = runs.some(Boolean);
      return {
        finished,
        played: board.totalEntries,
        ...(mode === 'final24' && isFinal24DraftDay(dateKey) ? { scoringVersion: FINAL24_DRAFT_VERSION } : {}),
        rows: finished ? board.top.map(({ rank, name, score, isYou }) => ({ rank, name, score, isYou: Boolean(isYou) })) : [],
      };
    };
    const [final24, dynasty] = await Promise.all([daily('final24'), daily('dynasty')]);
    return res.json({ ok: true, dateKey, final24, dynasty });
  } catch (err) {
    console.error('GET /api/league daily error:', err?.message || err);
    return res.status(503).json({ ok: false, error: 'Crew scores are temporarily unavailable.' });
  }
});

app.get('/api/league/:code', async (req, res) => {
  try {
    await leaderboardStore.ensureReady();
    const code = String(req.params.code || '').toUpperCase();
    if (!/^[A-Z0-9]{1,10}$/.test(code)) return res.status(400).json({ ok: false, error: 'League codes have up to 10 letters or digits.' });
    const standings = await leaderboardStore.getLeagueStandings(code);
    res.setHeader('Cache-Control', 'no-store');
    // playerKey is a browser identity, and crew pages are open to anyone with the link.
    res.json({ ok: true, leagueCode: code, standings: standings.map(({ playerKey: _playerKey, ...row }) => row) });
  } catch (err) {
    console.error('GET /api/league error:', err?.message || err);
    res.status(500).json({ ok: false, error: 'League error.' });
  }
});

app.get('/api/daily-status', auth.attachAuthUser, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const todayDate = getTodayDateKey();
  const graceDate = getEasternGraceDate();
  try {
    await leaderboardStore.ensureReady();
    const [streak, milestones] = await Promise.all([
      leaderboardStore.getDailyStreak({
        userId: req.authUser?.id || null,
        clientId: req.guestClientId || null,
        todayDate,
        graceDate,
      }),
      leaderboardStore.listMilestones({
        userId: req.authUser?.id || null,
        clientId: req.guestClientId || null,
      }).catch(() => []),
    ]);
    return res.json({
      ok: true,
      dateKey: todayDate,
      graceDateKey: graceDate,
      challengeNumber: getDailyChallengeNumber(todayDate),
      authenticated: Boolean(req.authUser),
      streak,
      milestones,
    });
  } catch (err) {
    console.error('GET /api/daily-status error:', err?.message || err);
    return res.status(503).json({ ok: false, error: 'Daily streak status is temporarily unavailable.' });
  }
});

app.get('/api/mastery', auth.attachAuthUser, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const todayKey = getTodayDateKey();
    const [ledgers, draftPuzzle] = await Promise.all([
      leaderboardStore.getMasteryLedgers({
        userId: req.authUser?.id || null,
        clientId: req.guestClientId || null,
      }),
      isFinal24DraftDay(todayKey) ? leaderboardStore.getFinal24DraftPuzzle(todayKey) : Promise.resolve(null),
    ]);
    return res.json({
      ok: true,
      today: getMasteryToday(todayKey, { draftDefenseId: draftPuzzle?.defense?.id || null }),
      ledgers,
    });
  } catch (err) {
    console.error('GET /api/mastery error:', err?.message || err);
    return res.status(503).json({ ok: false, error: 'Mastery ledgers are temporarily unavailable.' });
  }
});

app.get('/api/gm/:handle', auth.attachAuthUser, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const check = validateHandle(req.params.handle);
  if (!check.ok || !check.handle) {
    return res.status(404).json({ ok: false, error: 'GM profile not found.' });
  }
  try {
    await leaderboardStore.ensureReady();
    const gm = await leaderboardStore.getGmProfile(check.handle, {
      viewerUserId: req.authUser?.id || null,
    });
    if (!gm) return res.status(404).json({ ok: false, error: 'GM profile not found.' });
    return res.json({ ok: true, ...gm });
  } catch (err) {
    console.error('GET /api/gm error:', err?.message || err);
    return res.status(503).json({ ok: false, error: 'GM profile is temporarily unavailable.' });
  }
});

app.post('/api/visit-source', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!checkVisitSourceRateLimit(req.ip)) {
    return res.status(429).json({ ok: false });
  }
  const source = typeof req.body?.source === 'string' ? req.body.source.trim().toLowerCase() : '';
  if (!/^[a-z0-9-]{1,24}$/.test(source)) {
    return res.status(400).json({ ok: false });
  }
  if (!req.guestClientId) {
    return res.json({ ok: true });
  }
  try {
    await leaderboardStore.ensureReady();
    await leaderboardStore.recordVisitSource({
      clientId: req.guestClientId,
      source,
      dateKey: getTodayDateKey(),
    });
    return res.json({ ok: true });
  } catch (err) {
    console.error('POST /api/visit-source error:', err?.message || err);
    return res.status(503).json({ ok: false });
  }
});

app.get('/api/owner/numbers', auth.attachAuthUser, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const ownerIds = getOwnerUserIds();
  if (!req.authUser?.id || !ownerIds.has(String(req.authUser.id))) {
    return res.status(404).json({ ok: false });
  }
  try {
    await leaderboardStore.ensureReady();
    const numbers = await leaderboardStore.getOwnerNumbers({ todayDate: getTodayDateKey() });
    return res.json({ ok: true, ...numbers });
  } catch (err) {
    console.error('GET /api/owner/numbers error:', err?.message || err);
    return res.status(503).json({ ok: false });
  }
});

app.post('/api/compare', auth.requireAuth, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!checkCompareRateLimit(req.ip)) {
    return res.status(429).json({ ok: false, error: 'Too many compare links created. Please wait a bit.' });
  }
  const mode = String(req.body?.mode || '').toLowerCase();
  if (mode !== 'final24' && mode !== 'dynasty') {
    return res.status(400).json({ ok: false, error: 'Invalid compare mode.' });
  }
  const today = getTodayDateKey();
  const dateKey = String(req.body?.dateKey || today).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || dateKey > today || Date.parse(today) - Date.parse(dateKey) > 31 * 86_400_000) {
    return res.status(400).json({ ok: false, error: 'Choose a valid recent daily date.' });
  }
  try {
    await leaderboardStore.ensureReady();
    const snapshot = await leaderboardStore.getCompletedRunSnapshot({
      mode,
      dateKey,
      userId: req.authUser.id,
      clientId: req.guestClientId || null,
    });
    if (!snapshot) {
      return res.status(409).json({ ok: false, error: 'Finish this daily run before creating a Compare link.' });
    }
    const row = await leaderboardStore.createOrGetCompareToken({
      userId: req.authUser.id,
      mode,
      dateKey,
      payload: snapshot,
    });
    const url = `${getSiteOrigin(req)}/c/${row.token}`;
    return res.json({ ok: true, token: row.token, url });
  } catch (err) {
    console.error('POST /api/compare error:', err?.message || err);
    return res.status(503).json({ ok: false, error: 'Could not create compare link right now.' });
  }
});

app.get('/api/compare/:token', auth.attachAuthUser, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    await leaderboardStore.ensureReady();
    const rec = await leaderboardStore.getCompareToken(req.params.token);
    if (!rec) return res.status(404).json({ ok: false, error: 'Compare link not found.' });
    const isSender = Boolean(req.authUser?.id && req.authUser.id === rec.userId);
    const viewerRun = await leaderboardStore.getCompletedRunSnapshot({
      mode: rec.mode,
      dateKey: rec.dateKey,
      userId: req.authUser?.id || null,
      clientId: req.guestClientId || null,
    });
    const unlocked = isSender || Boolean(viewerRun);
    const playPath = rec.mode === 'final24' ? '/final-24' : '/15-dollar-dynasty';
    const summary = rec.payload?.summary || {};

    if (!unlocked) {
      // Strictly spoiler-free response: NEVER include senderFull, picks, play calls, or lineups.
      return res.json({
        ok: true,
        token: rec.token,
        mode: rec.mode,
        dateKey: rec.dateKey,
        challengeNumber: summary.challengeNumber || getDailyChallengeNumber(rec.dateKey),
        unlocked: false,
        isSender: false,
        sender: {
          displayName: rec.sender?.displayName || 'Hooper',
          handle: rec.sender?.handle || null,
          jerseyConfig: rec.sender?.jerseyConfig || {},
          isPublic: Boolean(rec.sender?.isPublic),
        },
        senderSummary: summary,
        playPath,
      });
    }

    return res.json({
      ok: true,
      token: rec.token,
      mode: rec.mode,
      dateKey: rec.dateKey,
      challengeNumber: summary.challengeNumber || getDailyChallengeNumber(rec.dateKey),
      unlocked: true,
      isSender,
      sender: {
        displayName: rec.sender?.displayName || 'Hooper',
        handle: rec.sender?.handle || null,
        jerseyConfig: rec.sender?.jerseyConfig || {},
        isPublic: Boolean(rec.sender?.isPublic),
      },
      senderSummary: summary,
      senderFull: rec.payload?.full || null,
      viewerFull: viewerRun?.full || null,
      playPath,
    });
  } catch (err) {
    console.error('GET /api/compare error:', err?.message || err);
    return res.status(503).json({ ok: false, error: 'Compare link is temporarily unavailable.' });
  }
});

app.get('/api/leaderboard/:mode', auth.attachAuthUser, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    await leaderboardStore.ensureReady();
    const mode = String(req.params.mode || '').toLowerCase();
    if (!VALID_LEADERBOARD_MODES.has(mode)) {
      return res.status(400).json({ ok: false, error: 'Invalid leaderboard mode.' });
    }
    if (req.query.group && !/^[A-Za-z0-9]{1,10}$/.test(String(req.query.group))) {
      return res.status(400).json({ ok: false, error: 'Enter a group code of up to 10 letters or digits.' });
    }
    const effectiveClientId = req.guestClientId || req.query.clientId;
    const board = await leaderboardStore.getBoard({
      mode,
      dateKey: req.query.dateKey,
      groupCode: req.query.group,
      clientId: effectiveClientId,
      userId: req.authUser?.id || null,
    });
    res.json({ ok: true, ...board });
  } catch (err) {
    console.error('GET /api/leaderboard error:', err?.message || err);
    res.status(500).json({ ok: false, error: 'Leaderboard error.' });
  }
});

app.get('/api/final24/daily', auth.attachAuthUser, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const today = getTodayDateKey();
  const grace = getEasternGraceDate();
  const requestedDate = typeof req.query.dateKey === 'string' ? req.query.dateKey.trim() : '';
  const dateKey = requestedDate && (requestedDate === today || requestedDate === grace) ? requestedDate : today;
  const effectiveClientId = req.guestClientId || String(req.query.clientId || '').trim();
  const userId = req.authUser?.id || null;
  try {
    await leaderboardStore.ensureReady();
    if (isFinal24DraftDay(dateKey)) {
      const puzzle = await leaderboardStore.getFinal24DraftPuzzle(dateKey);
      let existingRun = null;
      if (userId || isValidGuestClientId(effectiveClientId)) {
        existingRun = await leaderboardStore.updateFinal24Attempt(
          dateKey,
          effectiveClientId,
          null,
          (state) => (isFinal24DraftRun(state) ? state : null),
          { userId }
        );
      }
      const streak = await leaderboardStore.getDailyStreak({
        userId,
        clientId: effectiveClientId,
        todayDate: today,
        graceDate: grace,
      }).catch(() => null);
      return res.json({
        ok: true,
        version: FINAL24_DRAFT_VERSION,
        dateKey,
        run: viewRun(puzzle, existingRun),
        started: Boolean(existingRun),
        streak,
      });
    }
    const puzzle = sanitizeFinal24PuzzleForClient(getFinal24DailyPuzzle(dateKey));
    let attempt = null;
    if (userId || isValidGuestClientId(effectiveClientId)) {
      attempt = await leaderboardStore.updateFinal24Attempt(
        dateKey,
        effectiveClientId,
        null,
        upgradeFinal24Attempt,
        { userId }
      );
    }
    const streak = await leaderboardStore.getDailyStreak({
      userId,
      clientId: effectiveClientId,
      todayDate: today,
      graceDate: grace,
    }).catch(() => null);
    res.json({ ok: true, dateKey, puzzle, attempt, streak });
  } catch (err) {
    console.error('GET /api/final24/daily error:', err?.message || err);
    res.status(503).json({ ok: false, error: 'Final 24 is taking a breather — retry in a moment.' });
  }
});

app.post('/api/final24/attempt', auth.attachAuthUser, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const { type, dateKey, clientId, recalledIds, playId, round, playerId, attempt: playAttempt, shooterId, call } = req.body || {};
  const now = Date.now();
  const effectiveClientId = (clientId !== undefined && clientId !== null && clientId !== '' && !isValidGuestClientId(clientId))
    ? ''
    : req.guestClientId;
  const today = getTodayDateKey();
  const grace = getEasternGraceDate();

  if (typeof dateKey === 'string' && isFinal24DraftDay(dateKey)) {
    const validDraftTypes = ['start', 'pick', 'play', 'keep', 'giveUp', 'drop', 'take'];
    if (!validDraftTypes.includes(type) || !isValidGuestClientId(effectiveClientId)) {
      return res.status(400).json({ ok: false, error: 'Invalid Final 24 action.' });
    }
    if (dateKey !== today && dateKey !== grace) {
      return res.status(409).json({ ok: false, error: 'It’s past midnight ET — today’s fresh Final 24 is live.' });
    }
    if (!allowFinal24Action(req.ip, type === 'start', now)) {
      return res.status(429).json({ ok: false, error: 'Slow down a sec, then try again.' });
    }
    const userId = req.authUser?.id || null;
    try {
      await leaderboardStore.ensureReady();
      const puzzle = await leaderboardStore.getFinal24DraftPuzzle(dateKey);
      const initial = (type === 'start' || (type === 'pick' && Number(round) === 1))
        ? newFinal24DraftRun(dateKey, now)
        : null;
      const outcome = await leaderboardStore.updateFinal24Attempt(
        dateKey,
        effectiveClientId,
        initial,
        (state) => applyFinal24DraftAction(puzzle, state, { type, round, playerId, attempt: playAttempt, shooterId, call }, { now }),
        { userId }
      );
      if (!outcome) return res.status(404).json({ ok: false, error: 'No active Final 24 run found.' });
      if (!outcome.ok) {
        return res.status(outcome.status || 409).json({
          ok: false,
          version: FINAL24_DRAFT_VERSION,
          error: outcome.error,
          run: outcome.run ? viewRun(puzzle, outcome.run) : null,
        });
      }
      let streak = null;
      if (outcome.firstPlayJustCompleted || (outcome.run?.plays?.length >= 1 && (type === 'play' || type === 'keep'))) {
        streak = await leaderboardStore.recordDailyActivity({
          userId,
          clientId: effectiveClientId,
          dateKey,
          mode: 'final24',
          todayDate: today,
          graceDate: grace,
        }).catch(() => null);
      }
      return res.json({
        ok: true,
        version: FINAL24_DRAFT_VERSION,
        dateKey,
        run: viewRun(puzzle, outcome.run),
        streak,
      });
    } catch (err) {
      console.error('POST /api/final24/attempt (draft) error:', err?.message || err);
      return res.status(503).json({ ok: false, error: 'Final 24 is taking a breather — retry or play Free Play.' });
    }
  }

  if (!['start', 'sync', 'submit', 'finish', 'bank'].includes(type) || !isValidGuestClientId(effectiveClientId)) {
    return res.status(400).json({ ok: false, error: 'Invalid Final 24 action.' });
  }
  if (dateKey !== today && dateKey !== grace) {
    return res.status(409).json({ ok: false, error: 'It’s past midnight ET — today’s fresh Final 24 is live.' });
  }
  if (!allowFinal24Action(req.ip, type === 'start', now)) {
    return res.status(429).json({ ok: false, error: 'Slow down a sec, then try again.' });
  }
  const userId = req.authUser?.id || null;
  try {
    await leaderboardStore.ensureReady();
    const outcome = await leaderboardStore.updateFinal24Attempt(
      dateKey,
      effectiveClientId,
      type === 'start' || type === 'submit' ? newFinal24Attempt(dateKey, now) : null,
      (state) => applyFinal24Action(state, { type, recalledIds, playId }, { dateKey, now }),
      { userId }
    );
    if (!outcome) return res.status(404).json({ ok: false, error: 'No active Final 24 run found.' });
    if (!outcome.ok) return res.status(409).json({ ok: false, error: outcome.error, attempt: outcome.attempt });
    let streak = null;
    if (outcome.attempt?.status === 'complete') {
      streak = await leaderboardStore.recordDailyActivity({
        userId,
        clientId: effectiveClientId,
        dateKey,
        mode: 'final24',
        todayDate: today,
        graceDate: grace,
      }).catch(() => null);
    }
    return res.json({ ok: true, attempt: outcome.attempt, latestTry: outcome.latestTry || null, streak });
  } catch (err) {
    console.error('POST /api/final24/attempt error:', err?.message || err);
    return res.status(503).json({ ok: false, error: 'Final 24 is taking a breather — retry or play Free Play.' });
  }
});

const practicePuzzleCache = new Map();
function getCachedPracticePuzzle(seed) {
  if (practicePuzzleCache.has(seed)) {
    const val = practicePuzzleCache.get(seed);
    practicePuzzleCache.delete(seed);
    practicePuzzleCache.set(seed, val);
    return val;
  }
  const built = buildPracticePuzzle(seed);
  practicePuzzleCache.set(seed, built);
  if (practicePuzzleCache.size > 100) {
    const oldest = practicePuzzleCache.keys().next().value;
    practicePuzzleCache.delete(oldest);
  }
  return built;
}

app.post('/api/final24/practice', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const now = Date.now();
  if (!allowFinal24Action(req.ip, false, now)) {
    return res.status(429).json({ ok: false, error: 'Slow down a sec, then try again.' });
  }
  const { seed, actions } = req.body || {};
  const cleanSeed = String(seed || '').trim().slice(0, 64);
  if (!cleanSeed) {
    return res.status(400).json({ ok: false, error: 'Missing practice seed.' });
  }
  const list = Array.isArray(actions) ? actions : [];
  if (list.length > 24) {
    return res.status(400).json({ ok: false, error: 'Too many actions.' });
  }
  try {
    const puzzle = getCachedPracticePuzzle(cleanSeed);
    const run = newFinal24DraftRun(null, now);
    for (const action of list) {
      const outcome = applyFinal24DraftAction(puzzle, run, action, { now });
      if (!outcome || !outcome.ok) {
        return res.status(outcome?.status || 400).json({
          ok: false,
          version: FINAL24_DRAFT_VERSION,
          seed: cleanSeed,
          error: outcome?.error || 'Invalid practice action.',
          run: viewRun(puzzle, run),
        });
      }
    }
    return res.json({
      ok: true,
      version: FINAL24_DRAFT_VERSION,
      seed: cleanSeed,
      run: viewRun(puzzle, run),
    });
  } catch (err) {
    console.error('POST /api/final24/practice error:', err?.message || err);
    return res.status(400).json({ ok: false, error: 'Could not build that practice puzzle.' });
  }
});

app.post('/api/final24/sim', (req, res) => {
  const now = Date.now();
  if (!allowFinal24Action(req.ip, false, now)) {
    return res.status(429).json({ ok: false, error: 'Too many requests. Try again shortly.' });
  }
  const { seed, recalledIds, playId } = req.body || {};
  const cleanSeed = String(seed || '').slice(0, 64);
  if (!cleanSeed) return res.status(400).json({ ok: false, error: 'Missing practice seed.' });
  try {
    const puzzle = getFinal24PracticePuzzle(cleanSeed);
    const result = evaluateFinal24(puzzle, recalledIds, playId);
    return res.json({ ok: true, result, puzzle: sanitizeFinal24PuzzleForClient(puzzle) });
  } catch {
    return res.status(400).json({ ok: false, error: 'Could not run that practice play.' });
  }
});

app.post('/api/shotclock/attempt', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const { type, dateKey, clientId, revision, playerId, autocorrected } = req.body || {};
  const now = Date.now();
  if (!['start', 'sync', 'guess', 'skip', 'next'].includes(type) || !/^[a-zA-Z0-9_-]{8,64}$/.test(clientId || '')) {
    return res.status(400).json({ ok: false, error: 'Invalid Shotclock action.' });
  }
  if (dateKey !== getTodayDateKey()) return res.status(409).json({ ok: false, error: 'It’s past midnight ET — today’s fresh Shotclock is live.' });
  if (!allowShotclockAction(req.ip, type === 'start', now)) {
    return res.status(429).json({ ok: false, error: 'Slow down a sec, then reconnect.' });
  }
  try {
    await leaderboardStore.ensureReady();
    const attempt = await leaderboardStore.updateShotclockAttempt(
      dateKey, clientId, type === 'start' ? newShotclockAttempt(now) : null,
      state => applyShotclockAction(state, { type, revision, playerId, autocorrected }, { dateKey, now: Date.now(), receivedAt: now })
    );
    if (!attempt) return res.status(409).json({ ok: false, error: 'Couldn’t pick up that ranked run — try playing in practice instead.' });
    return res.json({ ok: true, attempt });
  } catch {
    return res.status(503).json({ ok: false, error: 'Ranked Shotclock is taking a breather — retry or play for fun.' });
  }
});

function dynastyContext(payload) {
  const mode = payload?.mode;
  if (!['daily', 'archive', 'practice', 'random'].includes(mode)) return null;
  const today = getTodayDateKey();
  if (mode === 'random') {
    const seed = normalizeRandomSeed(payload.seed);
    if (!seed || (payload.v && payload.v !== DYNASTY_VERSION && payload.v !== '3.0')) return null;
    return { mode, seed, dateKey: null };
  }
  const { dateKey } = payload;
  if (!parseDynastyDate(dateKey) || dateKey > today ||
      Date.parse(today) - Date.parse(dateKey) > 30 * 86_400_000 ||
      (mode === 'daily' && dateKey !== today && dateKey !== getEasternGraceDate())) return null;
  return { mode, seed: dateKey, dateKey };
}

app.get('/api/dynasty/v22/board', (req, res) => {
  const args = dynastyContext(req.query);
  if (!args) return res.status(400).json({ ok: false, error: 'Open a current board or a valid Dynasty seed.' });
  if (!allowDynastyAction(req.ip, false, Date.now())) return res.status(429).json({ ok: false, error: 'Too many board requests. Try again shortly.' });
  try {
    const board = getDynastyV22Board(args.mode, args.seed);
    res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
    res.json({ ok: true, board: publicV22Board(board) });
  } catch {
    res.status(503).json({ ok: false, error: 'The draft board is temporarily unavailable.' });
  }
});

async function awardDynastyMilestonesSafe({ userId, clientId, dateKey, attempt }) {
  if (!attempt || (Number(attempt.rings) || 0) < 1) return null;
  try {
    const board = getDynastyV22Board('daily', dateKey);
    const lineup = Array.isArray(attempt.activeStarters) && attempt.activeStarters.length > 0
      ? attempt.activeStarters
      : (Array.isArray(attempt.lastLineupIds) ? attempt.lastLineupIds : [])
          .map((id) => board.players.find((p) => p.id === id) || (attempt.recruited || []).find((p) => p.id === id))
          .filter(Boolean);
    return await leaderboardStore.recordDynastyMilestones({
      userId: userId || null,
      clientId: clientId || null,
      dateKey,
      rings: attempt.rings,
      totalWins: attempt.totalWins || 0,
      totalLosses: attempt.totalLosses || 0,
      lineup,
      houseRule: board.schedule?.rule?.name || '',
      boardLayout: board.schedule?.board?.name || '',
      houseRuleId: board.schedule?.rule?.id || '',
      boardLayoutId: board.schedule?.board?.id || '',
      challengeNumber: getDailyChallengeNumber(dateKey),
    });
  } catch {
    return null;
  }
}

app.post('/api/dynasty/v22/attempt', auth.attachAuthUser, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const action = req.body || {};
  const context = dynastyContext(action);
  const { clientId, sessionId, type } = action;
  const effectiveClientId = (clientId !== undefined && clientId !== null && clientId !== '' && !isValidGuestClientId(clientId))
    ? ''
    : req.guestClientId;
  if (!context || !V22_ACTIONS.includes(type) || !isValidGuestClientId(effectiveClientId) ||
      (context.mode !== 'daily' && !/^[a-zA-Z0-9_-]{20,64}$/.test(sessionId || ''))) {
    return res.status(400).json({ ok: false, error: 'That Dynasty request is unavailable. Check the date or seed.' });
  }
  if (!allowDynastyAction(req.ip, type === 'start', Date.now())) {
    return res.status(429).json({ ok: false, error: 'Too many Dynasty requests. Try again shortly.' });
  }
  const userId = req.authUser?.id || null;
  const today = getTodayDateKey();
  const grace = getEasternGraceDate();
  try {
    if (context.mode === 'daily') await leaderboardStore.ensureReady();
    const env = { ...context, clientId: effectiveClientId };
    const initial = type === 'start' && (context.mode !== 'daily' || context.dateKey === today || context.dateKey === grace) ? newDynastyV22Attempt(env) : null;
    const update = state => state?.version === 2
      ? publicLegacyDynastyView(applyDynastyAction(state, legacyDynastyAction(action, state), env))
      : applyDynastyV22Action(state, action, env);
    const attempt = context.mode === 'daily'
      ? await leaderboardStore.updateDynastyAttempt(context.dateKey, effectiveClientId, initial, update, { userId })
      : updatePracticeV22(`${effectiveClientId}:${sessionId}:${context.mode}:${context.seed}`, initial, update);
    if (attempt?.stale) return res.status(409).json({ ok: false, stale: true, attempt: attempt.attempt });
    if (!attempt && type !== 'sync') return res.status(422).json({ ok: false, error: 'That move isn’t available. Check your lineup or reconnect.' });
    if (attempt?.report) {
      let counts = null;
      if (context.mode === 'daily' && attempt.version === RUN_VERSION) {
        try { counts = await leaderboardStore.getDynastyV22Distribution(context.dateKey); } catch { /* model comparison remains available */ }
      }
      attempt.report = blendDynastyDistribution(attempt.report, counts);
    }
    let streak = null;
    let milestones = null;
    if (context.mode === 'daily' && isDynastyR1Won(attempt)) {
      streak = await leaderboardStore.recordDailyActivity({
        userId,
        clientId: effectiveClientId,
        dateKey: context.dateKey,
        mode: 'dynasty',
        todayDate: today,
        graceDate: grace,
      }).catch(() => null);
    }
    if (context.mode === 'daily' && (Number(attempt?.rings) || 0) >= 1) {
      milestones = await awardDynastyMilestonesSafe({ userId, clientId: effectiveClientId, dateKey: context.dateKey, attempt });
    }
    return res.json({ ok: true, attempt, streak, ...(milestones ? { milestones } : {}) });
  } catch (error) {
    console.warn('Dynasty v2.2 action unavailable:', error?.name || 'Error');
    return res.status(503).json({ ok: false, error: 'Dynasty is temporarily unavailable. Reconnect to resume.' });
  }
});

app.get('/api/dynasty/v3/board', (req, res) => {
  const args = dynastyContext(req.query);
  if (!args) return res.status(400).json({ ok: false, error: 'Open a current board or a valid Dynasty seed.' });
  if (!allowDynastyAction(req.ip, false, Date.now())) return res.status(429).json({ ok: false, error: 'Too many board requests. Try again shortly.' });
  try {
    const board = getDynastyV22Board(args.mode, args.seed);
    res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
    res.json({ ok: true, board: publicV3Board(board) });
  } catch {
    res.status(503).json({ ok: false, error: 'The draft board is temporarily unavailable.' });
  }
});

app.post('/api/dynasty/v3/attempt', auth.attachAuthUser, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const action = req.body || {};
  const context = dynastyContext(action);
  const { clientId, sessionId, type } = action;
  const effectiveClientId = (clientId !== undefined && clientId !== null && clientId !== '' && !isValidGuestClientId(clientId))
    ? ''
    : req.guestClientId;
  if (!context || !V3_ACTIONS.includes(type) || !isValidGuestClientId(effectiveClientId) ||
      (context.mode !== 'daily' && !/^[a-zA-Z0-9_-]{20,64}$/.test(sessionId || ''))) {
    return res.status(400).json({ ok: false, error: 'That Dynasty request is unavailable. Check the date or seed.' });
  }
  if (!allowDynastyAction(req.ip, type === 'start', Date.now())) {
    return res.status(429).json({ ok: false, error: 'Too many Dynasty requests. Try again shortly.' });
  }
  const userId = req.authUser?.id || null;
  const today = getTodayDateKey();
  const grace = getEasternGraceDate();
  try {
    if (context.mode === 'daily') await leaderboardStore.ensureReady();
    const env = { ...context, clientId: effectiveClientId };
    const initial = type === 'start' && (context.mode !== 'daily' || context.dateKey === today || context.dateKey === grace) ? newDynastyV3Attempt(env) : null;
    const update = state => {
      if (!state) return null;
      if (state.version === 2) return publicLegacyDynastyView(applyDynastyAction(state, legacyDynastyAction(action, state), env));
      if (state.version === RUN_VERSION) return applyDynastyV22Action(state, action, env);
      return applyDynastyV3Action(state, action, env);
    };
    const attempt = context.mode === 'daily'
      ? await leaderboardStore.updateDynastyAttempt(context.dateKey, effectiveClientId, initial, update, { userId })
      : updatePracticeV3(`${effectiveClientId}:${sessionId}:${context.mode}:${context.seed}`, initial, update);
    if (attempt?.stale) return res.status(409).json({ ok: false, stale: true, attempt: attempt.attempt });
    if (!attempt && type !== 'sync') return res.status(422).json({ ok: false, error: 'That move isn’t available. Check your lineup or reconnect.' });
    if (attempt?.report) {
      let counts = null;
      if (context.mode === 'daily' && (attempt.version === RUN_VERSION_V3 || attempt.version === RUN_VERSION)) {
        try { counts = await leaderboardStore.getDynastyV22Distribution(context.dateKey); } catch { /* model comparison remains available */ }
      }
      attempt.report = blendDynastyDistribution(attempt.report, counts);
    }
    let streak = null;
    let milestones = null;
    if (context.mode === 'daily' && isDynastyR1Won(attempt)) {
      streak = await leaderboardStore.recordDailyActivity({
        userId,
        clientId: effectiveClientId,
        dateKey: context.dateKey,
        mode: 'dynasty',
        todayDate: today,
        graceDate: grace,
      }).catch(() => null);
    }
    if (context.mode === 'daily' && (Number(attempt?.rings) || 0) >= 1) {
      milestones = await awardDynastyMilestonesSafe({ userId, clientId: effectiveClientId, dateKey: context.dateKey, attempt });
    }
    return res.json({ ok: true, attempt, streak, ...(milestones ? { milestones } : {}) });
  } catch (error) {
    console.warn('Dynasty v3 action unavailable:', error?.name || 'Error');
    return res.status(503).json({ ok: false, error: 'Dynasty is temporarily unavailable. Reconnect to resume.' });
  }
});

app.post('/api/dynasty/attempt', auth.attachAuthUser, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const { type, dateKey, clientId, revision, lineupIds, adjustmentId, clutchCallId, perkId, replacePerkId, faId, dismissBanner } = req.body || {};
  const now = Date.now();
  const effectiveClientId = (clientId !== undefined && clientId !== null && clientId !== '' && !isValidGuestClientId(clientId))
    ? ''
    : req.guestClientId;
  if (!['start', 'sync', 'submit-lineup', 'choose-adjustment', 'choose-clutch', 'offseason-select'].includes(type) ||
      !isValidGuestClientId(effectiveClientId)) {
    return res.status(400).json({ ok: false, error: 'Invalid Dynasty action.' });
  }
  const today = getTodayDateKey();
  const grace = getEasternGraceDate();
  if (dateKey !== today && dateKey !== grace) {
    return res.status(409).json({ ok: false, error: 'It’s past midnight ET — today’s fresh $15 Dynasty board is live.' });
  }
  if (!allowDynastyAction(req.ip, type === 'start', now)) {
    return res.status(429).json({ ok: false, error: 'Slow down a sec, then reconnect.' });
  }
  const userId = req.authUser?.id || null;
  try {
    await leaderboardStore.ensureReady();
    const result = await leaderboardStore.updateDynastyAttempt(
      dateKey,
      effectiveClientId,
      type === 'start' ? newDynastyAttempt(dateKey, now) : null,
      state => state?.version === RUN_VERSION ? null : applyDynastyAction(state, {
        type, revision, lineupIds, adjustmentId, clutchCallId, perkId, replacePerkId, faId, dismissBanner,
      }, { dateKey, clientId: effectiveClientId, now: Date.now() }),
      { userId }
    );
    if (!result) {
      if (type === 'sync') return res.json({ ok: true, attempt: null });
      return res.status(409).json({ ok: false, error: 'That move isn’t legal for today’s ranked Dynasty run.' });
    }
    if (result.stale) return res.status(409).json({ ok: false, stale: true, error: 'Run state changed — synced to latest.', attempt: result.attempt });
    let streak = null;
    if (isDynastyR1Won(result)) {
      streak = await leaderboardStore.recordDailyActivity({
        userId,
        clientId: effectiveClientId,
        dateKey,
        mode: 'dynasty',
        todayDate: today,
        graceDate: grace,
      }).catch(() => null);
    }
    return res.json({ ok: true, attempt: result, streak });
  } catch (err) {
    console.error('POST /api/dynasty/attempt error:', err?.message || err);
    return res.status(503).json({ ok: false, error: 'Ranked Dynasty is taking a breather — retry or play practice.' });
  }
});

app.post('/api/leaderboard/:mode', auth.attachAuthUser, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    await leaderboardStore.ensureReady();
    if (!checkLeaderboardRateLimit(req.ip)) {
      return res.status(429).json({ ok: false, error: 'Too many score submissions. Please wait a bit.' });
    }
    const mode = String(req.params.mode || '').toLowerCase();
    if (!VALID_LEADERBOARD_MODES.has(mode)) {
      return res.status(400).json({ ok: false, error: 'Invalid leaderboard mode.' });
    }
    const { dateKey, name, groupCode = '', score, meta, clientId, audience } = req.body || {};
    const effectiveClientId = req.hasValidGuestCookie
      ? req.guestClientId
      : (isValidGuestClientId(clientId) ? clientId : (clientId ? '' : req.guestClientId));
    if (!isValidGuestClientId(effectiveClientId) ||
        (audience !== 'global' && audience !== 'group') ||
        (audience === 'group' && !/^[A-Z0-9]{1,10}$/.test(groupCode))) {
      return res.status(400).json({ ok: false, error: 'Choose who can see your score before posting.' });
    }
    const userId = req.authUser?.id || null;
    const today = getTodayDateKey();
    const grace = getEasternGraceDate();
    let transcript = meta;
    if (mode === 'final24' && (dateKey === today || dateKey === grace)) {
      transcript = await leaderboardStore.updateFinal24Attempt(dateKey, effectiveClientId, null, state =>
        state?.status === 'complete' ? state : null, { userId });
    } else if (mode === 'deep-cut' && dateKey === today) {
      transcript = await leaderboardStore.updateShotclockAttempt(dateKey, effectiveClientId, null, state =>
        state?.status === 'complete' ? { answers: state.entries.map(entry => entry.valid ? entry.id : null) } : null);
    } else if (mode === 'dynasty' && (dateKey === today || dateKey === grace)) {
      transcript = await leaderboardStore.updateDynastyAttempt(dateKey, effectiveClientId, null, state =>
        state?.status === 'complete' ? state : null, { userId });
    }
    const acceptedDate = dateKey === grace ? dateKey : today;
    const verified = mode === 'final24'
      ? (isFinal24DraftDay(dateKey) || transcript?.version === 'f24-draft-run-v1'
          ? verifyFinal24DraftLeaderboard(dateKey, transcript)
          : verifyFinal24Leaderboard(dateKey, transcript))
      : mode === 'dynasty' && transcript?.version === RUN_VERSION_V3
        ? verifyDynastyV3Result(dateKey, transcript, acceptedDate)
        : mode === 'dynasty' && transcript?.version === RUN_VERSION
          ? verifyDynastyV22Result(dateKey, transcript, acceptedDate)
          : verifyDailyResult(mode, dateKey, transcript, today);
    if (!verified || (mode === 'final24' ? Math.abs(verified.score - Number(score)) > 0.05 : verified.score !== score)) {
      return res.status(422).json({ ok: false, error: 'This result could not be verified for today’s puzzle.' });
    }
    const result = await leaderboardStore.submit({
      mode, dateKey, name, groupCode: audience === 'group' ? groupCode : '', clientId: effectiveClientId, userId, scoped: true, ...verified,
    });
    if (result.conflict) {
      return res.status(409).json({ ok: false, error: 'You already posted a score for today’s board.' });
    }
    res.json({ ok: true, ...result });
  } catch (err) {
    console.error('POST /api/leaderboard error:', err?.message || err);
    res.status(500).json({ ok: false, error: 'Failed to submit score.' });
  }
});

app.post('/api/match', express.json({ limit: '128kb' }), async (req, res) => {
  try {
    await leaderboardStore.ensureReady();
    if (!checkLeaderboardRateLimit(req.ip)) {
      return res.status(429).json({ ok: false, error: 'Too many requests. Please wait a bit.' });
    }
    const room = roomManager.getRoom(req.body?.roomCode);
    if (!room || room.showdownPlayback?.stage !== 'final' ||
        room.matchId !== req.body?.matchId ||
        !room.managers.some(manager => !manager.isBot && manager.clientToken === req.body?.clientToken)) {
      return res.status(409).json({ ok: false, error: 'Open a finished match in its room to share a recap.' });
    }
    const saved = await saveRoomRecap(room);
    if (!saved) return res.status(400).json({ ok: false, error: 'Could not create a recap for this match.' });
    res.json({ ok: true, id: saved.id });
  } catch (err) {
    console.error('POST /api/match error:', err?.message || err);
    res.status(500).json({ ok: false, error: 'Failed to save match recap.' });
  }
});

app.post('/api/challenge', auth.attachAuthUser, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    await leaderboardStore.ensureReady();
    if (!checkLeaderboardRateLimit(req.ip)) {
      return res.status(429).json({ ok: false, error: 'Too many requests. Please wait a bit.' });
    }
    const { roomCode, matchId, clientToken, managerId } = req.body || {};
    const room = roomManager.getRoom(roomCode);
    const manager = room?.managers.find((seat) => seat.id === managerId && !seat.isBot && !seat.isHostOnly);
    const ownsSeat = typeof clientToken === 'string' && (manager?.clientToken === clientToken ||
      (room?.playStyle === 'local' && room.managers.some((seat) => seat.clientToken === clientToken)));
    if (!manager || !ownsSeat || room.matchId !== matchId || room.showdownPlayback?.stage !== 'final') {
      return res.status(409).json({ ok: false, error: 'Finish a draft in its room to challenge a friend with it.' });
    }
    const payload = buildDraftSnapshot(room, manager);
    if (!payload) return res.status(400).json({ ok: false, error: 'This format does not support challenge links.' });
    const id = await leaderboardStore.createOrGetDraftChallenge({
      matchId,
      managerId,
      ownerName: manager.name,
      clientId: req.guestClientId || null,
      userId: req.authUser?.id || null,
      payload,
    });
    return res.json({ ok: true, id, url: `${getSiteOrigin(req)}/challenge/${id}` });
  } catch (err) {
    console.error('POST /api/challenge error:', err?.message || err);
    return res.status(503).json({ ok: false, error: 'Could not create a challenge link right now.' });
  }
});

app.get('/api/challenge/:id', auth.attachAuthUser, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    await leaderboardStore.ensureReady();
    const record = await leaderboardStore.getDraftChallenge(req.params.id);
    if (!record) return res.status(404).json({ ok: false, error: 'This challenge does not exist or was removed.' });
    const userId = req.authUser?.id || null;
    // A first-time visitor's socket can connect before the signed cookie exists, so their result sits under the browser id.
    const clientIds = [req.guestClientId, req.query.clientId].filter((id) => isValidGuestClientId(id));
    const { results, tally, mine } = await leaderboardStore.getDraftChallengeResults(record.id, { clientIds, userId });
    const isSender = clientIds.includes(record.clientId) || Boolean(userId && userId === record.userId);
    return res.json({ ok: true, challenge: publicChallengeView({ ...record, results, tally }, { isSender, myResult: mine }) });
  } catch (err) {
    console.error('GET /api/challenge error:', err?.message || err);
    return res.status(503).json({ ok: false, error: 'This challenge is temporarily unavailable.' });
  }
});

app.get('/api/match/:id', async (req, res) => {
  try {
    await leaderboardStore.ensureReady();
    const id = String(req.params.id || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16);
    if (!id) return res.status(400).json({ ok: false, error: 'Invalid match id.' });
    const recap = await leaderboardStore.getMatchRecap(id);
    if (!recap) return res.status(404).json({ ok: false, error: 'Match recap not found.' });
    res.json({ ok: true, recap });
  } catch (err) {
    console.error('GET /api/match error:', err?.message || err);
    res.status(500).json({ ok: false, error: 'Failed to load match recap.' });
  }
});

app.post('/api/match/:id/vote', async (req, res) => {
  try {
    await leaderboardStore.ensureReady();
    if (!checkLeaderboardRateLimit(req.ip)) {
      return res.status(429).json({ ok: false, error: 'Too many votes. Please wait a bit.' });
    }
    const result = await leaderboardStore.voteMatchRecap(
      req.params.id,
      req.body?.clientId,
      req.body?.managerId
    );
    if (result.error) return res.status(400).json({ ok: false, error: result.error });
    res.json({ ok: true, ...result });
  } catch (err) {
    console.error('POST /api/match/vote error:', err?.message || err);
    res.status(500).json({ ok: false, error: 'Failed to record vote.' });
  }
});

function buildOgPosterSvg({ badge = 'HOOPDUEL', title = 'Basketball Drafts & Daily Games', subtitle = 'Live auctions, Final 24, and $15 Endless Dynasty.', footerLeft = '5,200+ PLAYERS', footerRight = 'PLAY FREE IN BROWSER' } = {}) {
  const b = escapeHtml(String(badge).slice(0, 32));
  const t = escapeHtml(String(title).slice(0, 44));
  const sub = escapeHtml(String(subtitle).slice(0, 82));
  const fl = escapeHtml(String(footerLeft).slice(0, 28));
  const fr = escapeHtml(String(footerRight).slice(0, 28));
  const titleFontSize = title.length > 30 ? 52 : title.length > 22 ? 60 : 70;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#F7F6F2"/>
  <rect x="44" y="44" width="1112" height="542" rx="16" fill="#FFFFFF" stroke="#D6D3CB" stroke-width="4"/>
  <rect x="44" y="44" width="1112" height="106" rx="16" fill="#141413"/>
  <rect x="44" y="126" width="1112" height="24" fill="#141413"/>
  <rect x="80" y="66" width="58" height="58" rx="10" fill="#D9480F"/>
  <circle cx="109" cy="95" r="19" fill="none" stroke="#FFFFFF" stroke-width="3.5"/>
  <path d="M90 95h38M109 76v38" stroke="#FFFFFF" stroke-width="3"/>
  <text x="158" y="112" font-family="Arial Narrow, Arial, sans-serif" font-size="48" font-weight="800" fill="#FFFFFF">HOOP<tspan fill="#F97316">DUEL</tspan></text>
  <rect x="860" y="72" width="248" height="46" rx="8" fill="#FEF3C7"/>
  <text x="984" y="103" text-anchor="middle" font-family="Courier New, monospace" font-size="20" font-weight="700" fill="#141413">${b}</text>
  <text x="84" y="295" font-family="Arial Narrow, Arial, sans-serif" font-size="${titleFontSize}" font-weight="800" fill="#141413">${t}</text>
  <text x="84" y="366" font-family="Arial, sans-serif" font-size="29" font-weight="400" fill="#57534E">${sub}</text>
  <line x1="84" y1="454" x2="1116" y2="454" stroke="#E2DFD7" stroke-width="2"/>
  <text x="84" y="514" font-family="Courier New, monospace" font-size="22" font-weight="600" fill="#D9480F">${fl}</text>
  <text x="1116" y="514" text-anchor="end" font-family="Courier New, monospace" font-size="22" font-weight="600" fill="#57534E">${fr}</text>
</svg>`;
}

app.get('/api/og.svg', (req, res) => {
  const view = String(req.query.view || '').toLowerCase();
  const roomCode = String(req.query.room || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  let opts = {};
  if (roomCode) {
    opts = {
      badge: `ROOM ${roomCode}`,
      title: `JOIN DRAFT ROOM ${roomCode}`,
      subtitle: 'Live NBA auction draft & simulated playoff series — tap to enter.',
      footerLeft: 'ONLINE MULTIPLAYER',
      footerRight: 'HOOPDUEL',
    };
  } else if (view === 'final-24' || view === 'final24' || view === 'shotclock' || view === 'deep-cut') {
    opts = {
      badge: 'DAILY CLUTCH',
      title: 'FINAL 24',
      subtitle: 'Down 2 with 24 seconds left. Pick 3 teammates and call the last shot.',
      footerLeft: 'ONE PUZZLE A DAY',
      footerRight: 'DAILY + FREE PLAY',
    };
  } else if (view === 'daily') {
    opts = {
      badge: 'DAILY CHALLENGE',
      title: '$15 DYNASTY',
      subtitle: 'Build a G/G/F/F/FLEX five, coach mid-series calls, and chase rings.',
      footerLeft: 'TWO-ACT RUN',
      footerRight: 'DAILY + RANDOM',
    };
  }
  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.send(buildOgPosterSvg(opts));
});

app.get('/api/og/default.png', async (req, res) => {
  try {
    const view = String(req.query.view || '').toLowerCase();
    const roomCode = String(req.query.room || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    const hostName = roomCode ? getRoomHostName(roomCode) : null;
    const buf = await renderDefaultOgPng({
      view,
      roomCode,
      hostName,
      dailyNumber: getDailyChallengeNumber(getTodayDateKey()),
    });
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=300');
    return res.send(buf);
  } catch (err) {
    console.error('GET /api/og/default.png error:', err?.message || err);
    return res.redirect(302, '/api/og.svg');
  }
});

app.get('/api/og/compare/:token.png', async (req, res) => {
  try {
    await leaderboardStore.ensureReady();
    const rec = await leaderboardStore.getCompareToken(req.params.token);
    if (!rec) {
      const buf = await renderDefaultOgPng({ dailyNumber: getDailyChallengeNumber(getTodayDateKey()) });
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=300');
      return res.send(buf);
    }
    const summary = rec.payload?.summary || {};
    const buf = await renderCompareOgPng({
      token: rec.token,
      mode: rec.mode,
      challengeNumber: summary.challengeNumber || getDailyChallengeNumber(rec.dateKey),
      senderName: rec.sender?.displayName || 'Hooper',
      senderHandle: rec.sender?.handle || null,
      summary,
    });
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=300');
    return res.send(buf);
  } catch (err) {
    console.error('GET /api/og/compare.png error:', err?.message || err);
    return res.redirect(302, '/api/og/default.png');
  }
});

app.get('/api/og/challenge/:id.png', async (req, res) => {
  try {
    await leaderboardStore.ensureReady();
    const record = await leaderboardStore.getDraftChallenge(req.params.id);
    if (!record) return res.redirect(302, '/api/og/default.png');
    const buf = await renderChallengeOgPng({ id: record.id, senderName: record.ownerName, settings: record.payload.settings });
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=300');
    return res.send(buf);
  } catch (err) {
    console.error('GET /api/og/challenge.png error:', err?.message || err);
    return res.redirect(302, '/api/og/default.png');
  }
});

app.get('/api/og/match/:id.png', async (req, res) => {
  try {
    await leaderboardStore.ensureReady();
    const id = String(req.params.id || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16);
    const recap = id ? await leaderboardStore.getMatchRecap(id) : null;
    const buf = await renderMatchOgPng({ id, recap });
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=300');
    return res.send(buf);
  } catch (err) {
    console.error('GET /api/og/match.png error:', err?.message || err);
    return res.redirect(302, '/api/og/default.png');
  }
});

app.get('/api/og/gm/:handle.png', async (req, res) => {
  try {
    await leaderboardStore.ensureReady();
    const check = validateHandle(req.params.handle);
    // Strictly public-only for crawlers/OG cards
    const gm = check.ok && check.handle
      ? await leaderboardStore.getGmProfile(check.handle, { viewerUserId: null })
      : null;
    const buf = await renderGmOgPng({ gm });
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=300');
    return res.send(buf);
  } catch (err) {
    console.error('GET /api/og/gm.png error:', err?.message || err);
    return res.redirect(302, '/api/og/default.png');
  }
});

app.get('/api/og/match/:id.svg', async (req, res) => {
  const id = String(req.params.id || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16);
  let opts = {
    badge: 'MATCH RECAP',
    title: 'HOOPDUEL MATCH RECAP',
    subtitle: 'See full squads, box scores, and vote who drafted better.',
    footerLeft: id ? `ID: ${id}` : 'BOX SCORE',
    footerRight: 'VOTE NOW',
  };
  try {
    const recap = id ? await leaderboardStore.getMatchRecap(id) : null;
    const p = recap?.payload;
    if (p?.series) {
      const a = p.series.teamA?.name || 'Team A';
      const b = p.series.teamB?.name || 'Team B';
      const score = p.series.seriesScore || '';
      opts = {
        badge: p.series.formatLabel || 'FINALS RECAP',
        title: `${a} vs ${b} ${score}`.trim(),
        subtitle: `Champion: ${p.championName || p.series.winnerName || a} — vote who drafted the better team!`,
        footerLeft: `MATCH ${id}`,
        footerRight: 'HOOPDUEL RECAP',
      };
    }
  } catch {}
  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.send(buildOgPosterSvg(opts));
});

function getSiteOrigin(req) {
  const configured = process.env.PUBLIC_URL || activePublicUrl || '';
  if (configured) return configured.replace(/\/+$/, '');
  return `${req.protocol}://${req.get('host')}`.replace(/\/+$/, '');
}

function normalizeAdsenseClient(raw) {
  const cleaned = String(raw || '').trim();
  const match = cleaned.match(/^(?:ca-)?pub-(\d+)$/i);
  if (!match) return null;
  const pubId = `pub-${match[1]}`;
  return { client: `ca-${pubId}`, pubId };
}

function getRuntimePublicConfig() {
  const adsense = normalizeAdsenseClient(process.env.ADSENSE_PUB_ID);
  const adSlots = {};
  if (process.env.ADSENSE_SLOT_HOME) adSlots.homeBanner = String(process.env.ADSENSE_SLOT_HOME).trim();
  if (process.env.ADSENSE_SLOT_SHOWDOWN) adSlots.showdownBanner = String(process.env.ADSENSE_SLOT_SHOWDOWN).trim();
  if (process.env.ADSENSE_SLOT_DEEPCUT) adSlots.deepCutSummary = String(process.env.ADSENSE_SLOT_DEEPCUT).trim();
  if (process.env.ADSENSE_SLOT_DYNASTY) adSlots.dynastySummary = String(process.env.ADSENSE_SLOT_DYNASTY).trim();
  const contactEmail = process.env.CONTACT_EMAIL ? String(process.env.CONTACT_EMAIL).trim() : 'hoopduelapp@gmail.com';
  return {
    adsenseClient: process.env.HOOPDUEL_ADS_ENABLED === '1' ? adsense?.client : undefined,
    adSlots,
    contactEmail,
    metricsEnabled,
    final24DraftActive: isFinal24DraftDay(getTodayDateKey()),
  };
}

app.get('/robots.txt', (_req, res) => {
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.send(`User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${CANONICAL_ORIGIN}/sitemap.xml\n`);
});

app.get(['/shotclock', '/deep-cut'], (req, res) => {
  const qs = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '';
  res.redirect(302, `/final-24${qs}`);
});

app.get('/sitemap.xml', (_req, res) => {
  const urls = [
    { path: '/', changefreq: 'daily', priority: '1.0' },
    { path: '/1v1-nba-draft', changefreq: 'weekly', priority: '0.9' },
    { path: '/final-24', changefreq: 'daily', priority: '0.9' },
    { path: '/15-dollar-dynasty', changefreq: 'daily', priority: '0.9' },
    { path: '/rankings', changefreq: 'daily', priority: '0.7' },
    { path: '/how-to-play', changefreq: 'weekly', priority: '0.8' },
    { path: '/about', changefreq: 'monthly', priority: '0.6' },
    { path: '/contact', changefreq: 'monthly', priority: '0.4' },
    { path: '/privacy', changefreq: 'monthly', priority: '0.3' },
    { path: '/terms', changefreq: 'monthly', priority: '0.3' },
  ];
  const body = urls
    .map(
      (u) =>
        `  <url>\n    <loc>${escapeHtml(CANONICAL_ORIGIN + u.path)}</loc>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`
    )
    .join('\n');
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`);
});

app.get('/ads.txt', (_req, res) => {
  if (process.env.ADS_TXT_CONTENT) {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.send(`${String(process.env.ADS_TXT_CONTENT).trim()}\n`);
  }
  const adsense = normalizeAdsenseClient(process.env.ADSENSE_PUB_ID);
  if (!adsense) {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.status(404).send('# ads.txt not configured. Set ADSENSE_PUB_ID env var.\n');
  }
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  return res.send(`google.com, ${adsense.pubId}, DIRECT, f08c47fec0942fa0\n`);
});

// Serve production Vite build when available (with dynamic server-side Open Graph tags)
if (fs.existsSync(DIST)) {
  const indexHtmlPath = path.join(DIST, 'index.html');
  const cachedIndexHtml = fs.existsSync(indexHtmlPath) ? fs.readFileSync(indexHtmlPath, 'utf8') : '';
  const setMediaCacheHeaders = (res) => {
    res.setHeader('Cache-Control', 'public, max-age=604800, stale-while-revalidate=86400');
  };
  app.use('/assets', express.static(path.join(DIST, 'assets'), {
    maxAge: '365d',
    immutable: true,
    setHeaders: (res) => res.setHeader('Cache-Control', 'public, max-age=31536000, immutable'),
  }));
  app.use('/fonts', express.static(path.join(DIST, 'fonts'), { setHeaders: setMediaCacheHeaders }));
  app.use('/caricatures', express.static(path.join(DIST, 'caricatures'), { setHeaders: setMediaCacheHeaders }));
  app.use('/night-court', express.static(path.join(DIST, 'night-court'), { setHeaders: setMediaCacheHeaders }));
  app.use(express.static(DIST, {
    index: false,
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
    },
  }));
  app.get('/{*splat}', async (req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    try {
      const origin = getSiteOrigin(req);
      const pathname = (req.path || '/').replace(/\/+$/, '') || '/';
      const runtimeConfig = getRuntimePublicConfig();
      const matchHit = pathname.match(/^\/match\/([A-Za-z0-9]+)$/);
      const gmHit = pathname.match(/^\/gm\/([^/]+)$/);
      const compareHit = pathname.match(/^\/c\/([A-Za-z0-9_-]+)$/);
      const challengeHit = pathname.match(/^\/challenge\/([A-Za-z0-9]+)$/);
      const roomCode = String(req.query.room || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
      const roomHostName = roomCode ? getRoomHostName(roomCode) : null;
      const matchRecap = matchHit ? await leaderboardStore.getMatchRecap(matchHit[1].toUpperCase()) : null;
      let gmProfile = null;
      if (gmHit) {
        const hCheck = validateHandle(decodeURIComponent(gmHit[1] || ''));
        if (hCheck.ok && hCheck.handle) {
          gmProfile = await leaderboardStore.getGmProfile(hCheck.handle, { viewerUserId: null }).catch(() => null);
        }
      }
      const compareRecord = compareHit ? await leaderboardStore.getCompareToken(compareHit[1]).catch(() => null) : null;
      const challengeRecord = challengeHit ? await leaderboardStore.getDraftChallenge(challengeHit[1]).catch(() => null) : null;
      const seoData = getRouteSeoData({
        pathname,
        roomCode,
        roomHostName,
        origin,
        canonicalOrigin: CANONICAL_ORIGIN,
        matchRecap,
        gmProfile,
        compareRecord,
        challengeRecord,
        dailyNumber: getDailyChallengeNumber(getTodayDateKey()),
        isStaging: isStagingHost(req),
        final24DraftActive: Boolean(runtimeConfig.final24DraftActive),
      });
      if (!cachedIndexHtml) return res.status(seoData.status).sendFile(indexHtmlPath);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.status(seoData.status).send(injectSeoIntoHtml(cachedIndexHtml, seoData, runtimeConfig));
    } catch {
      res.status(503).sendFile(indexHtmlPath);
    }
  });
} else {
  app.get('/', (_req, res) => {
    res.send('HoopDuel backend is running. Build frontend with npm.cmd run build.');
  });
}

io.on('connection', (socket) => {
  const presenceId = socket.handshake.auth?.presenceId;
  if (typeof presenceId === 'string' && /^[a-zA-Z0-9_-]{8,80}$/.test(presenceId)) socket.data.presenceId = presenceId;
  const cookieGuestId = readGuestCookieFromHeader(socket.handshake.headers?.cookie);
  if (cookieGuestId) socket.data.guestClientId = cookieGuestId;
  // Verified in the background so a slow account service never delays guest play.
  socket.data.authUser = auth.getHandshakeUser(socket.handshake.headers?.cookie);
  void socket.data.authUser.then((user) => socket.emit('auth:identity', { userId: user?.id || null }));
  socket.emit('presence:update', getPresenceSnapshot());
  broadcastPresence();

  socket.on('presence:get', (_payload, cb) => {
    replyOk(cb, getPresenceSnapshot());
  });

  function getActiveRoom() {
    const code = socketRoomMap.get(socket.id);
    return code ? roomManager.getRoom(code) : null;
  }

  socket.on('room:create', ({ hostName, playStyle, initialSettings, cpu, memberId, requestId } = {}, cb) => {
    removeFromQuickQueue(socket.id);
    const validRequest = typeof requestId === 'string' && /^[a-zA-Z0-9_-]{20,64}$/.test(requestId);
    const existing = validRequest
      ? [...roomManager.rooms.values()].find(room => room.creationRequestId === requestId && room.managers[0]?.memberId === memberId)
      : null;
    if (existing) {
      const code = existing.code;
      const oldRoom = socketRoomMap.get(socket.id);
      if (oldRoom && oldRoom !== code) {
        roomManager.leaveRoom(oldRoom, socket.id);
        socket.leave(oldRoom);
      }
      const clientToken = existing.managers[0].clientToken;
      roomManager.joinRoom({ code, socketId: socket.id, name: hostName, clientToken });
      socket.join(code);
      socketRoomMap.set(socket.id, code);
      const state = withPublicMeta(roomManager.getPublicRoomState(existing, socket.id));
      socket.emit('room:state', state);
      return replyOk(cb, { code, clientToken, state });
    }
    const prev = socketRoomMap.get(socket.id);
    if (prev) {
      roomManager.leaveRoom(prev, socket.id);
      socket.leave(prev);
      socketRoomMap.delete(socket.id);
      broadcastPresence();
    }

    let room;
    try {
      room = roomManager.createRoom({
        hostSocketId: socket.id,
        hostName,
        memberId,
        playStyle,
        initialSettings,
      });
    } catch (err) {
      return replyErr(cb, err?.message || 'Could not create room.');
    }
    if (validRequest) room.creationRequestId = requestId;
    socket.join(room.code);
    socketRoomMap.set(socket.id, room.code);
    if (cpu === true && room.playStyle === 'online') {
      roomManager.addBot(room, socket.id);
    }
    broadcastPresence();

    const state = withPublicMeta(roomManager.getPublicRoomState(room, socket.id));
    socket.emit('room:state', state);
    replyOk(cb, {
      code: room.code,
      state,
      clientToken: room.managers[0]?.clientToken || null,
    });
  });

  socket.on('challenge:start', async ({ challengeId, name, memberId } = {}, cb) => {
    if (typeof challengeId !== 'string' || !CHALLENGE_ID_RE.test(challengeId)) return replyErr(cb, 'This challenge link is not valid.');
    if (socket.data.startingChallenge) return replyErr(cb, 'Your draft is already starting.');
    socket.data.startingChallenge = true;
    try {
      const challenge = await leaderboardStore.getDraftChallenge(challengeId);
      if (!challenge) return replyErr(cb, 'This challenge does not exist or was removed.');
      if (!socket.connected) return;
      removeFromQuickQueue(socket.id);
      const prev = socketRoomMap.get(socket.id);
      if (prev) {
        roomManager.leaveRoom(prev, socket.id);
        socket.leave(prev);
        socketRoomMap.delete(socket.id);
      }
      const room = roomManager.createChallengeRoom({
        hostSocketId: socket.id, hostName: typeof name === 'string' ? name : '', memberId, challenge,
      });
      socket.join(room.code);
      socketRoomMap.set(socket.id, room.code);
      broadcastPresence();
      const started = roomManager.startDraft(room, socket.id);
      if (started.error) return replyErr(cb, started.error);
      replyOk(cb, {
        code: room.code,
        clientToken: room.managers[0].clientToken,
        state: withPublicMeta(roomManager.getPublicRoomState(room, socket.id)),
      });
    } catch (err) {
      console.error('challenge:start error:', err?.message || err);
      replyErr(cb, 'Could not start this challenge. Try again shortly.');
    } finally {
      socket.data.startingChallenge = false;
    }
  });

  socket.on('room:join', ({ code, name, clientToken, memberId } = {}, cb) => {
    removeFromQuickQueue(socket.id);
    const result = roomManager.joinRoom({ code, socketId: socket.id, name, clientToken, memberId });
    if (result.error) return replyErr(cb, result.error);

    const prev = socketRoomMap.get(socket.id);
    if (prev && prev !== result.room.code) {
      roomManager.leaveRoom(prev, socket.id);
      socket.leave(prev);
    }

    socket.join(result.room.code);
    socketRoomMap.set(socket.id, result.room.code);
    broadcastPresence();

    const state = withPublicMeta(roomManager.getPublicRoomState(result.room, socket.id));
    socket.emit('room:state', state);
    replyOk(cb, {
      code: result.room.code,
      role: result.role,
      reconnected: Boolean(result.reconnected),
      clientToken: result.manager?.clientToken || null,
      state,
    });
  });

  socket.on('room:leave', (payload, cb) => {
    const prev = socketRoomMap.get(socket.id);
    if (prev && (!payload?.code || payload.code === prev)) {
      roomManager.leaveRoom(prev, socket.id);
      socket.leave(prev);
      socketRoomMap.delete(socket.id);
      broadcastPresence();
    }
    replyOk(cb);
  });

  function withdrawQuickMatch(requestId) {
    const match = socket.data.quickMatch;
    if (!requestId || match?.requestId !== requestId) return;
    delete socket.data.quickMatch;
    if (socketRoomMap.get(socket.id) !== match.code) return;
    roomManager.leaveRoom(match.code, socket.id);
    socket.leave(match.code);
    socketRoomMap.delete(socket.id);
  }

  socket.on('room:updateSettings', (patch = {}, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.updateSettings(room, socket.id, patch);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb);
  });

  socket.on('room:addLocalManager', ({ name } = {}, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.addLocalManager(room, socket.id, name);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb, { managerId: res.manager.id });
  });

  socket.on('room:renameManager', ({ managerId, name } = {}, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.renameManager(room, socket.id, managerId, name);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb);
  });

  socket.on('room:addBot', (_payload, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.addBot(room, socket.id);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb);
  });

  socket.on('room:removeManager', ({ managerId } = {}, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.removeManager(room, socket.id, managerId);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb);
  });

  socket.on('room:start', (_payload, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.startDraft(room, socket.id);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb);
  });

  socket.on('auction:bid', ({ managerId, amount, slotIndex } = {}, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.placeBid(room, socket.id, managerId, amount, slotIndex);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb);
  });

  socket.on('auction:forceBid', ({ managerId, targetManagerId, amount } = {}, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.forceBid(room, socket.id, managerId, targetManagerId, amount);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb);
  });

  socket.on('auction:rejectForce', ({ managerId } = {}, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.rejectForceBid(room, socket.id, managerId);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb, { cost: res.cost });
  });

  socket.on('room:togglePause', (_payload, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.togglePauseClock(room, socket.id);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb, { clockPaused: res.clockPaused });
  });

  socket.on('auction:pass', ({ managerId } = {}, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.passTurn(room, socket.id, managerId);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb);
  });

  socket.on('auction:accept', ({ managerId, slotIndex } = {}, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.acceptUncontested(room, socket.id, managerId, slotIndex);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb);
  });

  socket.on('roster:setMinutes', ({ managerId, minutesBySlot } = {}, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.setRosterMinutes(room, socket.id, managerId, minutesBySlot);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb, { minutes: res.minutes });
  });

  socket.on('roster:setClosingFive', ({ managerId, slotIndices } = {}, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.setClosingFive(room, socket.id, managerId, slotIndices);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb, { closingSlots: res.closingSlots });
  });

  socket.on('prep:ready', ({ managerId } = {}, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.togglePrepReady(room, socket.id, managerId);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb, res);
  });

  socket.on('prep:proposeTrade', (payload = {}, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.proposeTrade(room, socket.id, payload);
    if (res.error && !res.ok) return replyErr(cb, res.error);
    replyOk(cb, res);
  });

  socket.on('prep:respondTrade', (payload = {}, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.respondTrade(room, socket.id, payload);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb, res);
  });

  socket.on('team:setRole', (payload = {}, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.setRole(room, socket.id, payload);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb, res);
  });

  socket.on('team:setGameplan', (payload = {}, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.setGameplan(room, socket.id, payload);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb, res);
  });

  socket.on('queue:join', ({ name, mode, ruleset, memberId, requestId, previousRequestId } = {}, cb) => {
    withdrawQuickMatch(previousRequestId);
    pruneQuickQueue();
    removeFromQuickQueue(socket.id);
    if (socketRoomMap.has(socket.id)) {
      return replyErr(cb, 'Leave your current room before queueing.');
    }
    const baseMode = mode === 'blind-clue' || mode === 'blind-clue-pro' ? 'blind-clue' : 'open-auction';
    const isPro = ruleset === 'ball-knower' || String(mode || '').endsWith('-pro');
    const queueMode = isPro ? `${baseMode}-pro` : baseMode;
    const matchSettings = isPro
      ? {
          mode: baseMode,
          rosterSize: 7,
          startingBudget: 24,
          shotClockSeconds: 20,
          seriesLength: 7,
          pureBallKnowledge: true,
          showRatings: false,
          minutesAllocationEnabled: true,
          seasonVariantsEnabled: true,
          allowForceDump: true,
        }
      : {
          mode: baseMode,
          rosterSize: 5,
          startingBudget: 20,
          shotClockSeconds: 18,
          seriesLength: 7,
        };
    const cleanName = String(name || 'Hooper').trim().slice(0, 20) || 'Hooper';
    const list = quickQueue.get(queueMode) || [];

    if (list.length > 0) {
      const opp = list.shift();
      if (list.length === 0) quickQueue.delete(queueMode);
      else quickQueue.set(queueMode, list);
      const oppSock = io.sockets.sockets.get(opp.socketId);
      if (oppSock && !socketRoomMap.has(opp.socketId)) {
        try {
          const room = roomManager.createRoom({
            hostSocketId: opp.socketId,
            hostName: opp.name,
            memberId: opp.memberId,
            playStyle: 'online',
            initialSettings: matchSettings,
          });
          const joinRes = roomManager.joinRoom({
            code: room.code,
            socketId: socket.id,
            name: cleanName,
            memberId,
          });
          oppSock.join(room.code);
          socket.join(room.code);
          socketRoomMap.set(opp.socketId, room.code);
          socketRoomMap.set(socket.id, room.code);
          roomManager.startDraft(room, opp.socketId);

          const oppState = withPublicMeta(roomManager.getPublicRoomState(room, opp.socketId));
          const myState = withPublicMeta(roomManager.getPublicRoomState(room, socket.id));
          if (opp.requestId) oppSock.data.quickMatch = { requestId: opp.requestId, code: room.code };
          if (requestId) socket.data.quickMatch = { requestId, code: room.code };
          oppSock.emit('queue:matched', {
            code: room.code,
            state: oppState,
            clientToken: room.managers[0]?.clientToken || null,
            requestId: opp.requestId,
          });
          const match = {
            code: room.code,
            state: myState,
            clientToken: joinRes.manager?.clientToken || null,
            requestId,
          };
          socket.emit('queue:matched', match);
          broadcastPresence();
          replyOk(cb, { matched: true, ...match });
          return;
        } catch (err) {
          return replyErr(cb, err?.message || 'Could not start match.');
        }
      }
    }

    const updated = quickQueue.get(queueMode) || [];
    updated.push({ socketId: socket.id, name: cleanName, memberId, requestId, joinedAt: Date.now() });
    quickQueue.set(queueMode, updated);
    broadcastPresence();
    replyOk(cb, { queued: true, mode: queueMode, waitingCount: updated.length });
  });

  socket.on('queue:leave', (payload, cb) => {
    removeFromQuickQueue(socket.id, payload?.requestId);
    withdrawQuickMatch(payload?.requestId);
    broadcastPresence();
    replyOk(cb, { left: true });
  });

  socket.on('queue:claim', (payload, cb) => {
    if (socket.data.quickMatch?.requestId === payload?.requestId) delete socket.data.quickMatch;
    replyOk(cb);
  });

  socket.on('auction:bonusClue', (_payload, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.revealBonusClue(room, socket.id);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb);
  });

  socket.on('auction:nextLeftover', (_payload, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.advanceLeftoverStep(room, socket.id);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb);
  });

  socket.on('auction:pickTeamPlayer', ({ playerId, slotIndex } = {}, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.pickTeamAuctionPlayer(room, socket.id, playerId, slotIndex);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb);
  });

  socket.on('powerup:use', (payload = {}, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.usePowerUp(room, socket.id, payload);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb);
  });

  socket.on('roster:autoOptimize', ({ managerId, scope, rotationSize } = {}, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.autoOptimizeRoster(room, socket.id, managerId, scope, rotationSize);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb, res);
  });

  socket.on('cap:submit', (payload = {}, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.submitSalaryCapSquad(room, socket.id, payload);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb);
  });

  socket.on('cap:pickExclusive', (payload = {}, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.pickExclusiveSalaryCapPlayer(room, socket.id, payload);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb);
  });

  socket.on('deepcut:guess', ({ managerId, guess } = {}, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.submitDeepCutGuess(room, socket.id, managerId, guess);
    if (res.error) {
      if (typeof cb === 'function') cb({ ok: false, ...res });
      return;
    }
    replyOk(cb, res);
  });

  socket.on('deepcut:skip', ({ managerId } = {}, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.skipDeepCutRound(room, socket.id, managerId);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb);
  });

  socket.on('deepcut:next', (payload, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.advanceDeepCutRound(room, socket.id, false, payload?.roundIdx);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb);
  });

  socket.on('room:reaction', ({ emoji, senderName, cursor } = {}) => {
    const room = getActiveRoom();
    if (!room || !emoji) return;
    const policy = roomManager.getChatPolicy(room, socket.id);
    if (!policy.canReact) return;
    const now = Date.now();
    const last = reactionRateMap.get(socket.id) || 0;
    if (now - last < 750) return;
    const allowed = ['🔥', '💀', '😂', '💸', '🧱', '👑'];
    if (!allowed.includes(emoji)) return;
    reactionRateMap.set(socket.id, now);

    const mgr = room.managers.find((m) => m.socketId === socket.id && !m.isBot);
    const spec = !mgr ? (room.spectators || []).find((s) => s.socketId === socket.id) : null;
    const authName = (mgr?.name || spec?.name || String(senderName || '')).slice(0, 18);

    let rxCursor = null;
    if (room.phase === 'showdown') {
      const serverCursor = roomManager.getServerShowdownCursor(room);
      const rawNorm = normalizeShowdownCursor(cursor, room.matchId);
      if (rawNorm) {
        rxCursor =
          serverCursor && serverCursor.stage !== 'final'
            ? clampShowdownCursor(rawNorm, serverCursor)
            : rawNorm;
      } else {
        rxCursor = roomManager.getEffectiveViewerCursor(room, socket.id);
      }
      if (rxCursor) {
        room.viewerCursors ??= new Map();
        room.viewerCursors.set(socket.id, rxCursor);
      }
    }

    const rxPayload = {
      id: `rx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      emoji,
      senderName: authName,
      isSpectator: Boolean(spec),
      phase: room.phase,
      matchId: room.matchId ?? null,
      cursor: rxCursor,
      x: Math.round(10 + Math.random() * 78),
    };

    const socketsInRoom = io.sockets.adapter.rooms.get(room.code);
    if (!socketsInRoom) return;
    for (const sid of socketsInRoom) {
      const targetSocket = io.sockets.sockets.get(sid);
      if (!targetSocket) continue;
      if (sid === socket.id || room.phase !== 'showdown' || !rxCursor) {
        targetSocket.emit('room:reaction', rxPayload);
        continue;
      }
      const vCursor = roomManager.getEffectiveViewerCursor(room, sid);
      const vis = classifySpoilerVisibility(rxCursor, vCursor, room.matchId);
      if (vis === 'visible') {
        targetSocket.emit('room:reaction', rxPayload);
      } else {
        // Hold both same-game ahead-by-play and later-game reactions until viewer catches up
        roomManager.queueHeldReaction(room, sid, rxPayload);
      }
    }
  });

  socket.on('room:chat', ({ text, cursor } = {}, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const now = Date.now();
    const last = chatRateMap.get(socket.id) || 0;
    if (now - last < 800) return replyErr(cb, 'Slow down a beat before sending another message.');
    const mgr = room.managers.find((m) => m.socketId === socket.id && !m.isBot);
    const spec = !mgr ? (room.spectators || []).find((s) => s.socketId === socket.id) : null;
    const senderName = mgr?.name || spec?.name || 'Guest';
    const res = roomManager.addChat(room, senderName, text, {
      senderSocketId: socket.id,
      senderManagerId: mgr?.id || null,
      isSpectator: Boolean(spec),
      isBot: false,
      cursor,
    });
    if (res?.error) return replyErr(cb, res.error);
    if (!res?.message) return replyErr(cb, 'Enter a message first.');
    chatRateMap.set(socket.id, now);
    roomManager.emit(room);
    replyOk(cb, {
      message: res.message,
      hiddenFromLaterViewers: Boolean(res.hiddenFromLaterViewers),
    });
  });

  socket.on('showdown:cursor', (cursor) => {
    const room = getActiveRoom();
    if (!room || room.phase !== 'showdown') return;
    const res = roomManager.updateViewerCursor(room, socket.id, cursor);
    if (res.unlockedChat) {
      socket.emit('room:state', withPublicMeta(roomManager.getPublicRoomState(room, socket.id)));
    }
    if (res.unlockedReactions.length > 0) {
      for (const rx of res.unlockedReactions) {
        socket.emit('room:reaction', rx);
      }
    }
  });

  socket.on('auction:sealedBid', ({ managerId, amount, slotIndex } = {}, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.submitSealedBid(room, socket.id, managerId, amount, slotIndex);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb, { amount: res.amount });
  });

  socket.on('host:putCustomPlayer', (payload = {}, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.putCustomPlayerOnBlock(room, socket.id, payload);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb);
  });

  socket.on('snake:spinWheel', ({ managerId } = {}, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.spinTeamWheel(room, socket.id, managerId);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb, { team: res.team });
  });

  socket.on('snake:pickPlayer', ({ playerId, slotIndex } = {}, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.pickSnakePlayer(room, socket.id, playerId, slotIndex);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb);
  });

  socket.on('snake:wildcard', (_payload, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.useSnakeWildcard(room, socket.id);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb);
  });

  socket.on('roster:swap', ({ managerId, idxA, idxB } = {}, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.swapRosterSlots(room, socket.id, managerId, idxA, idxB);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb);
  });

  socket.on('reveal:next', (_payload, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.revealNextPick(room, socket.id);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb, res);
  });

  socket.on('reveal:all', (_payload, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.revealAllPicks(room, socket.id);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb);
  });

  socket.on('showdown:simulate', ({ seriesLength } = {}, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.runSimulation(room, seriesLength, socket.id);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb);
  });

  socket.on('showdown:skip', (payload, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const result = roomManager.voteShowdownSkip(room, socket.id, payload || {});
    if (result.error) return replyErr(cb, result.error);
    replyOk(cb);
  });

  socket.on('season:continue', (payload, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const result = roomManager.voteSeasonContinue(room, socket.id, payload || {});
    if (result.error) return replyErr(cb, result.error);
    replyOk(cb);
  });

  socket.on('league:retry', (payload, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const result = roomManager.retryLeague(room, socket.id, payload?.matchId);
    if (result.error) return replyErr(cb, result.error);
    replyOk(cb);
  });

  socket.on('showdown:vote', ({ managerId } = {}, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.castVote(room, socket.id, managerId);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb);
  });

  socket.on('room:rematch', (_payload, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.rematch(room, socket.id);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb);
  });

  socket.on('room:instantRematch', (payload, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.instantRematch(room, socket.id, { accept: payload?.accept !== false, matchId: payload?.matchId });
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb, { waiting: Boolean(res.waiting) });
  });

  socket.on('disconnect', () => {
    socketRoomMap.delete(socket.id);
    reactionRateMap.delete(socket.id);
    chatRateMap.delete(socket.id);
    removeFromQuickQueue(socket.id);
    roomManager.handleDisconnect(socket.id);
    broadcastPresence();
  });
});

const PORT = Number(process.env.PORT || 3001);

function startPublicTunnel(port) {
  try {
    const child = spawn(
      'ssh',
      [
        '-T',
        '-o', 'StrictHostKeyChecking=no',
        '-o', 'ServerAliveInterval=30',
        '-o', 'ExitOnForwardFailure=yes',
        '-R', `80:127.0.0.1:${port}`,
        'nokey@localhost.run',
      ],
      { stdio: ['ignore', 'pipe', 'pipe'] }
    );
    activeTunnel = child;

    const handleOutput = (chunk) => {
      const text = String(chunk || '');
      const match = text.match(/https:\/\/[a-zA-Z0-9.-]+\.lhr\.life/);
      if (match && match[0] !== activePublicUrl) {
        activePublicUrl = match[0];
        console.log(`\n================================================`);
        console.log(`PUBLIC INTERNET URL: ${activePublicUrl}`);
        console.log(`Share this link with friends anywhere to play!`);
        console.log(`================================================\n`);
        for (const room of roomManager.rooms.values()) {
          roomManager.emit(room);
        }
      }
    };

    child.stdout.on('data', handleOutput);
    child.stderr.on('data', handleOutput);

    child.on('error', (err) => {
      console.error('SSH tunnel error:', err?.message || err);
    });

    child.on('exit', (code) => {
      if (code && code !== 0) {
        console.warn(`localhost.run tunnel exited with code ${code}`);
      }
      activeTunnel = null;
    });
  } catch (err) {
    console.error('Failed to start localhost.run tunnel:', err?.message || err);
  }
}

function shutdown() {
  if (activeTunnel) {
    try { activeTunnel.kill(); } catch {}
    activeTunnel = null;
  }
  leaderboardStore.close().catch(() => {});
  httpServer.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

function startServer() {
  // Bind HTTP port immediately so Cloud Run startup probes, HTML, and static assets never block on DB cold starts.
  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(
      `HoopDuel server running on http://0.0.0.0:${PORT} (${PLAYERS.length} players loaded, leaderboard=${leaderboardStore.storageMode})`
    );
    if (SHARE_MODE) {
      startPublicTunnel(PORT);
    }
  });

  leaderboardStore.init().then((mode) => {
    if (mode === 'degraded') {
      const retry = setInterval(async () => {
        const nextMode = await leaderboardStore.init();
        if (nextMode !== 'degraded') clearInterval(retry);
      }, 30_000);
      retry.unref();
    }
  }).catch((err) => {
    console.warn('LeaderboardStore init error:', err?.message || err);
  });
}

startServer();
