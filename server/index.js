import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import express from 'express';
import { Server } from 'socket.io';
import { PLAYERS, NBA_TEAMS } from '../shared/players.js';
import { RoomManager } from './roomManager.js';
import { LeaderboardStore, VALID_LEADERBOARD_MODES } from './leaderboardStore.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const SHARE_MODE = process.argv.includes('--share') || process.env.SHARE_TUNNEL === '1';

const app = express();
app.set('trust proxy', 1);
const smallJsonParser = express.json({ limit: '16kb' });
app.use((req, res, next) => {
  if (req.method === 'POST' && req.path === '/api/match') return next();
  return smallJsonParser(req, res, next);
});

// Lightweight in-memory rate limiters
const lbRateMap = new Map();
const reactionRateMap = new Map();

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
const quickQueue = new Map(); // mode -> [{ socketId, name, joinedAt }]

function pruneQuickQueue() {
  for (const [mode, list] of quickQueue.entries()) {
    const alive = list.filter((item) => io.sockets.sockets.has(item.socketId) && !socketRoomMap.has(item.socketId));
    if (alive.length === 0) quickQueue.delete(mode);
    else quickQueue.set(mode, alive);
  }
}

function removeFromQuickQueue(socketId) {
  for (const [mode, list] of quickQueue.entries()) {
    const filtered = list.filter((item) => item.socketId !== socketId);
    if (filtered.length === 0) quickQueue.delete(mode);
    else quickQueue.set(mode, filtered);
  }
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
      }
    }
  },
  {
    onLeagueRecord: (leagueCode, entries) => leaderboardStore.recordLeagueMatch(leagueCode, entries),
    onLeagueFetch: (leagueCode) => leaderboardStore.getLeagueStandings(leagueCode),
  }
);

function replyErr(cb, error) {
  if (typeof cb === 'function') cb({ ok: false, error });
}

function replyOk(cb, payload = {}) {
  if (typeof cb === 'function') cb({ ok: true, ...payload });
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    players: PLAYERS.length,
    teams: NBA_TEAMS.length,
    rooms: roomManager.rooms.size,
    leaderboardStorage: leaderboardStore.storageMode,
    publicUrl: activePublicUrl,
  });
});

app.get('/api/teams', (_req, res) => {
  res.json({ teams: NBA_TEAMS });
});

app.get('/api/league/:code', async (req, res) => {
  try {
    const code = String(req.params.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
    if (!code) return res.status(400).json({ ok: false, error: 'Invalid league code.' });
    const standings = await leaderboardStore.getLeagueStandings(code);
    res.json({ ok: true, leagueCode: code, standings });
  } catch (err) {
    console.error('GET /api/league error:', err?.message || err);
    res.status(500).json({ ok: false, error: 'League error.' });
  }
});

app.get('/api/leaderboard/:mode', async (req, res) => {
  try {
    const mode = String(req.params.mode || '').toLowerCase();
    if (!VALID_LEADERBOARD_MODES.has(mode)) {
      return res.status(400).json({ ok: false, error: 'Invalid leaderboard mode.' });
    }
    const board = await leaderboardStore.getBoard({
      mode,
      dateKey: req.query.dateKey,
      groupCode: req.query.group,
      clientId: req.query.clientId,
    });
    res.json({ ok: true, ...board });
  } catch (err) {
    console.error('GET /api/leaderboard error:', err?.message || err);
    res.status(500).json({ ok: false, error: 'Leaderboard error.' });
  }
});

app.post('/api/leaderboard/:mode', async (req, res) => {
  try {
    if (!checkLeaderboardRateLimit(req.ip)) {
      return res.status(429).json({ ok: false, error: 'Too many score submissions. Please wait a bit.' });
    }
    const mode = String(req.params.mode || '').toLowerCase();
    if (!VALID_LEADERBOARD_MODES.has(mode)) {
      return res.status(400).json({ ok: false, error: 'Invalid leaderboard mode.' });
    }
    const { dateKey, name, groupCode, score, tiebreaker, meta, clientId } = req.body || {};
    const result = await leaderboardStore.submit({
      mode,
      dateKey,
      name,
      groupCode,
      score,
      tiebreaker,
      meta,
      clientId,
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    console.error('POST /api/leaderboard error:', err?.message || err);
    res.status(500).json({ ok: false, error: 'Failed to submit score.' });
  }
});

app.post('/api/match', express.json({ limit: '128kb' }), async (req, res) => {
  try {
    if (!checkLeaderboardRateLimit(req.ip)) {
      return res.status(429).json({ ok: false, error: 'Too many requests. Please wait a bit.' });
    }
    const saved = await leaderboardStore.saveMatchRecap(req.body);
    if (!saved) {
      return res.status(400).json({ ok: false, error: 'Invalid match recap payload.' });
    }
    res.json({ ok: true, id: saved.id });
  } catch (err) {
    console.error('POST /api/match error:', err?.message || err);
    res.status(500).json({ ok: false, error: 'Failed to save match recap.' });
  }
});

app.get('/api/match/:id', async (req, res) => {
  try {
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

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildOgPosterSvg({ badge = 'HOOPDUEL', title = 'Basketball Drafts & Daily Trivia', subtitle = 'Live auctions, Deep Cut 7, and $15 Endless Dynasty.', footerLeft = '5,200+ PLAYERS', footerRight = 'PLAY FREE IN BROWSER' } = {}) {
  const b = escapeHtml(String(badge).slice(0, 32));
  const t = escapeHtml(String(title).slice(0, 44));
  const sub = escapeHtml(String(subtitle).slice(0, 82));
  const fl = escapeHtml(String(footerLeft).slice(0, 28));
  const fr = escapeHtml(String(footerRight).slice(0, 28));
  const titleFontSize = title.length > 30 ? 52 : title.length > 22 ? 60 : 70;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#F2EDE2"/>
  <rect x="44" y="44" width="1112" height="542" fill="#0E0E0E"/>
  <rect x="32" y="32" width="1112" height="542" fill="#FAF7F0" stroke="#0E0E0E" stroke-width="8"/>
  <rect x="32" y="32" width="1112" height="106" fill="#0E0E0E"/>
  <rect x="68" y="54" width="60" height="60" fill="#FF4D00" stroke="#FACC15" stroke-width="4"/>
  <circle cx="98" cy="84" r="20" fill="none" stroke="#0E0E0E" stroke-width="4"/>
  <path d="M78 84h40M98 64v40" stroke="#0E0E0E" stroke-width="3.5"/>
  <text x="148" y="101" font-family="Arial Black, Impact, sans-serif" font-size="48" font-weight="900" fill="#F2EDE2">HOOP<tspan fill="#FF4D00">DUEL</tspan></text>
  <rect x="860" y="60" width="248" height="48" fill="#FACC15"/>
  <text x="984" y="93" text-anchor="middle" font-family="Courier New, monospace" font-size="22" font-weight="700" fill="#0E0E0E">${b}</text>
  <text x="72" y="295" font-family="Arial Black, Impact, sans-serif" font-size="${titleFontSize}" font-weight="900" fill="#0E0E0E">${t}</text>
  <text x="72" y="366" font-family="Arial, sans-serif" font-size="30" font-weight="600" fill="#3F3F46">${sub}</text>
  <rect x="72" y="454" width="1032" height="4" fill="#0E0E0E"/>
  <text x="72" y="514" font-family="Courier New, monospace" font-size="24" font-weight="700" fill="#FF4D00">${fl}</text>
  <text x="1104" y="514" text-anchor="end" font-family="Courier New, monospace" font-size="24" font-weight="700" fill="#0E0E0E">${fr}</text>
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
  } else if (view === 'deep-cut') {
    opts = {
      badge: 'DAILY TRIVIA',
      title: 'DEEP CUT 7',
      subtitle: '7 open-recall prompts across 5,200+ NBA players. No autocomplete.',
      footerLeft: 'RARITY MULTIPLIER',
      footerRight: 'DAILY + ENDLESS',
    };
  } else if (view === 'daily') {
    opts = {
      badge: 'DAILY CHALLENGE',
      title: '$15 ENDLESS DYNASTY',
      subtitle: 'Build a PG-C lineup under $15 and defend your title round by round.',
      footerLeft: '+$1 PER RING',
      footerRight: 'DAILY + RANDOM',
    };
  }
  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.send(buildOgPosterSvg(opts));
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

function injectMetaTags(html, { title, description, imageUrl, pageUrl }) {
  const safeTitle = escapeHtml(title);
  const safeDesc = escapeHtml(description);
  const safeImg = escapeHtml(imageUrl);
  const safeUrl = escapeHtml(pageUrl);
  let out = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);
  out = out.replace(/<meta\s+name="description"[\s\S]*?\/>/i, `<meta name="description" content="${safeDesc}" />`);
  out = out.replace(/<meta\s+property="og:title"[\s\S]*?\/>/i, `<meta property="og:title" content="${safeTitle}" />`);
  out = out.replace(/<meta\s+property="og:description"[\s\S]*?\/>/i, `<meta property="og:description" content="${safeDesc}" />`);
  out = out.replace(/<meta\s+name="twitter:title"[\s\S]*?\/>/i, `<meta name="twitter:title" content="${safeTitle}" />`);
  out = out.replace(/<meta\s+name="twitter:description"[\s\S]*?\/>/i, `<meta name="twitter:description" content="${safeDesc}" />`);
  const extra = [
    `<meta property="og:image" content="${safeImg}" />`,
    `<meta property="og:url" content="${safeUrl}" />`,
    `<meta name="twitter:image" content="${safeImg}" />`,
  ].join('\n    ');
  return out.replace('</head>', `    ${extra}\n  </head>`);
}

// Serve production Vite build when available (with dynamic server-side Open Graph tags)
if (fs.existsSync(DIST)) {
  const indexHtmlPath = path.join(DIST, 'index.html');
  const cachedIndexHtml = fs.existsSync(indexHtmlPath) ? fs.readFileSync(indexHtmlPath, 'utf8') : '';
  app.use(express.static(DIST, { index: false }));
  app.get('/{*splat}', async (req, res) => {
    try {
      const origin = `${req.protocol}://${req.get('host')}`;
      const pathname = req.path || '/';
      const pageUrl = `${origin}${req.originalUrl || pathname}`;
      let meta = {
        title: 'HoopDuel — Basketball Drafts & Daily Trivia',
        description: 'Live basketball auction drafts, Deep Cut 7 trivia, and $15 Endless Dynasty. Play solo or with friends in your browser.',
        imageUrl: `${origin}/api/og.svg`,
        pageUrl,
      };
      const matchHit = pathname.match(/^\/match\/([A-Za-z0-9]+)$/);
      const roomCode = String(req.query.room || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
      if (matchHit) {
        const id = matchHit[1].toUpperCase();
        const recap = await leaderboardStore.getMatchRecap(id);
        const p = recap?.payload;
        if (p?.series) {
          const a = p.series.teamA?.name || 'Team A';
          const b = p.series.teamB?.name || 'Team B';
          const score = p.series.seriesScore ? ` (${p.series.seriesScore})` : '';
          meta = {
            title: `${a} vs ${b}${score} — HoopDuel Match Recap`,
            description: `Champion: ${p.championName || p.series.winnerName || a} • ${p.formatLabel || 'Finals'} • Vote who drafted the better squad!`,
            imageUrl: `${origin}/api/og/match/${id}.svg`,
            pageUrl,
          };
        }
      } else if (pathname === '/deep-cut') {
        meta = {
          title: 'Deep Cut 7 — Daily NBA Trivia | HoopDuel',
          description: '7 open-recall prompts across 5,200+ NBA players. No autocomplete.',
          imageUrl: `${origin}/api/og.svg?view=deep-cut`,
          pageUrl,
        };
      } else if (pathname === '/daily') {
        meta = {
          title: '$15 Endless Dynasty — Daily NBA Cap Builder | HoopDuel',
          description: 'Build a PG–C squad under $15 and defend your title round by round.',
          imageUrl: `${origin}/api/og.svg?view=daily`,
          pageUrl,
        };
      } else if (roomCode) {
        meta = {
          title: `Join HoopDuel Draft Room ${roomCode}`,
          description: 'Live NBA auction draft & simulated playoff series — jump in now.',
          imageUrl: `${origin}/api/og.svg?room=${encodeURIComponent(roomCode)}`,
          pageUrl,
        };
      }
      if (!cachedIndexHtml) return res.sendFile(indexHtmlPath);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.send(injectMetaTags(cachedIndexHtml, meta));
    } catch {
      res.sendFile(indexHtmlPath);
    }
  });
} else {
  app.get('/', (_req, res) => {
    res.send('HoopDuel backend is running. Build frontend with npm.cmd run build.');
  });
}

io.on('connection', (socket) => {
  function getActiveRoom() {
    const code = socketRoomMap.get(socket.id);
    return code ? roomManager.getRoom(code) : null;
  }

  socket.on('room:create', ({ hostName, playStyle, initialSettings } = {}, cb) => {
    const prev = socketRoomMap.get(socket.id);
    if (prev) {
      roomManager.leaveRoom(prev, socket.id);
      socket.leave(prev);
      socketRoomMap.delete(socket.id);
    }

    let room;
    try {
      room = roomManager.createRoom({
        hostSocketId: socket.id,
        hostName,
        playStyle,
        initialSettings,
      });
    } catch (err) {
      return replyErr(cb, err?.message || 'Could not create room.');
    }
    socket.join(room.code);
    socketRoomMap.set(socket.id, room.code);

    const state = withPublicMeta(roomManager.getPublicRoomState(room, socket.id));
    socket.emit('room:state', state);
    replyOk(cb, {
      code: room.code,
      state,
      clientToken: room.managers[0]?.clientToken || null,
    });
  });

  socket.on('room:join', ({ code, name, clientToken } = {}, cb) => {
    const result = roomManager.joinRoom({ code, socketId: socket.id, name, clientToken });
    if (result.error) return replyErr(cb, result.error);

    const prev = socketRoomMap.get(socket.id);
    if (prev && prev !== result.room.code) {
      roomManager.leaveRoom(prev, socket.id);
      socket.leave(prev);
    }

    socket.join(result.room.code);
    socketRoomMap.set(socket.id, result.room.code);

    const state = withPublicMeta(roomManager.getPublicRoomState(result.room, socket.id));
    socket.emit('room:state', state);
    replyOk(cb, {
      code: result.room.code,
      role: result.role,
      clientToken: result.manager?.clientToken || null,
      state,
    });
  });

  socket.on('room:leave', (_payload, cb) => {
    const prev = socketRoomMap.get(socket.id);
    if (prev) {
      roomManager.leaveRoom(prev, socket.id);
      socket.leave(prev);
      socketRoomMap.delete(socket.id);
    }
    replyOk(cb);
  });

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

  socket.on('team:setGameplan', (payload = {}, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.setGameplan(room, socket.id, payload);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb, res);
  });

  socket.on('queue:join', ({ name, mode } = {}, cb) => {
    pruneQuickQueue();
    removeFromQuickQueue(socket.id);
    if (socketRoomMap.has(socket.id)) {
      return replyErr(cb, 'Leave your current room before queueing.');
    }
    const queueMode = mode === 'blind-clue' ? 'blind-clue' : 'open-auction';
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
            playStyle: 'online',
            initialSettings: { mode: queueMode, rosterSize: 5, startingBudget: 20, shotClockSeconds: 18 },
          });
          const joinRes = roomManager.joinRoom({
            code: room.code,
            socketId: socket.id,
            name: cleanName,
          });
          oppSock.join(room.code);
          socket.join(room.code);
          socketRoomMap.set(opp.socketId, room.code);
          socketRoomMap.set(socket.id, room.code);
          roomManager.startDraft(room, opp.socketId);

          const oppState = withPublicMeta(roomManager.getPublicRoomState(room, opp.socketId));
          const myState = withPublicMeta(roomManager.getPublicRoomState(room, socket.id));
          oppSock.emit('queue:matched', {
            code: room.code,
            state: oppState,
            clientToken: room.managers[0]?.clientToken || null,
          });
          socket.emit('queue:matched', {
            code: room.code,
            state: myState,
            clientToken: joinRes.manager?.clientToken || null,
          });
          replyOk(cb, {
            matched: true,
            code: room.code,
            state: myState,
            clientToken: joinRes.manager?.clientToken || null,
          });
          return;
        } catch (err) {
          return replyErr(cb, err?.message || 'Could not start match.');
        }
      }
    }

    const updated = quickQueue.get(queueMode) || [];
    updated.push({ socketId: socket.id, name: cleanName, joinedAt: Date.now() });
    quickQueue.set(queueMode, updated);
    replyOk(cb, { queued: true, mode: queueMode, waitingCount: updated.length });
  });

  socket.on('queue:leave', (_payload, cb) => {
    removeFromQuickQueue(socket.id);
    replyOk(cb, { left: true });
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

  socket.on('roster:autoOptimize', ({ managerId, scope } = {}, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.autoOptimizeRoster(room, socket.id, managerId, scope);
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

  socket.on('deepcut:next', (_payload, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.advanceDeepCutRound(room, socket.id);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb);
  });

  socket.on('room:reaction', ({ emoji, senderName } = {}) => {
    const room = getActiveRoom();
    if (!room || !emoji) return;
    const now = Date.now();
    const last = reactionRateMap.get(socket.id) || 0;
    if (now - last < 750) return;
    reactionRateMap.set(socket.id, now);
    const allowed = ['🔥', '💀', '😂', '💸', '🧱', '👑'];
    if (!allowed.includes(emoji)) return;
    io.to(room.code).emit('room:reaction', {
      id: `rx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      emoji,
      senderName: String(senderName || '').slice(0, 18),
      x: Math.round(10 + Math.random() * 78),
    });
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

  socket.on('room:instantRematch', (_payload, cb) => {
    const room = getActiveRoom();
    if (!room) return replyErr(cb, 'Not in a room.');
    const res = roomManager.instantRematch(room, socket.id);
    if (res.error) return replyErr(cb, res.error);
    replyOk(cb);
  });

  socket.on('disconnect', () => {
    socketRoomMap.delete(socket.id);
    reactionRateMap.delete(socket.id);
    removeFromQuickQueue(socket.id);
    roomManager.handleDisconnect(socket.id);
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

async function startServer() {
  try {
    await leaderboardStore.init();
  } catch (err) {
    console.warn('LeaderboardStore init error:', err?.message || err);
  }
  httpServer.listen(PORT, () => {
    console.log(
      `HoopDuel server running on http://localhost:${PORT} (${PLAYERS.length} players loaded, leaderboard=${leaderboardStore.storageMode})`
    );
    if (SHARE_MODE) {
      startPublicTunnel(PORT);
    }
  });
}

startServer();
