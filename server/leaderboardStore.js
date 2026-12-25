import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { hashDateSeed, mulberry32 } from '../shared/players.js';

const { Pool } = pg;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'leaderboards.json');

export const VALID_LEADERBOARD_MODES = new Set(['deep-cut', 'dynasty']);

const SEED_HANDLES = [
  'jayden',
  'mikey23',
  'tyler_b',
  'sam.k',
  'darius',
  'k_chen',
  'marcus9',
  'devon',
  'nina_h',
  'chris_p',
  'trey0',
  'lucas',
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

function sanitizeMeta(mode, rawMeta) {
  if (!rawMeta || typeof rawMeta !== 'object' || Array.isArray(rawMeta)) return {};
  if (mode === 'deep-cut') {
    const out = {};
    if (Number.isFinite(Number(rawMeta.hits))) {
      out.hits = Math.max(0, Math.min(7, Math.round(Number(rawMeta.hits))));
    }
    if (typeof rawMeta.comboOddsText === 'string') {
      out.comboOddsText = rawMeta.comboOddsText.trim().slice(0, 32);
    }
    return out;
  }
  if (mode === 'dynasty') {
    const out = {};
    if (typeof rawMeta.gamesRecord === 'string') {
      out.gamesRecord = rawMeta.gamesRecord.trim().slice(0, 16);
    }
    if (Number.isFinite(Number(rawMeta.finalOvr))) {
      out.finalOvr = Number(Math.max(0, Math.min(120, Number(rawMeta.finalOvr))).toFixed(1));
    }
    return out;
  }
  return {};
}

export class LeaderboardStore {
  constructor({ databaseUrl = process.env.DATABASE_URL || process.env.SUPABASE_DB_URL || '' } = {}) {
    // Map structure for file/memory fallback:
    // { [mode]: { [dateKey]: { [scopeKey]: Array<Entry> } } }
    this.databaseUrl = String(databaseUrl || '').trim();
    this.storageMode = 'file';
    this.pool = null;
    this.data = {};
    this._load();
  }

  async init() {
    if (!this.databaseUrl) {
      this.storageMode = 'file';
      return this.storageMode;
    }

    let pool = null;
    try {
      const isLocal = /localhost|127\.0\.0\.1/.test(this.databaseUrl);
      pool = new Pool({
        connectionString: this.databaseUrl,
        max: 5,
        ssl: isLocal ? false : { rejectUnauthorized: false },
      });

      await pool.query(`
        CREATE TABLE IF NOT EXISTS daily_leaderboard_entries (
          mode TEXT NOT NULL,
          date_key TEXT NOT NULL,
          scope_key TEXT NOT NULL DEFAULT '',
          client_id TEXT NOT NULL,
          name TEXT NOT NULL,
          score INTEGER NOT NULL,
          tiebreaker DOUBLE PRECISION NOT NULL DEFAULT 0,
          meta JSONB NOT NULL DEFAULT '{}'::jsonb,
          updated_at BIGINT NOT NULL,
          PRIMARY KEY (mode, date_key, scope_key, client_id)
        );
      `);

      await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_daily_lb_rank
        ON daily_leaderboard_entries (mode, date_key, scope_key, score DESC, tiebreaker DESC, updated_at ASC);
      `);

      await pool.query(`
        CREATE TABLE IF NOT EXISTS league_standings (
          league_code TEXT NOT NULL,
          player_key TEXT NOT NULL,
          display_name TEXT NOT NULL,
          titles INTEGER NOT NULL DEFAULT 0,
          drafts_played INTEGER NOT NULL DEFAULT 0,
          best_ovr DOUBLE PRECISION NOT NULL DEFAULT 0,
          updated_at BIGINT NOT NULL,
          PRIMARY KEY (league_code, player_key)
        );
      `);

      this.pool = pool;
      this.storageMode = 'postgres';
      console.log('LeaderboardStore connected to Postgres.');
      return this.storageMode;
    } catch (err) {
      console.warn(
        `LeaderboardStore Postgres init failed (${err?.message || err}); falling back to file/memory storage.`
      );
      if (pool) {
        try {
          await pool.end();
        } catch {}
      }
      this.pool = null;
      this.storageMode = 'file';
      return this.storageMode;
    }
  }

  async close() {
    if (this.pool) {
      try {
        await this.pool.end();
      } catch {}
      this.pool = null;
    }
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

  _buildBoardPayload(mode, dateKey, scopeKey, clientId, rawEntries) {
    const cleanClientId = clientId ? sanitizeClientId(clientId) : '';
    const sorted = this._sortEntries(rawEntries);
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
      storage: this.storageMode,
      totalEntries,
      myRank,
      myEntry,
      percentile,
      top,
    };
  }

  async _pgUpsertScope(mode, dateKey, scopeKey, candidate) {
    const prevRes = await this.pool.query(
      `SELECT score, tiebreaker FROM daily_leaderboard_entries
       WHERE mode = $1 AND date_key = $2 AND scope_key = $3 AND client_id = $4`,
      [mode, dateKey, scopeKey, candidate.clientId]
    );

    const prev = prevRes.rows[0] || null;
    const improved =
      !prev ||
      candidate.score > Number(prev.score) ||
      (candidate.score === Number(prev.score) && candidate.tiebreaker > Number(prev.tiebreaker || 0));

    await this.pool.query(
      `INSERT INTO daily_leaderboard_entries
         (mode, date_key, scope_key, client_id, name, score, tiebreaker, meta, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)
       ON CONFLICT (mode, date_key, scope_key, client_id) DO UPDATE SET
         name = EXCLUDED.name,
         score = CASE
           WHEN EXCLUDED.score > daily_leaderboard_entries.score
             OR (EXCLUDED.score = daily_leaderboard_entries.score AND EXCLUDED.tiebreaker > daily_leaderboard_entries.tiebreaker)
           THEN EXCLUDED.score
           ELSE daily_leaderboard_entries.score
         END,
         tiebreaker = CASE
           WHEN EXCLUDED.score > daily_leaderboard_entries.score
             OR (EXCLUDED.score = daily_leaderboard_entries.score AND EXCLUDED.tiebreaker > daily_leaderboard_entries.tiebreaker)
           THEN EXCLUDED.tiebreaker
           ELSE daily_leaderboard_entries.tiebreaker
         END,
         meta = CASE
           WHEN EXCLUDED.score > daily_leaderboard_entries.score
             OR (EXCLUDED.score = daily_leaderboard_entries.score AND EXCLUDED.tiebreaker > daily_leaderboard_entries.tiebreaker)
           THEN EXCLUDED.meta
           ELSE daily_leaderboard_entries.meta
         END,
         updated_at = CASE
           WHEN EXCLUDED.score > daily_leaderboard_entries.score
             OR (EXCLUDED.score = daily_leaderboard_entries.score AND EXCLUDED.tiebreaker > daily_leaderboard_entries.tiebreaker)
           THEN EXCLUDED.updated_at
           ELSE daily_leaderboard_entries.updated_at
         END`,
      [
        mode,
        dateKey,
        scopeKey,
        candidate.clientId,
        candidate.name,
        candidate.score,
        candidate.tiebreaker,
        JSON.stringify(candidate.meta || {}),
        candidate.updatedAt,
      ]
    );

    return improved;
  }

  async _pgGetEntries(mode, dateKey, scopeKey) {
    const res = await this.pool.query(
      `SELECT client_id, name, score, tiebreaker, meta, updated_at
       FROM daily_leaderboard_entries
       WHERE mode = $1 AND date_key = $2 AND scope_key = $3`,
      [mode, dateKey, scopeKey]
    );

    const realRows = res.rows.map((r) => ({
      clientId: r.client_id,
      name: r.name,
      score: Number(r.score),
      tiebreaker: Number(r.tiebreaker || 0),
      meta: r.meta && typeof r.meta === 'object' ? r.meta : {},
      seeded: false,
      updatedAt: Number(r.updated_at || 0),
    }));

    if (scopeKey === '') {
      return [...buildSeededEntries(mode, dateKey), ...realRows];
    }
    return realRows;
  }

  async submit({ mode, dateKey, name, groupCode = '', score, tiebreaker = 0, meta = {}, clientId }) {
    const cleanDate = sanitizeDateKey(dateKey);
    const cleanName = sanitizeName(name);
    const cleanGroup = sanitizeGroupCode(groupCode);
    const cleanClientId = sanitizeClientId(clientId);
    const cleanScore = clampScore(mode, score);
    const cleanTie = Number.isFinite(Number(tiebreaker)) ? Number(tiebreaker) : 0;
    const cleanMeta = sanitizeMeta(mode, meta);

    const entry = {
      clientId: cleanClientId,
      name: cleanName,
      score: cleanScore,
      tiebreaker: cleanTie,
      meta: cleanMeta,
      seeded: false,
      updatedAt: Date.now(),
    };

    let improvedGlobal = false;
    let improvedGroup = false;
    let board = null;

    if (this.pool) {
      improvedGlobal = await this._pgUpsertScope(mode, cleanDate, '', entry);
      if (cleanGroup) {
        improvedGroup = await this._pgUpsertScope(mode, cleanDate, cleanGroup, entry);
      }
      const entries = await this._pgGetEntries(mode, cleanDate, cleanGroup);
      board = this._buildBoardPayload(mode, cleanDate, cleanGroup, cleanClientId, entries);
    } else {
      improvedGlobal = this._upsertIntoScope(mode, cleanDate, '', entry);
      if (cleanGroup) {
        improvedGroup = this._upsertIntoScope(mode, cleanDate, cleanGroup, entry);
      }
      this._save();
      const bucket = this._getBucket(mode, cleanDate, cleanGroup);
      board = this._buildBoardPayload(mode, cleanDate, cleanGroup, cleanClientId, bucket);
    }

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
      storage: this.storageMode,
    };
  }

  async getBoard({ mode, dateKey, groupCode = '', clientId = '' }) {
    const cleanDate = sanitizeDateKey(dateKey);
    const cleanGroup = sanitizeGroupCode(groupCode);
    if (this.pool) {
      const entries = await this._pgGetEntries(mode, cleanDate, cleanGroup);
      return this._buildBoardPayload(mode, cleanDate, cleanGroup, clientId, entries);
    }
    const bucket = this._getBucket(mode, cleanDate, cleanGroup);
    return this._buildBoardPayload(mode, cleanDate, cleanGroup, clientId, bucket);
  }

  async getLeagueStandings(leagueCode) {
    const code = sanitizeGroupCode(leagueCode);
    if (!code) return [];
    if (this.pool) {
      const res = await this.pool.query(
        `SELECT player_key, display_name, titles, drafts_played, best_ovr, updated_at
         FROM league_standings
         WHERE league_code = $1
         ORDER BY titles DESC, best_ovr DESC, drafts_played DESC
         LIMIT 25`,
        [code]
      );
      return res.rows.map((r) => ({
        playerKey: r.player_key,
        name: r.display_name,
        titles: Number(r.titles || 0),
        draftsPlayed: Number(r.drafts_played || 0),
        bestOvr: Number(r.best_ovr || 0),
        updatedAt: Number(r.updated_at || 0),
      }));
    }
    const bucket = this.data._leagues?.[code] || {};
    return Object.values(bucket)
      .sort((a, b) => b.titles - a.titles || b.bestOvr - a.bestOvr || b.draftsPlayed - a.draftsPlayed)
      .slice(0, 25);
  }

  async recordLeagueMatch(leagueCode, entries = []) {
    const code = sanitizeGroupCode(leagueCode);
    if (!code || !Array.isArray(entries) || entries.length === 0) return [];
    const now = Date.now();
    if (this.pool) {
      for (const e of entries) {
        const name = sanitizeName(e.name);
        const key = name.toLowerCase().replace(/\s+/g, '');
        const titleInc = e.won ? 1 : 0;
        const bestOvr = Number.isFinite(Number(e.ovr)) ? Number(Math.max(0, Math.min(100, Number(e.ovr))).toFixed(1)) : 0;
        await this.pool.query(
          `INSERT INTO league_standings (league_code, player_key, display_name, titles, drafts_played, best_ovr, updated_at)
           VALUES ($1, $2, $3, $4, 1, $5, $6)
           ON CONFLICT (league_code, player_key) DO UPDATE SET
             display_name = EXCLUDED.display_name,
             titles = league_standings.titles + EXCLUDED.titles,
             drafts_played = league_standings.drafts_played + 1,
             best_ovr = GREATEST(league_standings.best_ovr, EXCLUDED.best_ovr),
             updated_at = EXCLUDED.updated_at`,
          [code, key, name, titleInc, bestOvr, now]
        );
      }
      return this.getLeagueStandings(code);
    }

    if (!this.data._leagues) this.data._leagues = {};
    if (!this.data._leagues[code]) this.data._leagues[code] = {};
    for (const e of entries) {
      const name = sanitizeName(e.name);
      const key = name.toLowerCase().replace(/\s+/g, '');
      const prev = this.data._leagues[code][key] || {
        playerKey: key,
        name,
        titles: 0,
        draftsPlayed: 0,
        bestOvr: 0,
        updatedAt: now,
      };
      prev.name = name;
      prev.titles += e.won ? 1 : 0;
      prev.draftsPlayed += 1;
      const ovr = Number.isFinite(Number(e.ovr)) ? Number(Math.max(0, Math.min(100, Number(e.ovr))).toFixed(1)) : 0;
      if (ovr > prev.bestOvr) prev.bestOvr = ovr;
      prev.updatedAt = now;
      this.data._leagues[code][key] = prev;
    }
    this._save();
    return this.getLeagueStandings(code);
  }
}
