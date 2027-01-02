import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FONTS_DIR = path.join(__dirname, 'assets', 'fonts');

const MAX_CACHE_BYTES = 14 * 1024 * 1024; // strictly under 15 MB
const CACHE_TTL_MS = 5 * 60 * 1000;

let cachedFonts = null;
function loadFonts() {
  if (cachedFonts) return cachedFonts;
  cachedFonts = [
    {
      name: 'Barlow Condensed',
      data: fs.readFileSync(path.join(FONTS_DIR, 'barlow-condensed-700.woff')),
      weight: 700,
      style: 'normal',
    },
    {
      name: 'Inter',
      data: fs.readFileSync(path.join(FONTS_DIR, 'inter-400.woff')),
      weight: 400,
      style: 'normal',
    },
    {
      name: 'Inter',
      data: fs.readFileSync(path.join(FONTS_DIR, 'inter-600.woff')),
      weight: 600,
      style: 'normal',
    },
    {
      name: 'IBM Plex Mono',
      data: fs.readFileSync(path.join(FONTS_DIR, 'ibm-plex-mono-600.woff')),
      weight: 600,
      style: 'normal',
    },
  ];
  return cachedFonts;
}

class OgPngCache {
  constructor(maxBytes = MAX_CACHE_BYTES, ttlMs = CACHE_TTL_MS) {
    this.maxBytes = maxBytes;
    this.ttlMs = ttlMs;
    this.map = new Map(); // key -> { buf, bytes, expiresAt }
    this.totalBytes = 0;
    this.hits = 0;
    this.misses = 0;
  }

  get(key) {
    const entry = this.map.get(key);
    if (!entry) {
      this.misses += 1;
      return null;
    }
    if (entry.expiresAt <= Date.now()) {
      this.map.delete(key);
      this.totalBytes -= entry.bytes;
      this.misses += 1;
      return null;
    }
    // refresh LRU order
    this.map.delete(key);
    this.map.set(key, entry);
    this.hits += 1;
    return entry.buf;
  }

  set(key, buf) {
    const bytes = buf.byteLength;
    if (bytes > this.maxBytes) return;
    if (this.map.has(key)) {
      const prev = this.map.get(key);
      this.totalBytes -= prev.bytes;
      this.map.delete(key);
    }
    while (this.totalBytes + bytes > this.maxBytes && this.map.size > 0) {
      const oldestKey = this.map.keys().next().value;
      const oldest = this.map.get(oldestKey);
      this.map.delete(oldestKey);
      this.totalBytes -= oldest.bytes;
    }
    this.map.set(key, { buf, bytes, expiresAt: Date.now() + this.ttlMs });
    this.totalBytes += bytes;
  }

  stats() {
    return {
      entries: this.map.size,
      bytes: this.totalBytes,
      maxBytes: this.maxBytes,
      hits: this.hits,
      misses: this.misses,
    };
  }
}

export const ogPngCache = new OgPngCache();

export function getOgCacheStats() {
  return ogPngCache.stats();
}

const el = (type, style, children = null, extra = {}) => ({
  type,
  props: {
    style,
    ...extra,
    ...(children !== null ? { children } : {}),
  },
});

const C = {
  bg: '#090D16',
  card: '#111827',
  panel: '#182234',
  border: 'rgba(255, 244, 228, 0.14)',
  text: '#F5F1EA',
  muted: '#B8B0A4',
  dim: '#8993A4',
  orange: '#FF5A1F',
  gold: '#E5B54F',
  mint: '#2EE59D',
  red: '#FF3B5C',
  blue: '#3B82F6',
};

function frameShell({ badge = 'HOOPDUEL', badgeColor = C.gold, body, footerLeft = '5,200+ PLAYERS', footerRight = 'hoopduel.app', accentColor = C.orange }) {
  return el(
    'div',
    {
      display: 'flex',
      width: '1200px',
      height: '630px',
      backgroundColor: C.bg,
      padding: '36px',
      boxSizing: 'border-box',
      fontFamily: 'Inter',
      color: C.text,
    },
    [
      el(
        'div',
        {
          display: 'flex',
          flexDirection: 'column',
          width: '100%',
          height: '100%',
          backgroundColor: C.card,
          border: `2px solid ${C.border}`,
          borderRadius: '18px',
          overflow: 'hidden',
        },
        [
          // Accent bar
          el('div', { display: 'flex', width: '100%', height: '8px', flexShrink: 0, backgroundColor: accentColor }),
          // Header
          el(
            'div',
            {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexShrink: 0,
              padding: '28px 46px 20px 46px',
              borderBottom: `1px solid ${C.border}`,
            },
            [
              el('div', { display: 'flex', alignItems: 'center', gap: '16px' }, [
                el(
                  'div',
                  {
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: '48px',
                    height: '48px',
                    borderRadius: '10px',
                    backgroundColor: C.orange,
                    fontFamily: 'Barlow Condensed',
                    fontSize: '30px',
                    fontWeight: 700,
                    color: '#FFFFFF',
                  },
                  'HD'
                ),
                el(
                  'div',
                  {
                    display: 'flex',
                    fontFamily: 'Barlow Condensed',
                    fontSize: '42px',
                    fontWeight: 700,
                    letterSpacing: '0.02em',
                    color: C.text,
                  },
                  'HOOPDUEL'
                ),
              ]),
              el(
                'div',
                {
                  display: 'flex',
                  padding: '8px 18px',
                  borderRadius: '999px',
                  backgroundColor: C.panel,
                  border: `1.5px solid ${badgeColor}`,
                  fontFamily: 'IBM Plex Mono',
                  fontSize: '18px',
                  fontWeight: 600,
                  color: badgeColor,
                  letterSpacing: '0.06em',
                },
                String(badge).slice(0, 34)
              ),
            ]
          ),
          // Main body
          el(
            'div',
            {
              display: 'flex',
              flexDirection: 'column',
              flex: 1,
              justifyContent: 'center',
              padding: '20px 46px',
            },
            body
          ),
          // Footer
          el(
            'div',
            {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexShrink: 0,
              padding: '20px 46px 26px 46px',
              borderTop: `1px solid ${C.border}`,
              fontFamily: 'IBM Plex Mono',
              fontSize: '18px',
              fontWeight: 600,
            },
            [
              el('div', { display: 'flex', color: C.orange }, String(footerLeft).slice(0, 38)),
              el('div', { display: 'flex', color: C.dim }, String(footerRight).slice(0, 34)),
            ]
          ),
        ]
      ),
    ]
  );
}

function statTile(label, value, valueColor = C.text) {
  return el(
    'div',
    {
      display: 'flex',
      flexDirection: 'column',
      flex: 1,
      backgroundColor: C.bg,
      border: `1.5px solid ${C.border}`,
      borderRadius: '12px',
      padding: '20px 24px',
      gap: '8px',
    },
    [
      el('div', { display: 'flex', fontFamily: 'IBM Plex Mono', fontSize: '15px', fontWeight: 600, color: C.dim, letterSpacing: '0.06em' }, String(label)),
      el('div', { display: 'flex', fontFamily: 'Barlow Condensed', fontSize: '54px', fontWeight: 700, color: valueColor, lineHeight: 1.02 }, String(value)),
    ]
  );
}

async function renderCardPng(cacheKey, elementTree) {
  const hit = ogPngCache.get(cacheKey);
  if (hit) return hit;
  const fonts = loadFonts();
  const svg = await satori(elementTree, { width: 1200, height: 630, fonts });
  const resvg = new Resvg(svg, { fitTo: { mode: 'width', value: 1200 } });
  const pngBuffer = Buffer.from(resvg.render().asPng());
  ogPngCache.set(cacheKey, pngBuffer);
  return pngBuffer;
}

export async function renderDefaultOgPng({ view = '', roomCode = '', hostName = null, dailyNumber = 1 } = {}) {
  const v = String(view || '').toLowerCase();
  const rc = String(roomCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  const cleanHost = hostName ? String(hostName).replace(/\s+/g, ' ').trim().slice(0, 20) : '';
  const cacheKey = `default:${v}:${rc}:${cleanHost}:${dailyNumber}`;

  let badge = `DAILY #${dailyNumber}`;
  let badgeColor = C.gold;
  let accentColor = C.orange;
  let title = 'THE $20 NBA DRAFT';
  let subtitle = 'Outbid friends or CPU across 8 live draft formats, play Final 24, or build a $15 Dynasty.';
  let footerLeft = '8 LIVE FORMATS · 2 DAILIES';
  let footerRight = 'PLAY FREE AT HOOPDUEL.APP';
  let pills = ['Open Auction', 'Final 24', '$15 Dynasty'];

  if (rc) {
    badge = `ROOM ${rc}`;
    badgeColor = C.blue;
    accentColor = C.blue;
    title = cleanHost ? `JOIN ${cleanHost.toUpperCase()}'S DRAFT` : `JOIN DRAFT ROOM ${rc}`;
    subtitle = 'Live NBA auction draft & simulated Best-of-7 playoff bracket. Tap to enter the lobby.';
    footerLeft = 'ONLINE MULTIPLAYER';
    pills = ['$20 Cap', '362 Legends', 'Best-of-7 Sim'];
  } else if (v === 'final-24' || v === 'final24' || v === 'shotclock' || v === 'deep-cut') {
    badge = `DAILY #${dailyNumber} · 24.0S`;
    badgeColor = C.red;
    accentColor = C.red;
    title = 'FINAL 24';
    subtitle = 'Down 2 with 24.0 seconds left. Name 3 players to join 2 locked teammates and run the final play.';
    footerLeft = '100 SIMULATIONS · 3 TRIES';
    footerRight = 'hoopduel.app/final-24';
    pills = ['2 Locked + Name 3', '5v5 Half-Court Sim', 'Daily + Free Play'];
  } else if (v === 'daily' || v === 'dynasty' || v === '15-dollar-dynasty') {
    badge = `DAILY #${dailyNumber} · $15 CAP`;
    badgeColor = C.gold;
    accentColor = C.gold;
    title = '$15 DYNASTY';
    subtitle = 'Build a G/G/F/F/FLEX starting five under $15 with hidden ratings and chase championship rings.';
    footerLeft = 'TWO-ACT PLAYOFF RUN';
    footerRight = 'hoopduel.app/15-dollar-dynasty';
    pills = ['Hidden OVRs', 'Mid-Series Coaching', 'Permanent Rafters'];
  }

  const titleFontSize = title.length > 32 ? '48px' : title.length > 28 ? '64px' : title.length > 20 ? '72px' : '92px';
  const tree = frameShell({
    badge,
    badgeColor,
    accentColor,
    footerLeft,
    footerRight,
    body: [
      el(
        'div',
        {
          display: 'flex',
          fontFamily: 'Barlow Condensed',
          fontSize: titleFontSize,
          fontWeight: 700,
          lineHeight: 1.02,
          color: C.text,
          marginBottom: '18px',
          letterSpacing: '0.015em',
        },
        title
      ),
      el(
        'div',
        {
          display: 'flex',
          fontSize: '28px',
          lineHeight: 1.38,
          color: C.muted,
          maxWidth: '940px',
          marginBottom: '34px',
        },
        subtitle
      ),
      el(
        'div',
        { display: 'flex', gap: '14px' },
        pills.map((label) =>
          el(
            'div',
            {
              display: 'flex',
              padding: '10px 20px',
              borderRadius: '10px',
              backgroundColor: C.bg,
              border: `1px solid ${C.border}`,
              fontFamily: 'IBM Plex Mono',
              fontSize: '18px',
              fontWeight: 600,
              color: C.text,
            },
            label
          )
        )
      ),
    ],
  });

  return renderCardPng(cacheKey, tree);
}

// STRICTLY SPOILER-FREE: accepts summary only, NEVER player names, lineups, or play calls.
export async function renderCompareOgPng({ token = '', mode = 'final24', challengeNumber = 1, senderName = 'Hooper', senderHandle = null, summary = null } = {}) {
  const isDynasty = mode === 'dynasty';
  const safeTok = String(token || '').slice(0, 32);
  const scoreKey = isDynasty ? `${summary?.rings ?? 0}:${summary?.totalWins ?? 0}-${summary?.totalLosses ?? 0}` : `${summary?.score ?? 0}`;
  const cacheKey = `compare:${safeTok}:${mode}:${challengeNumber}:${scoreKey}`;

  const who = senderHandle ? `@${senderHandle}` : String(senderName || 'Hooper').slice(0, 24);
  const headline = isDynasty
    ? `${Number(summary?.rings || 0)} ${Number(summary?.rings || 0) === 1 ? 'RING' : 'RINGS'}`
    : `${Number(summary?.score || 0).toFixed(1)} PTS`;
  const subStats = isDynasty
    ? [
        statTile('RECORD', `${summary?.totalWins ?? 0}–${summary?.totalLosses ?? 0}`, C.gold),
        statTile('STAGE', String(summary?.stageLabel || `R${summary?.round || 1}`).toUpperCase().slice(0, 12), C.text),
      ]
    : [
        statTile('WIN CHANCE', `${Math.round(Number(summary?.winProb || 0))}%`, Number(summary?.winProb || 0) >= 70 ? C.mint : C.text),
        statTile('UNDERDOG', `${summary?.multiplierDisplay || '1.00'}×`, C.gold),
      ];

  const tree = frameShell({
    badge: isDynasty ? `$15 DYNASTY #${challengeNumber}` : `FINAL 24 #${challengeNumber}`,
    badgeColor: isDynasty ? C.gold : C.red,
    accentColor: isDynasty ? C.gold : C.red,
    footerLeft: 'SPOILER-FREE COMPARE',
    footerRight: 'FINISH TO UNLOCK PICKS',
    body: [
      el(
        'div',
        {
          display: 'flex',
          fontFamily: 'IBM Plex Mono',
          fontSize: '20px',
          fontWeight: 600,
          color: C.muted,
          marginBottom: '12px',
          letterSpacing: '0.04em',
        },
        `${who} CHALLENGED YOU`
      ),
      el(
        'div',
        {
          display: 'flex',
          fontFamily: 'Barlow Condensed',
          fontSize: '96px',
          fontWeight: 700,
          lineHeight: 1.0,
          color: isDynasty ? C.gold : C.text,
          marginBottom: '28px',
        },
        headline
      ),
      el('div', { display: 'flex', gap: '20px', width: '100%' }, subStats),
      el(
        'div',
        {
          display: 'flex',
          fontSize: '22px',
          color: C.dim,
          marginTop: '22px',
        },
        'Picks stay hidden until you finish today’s game.'
      ),
    ],
  });

  return renderCardPng(cacheKey, tree);
}

// Public link preview: names the sender and the rules, never the picks.
export async function renderChallengeOgPng({ id = '', senderName = 'Hooper', settings = {} } = {}) {
  const who = String(senderName).toUpperCase().slice(0, 20);
  const titleSize = who.length <= 10 ? '92px' : who.length <= 16 ? '64px' : '48px';
  const series = settings.seriesLength === 1 ? '1 GAME' : `BEST OF ${settings.seriesLength || 7}`;
  const tree = frameShell({
    badge: 'DRAFT CHALLENGE',
    badgeColor: C.gold,
    accentColor: C.gold,
    footerLeft: 'BEAT MY DRAFT',
    footerRight: 'PLAY FREE IN BROWSER',
    body: [
      el('div', { display: 'flex', fontFamily: 'Barlow Condensed', fontSize: titleSize, fontWeight: 700, lineHeight: 1.0, color: C.text, marginBottom: '28px' },
        `BEAT ${who}'S DRAFT`),
      el('div', { display: 'flex', gap: '20px', width: '100%' }, [
        statTile('BUDGET', `$${settings.startingBudget}`, C.gold),
        statTile('ROSTER', `${settings.rosterSize} PLAYERS`, C.text),
        statTile('SERIES', series, C.text),
      ]),
      el('div', { display: 'flex', fontSize: '22px', color: C.dim, marginTop: '22px' },
        'Draft from the same board, then play your team against theirs.'),
    ],
  });
  return renderCardPng(`challenge:${id}`, tree);
}

export async function renderMatchOgPng({ id = '', recap = null } = {}) {
  const safeId = String(id || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16);
  const p = recap?.payload;
  const cacheKey = `match:${safeId}:${p?.series?.seriesScore || ''}`;

  const hasSeries = Boolean(p?.series);
  const teamA = p?.series?.teamA?.name || 'Team A';
  const teamB = p?.series?.teamB?.name || 'Team B';
  const score = p?.series?.seriesScore || '';
  const champion = p?.championName || p?.series?.winnerName || teamA;

  const tree = frameShell({
    badge: hasSeries ? String(p.series.formatLabel || 'FINALS RECAP').toUpperCase() : 'MATCH RECAP',
    badgeColor: C.gold,
    accentColor: C.orange,
    footerLeft: safeId ? `MATCH #${safeId}` : 'BOX SCORE RECAP',
    footerRight: 'VOTE WHO DRAFTED BETTER',
    body: hasSeries
      ? [
          el(
            'div',
            {
              display: 'flex',
              fontFamily: 'IBM Plex Mono',
              fontSize: '20px',
              fontWeight: 600,
              color: C.mint,
              marginBottom: '14px',
            },
            `CHAMPION · ${String(champion).toUpperCase().slice(0, 28)}`
          ),
          el(
            'div',
            {
              display: 'flex',
              fontFamily: 'Barlow Condensed',
              fontSize: '78px',
              fontWeight: 700,
              lineHeight: 1.04,
              color: C.text,
              marginBottom: '20px',
            },
            `${teamA} vs ${teamB}`.slice(0, 38)
          ),
          el('div', { display: 'flex', gap: '20px', width: '100%' }, [
            statTile('SERIES SCORE', score || 'FINAL', C.gold),
            statTile('FINALS MVP', p?.mvp?.name ? String(p.mvp.name).slice(0, 20) : '—', C.text),
          ]),
        ]
      : [
          el('div', { display: 'flex', fontFamily: 'Barlow Condensed', fontSize: '84px', fontWeight: 700, color: C.text, marginBottom: '16px' }, 'MATCH RECAP'),
          el('div', { display: 'flex', fontSize: '28px', color: C.muted }, 'Full squads, box scores, and community voting on HoopDuel.'),
        ],
  });

  return renderCardPng(cacheKey, tree);
}

export async function renderGmOgPng({ gm = null } = {}) {
  if (!gm?.profile?.handle) {
    return renderDefaultOgPng({ view: '', roomCode: '', dailyNumber: 1 });
  }
  const { profile, stats, streak } = gm;
  const cacheKey = `gm:${profile.handle.toLowerCase()}:${stats?.dynasty?.totalRings ?? 0}:${stats?.final24?.bestScore ?? 0}:${stats?.liveDrafts?.titles ?? 0}:${streak?.currentStreak ?? 0}`;
  const jerseyColor = profile.jerseyConfig?.color || C.orange;
  const jerseyNum = profile.jerseyConfig?.number || '';

  const tree = frameShell({
    badge: `@${profile.handle}`,
    badgeColor: C.gold,
    accentColor: jerseyColor,
    footerLeft: `${streak?.currentStreak ?? 0}-DAY STREAK · ${gm.rafters?.all?.length ?? 0} BANNERS`,
    footerRight: `hoopduel.app/gm/${profile.handle}`,
    body: [
      el('div', { display: 'flex', alignItems: 'center', gap: '24px', marginBottom: '30px' }, [
        el(
          'div',
          {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '92px',
            height: '92px',
            borderRadius: '18px',
            backgroundColor: jerseyColor,
            border: `2px solid ${C.border}`,
            fontFamily: 'Barlow Condensed',
            fontSize: jerseyNum ? '48px' : '40px',
            fontWeight: 700,
            color: '#FFFFFF',
          },
          jerseyNum || String(profile.displayName || 'H').slice(0, 2).toUpperCase()
        ),
        el('div', { display: 'flex', flexDirection: 'column', gap: '4px' }, [
          el('div', { display: 'flex', fontFamily: 'Barlow Condensed', fontSize: '68px', fontWeight: 700, lineHeight: 1.0, color: C.text }, String(profile.displayName || 'Hooper').slice(0, 26)),
          el('div', { display: 'flex', fontFamily: 'IBM Plex Mono', fontSize: '22px', fontWeight: 600, color: C.gold }, `GM RESUME · @${profile.handle}`),
        ]),
      ]),
      el('div', { display: 'flex', gap: '18px', width: '100%' }, [
        statTile('FINAL 24 BEST', `${Number(stats?.final24?.bestScore || 0).toFixed(1)}`, C.red),
        statTile('DYNASTY RINGS', `${Number(stats?.dynasty?.totalRings || 0)}`, C.gold),
        statTile('DRAFT TITLES', `${Number(stats?.liveDrafts?.titles || 0)}`, C.mint),
      ]),
    ],
  });

  return renderCardPng(cacheKey, tree);
}
