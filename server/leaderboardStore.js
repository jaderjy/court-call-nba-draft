import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashDateSeed, mulberry32 } from '../shared/players.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'leaderboards.json');

export const VALID_LEADERBOARD_MODES = new Set(['deep-cut', 'dynasty']);

const SEED_HANDLES = [
  'RimProtector',
  'BoardMan',
  'SplashZone',
  'CornerThree',
  'SixthMan',
  'PaintBeast',
  'FadeawayKing',
  'HoopsJunkie',
  'BenchMob',
  'IsoBucket',
  'MidrangeGod',
  'AlleyOop',
];

export function sanitizeDateKey(dateKey) {
  const s = String(dateKey || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function sanitizeName(name) {
  const clean = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 20);
  return clean || 'Hooper';
}

export function sanitizeGroupCode(code) {
  return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
}

export function sanitizeClientId(clientId) {
  const clean = String(clientId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return clean || `anon_${Math.random().toString(36).slice(2, 10)}`;
}

function formatOdds(mult) {
  const n = Math.max(1, Math.round(mult));
  if (n >= 1_000_000_000) return `1 in ${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `1 in ${(n / 1_000_000).toFixed(2)}M`;
  return `1 in ${n.toLocaleString('en-US')}`;
}

function clampScore(mode, raw) {
  const n = Math.round(Number(raw) || 0);
  if (mode === 'deep-cut') return Math.max(0, Math.min(700, n));
  if (mode === 'dynasty') return Math.max(0, Math.min(99, n));
  return Math.max(0, n);
}

function buildSeededEntries(mode, dateKey) {
  const rng = mulberry32(hashDateSeed(`lb-seed:${mode}:${dateKey}`));
  const pool = [...SEED_HANDLES];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const names = pool.slice(0, 6);

  if (mode === 'deep-cut') {
    const targets = [
      { min: 485, max: 545, hits: 7 },
      { min: 425, max: 478, hits: 7 },
      { min: 375, max: 420, hits: 6 },
      { min: 335, max: 372, hits: 6 },
      { min: 295, max: 332, hits: 5 },
      { min: 260, max: 292, hits: 5 },
    ];
    return targets.map((t, i) => {
      const score = Math.round(t.min + rng() * (t.max - t.min));
      const mult = Math.round(Math.pow(10, 2.2 + (score / 545) * 4.2 + rng() * 0.4));
      return {
        clientId: `seed_${mode}_${i}`,
        name: names[i],
        score,
        tiebreaker: mult,
        meta: {
          hits: t.hits,
          comboOddsText: formatOdds(mult),
        },
        seeded: true,
        updatedAt: Date.UTC(2026, 0, 1) + i * 1000,
      };
    });
  }

  // dynasty seeded rows (1-6 rings)
  const ringsList = [6, 5, 4, 3, 2, 1];
  return ringsList.map((rings, i) => {
    const lossesInRun = rings * (1 + Math.floor(rng() * 3)) + (1 + Math.floor(rng() * 3));
    const gameWins = rings * 4 + Math.floor(rng() * 4);
    const finalOvr = Number((87.5 + rings * 1.15 + rng() * 1.4).toFixed(1));
    return {
      clientId: `seed_${mode}_${i}`,
      name: names[i],
      score: rings,
      tiebreaker: gameWins * 1000 + Math.round(finalOvr * 10),
      meta: {
        gamesRecord: `${gameWins}-${lossesInRun}`,
        finalOvr,
      },
      seeded: true,
      updatedAt: Date.UTC(2026, 0, 1) + i * 1000,
    };
  });
}

export class LeaderboardStore {
  constructor() {
    // Map structure: { [mode]: { [dateKey]: { [scopeKey]: Array<Entry> } } }
    // where scopeKey === '' for Global, or uppercase group code for Friends Group
    this.data = {};
    this._load();
  }

  _load() {
    try {
      if (fs.existsSync(DATA_FILE)) {
        const raw = fs.readFileSync(DATA_FILE, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          this.data = parsed;
        }
      }
    } catch {
      this.data = {};
    }
  }

  _save() {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(DATA_FILE, JSON.stringify(this.data, null, 2), 'utf8');
    } catch {
      // Read-only or ephemeral filesystem: gracefully remain in memory
    }
  }

  _getBucket(mode, dateKey, scopeKey) {
    if (!this.data[mode]) this.data[mode] = {};
    if (!this.data[mode][dateKey]) this.data[mode][dateKey] = {};
    if (!Array.isArray(this.data[mode][dateKey][scopeKey])) {
      this.data[mode][dateKey][scopeKey] =
        scopeKey === '' ? buildSeededEntries(mode, dateKey) : [];
    }
    return this.data[mode][dateKey][scopeKey];
  }

  _sortEntries(entries) {
    return [...entries].sort(
      (a, b) =>
        b.score - a.score ||
        (b.tiebreaker || 0) - (a.tiebreaker || 0) ||
        (a.updatedAt || 0) - (b.updatedAt || 0)
    );
  }

  _upsertIntoScope(mode, dateKey, scopeKey, candidate) {
    const bucket = this._getBucket(mode, dateKey, scopeKey);
    const idx = bucket.findIndex((e) => e.clientId === candidate.clientId && !e.seeded);
    let improved = false;

    if (idx === -1) {
      bucket.push(candidate);
      improved = true;
    } else {
      const prev = bucket[idx];
      const strictlyBetter =
        candidate.score > prev.score ||
        (candidate.score === prev.score && (candidate.tiebreaker || 0) > (prev.tiebreaker || 0));
      if (strictlyBetter) {
        bucket[idx] = candidate;
        improved = true;
      } else if (prev.name !== candidate.name) {
        bucket[idx] = { ...prev, name: candidate.name };
      }
    }
    return improved;
  }

  _formatBoard(mode, dateKey, groupCode, clientId) {
    const scopeKey = sanitizeGroupCode(groupCode);
    const cleanClientId = clientId ? sanitizeClientId(clientId) : '';
    const bucket = this._getBucket(mode, dateKey, scopeKey);
    const sorted = this._sortEntries(bucket);
    const totalEntries = sorted.length;

    let myRank = null;
    let myEntry = null;
    if (cleanClientId) {
      const myIdx = sorted.findIndex((e) => e.clientId === cleanClientId && !e.seeded);
      if (myIdx !== -1) {
        myRank = myIdx + 1;
        myEntry = { ...sorted[myIdx], rank: myRank, isYou: true };
      }
    }

    const percentile =
      myRank && totalEntries > 0
        ? Math.max(1, Math.min(100, Math.ceil((myRank / totalEntries) * 100)))
        : null;

    const top = sorted.slice(0, 20).map((e, i) => ({
      rank: i + 1,
      name: e.name,
      score: e.score,
      tiebreaker: e.tiebreaker || 0,
      meta: e.meta || {},
      seeded: Boolean(e.seeded),
      isYou: Boolean(cleanClientId && !e.seeded && e.clientId === cleanClientId),
      updatedAt: e.updatedAt,
    }));

    return {
      mode,
      dateKey,
      groupCode: scopeKey,
      totalEntries,
      myRank,
      myEntry,
      percentile,
      top,
    };
  }

  submit({ mode, dateKey, name, groupCode = '', score, tiebreaker = 0, meta = {}, clientId }) {
    const cleanDate = sanitizeDateKey(dateKey);
    const cleanName = sanitizeName(name);
    const cleanGroup = sanitizeGroupCode(groupCode);
    const cleanClientId = sanitizeClientId(clientId);
    const cleanScore = clampScore(mode, score);
    const cleanTie = Number.isFinite(Number(tiebreaker)) ? Number(tiebreaker) : 0;
    const cleanMeta = meta && typeof meta === 'object' ? { ...meta } : {};

    const entry = {
      clientId: cleanClientId,
      name: cleanName,
      score: cleanScore,
      tiebreaker: cleanTie,
      meta: cleanMeta,
      seeded: false,
      updatedAt: Date.now(),
    };

    const improvedGlobal = this._upsertIntoScope(mode, cleanDate, '', entry);
    let improvedGroup = false;
    if (cleanGroup) {
      improvedGroup = this._upsertIntoScope(mode, cleanDate, cleanGroup, entry);
    }

    this._save();

    const board = this._formatBoard(mode, cleanDate, cleanGroup, cleanClientId);
    return {
      entry: board.myEntry || { ...entry, rank: board.myRank, isYou: true },
      improved: cleanGroup ? improvedGroup || improvedGlobal : improvedGlobal,
      myRank: board.myRank,
      totalEntries: board.totalEntries,
      percentile: board.percentile,
      top: board.top,
      groupCode: cleanGroup,
      dateKey: cleanDate,
      mode,
    };
  }

  getBoard({ mode, dateKey, groupCode = '', clientId = '' }) {
    const cleanDate = sanitizeDateKey(dateKey);
    return this._formatBoard(mode, cleanDate, groupCode, clientId);
  }
}
