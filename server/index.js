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

function getPresenceSnapshot() {
  pruneQuickQueue();
  return {
    online: io.sockets.sockets.size,
    inRooms: socketRoomMap.size,
    queue: {
      'open-auction': (quickQueue.get('open-auction') || []).length,
      'blind-clue': (quickQueue.get('blind-clue') || []).length,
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
  const presence = getPresenceSnapshot();
  res.json({
    ok: true,
    players: PLAYERS.length,
    teams: NBA_TEAMS.length,
    rooms: roomManager.rooms.size,
    online: presence.online,
    queue: presence.queue,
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

function buildOgPosterSvg({ badge = 'HOOPDUEL', title = 'Basketball Drafts & Daily Trivia', subtitle = 'Live auctions, Shotclock, and $15 Endless Dynasty.', footerLeft = '5,200+ PLAYERS', footerRight = 'PLAY FREE IN BROWSER' } = {}) {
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
  } else if (view === 'shotclock' || view === 'deep-cut') {
    opts = {
      badge: 'DAILY TRIVIA',
      title: 'SHOTCLOCK',
      subtitle: '7 trivia prompts across NBA history. No autocomplete.',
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
  const contactEmail = process.env.CONTACT_EMAIL ? String(process.env.CONTACT_EMAIL).trim() : undefined;
  return {
    adsenseClient: adsense?.client || undefined,
    adSlots,
    contactEmail,
  };
}

function buildNoscriptHtml({ heading, lead, bodyParagraphs = [] }) {
  const safeHeading = escapeHtml(heading);
  const safeLead = escapeHtml(lead);
  const paragraphs = bodyParagraphs
    .map((p) => `<p>${escapeHtml(p)}</p>`)
    .join('\n        ');
  return `<noscript>
      <div style="max-width:760px;margin:2rem auto;padding:1.5rem;font-family:sans-serif;line-height:1.55;color:#0E0E0E;border:2px solid #0E0E0E;background:#FAF7F0;">
        <h1>${safeHeading}</h1>
        <p>${safeLead}</p>
        ${paragraphs}
        <nav aria-label="Site links" style="margin-top:1.25rem;display:flex;flex-wrap:wrap;gap:0.75rem;">
          <a href="/">Play HoopDuel</a>
          <a href="/shotclock">Shotclock</a>
          <a href="/daily">$15 Endless Dynasty</a>
          <a href="/how-to-play">How to Play</a>
          <a href="/about">About</a>
          <a href="/contact">Contact</a>
          <a href="/privacy">Privacy Policy</a>
          <a href="/terms">Terms of Use</a>
        </nav>
      </div>
    </noscript>`;
}

function injectMetaTags(
  html,
  { title, description, imageUrl, pageUrl, canonicalUrl, noscriptHtml, runtimeConfig, adsenseClient }
) {
  const safeTitle = escapeHtml(title);
  const safeDesc = escapeHtml(description);
  const safeImg = escapeHtml(imageUrl);
  const safeUrl = escapeHtml(pageUrl);
  const safeCanonical = escapeHtml(canonicalUrl || pageUrl);
  let out = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);
  out = out.replace(/<meta\s+name="description"[\s\S]*?\/>/i, `<meta name="description" content="${safeDesc}" />`);
  out = out.replace(/<meta\s+property="og:title"[\s\S]*?\/>/i, `<meta property="og:title" content="${safeTitle}" />`);
  out = out.replace(/<meta\s+property="og:description"[\s\S]*?\/>/i, `<meta property="og:description" content="${safeDesc}" />`);
  out = out.replace(/<meta\s+name="twitter:title"[\s\S]*?\/>/i, `<meta name="twitter:title" content="${safeTitle}" />`);
  out = out.replace(/<meta\s+name="twitter:description"[\s\S]*?\/>/i, `<meta name="twitter:description" content="${safeDesc}" />`);
  const safeConfigJson = JSON.stringify(runtimeConfig || {}).replace(/</g, '\\u003c');
  const headExtras = [
    `<link rel="canonical" href="${safeCanonical}" />`,
    `<meta property="og:image" content="${safeImg}" />`,
    `<meta property="og:url" content="${safeUrl}" />`,
    `<meta name="twitter:image" content="${safeImg}" />`,
    `<script>window.__HOOPDUEL_CONFIG__=${safeConfigJson};</script>`,
  ];
  if (adsenseClient) {
    const safeClient = escapeHtml(adsenseClient);
    headExtras.push(
      `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${safeClient}" crossorigin="anonymous"></script>`
    );
  }
  out = out.replace('</head>', `    ${headExtras.join('\n    ')}\n  </head>`);
  if (noscriptHtml) {
    out = out.replace('<div id="root"></div>', `<div id="root"></div>\n    ${noscriptHtml}`);
  }
  return out;
}

app.get('/robots.txt', (req, res) => {
  const origin = getSiteOrigin(req);
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.send(`User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${origin}/sitemap.xml\n`);
});

app.get('/sitemap.xml', (req, res) => {
  const origin = getSiteOrigin(req);
  const urls = [
    { path: '/', changefreq: 'daily', priority: '1.0' },
    { path: '/shotclock', changefreq: 'daily', priority: '0.9' },
    { path: '/daily', changefreq: 'daily', priority: '0.9' },
    { path: '/how-to-play', changefreq: 'weekly', priority: '0.8' },
    { path: '/about', changefreq: 'monthly', priority: '0.6' },
    { path: '/contact', changefreq: 'monthly', priority: '0.5' },
    { path: '/privacy', changefreq: 'monthly', priority: '0.4' },
    { path: '/terms', changefreq: 'monthly', priority: '0.4' },
  ];
  const body = urls
    .map(
      (u) =>
        `  <url>\n    <loc>${escapeHtml(origin + u.path)}</loc>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`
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
  app.use('/caricatures', express.static(path.join(DIST, 'caricatures'), { maxAge: '30d', immutable: true }));
  app.use(express.static(DIST, { index: false }));
  app.get('/{*splat}', async (req, res) => {
    try {
      const origin = getSiteOrigin(req);
      const pathname = req.path || '/';
      const pageUrl = `${origin}${req.originalUrl || pathname}`;
      const runtimeConfig = getRuntimePublicConfig();
      const canonicalUrl = `${origin}${pathname}`;
      let meta = {
        title: 'HoopDuel — Basketball Drafts & Daily Trivia',
        description: 'Live basketball auction drafts, Shotclock trivia, and $15 Endless Dynasty. Play solo or with friends in your browser.',
        imageUrl: `${origin}/api/og.svg`,
        pageUrl,
        canonicalUrl,
        runtimeConfig,
        adsenseClient: runtimeConfig.adsenseClient,
        noscriptHtml: buildNoscriptHtml({
          heading: 'HoopDuel — Live Basketball Drafts & Daily Trivia',
          lead: 'Play real-time multiplayer NBA auction drafts, Blind Clue drafts, Team Roulette, Shotclock trivia, and $15 Endless Dynasty right in your browser.',
          bodyParagraphs: [
            'Build 5- to 10-man rosters with archetype synergy, 240-minute rotations, closing fives, and simulated best-of-1, 3, 5, or 7 playoff series.',
            'Independent fan-built basketball game with original custom portraits and thousands of historical players for daily trivia.',
          ],
        }),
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
            ...meta,
            title: `${a} vs ${b}${score} — HoopDuel Match Recap`,
            description: `Champion: ${p.championName || p.series.winnerName || a} • ${p.formatLabel || 'Finals'} • Vote who drafted the better squad!`,
            imageUrl: `${origin}/api/og/match/${id}.svg`,
            noscriptHtml: buildNoscriptHtml({
              heading: `${a} vs ${b}${score} — Match Recap`,
              lead: `Champion: ${p.championName || p.series.winnerName || a}. Enable JavaScript to view full box scores and vote on who drafted better.`,
            }),
          };
        }
      } else if (pathname === '/shotclock' || pathname === '/deep-cut') {
        meta = {
          ...meta,
          title: 'Shotclock — Daily NBA Trivia | HoopDuel',
          description: '7 trivia prompts across NBA history. No autocomplete.',
          imageUrl: `${origin}/api/og.svg?view=shotclock`,
          noscriptHtml: buildNoscriptHtml({
            heading: 'Shotclock — Daily Basketball Trivia',
            lead: 'Answer 7 daily basketball prompts with no dropdown across NBA history. Obscure role players earn higher points and rarity odds.',
            bodyParagraphs: [
              'Rarity tiers: Star (10–39 pts), Solid (40–69 pts), Deep Cut (70–89 pts), and Mythic (90–100 pts).',
            ],
          }),
        };
      } else if (pathname === '/daily') {
        meta = {
          ...meta,
          title: '$15 Endless Dynasty — Daily NBA Cap Builder | HoopDuel',
          description: 'Build a PG–C squad under $15 and defend your title round by round.',
          imageUrl: `${origin}/api/og.svg?view=daily`,
          noscriptHtml: buildNoscriptHtml({
            heading: '$15 Endless Dynasty — Daily Salary Cap Challenge',
            lead: 'Draft a balanced PG–C starting five under a $15 budget, win playoff series, earn +$1 cap space per ring, and defend your dynasty.',
          }),
        };
      } else if (pathname === '/how-to-play') {
        meta = {
          ...meta,
          title: 'How to Play — Rules & Strategy Guide | HoopDuel',
          description: 'Complete rules and strategy guide for HoopDuel multiplayer auction drafts, synergy, 240-minute rotations, Shotclock trivia, and $15 Endless Dynasty.',
          noscriptHtml: buildNoscriptHtml({
            heading: 'How to Play HoopDuel',
            lead: 'Learn every multiplayer draft mode (Open Auction, Blind Clue, Mystery Stat Sheet, Sealed-Bid, Team Roulette, Salary Cap Board, Random Team Snake, and Shotclock Duel), plus roster synergy and minute management.',
            bodyParagraphs: [
              'Shotclock rewards obscure basketball knowledge across NBA history with no autocomplete. $15 Endless Dynasty challenges you to build a championship five under $15 and earn +$1 per ring.',
            ],
          }),
        };
      } else if (pathname === '/about') {
        meta = {
          ...meta,
          title: 'About HoopDuel — Independent Basketball Draft Game',
          description: 'Learn how HoopDuel works, our possession simulator, NBA trivia pool, and custom portrait art.',
          noscriptHtml: buildNoscriptHtml({
            heading: 'About HoopDuel',
            lead: 'HoopDuel is an independent fan-built basketball draft and trivia web game designed for fast group-chat debates with no accounts or downloads.',
            bodyParagraphs: [
              'Custom SVG basketball jerseys are displayed by default. HoopDuel is not affiliated with or endorsed by the NBA, NBPA, or any professional basketball franchise.',
            ],
          }),
        };
      } else if (pathname === '/contact') {
        meta = {
          ...meta,
          title: 'Contact HoopDuel — Feedback & Inquiries',
          description: 'Report bugs, request player stat corrections, or send partnership and advertising inquiries to HoopDuel.',
          noscriptHtml: buildNoscriptHtml({
            heading: 'Contact HoopDuel',
            lead: 'Report bugs, suggest player stat or nickname fixes, or reach out about partnerships via GitHub Issues or direct email.',
          }),
        };
      } else if (pathname === '/privacy') {
        meta = {
          ...meta,
          title: 'Privacy Policy | HoopDuel',
          description: 'HoopDuel privacy policy covering browser storage, leaderboard data, and third-party advertising cookies including Google AdSense.',
          noscriptHtml: buildNoscriptHtml({
            heading: 'Privacy Policy — HoopDuel',
            lead: 'HoopDuel requires no account or email to play. Preferences save locally, submitted daily scores persist in our leaderboard database, and third-party ad vendors including Google may use cookies when ads are enabled.',
          }),
        };
      } else if (pathname === '/terms') {
        meta = {
          ...meta,
          title: 'Terms of Use | HoopDuel',
          description: 'Terms of use and independent fan-made basketball game disclaimer for HoopDuel.',
          noscriptHtml: buildNoscriptHtml({
            heading: 'Terms of Use — HoopDuel',
            lead: 'Virtual budgets and simulations have no real-world monetary value. HoopDuel is an independent fan-built basketball game not affiliated with any league or players union.',
          }),
        };
      } else if (roomCode) {
        meta = {
          ...meta,
          title: `Join HoopDuel Draft Room ${roomCode}`,
          description: 'Live NBA auction draft & simulated playoff series — jump in now.',
          imageUrl: `${origin}/api/og.svg?room=${encodeURIComponent(roomCode)}`,
          noscriptHtml: buildNoscriptHtml({
            heading: `Join HoopDuel Draft Room ${roomCode}`,
            lead: 'Enable JavaScript to enter this live multiplayer basketball draft room.',
          }),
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
  socket.emit('presence:update', getPresenceSnapshot());
  broadcastPresence();

  socket.on('presence:get', (_payload, cb) => {
    replyOk(cb, getPresenceSnapshot());
  });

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
      broadcastPresence();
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
    broadcastPresence();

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
    broadcastPresence();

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
      broadcastPresence();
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
          broadcastPresence();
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
    broadcastPresence();
    replyOk(cb, { queued: true, mode: queueMode, waitingCount: updated.length });
  });

  socket.on('queue:leave', (_payload, cb) => {
    removeFromQuickQueue(socket.id);
    broadcastPresence();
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

async function startServer() {
  try {
    await leaderboardStore.init();
  } catch (err) {
    console.warn('LeaderboardStore init error:', err?.message || err);
  }
  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(
      `HoopDuel server running on http://0.0.0.0:${PORT} (${PLAYERS.length} players loaded, leaderboard=${leaderboardStore.storageMode})`
    );
    if (SHARE_MODE) {
      startPublicTunnel(PORT);
    }
  });
}

startServer();
